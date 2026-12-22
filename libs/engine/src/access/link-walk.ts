/** The links of a way in SQL: which end of a stored link stands on which side of a step. */
import { sql } from '@qualitek/db/query'
import { both, column, existing, inProject, isLive, ofType, table } from './sql-parts.ts'
import type { Condition, Fragment, InProject } from './sql-parts.ts'
import type { LinkStep } from './types.ts'

/** A link stands in the table as from_id -> to_id; a reverse step is walked from its target. */
const near = ({ reverse }: LinkStep): string => (reverse ? 'to_id' : 'from_id')
const far = ({ reverse }: LinkStep): string => (reverse ? 'from_id' : 'to_id')

export const nearEnd = (alias: string, step: LinkStep): Fragment => column(alias, near(step))
export const farEnd = (alias: string, step: LinkStep): Fragment => column(alias, far(step))

/** A link of the field that was not removed. */
export const liveLink = (alias: string, field: string, at: InProject): Condition =>
  both(inProject(alias, at), sql<boolean>`${column(alias, 'field')} = ${field}`, isLive(alias))

export interface Walk {
  /** What stands after `from`: the links and records of every step. */
  readonly from: Fragment
  readonly where: Condition
  /** The alias of the record the walk arrives at. */
  readonly last: string
}

/**
 * From the record `alias` outwards. `live`: every record on the way exists and is of the type of its step. `any`: also
 * deleted ones, and whatever a link of the record itself points to: what is in a file stays in it. The type is asked
 * all the same where it says which field the link belongs to.
 */
export function walk(
  alias: string,
  link: readonly LinkStep[],
  at: InProject,
  records: 'live' | 'any',
): Walk {
  const reached = (r: string, step: LinkStep): Condition => {
    if (records === 'live') return existing(r, step.to, at)
    return step.reverse ? both(inProject(r, at), ofType(r, step.to)) : inProject(r, at)
  }
  const parts = link.map((step, i) => {
    const [l, r] = [`l${String(i)}`, `r${String(i)}`]
    const before = i === 0 ? alias : `r${String(i - 1)}`
    const on = both(
      sql<boolean>`${nearEnd(l, step)} = ${column(before, 'id')}`,
      liveLink(l, step.field, at),
      sql<boolean>`${column(r, 'id')} = ${farEnd(l, step)}`,
      reached(r, step),
    )
    return { from: sql`${table('record_link', l)}, ${table('record', r)}`, on }
  })
  return {
    from: sql.join(parts.map((part) => part.from)),
    where: both(...parts.map((part) => part.on)),
    last: `r${String(link.length - 1)}`,
  }
}
