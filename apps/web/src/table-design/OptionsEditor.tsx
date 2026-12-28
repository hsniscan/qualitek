import { useId, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import { idList } from '../people/parts.tsx'
import { CloseIcon } from '../ui/icons.tsx'
import type { FormWrong } from './ChoicePart.tsx'
import type { Words } from './design-text.ts'
import { GripIcon } from './layout-icons.tsx'
import { sayDesign } from './messages-design.ts'
import {
  isBlank,
  linesOf,
  MAX_OPTIONS,
  movedTo,
  withBox,
  withLines,
  type OwnOption,
} from './option-draft.ts'
import { dragClass, ROW, useRowDrag } from './use-row-drag.ts'

export interface OptionsEditorProps extends Words {
  readonly options: readonly OwnOption[]
  readonly wrong: FormWrong | null
  readonly isBusy: boolean
  readonly onWrite: (options: readonly OwnOption[]) => void
}

/** What takes the focus once the boxes are drawn anew; `id` null: the button under them. */
interface Next {
  readonly id: string | null
  readonly what: 'input' | '.layout-grip' | '.option-remove'
}
/** The box that moves up under a finger that has just taken one out is not taken out by the same double press. */
const AGAIN_MS = 400

/** "Seçenekler": the options of one column, each in its own box, in the order they are offered in a cell. */
export function OptionsEditor(props: OptionsEditorProps): ReactElement {
  const { t, locale, options, wrong, isBusy, onWrite } = props
  const say = sayDesign(locale)
  const own = useId()
  const part = (name: string): string => `${own}-${name}`
  const listRef = useRef<HTMLUListElement>(null)
  const addRef = useRef<HTMLButtonElement>(null)
  const next = useRef<Next | null>(null)
  const removedAt = useRef(Number.NEGATIVE_INFINITY)
  /** Read out: whoever sees the boxes sees where it went. */
  const [told, setTold] = useState('')
  const isFull = options.length >= MAX_OPTIONS
  const nameOf = (option: OwnOption, at: number): string =>
    isBlank(option) ? say('option_n', { n: String(at + 1) }) : option.name.trim()

  useLayoutEffect(() => {
    const to = next.current
    next.current = null
    if (to === null) return
    const item = [...(listRef.current?.children ?? [])].find(
      (one) => one.getAttribute(ROW) === to.id,
    )
    ;(item?.querySelector<HTMLElement>(to.what) ?? addRef.current)?.focus()
  }, [options])

  const add = (after: string | null): void => {
    const { options: more, id } = withBox(options, after)
    if (isBusy || id === null) return
    next.current = { id, what: 'input' }
    onWrite(more)
  }
  /** Enter: on to an empty box, or to a new one. */
  const goOn = (at: number): void => {
    const [option, below] = [options[at], options[at + 1]]
    if (option === undefined || isBlank(option)) return
    if (below === undefined || !isBlank(below)) {
      add(option.id)
      return
    }
    const box = listRef.current?.children[at + 1]?.querySelector('input')
    box?.focus()
  }
  const remove = (at: number, when: number): void => {
    if (isBusy || when - removedAt.current < AGAIN_MS) return
    removedAt.current = when
    const left = options.toSpliced(at, 1)
    next.current = { id: (left[at] ?? left.at(-1))?.id ?? null, what: '.option-remove' }
    onWrite(left)
  }
  const move = (id: string, to: number): void => {
    const from = options.findIndex((one) => one.id === id)
    const option = options[from]
    if (isBusy || option === undefined || to < 0 || to >= options.length || to === from) return
    next.current = { id, what: '.layout-grip' }
    setTold(t('columns_place', { name: nameOf(option, from), at: to + 1, n: options.length }))
    onWrite(movedTo(options, id, to))
  }
  const { drag, onGrip } = useRowDrag(move)
  const rows = options.map(({ id }) => id)

  return (
    <div className="field" role="group" aria-labelledby={part('title')}>
      <span id={part('title')} className="design-title">
        {say('options')}
      </span>
      <p role="status" className="visually-hidden">
        {told}
      </p>
      <ul ref={listRef} className={drag === null ? 'option-list' : 'option-list is-dragging'}>
        {options.map((option, at) => {
          const { id, name } = option
          const isWrong = wrong !== null && wrong.option === id
          const className = `option-row${dragClass(rows, id, drag)}`
          return (
            <li key={id} {...{ [ROW]: id, className }}>
              <div className="option-line">
                <button
                  type="button"
                  className="layout-grip"
                  aria-label={say('option_move_name', { name: nameOf(option, at) })}
                  aria-describedby={part('move')}
                  title={say('option_move')}
                  aria-disabled={isBusy}
                  onPointerDown={(event) => {
                    if (!isBusy) onGrip(event)
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                    event.preventDefault()
                    move(id, event.key === 'ArrowUp' ? at - 1 : at + 1)
                  }}
                >
                  <GripIcon />
                </button>
                <div className="input-row">
                  <input
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    readOnly={isBusy}
                    aria-label={say('option_n', { n: String(at + 1) })}
                    aria-invalid={isWrong}
                    aria-describedby={idList(isWrong ? part('wrong') : null)}
                    value={name}
                    onChange={(event) => {
                      onWrite(
                        options.map((one) =>
                          one.id === id ? { id, name: event.target.value } : one,
                        ),
                      )
                    }}
                    onPaste={(event) => {
                      // In one box several lines would run together.
                      const lines = linesOf(event.clipboardData.getData('text/plain'))
                      if (isBusy || lines.length < 2) return
                      event.preventDefault()
                      onWrite(withLines(options, id, lines))
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return
                      // It sends the form from every other box; the end of a word that is still composed is not one.
                      event.preventDefault()
                      if (!event.nativeEvent.isComposing) goOn(at)
                    }}
                  />
                </div>
                <button
                  type="button"
                  className="filter-panel-close option-remove"
                  aria-label={say('option_remove_name', { name: nameOf(option, at) })}
                  title={say('option_remove')}
                  aria-disabled={isBusy}
                  onClick={(event) => {
                    remove(at, event.timeStamp)
                  }}
                >
                  <CloseIcon />
                </button>
              </div>
              {isWrong ? (
                <p id={part('wrong')} role="alert" className="field-error">
                  {wrong.text}
                </p>
              ) : null}
            </li>
          )
        })}
      </ul>
      <span id={part('move')} hidden>
        {say('option_move')}
      </span>
      <button
        ref={addRef}
        type="button"
        className="button-quiet option-add"
        aria-disabled={isBusy || isFull}
        onClick={() => {
          add(null)
        }}
      >
        {say('option_add')}
      </button>
      {wrong !== null && wrong.option === null ? (
        <p role="alert" className="field-error">
          {wrong.text}
        </p>
      ) : null}
      {isFull ? <p className="field-hint">{say('options_full')}</p> : null}
      <p className="field-hint">{say('options_text')}</p>
    </div>
  )
}
