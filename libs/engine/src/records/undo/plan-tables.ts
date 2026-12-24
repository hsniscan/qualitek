/** The rows of the tables of one record as they are when an operation is undone (decision 0019 §6). */
import { LIMITS } from '../model/limits.ts'
import type { RecordModel, TableField } from '../model/types.ts'
import type { StandingTableRow } from '../write/standing.ts'
import type { RowEdit, TablePlan } from '../write/table-plan.ts'
import type { Change, FieldPlace } from './changes.ts'
import type { MemberRow, Members } from './members.ts'
import { same } from './plan-fields.ts'
import type { IsNeeded } from './plan-fields.ts'
import { isAsLeft, partsFit, planParts } from './plan-parts.ts'
import type { LaterParts, PartChange } from './plan-parts.ts'
import { skip } from './skipped.ts'
import type { Skip, SkipCode } from './skipped.ts'

type RowPlace = Extract<FieldPlace, { readonly at: 'row' | 'cell' }>
export const isRowChange = (change: Change): change is Change<RowPlace> =>
  change.place.at === 'row' || change.place.at === 'cell'

export interface TablesAsked {
  readonly model: RecordModel
  /** Every row of the record that was not taken out. */
  readonly now: readonly StandingTableRow[]
  readonly members: Members
  readonly later: LaterParts
  readonly needs: IsNeeded
}

interface Touched {
  readonly row: MemberRow
  readonly own: Change | null
  readonly cells: readonly PartChange[]
}

interface Plan {
  readonly ended: readonly StandingTableRow[]
  readonly back: readonly StandingTableRow[]
  readonly edited: readonly RowEdit[]
  readonly skipped: readonly Skip[]
}

function touchedRows(changes: readonly Change<RowPlace>[], { rows }: Members): readonly Touched[] {
  return [...Map.groupBy(changes, ({ place }) => place.rowId)].flatMap(([id, all]) => {
    const row = rows.get(id)
    if (row === undefined) return []
    const cells = all.flatMap(({ place, path, old, now }) =>
      place.at === 'cell' ? [{ part: place.part, path, old, now }] : [],
    )
    return [{ row, own: all.find(({ place }) => place.at === 'row') ?? null, cells }]
  })
}

/** Why a row that was taken out cannot stand again; null: it can. */
function unfit(
  field: TableField,
  { row, cells }: Touched,
  standing: readonly StandingTableRow[],
  needs: IsNeeded,
): SkipCode | null {
  if (row.isLive || cells.length > 0) return 'changed'
  if (!partsFit(field.columns, row.data, needs)) return 'invalid'
  if (field.rows === null) return standing.length >= LIMITS.rows ? 'too_many' : null
  if (!field.rows.has(row.rowKey)) return 'invalid'
  return standing.some(({ rowKey }) => rowKey === row.rowKey) ? 'duplicate' : null
}

function planTable(
  field: TableField,
  touched: readonly Touched[],
  { now, later, needs }: TablesAsked,
): Plan {
  const skipped: Skip[] = []
  const no = (code: SkipCode, { row }: Touched): void => {
    skipped.push(skip(code, field.path, row.rowKey))
  }
  const ending = touched.filter((one) => {
    if (one.own === null || one.own.old !== null) return false
    const goes = one.row.isLive && isAsLeft(one.row.id, one.row.data, later)
    if (!goes) no('changed', one)
    return goes
  })
  const gone = new Set(ending.map(({ row }) => row.id))
  const standing = now.filter((row) => row.field === field.path && !gone.has(row.id))
  const back: StandingTableRow[] = []
  for (const one of touched) {
    if (one.own === null || one.own.now !== null) continue
    const why = unfit(field, one, [...standing, ...back], needs)
    if (why === null) back.push(one.row)
    else no(why, one)
  }
  const edited = touched.flatMap((one): readonly RowEdit[] => {
    const { row, own, cells } = one
    if (own !== null) return []
    if (!row.isLive) {
      no('changed', one)
      return []
    }
    const plan = planParts({ fields: field.columns, item: row.rowKey, needs }, row.data, cells)
    skipped.push(...plan.skipped)
    return same(plan.data, row.data) ? [] : [{ row, data: plan.data }]
  })
  if (ending.length === 0 || standing.length + back.length > 0 || !needs(field))
    return { ended: ending.map(({ row }) => row), back, edited, skipped }
  // the table was empty before, and has to have a row by now
  return { ended: [], back, edited, skipped: [...skipped, skip('invalid', field.path)] }
}

export function planTableUndo(
  changes: readonly Change<RowPlace>[],
  asked: TablesAsked,
): { readonly rows: TablePlan; readonly skipped: readonly Skip[] } {
  const byField = Map.groupBy(touchedRows(changes, asked.members), ({ row }) => row.field)
  const plans = [...byField].map(([name, touched]): Plan => {
    const field = asked.model.fields.get(name)
    if (field?.type === 'table') return planTable(field, touched, asked)
    const why =
      field === undefined ? { code: 'field_gone' as const, place: null } : skip('invalid', name)
    return { ended: [], back: [], edited: [], skipped: [why] }
  })
  const ended = plans.flatMap((plan) => plan.ended)
  const back = plans.flatMap((plan) => plan.back)
  const edited = plans.flatMap((plan) => plan.edited)
  const changesNothing = ended.length + back.length + edited.length === 0
  return {
    rows: { ended, back, edited, added: [], changesNothing },
    skipped: plans.flatMap(({ skipped }) => skipped),
  }
}
