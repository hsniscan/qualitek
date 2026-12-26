import type { ApiResult } from '../../api/contract.ts'
import type { ReadRecord } from '../../api/records-client.ts'
import { seenIn, type Held, type undo } from './test-held.ts'
import { failure, newId, PERSON, VIEW } from './test-writes.ts'
import type { WriteView } from './write-state.ts'

// A window that deletes a record, or brings it back, and tells the queue what came of it (decision 0023, NK-3), for the
// tests of the queue whose requests wait (`held`).

interface InWindow {
  readonly name?: string
  readonly view?: WriteView
  /** The server does it, and the window is closed before anybody knows. */
  readonly isUnsure?: true
}
const frame = (
  view: WriteView,
): { requestId: string; person: string; columns: readonly string[] } => ({
  ...{ requestId: newId(), person: PERSON, columns: view.columns },
})

/** The person has said yes in the window. */
export async function erase(
  { store, server }: Held,
  id: string,
  { name, view = VIEW, isUnsure }: InWindow = {},
): Promise<void> {
  const asked = store.turn()
  const version = server.records.get(id)?.version ?? 0
  const result = await server.erase('', '', id, { ...frame(view), version })
  if (!result.ok) throw new Error(result.error.code)
  const operation = isUnsure === true ? null : result.data.operationId
  store.removed({ view, record: id, operation, name }, asked)
}
export async function bringBack(
  { store, server }: Held,
  id: string,
  { view = VIEW, isUnsure }: InWindow = {},
): Promise<void> {
  const asked = store.turn()
  const result = await server.bringBack('', '', id, frame(view))
  if (!result.ok) throw new Error(result.error.code)
  const { operationId: operation, record: row } = result.data
  const told = isUnsure === true ? { operation: null, row: null } : { operation, row }
  store.restored({ view, record: id, ...told }, asked)
}

/** The record as the server has it for this person; one in the bin is not there. */
export const readOf = ({ server }: Held, id: string): ApiResult<ReadRecord> => {
  const row = server.rows().find((one) => one.id === id)
  return row === undefined ? failure('not_found') : { ok: true, data: row as ReadRecord }
}

export const isDeleted = ({ server }: Held, id = 'r1'): boolean =>
  server.records.get(id)?.isDeleted === true
export const seesDeleted = ({ store }: Held): readonly string[] => [...store.seen().deleted.keys()]
export const answer = (one: Held, isYes = true, view = VIEW): void => {
  const { question } = seenIn(one, view)
  if (question === null) throw new Error('nothing is asked')
  one.store.answer(question.id, isYes)
}
/** Undone or done again, as far as the server has answered; whoever is asked says yes. Whether they were asked. */
export async function goes(one: Held, press: typeof undo): Promise<boolean> {
  const before = one.undos.length
  press(one)
  const isAsked = seenIn(one).question !== null
  if (isAsked) answer(one)
  if (one.undos.length > before) await one.lastUndo().answer()
  return isAsked
}
