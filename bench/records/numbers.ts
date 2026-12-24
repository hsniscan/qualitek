/**
 * Looking numbers up (decision 0019 §1, §8): what a cell is typed into (`resolve`) and the search of every type, on
 * welds that are numbered as they are on a site: "W01" is one of every spool and so stands in 20,000 numbers. It gives
 * the records of the loaded database other keys, so it comes after everything else that is measured on it.
 */
import { randomUUID } from 'node:crypto'
import type { ScratchDatabase } from '../../db/src/testing/scratch.ts'
import type { ScopedDb } from '../../db/src/query.ts'
import { matchRecords, readGrants, resolveTexts, searchRecords } from '../../libs/engine/src/index.ts'
import type { Access, RecordReader, TextAsked } from '../../libs/engine/src/index.ts'
import { isShown } from '../../libs/engine/src/access/query.ts'
import { PARTY } from '../access/load.ts'
import { accessOf, WELD_LOG, WHO } from './world.ts'
import type { World } from './world.ts'
import type { Line } from './lists.ts'

type Client = Awaited<ReturnType<ScratchDatabase['owner']>>

const LIMIT = 300
const MANY_LIMIT = 1000
/** Rows of one paste (decision 0027 §9); its records are read as well. */
const PASTED = 800

/** The running number of a record, in the id the loader gave it: keys are "<type> <n>" or the like. */
const NO = `regexp_replace(r.key, '\\D', '', 'g')::bigint`
const [ISO, SPOOL] = [
  (n: string) => `'ISO-' || lpad((1 + (${n}) % 5000)::text, 4, '0')`,
  (n: string) => `'SP' || lpad((1 + ((${n}) % 20000) / 5000)::text, 2, '0')`,
]

export async function numberWelds(client: Client, { accountId, projectId, me }: World): Promise<void> {
  await client.query(
    `update record r set key = case r.type
        when 'isometric' then ${ISO(`${NO} - 1`)}
        when 'spool' then ${ISO(NO)} || '|' || ${SPOOL(NO)}
        else ${ISO(NO)} || '|' || ${SPOOL(NO)} || '|W' || lpad((1 + (${NO} - 1) / 20000)::text, 2, '0') end
      where r.project_id = $1 and r.type in ('isometric', 'spool', 'weld')`,
    [projectId],
  )
  // every number of a weld was another one before, as after a change of the numbers of the isometrics
  const operation = randomUUID()
  await client.query(
    `insert into operation (id, account_id, project_id, kind, actor_id, created_by, definition_version_id)
     select $1, $2, $3, 'edit', $4, $4, current_definition_id from project where id = $3`,
    [operation, accountId, projectId, me],
  )
  await client.query(
    `insert into record_key_history (account_id, project_id, record_id, old_key, operation_id, created_by)
     select r.account_id, r.project_id, r.id, 'ESKI-' || r.key, $2, $3 from record r where r.project_id = $1 and r.type = 'weld'`,
    [projectId, operation, me],
  )
  await client.query('vacuum analyze record, record_key_history')
}

export async function numberLines(
  client: Client,
  { projectId }: World,
  readerOf: (access: Access) => RecordReader,
): Promise<readonly Line[]> {
  const people = {
    Taşeron: WHO.sub,
    'NDT firması': WHO.lab,
    'İki izin': WHO.both,
    'Bütün kayıtları gören': WHO.wide,
    '20 kaynağı olan taşeron': { roleKeys: ['subcon_quality'], partyId: PARTY.subFew },
    'Kaydı olmayan taşeron': { roleKeys: ['subcon_quality'], partyId: PARTY.subNew },
  } as const
  const searches = Object.entries(people).flatMap(([name, who]) => {
    const access = accessOf(who as (typeof WHO)['sub'])
    const reader = readerOf(access)
    return ['ISO-0123', 'W01', 'SP0', 'ISO-', 'YOK-1', 'W02'].map((text): Line => ({
      ...{ name: `${name}: numara araması "${text}"`, limit: LIMIT },
      work: (tx) => searchRecords(tx, reader, readGrants(access), { text, limit: 20 }),
    }))
  })
  const idsOf = async (type: string): Promise<ReadonlyMap<string, string>> => {
    const { rows } = await client.query<{ key: string; id: string }>(
      'select key, id from record where project_id = $1 and type = $2',
      [projectId, type],
    )
    return new Map(rows.map(({ key, id }) => [key, id]))
  }
  const isos = [...(await idsOf('isometric'))]
  const [short, whole] = [
    Array.from({ length: 1000 }, (_v, n): TextAsked => ({
      text: `SP0${String(1 + (n % 5))}`,
      with: { iso: isos[(n * 7) % isos.length]?.[1] ?? '' },
    })),
    Array.from({ length: 1000 }, (_v, n): TextAsked => ({
      text: `${isos[(n * 3) % isos.length]?.[0] ?? ''} / SP0${String(1 + (n % 5))}`,
    })),
  ]
  const welds = Array.from({ length: 1000 }, (_v, n): TextAsked => {
    const no = String(1 + (n % 5))
    return { text: `${isos[(n * 3) % isos.length]?.[0] ?? ''} / SP01 / W0${no}` }
  })
  const resolves = Object.entries(people).flatMap(([name, who]) => {
    const access = accessOf(who as (typeof WHO)['sub'])
    const reader = readerOf(access)
    const line = (type: string, field: string, what: string, asked: readonly TextAsked[]): Line[] => {
      const grant = access.record(type, 'read')
      if (grant === null || (access.record(type, 'update') ?? access.record(type, 'create')) === null) return []
      return [
        {
          ...{ name: `${name}: ${what}`, limit: asked.length > 1 ? MANY_LIMIT : LIMIT },
          work: async (tx: ScopedDb) => {
            const answer = await resolveTexts(tx, reader, grant, { field, resolve: asked })
            if (!answer.ok) throw new Error(`${name}, ${what}: ${answer.code}`)
            return answer
          },
        },
      ]
    }
    return [
      ...line('weld', 'spool', 'bir spool, izometrisiyle', short.slice(0, 1)),
      ...line('weld', 'spool', '1.000 spool, izometrisiyle', short),
      ...line('weld', 'spool', '1.000 spool, tam numarayla', whole),
      ...line('weld', 'wps', 'bir WPS', [{ text: 'wps-000007' }]),
      ...line('ndt_request', 'welds', 'bir kaynak', welds.slice(0, 1)),
      ...line('ndt_request', 'welds', 'bir kaynak, olmayan', [{ text: 'YOK-1' }]),
      ...line('ndt_request', 'welds', '1.000 kaynak', welds),
    ]
  })
  return [...searches, ...resolves, ...(await pasteLines(client, projectId, readerOf))]
}

/**
 * The rows of a paste found by their numbers (decision 0027, Y1): the welds of one isometric after the other, as they
 * stand in a sheet; numbers that are written otherwise in the sheet; and numbers nobody has.
 */
async function pasteLines(
  client: Client,
  projectId: string,
  readerOf: (access: Access) => RecordReader,
): Promise<readonly Line[]> {
  const { rows: found } = await client.query<{ key: string; party: string }>(
    `select key, party_id as party from record where project_id = $1 and type = 'weld' and deleted_at is null order by key`,
    [projectId],
  )
  const people = {
    Taşeron: [WHO.sub, PARTY.sub1],
    'Bütün kayıtları gören': [WHO.wide, null],
    'İki izin': [WHO.both, null],
  } as const
  return Object.entries(people).flatMap(([name, [who, party]]) => {
    const access = accessOf(who)
    const grant = access.record('weld', 'read')
    if (grant === null) return []
    const reader = readerOf(access)
    const cells = found
      .filter((one) => party === null || one.party === party)
      .slice(0, PASTED)
      .map(({ key }) => key.split('|'))
    const columns = WELD_LOG.filter((path) => isShown(access, grant, path))
    const line = (what: string, rows: readonly (readonly string[])[], columnsOf = columns): Line => ({
      ...{ name: `${name}: yapıştırma, ${String(rows.length)} satır, ${what}`, limit: MANY_LIMIT },
      work: async (tx) => {
        const answer = await matchRecords(tx, reader, grant, {
          ...{ fields: ['iso', 'spool', 'weld_no'], rows, columns: columnsOf },
        })
        if (!answer.ok) throw new Error(`${name}, ${what}: ${answer.code}`)
        return answer
      },
    })
    return [
      line(`${String(columns.length)} sütun`, cells),
      line('yalnız numara sütunları', cells, ['iso', 'spool', 'weld_no']),
      line('spool boş', cells.map(([iso = '', , no = '']) => [iso, '', no])),
      line('W01 yerine 1', cells.map(([iso = '', spool = '', no = '']) => [iso, spool, String(Number(no.slice(1)))])),
      line('olmayan kaynak', cells.map(([iso = '', spool = '', no = '']) => [iso, spool, `X${no}9`])),
    ]
  })
}
