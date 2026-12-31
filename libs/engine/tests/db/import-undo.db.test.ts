// Undoing an upload part by part (decision 0034 §2; X6 to X10, X14).
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { IMPORT_LIMITS, importRunsOf, undoOperation } from '../../src/index.ts'
import type { ImportRow } from '../../src/index.ts'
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

/** A crate that was there before, with its words. */
async function crateBefore(words: string): Promise<string> {
  const row = fresh(50, { words })
  const run = await up.open(boss)
  await up.send(boss, run, 1, [row], { last: true })
  return row.id
}
const wordsOf = async (id: string): Promise<unknown> =>
  (await up.crates()).find((one) => one.id === id)?.data['words'] ?? null
const reverts = async (): Promise<readonly { id: string; part: number; by: string }[]> => {
  const { rows } = await db.owner.query<{ id: string; part: number; by: string }>(
    `select id, revert_part as part, actor_id as by from operation
      where project_id = $1 and kind = 'revert' order by revert_part`,
    [at.projectId],
  )
  return rows
}

it('goes from the last part to the first, in one operation, and leaves what there was', async () => {
  const old = await crateBefore('1')
  const before = await up.crates()
  const run = await up.open(boss)
  const [a, b] = [fresh(1, {}), fresh(2, {})]
  await up.send(boss, run, 1, [a, next(old, 1, { words: '2' })])
  await up.send(boss, run, 2, [
    { ...b, values: { crate_no: 'C-2', inside: { id: a.id } } } as ImportRow,
    next(old, 2, { words: '5' }),
  ])
  await up.send(boss, run, 3, [], { last: true })
  expect((await up.undo(boss, run, 1)).outcome).toBe('chunk_out_of_order')
  expect(await up.undo(boss, run, 3)).toMatchObject({ response: { reverted: 0 } })
  expect(await up.undo(boss, run, 2)).toMatchObject({
    response: { reverted: 2, skipped: [], run: { status: 'undoing', nextUndo: 1 } },
  })
  expect(await wordsOf(old)).toBe('2')
  // not undone yet, although there is an operation that undid some of it
  expect(await up.look(boss, run)).toMatchObject({ status: 'undoing' })
  expect((await up.send(boss, run, 4, [fresh(3, {})])).outcome).toBe('not_resumable')
  const last = await up.undo(boss, run, 1)
  expect(last).toMatchObject({ response: { reverted: 2, run: { status: 'undone' } } })
  expect(await up.undo(boss, run, 1)).toEqual({
    ...last,
    response: { ...(last.outcome === 'undone' ? last.response : {}), replayed: true },
  })
  const live = (await up.crates()).filter(({ deleted }) => !deleted)
  expect(live.map(({ data }) => data)).toEqual(before.map(({ data }) => data))
  expect(await reverts()).toHaveLength(1)
  expect(await up.check(boss, run)).toEqual({ outcome: 'already_undone' })
  expect(await brokenAfter(db, at)).toEqual([])
})

it('leaves what was written between two parts: 1, 2, 3, 2 becomes 3', async () => {
  const old = await crateBefore('1')
  const other = await db.person(at, ['loader'])
  const run = await up.open(boss)
  await up.send(boss, run, 1, [next(old, 1, { words: '2' })])
  await up.edit(other, old, { words: '3' })
  await up.send(boss, run, 2, [next(old, 3, { words: '2' })], { last: true })
  expect(await up.check(boss, run)).toMatchObject({ response: { ok: true, changedSince: 1 } })
  const all = await up.undoAll(boss, run)
  expect(await wordsOf(old)).toBe('3')
  expect(all).toMatchObject([
    { response: { skipped: [] } },
    {
      response: {
        skipped: [{ id: old, code: 'changed', whole: false, fields: [{ path: 'words' }] }],
      },
    },
  ])
})

it('leaves what the person did by hand since, asked by the order of the changes and not by the value', async () => {
  const old = await crateBefore('1')
  const run = await up.open(boss)
  const [touched, alone] = [fresh(1, {}), fresh(2, {})]
  await up.send(boss, run, 1, [touched, alone, next(old, 1, { words: '2', note: 'n' })], {
    last: true,
  })
  await up.edit(boss, touched.id, { note: 'by hand' })
  await up.edit(boss, old, { words: '3' })
  await up.edit(boss, old, { words: '2' })
  expect(await up.check(boss, run)).toMatchObject({
    response: { ok: true, next: null, changedSince: 2 },
  })
  const [undone] = await up.undoAll(boss, run)
  expect(undone).toMatchObject({ response: { reverted: 2 } })
  expect(undone?.outcome === 'undone' ? undone.response.skipped : []).toEqual([
    { type: 'crate', id: touched.id, code: 'changed', whole: true, fields: [] },
    { type: 'crate', id: old, code: 'changed', whole: false, fields: [{ path: 'words' }] },
  ])
  const now = new Map((await up.crates()).map((one) => [one.id, one]))
  expect(now.get(touched.id)).toMatchObject({ deleted: false, data: { note: 'by hand' } })
  expect(now.get(alone.id)?.deleted).toBe(true)
  expect(now.get(old)?.data).toMatchObject({ words: '2' })
  expect(now.get(old)?.data['note'] ?? null).toBeNull()
})

it('is finished by somebody else in an operation of their own, who is not told what stayed for the first', async () => {
  const run = await up.open(boss)
  const [a, b] = [fresh(1, {}), fresh(2, {})]
  await up.send(boss, run, 1, [a])
  await up.send(boss, run, 2, [b])
  await up.edit(boss, b.id, { note: 'x' })
  await up.edit(boss, a.id, { note: 'x' })
  const third = fresh(3, {})
  await up.send(boss, run, 3, [third])
  await up.send(boss, run, 4, [fresh(4, {})])
  await up.undo(boss, run, 4)
  await db.owner.query('update project_member set party_id = $1 where user_id = $2', [
    at.them,
    boss.userId,
  ])
  await up.undo(boss, run, 3)
  const other = await db.person(at, ['half_write'])
  expect(await up.undo(other, run, 2)).toMatchObject({
    response: { skipped: [{ id: b.id }], run: { fileName: null } },
  })
  expect(await up.undo(boss, run, 2)).toMatchObject({ response: { replayed: true, skipped: [] } })
  await up.undo(other, run, 1)
  // another company of the same person is another operation as well
  expect((await reverts()).map(({ part, by }) => [part, by])).toEqual([
    [0, boss.userId],
    [1, boss.userId],
  ])
  expect(await up.look(boss, run)).toMatchObject({ status: 'undone' })
})

it('does not begin for whoever may not undo one record of it, however they ask', async () => {
  const run = await up.open(boss)
  const [ours, theirs] = [fresh(1, { owner: at.us }), fresh(2, { owner: at.them })]
  await up.send(boss, run, 1, [ours, theirs])
  await up.send(boss, run, 2, [], { last: true })
  const sub = await db.person(at, ['near_loader'], at.us)
  expect(await up.check(sub, run)).toMatchObject({ response: { ok: false, changedSince: 0 } })
  // the last part wrote nothing: to undo it would keep the upload from going on
  expect((await up.undo(sub, run, 2)).outcome).toBe('forbidden')
  expect(await up.look(boss, run)).toMatchObject({ status: 'done', nextUndo: 2 })
  expect((await up.crates()).every(({ deleted }) => !deleted)).toBe(true)
  const stranger = await db.person(at, [])
  expect((await up.undo(stranger, run, 2)).outcome).toBe('not_found')
})

it('of who may not delete takes back what nobody else has touched, and their own work stays', async () => {
  const filler = await db.person(at, ['filler'])
  const run = await up.open(filler)
  const [mine, plain] = [fresh(1, {}), fresh(2, {})]
  await up.send(filler, run, 1, [mine, plain], { last: true })
  await up.edit(filler, mine.id, { note: 'x' })
  expect(await up.check(filler, run)).toMatchObject({ response: { ok: true, changedSince: 1 } })
  const second = await up.open(filler)
  const theirs = fresh(3, {})
  await up.send(filler, second, 1, [theirs], { last: true })
  await up.edit(boss, theirs.id, { note: 'y' })
  expect(await up.check(filler, second)).toMatchObject({ response: { ok: false } })
  expect((await up.undo(filler, second, 1)).outcome).toBe('forbidden')
  expect(await up.undo(filler, run, 1)).toMatchObject({
    response: { reverted: 1, skipped: [{ id: mine.id, code: 'changed' }] },
  })
})

it('is undone in no other way, nor is its undoing', async () => {
  const run = await up.open(boss)
  await up.send(boss, run, 1, [fresh(1, {})])
  await up.send(boss, run, 2, [fresh(2, {})])
  const { rows } = await db.owner.query<{ operation_id: string }>(
    'select operation_id from import_run where id = $1',
    [run],
  )
  const revert = (operationId: string): Promise<string> =>
    db.write(at, boss, async (tx, writer) => {
      const asked = { operationId, requestId: randomUUID(), person: boss.userId, people: null }
      return (await undoOperation(tx, writer, asked)).outcome
    })
  const operation = rows[0]?.operation_id ?? ''
  expect(await revert(operation)).toBe('not_revertible')
  await up.undo(boss, run, 2)
  expect(await revert((await reverts())[0]?.id ?? '')).toBe('not_revertible')
  const views = await db.write(at, boss, (tx, writer) => importRunsOf(tx, writer, [operation]))
  expect(views.get(operation)).toMatchObject({ id: run, status: 'undoing' })
})

it('of an upload without a part is its end', async () => {
  const run = await up.open(boss)
  expect(await up.undo(boss, run, 0)).toMatchObject({ response: { run: { status: 'undone' } } })
  expect(await up.undo(boss, run, 0)).toMatchObject({ response: { replayed: true } })
  expect((await up.send(boss, run, 1, [])).outcome).toBe('not_resumable')
})

it.each(['the same person', 'somebody else'])(
  'comes in between while part after part is written: %s, three times of three',
  async (who) => {
    const other = who === 'the same person' ? boss : await db.person(at, ['loader'])
    for (let turn = 0; turn < 3; turn += 1) {
      const run = await up.open(boss)
      let last = 0
      const writing = (async (): Promise<string> => {
        for (let part = 1; part < 200; part += 1) {
          const rows = Array.from({ length: 20 }, (_v, i) =>
            fresh(turn * 10_000 + part * 100 + i, {}),
          )
          const sent = await up.send(boss, run, part, rows)
          if (sent.outcome !== 'written') return sent.outcome
          last = part
          await new Promise((resolve) => setTimeout(resolve, IMPORT_LIMITS.pauseMs))
        }
        return 'never'
      })()
      while (last < 2) await new Promise((resolve) => setTimeout(resolve, 20))
      for (let done = false; !done;) {
        const next = (await up.look(other, run))?.nextUndo ?? 0
        done = (await up.undo(other, run, next)).outcome === 'undone'
      }
      expect(await writing).toBe('not_resumable')
      await up.undoAll(other, run)
      expect((await up.crates()).filter(({ deleted }) => !deleted)).toEqual([])
    }
  },
  60_000,
)

it('of more records than one operation may have is undone all the same', async () => {
  const before = await crateBefore('1')
  const run = await up.open(boss)
  const parts = 26
  for (let part = 1; part <= parts; part += 1)
    await up.send(
      boss,
      run,
      part,
      Array.from({ length: 400 }, (_v, i) => fresh(part * 1000 + i, {})),
      { last: part === parts },
    )
  expect(await up.look(boss, run)).toMatchObject({ opened: 10_400, status: 'done' })
  let asked = 0
  for (let from: number | null = null; ; asked += 1) {
    const checked = await up.check(boss, run, from)
    if (checked.outcome !== 'checked' || !checked.response.ok) throw new Error('no')
    from = checked.response.next
    if (from === null) break
  }
  expect(asked).toBe(8)
  expect(await up.undoAll(boss, run)).toHaveLength(parts)
  const live = (await up.crates()).filter(({ deleted }) => !deleted)
  expect(live.map(({ id }) => id)).toEqual([before])
  expect(await reverts()).toHaveLength(1)
}, 120_000)

it('and the work of others on the same records do not stand in each other’s way', async () => {
  const other = await db.person(at, ['loader'])
  const run = await up.open(boss)
  const parts = Array.from({ length: 4 }, (_v, part) =>
    Array.from({ length: 50 }, (_w, i) => fresh((part + 1) * 100 + i, {})),
  )
  for (const [i, rows] of parts.entries()) await up.send(boss, run, i + 1, rows)
  const touched = parts.flatMap((rows) => rows.slice(0, 5)).map(({ id }) => id)
  const edits = touched.map((id) => up.edit(other, id, { note: 'by hand' }))
  const undone = await up.undoAll(boss, run)
  const written = (await Promise.all(edits)).map(
    (wrote) => wrote.outcome === 'written' && wrote.written.length === 1,
  )
  expect(undone.every(({ outcome }) => outcome === 'undone')).toBe(true)
  // whoever came first: an edit that was written stands, and what was thrown away was edited by nobody
  const live = (await up.crates()).filter(({ deleted }) => !deleted).map(({ id }) => id)
  expect(live.toSorted()).toEqual(touched.filter((_id, i) => written[i]).toSorted())
  expect(await brokenAfter(db, at)).toEqual([])
}, 60_000)
