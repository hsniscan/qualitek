import type { MappingDocument } from '../../api/imports-schema.ts'

// A value of the file that stands in a wrong column, and where it would go (decision 0034 §4b, its contract, section 4).
// The form is one, whoever makes a proposal: the rules of today (find-fixes.ts), or what is suggested later.

export interface Move {
  readonly from: string
  readonly to: string
}
export interface RowSoFar {
  /** As Excel counts them. */
  readonly row: number
  /** By path, as the file has them; '': the cell is empty. */
  readonly cells: Readonly<Record<string, string>>
}
export interface FixProposal {
  readonly id: string
  readonly origin: 'rule' | 'suggested'
  /** Of one row, all of them together. */
  readonly moves: readonly Move[]
  /**
   * Several places are open to the one value: `moves` is empty and the person chooses. Where the value stands the
   * examples say: it is their one path that is no choice.
   */
  readonly choices: readonly string[] | null
  readonly rows: readonly (readonly [first: number, last: number])[]
  readonly count: number
  /** At most 3. */
  readonly examples: readonly RowSoFar[]
}
export type FixAnswer =
  | { readonly id: string; readonly do: 'move'; readonly to?: string }
  | { readonly id: string; readonly do: 'leave' }
/** Asked before a proposal is shown and again before it is used. */
export type FixCheck = (proposal: FixProposal, row: RowSoFar, mapping: MappingDocument) => boolean
