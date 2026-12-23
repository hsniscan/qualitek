/**
 * Permission as a value (decision 0014 §1). A grant is an object of a class with private fields: it cannot be written by
 * hand, and a copy of one is not a grant, neither for the compiler nor when it runs. Only effectiveAccess makes grants;
 * the package gives out the types alone.
 */
import type { Permit, RecordAction } from './types.ts'

/** The actions that show records; the others only change them. */
export type SeeAction = 'read' | 'export'
/** What a grant is for: an action on records of the type, a step of a workflow, or seeing them as the target of a link. */
export type GrantAction = RecordAction | 'step' | `reference_${SeeAction}`

abstract class Grant<A extends GrantAction = GrantAction> {
  readonly #type: string
  readonly #action: A
  readonly #permits: readonly Permit[]

  constructor(type: string, action: A, permits: readonly Permit[]) {
    this.#type = type
    this.#action = action
    this.#permits = permits
  }

  /** Whether effectiveAccess made it: asks for the private field, which no copy and no object made by hand has. */
  static isGrant(value: unknown): value is Grant {
    return typeof value === 'object' && value !== null && #permits in value
  }

  get type(): string {
    return this.#type
  }
  get action(): A {
    return this.#action
  }
  /** At least one, sorted by role; the marks of a row (row-marks.ts) follow this order. */
  get permits(): readonly Permit[] {
    return this.#permits
  }
}
export type { Grant }

/** For code that turns a grant into rows: what the compiler was talked out of is stopped here. */
export function requireGrant(value: unknown): void {
  if (!Grant.isGrant(value)) throw new Error('access: not a grant')
}

/**
 * Permission for one action on a record type. Every function that reads or writes records asks for one. 'step' is no
 * action of a role: it is for sending, approving, taking back or closing a step (checkStep).
 */
export class RecordGrant<A extends RecordAction | 'step' = RecordAction> extends Grant<A> {
  /** The same permission with fewer permits, or null when none is left. */
  only(keep: (permit: Permit) => boolean): RecordGrant<A> | null {
    const permits = this.permits.filter(keep)
    return permits.length > 0 ? new RecordGrant<A>(this.type, this.action, permits) : null
  }
}

/**
 * Permission to see records of a type as the target of a link, on the screen or in an export. Without the module of the
 * type, or in an export without `export` on it, only the key is seen (decision 0014 §4, §9).
 */
export class ReferenceGrant<A extends SeeAction = SeeAction> extends Grant<`reference_${A}`> {
  /** The same permission with fewer permits, or null when none is left. */
  only(keep: (permit: Permit) => boolean): ReferenceGrant<A> | null {
    const permits = this.permits.filter(keep)
    return permits.length > 0 ? new ReferenceGrant<A>(this.type, this.action, permits) : null
  }
}
