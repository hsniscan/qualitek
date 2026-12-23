/**
 * What the person may do with one row, asked beside its marks in the statement that reads it (decision 0019 §7): for the
 * checks of a write, and for `can` in an answer. The column is asked for each right they have on the type, with the
 * grant of that right, and read back with the same grants; neither can be read for another row (stamped.ts).
 */
import { sql } from '@qualitek/db/query'
import { recordParties } from './assignments.ts'
import type { PartyFilter } from './assignments.ts'
import type { RecordGrant } from './grant.ts'
import type { RowMarks } from './row-marks.ts'
import type { Fragment, InProject } from './sql-parts.ts'
import type { Access } from './types.ts'
import { checkEndAssignment, checkRecordAction, writablePaths } from './write.ts'
import type { WriteTarget } from './write.ts'

const RIGHTS = ['update', 'delete', 'assign'] as const
type Right = (typeof RIGHTS)[number]

/** Null: the person has no such right on any record of the type. */
export type RowTargets = { readonly [A in Right]: WriteTarget<A> | null }

/** What the screen offers on a row; the server asks again when something is written. */
export interface RowCan {
  readonly delete: boolean
  readonly assign: boolean
  /** Paths as in a role's field list; sorted. */
  readonly writable: readonly string[]
}

export interface RowRights {
  /** One column; `alias` is a row of `record`. */
  readonly column: (alias: string) => Fragment
  readonly targetsOf: (value: unknown, marks: RowMarks<'read'>, id: string) => RowTargets
  readonly canOf: (targets: RowTargets) => RowCan
}

export function rowRights(access: Access, type: string, at: InProject): RowRights {
  const filterOf = <A extends Right>(action: A): PartyFilter<A> | null => {
    const grant: RecordGrant<A> | null = access.record(type, action)
    return grant === null ? null : recordParties(grant, at)
  }
  const filters = {
    update: filterOf('update'),
    delete: filterOf('delete'),
    assign: filterOf('assign'),
  }
  const assign = access.record(type, 'assign')
  return {
    column: (alias) => {
      const asked = RIGHTS.flatMap((right) => {
        const filter = filters[right]
        return filter === null ? [] : [sql`${right}::text, ${filter.parties(alias)}`]
      })
      return sql`jsonb_build_object(${sql.join(asked)})`
    },
    targetsOf: (value, marks, id) => {
      const answers = (value ?? {}) as Readonly<Record<string, unknown>>
      const targetOf = <A extends Right>(
        action: A,
        filter: PartyFilter<A> | null,
      ): WriteTarget<A> | null =>
        filter === null ? null : { marks, parties: filter.partiesOf(answers[action], id) }
      return {
        update: targetOf('update', filters.update),
        delete: targetOf('delete', filters.delete),
        assign: targetOf('assign', filters.assign),
      }
    },
    canOf: (targets) => ({
      delete:
        targets.delete !== null && checkRecordAction(access, type, 'delete', targets.delete).ok,
      assign:
        assign !== null &&
        targets.assign !== null &&
        checkEndAssignment(access, assign, targets.assign).ok,
      writable: targets.update === null ? [] : writablePaths(access, type, targets.update),
    }),
  }
}
