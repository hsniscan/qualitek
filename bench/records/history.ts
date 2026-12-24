/**
 * The history of one record (decision 0019 §8, decision 0029 §9): a weld that was changed 20,000 times, in every kind of
 * place, by the people of several companies. The names of what was changed come with it.
 */
import { randomUUID } from 'node:crypto'
import type { ScratchDatabase } from '../../db/src/testing/scratch.ts'
import type { ScopedDb } from '../../db/src/query.ts'
import { readHistory } from '../../libs/engine/src/index.ts'
import type { Access, RecordReader } from '../../libs/engine/src/index.ts'
import { accessOf, PARTY, WHO } from './world.ts'
import type { World } from './world.ts'
import type { Line } from './lists.ts'

type Client = Awaited<ReturnType<ScratchDatabase['owner']>>

/** Of the server, of the one second the panel has. */
const LIMIT = 300
const OPERATIONS = 4_000
/** What each operation changes: the path, its item and both values, `n` being its number. */
const CHANGES = [
  ['size_inch', null, `to_jsonb(n % 24)`, `to_jsonb(1 + n % 24)`],
  ['weld_type', null, `'"bw"'::jsonb`, `'"fw"'::jsonb`],
  ['weld_date', null, `to_jsonb('2026-12-01'::text)`, `to_jsonb('2026-12-02'::text)`],
  ['sides.heat_no', 'side_1', 'null::jsonb', `to_jsonb('H-' || n)`],
] as const

/** Gives a weld of the subcontractor its history, and says which one it is. */
export async function changeOften(client: Client, { accountId, projectId, me }: World): Promise<string> {
  const { rows } = await client.query<{ weld: string; link: string }>(
    `select r.id as weld, l.id as link from record r join record_link l on l.from_id = r.id and l.field = 'iso'
      where r.project_id = $1 and r.type = 'weld' and r.party_id = $2 and r.deleted_at is null and l.deleted_at is null
      order by md5(r.key) limit 1`,
    [projectId, PARTY.sub1],
  )
  const [found] = rows
  if (found === undefined) throw new Error('no weld to change')
  const ids = Array.from({ length: OPERATIONS }, () => randomUUID())
  await client.query(
    `insert into operation (id, account_id, project_id, kind, actor_id, created_by, actor_party_id, definition_version_id)
     select o.id, $1, $2, case n % 7 when 0 then 'import' when 1 then 'bulk_edit' else 'edit' end, m.user_id, m.user_id,
            m.party_id, (select v.id from definition_version v where v.project_id = $2)
       from unnest($3::uuid[]) with ordinality o (id, n)
       join (select user_id, party_id, row_number() over (order by user_id) as place from project_member where project_id = $2) m
         on m.place = 1 + o.n % 300`,
    [accountId, projectId, ids],
  )
  // operation after operation, as they were written: the order of the history is that of the rows
  const fields = CHANGES.map(
    ([path, item, old, now], place) =>
      `select o.id, n, ${String(place)} as place, '${path}' as path, ${item === null ? 'null' : `'${item}'`} as item,
              null::uuid as link, ${old} as old, ${now} as now from operations o`,
  )
  // and the drawing it stands on, which came
  const link = `select o.id, n, 9, 'iso', null, l.id, null::jsonb, jsonb_build_object('id', l.to_id, 'position', 0)
                  from operations o join record_link l on l.id = $6`
  await client.query(
    `with operations as (select * from unnest($4::uuid[]) with ordinality x (id, n))
     insert into record_change (account_id, project_id, created_by, operation_id, record_id, record_type, path, item,
                                link_id, old_value, new_value)
     select $1, $2, $3, c.id, $5, 'weld', c.path, c.item, c.link, c.old, c.now
       from (${[...fields, link].join(' union all ')}) c order by c.n, c.place`,
    [accountId, projectId, me, ids, found.weld, found.link],
  )
  await client.query('vacuum analyze operation, record_change')
  return found.weld
}

export async function historyLines(
  tx: ScopedDb,
  readerOf: (access: Access) => RecordReader,
  weld: string,
): Promise<readonly Line[]> {
  const lines: Line[] = []
  for (const [name, who] of [
    ['Taşeron', WHO.sub],
    ['Bütün kayıtları gören', WHO.wide],
  ] as const) {
    const access = accessOf(who)
    const [reader, read] = [readerOf(access), access.record('weld', 'read')]
    if (read === null) throw new Error(`${name}: no grant`)
    const page = async (scope: ScopedDb, limit: number, before?: string): Promise<string> => {
      const history = await readHistory(scope, reader, read, weld, { limit, before })
      if (history === null || history === 'unknown_page') throw new Error(`${name}: no history`)
      if (history.fields.length < 5) throw new Error(`${name}: the changes have no names`)
      return history.next ?? ''
    }
    let deep: string | undefined
    for (let i = 0; i < 20; i += 1) deep = await page(tx, 200, deep)
    lines.push(
      { name: `${name}: ilk 50 değişiklik, adlarıyla`, limit: LIMIT, work: (scope) => page(scope, 50) },
      { name: `${name}: ilk 200 değişiklik`, limit: LIMIT, work: (scope) => page(scope, 200) },
      { name: `${name}: 4.000. değişiklikten 50`, limit: LIMIT, work: (scope) => page(scope, 50, deep) },
    )
  }
  return lines
}
