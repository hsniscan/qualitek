import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react'
import type { Translate } from '../../messages.ts'
import { ColumnsIcon, PeopleIcon, PersonIcon } from '../../ui/icons.tsx'
import { labelText } from '../../ui/show.ts'
import type { CellContext } from '../cell-value.ts'
import { FullPanel } from '../FullPanel.tsx'
import { Popup } from '../filters/Popup.tsx'
import { useSmallScreen } from '../filters/use-small-screen.ts'
import type { GridColumn } from '../types.ts'
import { arrangedBlocks, asShared, frozenColumns, type Arrangement } from './arrangement.ts'
import { PART } from './column-row.tsx'
import { ColumnList } from './ColumnList.tsx'
import { findColumns } from './find-columns.ts'
import { FoundColumns } from './FoundColumns.tsx'

/** As in a spreadsheet; the table itself listens for it (grid/use-grid-input.ts). */
const SHORTCUT = 'Control+G'

/** By which way the panel was opened: its button, or the keys that ask for a column. */
export type ColumnsOpen = 'button' | 'keys' | null

export interface ColumnsPanelProps {
  readonly context: CellContext
  /** All of the table, in the order of the definition. */
  readonly columns: readonly GridColumn[]
  readonly arrangement: Arrangement
  readonly onArrange: (arrangement: Arrangement) => void
  /** The groups that are folded: a column of theirs can be gone to, and opens its group. */
  readonly folded: ReadonlySet<string>
  readonly open: ColumnsOpen
  readonly onOpen: (open: ColumnsOpen) => void
  /** Leads to a column, and closes the panel. */
  readonly onChoose: (path: string) => void
  /** Low rows can be had on this screen. */
  readonly canBeDense: boolean
  /** Says that it could not be saved; where the panel is over the whole table it is said in it. */
  readonly unsaved: ReactElement | null
  /** Changes the table for everybody in the project (decision 0031); left out: this person does not. */
  readonly onDesign?: (() => void) | undefined
}

/** That the last change could not be saved. */
export function UnsavedNote(props: {
  readonly t: Translate
  readonly onKeepAgain: () => void
}): ReactElement {
  const { t, onKeepAgain } = props
  const noteRef = useRef<HTMLDivElement>(null)
  // It goes once the change is kept, and with it the button somebody may have pressed: they go on
  // at "Sütunlar", or inside the panel where that is over the whole table.
  useLayoutEffect(() => {
    const note = noteRef.current
    return () => {
      if (note?.contains(document.activeElement) !== true) return
      const next =
        note.closest('dialog')?.querySelector<HTMLElement>('.button-primary') ??
        note.closest('.grid-panel')?.querySelector<HTMLElement>('.grid-columns button')
      next?.focus()
    }
  }, [])
  return (
    <div ref={noteRef} role="alert" className="columns-unsaved">
      <p>{t('columns_not_saved')}</p>
      <button type="button" className="button-quiet" onClick={onKeepAgain}>
        {t('retry')}
      </button>
    </div>
  )
}

/**
 * "Sütunlar": a person finds a column and goes to it, and hides, shows and moves the columns of a table on
 * their own screen (decision 0021, section 2). What is changed holds at once; under the panel the table
 * shows it.
 */
export function ColumnsPanel(props: ColumnsPanelProps): ReactElement {
  const { context, columns, arrangement, onArrange, canBeDense, unsaved } = props
  const { folded, open, onOpen, onChoose, onDesign } = props
  const { t } = context
  /** Read out: what is on the screen says it to whoever sees it. */
  const [said, setSaid] = useState('')
  const isSmall = useSmallScreen()
  const bodyRef = useRef<HTMLDivElement>(null)
  // On a phone the search would bring up the keyboard over half the list: only who asked for it by the
  // keys is put there. Beside the table the box does so by itself (Popup.tsx).
  useLayoutEffect(() => {
    if (open === 'keys') bodyRef.current?.querySelector('input')?.focus()
  }, [open])
  const turn = (isOpen: boolean): void => {
    setSaid('')
    onOpen(isOpen ? 'button' : null)
  }

  const list = (
    <div ref={bodyRef} className="columns-body">
      <p role="status" className="visually-hidden">
        {said}
      </p>
      <p className="columns-mine">
        <PersonIcon />
        {t('columns_mine')}
      </p>
      <ColumnsBody
        {...{ context, columns, arrangement, onArrange, folded }}
        onSay={setSaid}
        onChoose={(path) => {
          setSaid('')
          onChoose(path)
        }}
      />
    </div>
  )
  const foot = (
    <>
      {canBeDense ? (
        <label className="choice-option columns-dense">
          <input
            type="checkbox"
            checked={arrangement.dense}
            onChange={() => {
              onArrange({ ...arrangement, dense: !arrangement.dense })
            }}
          />
          <span>{t('columns_dense')}</span>
        </label>
      ) : null}
      <button
        type="button"
        className={isSmall ? 'button-secondary' : 'button-quiet'}
        onClick={() => {
          onArrange(asShared(columns))
          setSaid(t('columns_was_reset'))
        }}
      >
        {t('columns_reset')}
      </button>
    </>
  )
  const forAll =
    onDesign === undefined ? null : (
      <div className="columns-all">
        <PeopleIcon />
        <p>
          <b>{t('columns_all')}</b>
          {t('columns_all_text')}
        </p>
        <button
          type="button"
          className="button-secondary"
          aria-haspopup="dialog"
          onClick={(event) => {
            // This button goes: whoever closes what it opens is at "Sütunlar" again.
            event.currentTarget.closest('.grid-columns')?.querySelector('button')?.focus()
            turn(false)
            onDesign()
          }}
        >
          {t('columns_design')}
        </button>
      </div>
    )
  if (!isSmall) {
    return (
      <Popup
        className="grid-columns"
        buttonClass="button-secondary gives-word-next"
        title={t('columns')}
        button={
          // One of the two is seen, as there is room (grid-filters.css).
          <>
            <ColumnsIcon />
            <span>{t('columns')}</span>
          </>
        }
        name={t('columns')}
        shortcut={SHORTCUT}
        open={open !== null}
        onOpen={turn}
      >
        {list}
        <div className="columns-foot">{foot}</div>
        {forAll}
      </Popup>
    )
  }
  const close = (): void => {
    turn(false)
  }
  return (
    <div className="grid-columns">
      <button
        type="button"
        className="button-secondary"
        aria-haspopup="dialog"
        aria-keyshortcuts={SHORTCUT}
        onClick={() => {
          turn(true)
        }}
      >
        {t('columns')}
      </button>
      {open === null ? null : (
        <FullPanel
          title={t('columns')}
          closeLabel={t('columns_done')}
          onClose={close}
          foot={
            <>
              {forAll}
              {unsaved}
              <button type="button" className="button-primary" onClick={close}>
                {t('columns_done')}
              </button>
              {foot}
            </>
          }
        >
          {list}
        </FullPanel>
      )}
    </div>
  )
}

interface ColumnsBodyProps extends Pick<
  ColumnsPanelProps,
  'context' | 'columns' | 'arrangement' | 'onArrange' | 'folded' | 'onChoose'
> {
  readonly onSay: (text: string) => void
}

/** The search and the columns; drawn anew each time the panel opens, with nothing typed. */
function ColumnsBody(props: ColumnsBodyProps): ReactElement {
  const { context, columns, arrangement, onArrange, folded, onSay, onChoose } = props
  const { t, locale } = context
  const [search, setSearch] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const nameOf = ({ name, path }: GridColumn): string => labelText(name, locale, path)
  const { fixed, all } = useMemo(() => {
    const frozen = frozenColumns(columns)
    const others = arrangedBlocks(columns, arrangement).flatMap((block) => block.columns)
    return { fixed: frozen, all: [...frozen, ...others] }
  }, [columns, arrangement])
  const isGone = ({ path, frozen }: GridColumn): boolean =>
    frozen !== true && arrangement.hidden.includes(path)
  const isSearching = search.trim() !== ''
  const found = isSearching ? findColumns(all, search, locale) : []
  const next = found.find((column) => !isGone(column))

  const onType = (typed: string): void => {
    setSearch(typed)
    const now = typed.trim() === '' ? null : findColumns(all, typed, locale)
    const first = now?.find((column) => !isGone(column))
    if (now === null) onSay('')
    else if (now.length === 0) onSay(t('columns_nothing'))
    else if (first === undefined) onSay(t('columns_found_hidden'))
    else {
      const key = now.length === 1 ? 'columns_found_one' : 'columns_found'
      onSay(t(key, { n: now.length, name: nameOf(first) }))
    }
  }
  const firstName = (): HTMLElement | null =>
    rootRef.current?.querySelector<HTMLElement>(`[${PART}="go"]`) ?? null
  /** Up from the first name leads back to the search. */
  const onKeyUpwards = (event: KeyboardEvent): void => {
    if (event.key !== 'ArrowUp' || event.target !== firstName()) return
    rootRef.current?.querySelector('input')?.focus()
  }
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Enter') {
      event.preventDefault()
      if (next !== undefined) onChoose(next.path)
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      firstName()?.focus()
    }
  }
  const note =
    isSearching && found.length === 0
      ? t('columns_nothing')
      : isSearching && next === undefined
        ? t('columns_found_hidden')
        : t('columns_hint')
  return (
    <div ref={rootRef} className="columns-body" onKeyDown={onKeyUpwards}>
      <div className="input-row columns-search">
        <input
          type="text"
          aria-label={t('columns_search')}
          autoComplete="off"
          spellCheck={false}
          placeholder={t('columns_search_placeholder')}
          value={search}
          onChange={(event) => {
            onType(event.target.value)
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <p className="columns-note">{note}</p>
      {isSearching ? (
        <FoundColumns
          {...{ context, columns, found, next, arrangement, onArrange, folded, onChoose }}
        />
      ) : (
        <>
          {fixed.length === 0 ? null : (
            <p className="columns-note columns-fixed">
              {t('columns_fixed', { names: fixed.map(nameOf).join(t('list_separator')) })}
            </p>
          )}
          <ColumnList {...{ context, columns, arrangement, onArrange, folded, onSay, onChoose }} />
        </>
      )}
    </div>
  )
}
