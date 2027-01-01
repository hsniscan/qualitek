/**
 * Who may say yes or no to a value that waits for it (decision 0034 §7): whoever sees the field on this record and holds,
 * in one permit that covers it and has `update`, one of the roles the field names: `editable_by` where the value is
 * gathered and may be uploaded, `replace_by` elsewhere. Seeing the record through a link is not enough, and being the
 * owner of the account gives nothing. The write after the yes asks its own questions again.
 *
 * The two below are one rule, for a record that was read and for a statement; they change together
 * (tests/db/proposals-random.db.test.ts).
 */
import { coversRow, showsField } from './row-filter.ts'
import type { RowMarks } from './row-marks.ts'
import type { RowParties } from './row-parties.ts'
import { rowViews } from './row-view.ts'
import { both, existing, NEVER } from './sql-parts.ts'
import type { Condition, InProject } from './sql-parts.ts'
import type { Access } from './types.ts'
import { covers } from './write.ts'

/** A place of the records of a type; `path` as in a role's field list. */
export interface DecidedPlace {
  readonly type: string
  readonly path: string
}

export interface DecideTarget {
  /** The marks of the row for the read grant. */
  readonly marks: RowMarks<'read'>
  /** Asked for `access.deciding(type, path)` (recordParties). */
  readonly parties: RowParties<'update'>
}

export function mayDecide(
  access: Access,
  { type, path }: DecidedPlace,
  { marks, parties }: DecideTarget,
): boolean {
  if (marks.id !== parties.id) throw new Error('access: the marks and the parties of two records')
  const read = access.record(type, 'read')
  const asked = access.deciding(type, path)
  if (read === null || asked === null) return false
  const isShown = rowViews(read)(marks)?.shows(path) === true
  return isShown && asked.permits.some((permit) => covers(permit, parties.of(asked)))
}

/** `mayDecide` of the record `alias`, which need not be there. */
export function decides(
  access: Access,
  { type, path }: DecidedPlace,
  alias: string,
  at: InProject,
): Condition {
  const read = access.record(type, 'read')
  const asked = access.deciding(type, path)
  if (read === null || asked === null) return NEVER
  return both(
    existing(alias, type, at),
    showsField(read, path, alias, at),
    coversRow(asked, alias, at),
  )
}
