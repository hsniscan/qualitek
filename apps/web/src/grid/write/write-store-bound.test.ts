import { expect, it } from 'vitest'
import {
  codeOf,
  held,
  noticeOf,
  redo,
  saved,
  seenIn,
  stored,
  undo,
  type Held,
} from './test-held.ts'
import { OTHER_VIEW, VIEW } from './test-writes.ts'

// A text was linked on many records at once (decision 0034 §4a): Ctrl+Z says where that is undone, and does not go past
// it to what is older.

const LINKED = { id: 'b1', view: VIEW.id }
async function linked(): Promise<Held> {
  const all = await held({ day: 'D0' })
  await saved(all, 'r1', 'day', 'D1')
  all.store.bound(LINKED, true)
  return all
}

it('undoes nothing, however often it is pressed, and says where it is undone', async () => {
  const all = await linked()
  for (let i = 0; i < 3; i += 1) undo(all)
  expect([all.undos, codeOf(all), seenIn(all).canUndo]).toEqual([[], 'bound', true])
  redo(all)
  expect([all.undos, codeOf(all)]).toEqual([[], 'none'])
  expect(stored(all.server, 'r1', 'day')).toBe('D1')
})

it('says of values that were accepted that it was that', async () => {
  const all = await held({ day: 'D0' })
  await saved(all, 'r1', 'day', 'D1')
  all.store.bound(LINKED, true, 'accepted')
  undo(all)
  expect([all.undos, codeOf(all)]).toEqual([[], 'accepted'])
})

it('undoes first what was typed since', async () => {
  const all = await linked()
  await saved(all, 'r2', 'day', 'D2')
  undo(all)
  await all.lastUndo().answer()
  expect(stored(all.server, 'r2', 'day')).toBe('D0')
  undo(all)
  expect([all.undos.length, codeOf(all)]).toEqual([1, 'bound'])
})

it('undoes what is older once the linking is undone or the table is left', async () => {
  const all = await linked()
  undo(all)
  all.store.bound(LINKED, false)
  expect(noticeOf(all)).toBeNull()
  undo(all)
  await all.lastUndo().answer()
  expect(stored(all.server, 'r1', 'day')).toBe('D0')
})

it('is of its own table, and is there after the rights have changed', async () => {
  const all = await linked()
  expect(seenIn(all, OTHER_VIEW).canUndo).toBe(false)
  all.store.forgetRead()
  undo(all)
  expect([all.undos, codeOf(all)]).toEqual([[], 'bound'])
})

it('does not do again what was undone before it', async () => {
  const all = await held({ day: 'D0' })
  await saved(all, 'r1', 'day', 'D1')
  undo(all)
  await all.lastUndo().answer()
  all.store.bound(LINKED, true)
  expect(seenIn(all).canRedo).toBe(false)
})
