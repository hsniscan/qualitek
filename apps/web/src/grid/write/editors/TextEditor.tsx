import { useLayoutEffect, useRef, type KeyboardEvent, type ReactElement } from 'react'
import type { CellEditorProps } from '../../writing.ts'
import { TIP_ID } from '../../writing.ts'
import { cellWrites, columnName } from '../cell-writes.ts'
import { EditPlace } from '../EditPlace.tsx'
import { useCellEdit, type Box } from '../use-cell-edit.ts'

const NUMBERS: ReadonlySet<string> = new Set(['number', 'range'])

/** A number, a day, a short text. */
export function TextEditor(props: CellEditorProps): ReactElement {
  const { context, column, record } = props
  const box = useRef<HTMLInputElement>(null)
  const edit = useCellEdit(props, box)
  const isWrong = cellWrites(props.writes).problemAt(record, column) !== null
  return (
    <EditPlace of={props} edit={edit}>
      <input
        ref={box}
        data-editor=""
        className="cell-box"
        type="text"
        inputMode={NUMBERS.has(column.type) ? 'decimal' : undefined}
        aria-label={columnName(column, context)}
        aria-invalid={isWrong || undefined}
        aria-describedby={isWrong ? TIP_ID : undefined}
        autoComplete="off"
        spellCheck={false}
        value={edit.text}
        onChange={(event) => {
          edit.change(event.currentTarget.value)
        }}
        onKeyDown={edit.onKeyDown}
        onPaste={edit.onPasteOne}
        onBlur={edit.onBlur}
      />
    </EditPlace>
  )
}

/** Keeps the wide box of a long text inside the table: it grows to the side and the way where there is room. */
function keepInside(element: HTMLTextAreaElement): void {
  const cell = element.closest('.grid-cell, .record-edit')
  const scroller = element.closest('.grid-scroller, .record-body')
  if (cell === null || scroller === null) return
  element.style.height = 'auto'
  element.style.height = `${String(element.scrollHeight + 4)}px`
  const [at, seen] = [cell.getBoundingClientRect(), scroller.getBoundingClientRect()]
  element.classList.toggle('is-leftward', at.left + element.offsetWidth > seen.right)
  element.classList.toggle('is-upward', at.top + element.offsetHeight > seen.bottom)
}

/** A text with lines: Enter goes on to the next cell, with Alt it begins another line. */
export function LongTextEditor(props: CellEditorProps): ReactElement {
  const { context, column, record } = props
  const box = useRef<HTMLTextAreaElement>(null)
  const edit = useCellEdit(props, box)
  const isWrong = cellWrites(props.writes).problemAt(record, column) !== null
  useLayoutEffect(() => {
    if (box.current !== null) keepInside(box.current)
  }, [edit.text])
  const onKeyDown = (event: KeyboardEvent<Box>): void => {
    if (event.key !== 'Enter' || !event.altKey) {
      edit.onKeyDown(event)
      return
    }
    event.preventDefault()
    event.stopPropagation()
    const { currentTarget } = event
    const { selectionStart, selectionEnd } = currentTarget
    currentTarget.setRangeText('\n', selectionStart ?? 0, selectionEnd ?? 0, 'end')
    edit.change(currentTarget.value)
  }
  return (
    <EditPlace of={props} edit={edit}>
      <textarea
        ref={box}
        data-editor=""
        className="cell-box is-long"
        rows={3}
        aria-label={columnName(column, context)}
        aria-invalid={isWrong || undefined}
        aria-describedby={isWrong ? TIP_ID : undefined}
        value={edit.text}
        onChange={(event) => {
          edit.change(event.currentTarget.value)
        }}
        onKeyDown={onKeyDown}
        onBlur={edit.onBlur}
      />
    </EditPlace>
  )
}
