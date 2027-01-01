import type { CellContext } from './cell-value.ts'
import type { GridNow } from './Grid.tsx'
import type { GridRow } from './types.ts'
import type { GridWrites } from './writing.ts'
import { HEADING } from './keys.ts'

// What can be done with one row as a whole (decision 0023, NK-3 §1). The table draws the menu and holds the row by its
// record; what the acts are, whoever opens the table says.

export interface RowAct {
  readonly id: string
  readonly label: string
  /** It cannot be taken for one of the others: at the end, behind a line. */
  readonly isApart?: true
  /** Why it cannot be done now: it is there, and nothing happens. */
  readonly off?: string
  readonly run: () => void
}
/** Those this person has on the row, as it is known now. One they do not have is not there. */
export type RowActs = (row: GridRow) => readonly RowAct[]

/** Where the menu comes to stand, in the window: under `y`, or where there is no room over `top`. */
export interface MenuAt {
  readonly x: number
  readonly y: number
  readonly top: number
  /** Over it, wherever there is room. */
  readonly isAbove?: true
  /** Asked for with a key: which of the acts is marked is to be seen from afar. */
  readonly isByKey?: true
}

/**
 * The record of the row somebody stands on; null in a heading, in a row that is still on its way or is no record yet,
 * and in one that is deleted or closed to them by now.
 */
export function recordStoodOn(now: GridNow | null, writes: GridWrites | undefined): GridRow | null {
  const record = now?.active?.row === HEADING ? undefined : now?.active?.record
  return record !== undefined && isStanding(record, writes) ? record : null
}

/** It is a record, and there by all that is known here. */
export const isStanding = (record: GridRow, writes: GridWrites | undefined): boolean =>
  record.isNew !== 'draft' && writes?.over(record)?.isGone !== true

export const cardAct = (
  { t }: Pick<CellContext, 't'>,
  open: (record: GridRow) => void,
  record: GridRow,
): RowAct => ({
  id: 'card',
  label: t('grid_card'),
  run: () => {
    open(record)
  },
})

/** The act every table has that tells of what was changed. */
export const historyAct = (
  { t }: Pick<CellContext, 't'>,
  open: (record: GridRow) => void,
  record: GridRow,
): RowAct => ({
  id: 'history',
  label: t('grid_history'),
  run: () => {
    open(record)
  },
})
