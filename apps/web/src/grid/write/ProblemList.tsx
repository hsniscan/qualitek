import { useEffect, useId, useRef, useState, type ReactElement } from 'react'
import { copyToClipboard } from '../../ui/copy.ts'
import { CloseIcon } from '../../ui/icons.tsx'
import type { CellContext } from '../cell-value.ts'
import { keepFocus } from '../StatusRow.tsx'
import type { ProblemListProps } from '../writing.ts'
import { backToTable } from './back-to-table.ts'
import { cellWrites, columnName, spotOf, type CellWrites } from './cell-writes.ts'
import { isNamed } from './cell-names.ts'
import { cellsText } from './messages-cells.ts'
import {
  answersOf,
  linesOf,
  misfits,
  notSaved,
  reasonOf,
  remedyOf,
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
function Actions({ writes, context, line, onGoTo, onHolder }: LineProps): ReactElement {
  const { locale } = context
  const { problem, cell } = line
  const { store } = writes
  const remedy = remedyOf(writes, line)
  const copied = cell.isChosen === true ? (cell.shown ?? '') : cell.text
  const button = (label: string, onClick: () => void, isMain = false): ReactElement => (
    <button
      type="button"
      className={isMain ? 'button-secondary is-main' : 'button-secondary'}
      onClick={onClick}
    >
      {label}
    </button>
  )
  const drop = (): void => {
    store.drop(problem.id)
  }
  // Left alone, the row would be saved with what came along from the one before, and nobody would have looked at it:
  // the person goes to the cell, or leaves the row.
  const isInNewRow = writes.isUnsavedRow(problem.record)
  const goToCell =
    onGoTo === null ? null : (
      // What waits for the cell they are in is let go of by the way there, and said after it.
      <span onMouseDown={keepFocus}>
        {button(cellsText(locale, 'go'), onGoTo, remedy === 'cell')}
      </span>
    )
  const discard = button(cellsText(locale, 'discard_row'), () => {
    store.discard(problem.record)
  })
  if (remedy === 'asked') {
    const { theirs, mine } = answersOf(writes, context, line)
    return (
      <>
        {isInNewRow ? goToCell : button(theirs, drop)}
        {button(
          mine,
          () => {
            store.insist(problem.id)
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
            cellsText(locale, 'retry'),
            () => {
              store.retry(problem.id)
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
      {remedy === 'cell' || isInNewRow ? goToCell : null}
      {onHolder === null ? null : (
        <span onMouseDown={keepFocus}>{button(cellsText(locale, 'go_taken'), onHolder)}</span>
      )}
      {(remedy === 'gone' || onGoTo === null) && copied !== '' ? (
        <CopyButton context={context} text={copied} />
      ) : null}
      {isInNewRow ? discard : button(cellsText(locale, 'drop'), drop)}
    </>
  )
}

function Line(props: LineProps): ReactElement {
  const { writes, context, line, name } = props
  const { locale } = context
  const { column, cell } = line
  const { text, example } = reasonOf(writes, context, line)
  const isName = column !== undefined && isNamed(column)
  const isNumber = cell.isChosen === true || (isName && cell.value !== null)
  const typed = isNumber ? writes.typedIn(cell) : cell.text
  return (
    <li className="problem-line">
      <b>{name === '' ? cellsText(locale, 'record_unnamed') : name}</b>
      <span>
        {column === undefined ? cellsText(locale, 'column_unnamed') : columnName(column, context)}
      </span>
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

/**
 * Every cell that was not saved, over the lower part of the table; also of a row that a filter has taken
 * away since (decision 0024, section 4).
 */
export function ProblemList(props: ProblemListProps): ReactElement | null {
  const { context, store, onGoTo, canFind, onClose } = props
  const { locale } = context
  const writes = cellWrites(props.writes)
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const lines = linesOf(writes)
  const count = lines.length

  // The button that was pressed goes with its line: the focus stays in the list.
  const before = useRef(count)
  useEffect(() => {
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
  }, [count, onClose])

  const seen = store.seen()
  const goTo = ({ record, column }: ProblemLine, name: string): (() => void) | null => {
    if (column === undefined) return null
    if (seen.placeOf(record) === null && (!canFind || name === '')) return null
    return () => {
      onGoTo({ record, key: name, path: column.path })
    }
  }
  const toHolder = ({ column, cell: { trouble } }: ProblemLine): (() => void) | null => {
    const holder = trouble?.code === 'key_taken' ? trouble.holder : undefined
    if (holder === undefined || column === undefined) return null
    const { id: record, key } = holder
    if (seen.placeOf(record) === null && (!canFind || key === null)) return null
    return () => {
      onGoTo({ record, key: key ?? '', path: column.path })
    }
  }
  return (
    <section
      className="problem-list"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        onClose()
      }}
    >
      <div className="problem-head">
        <h2 id={titleId} ref={titleRef} tabIndex={-1}>
          {notSaved(writes.seen(), locale)}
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
        {lines.map((line) => {
          const name = writes.nameOf(line.record)
          return (
            <Line
              key={line.key}
              {...{ writes, context, line, name }}
              onGoTo={goTo(line, name)}
              onHolder={toHolder(line)}
            />
          )
        })}
      </ul>
    </section>
  )
}
