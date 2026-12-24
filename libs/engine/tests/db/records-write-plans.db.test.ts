// That writing many records does not get slower with those that are there (decision 0019 §4, "Sınırlar"). The database
// keeps the plan of a check it makes for each row (a foreign key, what record_change_belongs asks) for the connection.
// One made while the tables were small reads every row of the table, or of the project, for each row that is written.
// How many rows are read is asked of the database: unlike a time it is the same on a busy machine.
import { afterEach, beforeEach, expect, it } from 'vitest'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { clockAt } from '../../src/index.ts'
import { prepareRows } from '../../src/records/write/index.ts'
import type { NewRow, RequestRow } from '../../src/records/write/index.ts'
import { changed, erased, openWriteDatabase, opening, row, writtenOf } from './write-world.ts'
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

/** What this connection has read of the tables that grow with a write; of earlier transactions as well. */
const readSoFar = async (tx: ScopedDb): Promise<Read> => {
  const asked = await sql<Read>`
    select sum(seq_scan)::int as scans, sum(seq_tup_read + idx_tup_fetch)::int as rows
      from pg_stat_xact_user_tables
     where relname in ('record', 'record_link', 'record_row', 'record_change', 'operation')`.execute(
    tx,
  )
  return asked.rows[0] ?? { scans: -1, rows: -1 }
}

const readBy = (rows: readonly RequestRow[]): Promise<Read> =>
  db.write(at, boss, async (tx, writer) => {
    const before = await readSoFar(tx)
    const { written } = writtenOf(await opening(rows)(tx, writer))
    expect(written).toHaveLength(rows.length)
    const after = await readSoFar(tx)
    return { scans: after.scans - before.scans, rows: after.rows - before.rows }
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

it('changing, renaming and deleting read what they are about, however many records there are', async () => {
  const box = row('box', { box_no: 'mine' })
  const others = Array.from({ length: 500 }, (_v, i) => row('box', { box_no: `o${String(i)}` }))
  await readBy([box, ...others])
  const own = Array.from({ length: RECORDS }, (_v, i) =>
    row('part', { part_no: `m${String(i)}`, box: { id: box.id } }),
  )
  await readBy(own)
  for (let n = 0; n < 8; n += 1)
    await readBy(
      Array.from({ length: RECORDS }, (_v, i) =>
        row('part', { part_no: `o${String(n)}-${String(i)}`, box: { id: others[i % 500]?.id } }),
      ),
    )
  await db.owner.query('analyze')
  const read = {
    // of all these a few rows each: what is read of the others would show at once
    changed: await readBy(own.map(({ id }) => changed('part', id, 1, { part_no: `n${id}` }))),
    renamed: await readBy([changed('box', box.id, 1, { box_no: 'mine too' })]),
    one: await readBy([changed('part', own[0]?.id ?? '', 2, { part_no: 'x' })]),
    deleted: await readBy(own.map(({ id }, i) => erased('part', id, i === 0 ? 3 : 2))),
  }
  const said = JSON.stringify(read)
  for (const { rows } of [read.changed, read.renamed, read.deleted])
    expect(rows, said).toBeLessThan(100 * RECORDS)
  expect(read.one.rows, said).toBeLessThan(200)
})

it('and also while the database takes the project for a small one, whoever is refused in the end', async () => {
  const [first, ...boxes] = Array.from({ length: 501 }, (_v, i) =>
    row('box', { box_no: `B${String(i).padStart(3, '0')}` }),
  )
  if (first === undefined) throw new Error('no box')
  await readBy([first])
  for (const table of ['record', 'record_link'])
    await db.owner.query(`alter table ${table} set (autovacuum_enabled = false)`)
  await db.owner.query('analyze')
  await readBy(boxes)
  for (const tag of ['a', 'b', 'c'])
    await readBy(
      boxes.map(({ id }, i) => row('part', { part_no: `${tag}${String(i)}`, box: { id } })),
    )
  // each moves up by one; with the first one the last of them has somewhere to go
  const up = boxes.map(({ id }, i) =>
    changed('box', id, 1, { box_no: `B${String(i === 0 ? 500 : i).padStart(3, '0')}` }),
  )
  const looked = (
    rows: readonly RequestRow[],
  ): Promise<Read & { readonly refused: number; readonly ms: number }> =>
    db.write(at, boss, async (tx, writer) => {
      const [before, start] = [await readSoFar(tx), performance.now()]
      const { refused } = await prepareRows(tx, writer, rows, clockAt(new Date(), 'UTC'))
      const ms = performance.now() - start
      const after = await readSoFar(tx)
      return {
        ...{ scans: after.scans - before.scans, rows: after.rows - before.rows },
        ...{ refused: refused.length, ms },
      }
    })
  const [free, taken] = [
    await looked(up),
    // one that is not renamed is in the way of the next, and so all of them stay
    await looked(up.slice(1).toReversed()),
  ]
  expect([free.refused, taken.refused]).toEqual([0, 499])
  // 2,000 records hang together here, and each is read a few times
  for (const { rows } of [free, taken])
    expect(rows, JSON.stringify([free, taken])).toBeLessThan(60_000)
  // that one goes because of the other is worked out at once: one after the other they took twenty times as long. The
  // two are measured in the same minute, so a busy machine is slow for both
  expect(taken.ms).toBeLessThan(5 * free.ms)
})

it('nor does it read the project for each row when the statistics do not know it yet', async () => {
  // a project the statistics know, and then a new one: an index of the project looks as good as the key of the row
  const known = Array.from({ length: RECORDS }, (_v, i) => row('box', { box_no: `B${String(i)}` }))
  await readBy(known)
  for (const table of ['record', 'record_link', 'record_row', 'record_change', 'operation'])
    await db.owner.query(`alter table ${table} set (autovacuum_enabled = false)`)
  await db.owner.query('analyze')
  at = await db.project()
  boss = await db.person(at, ['opener'])
  const people = persons(PEOPLE, 'p')
  await readBy(people)
  const own = things(RECORDS, 'm', people)
  await readBy(own)
  for (const tag of ['n', 'o', 'q']) await readBy(things(RECORDS, tag, people))
  const rowsAdded = { readings: { add: [{ point: 'a' }, { point: 'b' }] } }
  const read = {
    changed: await readBy(own.map(({ id }) => changed('thing', id, 1, { weight: 2 }))),
    rows: await readBy(own.map(({ id }) => changed('thing', id, 2, rowsAdded))),
    again: await readBy(own.map(({ id }) => changed('thing', id, 3, rowsAdded))),
    deleted: await readBy(own.map(({ id }) => erased('thing', id, 4))),
  }
  // 4,500 records stand in the project: with one look at all of them for each row it would be millions
  for (const { rows } of Object.values(read))
    expect(rows, JSON.stringify(read)).toBeLessThan(250 * RECORDS)
})
