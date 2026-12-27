import type { ApiError, ApiResult, ErrorCode } from '../api/contract.ts'
import type {
  AddedColumn,
  AppliedColumn,
  ColumnEffect,
  NewColumn,
  TableDesign,
} from '../api/views-client.ts'
import type { GridColumn } from '../grid/types.ts'
import { askPatiently } from '../modules/patience.ts'
import { askSurely } from '../modules/sure-request.ts'
import {
  columnOf,
  EMPTY_DRAFT,
  isTyped,
  placeBeside,
  wrongIn,
  type ColumnDraft,
  type Wrong,
} from './column-draft.ts'

// What "Tabloyu düzenle" does, without its looks (decision 0031, sections 2, 3 and 5). A column goes out twice: first to
// ask what it does, then, once the person has read that, to be added. Nothing is written by the first. What is agreed to
// is what was read: a definition that has become another one meanwhile brings them back to the summary, never past it.

export type Stage = 'list' | 'form' | 'effect'
export type Work = 'asking' | 'adding' | 'undoing'

export type Said =
  | { readonly is: 'wrong'; readonly wrong: Wrong }
  | { readonly is: 'refused'; readonly by: Work; readonly error: ApiError }
  /** No answer came: it may have been done. The same request can be sent again, and is still done once. */
  | { readonly is: 'unknown'; readonly by: Exclude<Work, 'asking'> }
  /** Something else was changed after they were shown the summary: it is another one. */
  | { readonly is: 'again' }
  /** What it was to stand beside is not there any more. */
  | { readonly is: 'moved' }

export interface Done {
  readonly was: 'added' | 'undone'
  readonly label: Readonly<Record<string, string>>
  readonly field: string
  readonly patchId: string
}
type Undo = NonNullable<TableDesign['undo']>

export interface DesignSeen {
  readonly stage: Stage
  /** Another number: something else has come to stand where the person looks, and where they press. */
  readonly turn: number
  /** As it was read last; null: not yet. */
  readonly design: TableDesign | null
  readonly isReading: boolean
  /** Why it could not be read. */
  readonly unread: ApiError | null
  readonly draft: ColumnDraft
  /** On the last page, and only there. */
  readonly effect: ColumnEffect | null
  readonly work: Work | null
  /** The server is taken up with somebody else's change: it is asked again by itself. */
  readonly isWaiting: boolean
  readonly said: Said | null
  /** What was done here last, for as long as nothing else has become the last change of the project. */
  readonly done: Done | null
  /** The column that was added here last and was not taken back here. */
  readonly added: string | null
  /** Nobody knows whether what was sent last was done. */
  readonly isUnsettled: boolean
  /** The server has said that they may change the table no more: nothing is left here that was read before. */
  readonly isShut: boolean
}

export interface ChangeShown {
  /** `last`: it was not made here a moment ago. */
  readonly is: Done['was'] | 'last'
  readonly label: Undo['label']
  /** What the button takes back; null: there is none. */
  readonly undo: Undo | null
}
/**
 * The change that is told of. Where one can be taken back it is that one and no other: the name and the button are of
 * one change, whatever was done here before. The page has no words yet for another name that was given to a column, and
 * those of an added one would be untrue: then nothing is told (decision 0031, 6b-2, Adım 3 brings them).
 */
export function changeOf({ design, done }: DesignSeen): ChangeShown | null {
  const undo = design?.undo ?? null
  if (undo?.is === 'rename') return null
  if (undo !== null) {
    const isOwn = done?.was === 'added' && done.patchId === undo.patchId
    return { is: isOwn ? 'added' : 'last', label: undo.label, undo }
  }
  return done === null ? null : { is: done.was, label: done.label, undo }
}

export interface DesignRunOptions {
  readonly read: () => Promise<ApiResult<TableDesign>>
  readonly add: (asked: {
    readonly id: string
    readonly baseVersionId: string
    readonly column: NewColumn
    readonly confirmed: boolean
  }) => Promise<ApiResult<AddedColumn>>
  readonly revert: (asked: {
    readonly id: string
    readonly patchId: string
  }) => Promise<ApiResult<AppliedColumn>>
  /** The table by now. */
  readonly columns: () => readonly GridColumn[]
  /** The column they were at when they asked for it. */
  readonly at: string | null
  /** The table is another one now, or may be. */
  readonly onChanged: () => void
  /** Another tab has signed in as somebody else: the panel goes at once, and it is asked who is here. */
  readonly onOtherPerson: () => void
}

export interface DesignRun {
  readonly seen: () => DesignSeen
  readonly subscribe: (listener: () => void) => () => void
  /** Reads what the panel opens with, again after an error. */
  readonly open: () => void
  readonly begin: () => void
  readonly write: (part: Partial<ColumnDraft>) => void
  /** Asks what the column would do. */
  readonly next: () => void
  readonly agree: () => void
  /** From the summary to what was typed. */
  readonly back: () => void
  /** What was typed is let go. */
  readonly drop: () => void
  /** Takes the last one back. `patchId`: of the change whose name they read; any other is left alone. */
  readonly undo: (patchId: string) => void
  /** The table was read anew. */
  readonly renewed: () => void
  /** The panel is closed: nobody waits for what is still asked. */
  readonly stop: () => void
}

/** So often in a row it is another definition by the time it is asked for; then it is said. */
const MOST_AGAIN = 3
/** Refusals after which what can be taken back is another thing than what the panel shows. */
const LOOK_AGAIN: ReadonlySet<ErrorCode> = new Set([...(['column_in_use', 'not_latest'] as const)])
/** They have the table no more, or may not change it. */
const CLOSED: ReadonlySet<ErrorCode> = new Set([...(['forbidden', 'not_found'] as const)])
const isClosing = (result: ApiResult<unknown>): boolean =>
  !result.ok && CLOSED.has(result.error.code)

/** What was asked about, and is agreed to: sent again as it is, it is the same request. */
interface Asked {
  readonly id: string
  readonly baseVersionId: string
  readonly column: NewColumn
}
const isSame = (one: NewColumn, other: NewColumn): boolean =>
  JSON.stringify(one) === JSON.stringify(other)

export function createDesignRun(options: DesignRunOptions): DesignRun {
  const { columns, at, onChanged, onOtherPerson } = options
  const listeners = new Set<() => void>()
  let state: DesignSeen = {
    ...{ stage: 'list', turn: 0, design: null, isReading: true, unread: null },
    ...{ draft: EMPTY_DRAFT, effect: null, work: null, isWaiting: false, said: null, done: null },
    ...{ added: null, isUnsettled: false, isShut: false },
  }
  let isOver = false
  let reads = 0
  let asked: Asked | null = null
  /** Of the change that is taken back: one id, however often it is sent. */
  let undoing: { readonly patchId: string; readonly id: string; isLost: boolean } | null = null
  /** The table is about to be read anew because of what was done here. */
  let isOwnChange = false
  /** The table was read anew, or a reading was given up, while there was something else to do. */
  let isMissed = false
  /** An answer has said it, whatever came before it. */
  let isRefusedAll = false

  const set = (part: Partial<DesignSeen>): void => {
    if (isOver) return
    state = { ...state, ...part }
    for (const listener of [...listeners]) listener()
  }
  const turnTo = (stage: Stage, part: Partial<DesignSeen> = {}): void => {
    set({ stage, turn: state.turn + 1, work: null, isWaiting: false, said: null, ...part })
  }
  const isOpen = (): boolean => !isOver

  /** All that was read with the rights of before. */
  const NOTHING_READ = {
    design: null,
    effect: null,
    done: null,
    added: null,
    unread: null,
  } as const
  /** What was read goes at once, and not only once the table was read anew. */
  const shut = (isUnsettled = state.isUnsettled): void => {
    if (isOver) return
    reads += 1
    asked = null
    turnTo(state.stage, { ...NOTHING_READ, isReading: false, isShut: true, isUnsettled })
    onChanged()
  }
  const leave = (): void => {
    if (isOver) return
    set(NOTHING_READ)
    isOver = true
    onOtherPerson()
  }

  /** Tells that the server is taken up, for as long as it says so. */
  const watched =
    <T>(send: () => Promise<ApiResult<T>>) =>
    async (): Promise<ApiResult<T>> => {
      const result = await send()
      if (isClosing(result)) isRefusedAll = true
      const isWaiting = !result.ok && result.error.code === 'service_busy'
      if (isWaiting !== state.isWaiting) set({ isWaiting })
      return result
    }

  /** What was said of the change before the last one goes with it. */
  const wasRead = (design: TableDesign): void => {
    const { done, stage, said } = state
    const last = design.undo?.patchId ?? null
    const isStill = done === null || last === (done.was === 'added' ? done.patchId : null)
    set({ isReading: false, design, done: isStill ? done : null })
    if (undoing?.isLost !== true || undoing.patchId === last) return
    // Nobody knew whether it was taken back, and it is not the last one any more: "press again" would be of another.
    undoing = null
    if (stage !== 'list') return
    set({ isUnsettled: false, said: said?.is === 'unknown' ? null : said })
    isOwnChange = true
    onChanged()
  }

  /** Null: nobody waits for it any more. */
  const read = async (): Promise<ApiResult<TableDesign> | null> => {
    reads += 1
    isMissed = false
    const own = reads
    set({ isReading: true, unread: null })
    const result = await askPatiently(options.read, isOpen)
    // Another reading has begun since: that one is told.
    if (result === null || own !== reads) return result
    if (!result.ok && result.error.code === 'person_changed') {
      leave()
      return null
    }
    if (isClosing(result)) {
      shut()
      return null
    }
    if (result.ok) wasRead(result.data)
    else set({ isReading: false, unread: result.error })
    return result
  }

  const refused = (error: ApiError, by: Work): void => {
    const said: Said = { is: 'refused', by, error }
    // What is wrong with the name is put right where it was typed.
    if (state.stage === 'effect' && error.code === 'column_name_taken')
      turnTo('form', { effect: null, said })
    else set({ work: null, isWaiting: false, said })
  }

  const finish = ({ id, versionId, field, at: when }: AppliedColumn, label: string): void => {
    const { design } = state
    const name = { name: label }
    const undo = { patchId: id, is: 'add' as const, label: name, at: when, isUsed: false }
    asked = null
    isOwnChange = true
    turnTo('list', {
      ...{ draft: EMPTY_DRAFT, effect: null, isUnsettled: false },
      done: { was: 'added', label: name, field, patchId: id },
      added: field,
      design: design && { ...design, baseVersionId: versionId, undo },
    })
    onChanged()
    void read()
  }

  /** What the column does, of the definition as it is by now. `isAgain`: they were shown another summary before. */
  const ask = async (column: NewColumn, isAgain: boolean): Promise<void> => {
    const id = asked !== null && isSame(asked.column, column) ? asked.id : crypto.randomUUID()
    for (let left = MOST_AGAIN; ; left -= 1) {
      const { design } = state
      if (design === null) return
      const { baseVersionId, places } = design
      if (!places.some(({ after }) => after === column.after)) {
        const draft = { ...state.draft, after: placeBeside(at, places, columns()) }
        turnTo('form', { effect: null, draft, said: { is: 'moved' } })
        return
      }
      const said = { id, baseVersionId, column, confirmed: false }
      const result = await askPatiently(
        watched(() => options.add(said)),
        isOpen,
      )
      if (result === null) return
      if (isRefusedAll) {
        shut()
        return
      }
      if (result.ok) {
        // It was done after all, by a request whose answer was lost.
        if (result.data.result === 'applied') {
          finish(result.data.change, column.label)
          return
        }
        asked = { id, baseVersionId, column }
        const { effect } = result.data
        turnTo('effect', { effect, said: isAgain ? { is: 'again' } : null })
        return
      }
      const { error } = result
      if (error.code === 'person_changed') {
        leave()
        return
      }
      const fail = (why: ApiError): void => {
        if (state.stage === 'effect') turnTo('form', { effect: null })
        refused(why, 'asking')
      }
      if (error.code !== 'definition_changed' || left === 0) {
        fail(error)
        return
      }
      const now = await read()
      if (now === null) return
      if (!now.ok) {
        fail(now.error)
        return
      }
    }
  }

  const next = (): void => {
    const { stage, work, draft } = state
    if (stage !== 'form' || work !== null) return
    const wrong = wrongIn(draft)
    const column = columnOf(draft)
    if (wrong !== null || column === null) {
      if (wrong !== null) set({ said: { is: 'wrong', wrong } })
      return
    }
    set({ work: 'asking', said: null })
    void ask(column, false)
  }

  const add = async (what: Asked): Promise<void> => {
    const outcome = await askSurely(
      watched(() => options.add({ ...what, confirmed: true })),
      state.isUnsettled,
    )
    if (isOver) return
    if (isRefusedAll) {
      shut(outcome.is === 'unknown')
    } else if (outcome.is === 'unknown') {
      const said: Said = { is: 'unknown', by: 'adding' }
      set({ work: null, isWaiting: false, isUnsettled: true, said })
    } else if (outcome.is === 'session') {
      set({ work: null, isWaiting: false, isUnsettled: outcome.mayBeDone })
      // That nobody is signed in whoever draws the page has heard as well.
      if (outcome.whose === 'other') leave()
    } else if (outcome.is === 'done') {
      if (outcome.data.result === 'applied') finish(outcome.data.change, what.column.label)
    } else {
      set({ isUnsettled: false })
      if (outcome.error.code !== 'definition_changed') {
        refused(outcome.error, 'adding')
        return
      }
      const now = await read()
      if (now === null) return
      if (now.ok) await ask(what.column, true)
      else refused(now.error, 'adding')
    }
  }

  const takeBack = async (
    { patchId, label }: Undo,
    { id, isLost: wasLost }: NonNullable<typeof undoing>,
  ): Promise<void> => {
    const outcome = await askSurely(
      watched(() => options.revert({ id, patchId })),
      wasLost,
    )
    if (isOver) return
    if (isRefusedAll) {
      shut(outcome.is === 'unknown')
      return
    }
    if (outcome.is === 'done') {
      const { versionId, field } = outcome.data
      const { design } = state
      undoing = null
      isOwnChange = true
      turnTo('list', {
        isUnsettled: false,
        done: { was: 'undone', label, field, patchId },
        added: state.added === field ? null : state.added,
        design: design && { ...design, baseVersionId: versionId, undo: null },
      })
      onChanged()
      void read()
      return
    }
    if (outcome.is === 'refused') {
      undoing = null
      set({ isUnsettled: false, done: null })
      refused(outcome.error, 'undoing')
      if (outcome.error.code === 'not_latest') {
        // Of the table under the panel that is said as well: it is another one by now.
        isOwnChange = true
        onChanged()
      }
      if (isMissed || LOOK_AGAIN.has(outcome.error.code)) void read()
      return
    }
    const isLost = outcome.is === 'unknown' || outcome.mayBeDone
    undoing = { patchId, id, isLost }
    const said: Said | null = outcome.is === 'unknown' ? { is: 'unknown', by: 'undoing' } : null
    set({ work: null, isWaiting: false, isUnsettled: isLost, said })
    if (outcome.is === 'session' && outcome.whose === 'other') leave()
    else if (isMissed) void read()
  }

  return {
    seen: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    open: () => {
      void read()
    },
    begin: () => {
      const { stage, work, design } = state
      if (stage !== 'list' || work !== null || design === null || design.isOutdated) return
      const after = placeBeside(at, design.places, columns())
      turnTo('form', { draft: { ...EMPTY_DRAFT, after }, done: null, isUnsettled: false })
    },
    write: (part) => {
      if (state.stage !== 'form' || state.work !== null) return
      set({ draft: { ...state.draft, ...part }, said: null })
    },
    next,
    agree: () => {
      if (state.stage !== 'effect' || state.work !== null || asked === null) return
      set({ work: 'adding', said: null })
      void add(asked)
    },
    back: () => {
      // It may have been added: another name would add a second one.
      if (state.stage !== 'effect' || state.work !== null || state.isUnsettled) return
      turnTo('form', { effect: null })
    },
    drop: () => {
      if (state.work !== null) return
      const wasUnsettled = state.isUnsettled
      asked = null
      turnTo('list', { draft: EMPTY_DRAFT, effect: null, isUnsettled: false })
      if (state.isShut) return
      // The table and the list say whether it was added.
      if (wasUnsettled) onChanged()
      if (wasUnsettled || isMissed) void read()
    },
    undo: (patchId) => {
      const undo = state.design?.undo ?? null
      if (state.stage !== 'list' || state.work !== null) return
      if (undo === null || undo.isUsed || undo.patchId !== patchId) return
      if (undoing?.patchId !== undo.patchId)
        undoing = { patchId: undo.patchId, id: crypto.randomUUID(), isLost: false }
      // An answer that is still on its way would put the name of another change over the one that is taken back.
      if (state.isReading) {
        reads += 1
        isMissed = true
      }
      set({ work: 'undoing', said: null, isReading: false })
      void takeBack(undo, undoing)
    },
    renewed: () => {
      const isOwn = isOwnChange
      isOwnChange = false
      if (isOwn || state.isShut) return
      if (state.stage === 'list' && state.work === null) void read()
      else isMissed = true
    },
    stop: () => {
      isOver = true
    },
  }
}

/** It does not go without a question. */
export const isKept = ({ draft, isUnsettled }: DesignSeen): boolean => isTyped(draft) || isUnsettled
