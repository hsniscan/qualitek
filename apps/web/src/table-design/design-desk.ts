import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { TableDesign } from '../api/views-client.ts'
import { askPatiently } from '../modules/patience.ts'
import { EMPTY_DRAFT } from './column-draft.ts'
import {
  isRearranged,
  type ColumnSeen,
  type DesignRunOptions,
  type DesignSeen,
  type Stage,
} from './design-state.ts'
import { carriedDraft, draftOf, isOtherLayout } from './layout-draft.ts'

// What the panel shows, and how it is read (decision 0031, section 5). Whoever may not change the table any more, or is
// another person by now, is told at once, and with that goes everything that was read before.

/** They have the table no more, or may not change it. */
const CLOSED: ReadonlySet<ErrorCode> = new Set([...(['forbidden', 'not_found'] as const)])
export const isClosing = (result: ApiResult<unknown>): boolean =>
  !result.ok && CLOSED.has(result.error.code)

/** Where what they do is not disturbed: the table is read once there is nothing else to do. */
const HELD: ReadonlySet<Stage> = new Set([
  ...(['form', 'lists', 'options', 'name', 'effect'] as const),
])

/** All that was read with the rights of before. */
const NOTHING_READ = {
  design: null,
  effect: null,
  archive: null,
  arranging: null,
  open: [],
  done: null,
  added: null,
  unread: null,
} as const

export interface Desk {
  readonly seen: () => DesignSeen
  readonly subscribe: (listener: () => void) => () => void
  readonly set: (part: Partial<DesignSeen>) => void
  /** Something else comes to stand where they look. */
  readonly turnTo: (stage: Stage, part?: Partial<DesignSeen>) => void
  /** Somebody waits for what is asked. */
  readonly isOpen: () => boolean
  /** What was read goes at once, and not only once the table was read anew. */
  readonly shut: (isUnsettled?: boolean) => void
  /** An answer has said that they may no more, whatever came before it. */
  readonly isRefusedAll: () => boolean
  /** Somebody else is here. */
  readonly leave: () => void
  /** Tells that the server is taken up, for as long as it says so. */
  readonly watched: <T>(send: () => Promise<ApiResult<T>>) => () => Promise<ApiResult<T>>
  /** Null: nobody waits for it any more. */
  readonly read: () => Promise<ApiResult<TableDesign> | null>
  /** An answer that is still on its way is not taken any more; it is read once there is nothing else to do. */
  readonly giveUpReading: () => void
  /** The table was read anew, or a reading was given up, while there was something else to do. */
  readonly isMissed: () => boolean
  /** The table is another one because of what was done here. */
  readonly changed: () => void
  /** Says whether it was because of somebody else. */
  readonly renewed: () => boolean
  readonly stop: () => void
}

/** `wasRead`: with the last change there is by now, once it is shown. */
export function createDesk(
  { read: ask, nameOf, onChanged, onOtherPerson }: DesignRunOptions,
  wasRead: (last: string | null) => void,
): Desk {
  const listeners = new Set<() => void>()
  let state: DesignSeen = {
    ...{ stage: 'list', turn: 0, design: null, isReading: true, unread: null },
    ...{
      draft: EMPTY_DRAFT,
      picking: null,
      open: [],
      effect: null,
      column: null,
      archive: null,
      returning: null,
      arranging: null,
      options: null,
      places: null,
      group: null,
      from: null,
      work: null,
      isWaiting: false,
      said: null,
      done: null,
    },
    ...{ added: null, isUnsettled: false, isShut: false },
  }
  let isOver = false
  let reads = 0
  /** The table is about to be read anew because of what was done here. */
  let isOwnChange = false
  let isMissed = false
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
  const shut = (isUnsettled = state.isUnsettled): void => {
    if (isOver) return
    reads += 1
    const { stage, column } = state
    const kept = column && { ...column, page: null, isReading: false, unread: null }
    turnTo(stage, { ...NOTHING_READ, column: kept, isReading: false, isShut: true, isUnsettled })
    onChanged()
  }
  const leave = (): void => {
    if (isOver) return
    set({ ...NOTHING_READ, column: null, returning: null, options: null })
    set({ places: null, group: null })
    isOver = true
    onOtherPerson()
  }

  /** The page of a column by the name it has now; one that is gone stays as it was until something is asked of it. */
  const columnBy = (design: TableDesign): ColumnSeen | null => {
    const { column } = state
    const of = design.columns.find(({ place }) => place === column?.of.place)
    if (column === null || of === undefined) return column
    const given = nameOf(of)
    return { ...column, of, given, name: column.isTouched ? column.name : given }
  }
  /** What they have arranged, on the table as it is by now. */
  const carried = ({ layout }: TableDesign): Pick<DesignSeen, 'arranging' | 'said'> => {
    const { arranging, said, stage, work } = state
    if (arranging === null) return { arranging, said }
    const { layout: was, draft: arranged } = arranging
    if (!isRearranged(state))
      return { arranging: { layout, draft: draftOf(layout), isCarried: false }, said }
    if (!isOtherLayout(was, layout)) return { arranging: { ...arranging, layout }, said }
    const draft = carriedDraft(was, layout, arranged)
    // Where they look at something else, or wait, it is said with what comes next.
    const isTold = stage === 'layout' && work === null
    return {
      arranging: { layout, draft, isCarried: !isTold },
      said: isTold ? { is: 'carried' } : said,
    }
  }
  /** What was said of the change before the last one goes with it. */
  const show = (design: TableDesign): void => {
    const { done } = state
    const last = design.undo?.patchId ?? null
    const isStill = done === null || last === (done.was === 'undone' ? null : done.patchId)
    const column = columnBy(design)
    set({ isReading: false, design, column, ...carried(design), done: isStill ? done : null })
    wasRead(last)
  }
  const read = async (): Promise<ApiResult<TableDesign> | null> => {
    reads += 1
    isMissed = false
    const own = reads
    set({ isReading: true, unread: null })
    const result = await askPatiently(ask, isOpen)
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
    if (result.ok) show(result.data)
    else set({ isReading: false, unread: result.error })
    return result
  }

  return {
    ...{ set, turnTo, isOpen, shut, leave, read },
    seen: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    isRefusedAll: () => isRefusedAll,
    watched: (send) => async () => {
      const result = await send()
      if (isClosing(result)) isRefusedAll = true
      const isWaiting = !result.ok && result.error.code === 'service_busy'
      if (isWaiting !== state.isWaiting) set({ isWaiting })
      return result
    },
    giveUpReading: () => {
      if (!state.isReading) return
      reads += 1
      isMissed = true
      set({ isReading: false })
    },
    isMissed: () => isMissed,
    changed: () => {
      if (isOver) return
      isOwnChange = true
      onChanged()
    },
    renewed: () => {
      const isOwn = isOwnChange
      isOwnChange = false
      if (isOwn || state.isShut) return false
      const { stage, work } = state
      const isRead = !HELD.has(stage)
      if (isRead && work === null) void read()
      else isMissed = true
      return true
    },
    stop: () => {
      isOver = true
    },
  }
}
