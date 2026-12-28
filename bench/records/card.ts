/**
 * The card of a record (decision 0032, part A): what it is made of, the record, and what points to it, asked by the four
 * people of world.ts of the record of each type that the most others point to. One line gets 5,000 welds. A person who
 * does not see a record is told so, which is measured as well: whoever does not may not wait longer for it.
 */
import type { ScratchDatabase } from '../../db/src/testing/scratch.ts'
import type { ScopedDb } from '../../db/src/query.ts'
import { cardOf, readCardRecord, readLinked } from '../../libs/engine/src/index.ts'
import type { Access, RecordReader } from '../../libs/engine/src/index.ts'
import type { Line } from './lists.ts'
import { accessOf, WHO } from './world.ts'
import type { World } from './world.ts'

type Client = Awaited<ReturnType<ScratchDatabase['owner']>>

/** Milliseconds (decision 0032: 0.3 s for the card and its record, 0.5 s for what points to it). */
const LIMIT = { card: 300, linked: 500 }
const TYPES = ['weld', 'line', 'isometric', 'spool', 'welder', 'wps', 'ndt_request', 'test_package']
const HUB = 5_000

export async function cardLines(
  client: Client,
  { projectId }: World,
  readerOf: (access: Access) => RecordReader,
): Promise<readonly Line[]> {
  // every twentieth weld: they are of all companies, and stand all over the project
  await client.query(
    `with line as (select id from record where project_id = $1 and type = 'line' and deleted_at is null order by key limit 1),
          moved as (select l.id, row_number() over (order by l.from_id) n from record_link l
                     join record w on w.id = l.from_id and w.type = 'weld'
                    where l.project_id = $1 and l.field = 'line' and l.deleted_at is null)
     update record_link l set to_id = (select id from line) from moved s where s.id = l.id and s.n <= $2`,
    [projectId, HUB],
  )
  await client.query('vacuum analyze record_link')
  const { rows: hubs } = await client.query<{ id: string; type: string; n: number }>(
    `select distinct on (t.type) t.id, t.type, count(*)::int as n
       from record_link l join record t on t.id = l.to_id
      where l.project_id = $1 and l.deleted_at is null and t.deleted_at is null and t.type = any ($2)
      group by t.type, t.id order by t.type, n desc, t.id`,
    [projectId, TYPES],
  )
  const names = { sub: 'Taşeron', lab: 'NDT firması', both: 'İki rol', wide: 'Hepsini gören' }
  return (Object.keys(names) as (keyof typeof names)[]).flatMap((key) => {
    const access = accessOf(WHO[key])
    const reader = readerOf(access)
    return hubs.toSorted((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type)).flatMap(({ id, type, n }) => {
      const grant = access.record(type, 'read')
      if (grant === null) return []
      const line = (name: string, limit: number, work: (tx: ScopedDb) => Promise<unknown>): Line => ({
        ...{ name: `${names[key]}: ${type} (${String(n)} bağ), ${name}`, limit, work },
      })
      return [
        line('düzen ve kayıt', LIMIT.card, async (tx) => {
          if (cardOf(access, type) === null) throw new Error(`${type}: no card`)
          await readCardRecord(tx, reader, grant, id)
        }),
        line('bağlılar', LIMIT.linked, (tx) => readLinked(tx, reader, grant, id)),
        line('bağlıların gerisi', LIMIT.linked, async (tx) => {
          const groups = await readLinked(tx, reader, grant, id)
          const group = groups === 'unknown_page' ? undefined : groups?.find(({ hasMore }) => hasMore)
          const after = group?.records.at(-1)?.id
          if (group === undefined || after === undefined) return
          await readLinked(tx, reader, grant, id, { type: group.type, field: group.field, after })
        }),
      ]
    })
  })
}
