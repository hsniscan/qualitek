import {
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react'
import { CheckIcon } from '../../../ui/icons.tsx'
import { labelText } from '../../../ui/show.ts'
import { OpenRecord } from '../../open-record.ts'
import type { CellEditorProps } from '../../writing.ts'
import {
  lookupParts,
  namesAt,
  partsOf,
  SEVERAL,
  type CellOption,
  type ChosenName,
} from '../cell-names.ts'
import { cellWrites, columnName, spotOf } from '../cell-writes.ts'
import { EditPlace } from '../EditPlace.tsx'
import { givesOf } from '../given.ts'
import { cellsText, type CellsMessageKey } from '../messages-cells.ts'
import { openText } from '../messages-open.ts'
import { useCellEdit, type Box, type CellEdit } from '../use-cell-edit.ts'
import { useFrame } from '../use-frame.ts'
import { OptionLine } from './OptionLine.tsx'
import { useCellList, type CellList } from './use-cell-list.ts'

/** In place of an option: a record that is not there is opened. */
const NEW = 'new'
const nameOf = ({ id, label, shares, gives }: CellOption): ChosenName => ({
  ...{ id, name: label, shares },
  gives: givesOf(gives),
})

const LIST_SAYS: Readonly<Record<Exclude<CellList['is'], 'read' | 'waits'>, CellsMessageKey>> = {
  reading: 'list_reading',
  failed: 'list_unread',
}

/** Of a cell with several: whom the text names already, and the part of it that names nobody yet. */
interface Ticks {
  readonly ids: readonly string[]
  readonly rest: string
  readonly toggled: (option: CellOption) => string
}
function ticksOf(text: string, known: readonly ChosenName[]): Ticks {
  const parts = lookupParts(partsOf(text), known)
  const isOpenEnd = parts.at(-1)?.id === undefined && !/;\s*$/.test(text)
  return {
    ids: parts.flatMap(({ id }) => id ?? []),
    rest: isOpenEnd ? (parts.at(-1)?.text ?? '') : '',
    toggled: ({ id, label }) => {
      // What was typed to find it goes.
      const kept = isOpenEnd ? parts.slice(0, -1) : parts
      const left = kept.filter((part) => part.id !== id)
      const names = left.map((part) => part.text)
      return [...names, ...(left.length === kept.length ? [label] : [])].join(SEVERAL)
    },
  }
}

const howOf = (type: string, isMany: boolean): readonly [CellsMessageKey, CellsMessageKey] => {
  if (type !== 'link') return ['how_name', 'how_name_touch']
  return isMany ? ['how_numbers', 'how_numbers_touch'] : ['how_number', 'how_number_touch']
}

/**
 * A cell that names a record, a company or a person (decision 0024, section 3). Enter looks up what is typed,
 * whether the list has come by then or not: none of it is marked by itself, so that nobody who types K-01 gets
 * K-014. One of the list is written only when the arrows have led there, or when it is pressed; and only of the list
 * of the text in the box: whoever types on and is faster than the list does not get one of that before.
 */
export function NameEditor(props: CellEditorProps): ReactElement {
  const { context, column, record } = props
  const { locale } = context
  const writes = cellWrites(props.writes)
  const { anchor: box, frame } = useFrame<HTMLInputElement>()
  const edit = useCellEdit(props, box)
  const listId = useId()
  /** Where the arrows have led, and in the list of which text: that one stays while somebody is in it. */
  const [moved, setMoved] = useState<{ readonly id: string; readonly search: string } | null>(null)
  /** The option that lay under the finger when it was put there. */
  const pressed = useRef<string | null>(null)

  const spot = spotOf(column)
  const isMany = spot?.many === true
  const { picked = [] } = edit
  const stands = spot === null ? [] : namesAt((writes.known(record.id) ?? record).values, spot)
  const ticks = isMany ? ticksOf(edit.text, [...stands, ...picked]) : null
  // Opened to be looked at it shows all there is; the text narrows it once something is typed, also before.
  const isTyped = edit.isTouched || edit.text !== stands.map(({ name }) => name).join(SEVERAL)
  const search = moved?.search ?? (isTyped ? (ticks?.rest ?? edit.text.trim()) : '')
  const { list, isOwn } = useCellList(props, search)
  const shown = list.is === 'read' ? list.found.options : []
  const markedAt = isOwn ? shown.findIndex(({ id }) => id === moved?.id) : -1
  const marked = shown[markedAt]
  const open = useContext(OpenRecord)
  // Only where there is nothing to choose from: whoever has typed half a number sees those that begin so.
  const isNone = isOwn && list.is === 'read' && shown.length === 0 && !isMany
  const missing = isNone && open !== null ? writes.missingIn(record, column, edit.text) : null
  const isNewMarked = missing !== null && moved?.id === NEW
  const openNew = (): void => {
    if (missing === null) return
    // The cell is left as by any press beside it; then the window is there, before another key is.
    edit.end(null)
    open?.(missing, record.id)
  }
  const idAt = (at: number): string => `${listId}-${String(at)}`

  useEffect(() => {
    if (markedAt < 0) return
    const element: Partial<HTMLElement> | null = document.getElementById(
      `${listId}-${String(markedAt)}`,
    )
    // Not in a browser that lays nothing out.
    element?.scrollIntoView?.({ block: 'nearest' })
  }, [listId, markedAt])

  const tick = (option: CellOption): void => {
    if (ticks === null) return
    edit.change(ticks.toggled(option), { picked: [...picked, nameOf(option)] })
  }
  const onKeyDown = (event: KeyboardEvent<Box>): void => {
    const { key } = event
    const isPlain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
    const step = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0
    const take = (): void => {
      event.preventDefault()
      event.stopPropagation()
    }
    if (step !== 0 && isPlain) {
      take()
      if (!isOwn) return
      if (missing !== null) {
        setMoved(step === 1 ? { id: NEW, search } : null)
        return
      }
      // Up from the first one: back to the text, and nothing is marked.
      const to = shown[Math.min(markedAt + step, shown.length - 1)]
      setMoved(to === undefined ? null : { id: to.id, search })
      return
    }
    if (key === ' ' && isPlain && isMany && marked !== undefined) {
      take()
      tick(marked)
      return
    }
    const isEnd = (key === 'Enter' || key === 'Tab') && !event.altKey && !event.ctrlKey
    if (isNewMarked && key === 'Enter' && isPlain) {
      take()
      if (!event.repeat) openNew()
      return
    }
    if (isEnd && !isMany && marked !== undefined) {
      take()
      if (key === 'Enter') edit.end(event.shiftKey ? 'above' : 'below', nameOf(marked))
      else edit.end(event.shiftKey ? 'before' : 'next', nameOf(marked))
      return
    }
    edit.onKeyDown(event)
  }

  const problem = writes.problemAt(record, column)
  const [keys, touch] = howOf(column.type, isMany)
  return (
    <EditPlace
      of={props}
      edit={edit}
      list={{
        ...{ anchor: box, frame },
        how: [cellsText(locale, keys), cellsText(locale, touch)],
        body: (
          <>
            {edit.red === undefined ? null : <RedNote red={edit.red} locale={locale} />}
            <ul
              id={listId}
              role="listbox"
              aria-label={cellsText(locale, 'options', { column: columnName(column, context) })}
              aria-multiselectable={isMany}
              aria-busy={!isOwn}
            >
              {shown.map((option, at) => {
                const isTicked = ticks?.ids.includes(option.id) === true
                return (
                  <li
                    key={option.id}
                    id={idAt(at)}
                    role="option"
                    aria-selected={isMany ? isTicked : at === markedAt}
                    className={at === markedAt ? 'is-marked' : undefined}
                    onPointerDown={() => {
                      pressed.current = isOwn ? option.id : null
                    }}
                    onClick={({ detail }) => {
                      // Another one may have come to lie there since it was pressed.
                      if (!isOwn || (detail > 0 && pressed.current !== option.id)) return
                      if (isMany) tick(option)
                      else edit.end(null, nameOf(option))
                    }}
                  >
                    {isMany ? (
                      <i className="cell-tick" aria-hidden="true">
                        {isTicked ? <CheckIcon /> : null}
                      </i>
                    ) : null}
                    <OptionLine
                      {...{ context, option }}
                      describe={list.is === 'read' ? list.found.describe : undefined}
                    />
                  </li>
                )
              })}
              {missing === null ? null : (
                <li
                  id={idAt(0)}
                  role="option"
                  aria-selected={isNewMarked}
                  className={isNewMarked ? 'is-new is-marked' : 'is-new'}
                  onPointerDown={() => {
                    pressed.current = NEW
                  }}
                  onClick={({ detail }) => {
                    if (detail === 0 || pressed.current === NEW) openNew()
                  }}
                >
                  {openText(locale, 'open_number', {
                    type: labelText(missing.opens.label, locale, missing.opens.type),
                    number: missing.number,
                  })}
                </li>
              )}
            </ul>
            <ListNote {...{ list, locale }} ground={writes.groundOf(column)} />
          </>
        ),
      }}
    >
      <input
        ref={box}
        data-editor=""
        className="cell-box"
        type="text"
        role="combobox"
        aria-label={columnName(column, context)}
        aria-expanded={shown.length > 0 || missing !== null}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={isNewMarked ? idAt(0) : markedAt === -1 ? undefined : idAt(markedAt)}
        aria-invalid={problem === null ? undefined : true}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={edit.text}
        onChange={(event) => {
          setMoved(null)
          edit.change(event.currentTarget.value)
        }}
        onKeyDown={onKeyDown}
        onPaste={edit.onPasteOne}
        onBlur={edit.onBlur}
      />
    </EditPlace>
  )
}

/** What the red text of the cell names besides, and is not chosen. */
function RedNote({
  red: { missing, several },
  locale,
}: {
  readonly red: NonNullable<CellEdit['red']>
  readonly locale: CellEditorProps['context']['locale']
}): ReactElement {
  const said = (
    key: 'red_missing' | 'red_several',
    parts: readonly string[],
  ): ReactElement | null =>
    parts.length === 0 ? null : (
      <p className="cell-list-none">{cellsText(locale, key, { parts: parts.join(', ') })}</p>
    )
  return (
    <div role="status">
      {said('red_missing', missing)}
      {said('red_several', several)}
    </div>
  )
}

/** Why there is nothing to choose from, or not all of it. */
export function ListNote({
  list,
  locale,
  ground,
}: {
  readonly list: CellList
  readonly locale: CellEditorProps['context']['locale']
  readonly ground: string
}): ReactElement | null {
  const text = ((): string | null => {
    if (list.is === 'waits') return cellsText(locale, 'waits_for', { ground })
    if (list.is !== 'read') return cellsText(locale, LIST_SAYS[list.is])
    if (list.found.options.length === 0) return cellsText(locale, 'list_empty')
    return list.found.hasMore ? cellsText(locale, 'list_more') : null
  })()
  return text === null ? null : <p className="cell-list-none">{text}</p>
}
