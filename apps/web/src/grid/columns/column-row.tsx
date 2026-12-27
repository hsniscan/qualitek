import { useLayoutEffect, useRef, type KeyboardEvent, type ReactElement } from 'react'
import type { Translate } from '../../messages.ts'
import type { GridColumn } from '../types.ts'

// What a row of "Sütunlar" is made of. Its box shows and hides, its name leads to the column: the two are
// never one press.

/** The controls of a row: up and down lead to the same one of the next row, as in a table. */
export const PART = 'data-part'

export function walk(event: KeyboardEvent<HTMLElement>): void {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
  const { target, currentTarget } = event
  const part = target instanceof Element ? target.getAttribute(PART) : null
  if (step === undefined || part === null) return
  event.preventDefault()
  const all = [...currentTarget.querySelectorAll<HTMLElement>(`[${PART}="${part}"]`)]
  all[all.findIndex((one) => one === target) + step]?.focus()
}

/** For whom what is hidden here is hidden: of a group, for everybody only where all of it is. */
export const hiddenFor = (t: Translate, columns: readonly GridColumn[]): string =>
  t(columns.every(({ hidden }) => hidden === true) ? 'columns_hidden_all' : 'columns_hidden_mine')

/** Why a column is not to be seen in the table, or not to be moved in it; null: it stands there. */
export function whereabouts(
  t: Translate,
  column: GridColumn,
  hidden: ReadonlySet<string>,
  folded: ReadonlySet<string>,
): string | null {
  const { path, top, summary, frozen } = column
  if (frozen === true) return t('columns_always')
  if (hidden.has(path)) return hiddenFor(t, [column])
  return summary === false && folded.has(top?.id ?? '') ? t('columns_folded') : null
}

export interface ShownBoxProps {
  readonly name: string
  readonly state: boolean | 'some'
  readonly onChange: (isShown: boolean) => void
}

export function ShownBox({ name, state, onChange }: ShownBoxProps): ReactElement {
  const boxRef = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    if (boxRef.current !== null) boxRef.current.indeterminate = state === 'some'
  }, [state])
  return (
    <label className="choice-option columns-box">
      <input
        ref={boxRef}
        type="checkbox"
        aria-label={name}
        checked={state === true}
        {...{ [PART]: 'shown' }}
        onChange={() => {
          onChange(state !== true)
        }}
      />
    </label>
  )
}

export interface ColumnNameProps {
  readonly t: Translate
  /** In the row; under its group it needs no more. */
  readonly label: string
  /** Read out, where the group is not seen. */
  readonly name: string
  readonly detail: string | null
  /** Where it leads; null: the column is hidden, and there is nowhere to go. */
  readonly path: string | null
  readonly onChoose: (path: string) => void
}

export function ColumnName(props: ColumnNameProps): ReactElement {
  const { t, label, name, detail, path, onChoose } = props
  const text = (
    <>
      <span>{label}</span>
      {detail === null ? null : <span className="columns-detail">{detail}</span>}
    </>
  )
  if (path === null) return <span className="columns-name">{text}</span>
  const go = t('columns_go', { name })
  return (
    <button
      type="button"
      className="columns-name columns-go"
      aria-label={detail === null ? go : `${go} (${detail})`}
      title={go}
      {...{ [PART]: 'go' }}
      onClick={() => {
        onChoose(path)
      }}
    >
      {text}
    </button>
  )
}
