/** What the row filter found out about a row, tied to the grant it was asked for. */
import type { Grant, GrantAction } from './grant.ts'

/** A way of the permit that opened the row, by its place in `reach`. */
export interface OpenedWay {
  readonly way: number
  /** Whether the condition of the way's `whole` holds on this row; not asked when it has none. */
  readonly whole: boolean
}

/**
 * What the row filter found for one permit: not covered, covered, or the ways that opened the row. The list is needed
 * where a way of the permit has a `whole`: `true` does not say that the condition holds, so it closes every such field.
 * When the reach is 'all' only `false` says something: the row is deleted or of another type.
 */
export type PermitMark = boolean | readonly OpenedWay[]

/**
 * The marks of one row. Their order is that of the permits of one grant; read with another grant they would mean
 * something else, so they are kept with their own. Another action does not compile, another type or person throws.
 */
export class RowMarks<A extends GrantAction = GrantAction> {
  readonly #grant: Grant<A>
  readonly #marks: readonly (PermitMark | undefined)[]
  /** The id of the row; whoever reads the marks for a record asks whether it is the same. */
  readonly id: string

  constructor(grant: Grant<A>, marks: readonly (PermitMark | undefined)[], id: string) {
    this.#grant = grant
    this.#marks = marks
    this.id = id
  }

  /** One mark per permit of the grant, in its order. A missing mark covers nothing. */
  of(grant: Grant<A>): readonly (PermitMark | undefined)[] {
    if (grant !== this.#grant)
      throw new Error(`access: marks of a row of '${this.#grant.type}' read with another grant`)
    return this.#marks
  }
}

/** The marks of the row `id`, one per permit of the grant the row filter was asked with. */
export function rowMarks<A extends GrantAction>(
  grant: Grant<A>,
  marks: readonly (PermitMark | undefined)[],
  id: string,
): RowMarks<A> {
  return new RowMarks(grant, marks, id)
}
