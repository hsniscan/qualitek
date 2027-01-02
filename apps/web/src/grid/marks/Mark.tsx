import type { ReactElement, ReactNode } from 'react'
import { AlertIcon, ClockIcon, WarningIcon } from '../../ui/icons.tsx'
import { cellView, type CellContext } from '../cell-value.ts'
import type { GridColumn, GridRow } from '../types.ts'
import { misfitTitle } from './marks.ts'

const LOOK = { misfit: 'mark is-misfit', doubt: 'mark is-doubt', asked: 'mark is-asked' } as const
const SIGN = { misfit: AlertIcon, doubt: WarningIcon, asked: ClockIcon } as const

/**
 * What is marked, with its sign before it: the colour is not the only one. `title`: under the pointer; `said`: behind it
 * for a screen reader.
 */
export function Mark({
  kind,
  title,
  said,
  children,
}: {
  readonly kind: keyof typeof LOOK
  readonly title: string
  readonly said: string
  readonly children: ReactNode
}): ReactElement {
  const Sign = SIGN[kind]
  return (
    <span className={LOOK[kind]} title={title}>
      <Sign />
      {children}
      <span className="visually-hidden mark-said">{said}</span>
    </span>
  )
}

/** In the sheet and under the list of a cell that is open: what the file had there. Nothing where nothing is marked. */
export function MarkNote({
  context,
  column,
  row,
}: {
  readonly context: CellContext
  readonly column: GridColumn
  readonly row: GridRow
}): ReactElement | null {
  const view = cellView(row, column, context)
  if (view.kind !== 'value' || view.misfit === undefined) return null
  return <p className="mark-note">{misfitTitle(context.t, view.misfit, view.text)}</p>
}
