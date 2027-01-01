import type { CompareAnswer } from '../api/imports-schema.ts'

// The groups of a comparison and what is ticked in them before the person says anything (decision 0034 §3, §4).

export type Answer<Is extends CompareAnswer['is']> = Extract<CompareAnswer, { readonly is: Is }>
export type ChangedCell = Answer<'differs'>['cells'][number]

/** A row the server is not asked about. */
export interface OwnRefusal {
  readonly is: 'own'
  readonly code:
    'key_text' | 'key_twice' | 'repeated' | 'validation_failed' | 'party_unknown' | 'party_many'
  readonly paths: readonly string[]
}
export type RowAnswer = CompareAnswer | OwnRefusal

export const GROUPS = [
  'new',
  'differs',
  /** Found by a number the record had before. */
  'former',
  /** It may be a record that is there already. */
  'similar',
  /** Its number is in the bin. */
  'binned',
  'same',
  /** Every cell as in a row above it: written once. */
  'repeated',
  'refused',
] as const
export type Group = (typeof GROUPS)[number]

/** Cells of which something is written: a value, or the text as it stands in the file (text-work.ts). */
export const writable = (
  cells: readonly ChangedCell[],
): readonly (ChangedCell & { readonly next: NonNullable<ChangedCell['next']> })[] =>
  cells.flatMap((cell) => (cell.next === null ? [] : [{ ...cell, next: cell.next }]))

export function groupOf(answer: RowAnswer): Group {
  switch (answer.is) {
    case 'own':
      return answer.code === 'repeated' ? 'repeated' : 'refused'
    case 'new':
      return answer.similar.length > 0 ? 'similar' : 'new'
    case 'differs':
      if (writable(answer.cells).length === 0) return 'same'
      return answer.formerKey === null ? 'differs' : 'former'
    default:
      return answer.is
  }
}

export const canBeTicked = (group: Group): boolean =>
  group !== 'same' && group !== 'repeated' && group !== 'refused'

export const isTickedAtFirst = (group: Group, cell?: ChangedCell): boolean =>
  (group === 'new' || group === 'differs') && cell?.changedSince !== true
