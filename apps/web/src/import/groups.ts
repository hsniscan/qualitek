import type { CompareAnswer } from '../api/imports-schema.ts'

// The groups of a comparison and what is ticked in them before the person says anything (decision 0034 §3, §4).

export type Answer<Is extends CompareAnswer['is']> = Extract<CompareAnswer, { readonly is: Is }>
export type ChangedCell = Answer<'differs'>['cells'][number] & {
  /** Of a file taken out of this table: whether it was touched is not known (own-work.ts). */
  readonly isTouchUnknown?: true
  /** Of such a file as well: the value was deleted in it, and `next` is null (decision 0035 §6). */
  readonly clears?: true
  /** And a rule may fill it in again. */
  readonly isOfRule?: true | undefined
}

/**
 * A stored number as people read it, as `showKey` of the server does (model/key.ts). A company in it is left out: only its
 * key stands there, and that is no name.
 */
export const numberText = (key: string): string =>
  (key.match(/(?:[^|\\]|\\.)+/gsu) ?? [])
    .filter((part) => !part.startsWith('@'))
    .map((part) => part.replace(/\\(.)/gsu, '$1'))
    .join(' / ')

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
/**
 * `isCopy`: its mark stands in several rows of the file; `emptied`: parts of its number nothing stands in by now;
 * `isHeldBeside`: what keeps its number is not told, and only the part that was touched is named (`kept`).
 */
export type RowAnswer =
  | (CompareAnswer & {
      readonly isCopy?: true
      readonly emptied?: readonly string[]
      readonly isHeldBeside?: true
    })
  | OwnRefusal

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
  /** Of a file taken out of this table (decision 0035 §5): it has another number than its record. */
  'renumbered',
  /** As `renumbered`, and another row is of the same record. */
  'copied',
  /** As `renumbered`, and the number is that of another record. */
  'taken',
  /** The record it was made from is gone, or closed to the person. */
  'lost',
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

type Differs = Answer<'differs'>
type Side = ChangedCell['next']
export type WaitedBy = NonNullable<ChangedCell['waited']>['by']
/**
 * A cell the person ticks. `asked`: what their side waits for there, which is taken back as the file says what stands
 * there (decision 0034 §7); nothing of the record changes by it.
 */
export type TickCell = ChangedCell & {
  readonly asked?: Side
  readonly by?: WaitedBy
}

/** Values that were deleted in the file and stand in the program. */
export const cleared = ({ clears = [] }: Differs): readonly TickCell[] =>
  clears.map((one) => ({ ...one, next: null, wasEmpty: false, clears: true }))

/** What the next request would say of the row, with what it only takes back. */
export function tickable(answer: Differs): readonly TickCell[] {
  const cells: readonly TickCell[] = [...writable(answer.cells), ...cleared(answer)]
  const { withdraws = [] } = answer
  if (withdraws.length === 0) return cells
  const back = withdraws.flatMap(({ path, now, asked, by, next }): readonly TickCell[] =>
    next === null || cells.some((cell) => cell.path === path)
      ? []
      : [{ path, now, next, asked, by, wasEmpty: false, changedSince: false, approval: null }],
  )
  return [...cells, ...back]
}

/** Cells of a row with one tick; `paths`: also what is taken back with them although the file says nothing there. */
export interface Unit {
  readonly paths: readonly string[]
  readonly cells: readonly TickCell[]
}
/**
 * Fields that are decided together are ticked as one as soon as one of them waits for a yes (237): a half of them would
 * be written at once, and stand beside the other half of an old result.
 */
export function unitOf(
  answer: Differs,
  path: string,
  together: readonly string[] | undefined,
): Unit {
  const group = together ?? [path]
  const cells = tickable(answer).filter((cell) => group.includes(cell.path))
  const back = (answer.withdraws ?? []).filter((one) => group.includes(one.path))
  const isOne = back.length > 0 || cells.some(({ approval }) => approval !== null)
  if (!isOne) return { paths: [path], cells: cells.filter((cell) => cell.path === path) }
  return { paths: [...new Set([...cells, ...back].map((one) => one.path))], cells }
}

/** `differs`: of these something is written at once; `approval`: all of it waits for a yes. */
export type Kind = 'differs' | 'approval' | 'withdraws'
export function kindOf({ cells }: Unit): Kind {
  if (cells.some(({ approval }) => approval !== null)) return 'approval'
  return cells.some(({ asked }) => asked === undefined) ? 'differs' : 'withdraws'
}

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
  const isLost = answer.is !== 'own' && answer.lost === true
  switch (answer.is) {
    case 'own':
      return answer.code === 'repeated' ? 'repeated' : 'refused'
    case 'new':
      if (answer.similar.length > 0) return 'similar'
      return isLost ? 'lost' : 'new'
    case 'differs':
      if (tickable(answer).length === 0) return 'same'
      if (isElsewhere(answer, owner)) return 'elsewhere'
      if (isLost) return 'lost'
      return answer.formerKey === null ? 'differs' : 'former'
    case 'moved':
      if (answer.holders.length > 0) return 'taken'
      return answer.isCopy === true ? 'copied' : 'renumbered'
    default:
      return answer.is
  }
}

/**
 * Never ticked along with others: this upload wrote it and somebody changed it since, or numbers that stand there as a
 * text would be gone with it, or the value itself is. The person agrees to each by itself.
 */
export const isAlone = ({ changedSince, drops, clears }: ChangedCell): boolean =>
  changedSince || drops !== undefined || clears === true

/** The person says what these rows are, and ticks nothing. */
export type MovedGroup = 'renumbered' | 'copied' | 'taken'
const NEVER: ReadonlySet<Group> = new Set([
  'same',
  'repeated',
  'refused',
  'renumbered',
  'copied',
  'taken',
] as const)
/** Whether the person may say of the row that it is the same record with another number. */
export const canRenumber = (answer: RowAnswer): boolean =>
  answer.is === 'moved' && answer.canRenumber && answer.isCopy !== true
export const canBeTicked = (group: Group): boolean => !NEVER.has(group)

export const isTickedAtFirst = (group: Group, cell?: ChangedCell): boolean =>
  (group === 'new' || group === 'differs') && (cell === undefined || !isAlone(cell))
