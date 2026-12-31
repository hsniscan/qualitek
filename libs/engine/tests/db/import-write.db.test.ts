// Writing the parts of an upload (decision 0034 §2; X4 to X6, X11, X12, X14, X18, X36).
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { writeChunk } from '../../src/index.ts'
import {
  brokenAfter,
  fresh,
  newVersion,
  next,
  openImportDatabase,
  uploadsOf,
} from './import-world.ts'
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

const count = async (text: string): Promise<number> => {
  const { rows } = await db.owner.query<{ n: number }>(`select count(*)::int as n from ${text}`, [
    at.projectId,
  ])
  return rows[0]?.n ?? -1
}
const operations = (): Promise<number> => count(`operation where project_id = $1`)

it('writes its parts into one operation, and its numbers are those of the records', async () => {
  const run = await up.open(boss)
  expect(await operations()).toBe(0)
  const [a, b, c] = [fresh(1, { words: 'a' }), fresh(2, {}), fresh(3, {})]
  await up.send(boss, run, 1, [a, b])
  expect(await up.look(boss, run)).toMatchObject({ status: 'writing', lastPart: 1, opened: 2 })
  await up.send(boss, run, 2, [next(a.id, 1, { words: 'b' }), next(b.id, 7, { note: 'n' }), c])
  await up.send(boss, run, 3, [], { last: true })
  expect(await up.look(boss, run)).toMatchObject({
    ...{ status: 'done', lastPart: 3, opened: 3, changed: 1, refused: 1, canResume: false },
    ...{ fileName: 'list.xlsx', canUndo: true, isStale: false },
  })
  expect(await operations()).toBe(1)
  // of the record somebody changed since it was compared no cell is written (X18)
  expect((await up.crates()).map(({ data }) => data)).toMatchObject([
    { crate_no: 'C-1', words: 'b' },
    { crate_no: 'C-2' },
    { crate_no: 'C-3' },
  ])
  const { rows } = await db.owner.query<{ first_seq: string | null; last_seq: string | null }>(
    `select first_seq, last_seq from import_chunk where run_id = $1 order by part`,
    [run],
  )
  expect(Number(rows[0]?.last_seq)).toBeLessThan(Number(rows[1]?.first_seq))
  expect(rows[2]).toEqual({ first_seq: null, last_seq: null })
  expect(await brokenAfter(db, at)).toEqual([])
})

it('gives the answer of a part that comes again, one after the other and at the same moment', async () => {
  const run = await up.open(boss)
  const row = fresh(1, {})
  const [one, two] = await Promise.all([up.send(boss, run, 1, [row]), up.send(boss, run, 1, [row])])
  const replayed = [one, two].map((x) => x.outcome === 'written' && x.response.replayed)
  expect(replayed.toSorted()).toEqual([false, true])
  expect(one).toMatchObject({ response: { written: [{ id: row.id, version: 1 }] } })
  expect(two).toMatchObject({ response: { written: [{ id: row.id, version: 1 }] } })
  const other = await up.send(boss, run, 1, [fresh(2, {})], { digest: 'other' })
  expect(other.outcome).toBe('chunk_taken')
  expect((await up.send(boss, run, 3, [fresh(2, {})])).outcome).toBe('chunk_out_of_order')
  await up.send(boss, run, 2, [], { last: true })
  expect(await up.send(boss, run, 2, [], { last: true })).toMatchObject({
    response: { replayed: true, run: { status: 'done' } },
  })
  expect((await up.send(boss, run, 3, [fresh(2, {})])).outcome).toBe('not_resumable')
  expect(await up.crates()).toHaveLength(1)
})

it('leaves nothing of a part whose transaction is lost after everything was written, and takes it again', async () => {
  const run = await up.open(boss)
  const row = fresh(1, {})
  const lost = db.write(at, boss, async (tx, writer) => {
    const { outcome } = await writeChunk(tx, writer, {
      ...{ runId: run, part: 1, rows: [row], last: false, digest: '1' },
      ...{ person: boss.userId, planned: 1 },
    })
    throw new Error(`lost: ${outcome}`)
  })
  await expect(lost).rejects.toThrow('lost: written')
  expect(await up.look(boss, run)).toMatchObject({ lastPart: 0, opened: 0, nextUndo: null })
  expect(await count(`import_chunk where project_id = $1`)).toBe(0)
  expect(await operations()).toBe(0)
  expect(await up.crates()).toEqual([])
  expect(await up.send(boss, run, 1, [row])).toMatchObject({ response: { replayed: false } })
  expect(await up.look(boss, run)).toMatchObject({ lastPart: 1, opened: 1 })
  expect(await up.crates()).toHaveLength(1)
})

it('goes on after a part that was refused as a whole, and asks its person, company and version all the same', async () => {
  const run = await up.open(boss)
  const bad = { ...fresh(4, {}), values: {} }
  const refused = await up.send(boss, run, 1, [bad])
  expect(refused).toMatchObject({
    response: { refused: [{ row: 4, code: 'validation_failed', fields: [{ path: 'crate_no' }] }] },
  })
  expect(await operations()).toBe(0)
  const move = (party: string): Promise<unknown> =>
    db.owner.query('update project_member set party_id = $1 where user_id = $2', [
      party,
      boss.userId,
    ])
  await move(at.them)
  expect((await up.send(boss, run, 2, [fresh(1, {})])).outcome).toBe('party_changed')
  // nor is what was answered before given again
  expect((await up.send(boss, run, 1, [bad])).outcome).toBe('party_changed')
  await move(at.us)
  await newVersion(db, at)
  expect((await up.send(boss, run, 2, [fresh(1, {})])).outcome).toBe('definition_changed')
  expect(await up.stop(boss, run)).toBe('stopped')
  expect(await up.stop(boss, run)).toBe('stopped')
  expect(await up.look(boss, run)).toMatchObject({ status: 'stopped', isStale: false })
  expect((await up.send(boss, run, 2, [fresh(1, {})])).outcome).toBe('not_resumable')
  expect(await up.crates()).toEqual([])
})

it('is nobody else’s: neither its parts nor their answers nor its end', async () => {
  const run = await up.open(boss)
  await up.send(boss, run, 1, [fresh(1, {})])
  const other = await db.person(at, ['loader'])
  expect((await up.send(other, run, 1, [])).outcome).toBe('not_found')
  expect((await up.send(other, run, 2, [fresh(2, {})])).outcome).toBe('not_found')
  expect(await up.stop(other, run)).toBe('not_found')
  await expect(up.open(other, 'crates', run)).rejects.toThrow('not_found')
  // an id of another project is not told to be taken
  const elsewhere = await db.project()
  const there = uploadsOf(db, elsewhere)
  const stranger = await db.person(elsewhere, ['loader'])
  await expect(there.open(stranger, 'crates', run)).rejects.toThrow('not_found')
  expect(await there.look(stranger, run)).toBeNull()
  expect(await up.look(other, run)).toMatchObject({ fileName: 'list.xlsx', fileHash: null })
  // they may undo it: the numbers are theirs to know, the name is not
  const narrow = await db.person(at, ['half_write'])
  expect(await up.look(narrow, run)).toMatchObject({
    ...{ fileName: null, canResume: false, canUndo: true, opened: 1, lastPart: 1, nextUndo: 1 },
  })
})

it('tells no number to who is not told the name and may not undo it', async () => {
  const run = await up.open(boss)
  const rows = [fresh(1, { owner: at.us }), fresh(2, { owner: at.them })]
  await up.send(boss, run, 1, rows, { last: true })
  const sub = await db.person(at, ['near_loader'], at.us)
  expect(await up.look(sub, run)).toEqual({
    ...{ id: run, type: 'crate', status: 'done', isStale: false },
    ...{ canResume: false, canUndo: false, fileName: null, fileHash: null },
    ...{ planned: null, opened: null, changed: null, refused: null, texts: null },
    ...{ lastPart: null, nextUndo: null },
  })
})

it('says that it was left when no part came for two minutes', async () => {
  const run = await up.open(boss)
  await db.owner.query(
    `update import_run set chunk_at = now() - interval '119 seconds' where id = $1`,
    [run],
  )
  expect(await up.look(boss, run)).toMatchObject({ isStale: false })
  await db.owner.query(
    `update import_run set chunk_at = now() - interval '121 seconds' where id = $1`,
    [run],
  )
  expect(await up.look(boss, run)).toMatchObject({ isStale: true, canResume: true })
})

it('writes for a subcontractor only what is theirs, opens nothing and gives no link to what they do not see', async () => {
  const run = await up.open(boss)
  const [ours, theirs] = [fresh(1, { owner: at.us }), fresh(2, { owner: at.them })]
  await up.send(boss, run, 1, [ours, theirs])
  const { rows: boxes } = await db.owner.query<{ id: string }>(
    `insert into record (id, account_id, project_id, type, key, data, definition_version_id, created_by, updated_by, party_id)
     values (gen_random_uuid(), $1, $2, 'box', 'B-1', jsonb_build_object('holder', $3::text), $4, $5, $5, $3::uuid) returning id`,
    [at.accountId, at.projectId, at.them, at.versionId, boss.userId],
  )
  const sub = await db.person(at, ['near_loader'], at.us)
  const own = await up.open(sub)
  const sent = await up.send(sub, own, 1, [
    next(ours.id, 1, { words: 'mine' }, 1),
    next(theirs.id, 1, { words: 'not mine' }, 2),
    fresh(3, { owner: at.us }),
  ])
  expect(sent).toMatchObject({
    response: {
      written: [{ id: ours.id }],
      refused: [{ code: 'not_found' }, { code: 'no_create' }],
    },
  })
  const linked = await up.send(sub, own, 2, [next(ours.id, 2, { shelf: { id: boxes[0]?.id } })])
  expect(linked).toMatchObject({ response: { written: [], refused: [{ row: 1 }] } })
  expect((await up.crates()).map(({ data }) => data['words'])).toEqual(['mine', undefined])
})

it('leaves the upload of a narrow role as it is beside a wide one that imports nothing', async () => {
  const run = await up.open(boss)
  const [ours, theirs] = [fresh(1, { owner: at.us }), fresh(2, { owner: at.them })]
  await up.send(boss, run, 1, [ours, theirs])
  // the wide one does everything the narrow one does, but for the import
  const both = await db.person(at, ['near_loader', 'half_write'], at.us)
  const own = await up.open(both)
  const sent = await up.send(both, own, 1, [
    next(ours.id, 1, { words: 'mine' }, 1),
    next(theirs.id, 1, { words: 'not mine' }, 2),
    fresh(3, { owner: at.us }),
  ])
  expect(sent).toMatchObject({
    response: {
      written: [{ id: ours.id }],
      refused: [{ row: 2, code: 'forbidden' }, { code: 'no_create' }],
    },
  })
  expect((await up.crates()).map(({ data }) => data['words'])).toEqual(['mine', undefined])
  // by hand the wide role writes there all the same
  expect((await up.edit(both, theirs.id, { words: 'by hand' })).outcome).toBe('written')
  expect(await brokenAfter(db, at)).toEqual([])
})

it('needs one role that imports and writes: two halves are no whole', async () => {
  const halves = await db.person(at, ['half_import', 'half_write'])
  await expect(up.open(halves)).rejects.toThrow('forbidden')
  const run = await up.open(boss)
  await db.owner.query('update project_member set role_keys = $1 where user_id = $2', [
    ['half_import', 'half_write'],
    boss.userId,
  ])
  expect(await up.send(boss, run, 1, [fresh(1, {})])).toMatchObject({
    response: { written: [], refused: [{ code: 'no_create' }] },
  })
  await db.owner.query('update project_member set role_keys = $1 where user_id = $2', [
    ['half_write'],
    boss.userId,
  ])
  expect((await up.send(boss, run, 1, [fresh(1, {})])).outcome).toBe('forbidden')
})

it('opens nothing by an entry that updates, nothing of another type, and too much of nothing', async () => {
  const run = await up.open(boss, 'crates_again')
  const refused = await up.send(boss, run, 1, [fresh(1, {})])
  expect(refused).toMatchObject({ response: { written: [], refused: [{ code: 'no_create' }] } })
  await expect(up.open(boss, 'no_such_entry')).rejects.toThrow('unknown_import')
  const both = await up.open(boss)
  const box = { ...fresh(1, {}), type: 'box' }
  expect(await up.send(boss, both, 1, [box])).toMatchObject({
    response: {
      written: [],
      refused: [{ row: 1, code: 'no_create' }],
    },
  })
  const many = Array.from({ length: 401 }, (_v, i) => fresh(i + 1, {}))
  expect((await up.send(boss, both, 2, many)).outcome).toBe('too_large')
})
