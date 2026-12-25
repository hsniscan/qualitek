/**
 * What a number that is not there may have been meant to be (decision 0024 §10.4): 100,000 isometrics numbered as on a
 * site, and four spools on each of the first 20,000. Its own data, since nothing else of the speed test is needed for it.
 * The hard ones are people who see few of them: what they see is sought among all the others.
 */
import { createHash, randomUUID } from 'node:crypto'
import type { ScopedDb } from '../../db/src/query.ts'
import type { ScratchDatabase } from '../../db/src/testing/scratch.ts'
import { compileAccess, compileRecords, effectiveAccess, nearNumbers } from '../../libs/engine/src/index.ts'
import type { RecordReader } from '../../libs/engine/src/index.ts'
import { readRealDefinition } from '../../libs/engine/tests/support.ts'
import type { Line } from './lists.ts'
import type { World } from './world.ts'

type Client = Awaited<ReturnType<ScratchDatabase['owner']>>

const ISOMETRICS = 100_000
const LIMIT = 300
const id = (n: number): string => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`
const PARTY = {
  /** Every hundredth isometric. */
  few: id(1),
  /** The last thousand of them, side by side. */
  last: id(2),
  /** None. */
  none: id(3),
  /** All the others. */
  most: id(4),
} as const

/** As the statements below make it, from its running number. */
const isometricId = (n: number): string =>
  createHash('md5').update(`isometric${String(n)}`).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})/u, '$1-$2-$3-$4-')

const definition = readRealDefinition()
type Roles = Record<string, { readonly records: object }>
const roles = definition['roles'] as unknown as Roles
const opens = ['read', 'create', 'update']
/** No ready role that opens isometrics sees only some of them: this one does. */
const builder = {
  ...roles['subcon_quality'],
  records: { ...roles['subcon_quality']?.records, isometric: opens, spool: opens, weld: opens },
}
const withBuilder = { ...definition, roles: { ...roles, own_builder: builder } } as unknown as typeof definition
const compiled = compileAccess(withBuilder)
const models = compileRecords(withBuilder)

/** Fills a freshly migrated database, as its owner. */
export async function loadDrawings(client: Client): Promise<World> {
  const [accountId, projectId, me, version] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
  const run = (text: string, values: unknown[] = []): Promise<unknown> => client.query(text, values)
  await run(`insert into app_user (id, email, display_name) values ($1, $2, 'Kişi')`, [me, `${me}@example.test`])
  await run(`insert into account (id, name, created_by) values ($1, 'Test', $2)`, [accountId, me])
  await run(`insert into project (id, account_id, name, created_by) values ($1, $2, 'Test', $3)`, [projectId, accountId, me])
  await run(
    `insert into definition_version (id, account_id, project_id, version_no, schema_version, document, source, created_by)
     values ($1, $2, $3, 1, '1', '{}', 'screen', $4)`,
    [version, accountId, projectId, me],
  )
  for (const [name, party] of Object.entries(PARTY))
    await run(
      `insert into party (id, account_id, project_id, key, name, kind, created_by) values ($1, $2, $3, $4, $4, 'subcontractor', $5)`,
      [party, accountId, projectId, name, me],
    )
  const records = `insert into record (account_id, project_id, id, type, key, party_id, data, definition_version_id, created_by, updated_by)
    select $1, $2, md5(k.kind || k.g)::uuid, k.kind, k.key, k.party::uuid, k.data, $3, $4, $4 from (%) k`
  const no = (n: string): string => `'ISO-' || lpad((${n})::text, 6, '0')`
  await run(
    records.replace(
      '%',
      `select 'isometric' kind, g, ${no('g')} as key,
              case when g > ${String(ISOMETRICS - 1000)} then '${PARTY.last}' when g % 100 = 0 then '${PARTY.few}' else '${PARTY.most}' end party,
              jsonb_build_object('iso_no', ${no('g')}, 'revision', g % 5, 'area', 'A' || g % 9, 'size_inch', g % 48,
                                 'piping_class', 'PC' || g % 20, 'fluid_code', 'F' || g % 15, 'note', repeat('x', 200)) as data
         from generate_series(1, ${String(ISOMETRICS)}) g`,
    ),
    [accountId, projectId, version, me],
  )
  await run(
    records.replace(
      '%',
      `select 'spool' kind, g * 10 + s g, ${no('g')} || '|SP-0' || s as key,
              case when g % 100 = 0 then '${PARTY.few}' else '${PARTY.most}' end party,
              jsonb_build_object('spool_no', 'SP-0' || s) as data
         from generate_series(1, 20000) g, generate_series(1, 4) s`,
    ),
    [accountId, projectId, version, me],
  )
  await run(
    `insert into record_link (account_id, project_id, from_id, field, to_id, position, created_by)
     select $1, $2, md5('spool' || g * 10 + s)::uuid, 'iso', md5('isometric' || g)::uuid, 0, $3
       from generate_series(1, 20000) g, generate_series(1, 4) s`,
    [accountId, projectId, me],
  )
  await run('vacuum analyze')
  return { accountId, projectId, me }
}

export function nearLines(at: World): readonly Line[] {
  const people = {
    'Bütün izometrileri gören': { roleKeys: ['construction_engineer'], partyId: PARTY.most },
    'Yüzde birini gören': { roleKeys: ['own_builder'], partyId: PARTY.few },
    'Yalnız son binini gören': { roleKeys: ['own_builder'], partyId: PARTY.last },
    'Hiç izometrisi olmayan': { roleKeys: ['own_builder'], partyId: PARTY.none },
  }
  const isometric = ['ISO-50500', '50500', 'ISO-0505000', 'ISO-100001', 'ISO-1', 'ISO-10', 'ZZZ', 'A']
  return Object.entries(people).flatMap(([name, who]) => {
    const access = effectiveAccess(compiled, { accountOwner: false, isMember: true, people: null, ...who })
    const reader: RecordReader = { access, models, userId: at.me, at }
    const grant = access.record('weld', 'read')
    if (grant === null) throw new Error(`${name}: no grant`)
    const line = (field: string, text: string, iso?: number): Line => ({
      ...{ name: `${name}: ${field} "${text}"`, limit: LIMIT },
      work: async (tx: ScopedDb) => {
        const row = iso === undefined ? {} : { with: { iso: isometricId(iso) } }
        const answer = await nearNumbers(tx, reader, grant, { field, near: { text, ...row } })
        if (!answer.ok) throw new Error(`${name}, ${field}: ${answer.code}`)
        return answer
      },
    })
    return [...isometric.map((text) => line('iso', text)), line('spool', 'SP3', 500), line('spool', 'SP-05', 500)]
  })
}
