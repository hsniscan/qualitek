/** Whose a record is, as the checks of a write read it: tied to the record and to the grant of the write, like its marks. */
import type { RecordGrant } from './grant.ts'

/**
 * What changes a record that is there: three actions of a role, and a step of its workflow. `create`: taking back that
 * it was opened (checkTakeBack).
 */
export type WriteAction = 'update' | 'delete' | 'assign' | 'step' | 'create'

/** The party columns of the row and whether it is assigned to the person's party. */
export interface RecordParties {
  readonly owner: string | null
  readonly second: string | null
  readonly creator: string | null
  readonly assigned: boolean
}

export class RowParties<A extends WriteAction = WriteAction> {
  readonly #grant: RecordGrant<A>
  readonly #parties: RecordParties
  /** The id of the record. */
  readonly id: string

  constructor(grant: RecordGrant<A>, parties: RecordParties, id: string) {
    this.#grant = grant
    this.#parties = parties
    this.id = id
  }

  /** `assigned` is about the party of this grant; that of another person or action may be another one. */
  of(grant: RecordGrant<A>): RecordParties {
    if (grant !== this.#grant)
      throw new Error(`access: parties of a row of '${this.#grant.type}' read with another grant`)
    return this.#parties
  }
}

/** The parties of the record `id`, read for the grant of the write. */
export function rowParties<A extends WriteAction>(
  grant: RecordGrant<A>,
  parties: RecordParties,
  id: string,
): RowParties<A> {
  return new RowParties(grant, parties, id)
}
