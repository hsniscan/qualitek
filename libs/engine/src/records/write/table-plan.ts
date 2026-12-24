/** What becomes of the rows of the tables of a record when a request changes them (decision 0019 §2, "Tablo"). */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import type { TableChange } from '../model/tables.ts'
import { sameValue } from '../model/values.ts'
import { newTableRow } from './new-parts.ts'
import type { NewTableRow } from './new-parts.ts'
import type { StandingTableRow } from './standing.ts'

/** A row that stays, with the cells it will have. */
export interface RowEdit {
  readonly row: StandingTableRow
  readonly data: JsonObject
}

export interface TablePlan {
  readonly ended: readonly StandingTableRow[]
  readonly added: readonly NewTableRow[]
  readonly edited: readonly RowEdit[]
  /** Rows that were taken out and stand again: only undoing brings one back (records/undo). */
  readonly back: readonly StandingTableRow[]
  readonly changesNothing: boolean
}

type Written = Readonly<Record<string, JsonValue | null>>

const cellsAfter = ({ data }: StandingTableRow, written: Written): JsonObject =>
  Object.fromEntries(
    Object.entries({ ...data, ...written }).filter((e): e is [string, JsonValue] => e[1] !== null),
  )

function planTable(
  field: string,
  now: readonly StandingTableRow[],
  change: TableChange,
): Omit<TablePlan, 'changesNothing' | 'back'> {
  const byKey = new Map(now.map((row) => [row.rowKey, row]))
  const next = now.reduce((max, { position }) => Math.max(max, position), -1) + 1
  const edit = (key: string, values: Written): readonly RowEdit[] => {
    const row = byKey.get(key)
    if (row === undefined) return []
    const data = cellsAfter(row, values)
    return sameValue(data, row.data) ? [] : [{ row, data }]
  }
  if (change.form === 'free')
    return {
      ended: change.remove.flatMap((key) => byKey.get(key) ?? []),
      added: change.add.map((row, i) => newTableRow(field, null, row, next + i)),
      edited: change.update.flatMap(({ row, values }) => edit(row, values)),
    }
  const set = [...change.set]
  return {
    ended: [],
    added: set
      .filter(([item]) => !byKey.has(item))
      .map(([item, row], i) => newTableRow(field, item, row, next + i)),
    edited: set.flatMap(([item, { values }]) => edit(item, values)),
  }
}

/** `now`: every row of the record that was not taken out. */
export function planTables(
  changes: ReadonlyMap<string, TableChange>,
  now: readonly StandingTableRow[],
): TablePlan {
  const plans = [...changes].map(([field, change]) =>
    planTable(
      field,
      now.filter((row) => row.field === field),
      change,
    ),
  )
  const ended = plans.flatMap((plan) => plan.ended)
  const added = plans.flatMap((plan) => plan.added)
  const edited = plans.flatMap((plan) => plan.edited)
  const changesNothing = ended.length + added.length + edited.length === 0
  return { ended, added, edited, back: [], changesNothing }
}
