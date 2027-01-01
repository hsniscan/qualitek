/**
 * Whether a person is told of a change, a row of record_change (decision 0019 §8). The list of operations asks here,
 * and so does the history of a record (records/read/record-history.ts): a change the list does not count is no line of
 * the history either. One exception stands in the decision: a link to a deleted record, for whoever could see that one.
 *
 *   a field, a part of a group, a table row or a cell: the record is seen, and the field on this record;
 *   a text that does not fit its field (decision 0034 §4a): the field, as its values;
 *   that a doubtful value was approved (§4c there): every field its rule asks, since it tells what they come to;
 *   a link and its extra fields: the linked record as well. Otherwise a report that also gets the welds of a competitor
 *     would tell when that happened;
 *   @created: whoever sees the field that says when the record was opened;
 *   @deleted: of a record that is there, whoever sees it. Of a deleted one, whoever may delete it, and nobody is told
 *     anything else about that record;
 *   @assigned_party: as the assignment itself (assignmentFilter).
 *
 * A path the definition does not know (any more) is told to nobody. The type a change names is that of its record: the
 * database refuses any other (record_change_belongs, 0026).
 */
import { sql } from '@qualitek/db/query'
import { approvalPath, textPath } from '../records/model/change-path.ts'
import type { CompiledRecords, Doubt } from '../records/model/types.ts'
import { assignmentFilter } from './assignments.ts'
import { requireGrant } from './grant.ts'
import type { RecordGrant } from './grant.ts'
import { ASSIGNED, CREATED, DELETED } from './marks-of-change.ts'
import { coversAny, coversRow } from './row-filter.ts'
import { ALWAYS, both, column, either, inProject, isLive, NEVER } from './sql-parts.ts'
import type { Condition, Fragment, InProject } from './sql-parts.ts'
import type { Access, Permit, Reach, Way } from './types.ts'
import { holds, opens } from './way-probes.ts'

/** The field that @created gives away. */
const OPENED_AT = 'created_at'

/** Fields that some ways of the reach close where records of others are in them, and those ways. */
export interface Closable {
  readonly paths: readonly string[]
  readonly closing: ReadonlySet<Way>
}

/** Record type -> what may be doubtful of its records. */
export type Doubts = CompiledRecords['doubts']

/** What the permits of one reach show. Roles that open the same records by the same ways are one. */
export interface ChangeArm {
  readonly grant: RecordGrant<'read'>
  /** Paths of record_change that are seen on every record of the reach. */
  readonly open: readonly string[]
  readonly closable: readonly Closable[]
}

const closes = (way: Way, field: string): boolean =>
  way.kind === 'via' && way.whole?.closes.has(field) === true

/** The mark of an opened record stands beside the field it gives away. */
const markOf = (field: string): readonly string[] => (field === OPENED_AT ? [CREATED] : [])

function armOf(grant: RecordGrant<'read'>, reach: Reach, doubts: readonly Doubt[]): ChangeArm {
  const ways = reach === 'all' ? [] : reach
  const open: string[] = [DELETED]
  const closable = new Map<string, { paths: string[]; closing: ReadonlySet<Way> }>()
  const visible = new Set(grant.permits.flatMap((permit) => [...permit.visible]))
  /** The paths are told where the person sees all of the fields. */
  const add = (fields: readonly string[], paths: readonly string[]): void => {
    const closing = ways.filter((way) => fields.some((field) => closes(way, field)))
    if (closing.length === 0) {
      open.push(...paths)
      return
    }
    const key = closing.map((way) => ways.indexOf(way)).join()
    const group = closable.get(key) ?? { paths: [], closing: new Set(closing) }
    group.paths.push(...paths)
    closable.set(key, group)
  }
  for (const field of visible) add([field], [field, textPath(field), ...markOf(field)])
  for (const { key, asks } of doubts) {
    const fields = asks.map(({ field }) => field.path)
    if (fields.every((field) => visible.has(field))) add(fields, [approvalPath(key)])
  }
  return { grant, open, closable: [...closable.values()] }
}

export function armsOf(read: RecordGrant<'read'>, doubts: Doubts): readonly ChangeArm[] {
  requireGrant(read)
  return [...new Set(read.permits.map(({ reach }) => reach))].flatMap((reach) => {
    const grant = read.only((permit) => permit.reach === reach)
    return grant === null ? [] : [armOf(grant, reach, doubts.get(read.type) ?? [])]
  })
}

function openedWith(
  { reach, partyId }: Permit,
  { closing }: Closable,
  record: string,
  at: InProject,
): Condition {
  if (reach === 'all') return ALWAYS
  if (partyId === null) return NEVER
  return either(
    reach.map((way) => {
      const opened = opens(record, way, partyId, at)
      const whole = way.kind === 'via' && closing.has(way) ? way.whole : undefined
      return whole === undefined ? opened : both(opened, holds(record, whole, partyId, at))
    }),
  )
}

/** Whether a way opens the record that does not close these fields, or whose condition holds on it. */
export const showsClosable = (
  { grant }: ChangeArm,
  fields: Closable,
  record: string,
  at: InProject,
): Condition =>
  either(grant.permits.slice(0, 1).map((permit) => openedWith(permit, fields, record, at)))

/** Which targets of links count: only those that are there, or the deleted ones the person could see before too. */
export type Targets = 'live' | 'any'

/** Whether the record `alias` is seen as the target of a link; null: the person sees no type that way. */
export function seenAsTarget(
  access: Access,
  alias: string,
  targets: Targets,
  at: InProject,
): Condition | null {
  const covers = targets === 'any' ? coversAny : coversRow
  const cases = [...access.compiled.types.keys()].flatMap((type) => {
    const grant = access.reference(type)
    return grant === null ? [] : [sql`when ${type} then ${covers(grant, alias, at)}`]
  })
  if (cases.length === 0) return null
  const seen = sql<boolean>`case ${column(alias, 'type')} ${sql.join(cases, sql` `)} else false end`
  return targets === 'any' ? seen : both(isLive(alias), seen)
}

/**
 * Whether the record that a stored link points to is there and seen as the target of a link, whatever became of the
 * link: what stands in the cell of the record for this person is what they are told of its changes. `any`: for the
 * history, which keeps the line of a link whose target was deleted since (decision 0019 §8).
 */
export function targetFilter(
  access: Access,
  at: InProject,
  targets: Targets = 'live',
): (link: Fragment) => Condition {
  const seen = seenAsTarget(access, 'aim', targets, at)
  if (seen === null) return () => NEVER
  return (link) => sql<boolean>`exists (
    select 1 from record_link way join record aim on aim.id = way.to_id
     where way.id = ${link} and ${inProject('way', at)} and ${inProject('aim', at)} and ${seen} offset 0)`
}

/** The assignments of a type the person is told of, asked of a change of one; null: the type cannot be assigned. */
export function assignedFilter(
  access: Access,
  read: RecordGrant<'read'>,
  at: InProject,
): ((change: string, record: string) => Condition) | null {
  if ((access.compiled.types.get(read.type)?.assignable ?? []).length === 0) return null
  const told = assignmentFilter(access, read, at)
  return (change, record) => {
    const [given, ended] = [column(change, 'new_value'), column(change, 'old_value')]
    return told(record, sql`(coalesce(${given}, ${ended}) #>> '{}')::uuid`)
  }
}

export interface ChangeFilter {
  /** All but the target of a link; `change` and `record` are aliases of record_change and of the record beside it. */
  readonly field: (change: string, record: string) => Condition
  /** Asked where `link_id` is not null. */
  readonly target: (link: Fragment) => Condition
}

const pathIn = (change: string, paths: readonly string[]): Condition =>
  sql<boolean>`${column(change, 'path')} = any(${[...paths]}::text[])`

/**
 * Asked of the change and its record, from the record outwards: for the history of one record and for a few operations.
 * The older operations are asked with sets (operation-sets.ts), which has to give the same answers.
 */
export function changeFilter(
  access: Access,
  read: RecordGrant<'read'>,
  doubts: Doubts,
  at: InProject,
  targets: Targets = 'live',
): ChangeFilter {
  if (access.record(read.type, 'read') !== read)
    throw new Error('access: a grant of another person')
  const arms = armsOf(read, doubts)
  const assigned = assignedFilter(access, read, at)
  const deletes = access.record(read.type, 'delete')
  const field = (change: string, record: string): Condition => {
    const seen = arms.map((arm) =>
      both(
        coversRow(arm.grant, record, at),
        either([
          pathIn(change, arm.open),
          ...arm.closable.map((fields) =>
            both(pathIn(change, fields.paths), showsClosable(arm, fields, record, at)),
          ),
        ]),
      ),
    )
    const given =
      assigned === null ? [] : [both(pathIn(change, [ASSIGNED]), assigned(change, record))]
    const gone =
      deletes === null
        ? []
        : [
            both(
              sql<boolean>`${column(record, 'deleted_at')} is not null`,
              pathIn(change, [DELETED]),
              coversAny(deletes, record, at),
            ),
          ]
    return either([both(isLive(record), either([...seen, ...given])), ...gone])
  }
  return { field, target: targetFilter(access, at, targets) }
}
