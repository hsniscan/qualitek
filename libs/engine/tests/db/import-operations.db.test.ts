// What "Son işlemler" tells of an upload, asked of real ones (decision 0034 §2, rules 8 and 10): how far it is, and to
// whom its numbers are told. Expected by hand.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { ScopedDb } from '@qualitek/db/query'
import { tellOperations } from '../../src/index.ts'
import type { ToldOperation } from '../../src/index.ts'
import { fresh, next, openImportDatabase, uploadsOf } from './import-world.ts'
import type { Uploads } from './import-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

let db: WriteDatabase
let at: WriteProject
let boss: Writer
let up: Uploads
beforeAll(async () => {
  db = await openImportDatabase()
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  boss = await db.person(at, ['loader'])
  up = uploadsOf(db, at)
})

/** The page as the person is given it, and with how many queries. */
async function page(
  who: Writer,
): Promise<{ readonly rows: readonly ToldOperation[]; readonly queries: number }> {
  let queries = 0
  const rows = await db.write(at, who, (tx, writer) => {
    const counting = tx.withPlugin({
      transformQuery: ({ node }) => node,
      transformResult: ({ result }) => {
        queries += 1
        return Promise.resolve(result)
      },
    }) as ScopedDb
    return tellOperations(counting, writer, null, { limit: 50, bulk: true })
  })
  return { rows, queries }
}
const listed = async (who: Writer): Promise<readonly ToldOperation[]> => (await page(who)).rows
const rowOf = async (who: Writer, runId: string): Promise<ToldOperation | undefined> =>
  (await listed(who)).find((one) => one.import?.id === runId)
/** As if no part came for longer than one may take. */
const leave = (runId: string): Promise<unknown> =>
  db.owner.query(`update import_run set chunk_at = now() - interval '3 minutes' where id = $1`, [
    runId,
  ])

describe('to whom it is told', () => {
  it('is said by the upload: its name, its numbers, and what they may do', async () => {
    const [ours, theirs] = [fresh(1, { owner: at.us }), fresh(2, { owner: at.them })]
    const run = await up.open(boss)
    await up.send(boss, run, 1, [ours, theirs, fresh(3, { owner: at.them })])
    const people = {
      boss,
      // of every company, and may import
      second: await db.person(at, ['loader']),
      // may undo it and not import: is told the numbers and not the name
      undoer: await db.person(at, ['half_write']),
      // may import and not undo what it opened
      filler: await db.person(at, ['filler']),
      sub: await db.person(at, ['near_loader'], at.us),
    }
    const counts = { planned: 3, opened: 3, changed: 0, refused: 0, texts: 0 }
    const said = { id: run, type: 'crate', status: 'writing', isStale: false }
    const name = 'list.xlsx'
    const expected = {
      boss: { records: 3, import: { canResume: true, canUndo: true, fileName: name, counts } },
      second: { records: 3, import: { canResume: false, canUndo: true, fileName: name, counts } },
      undoer: { records: 3, import: { canResume: false, canUndo: true, fileName: null, counts } },
      filler: { records: 3, import: { canResume: false, canUndo: false, fileName: name, counts } },
      sub: {
        ...{ records: 1 },
        import: { canResume: false, canUndo: false, fileName: null, counts: null },
      },
    }
    for (const [who, { records, import: more }] of Object.entries(expected)) {
      const row = await rowOf(people[who as keyof typeof people], run)
      expect([who, row?.records, row?.import]).toEqual([who, records, { ...said, ...more }])
      expect([row?.state, row?.canRevert]).toEqual(['not_revertible', false])
    }
  })

  it('is nothing at all for whoever sees no record of it', async () => {
    const run = await up.open(boss)
    await up.send(boss, run, 1, [fresh(1, { owner: at.us })], { last: true })
    const [elsewhere, stranger] = [
      await db.person(at, ['near_loader'], at.them),
      await db.person(at, []),
    ]
    expect(await listed(elsewhere)).toEqual([])
    expect(await listed(stranger)).toEqual([])
    // nor of its undoing
    await up.undoAll(boss, run)
    expect(await listed(elsewhere)).toEqual([])
  })
})

describe('how far it is', () => {
  it('goes from being written over half done to undone, and its undoing is not undone from here', async () => {
    const before = await up.open(boss)
    const old = fresh(9, { owner: at.us })
    await up.send(boss, before, 1, [old], { last: true })
    const run = await up.open(boss)
    const state = async (): Promise<readonly unknown[]> => {
      const one = (await rowOf(boss, run))?.import
      return [one?.status, one?.isStale, one?.canResume, one?.canUndo]
    }
    await up.send(boss, run, 1, [next(old.id, 1, { words: '1' })])
    expect(await state()).toEqual(['writing', false, true, true])
    await leave(run)
    expect(await state()).toEqual(['writing', true, true, true])
    await up.send(boss, run, 2, [next(old.id, 2, { words: '2' })], { last: true })
    expect(await state()).toEqual(['done', false, false, true])
    await leave(run)
    expect(await state()).toEqual(['done', false, false, true])

    // half undone there is a revert already, and nobody calls the upload undone
    await up.undo(boss, run, 2)
    expect(await state()).toEqual(['undoing', false, false, true])
    await leave(run)
    expect(await state()).toEqual(['undoing', true, false, true])
    await up.undo(boss, run, 1)
    expect(await state()).toEqual(['undone', false, false, false])

    const rows = await listed(boss)
    expect(rows.map(({ kind, state: is, canRevert }) => [kind, is, canRevert])).toEqual([
      ['revert', 'not_revertible', false],
      ['import', 'not_revertible', false],
      ['import', 'not_revertible', false],
    ])
    expect(rows.map((one) => one.import?.status ?? null)).toEqual([null, 'undone', 'done'])
    expect(rows[0]?.revertsId).toBe(rows[1]?.id)
  })

  it('is said of one that was left as it is', async () => {
    const run = await up.open(boss)
    await up.send(boss, run, 1, [fresh(1, {})])
    await up.stop(boss, run)
    expect((await rowOf(boss, run))?.import).toMatchObject({
      ...{ status: 'stopped', isStale: false, canResume: false, canUndo: true },
    })
  })
})

it('takes as many queries for many uploads as for one', async () => {
  const upload = async (n: number): Promise<void> => {
    await up.send(boss, await up.open(boss), 1, [fresh(n, {})], { last: true })
  }
  await upload(1)
  const one = await page(boss)
  for (const n of [2, 3, 4, 5]) await upload(n)
  const many = await page(boss)
  expect([one.rows.length, many.rows.length]).toEqual([1, 5])
  expect(many.rows.every((row) => row.import !== null)).toBe(true)
  expect(one.queries).toBeGreaterThan(0)
  expect(many.queries).toBe(one.queries)
})
