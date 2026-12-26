import type { ApiResult } from '../../api/contract.ts'
import type { ReadRecord } from '../../api/records-client.ts'
import { seenIn, type Held, type undo } from './test-held.ts'
import { failure, newId, PERSON, SPOTS, VIEW, type SpotName } from './test-writes.ts'
import { changesOf, plainOf } from './cell-spot.ts'
import type { StepCell } from './steps.ts'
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

type Cells = Readonly<Partial<Record<SpotName, string | null>>>
const spotsOf = (cells: Cells): readonly (readonly [SpotName, string | null])[] =>
  Object.entries(cells) as [SpotName, string | null][]
export const asChanges = (cells: Cells): object =>
  changesOf(spotsOf(cells).map(([spot, value]) => ({ spot: SPOTS[spot], value })))
/** What the queue is told of them; `before`: as the window had read the record. */
export const asCells = (cells: Cells, before: Cells): readonly StepCell[] =>
  spotsOf(cells).map(([spot, value]) => ({
    ...{ spot: SPOTS[spot], value: plainOf(value), bases: [plainOf(before[spot] ?? null)] },
  }))

/** Several cells of the record are written at once. `isLeft`: the page was left before the answer. */
export async function change(
  { store, server }: Held,
  id: string,
  cells: Cells,
  { name, view = VIEW, isUnsure, isLeft }: InWindow & { readonly isLeft?: true } = {},
): Promise<void> {
  const asked = store.turn()
  const { version = 0, fields = {} } = server.records.get(id) ?? {}
  const { requestId: request, ...rest } = frame(view)
  const from = { view, record: id, name, request }
  if (isLeft === true) store.changed({ ...from, became: { is: 'under_way' } }, asked)
  const body = { ...rest, requestId: request, version, changes: asChanges(cells) }
  const result = await server.update('', '', id, body)
  if (!result.ok) throw new Error(result.error.code)
  const { operationId: operation, record: row, warnings } = result.data
  const written = { operation, row, warnings, over: version, cells: asCells(cells, fields) }
  store.changed(
    { ...from, became: isUnsure === true ? { is: 'unsure' } : { is: 'written', ...written } },
    asked,
  )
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
