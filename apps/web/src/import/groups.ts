import type { CompareAnswer } from '../api/imports-schema.ts'

// The groups of a comparison and what is ticked in them before the person says anything (decision 0034 §3, §4).

export type Answer<Is extends CompareAnswer['is']> = Extract<CompareAnswer, { readonly is: Is }>
export type ChangedCell = Answer<'differs'>['cells'][number]

/** A row the server is not asked about. */
export interface OwnRefusal {
  readonly is: 'own'
  readonly code:
    | 'key_text'
    /** The program gives the number otherwise, and the file has none. */
    | 'key_none'
    | 'key_twice'
    /** Two numbers of the file are of one record in the program: one it has, and one it had before. */
    | 'key_same'
    | 'repeated'
    | 'validation_failed'
    | 'party_unknown'
    | 'party_many'
    | 'owner_empty'
  readonly paths: readonly string[]
}
export type RowAnswer = CompareAnswer | OwnRefusal

export const GROUPS = [
  'new',
  'differs',
  /** Found by a number the record had before. */
  'former',
  /** It is another company's in the program than in the file: it may be another one with the same number. */
  'elsewhere',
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

/**
 * Whether the file says another company than the one it is of, in a cell that is written, in one that is closed to the
 * person, or by a name that fits several others. An empty one in the program is no other.
 */
const isElsewhere = (
  { cells, locked, many }: Answer<'differs'>,
  owner: string | undefined,
): boolean =>
  owner !== undefined &&
  (locked.includes(owner) ||
    cells.some(({ path, wasEmpty }) => path === owner && !wasEmpty) ||
    many.some(({ path }) => path === owner))

/** `owner`: the path that says whose a record is. */
export function groupOf(answer: RowAnswer, owner: string | undefined): Group {
  switch (answer.is) {
    case 'own':
      return answer.code === 'repeated' ? 'repeated' : 'refused'
    case 'new':
      return answer.similar.length > 0 ? 'similar' : 'new'
    case 'differs':
      if (writable(answer.cells).length === 0) return 'same'
      if (isElsewhere(answer, owner)) return 'elsewhere'
      return answer.formerKey === null ? 'differs' : 'former'
    default:
      return answer.is
  }
}

/**
 * Never ticked along with others: this upload wrote it and somebody changed it since, or numbers that stand there as a
 * text would be gone with it. The person agrees to each by itself.
 */
export const isAlone = ({ changedSince, drops }: ChangedCell): boolean =>
  changedSince || drops !== undefined

export const canBeTicked = (group: Group): boolean =>
  group !== 'same' && group !== 'repeated' && group !== 'refused'

export const isTickedAtFirst = (group: Group, cell?: ChangedCell): boolean =>
  (group === 'new' || group === 'differs') && (cell === undefined || !isAlone(cell))
