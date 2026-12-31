import { useContext, useEffect, useId, useRef, useState, type ReactElement } from 'react'
import { copyToClipboard } from '../../ui/copy.ts'
import { CloseIcon } from '../../ui/icons.tsx'
import { labelText } from '../../ui/show.ts'
import type { CellContext } from '../cell-value.ts'
import { OpenRecord } from '../open-record.ts'
import { keepFocus } from '../StatusRow.tsx'
import type { ProblemListProps } from '../writing.ts'
import { backToTable } from './back-to-table.ts'
import { cellWrites, spotOf, type CellWrites } from './cell-writes.ts'
import { isNamed } from './cell-names.ts'
import { cellsText } from './messages-cells.ts'
import { openText } from './messages-open.ts'
import type { MissingWaited } from './openings.ts'
import { isOfCard } from './view-id.ts'
import {
  allNotSaved,
  answersOf,
  headingOf,
  misfits,
  reasonOf,
  remedyOf,
  rowsWait,
  unsavedOf,
  type ProblemLine,
} from './problem-lines.ts'

interface LineProps {
  readonly writes: CellWrites
  readonly context: CellContext
  readonly line: ProblemLine
  /** The number people know the record by; empty: it is not known here. */
  readonly name: string
  /** Null: there is no way to the cell. */
  readonly onGoTo: (() => void) | null
  /** That way leads to the card it was written on. */
  readonly isOnCard?: boolean
  /** To the record that has the number; null: it is not seen, or there is no way to it. */
  readonly onHolder: (() => void) | null
}

function CopyButton({
  context: { locale },
  text,
}: {
  context: CellContext
  text: string
}): ReactElement {
  const [isCopied, setIsCopied] = useState(false)
  return (
    <button
      type="button"
      className="button-secondary"
      onClick={() => {
        void copyToClipboard(text).then(setIsCopied)
      }}
    >
      <span role="status">{cellsText(locale, isCopied ? 'copied' : 'copy')}</span>
    </button>
  )
}

/** What can be done about one cell. */
export function Actions(
  props: LineProps & {
    /** It stands at the value itself, and is told when one of its buttons was pressed. */
    readonly onAnswered?: () => void
  },
): ReactElement {
  const { writes, context, line, onGoTo, onHolder, onAnswered } = props
  const { locale } = context
  const { problem, cell } = line
  const { store } = writes
  const remedy = remedyOf(writes, line)
  const copied = cell.isChosen === true ? (cell.shown ?? '') : cell.text
  const button = (label: string, onClick: () => void, isMain = false): ReactElement => (
    <button
      type="button"
      className={isMain ? 'button-secondary is-main' : 'button-secondary'}
      onClick={() => {
        onClick()
        onAnswered?.()
      }}
    >
      {label}
    </button>
  )
  const drop = (): void => {
    store.drop(problem.id)
  }
  // Left alone, the row would be saved with what came along from the one before, and nobody would have looked at it:
  // the person goes to the cell, or leaves the row.
  // But for a cell whose column is gone: the row goes without it, and nobody can do anything else about it.
  // On the card it was typed on it may not be shown any more, and nobody here knows whether it is.
  const isUnreached = (onGoTo === null || line.isElsewhere) && onAnswered === undefined
  const isInNewRow = writes.isUnsavedRow(problem.record) && cell.isApart !== true
  const goToCell =
    onGoTo === null ? null : (
      // What waits for the cell they are in is let go of by the way there, and said after it.
      <span onMouseDown={keepFocus}>
        {button(
          cellsText(locale, props.isOnCard === true ? 'show_card' : 'go'),
          onGoTo,
          remedy === 'cell',
        )}
      </span>
    )
  const isShown = props.isOnCard === true && remedy !== 'gone'
  const discard = button(cellsText(locale, 'discard_row'), () => {
    store.discard(problem.record)
  })
  if (remedy === 'asked') {
    const { theirs, mine } = answersOf(writes, context, line)
    return (
      <>
        {isShown || isInNewRow ? goToCell : null}
        {/* Nothing lies under a place that is asked about: with it gone the row is as they see it. */}
        {isInNewRow && cell.trouble?.asks !== 'place' ? null : button(theirs, drop)}
        {cell.isUnread === true
          ? null
          : button(
              mine,
              () => {
                writes.insist(line)
              },
              true,
            )}
        {isInNewRow ? discard : null}
      </>
    )
  }
  return (
    <>
      {remedy === 'again'
        ? button(
            cellsText(locale, cell.trouble?.code === 'place_renamed' ? 'place_save' : 'retry'),
            () => {
              store.retry(problem.id)
            },
            true,
          )
        : null}
      {remedy === 'seek'
        ? button(
            openText(locale, 'seek'),
            () => {
              if (line.column === undefined) store.retry(problem.id)
              else writes.seekAgain(problem, cell, line.column)
            },
            true,
          )
        : null}
      {remedy === 'empty'
        ? button(
            cellsText(locale, 'empty_it'),
            () => {
              store.emptyBeside(
                problem.id,
                misfits(writes, line).flatMap((column) => spotOf(column) ?? []),
              )
            },
            true,
          )
        : null}
      {remedy === 'cell' || remedy === 'seek' || isInNewRow || isShown ? goToCell : null}
      {onHolder === null ? null : (
        <span onMouseDown={keepFocus}>{button(cellsText(locale, 'go_taken'), onHolder)}</span>
      )}
      {(remedy === 'gone' || isUnreached || cell.isApart === true) && copied !== '' ? (
        <CopyButton context={context} text={copied} />
      ) : null}
      {isInNewRow ? discard : button(cellsText(locale, 'drop'), drop)}
    </>
  )
}

function Line(
  props: LineProps & { readonly unnamed: 'column_gone' | 'column_unnamed' },
): ReactElement {
  const { writes, context, line, name, unnamed } = props
  const { locale } = context
  const { column, cell } = line
  const heading = headingOf(line, context)
  const { text, example } = reasonOf(writes, context, line)
  const isName = column !== undefined && isNamed(column)
  const isNumber = cell.isChosen === true || (isName && cell.value !== null)
  const typed = isNumber ? writes.typedIn(cell) : cell.text
  return (
    <li className="problem-line">
      <b>
        {[name, cell.row?.text ?? ''].find((one) => one !== '') ??
          cellsText(locale, 'record_unnamed')}
      </b>
      <span>{heading === '' ? cellsText(locale, unnamed) : heading}</span>
      <b className="problem-typed">
        {typed === '' ? <span className="muted">{cellsText(locale, 'empty')}</span> : typed}
      </b>
      <span>{example === null ? text : `${text} ${example}`}</span>
      <span className="problem-actions">
        <Actions {...props} />
      </span>
    </li>
  )
}

/** A number no record has: one line for all that wait for it. */
function MissingLine({
  writes,
  context: { locale },
  missing,
  onGoTo,
}: Pick<LineProps, 'writes' | 'context' | 'onGoTo'> & {
  readonly missing: MissingWaited
}): ReactElement {
  const open = useContext(OpenRecord)
  const { column, number, ground, opens, waiting } = missing
  // A new row is not left cell by cell (Actions).
  const isInRows = waiting.some(({ record }) => writes.isUnsavedRow(record))
  return (
    <li className="problem-line is-question">
      <b>{ground?.name}</b>
      <span>{labelText(column.name, locale, column.path)}</span>
      <b className="problem-typed">{number}</b>
      <span>
        {openText(locale, 'not_there', { number })} {rowsWait(missing, locale)}
      </span>
      <span className="problem-actions">
        {open === null ? null : (
          <button
            type="button"
            className="button-secondary is-main"
            onClick={() => {
              open(missing)
            }}
          >
            {openText(locale, 'open', { type: labelText(opens.label, locale, opens.type) })}
          </button>
        )}
        <button
          type="button"
          className="button-secondary"
          onClick={() => {
            writes.seek(missing, 'again')
          }}
        >
          {openText(locale, 'seek')}
        </button>
        {onGoTo === null ? null : (
          <span onMouseDown={keepFocus}>
            <button type="button" className="button-secondary" onClick={onGoTo}>
              {cellsText(locale, 'go')}
            </button>
          </span>
        )}
        {isInRows ? null : (
          <button
            type="button"
            className="button-secondary"
            onClick={() => {
              for (const { id } of waiting) writes.store.drop(id)
            }}
          >
            {cellsText(locale, 'drop')}
          </button>
        )}
      </span>
    </li>
  )
}

/**
 * Every cell that was not saved, over the lower part of the table; also of a row that a filter has taken
 * away since (decision 0024, section 4).
 */
export function ProblemList(props: ProblemListProps): ReactElement | null {
  const { context, store, onGoTo, onShow, typeName, canFind, onClose } = props
  const { locale } = context
  const writes = cellWrites(props.writes)
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const { missing, lines } = unsavedOf(writes)
  // Looked up again they are only away for as long as the server takes: the list stays where it is.
  const isAsking = writes.seen().linking?.isOpen === true
  const count = missing.length + lines.length

  // The button that was pressed goes with its line: the focus stays in the list.
  const before = useRef(count)
  useEffect(() => {
    if (count === 0 && isAsking) return
    const isLess = count < before.current
    before.current = count
    const isLost = document.activeElement === document.body
    if (count > 0) {
      if (isLess && isLost) titleRef.current?.focus()
      return
    }
    // Nothing is left to be listed: back to the cell they were on.
    if (isLess && isLost) backToTable()
    onClose()
  }, [count, isAsking, onClose])

  const seen = store.seen()
  const goTo = (record: string, path: string | undefined, name: string): (() => void) | null => {
    if (path === undefined) return null
    if (seen.placeOf(record) === null && (!canFind || name === '')) return null
    return () => {
      onGoTo({ record, key: name, path })
    }
  }
  const toFirst = ({ waiting: [first] }: MissingWaited): (() => void) | null =>
    first === undefined ? null : goTo(first.record, first.path, writes.nameOf(first.record))
  const toHolder = (line: ProblemLine): (() => void) | null => {
    const { isElsewhere, column } = line
    const { trouble } = line.cell
    const holder = trouble?.code === 'key_taken' ? trouble.holder : undefined
    if (holder === undefined || column === undefined || isElsewhere) return null
    const { id: record, key } = holder
    if (seen.placeOf(record) === null && (!canFind || key === null)) return null
    return () => {
      onGoTo({ record, key: key ?? '', path: column.path })
    }
  }
  return (
    <section
      className={lines.length === 0 ? 'problem-list is-question' : 'problem-list'}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        onClose()
      }}
    >
      <div className="problem-head">
        <h2 id={titleId} ref={titleRef} tabIndex={-1}>
          {allNotSaved(writes, locale)}
        </h2>
        <button
          type="button"
          className="problem-close"
          aria-label={cellsText(locale, 'close')}
          title={cellsText(locale, 'close')}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      <ul>
        {missing.map((one) => (
          <MissingLine key={one.key} {...{ writes, context }} missing={one} onGoTo={toFirst(one)} />
        ))}
        {lines.map((line) => {
          const number = writes.nameOf(line.record, line.problem.number)
          const { view, type } = line.problem
          const isOnCard = isOfCard(view) && onShow !== null && type !== undefined
          const name = number !== '' || type === undefined ? number : (typeName(type) ?? '')
          const show = (): void => {
            if (type !== undefined) onShow?.({ type, record: line.record, spot: line.cell.spot })
          }
          const path = line.isElsewhere ? undefined : line.column?.path
          return (
            <Line
              key={line.key}
              {...{ context, line, name, isOnCard }}
              writes={line.by}
              unnamed={view === writes.view.id ? 'column_gone' : 'column_unnamed'}
              onGoTo={isOnCard ? show : goTo(line.record, path, number)}
              onHolder={toHolder(line)}
            />
          )
        })}
      </ul>
    </section>
  )
}
