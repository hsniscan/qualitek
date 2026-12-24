import {
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react'
import type { CellEditorProps, EditWay } from '../writing.ts'
import { cellWrites } from './cell-writes.ts'
import { editText } from './edit-text.ts'
import type { CellValue } from './read-cell.ts'

export type Box = HTMLInputElement | HTMLTextAreaElement

export interface CellEdit {
  readonly text: string
  /** Something was typed or chosen: a cell that was only looked at writes nothing. */
  readonly isTouched: boolean
  readonly change: (text: string) => void
  /** Writes what was typed, or `chosen`, and goes on. Null: nothing moves. */
  readonly end: (way: EditWay | null, chosen?: CellValue) => void
  readonly onKeyDown: (event: KeyboardEvent<Box>) => void
  readonly onBlur: (event: FocusEvent<Box>) => void
}

const ARROWS: Readonly<Partial<Record<string, EditWay>>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
}

/** One open cell, whatever its kind: from opening it to leaving it (decision 0024, section 1). */
export function useCellEdit(props: CellEditorProps, box: RefObject<Box | null>): CellEdit {
  const { context, column, record, start, onEnd } = props
  const writes = cellWrites(props.writes)
  const [text, setText] = useState(() => start.typed ?? writes.textOf(record, column))
  const [isTouched, setIsTouched] = useState(start.typed !== null)
  const [mode, setMode] = useState(start.mode)
  const isDone = useRef(false)

  // Opened once, with the value that stands there then: that is what is compared, however long it takes.
  const opened = useRef({ writes, record, column, start })
  useLayoutEffect(() => {
    const first = opened.current
    first.writes.open(first.record, first.column, first.start.typed)
    const element = box.current
    element?.focus({ preventScroll: true })
    // Come to with Tab or Enter: typing writes over what stands there.
    if (first.start.mode === 'type' && first.start.typed === null) element?.select()
    else element?.setSelectionRange(element.value.length, element.value.length)
    return () => {
      // At once: the next cell may be opened in the same moment.
      first.writes.leave()
    }
  }, [box])

  const change = (next: string): void => {
    setText(next)
    setIsTouched(true)
    writes.typed(next)
  }
  const end = (way: EditWay | null, chosen?: CellValue): void => {
    if (isDone.current) return
    isDone.current = true
    if (isTouched || chosen !== undefined) {
      const isByKey = way !== null
      writes.commit(record, column, {
        ...{ text, isByKey },
        ...(chosen === undefined ? {} : { chosen }),
      })
    }
    writes.leave()
    onEnd(way)
  }

  const onKeyDown = (event: KeyboardEvent<Box>): void => {
    const { key, shiftKey, altKey, ctrlKey, metaKey } = event
    // To a column: the table opens the box for its name, and the cell is left like any other.
    if (ctrlKey && key.toLowerCase() === 'g') return
    event.stopPropagation()
    if (event.nativeEvent.isComposing) return
    const go = (way: EditWay): void => {
      event.preventDefault()
      end(way)
    }
    const isPlain = !altKey && !ctrlKey && !metaKey
    if (key === 'Enter' && isPlain) go(shiftKey ? 'above' : 'below')
    else if (key === 'Enter') event.preventDefault()
    else if (key === 'Tab' && isPlain) go(shiftKey ? 'before' : 'next')
    else if (key === 'Escape') {
      event.preventDefault()
      isDone.current = true
      writes.cancel(record, column)
      onEnd(null)
    } else if (key === 'F2') {
      event.preventDefault()
      setMode('fix')
    } else if (key === ';' && ctrlKey && column.type === 'date') {
      event.preventDefault()
      change(editText(writes.today(), writes.ruleOf(column), context.locale))
    } else {
      const way = ARROWS[key]
      if (way !== undefined && mode === 'type' && isPlain && !shiftKey) go(way)
    }
  }
  const onBlur = (event: FocusEvent<Box>): void => {
    // Another window or tab was looked at: the cell stays open.
    if (document.activeElement === event.currentTarget) return
    end(null)
  }
  return { text, isTouched, change, end, onKeyDown, onBlur }
}
