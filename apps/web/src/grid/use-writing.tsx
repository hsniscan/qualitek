import {
  type RefObject,
  useCallback,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react'
import { isByFinger } from './by-finger.ts'
import type { CellContext } from './cell-value.ts'
import type { ColumnRequest, GridNow } from './Grid.tsx'
import { HEADING } from './keys.ts'
import type { GridLayout } from './layout.ts'
import type { RowCard } from './row-card.ts'
import type { RowStore } from './row-store.ts'
import { labelText } from '../ui/show.ts'
import type { GridColumn } from './types.ts'
import { NOTHING_TYPED } from './typing.ts'
import type { Way } from './write/steps.ts'
import {
  typedInto,
  type Early,
  type GridWrites,
  type Hint,
  type Lost,
  type Mark,
  type ProblemListProps,
  type TypedEarly,
} from './writing.ts'

export interface WritingOptions {
  readonly writes: GridWrites | undefined
  readonly context: CellContext
  /** Of the table, also those that are hidden. */
  readonly columns: readonly GridColumn[]
  readonly layout: GridLayout
  readonly store: RowStore
  readonly now: GridNow | null
  /** Brings a column into the table when it is hidden or folded away. */
  readonly onShow: (path: string) => void
  /** State of the panel itself. */
  readonly onRequest: (request: ColumnRequest) => void
  /** Finds a record by its number; null: this table has no search. */
  readonly onFind: ((key: string) => void) | null
  readonly onStep: (way: Way) => void
  /** The list of what was not saved. */
  readonly isListOpen: boolean
  readonly onListOpen: (isOpen: boolean) => void
  /** The card beside the table: what was written on one is shown there. */
  readonly card: Pick<RowCard, 'onShow' | 'typeName'> | undefined
  /** Opens the page of a new row, at this field. */
  readonly onPage: (record: string, path: string) => void
  /** As in GridPanelProps. */
  readonly looseRef: RefObject<TypedEarly | null> | undefined
}

export interface WritingAround {
  readonly onHint: (hint: Hint, move: number) => void
  readonly onEarly: (early: Early | null) => void
  /** Over the lower part of the table. */
  readonly list: ReactElement | null
  /** In the line under the table. */
  readonly status: ReactElement | null
}

const NEVER = (): (() => void) => () => undefined
const NOTHING = (): null => null
const NO_NAME = NOTHING

interface Aim {
  readonly record: string
  readonly path: string
  /** The list it was not in. */
  readonly list: number
}
/** With what is said here itself. */
type Said = Early | 'not_found'
const isLost = (said: Said): said is Lost => typeof said === 'object'

/** What stands around the table while somebody writes in it (decision 0024, section 4). */
export function useWriting(options: WritingOptions): WritingAround {
  const { writes, context, layout, store, now, onShow, onRequest, onFind } = options
  const { isListOpen, onListOpen, onPage } = options
  useSyncExternalStore(writes?.subscribe ?? NEVER, writes?.seen ?? NOTHING)
  const [hint, setHint] = useState<{ readonly hint: Hint; readonly move: number } | null>(null)
  const [aim, setAim] = useState<Aim | null>(null)
  const [said, setSaid] = useState<readonly Said[]>([])
  const seen = store.seen()

  const onHint = useCallback((next: Hint, move: number) => {
    setHint({ hint: next, move })
  }, [])

  const say = useCallback((next: Said | null) => {
    // With the next thing there is to say, Esc leads back to that row no more.
    const isPast = (one: Said): boolean => one === next || one === 'row_coming'
    setSaid((last) => (next === null ? [] : [...last.filter((one) => !isPast(one)), next]))
  }, [])

  // Whoever presses anything meanwhile has gone on: what comes late must not take them away from there.
  useLayoutEffect(() => {
    if (aim === null) return undefined
    const giveUp = (event: Event): void => {
      if (!(event instanceof KeyboardEvent && event.repeat)) setAim(null)
    }
    window.addEventListener('keydown', giveUp, true)
    window.addEventListener('pointerdown', giveUp, true)
    return () => {
      window.removeEventListener('keydown', giveUp, true)
      window.removeEventListener('pointerdown', giveUp, true)
    }
  }, [aim])

  const onClose = useCallback(() => {
    onListOpen(false)
  }, [onListOpen])

  // The row may be on its way: it was looked for by its number.
  const row = aim === null || seen.stale ? null : seen.placeOf(aim.record)
  const record = row === null ? undefined : seen.rowAt(row)
  if (aim !== null && record !== undefined) {
    const { path } = aim
    setAim(null)
    const sheet = isByFinger() ? ({ isSheet: true } as const) : {}
    onRequest({
      ...{ path, record },
      edit: { ...NOTHING_TYPED, mode: 'fix', run: path, ...sheet },
    })
  } else if (aim !== null && !seen.stale && seen.readAt !== null && seen.list !== aim.list) {
    setAim(null)
    say('not_found')
  }

  const { active } = now ?? { active: null }
  useLoose(options, said, say)
  const told = (
    <>
      {aim === null ? null : <span role="status">{context.t('grid_going')}</span>}
      <EarlyText {...{ context, said }} isOpen={active?.edit != null} />
    </>
  )
  const onEarly: WritingAround['onEarly'] = say
  if (writes === undefined) return { onHint, onEarly, list: null, status: told }

  const placed = active === null ? undefined : layout.columns[active.column]
  const column = placed?.parts.length === 1 ? placed.parts[0] : undefined
  const at =
    active?.record === undefined || active.row === HEADING || column === undefined
      ? null
      : { record: active.record, column }

  const onGoTo: ProblemListProps['onGoTo'] = ({ record, key, path }) => {
    if (layout.merged && writes.hasPage(record)) {
      onPage(record, path)
      return
    }
    onShow(path)
    const { record: own, edit = null, path: openIn } = active ?? {}
    if (own?.id === record && edit !== null && openIn === path) {
      // They are in it: nothing has to be looked for, and its box stays, also while another list is on its way. To leave
      // it until the row is there would write half of what is being typed (use-grid-input.ts).
      setAim(null)
      onRequest({ path, record: own, edit })
      return
    }
    if (seen.placeOf(record) === null) onFind?.(key)
    setAim({ record, path, list: seen.list })
    // At once, so that no letter goes to the button that was pressed.
    onRequest({ path, isLater: true })
  }
  const { WriteStatus, ProblemList } = writes
  const mark = writes.marked()
  const isReached = ({ record, key }: Mark): boolean =>
    seen.placeOf(record) !== null || (onFind !== null && key !== '')
  const canGo = mark !== null && isReached(mark)
  return {
    ...{ onHint, onEarly },
    list: isListOpen ? (
      <ProblemList
        {...{ writes, context, store, onGoTo }}
        onShow={options.card?.onShow ?? null}
        typeName={options.card?.typeName ?? NO_NAME}
        canFind={onFind !== null}
        onClose={onClose}
      />
    ) : null,
    status: (
      <>
        {told}
        <WriteStatus
          {...{ writes, context, isListOpen }}
          active={at}
          hint={hint !== null && hint.move === active?.move ? hint.hint : null}
          onList={onListOpen}
          onOutdated={store.renew}
          onStep={options.onStep}
          onGoTo={canGo ? onGoTo : null}
          isMarkAside={now?.isMarkAside === true}
          wayTo={(to) =>
            isReached(to)
              ? () => {
                  onGoTo(to)
                }
              : null
          }
        />
      </>
    ),
  }
}

/** Keeps what waits for its cell, or was let go of and is still said, within reach of who asks before leaving. */
function useLoose(
  { looseRef, columns, writes, now }: WritingOptions,
  said: readonly Said[],
  say: (next: Said) => void,
): void {
  // A table that is drawn anew says what was let go of with the one before.
  useLayoutEffect(() => {
    const typed = looseRef?.current ?? null
    if (typed !== null) say({ ...typed, isClosed: false })
  }, [looseRef, say])

  const { edit = null, path = null } = now?.active ?? {}
  const isWaiting = edit !== null && writes === undefined
  useLayoutEffect(() => {
    if (looseRef === undefined) return
    const waits = isWaiting ? typedInto(columns, path, edit) : null
    looseRef.current = waits ?? said.findLast(isLost) ?? null
  }, [looseRef, columns, isWaiting, path, edit, said])
}

const SAID = {
  not_ready: 'grid_not_ready',
  row_coming: 'grid_row_coming',
  row_lost: 'grid_row_lost',
  no_cell: 'grid_no_cell',
  full: 'grid_typed_full',
  no_right: 'grid_read_only',
  not_found: 'grid_not_found',
} as const

/** What was typed and is in no cell, and why. */
export function lostText(
  { t, locale }: Pick<CellContext, 't' | 'locale'>,
  { text, column, isClosed }: Lost,
): string {
  const name = labelText(column.name, locale, column.path)
  return t(isClosed ? 'grid_typed_closed' : 'grid_typed_lost', { text, column: name })
}

/** Stays until they choose another cell: whoever types on does not look down here. */
function EarlyText({
  context,
  said,
  isOpen,
}: {
  readonly context: CellContext
  readonly said: readonly Said[]
  readonly isOpen: boolean
}): ReactElement | null {
  const texts = [
    ...said.filter(isLost).map((one) => lostText(context, one)),
    ...said.flatMap((one) =>
      // It is ready by now.
      isLost(one) || (one === 'not_ready' && isOpen) ? [] : [context.t(SAID[one])],
    ),
  ]
  if (texts.length === 0) return null
  return (
    <span role="alert" className="grid-lost">
      {texts.join(' ')}
    </span>
  )
}
