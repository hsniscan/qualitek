import type { ImportRunView } from '../api/imports-schema.ts'
import type { Label } from '../grid/write/cell-rule.ts'
import type { AlreadyPart, AlreadySaid } from './already-work.ts'
import type { Group } from './groups.ts'
import type {
  AlreadyRowView,
  ComparedView,
  LeftCell,
  LinePart,
  LineView,
  QuestionsView,
  RowView,
  TickedPart,
  ToldPart,
  ToldView,
  WaitingRow,
  WrittenView,
} from './sheet-work.ts'
import type { ProblemReasons } from './problems/problem-file.ts'
import type { RedCell } from './text-work.ts'
import type { SecondMapping } from './then-work.ts'

// What the window shows of the records that are written second, and what it does with them (decision 0034 §6). They
// have the phases of the upload they belong to; without a column of theirs in the file everything here is empty.

export interface SecondState {
  /** What one of them is called. */
  readonly label: Label
  /** Whether new ones can be written, and the columns they go without: known before anything is compared. */
  readonly canCreate: boolean
  readonly closed: readonly string[]
  readonly mapping: SecondMapping | null
  readonly questions: QuestionsView | null
  readonly compared: ComparedView | null
  readonly written: WrittenView | null
  /** Null: nothing of them was sent. */
  readonly run: ImportRunView | null
}

/** As the actions of the same name of the first records. */
export interface SecondActions {
  /** The column is one of theirs. With null `setColumn` of the session takes it from both. */
  setColumn(at: number, path: string): Promise<void>
  answer(question: number, choice: string): Promise<void>
  saySpelling(id: string, to: string | null): Promise<void>
  /** One that is linked to another record today (`elsewhere`) is ticked as a whole. */
  tick(part: TickedPart, isTicked: boolean): Promise<void>
  choose(key: string, id: string): Promise<void>
  sayAlready(index: number, said: AlreadySaid): Promise<void>
  sayAllAlready(isYes: boolean): Promise<void>
  alreadyRows(part: AlreadyPart, from: number, count: number): Promise<readonly AlreadyRowView[]>
  list(group: Group, from: number, count: number): Promise<readonly RowView[]>
  lines(part: LinePart, from: number, count: number): Promise<readonly LineView[]>
  leftCells(from: number, count: number): Promise<readonly LeftCell[]>
  redCells(from: number, count: number): Promise<readonly RedCell[]>
  told(part: ToldPart, from: number, count: number): Promise<readonly ToldView[]>
  problemReasons(): Promise<ProblemReasons>
  /** They are not written, as the record of their row is not, or is another one in the program. */
  waitingRows(from: number, count: number): Promise<readonly WaitingRow[]>
}
