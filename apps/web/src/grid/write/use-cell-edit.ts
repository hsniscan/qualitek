import {
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react'
import { isCardKey } from '../keys.ts'
import { wayOf, type EditWay, type Typing } from '../typing.ts'
import type { CellEditorProps, EditStart } from '../writing.ts'
import { SEVERAL, type ChosenName } from './cell-names.ts'
import { cellWrites, type Draft } from './cell-writes.ts'
import { editText } from './edit-text.ts'
import type { CellValue } from './read-cell.ts'

export type Box = HTMLInputElement | HTMLTextAreaElement

export interface CellEdit extends Pick<Draft, 'text' | 'isTouched' | 'picked' | 'red'> {
  /** As in Draft; undefined: nothing was changed in the list yet. */
  readonly links: Draft['change']
  readonly change: (text: string, more?: Pick<Draft, 'picked' | 'change'>) => void
  /** Writes what was typed, or `chosen`, and goes on. Null: nothing moves. */
  readonly end: (way: EditWay | null, chosen?: CellValue | ChosenName, typing?: Typing) => void
  /** The same without going anywhere: said with a button, and so in sight of what the list suggests. */
  readonly save: () => void
  /** What was typed is not wanted. */
  readonly cancel: () => void
  readonly onKeyDown: (event: KeyboardEvent<Box>) => void
  /** Of a box with one line: several copied cells do not become one text in it. */
  readonly onPasteOne: (event: ClipboardEvent<Box>) => void
  readonly onBlur: (event: FocusEvent<Box>) => void
}

const ARROWS: Readonly<Partial<Record<string, EditWay>>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
}

const isHere = (way: EditWay | null): boolean => way === null || way === 'below' || way === 'above'

/** `stands`: what is in the cell. Changed, what was typed before the box was there comes after it. */
function draftFrom({ typed, mode }: EditStart, stands: string): Draft {
  const text = typed === null ? stands : mode === 'fix' ? `${stands}${typed}` : typed
  return { text, isTouched: typed !== null, mode, caret: null }
}

/**
 * One open cell, whatever its kind: from opening it to leaving it (decision 0024, section 1). Its box may be
 * taken away and drawn anew meanwhile, in a table that becomes narrow: the text is then that of the edit.
 */
export function useCellEdit(props: CellEditorProps, box: RefObject<Box | null>): CellEdit {
  const { context, column, record, start, onEnd, onHint } = props
  const writes = cellWrites(props.writes)
  const [draft, setDraft] = useState(
    () => writes.draftOf(start) ?? draftFrom(start, writes.textOf(record, column)),
  )
  const { isTouched, mode, picked, change: links, red } = draft
  // Of a new row something may come into the cell while it is open, as from the drawing: it is saved with that, and so
  // the box shows it for as long as nothing is typed there.
  const text =
    record.isNew === 'draft' && !isTouched && picked === undefined
      ? writes.textOf(record, column)
      : draft.text
  const hasChosen = (red?.found.length ?? 0) > 0
  const isDone = useRef(false)

  const put = (next: Partial<Draft>): void => {
    setDraft((last) => ({ ...last, ...next }))
    writes.drafted(start, next)
  }
  const change: CellEdit['change'] = (next, more = {}) => {
    put({ ...more, text: next, isTouched: true })
  }
  const finish = (
    way: EditWay | null,
    isByKey: boolean,
    chosen?: CellValue | ChosenName,
    typing?: Typing,
  ): void => {
    if (isDone.current) return
    isDone.current = true
    // What was found in the red text is chosen already: whoever opened the cell themselves and presses Enter or "Save"
    // wants that. Not where the last Enter led to, nor by going elsewhere.
    const isAgreed = isByKey && mode === 'fix' && hasChosen && text !== '' && isHere(way)
    if (isTouched || chosen !== undefined || isAgreed) {
      writes.commit(record, column, {
        ...{ text, isByKey },
        ...(red !== undefined && hasChosen && text.trim() === ''
          ? { drops: red.missing.length + red.several.length === 0 ? red.text : '' }
          : {}),
        ...(chosen === undefined ? {} : { chosen }),
        ...(picked === undefined ? {} : { picked }),
        ...(links === undefined ? {} : { change: links }),
      })
    }
    if ((way === 'below' || way === 'above') && start.ofRow === undefined)
      writes.entered(record, column)
    writes.leave(start)
    onEnd(way, typing)
  }
  const end: CellEdit['end'] = (way, chosen, typing) => {
    finish(way, way !== null, chosen, typing)
  }
  const cancel = (): void => {
    isDone.current = true
    writes.cancel(record, column)
    onEnd(null)
  }

  /**
   * On a card typing writes over what stands there (decision 164), but where that is several: they would all be gone
   * with the first letter, unasked (165).
   */
  const isOnCard = start.isInCard === true && column.write?.many !== true
  /** The same in the table, come to with Tab or Enter. */
  const isOver = isOnCard || (start.mode === 'type' && start.typed === null)
  /** Opened once, with the value that stands there then: that is what is compared, however long it takes. */
  const begin = (): (() => void) => {
    const isNew = writes.open(start, record, column, draft)
    const element = box.current
    const caret = writes.draftOf(start)?.caret ?? null
    element?.focus({ preventScroll: true })
    if (caret !== null) element?.setSelectionRange(...caret)
    else if (isOver) element?.select()
    else element?.setSelectionRange(element.value.length, element.value.length)
    // What was typed before it was there, and went on from here.
    if (isNew && start.onward !== null) {
      end(start.onward.way, undefined, start.onward.next)
    }
    return () => {
      const { selectionStart, selectionEnd } = element ?? {}
      if (selectionStart != null && selectionEnd != null)
        writes.drafted(start, { caret: [selectionStart, selectionEnd] })
    }
  }
  const first = useRef(begin)
  useLayoutEffect(() => first.current(), [])

  const readRed = (): void => {
    if (red !== undefined) return
    void writes.redPartsOf(record, column).then((found) => {
      const now = writes.draftOf(start)
      if (found === null || now === null || isDone.current) return
      // Who types already writes over the text: what of it would be gone is asked when that is saved.
      if (now.isTouched) put({ red: { ...found, found: [] } })
      else
        put({
          ...{ red: found, picked: found.found },
          text: found.found.map(({ name }) => name).join(SEVERAL),
        })
    })
  }
  const firstRed = useRef(readRed)
  useLayoutEffect(() => {
    firstRed.current()
  }, [])

  const shown = useRef(text)
  useLayoutEffect(() => {
    if (shown.current === text) return
    shown.current = text
    // As when it was opened: the first letter goes over what stands there.
    if (!isTouched && (mode === 'type' || isOnCard)) box.current?.select()
  }, [text, isTouched, mode, isOnCard, box])

  // Closed from elsewhere: nothing is written, and what could not be saved in the cell before stays in the list.
  useLayoutEffect(() => {
    writes.onShut(start, () => {
      isDone.current = true
      onEnd(null)
    })
  })

  const onKeyDown = (event: KeyboardEvent<Box>): void => {
    const { key, shiftKey, altKey, ctrlKey, metaKey } = event
    // To a column: the table opens the box for its name, and the cell is left like any other.
    if (ctrlKey && key.toLowerCase() === 'g') return
    // The table writes the cell and opens the card of the row.
    if (isCardKey(event) && !event.nativeEvent.isComposing) {
      event.preventDefault()
      return
    }
    event.stopPropagation()
    if (event.nativeEvent.isComposing) return
    const go = (way: EditWay): void => {
      event.preventDefault()
      end(way)
    }
    const isPlain = !altKey && !ctrlKey && !metaKey
    // What was typed into the box the browser undoes itself, also when no letter of it is left. Untouched it is only
    // where the last Enter led to: it is closed, and what was written before is undone.
    const undoes = isTouched ? null : wayOf(event)
    if (undoes !== null) {
      event.preventDefault()
      if (!event.repeat) writes.step(undoes)
      return
    }
    if (key === 'Enter' && isPlain) go(shiftKey ? 'above' : 'below')
    else if (key === 'Enter') event.preventDefault()
    else if (key === 'Tab' && isPlain) go(shiftKey ? 'before' : 'next')
    else if (key === 'Escape') {
      event.preventDefault()
      cancel()
    } else if (key === 'F2') {
      event.preventDefault()
      put({ mode: 'fix' })
    } else if (key === ';' && ctrlKey && column.type === 'date') {
      event.preventDefault()
      change(editText(writes.today(), writes.ruleOf(column), context.locale))
    } else {
      const way = ARROWS[key]
      if (way !== undefined && mode === 'type' && isPlain && !shiftKey) go(way)
    }
  }
  const onPasteOne = (event: ClipboardEvent<Box>): void => {
    // A cell that is copied from a spreadsheet ends with its line.
    if (!/[\t\r\n]/.test(event.clipboardData.getData('text').replace(/\r?\n$/, ''))) return
    event.preventDefault()
    onHint('one_cell')
  }
  const onBlur = (event: FocusEvent<Box>): void => {
    // Another window or tab was looked at: the cell stays open.
    if (document.activeElement === event.currentTarget) return
    // In a sheet it only means that the keyboard of the phone was put away: its buttons say what is to become of it.
    if (start.isSheet === true) return
    end(null)
  }
  return {
    ...{ text, isTouched, links, change, end, cancel, onKeyDown, onPasteOne, onBlur },
    ...(picked === undefined ? {} : { picked }),
    ...(red === undefined ? {} : { red }),
    save: () => {
      finish(null, true)
    },
  }
}
