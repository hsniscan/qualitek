import { useId, type PointerEvent, type ReactElement, type ReactNode } from 'react'
import { ShownBox } from '../grid/columns/column-row.tsx'
import { ChevronDownIcon, SortDownIcon, SortUpIcon } from '../ui/icons.tsx'
import { GripIcon, LockIcon } from './layout-icons.tsx'
import type { SayDesign } from './messages-design.ts'
import { ROW } from './use-row-drag.ts'

/** Where a row stands, and how it is put elsewhere. */
export interface RowPlace {
  readonly row: string
  readonly say: SayDesign
  /** How many of its list stand before it. */
  readonly at: number
  /** Every place it can have, by the same number. */
  readonly places: readonly string[]
  readonly onMove: (at: number) => void
  readonly onGrip: (event: PointerEvent<HTMLElement>) => void
  /** The class of a row while one of its list is dragged. */
  readonly dragged: string
  /** Its new place is asked for under it. */
  readonly isOpen: boolean
  readonly onOpen: () => void
  readonly isBusy: boolean
}
export interface LayoutRowProps extends RowPlace {
  readonly name: string
  /** What else is so of it; empty: nothing. */
  readonly detail: string
  /** Null: it cannot be hidden. */
  readonly shown: boolean | 'some' | null
  readonly onShown: (isShown: boolean) => void
  /** It is otherwise than everybody has it. */
  readonly isChanged: boolean
  /** Of a row with others in it, which are its `children`. */
  readonly fold?: {
    readonly label: string
    readonly isUnfolded: boolean
    readonly onFold: () => void
  }
  readonly children?: ReactNode
}

/** A column in the order of the table, or several under one heading: held and dragged, or put elsewhere with "Taşı". */
export function LayoutRow(props: LayoutRowProps): ReactElement {
  const { row, say, at, places, onMove, onGrip, dragged, isOpen, onOpen, isBusy } = props
  const { name, detail, shown, onShown, isChanged, fold, children } = props
  const own = useId()
  const last = places.length - 1
  const step = (way: 1 | -1): ReactElement => {
    const to = at + way
    const isAtEnd = to < 0 || to > last
    return (
      <button
        type="button"
        className="button-secondary"
        // Not `disabled`: whoever has just moved it here keeps the focus.
        aria-disabled={isAtEnd || isBusy}
        onClick={() => {
          if (!isAtEnd) onMove(to)
        }}
      >
        {way === 1 ? <SortDownIcon /> : <SortUpIcon />}
        {say(way === 1 ? 'layout_down' : 'layout_up')}
      </button>
    )
  }
  const className = `layout-row${isChanged ? ' is-changed' : ''}${dragged}`
  return (
    <li {...{ [ROW]: row, className }}>
      <div className="layout-line">
        {/* The other way, for whoever does not drag, is the button at the end of the row. */}
        <span className="layout-grip" aria-hidden="true" onPointerDown={onGrip}>
          <GripIcon />
        </span>
        {shown === null ? (
          <span className="layout-lock">
            <LockIcon />
          </span>
        ) : (
          <ShownBox {...{ name }} state={shown} onChange={onShown} />
        )}
        <span className={shown === false ? 'layout-name is-off' : 'layout-name'}>
          {name} {detail === '' ? null : <small>{detail}</small>}
        </span>
        {fold === undefined ? null : (
          <button
            type="button"
            className="columns-button columns-fold"
            aria-label={fold.label}
            title={fold.label}
            aria-expanded={fold.isUnfolded}
            onClick={fold.onFold}
          >
            <ChevronDownIcon />
          </button>
        )}
        <button
          type="button"
          className="button-quiet layout-move"
          aria-label={say(isOpen ? 'layout_fold_name' : 'layout_move_name', { name })}
          aria-expanded={isOpen}
          onClick={onOpen}
        >
          {say(isOpen ? 'layout_fold' : 'layout_move')}
        </button>
      </div>
      {isOpen ? (
        <div className="layout-strip">
          <div className="field">
            <label htmlFor={own}>{say('layout_place')}</label>
            <div className="input-row">
              <select
                id={own}
                value={String(at)}
                aria-disabled={isBusy}
                onChange={(event) => {
                  onMove(Number(event.target.value))
                }}
              >
                {places.map((text, to) => (
                  <option key={to} value={String(to)}>
                    {text}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="layout-steps">
            {step(-1)}
            {step(1)}
          </div>
        </div>
      ) : null}
      {children}
    </li>
  )
}
