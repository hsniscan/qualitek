/**
 * What a list may be filtered, sorted and searched by (decision 0014 §9, §10). The order of the rows gives a value
 * away as surely as the value itself, so a field that is not seen on every row answers like an unknown one.
 */
import type { AccessStep } from '@qualitek/definition'
import { fieldAt } from './fields.ts'
import type { Grant, RecordGrant, ReferenceGrant, SeeAction } from './grant.ts'
import type { Access, CompiledAccess, Permit } from './types.ts'

export interface QueryStep {
  readonly type: string
  /** As in a role's field list; null: the key of the linked record. */
  readonly path: string | null
  /** The item of the group whose value is asked; null outside a group. */
  readonly item: string | null
  /** The place asked in a link to many, from 0; null: every linked record. */
  readonly index: number | null
  /**
   * The places of the link are numbered: `index` is the number of one, whatever stands in the others. Otherwise it
   * counts the links in their order.
   */
  readonly slots: boolean
  /**
   * First step: the grant of the list. Afterwards the permits that show the field on the linked record: a target none
   * of them covers counts as an empty value. Null: no target is ever seen, every value is empty.
   */
  readonly grant: Grant | null
}

type Compiled = Pick<CompiledAccess, 'types' | 'steps'>

/** Whether the permit shows the field on every row it covers: on none of them a `whole` can close it. */
function alwaysShows({ visible, reach }: Permit, path: string): boolean {
  if (!visible.has(path)) return false
  if (reach === 'all') return true
  return !reach.some((way) => way.kind === 'via' && way.whole?.closes.has(path) === true)
}

/**
 * A rollup whose value is a link: it does not stand among the links, so nothing would be found by it and every row
 * would count as empty. How it is kept comes with İş 5; the row filter then learns to read it and this goes.
 */
function isWorkedOutLink({ types }: Compiled, { type, path }: AccessStep): boolean {
  const field = fieldAt(types.get(type), path)
  return field?.kind === 'link' && field.engineWritten
}

/** The fields a path reads when it can be asked at all; null when nobody can ask it, whatever their roles. */
export function askedSteps(
  compiled: Compiled,
  type: string,
  path: string,
): readonly AccessStep[] | null {
  const steps = compiled.steps(type, path) ?? []
  return steps.length === 0 || steps.some((step) => isWorkedOutLink(compiled, step)) ? null : steps
}

/** One permit for every record is enough; otherwise each must show the field on its own rows. */
function onEveryRow({ permits }: Grant, path: string): boolean {
  const shows = permits.map((permit) => alwaysShows(permit, path))
  return (
    shows.every(Boolean) || permits.some(({ reach }, i) => reach === 'all' && shows[i] === true)
  )
}

/**
 * Whether a value can come through on at least one row: there is a permit that shows it on some records, and one for
 * every record on the way. Less than a filter asks: a row on which it is closed says so itself (`closed`).
 */
export function showsSteps<A extends SeeAction>(
  access: Access,
  grant: RecordGrant<A>,
  steps: readonly AccessStep[],
): boolean {
  return (
    steps.length > 0 &&
    steps.every(({ type, path: name }, i) => {
      const on = i === 0 ? grant : access.reference(type, grant.action)
      return on?.permits.some(({ visible }) => visible.has(name)) === true
    })
  )
}

/** Whether a list may have the path as a column. One nobody knows and one the person never sees are the same answer. */
export const isShown = <A extends SeeAction>(
  access: Access,
  grant: RecordGrant<A>,
  path: string,
): boolean => showsSteps(access, grant, access.compiled.steps(grant.type, path) ?? [])

/**
 * The fields a path reads, one step for every record on the way, each with the grant that decides on which records it
 * counts; null when the answer is unknown_field. `grant` is that of the list: what is exported is not filtered by what
 * only another role reads.
 */
export function queryPath<A extends SeeAction>(
  access: Access,
  grant: RecordGrant<A>,
  path: string,
): readonly QueryStep[] | null {
  const linked = (type: string): ReferenceGrant | null => access.reference(type, grant.action)
  const slotsOf = ({ type, path: name }: AccessStep): boolean =>
    fieldAt(access.compiled.types.get(type), name)?.slots === true
  const [first, ...rest] = askedSteps(access.compiled, grant.type, path) ?? []
  if (first === undefined || !onEveryRow(grant, first.path)) return null
  const steps: QueryStep[] = [{ ...first, slots: slotsOf(first), grant }]
  for (const step of rest) {
    const target = linked(step.type)?.only((permit) => alwaysShows(permit, step.path)) ?? null
    if (target === null) return null
    steps.push({ ...step, slots: slotsOf(step), grant: target })
  }
  const last = rest.at(-1) ?? first
  const target = fieldAt(access.compiled.types.get(last.type), last.path)?.to
  if (target === undefined) return steps
  return [
    ...steps,
    { type: target, path: null, item: null, index: null, slots: false, grant: linked(target) },
  ]
}
