// Texts that do not fit their fields, from the part of an upload to the record and back (decision 0034 §2, §4a).
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { readHistory, readRecord } from '../../src/index.ts'
import type { ChunkWritten, ImportRow } from '../../src/index.ts'
import { brokenAfter, fresh, next, openImportDatabase, uploadsOf } from './import-world.ts'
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

const withTexts = (row: ImportRow, texts: Record<string, string>): ImportRow => ({ ...row, texts })
const dataOf = async (id: string): Promise<unknown> =>
  (await up.crates()).find((one) => one.id === id)?.data
const partTexts = async (run: string): Promise<readonly unknown[]> => {
  const { rows } = await db.owner.query<{ texts: unknown }>(
    `select reply -> 'texts' as texts from import_chunk where run_id = $1 order by part`,
    [run],
  )
  return rows.map(({ texts }) => texts)
}
const answered = (
  sent: ChunkWritten,
): Extract<ChunkWritten, { outcome: 'written' }>['response'] => {
  if (sent.outcome !== 'written') throw new Error(sent.outcome)
  return sent.response
}

it('writes them, says which were not written, and gives the same answer again', async () => {
  const run = await up.open(boss)
  const [a, b, c] = [fresh(1, {}), fresh(2, { packed: '2026-05-02' }), fresh(3, {})]
  const rows = [
    withTexts(a, { packed: 'K-014', shelf: 'B-9' }),
    withTexts(b, { packed: 'later', size: '%?' }),
    // where none can stand: a plain text takes any
    withTexts(c, { words: '?', size: '?' }),
  ]
  const first = answered(await up.send(boss, run, 1, rows))
  expect(first).toMatchObject({
    written: [{ id: a.id }, { id: b.id }],
    kept: [{ id: b.id, row: 2, path: 'packed' }],
    refused: [
      { row: 3, code: 'validation_failed', fields: [{ path: 'words', code: 'not_supported' }] },
    ],
    run: { opened: 2, refused: 1, texts: 3 },
  })
  expect(await dataOf(a.id)).toEqual({ crate_no: 'C-1', $text: { packed: 'K-014', shelf: 'B-9' } })
  expect(await dataOf(b.id)).toEqual({
    ...{ crate_no: 'C-2', packed: '2026-05-02' },
    $text: { size: '%?' },
  })
  // the answer that was lost: the very same, and nothing is written or counted twice
  expect(answered(await up.send(boss, run, 1, rows))).toEqual({ ...first, replayed: true })
  // a value stands by now where the text would: the record is not written at all, and none is counted
  const second = answered(
    await up.send(boss, run, 2, [withTexts(next(b.id, 1, {}, 7), { packed: 'x' })]),
  )
  expect(second).toMatchObject({
    ...{ written: [], unchanged: [b.id], kept: [{ id: b.id, row: 7, path: 'packed' }] },
    run: { texts: 3, changed: 0 },
  })
  expect(await partTexts(run)).toEqual([3, 0])
  expect(await brokenAfter(db, at)).toEqual([])
})

it('takes them back with the part, but not where somebody has worked since, and says so', async () => {
  const [old, fixed] = [fresh(1, {}), fresh(2, {})]
  await up.send(boss, await up.open(boss), 1, [withTexts(old, { size: 'A' }), fixed], {
    last: true,
  })
  const before = await dataOf(old.id)
  const run = await up.open(boss)
  await up.send(boss, run, 1, [
    withTexts(next(old.id, 1, {}), { packed: 'K-014', size: 'B' }),
    withTexts(next(fixed.id, 1, { note: 'n' }), { packed: 'K-015', size: 'C' }),
  ])
  await up.send(boss, run, 2, [], { last: true })
  await up.edit(boss, fixed.id, { packed: '2026-05-02' })
  expect(await up.check(boss, run)).toMatchObject({ response: { ok: true, changedSince: 1 } })
  const undone = await up.undoAll(boss, run)
  expect(undone).toMatchObject([
    { response: { reverted: 0 } },
    {
      response: {
        reverted: 2,
        skipped: [{ id: fixed.id, code: 'changed', whole: false, fields: [{ path: 'packed' }] }],
      },
    },
  ])
  expect(await dataOf(old.id)).toEqual(before)
  expect(await dataOf(fixed.id)).toEqual({ crate_no: 'C-2', packed: '2026-05-02' })
  expect(await brokenAfter(db, at)).toEqual([])
})

it('brings no text back that a value of the upload replaced and somebody emptied since', async () => {
  const old = fresh(1, {})
  await up.send(boss, await up.open(boss), 1, [withTexts(old, { packed: 'A' })], { last: true })
  const run = await up.open(boss)
  await up.send(boss, run, 1, [next(old.id, 1, { packed: '2026-05-02' })], { last: true })
  await up.edit(boss, old.id, { packed: null })
  const [undone] = await up.undoAll(boss, run)
  expect(undone?.outcome === 'undone' ? undone.response.skipped : []).toEqual([
    { type: 'crate', id: old.id, code: 'changed', whole: false, fields: [{ path: 'packed' }] },
  ])
  expect(await dataOf(old.id)).toEqual({ crate_no: 'C-1' })
})

it('is not told to who does not see the field, neither the text nor that there is one', async () => {
  const blind = await db.person(at, ['blind_loader'])
  const run = await up.open(boss)
  const row = fresh(1, {})
  await up.send(boss, run, 1, [withTexts(row, { packed: 'SECRET', size: 'B' })], { last: true })
  const seen = await db.write(at, blind, async (tx, reader) => {
    const grant = reader.access.record('crate', 'read')
    if (grant === null) throw new Error('no grant')
    const record = await readRecord(tx, reader, grant, row.id)
    const history = await readHistory(tx, reader, grant, row.id, { limit: 50 })
    return { texts: record?.texts, all: JSON.stringify([record, history]) }
  })
  expect(seen.texts).toEqual({ size: 'B' })
  expect(seen.all).not.toContain('SECRET')
  expect(seen.all).not.toContain('packed')
  // theirs: a field that is closed to them says the same as one there is not
  const own = await up.open(blind)
  const said = async (part: number, path: string): Promise<string> => {
    const sent = await up.send(blind, own, part, [withTexts(fresh(9, {}), { [path]: 'x' })])
    return JSON.stringify(
      answered(sent).refused.map(({ code, fields }) => [code, fields]),
    ).replaceAll(path, '*')
  }
  const closed = await said(1, 'packed')
  expect(closed).toContain('not_supported')
  expect(closed).toBe(await said(2, 'no_field'))
})
