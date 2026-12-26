import type { ApiResult } from '../../api/contract.ts'
import { valueAt } from './cell-spot.ts'
import {
  createServer,
  newId,
  PERSON,
  rig,
  rowOfFields,
  settled,
  SPOTS,
  storeOn,
  VIEW,
  type SpotName,
} from './test-writes.ts'
import { asCells, asChanges } from './test-window.ts'
import type { SeenRow } from './writes-seen.ts'

// One record, one person, and a few things done in it one after the other. Either each has its answer before the next
// one is done, or the first request is on its way all the while and the others wait for it (write-order.test.ts).

export type Value = string | null
export type Act =
  | { readonly is: 'type'; readonly spot: SpotName; readonly value: Value }
  /** Several cells at once in a window (decision 0023, NK-3 §4), which they leave as soon as it is on its way. */
  | { readonly is: 'window'; readonly cells: Readonly<Partial<Record<SpotName, string>>> }
  | { readonly is: 'undo' | 'redo' }
  /** The request that is on its way has its answer, and the next one goes. */
  | { readonly is: 'answer' }

/** What a rule makes of the size; undefined: no row of it fits. */
export type Rule = (size: Value) => string | undefined
export interface Start {
  readonly rule: Rule
  /** Saved one after the other before the first act. */
  readonly saved: readonly (readonly [SpotName, Value])[]
  /** What somebody else writes then, without this person seeing it. */
  readonly theirs?: Partial<Record<SpotName, Value>>
  /** It is on its way when the others are done. */
  readonly first: Act
}

export interface Outcome {
  /** What the server has in the end, and in which cells it is of a rule. */
  readonly stands: string
  /** What of it is drawn otherwise. */
  readonly misdrawn: readonly SpotName[]
  /** The person was told that something was not done, or is asked. */
  readonly isTold: boolean
  /** So many presses had nothing to undo or to do again, and it was said so. */
  readonly forNothing: number
  /** Presses that did nothing, by their places: a window was still at work, and it was said so. */
  readonly tooEarly: readonly number[]
  /** Of what was typed that for which nothing went to the server, by its place among the acts: it changed nothing. */
  readonly idle: readonly number[]
  /** The last act was to type: that stands there, or is asked about. */
  readonly isLastKept: boolean
  /** Presses that undo something once all is saved; and what stands after the last of them. */
  readonly steps: number
  readonly undone: string
  readonly requests: number
  /** Cells that were counted as not saved when the last of the acts was done. */
  readonly unsaved: number
}

export const isPress = ({ is }: Act): boolean => is === 'undo' || is === 'redo'

const RECORD = 'r1'
const WATCHED = ['size', 'material', 'day', 'heat'] as const
/** More than any of them needs. */
const MOST = 60

export async function outcomeOf(
  { rule, saved, theirs, first }: Start,
  acts: readonly Act[],
  { isInstant }: { readonly isInstant: boolean },
): Promise<Outcome> {
  const server = createServer()
  server.records.set(RECORD, { version: 1, fields: { no: 'N1', size: '0', day: 'D' } })
  // Whose the material is goes by its number at the server (decision 0030, section 4), and not by how it reads.
  const given = (size: Value, material: Value, isOfRule: boolean): Value =>
    material !== null && !isOfRule ? material : (rule(size) ?? (isOfRule ? null : material))
  server.rules.fill = ({ size, material: said }, { material = null }, ruled) => {
    if (said !== undefined || size === undefined) return {}
    return { material: given(size, material, ruled.has('material')) }
  }
  server.rules.again = (spot, old, { size = null }, isOfRule) =>
    spot === 'material' && isOfRule ? given(size, old, true) : old

  let open: readonly (() => void)[] = []
  let requests = 0
  const hold = <T>(work: () => Promise<ApiResult<T>>): Promise<ApiResult<T>> => {
    requests += 1
    return new Promise((resolve) => {
      open = [...open, () => void work().then(resolve)]
    })
  }
  const store = storeOn(
    rig({
      server,
      client: {
        updateRecord: (...asked) => hold(() => server.update(...asked)),
        createRecord: (...asked) => hold(() => server.create(...asked)),
        revertOperation: (...asked) => hold(() => server.revert(...asked)),
      },
    }),
  )
  await settled()

  let isTold = false
  let forNothing = 0
  const look = (): void => {
    const { problems } = store.seen()
    const { notice } = store.seen().undoIn(VIEW.id)
    const { cells = [], code = 'none' } = notice?.stayed ?? {}
    // Of the day alone it is told that the first act was not done, and nothing of the others.
    const isOfOthers = cells.some(({ spot }) => spot.field !== 'day') || cells.length === 0
    // That a window is still at work says nothing of what becomes of the others.
    const isNews = code !== 'none' && code !== 'changing'
    const isLeft = isNews && (isOfOthers || (notice?.passedOver ?? 0) > 0)
    isTold ||= problems.length > 0 || isLeft || notice?.instead !== undefined
  }
  const answer = async (): Promise<void> => {
    const [next, ...later] = open
    open = later
    next?.()
    await settled()
    look()
  }
  const answerAll = async (): Promise<void> => {
    for (let i = 0; i < MOST && open.length > 0; i += 1) await answer()
    if (open.length > 0) throw new Error('it never ends')
  }
  /** It opens once all that waits in the record is saved, and not while something of it is asked about. */
  const inWindow = async (cells: Partial<Record<SpotName, string>>): Promise<void> => {
    await answerAll()
    const { version = 0, fields = {} } = server.records.get(RECORD) ?? {}
    const others = Object.entries(cells).filter(
      ([spot, value]) => fields[spot as SpotName] !== value,
    )
    if (store.seen().heldFrom(RECORD) !== null || others.length === 0) return
    const wanted = Object.fromEntries(others)
    const asked = store.turn()
    const frame = { requestId: newId(), person: PERSON, columns: VIEW.columns, version }
    const from = { view: VIEW, record: RECORD, request: frame.requestId }
    store.changed({ ...from, became: { is: 'under_way' } }, asked)
    void hold(() => server.update('', '', RECORD, { ...frame, changes: asChanges(wanted) })).then(
      (result) => {
        if (!result.ok) {
          store.changed({ ...from, became: { is: 'not_changed' } }, asked)
          return
        }
        const { operationId: operation, record: read, warnings } = result.data
        const written = { operation, row: read, warnings, over: version }
        const became = { is: 'written', ...written, cells: asCells(wanted, fields) } as const
        store.changed({ ...from, became }, asked)
      },
    )
  }
  const page = rowOfFields(RECORD, 1, server.records.get(RECORD)?.fields ?? {})
  const row = (): SeenRow => store.seen().rowOf(page, VIEW.id)
  const act = async (one: Act): Promise<void> => {
    if (one.is === 'type') {
      const { spot, value } = one
      const at = { view: VIEW, record: RECORD, spot: SPOTS[spot], row: row() }
      store.write(at, { text: value ?? '', value })
    } else if (one.is === 'window') await inWindow(one.cells)
    else if (one.is === 'undo') store.undo(VIEW)
    else if (one.is === 'redo') store.redo(VIEW)
    look()
    if (isPress(one) && store.seen().undoIn(VIEW.id).notice?.stayed?.code === 'none')
      forNothing += 1
  }
  const standing = (): string => {
    const { fields = {} } = server.records.get(RECORD) ?? {}
    return WATCHED.map((spot) => fields[spot] ?? '-').join(' ')
  }

  for (const [spot, value] of saved) {
    await act({ is: 'type', spot, value })
    await answerAll()
  }
  if (theirs !== undefined) server.byOther(RECORD, theirs)
  requests = 0
  await act(first)
  await settled()
  if (isInstant) await answerAll()
  let idle: readonly number[] = []
  let tooEarly: readonly number[] = []
  for (const [at, one] of acts.entries()) {
    const before = requests
    await act(one)
    if (isPress(one) && store.seen().undoIn(VIEW.id).notice?.stayed?.code === 'changing')
      tooEarly = [...tooEarly, at]
    if (isInstant) await answerAll()
    else if (one.is === 'answer') await answer()
    if (one.is === 'type' && requests === before) idle = [...idle, at]
  }
  const { unsaved } = store.seen()
  await answerAll()
  if (store.seen().unsaved !== store.seen().problems.length) throw new Error('something is stuck')

  const { fields = {} } = server.records.get(RECORD) ?? {}
  const drawnAt = (spot: SpotName): Value => {
    const cell = store.seen().cellAt(RECORD, SPOTS[spot])
    return ((cell === undefined ? valueAt(row().values, SPOTS[spot]) : cell.value) ?? null) as Value
  }
  const isOfRule = fields.material != null && server.isRuled(RECORD, 'material')
  const outcome = {
    ...{
      stands: `${standing()}${isOfRule ? ' by rule' : ''}`,
      isTold,
      forNothing,
      requests,
      unsaved,
    },
    // What is asked about is drawn as it was typed.
    misdrawn: WATCHED.filter(
      (spot) =>
        drawnAt(spot) !== (fields[spot] ?? null) &&
        store.seen().cellAt(RECORD, SPOTS[spot])?.trouble == null,
    ),
  }
  const last = acts.at(-1) ?? first
  const isKept = (name: SpotName, value: Value): boolean =>
    (fields[name] ?? null) === value ||
    store.seen().problems.some(({ cells }) => cells.some(({ spot }) => spot === SPOTS[name]))
  const isLastKept = last.is !== 'type' || isKept(last.spot, last.value)
  let steps = 0
  while (store.seen().undoIn(VIEW.id).canUndo && steps < MOST) {
    store.undo(VIEW)
    await settled()
    await answerAll()
    steps += 1
  }
  return { ...outcome, isLastKept, idle, tooEarly, steps, undone: standing() }
}
