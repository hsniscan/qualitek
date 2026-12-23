// That writing many records does not get slower with those that are there (decision 0019 §4, "Sınırlar"). The database
// keeps the plan of a check it makes for each row (a foreign key, what record_change_belongs asks) for the connection.
// One made while the tables were small reads every row of the table, or of the project, for each row that is written.
// How many rows are read is asked of the database: unlike a time it is the same on a busy machine.
import { afterEach, beforeEach, expect, it } from 'vitest'
import { sql } from '@qualitek/db/query'
import type { NewRow } from '../../src/records/write/index.ts'
import { openWriteDatabase, opening, row, writtenOf } from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

const [RECORDS, PEOPLE, ROUNDS] = [1_000, 500, 3]

let db: WriteDatabase
let at: WriteProject
let boss: Writer
beforeEach(async () => {
  db = await openWriteDatabase()
  at = await db.project()
  boss = await db.person(at, ['opener'])
})
afterEach(() => db.close())

const persons = (count: number, tag: string): readonly NewRow[] =>
  Array.from({ length: count }, (_v, i) =>
    row('person', { name: `${tag}${String(i)}`, employer: at.us }),
  )
/** Each points to a person of its own, and to one that all have. */
const things = (count: number, tag: string, people: readonly NewRow[]): readonly NewRow[] =>
  Array.from({ length: count }, (_v, i) => {
    const friends = [0, i % people.length].map((n) => ({ id: people[n]?.id }))
    return row('thing', {
      ...{ mark: `${tag}${String(i)}`, remark: 'r', weight: 1, maker: at.us, code: 'AB-1' },
      friends: { replace: friends[1]?.id === friends[0]?.id ? friends.slice(1) : friends },
      ends: { left: { heat: 'h' }, right: { heat: 'k' } },
    })
  })

interface Read {
  readonly scans: number
  readonly rows: number
}

/** What the transaction of a write read of the tables that grow with it. */
const readBy = (rows: readonly NewRow[]): Promise<Read> =>
  db.write(at, boss, async (tx, writer) => {
    const { written } = writtenOf(await opening(rows)(tx, writer))
    expect(written).toHaveLength(rows.length)
    const asked = await sql<Read>`
      select sum(seq_scan)::int as scans, sum(seq_tup_read + idx_tup_fetch)::int as rows
        from pg_stat_xact_user_tables
       where relname in ('record', 'record_link', 'record_row', 'record_change', 'operation')`.execute(
      tx,
    )
    return asked.rows[0] ?? { scans: -1, rows: -1 }
  })

/** So many operations as many edits leave. */
const edits = (count: number): Promise<unknown> =>
  db.owner.query(
    `insert into operation (account_id, project_id, kind, actor_id, definition_version_id, created_by)
     select $1, $2, 'edit', $3, $4, $3 from generate_series(1, $5::int)`,
    [at.accountId, at.projectId, boss.userId, at.versionId, count],
  )

it.each([
  ['analyzed when they were small', true],
  ['never analyzed', false],
])('a thousand records read few rows every time, in tables %s', async (_name, isAnalyzed) => {
  const first = persons(20, 'a')
  await readBy(first)
  await edits(60)
  if (isAnalyzed) await db.owner.query('analyze')
  // enough of them for every plan to be kept
  for (let i = 0; i < 12; i += 1) await readBy(things(1, `s${String(i)}-`, first))
  await edits(2_000)
  const people = persons(PEOPLE, 'b')
  await readBy(people)
  const read: Read[] = []
  for (let round = 0; round < ROUNDS; round += 1)
    read.push(await readBy(things(RECORDS, `r${String(round)}-`, people)))
  // About 40 for a record, some 110 where the database analyzes the tables by itself in between; a kept plan reads
  // thousands. Some statements that run once read the rows of the project.
  expect(
    read.filter(({ rows }) => rows > 400 * RECORDS),
    JSON.stringify(read),
  ).toEqual([])
})
