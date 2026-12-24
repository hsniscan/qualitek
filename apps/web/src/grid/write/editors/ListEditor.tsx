import { useEffect, useId, useState, type KeyboardEvent, type ReactElement } from 'react'
import { CheckIcon } from '../../../ui/icons.tsx'
import { labelText } from '../../../ui/show.ts'
import type { CellEditorProps } from '../../writing.ts'
import { cellWrites, columnName } from '../cell-writes.ts'
import type { CellOption } from '../cell-rule.ts'
import { CellPopup } from '../CellPopup.tsx'
import { cellsText } from '../messages-cells.ts'
import { readCell } from '../read-cell.ts'
import { useCellEdit, type Box } from '../use-cell-edit.ts'
import { useFrame } from '../use-frame.ts'
import { fitting, idsOf, optionsOf, severalIn, valueOfOption, withTicked } from './list-options.ts'
import { ProblemText } from '../ProblemText.tsx'

/** One of a list, yes or no, or with `many` some of a list: typed, or chosen from what fits the text. */
export function ListEditor(props: CellEditorProps): ReactElement {
  const { context, column, record } = props
  const { locale } = context
  const writes = cellWrites(props.writes)
  const { anchor: box, frame } = useFrame<HTMLInputElement>()
  const edit = useCellEdit(props, box)
  const listId = useId()
  const [moved, setMoved] = useState<string | null>(null)

  const rule = writes.ruleOf(column)
  const isMany = rule.many === true
  const all = optionsOf(rule, context)
  const current = writes.valueOf(record, column)
  const now = idsOf(current)
  const nameOf = ({ id, label }: CellOption): string => labelText(label, locale, id)

  const several = isMany ? severalIn(all, edit.text, now) : null
  // Opened to be looked at it shows all there is; the text narrows it once something is typed.
  const looked = edit.isTouched ? (several?.rest ?? edit.text) : ''
  const shown = fitting(all, looked, now)
  const ofText = ((): string | null => {
    if (isMany || !edit.isTouched) return isMany ? null : (now[0] ?? null)
    const read = readCell(edit.text, rule, {
      ...{ locale, today: writes.today() },
      ...(current === null ? {} : { now: current }),
    })
    if (read.kind === 'value') return idsOf(read.value)[0] ?? null
    return read.kind === 'guess' ? (idsOf(read.suggested)[0] ?? null) : null
  })()
  const marked = shown.some(({ id }) => id === moved) ? moved : ofText
  const markedAt = shown.findIndex(({ id }) => id === marked)
  const idAt = (at: number): string => `${listId}-${String(at)}`

  useEffect(() => {
    if (markedAt < 0) return
    const element: Partial<HTMLElement> | null = document.getElementById(
      `${listId}-${String(markedAt)}`,
    )
    // Not in a browser that lays nothing out.
    element?.scrollIntoView?.({ block: 'nearest' })
  }, [listId, markedAt, frame])

  const change = (text: string): void => {
    setMoved(null)
    edit.change(text)
  }
  const tick = (id: string): void => {
    if (several === null) return
    edit.change(withTicked(all, several, id, nameOf))
    setMoved(id)
  }
  const onKeyDown = (event: KeyboardEvent<Box>): void => {
    const { key } = event
    const isPlain = !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
    const step = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0
    if (step !== 0 && isPlain) {
      event.preventDefault()
      event.stopPropagation()
      const from = markedAt === -1 && step === -1 ? shown.length : markedAt
      const at = Math.min(Math.max(from + step, 0), shown.length - 1)
      setMoved(shown[at]?.id ?? null)
      return
    }
    // Only where the arrows have led: anywhere else it is a letter of the text.
    if (key === ' ' && isPlain && isMany && moved !== null && markedAt >= 0) {
      event.preventDefault()
      event.stopPropagation()
      tick(moved)
      return
    }
    const isEnd = (key === 'Enter' || key === 'Tab') && !event.altKey && !event.ctrlKey
    if (isEnd && !isMany && moved !== null && marked === moved) {
      event.preventDefault()
      event.stopPropagation()
      const chosen = valueOfOption(rule, moved)
      if (key === 'Enter') edit.end(event.shiftKey ? 'above' : 'below', chosen)
      else edit.end(event.shiftKey ? 'before' : 'next', chosen)
      return
    }
    edit.onKeyDown(event)
  }

  const problem = writes.problemAt(record, column)
  const how = cellsText(locale, isMany ? 'how_many' : 'how_one')
  return (
    <>
      <input
        ref={box}
        data-editor=""
        className="cell-box"
        type="text"
        role="combobox"
        aria-label={columnName(column, context)}
        aria-expanded="true"
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={markedAt === -1 ? undefined : idAt(markedAt)}
        aria-invalid={problem === null ? undefined : true}
        autoComplete="off"
        spellCheck={false}
        value={edit.text}
        onChange={(event) => {
          change(event.currentTarget.value)
        }}
        onKeyDown={onKeyDown}
        onBlur={edit.onBlur}
      />
      <CellPopup anchor={box} frame={frame} className="cell-list">
        <ul
          id={listId}
          role="listbox"
          aria-label={cellsText(locale, 'options', { column: columnName(column, context) })}
          aria-multiselectable={isMany}
          // The box keeps the focus: leaving it would write the half text.
          onPointerDown={(event) => {
            event.preventDefault()
          }}
          onMouseDown={(event) => {
            event.preventDefault()
          }}
        >
          {shown.map((option, at) => {
            const isTicked = several?.chosen.includes(option.id) ?? false
            return (
              <li
                key={option.id}
                id={idAt(at)}
                role="option"
                aria-selected={isMany ? isTicked : at === markedAt}
                className={at === markedAt ? 'is-marked' : undefined}
                onClick={() => {
                  if (isMany) tick(option.id)
                  else edit.end(null, valueOfOption(rule, option.id))
                }}
              >
                {isMany ? (
                  <i className="cell-tick" aria-hidden="true">
                    {isTicked ? <CheckIcon /> : null}
                  </i>
                ) : null}
                <span>{nameOf(option)}</span>
              </li>
            )
          })}
        </ul>
        {shown.length === 0 ? (
          <p className="cell-list-none">{cellsText(locale, 'no_option')}</p>
        ) : null}
        <div className="cell-list-foot">
          {problem === null || edit.isTouched ? null : (
            <ProblemText {...{ writes: props.writes, context, column, record }} />
          )}
          <p>{how}</p>
        </div>
      </CellPopup>
    </>
  )
}
