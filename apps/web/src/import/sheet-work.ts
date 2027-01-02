import { foldKey, IMPORT_LIMITS } from '@qualitek/engine/records'
import type { ErrorCode } from '../api/contract.ts'
import type { ChunkResponse } from '../api/imports-client.ts'
import type { CompareAnswer, OpensAnswer, SavedMapping } from '../api/imports-schema.ts'
import type { Party } from '../api/project-people-client.ts'
import { UNREAD, type PasteContext, type PastedColumn } from '../grid/paste/column.ts'
import type { PastedRow } from '../grid/paste/headings.ts'
import { keyPartsOf, type KeyPartsOf } from '../grid/paste/key-parts.ts'
import { columnsOf } from '../grid/paste/column.ts'
import { dateEvidence } from '../grid/paste/date-doubt.ts'
import type { DateOrder } from '../grid/write/read-day.ts'
import { askedOf, withChoice, withMarked, type Asked } from '../grid/paste/questions.ts'
import { readPasted } from '../grid/paste/read-block.ts'
import { changesOf, type SpotValue } from '../grid/write/cell-spot.ts'
import type { Label } from '../grid/write/cell-rule.ts'
import { visible, type CellValue as Value } from '../grid/write/read-cell.ts'
import { labelText } from '../ui/show.ts'
import {
  CompanyWork,
  type CompaniesFound,
  type CompaniesNeeded,
  type CompanyRow,
  type CompanySaid,
  type CompanyToOpen,
} from './company-work.ts'
import type { ImportEntry, ImportTable, ThenSetup } from './entry.ts'
import type { FixAnswer, FixProposal } from './fix/contract.ts'
import {
  FixWork,
  type FixesView,
  type FixRowView,
  type FixSource,
  type MovedCells,
} from './fix/fix-work.ts'
import type { ResolvedCells } from '../api/records-client.ts'
import { evidenceText, readFileCell, shownText, type FileCell, type FileCode } from './file-cell.ts'
import {
  numberText,
  canBeTicked,
  canRenumber,
  cleared,
  groupOf,
  GROUPS,
  isAlone,
  isTickedAtFirst,
  kindOf,
  tickable,
  unitOf,
  writable,
  type Answer,
  type ChangedCell,
  type Group,
  type MovedGroup,
  type Kind,
  type OwnRefusal,
  type RowAnswer,
  type TickCell,
  type Unit,
} from './groups.ts'
import { OwnerWork, SharingWork, type OwnerAsked, type SharingView } from './owner-work.ts'
import {
  findHeading,
  HEADING_SEARCH,
  mapByPaths,
  mapHeadings,
  readyOf,
  sayColumn,
  type HeadingPlace,
  type ImportMapping,
  type MappingReady,
} from './mapping.ts'
import {
  OpenWork,
  type BeforeView,
  type NamedRow,
  type OpenPart,
  type OpenRowView,
  type OpenSaid,
} from './open-work.ts'
import { documentOf } from './mapping-document.ts'
import {
  MappingMemory,
  type AnsweredBefore,
  type KnownView,
  type MappingToKeep,
} from './mapping-memory.ts'
import type { Last } from './mapping-recall.ts'
import {
  problemFile,
  reasoned,
  reasonsOf,
  type ProblemReasons,
  type ProblemRow,
  type ReasonedRow,
  type ReasonTexts,
} from './problems/problem-file.ts'
import { ownRows, withoutClosed } from '../export/own-sheet.ts'
import type { OpenedMarks, OpenMarksAsked } from '../api/export-schema.ts'
import { OwnWork, takenOutOf, type AsideCode, type MovedSaid, type OwnSum } from './own-work.ts'
import { withoutReasons } from './problems/reason-column.ts'
import type { openWorkbook, OpenWorkbook } from './read/client.ts'
import type { CellRange, CellValue, SheetInfo, SheetRow } from './read/contract.ts'
import { withMerged } from './merged-cells.ts'
import { hasSpellings, openSpellings, SpellingWork, type SpellingsView } from './spelling-work.ts'
import { SplitWork, type SplitRow, type SplitSaid } from './split-work.ts'
import { importTargets, type ImportTarget } from './targets.ts'
import {
  firstLinks,
  isOpenList,
  mayStandAsText,
  textOfCell,
  textsOfNew,
  type RedCell,
} from './text-work.ts'
import {
  AlreadyWork,
  type AlreadyChange,
  type AlreadyPart,
  type AlreadyRow,
  type AlreadySaid,
  type AlreadyView,
} from './already-work.ts'
import { cellsAsked, mappedWith, standInAsked, standInsOf, type StandIn } from './stand-in.ts'

// The file and everything that goes through all of its rows (decision 0034 §1 to §4). It lives in a Worker (worker.ts):
// the page asks for counts, for the rows it shows, and for the text of the next request. It sends nothing itself.

export interface WorkSetup {
  readonly table: ImportTable
  readonly entry: ImportEntry
  /** Records of another type the same rows are written as; left out: there are none (then-work.ts). */
  readonly then?: ThenSetup | undefined
  readonly context: PasteContext
  /** By which a file this program has made for the table is known; left out: none is. */
  readonly projectId?: string | undefined
  /** The ready filters of the table that ask for what only a file fills in: their numbers are said at the end (§5). */
  readonly checks?:
    | {
        readonly view: string
        readonly saved: readonly { readonly id: string; readonly label: Label }[]
      }
    | undefined
}
/** The record a row of the file stands for, as the second record of the row is linked to it (decision 0034 §6). */
export interface Host {
  /** Null: it is not known which one, and nothing is asked of the second record. */
  readonly id: string | null
  /** Its number and its company are those of the row, or will be with what is ticked. Nothing is linked to it before. */
  readonly isReady: boolean
  /** What is not written yet, as a CompareRequest names it. */
  readonly opens: () => readonly { readonly id: string; readonly text: string }[]
}
const NO_HOST: Host = { id: null, isReady: false, opens: () => [] }
/** Of the second reading of a file: what its records are linked to. */
export interface Beside {
  readonly then: ThenSetup
  /** By the number Excel has for the row. */
  readonly hostOf: (row: number) => Host
  readonly hostKeyOf: (row: number) => readonly string[]
}
/** A second record that is not written, because that of its row is not, or is another one in the program. */
export interface WaitingRow {
  readonly row: number
  readonly key: readonly string[]
  readonly hostKey: readonly string[]
}
export interface OpenedFile {
  readonly sheets: readonly SheetInfo[]
  /** SHA-256 of the file, by which an upload that goes on knows it again. */
  readonly hash: string
}
export interface MappingView extends MappingReady {
  readonly place: HeadingPlace
  readonly dataRows: number
  /** More than one file may have: nothing goes on. */
  readonly isTooLong: boolean
  readonly hiddenRows: number
  readonly notInSheet: readonly string[]
  /** What Excel numbers the first rows that have something in them: the heading is one of these. */
  readonly topRows: readonly number[]
  /** What an earlier upload says of this file; null: nothing. */
  readonly known: KnownView | null
  /**
   * Of a file this program has made for this table: nothing is asked of its columns. `closed`: so many of them no upload
   * writes. Null: it is another file.
   */
  readonly own: { readonly closed: number } | null
  /** This program made it for another one: no row of it says which record it is (decision 0035 §5). */
  readonly madeFor: 'project' | 'table' | null
  /** Whose the records are, where the file does not say it of all of them; null: nothing is asked. */
  readonly owner: OwnerAsked | null
  /** Links the file does not say, with those whose number is written for them. */
  readonly standIns: readonly StandIn[]
  readonly columns: readonly {
    /** From 0. */
    readonly at: number
    readonly name: string
    readonly above: string
    readonly path: string | null
    readonly why: ImportMapping['why'][number]
    readonly isTwice: boolean
    readonly isElsewhere: boolean
    readonly isSaid: boolean
    /** Only of a file that is known: the column is a new one, or it is asked about once more. */
    readonly isNew: boolean
    readonly isAgain: boolean
    /** Where it went the last time, of a column that is asked about once more. */
    readonly last: Last | null
    /** The first three values. */
    readonly samples: readonly string[]
  }[]
}
export interface QuestionsView extends Pick<Asked, 'questions' | 'isReady'> {
  /** Of each question. */
  readonly before: readonly AnsweredBefore[]
  /** Texts that are no option of the list of their column. */
  readonly spellings: SpellingsView
}

/** Why a cell of the file is not written. */
export type LeftCode =
  | FileCode
  /** Nothing the person sees is called so. */
  | 'undefined'
  /** Several are: the person chooses (`choose`). */
  | 'many'
  /** A valid value stands there, and a text does not replace it. */
  | 'kept'
  /** Closed to the person in this record. */
  | 'locked'
  /** The server does not take the value. */
  | 'unfit'
  /** Another value stands there, which only the main company changes (decision 0034 §7). */
  | 'stands'
  /** It can only be asked for, and the record is not there yet. */
  | 'asks_later'
  /** The field keeps the day only: that is written, and the hour beside it is not. */
  | 'hour_dropped'
  /** A part of the number of a file that came back: it is the one the record has, or has to stay. */
  | 'number_kept'
  /** Of a list of links, which an upload only adds to: this one was taken out in the file, and stays. */
  | 'taken_out'
  /** Deleted in the file, and it stays: a part of the number, and so on. */
  | `not_cleared_${NotClearedWhy}`
  | AsideCode
export interface LeftCell {
  /** As Excel counts them, both from 1. */
  readonly row: number
  readonly column: number
  readonly path: string
  readonly code: LeftCode
  readonly text: string
}
type NotClearedWhy = NonNullable<CompareAnswer['notCleared']>[number]['why']
/** A field new records need and the file leaves empty; asked once for all of them. */
export interface RequiredAsked {
  readonly path: string
  readonly count: number
  /** The answer so far: another one may be given until it is written. */
  readonly given: string | null
}
/** Asked once for each text, company and list of records. */
export interface ManyAsked {
  readonly key: string
  readonly path: string
  readonly text: string
  readonly ids: readonly string[]
  readonly count: number
  /** Whose the rows are; `text`: as the file has it, null: it does not say. Null: all rows are of one company. */
  readonly company: { readonly id: string; readonly text: string | null } | null
  /** Whose the rows are is not known, or the file changes it: nothing is chosen, and the cells are not written. */
  readonly isUnsettled: boolean
  /** The answer so far, as of `given`. */
  readonly chosen: string | null
}
/** Why nothing of a row is written; `code` of a field is null where it has none of its own. */
export interface Refused {
  readonly code: Answer<'refused'>['code'] | OwnRefusal['code'] | 'moved'
  readonly fields: readonly { readonly path: string; readonly code: string | null }[]
}
export const refusedOf = (answer: RowAnswer): Refused | null => {
  if (answer.is === 'refused') return { code: answer.code, fields: answer.fields }
  if (answer.is === 'moved') return { code: 'moved', fields: [] }
  if (answer.is !== 'own') return null
  return { code: answer.code, fields: answer.paths.map((path) => ({ path, code: null })) }
}
export type RefusedSum = Refused & { readonly count: number }
/** Each reason once, the one with the most rows first. */
export function sumsOf(all: readonly Refused[]): readonly RefusedSum[] {
  const sums = Map.groupBy(all, ({ code, fields }) =>
    JSON.stringify([code, fields.map((field) => [field.path, field.code])]),
  )
  return [...sums.values()]
    .flatMap(([one, ...more]) => (one === undefined ? [] : [{ ...one, count: more.length + 1 }]))
    .toSorted((a, b) => b.count - a.count)
}
/** New rows that would be put on a record that is there and has the number another link lends them; asked once. */
export interface BoundAsked {
  readonly holder: string
  readonly by: string
  readonly rows: number
  readonly count: number
  readonly examples: readonly string[]
  readonly said: boolean | null
}
export interface AlreadyRowView extends AlreadyRow {
  readonly row: number
  readonly key: readonly string[]
  /** For each of `similar` the row, as Excel counts them, that is written into it. */
  readonly takenByRow: readonly (number | null)[]
  /** It cannot be opened as one of its own before `BoundAsked` has its answer. */
  readonly isHeld: boolean
}
/** The groups of records that are there and would get other values; `approval`: of `differs` what waits for a yes. */
export type DifferentGroup = 'differs' | 'approval' | 'former' | 'elsewhere' | 'lost'
/** Values that are only told of: another one stands there and stays, or the same one waits for a yes already. */
export type ToldPart = 'stands' | 'waits'
export interface ToldView {
  readonly row: number
  readonly key: readonly string[]
  readonly path: string
  /** What stands there; of `waits` it is not said. */
  readonly now: ChangedCell['now']
  /** As the file has it. */
  readonly text: string
}
export interface ComparedView {
  /** `held`: they wait for the answer to `bound`, or it was no: nothing ticks them. */
  readonly groups: Readonly<
    Record<Group, { readonly count: number; readonly ticked: number; readonly held: number }>
  >
  /** Of a file that was taken out of this table: what of it was touched; null: it is another file. */
  readonly own: OwnSum | null
  /** Rows with another number the person may answer all at once: `renumber` the record, or `open` another one. */
  readonly moved: { readonly renumber: number; readonly open: number }
  /** Of rows that are copies: paths that say something in the file and that this person cannot write. */
  readonly notCopied: readonly string[]
  readonly already: AlreadyView
  readonly bound: readonly BoundAsked[]
  /** By group and path, without those in `since` and `drops`. `empty`: nothing stands there today. */
  readonly changes: readonly {
    readonly group: DifferentGroup
    readonly path: string
    readonly count: number
    readonly empty: number
    readonly ticked: number
  }[]
  /** Cells this upload has written and somebody has changed since: each is ticked by itself, or not at all. */
  readonly since: number
  /** Cells whose red text names more than is linked in its place: ticked by themselves as well. */
  readonly drops: number
  /**
   * Values that were deleted in the file, none of them ticked at first. `together`: those the box of them all stands
   * for; `wiped`: columns of which every value is deleted, which may be a mistake.
   */
  readonly clears: {
    readonly count: number
    readonly together: number
    readonly ticked: number
    readonly wiped: readonly string[]
  }
  readonly left: number
  /** Cells of what is ticked that are written as the text they are, and shown red. */
  readonly red: number
  /** Of the group `refused`. */
  readonly refusals: readonly RefusedSum[]
  readonly required: readonly RequiredAsked[]
  readonly many: readonly ManyAsked[]
  /** What everybody will see of what is ticked: nothing is written before the person agrees. Null: nothing. */
  readonly sharing: SharingView | null
  /** Records that will be written, those of `openings` too. */
  readonly toWrite: number
  /** Rows that are sent: also those of which something is only asked for, or taken back. */
  readonly toSend: number
  /** Values that are ticked and wait for a yes then, and proposals that are taken back. */
  readonly toAsk: number
  readonly toTakeBack: number
  /** Values that are ticked and deleted at once. */
  readonly toClear: number
  /** Records of the group `differs` of which something is written at once. */
  readonly atOnce: number
  /** Cells, each told in a list of its own. */
  readonly withdraws: number
  readonly stands: number
  readonly waits: number
  /** What is opened first, as the file names it and the program does not have it. */
  readonly openings: readonly { readonly label: Label; readonly count: number }[]
  /** Only of second records: those that wait for the record of their row. They are in no group. */
  readonly waiting?: number
  /** The upload goes on in another window than it was begun in: what was unticked there is not known here. */
  readonly ticksLost: boolean
}
export interface RowView {
  readonly index: number
  readonly row: number
  readonly key: readonly string[]
  readonly group: Group
  readonly isTicked: boolean
  readonly isHeld: boolean
  readonly answer: RowAnswer
  readonly tickedCells: readonly string[]
  /** Something in it stands in another column of the file (fix/fix-work.ts). */
  readonly isMoved: boolean
}
export const LINE_PARTS = [
  ...(['changed', 'empty', 'approval', 'withdraws'] as const),
  ...(['former', 'elsewhere', 'since', 'drops', 'lost', 'mixed', 'clears'] as const),
] as const
/** `changed` and `empty`: of `differs`, whether something stands there today. */
export type LinePart = (typeof LINE_PARTS)[number]
/** One cell that would become another. */
export interface LineView {
  readonly index: number
  readonly row: number
  readonly key: readonly string[]
  /** Of a record that has another number by now: that one. */
  readonly keyNow: string | null
  readonly cell: ChangedCell & Pick<TickCell, 'asked' | 'by'>
  /** As the file has it. */
  readonly text: string
  readonly isTicked: boolean
  /** The column it stands in in the file, where that is another one. */
  readonly movedFrom: string | null
  /** Of `elsewhere`: whose it is in the program, and what the file has there. */
  readonly company: { readonly now: string; readonly text: string } | null
}
/** Rows whose number is another one than that of their record: one of them, or a whole group. */
export type MovedPart = { readonly index: number } | { readonly group: MovedGroup }
export type TickedPart =
  | { readonly group: Group | 'approval' | 'clears'; readonly path?: string }
  | { readonly index: number; readonly path?: string }
export interface NextRequest {
  readonly text: string
  readonly rows: number
}
export type RefusedRow = ChunkResponse['refused'][number] & { readonly key: readonly string[] }
export interface WrittenView {
  readonly written: number
  readonly unchanged: number
  /** Values that were deleted, by this window. */
  readonly cleared: number
  /** Values that wait for a yes now. */
  readonly proposed: number
  /** Rows of which nothing else came: they are in no other number. */
  readonly onlyAsked: number
  /**
   * `version_conflict`: somebody changed the record since it was compared, and nothing of the row was written. `key`:
   * its number, as in RowView.
   */
  readonly refused: readonly RefusedRow[]
  /** Of these what is no row of the file but was opened for its rows; `opened`: by the upload as a whole. */
  readonly besides: { readonly opened: number; readonly refused: number }
}

interface Question extends Omit<ManyAsked, 'count' | 'company' | 'chosen'> {
  /** The company; empty: none, or it is not known, or the text itself is that of the company. */
  readonly of: string
  readonly companyText: string | null
  readonly rows: Set<number>
  chosen: string | null
}
interface Mapped extends PastedColumn {
  /** The file has no column for it: it is read from that of another link. */
  readonly isStoodIn?: true
  readonly fileColumn: number
  readonly target: ImportTarget
}
/** Rows of a file as they are read with the answers there are. */
interface Reading {
  readonly columns: readonly Mapped[]
  readonly asked: Asked
  readonly parts: KeyPartsOf
  readonly texts: readonly Map<string, FileCell>[]
}
interface Read {
  readonly column: Mapped
  readonly cell: FileCell
  readonly text: string
  readonly isHourDropped?: boolean
  readonly movedFrom?: string
}
interface Evidence {
  readonly rows: readonly PastedRow[]
  /** By column, the orders that days moved into it are written in, where those were left out of `rows`. */
  readonly orders: ReadonlyMap<string, ReadonlySet<DateOrder>>
}
/** What was moved marks an answer where the cells themselves suggest none; going on is still the answer. */
const suggested = (asked: Asked, orders: Evidence['orders']): Asked => ({
  ...asked,
  questions: asked.questions.map((one) => {
    const { doubt } = one
    if (doubt.kind !== 'date_order' || doubt.suggested !== null) return one
    const said = doubt.columns.map((path) => [...(orders.get(path) ?? [])])
    const [order, ...others] = new Set(said.flat())
    const isSaid = said.every((all) => all.length > 0) && others.length === 0
    if (!isSaid || order === undefined || !doubt.options.some((each) => each.order === order))
      return one
    return { ...one, doubt: { ...doubt, suggested: order }, marked: one.marked ?? order }
  }),
})
/** A number of several parts in one line. */
const named = (key: readonly string[]): string => key.filter((part) => part !== '').join(' / ')
const NOTHING_MOVED: MovedCells = new Map()

/** Midnight is how Excel writes a day alone. */
const hasHour = (value: CellValue, { rule }: PastedColumn): boolean =>
  rule.type === 'date' &&
  typeof value === 'object' &&
  value !== null &&
  'date' in value &&
  value.date.length > 10 &&
  !value.date.slice(11).startsWith('00:00:00')

const encoder = new TextEncoder()
const { chunk: MOST } = IMPORT_LIMITS
/** Room for what stands around the rows of a request. */
const FRAME_BYTES = 2000
const isLinked = ({ rule }: PastedColumn): boolean => rule.type === 'link' || rule.type === 'party'
/** Of a field the file has no column for, which is filled in all the same. */
const extra = (target: ImportTarget): Mapped => ({
  ...{ path: target.path, rule: target.rule, key: target.key },
  ...{ at: -1, fileColumn: -1, target },
})
/** As if the file had the name of the company there. */
const ownedBy = (
  { id, name }: { readonly id: string; readonly name: string },
  column: Mapped,
): Read => ({ column, cell: { kind: 'value', value: id }, text: name })
type Ticks = ReadonlyMap<string, { readonly isTicked: boolean; readonly turn: number }>
/** A comparison as the person left it. */
interface Left {
  readonly answers: readonly (RowAnswer | undefined)[]
  readonly ticks: Ticks
}
/** It was listed as one that is not written, so that nobody had anything to tick. */
const wasTold = (answer: RowAnswer, path: string): boolean =>
  answer.is !== 'own' &&
  ([...answer.many, ...answer.kept].some((one) => one.path === path) ||
    (answer.is === 'differs' &&
      (answer.locked.includes(path) ||
        answer.waits?.includes(path) === true ||
        answer.stands?.some((one) => one.path === path) === true)))
/** Fields a new record would be without. */
const requiredIn = (answer: RowAnswer): readonly string[] =>
  answer.is === 'refused' && answer.code === 'required' ? answer.fields.map(({ path }) => path) : []
const isSameChange = (one: TickCell, other: TickCell): boolean =>
  one.changedSince === other.changedSince &&
  one.approval === other.approval &&
  JSON.stringify([one.now, one.next, one.drops, one.asked]) ===
    JSON.stringify([other.now, other.next, other.drops, other.asked])
/** What is chosen in a row, by path; of a list by each part of the cell. */
const askedName = (target: ImportTarget | undefined, path: string, text: string): string =>
  target !== undefined && isOpenList(target) ? `${path}\t${foldKey(visible(text))}` : path
const pathOfAsked = (name: string): string => name.split('\t', 1)[0] ?? name

const tickName = (of: string, path = ''): string => `${of} ${path}`

const nothingWritten = (): {
  written: number
  unchanged: number
  cleared: number
  proposed: number
  onlyAsked: number
  refused: RefusedRow[]
  refusedBesides: number
} => ({
  ...{ written: 0, unchanged: 0, cleared: 0, proposed: 0, onlyAsked: 0 },
  ...{ refused: [], refusedBesides: 0 },
})

export class SheetWork {
  readonly #open: typeof openWorkbook
  #setup: WorkSetup | null = null
  #book: OpenWorkbook | null = null
  #targets: readonly ImportTarget[] = []
  /** By path, the fields that are decided together with it. */
  #together: ReadonlyMap<string, readonly string[]> = new Map()
  #sheetName = ''
  #rows: readonly SheetRow[] = []
  /** Of a file this program has made: its headings stand nowhere else (decision 0035 §3). */
  #ownPlace: HeadingPlace | null = null
  /** And made for this very table: where each of its columns came from, by which they are known. */
  #ownPaths: readonly (string | null)[] | null = null
  readonly #ownWork = new OwnWork()
  /** Of rows with another number: what all of their cells link to. Once it is a change only what was touched is told. */
  readonly #shown = new Map<number, Readonly<Record<string, string>>>()
  #madeFor: MappingView['madeFor'] = null
  #merges: readonly CellRange[] = []
  #data: readonly SheetRow[] = []
  #width = 0
  #mapping: ImportMapping | null = null
  readonly #memory = new MappingMemory()
  #reading: Reading | null = null
  /** Before anything was moved (fix/fix-work.ts). */
  #plain: Reading | null = null
  readonly #fixes = new FixWork((pattern) => this.#memory.fix(pattern))
  #moved = NOTHING_MOVED
  /** What the proposals were made from: the reading, and what was said of texts. */
  #fixedFrom: { readonly plain: Reading; readonly said: string } | null = null
  #answers: (RowAnswer | undefined)[] = []
  #queue: number[] = []
  #sent: readonly number[] = []
  /** What the person ticked, a whole group at once included: of all that is about a cell the last word counts. */
  #ticks = new Map<string, { readonly isTicked: boolean; readonly turn: number }>()
  #turn = 0
  /** Of rows that are asked about once more while the comparison is shown: what was said of them. */
  #before = new Map<number, RowAnswer>()
  #isShown = false
  /** Of the comparison before this one, until this one is done. */
  #left: Left | null = null
  #isResumed = false
  #areTicksLost = false
  /** How many cells of a row are not written; worked out once. */
  #leftCounts: (number | undefined)[] = []
  /** By row, what was not written after all: another value came there since the comparison. */
  #keptLate = new Map<number, Map<string, LeftCode>>()
  /** Rows that were sent and refused: nothing of them is written. */
  readonly #notTaken = new Set<number>()
  /** By path, what is written into the empty cells of new rows. */
  #fills = new Map<string, { readonly cell: FileCell; readonly text: string }>()
  #filled = new Map<number, Set<string>>()
  #questions = new Map<string, Question>()
  /** Of a row by `askedName`, what it is asked now, and what it was asked where that is answered. */
  #askedOf = new Map<number, Map<string, Question>>()
  /** By row and `askedName`, the record the person chose. */
  #picked = new Map<number, Map<string, string>>()
  #toWrite: readonly number[] = []
  #at = 0
  #writing: readonly number[] = []
  #written = nothingWritten()
  #opens: OpenWork | null = null
  #standIns: readonly StandIn[] = []
  /** Whether rows may be put on a record that only has the number of the stand-in; null: it was not said yet. */
  #mayBind: boolean | null = null
  readonly #already = new AlreadyWork()
  readonly #ownerWork = new OwnerWork()
  readonly #sharing = new SharingWork()
  /** The path that says whose a record is. */
  #owner: string | undefined
  #splits: SplitWork | null = null
  #spellings: SpellingWork | null = null
  #companies = this.#noCompanies()
  /** Of new rows: the id each is written with, which a second record is linked to before that. */
  readonly #ids = new Map<number, string>()
  /** Of `repeated` rows: the row that is written for them. */
  readonly #heads = new Map<number, number>()
  readonly #indexes = new Map<number, number>()
  /** Rows that were to be written the last time, and those of them the server has. */
  readonly #begun = new Set<number>()
  readonly #taken = new Set<number>()
  #isEnded = false
  /** A second record is read from the rows too: one record may stand in several rows (`#oneOf`). */
  #hasSeconds = false
  readonly #beside: Beside | null
  #link: ImportTarget | null = null
  /** Of second records: rows that are not asked about, and the host of each row when it was. */
  readonly #hostless = new Set<number>()
  readonly #without = new Set<number>()
  #hosts: readonly (string | null)[] = []
  #isRecalling = false

  constructor(open: typeof openWorkbook, beside: Beside | null = null) {
    this.#open = open
    this.#beside = beside
  }

  // ------------------------------------------------------------------------- the file
  async openFile(file: Blob, setup: WorkSetup): Promise<OpenedFile> {
    this.close()
    this.begin(setup)
    this.#book = await this.#open(file)
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))
    const hash = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
    return { sheets: this.#book.sheets, hash }
  }
  begin(setup: WorkSetup): void {
    this.#setup = setup
    this.#isEnded = false
    this.#targets = importTargets(setup.table, setup.entry)
    this.#owner = this.#targets.find(({ isOwner }) => isOwner)?.path
    this.#together = new Map(
      this.#targets.flatMap(({ path, together }) =>
        together === undefined ? [] : [[path, together] as const],
      ),
    )
    this.#opens = new OpenWork(setup.entry, this.#targets)
    this.#splits = new SplitWork(this.#targets, (path, kind) => this.#memory.split(path, kind))
    this.#spellings = new SpellingWork(this.#targets, (paths, text) =>
      this.#memory.spelling(paths, text),
    )
    this.#companies = this.#noCompanies()
    if (this.#beside === null) return
    const { link } = this.#beside.then
    const [target = null] = importTargets({ ...setup.table, columns: [link] }, setup.entry)
    this.#link = target
  }
  /** The sheet another one has read: the file is read once. */
  shareSheet(other: SheetWork): void {
    if (this.#rows === other.#rows) return
    this.#spellings?.forget()
    this.#ownerWork.begin(this.#targets)
    this.#sheetName = other.#sheetName
    this.#rows = other.#rows
    this.#ownPlace = other.#ownPlace
    this.#ownPaths = other.#ownPaths
    this.#merges = other.#merges
    this.#width = other.#width
  }

  async readSheet(sheet: number, onRows?: (rows: number) => void): Promise<MappingView> {
    if (this.#book === null) throw new Error('no file is open')
    const rows: SheetRow[] = []
    this.#rows = []
    this.#spellings?.forget()
    this.#ownerWork.begin(this.#targets)
    const { merges } = await this.#book.read(
      sheet,
      (more) => {
        for (const row of more) rows.push(row)
      },
      { onProgress: (progress) => onRows?.(progress.rows) },
    )
    this.#sheetName = this.#book.sheets[sheet]?.name ?? ''
    const own = ownRows(rows, merges)
    this.#ownPlace = own === null ? null : { first: 0, rows: own.headingRows }
    const { projectId, table } = this.#context()
    const isOfHere = own?.of.projectId === projectId && own?.of.type === table.recordType
    this.#ownPaths = own !== null && isOfHere ? own.paths : null
    this.#ownWork.begin(isOfHere ? own : null, this.#targets)
    this.#madeFor = null
    if (own !== null && !isOfHere)
      this.#madeFor = own.of.type === table.recordType ? 'project' : 'table'
    this.#rows = withoutReasons(own?.rows ?? rows, HEADING_SEARCH + 1)
    this.#merges = merges
    this.#width = this.#rows.reduce((most, { cells }) => Math.max(most, cells.length), 0)
    return this.setHeading(findHeading(this.#rows, this.#width, this.#targets))
  }

  close(): void {
    this.#book?.close()
    this.#book = null
  }

  /** Marks the server is asked about, before `recognise`; null: none is left. */
  nextMarks(): OpenMarksAsked | null {
    return this.#ownWork.next()
  }
  /** So many rows are known by now. */
  marksTold(opened: OpenedMarks): number {
    return this.#ownWork.told(opened)
  }

  // ------------------------------------------------------------------------- where the columns go
  setHeading(place: HeadingPlace): MappingView {
    this.#memory.forget()
    return this.#changed(this.#byHeading(place))
  }
  #byHeading(said: HeadingPlace): ImportMapping {
    const place = this.#ownPlace ?? said
    this.#data = this.#rows.slice(place.first + place.rows)
    const found = mapHeadings(this.#rows, this.#width, place, this.#targets)
    if (this.#ownPaths === null) return found
    return mapByPaths(found, this.#ownPaths, this.#targets, this.#beside !== null)
  }
  /**
   * Whether an earlier upload had this file, and what it says of it. `saved` null: the mappings that came before; `at`:
   * where the person says that the heading is.
   */
  async recognise(
    saved: readonly SavedMapping[] | null,
    at: HeadingPlace | null = null,
  ): Promise<MappingView> {
    // It says where its columns go: what is kept of other files has no say in it, nor it in what is kept.
    if (this.#ownPaths !== null) return this.#changed(this.#byHeading(this.#map().place))
    const place = await this.#memory.recognise(this.#rows, this.#width, saved, this.#ownPlace ?? at)
    return this.#recalled(place ?? this.#map().place)
  }
  /** One of several with these headings; null: none of them. */
  useMapping(id: string | null): MappingView {
    this.#memory.use(id)
    return this.#recalled(this.#map().place)
  }
  #recalled(place: HeadingPlace): MappingView {
    const found = this.#byHeading(place)
    return this.#changed(this.#memory.recall(found, this.#targets, this.#hasData))
  }
  readonly #hasData = (at: number): boolean =>
    this.#data.some(({ cells }) => shownText(cells[at]) !== '')

  /** What of this file is worth keeping for the next one; `theirs`: over what somebody else has kept meanwhile. */
  mappingToKeep(theirs: SavedMapping | null): Promise<MappingToKeep | null> {
    if (this.#ownPaths !== null) return Promise.resolve(null)
    const chosen = [...this.#questions.values()].flatMap(({ path, text, of, ids, chosen: id }) =>
      id === null ? [] : [{ path, text, of, ids, id }],
    )
    const all = [...chosen, ...this.#companies.chosen()]
    const splits = this.#splits?.answers() ?? []
    const spellings = this.#spellings?.answers() ?? []
    const fixes = this.#fixes.answers()
    const [mapping, targets, hasData] = [this.#map(), this.#targets, this.#hasData]
    return this.#memory.toKeep(mapping, targets, hasData, all, theirs, splits, spellings, fixes)
  }
  mappingKept(saved: SavedMapping): void {
    this.#memory.kept(saved)
  }
  /** `path` null: the column goes nowhere, and the person said so. */
  setColumn(at: number, path: string | null): MappingView {
    return this.#changed(sayColumn(this.#map(), at, path, this.#targets))
  }
  /** A part of the number that a record may be without: the file does not have it. */
  setPartMissing(path: string, isMissing: boolean): MappingView {
    const mapping = this.#map()
    const others = mapping.notInSheet.filter((one) => one !== path)
    return this.#changed({ ...mapping, notInSheet: isMissing ? [...others, path] : others })
  }

  /** Whose the rows are that do not say it. */
  setOwner(company: { readonly id: string; readonly name: string } | null): MappingView {
    this.#ownerWork.say(company)
    return this.#changed(this.#map())
  }

  #map(): ImportMapping {
    if (this.#mapping === null) throw new Error('no sheet is read')
    return this.#mapping
  }

  /** Whose a row is, is often one cell over all rows of the company: an empty one is not asked about there. */
  #withOwners({ mapping, place }: ImportMapping): readonly SheetRow[] {
    const keys = new Set(
      this.#targets.flatMap(({ key, path }) => (key === undefined ? [] : [path])),
    )
    const rows = withoutClosed(this.#rows.slice(place.first + place.rows), (at) =>
      keys.has(mapping[at] ?? ''),
    )
    const at = this.#owner === undefined ? -1 : mapping.indexOf(this.#owner)
    return at === -1 ? rows : withMerged(rows, this.#merges, at)
  }
  #changed(mapping: ImportMapping): MappingView {
    this.#mapping = mapping
    const all = this.#withOwners(mapping)
    this.#data = this.#ownWork.sort(all, {
      mapping: mapping.mapping,
      hasSeconds: this.#context().then !== undefined,
    })
    this.#indexes.clear()
    this.#data.forEach(({ number }, index) => this.#indexes.set(number, index))
    this.#unread()
    this.#fixes.forget()
    this.#moved = NOTHING_MOVED
    this.#forget()
    const samples = (at: number): readonly string[] => {
      const found: string[] = []
      for (const { cells } of all) {
        const text = shownText(cells[at])
        if (text !== '') found.push(text)
        if (found.length === 3) break
      }
      return found
    }
    const { entry } = this.#context()
    this.#standIns = standInsOf(entry, mapping.mapping, all, this.#targets)
    const stoodIn = this.#standIns.map(({ holder }) => holder)
    this.#ownerWork.look(mapping.mapping, this.#data, (path) => stoodIn.includes(path))
    const owner = this.#ownerWork.view()
    // It is asked about by itself, and not as a column that is missing.
    const asked = owner?.kind === 'all' ? [owner.path] : []
    const key = readyOf(mapping, this.#targets, [...stoodIn, ...asked])
    const isOwned = owner?.kind !== 'all' || owner.chosen !== null
    const ready = { ...key, isReady: key.isReady && isOwned }
    // What is asked anew of every file is seen also where the rest is known.
    const isSeen = owner === null || owner.chosen !== null
    const known = this.#memory.view(mapping, ready.isReady && isSeen)
    const { recalled } = mapping
    const closed = (this.#ownPaths ?? []).filter(
      (path, at) =>
        path !== null && mapping.mapping[at] === null && mapping.why[at] === 'not_writable',
    ).length
    return {
      ...{ ...ready, known, isReady: ready.isReady && known?.kind !== 'several' },
      ...{ standIns: this.#standIns, owner, own: this.#ownPaths === null ? null : { closed } },
      ...{ place: mapping.place, notInSheet: mapping.notInSheet, dataRows: all.length },
      madeFor: this.#madeFor,
      isTooLong: all.length > IMPORT_LIMITS.fileRows,
      topRows: this.#rows.slice(0, HEADING_SEARCH).map(({ number }) => number),
      hiddenRows: all.filter(({ hidden }) => hidden).length,
      columns: mapping.headings.map(({ name, above }, at) => ({
        ...{ at, name, above, path: mapping.mapping[at] ?? null, why: mapping.why[at] ?? null },
        isElsewhere: mapping.elsewhere[at] === true,
        ...{ isTwice: mapping.twice[at] === true, isSaid: mapping.said[at] === true },
        ...{ isNew: recalled?.news[at] === true, isAgain: recalled?.again[at] === true },
        ...{ last: recalled?.last[at] ?? null, samples: samples(at) },
      })),
    }
  }

  // ------------------------------------------------------------------------- how the cells are read
  questions(): QuestionsView {
    const { questions, isReady } = this.#ask()
    const before = questions.map((one) => this.#memory.answered(this.#map(), one))
    const spellings = this.#spellings?.view() ?? { lists: [], misfits: [] }
    const isSaid = openSpellings(spellings).length === 0
    return { questions, isReady: isReady && isSaid, before, spellings }
  }
  /** Which option a text means; `to` null: it stays as it is, and red. */
  saySpelling(id: string, to: string | null): QuestionsView {
    this.#read()
    if (this.#spellings?.say(id, { to }) === true) this.#forget()
    return this.questions()
  }
  answer(question: number, choice: string): QuestionsView {
    const one = this.#ask().questions[question]
    if (one === undefined) return this.questions()
    return this.#answered(withChoice(this.#map().answers, one, choice))
  }
  /** Going on is the answer to what is only suggested. */
  acceptMarked(): QuestionsView {
    return this.#answered(withMarked(this.#map().answers, this.#ask()))
  }
  #answered(answers: ImportMapping['answers']): QuestionsView {
    // Going on once more says nothing new: what was said of the comparison stands.
    if (JSON.stringify(answers) === JSON.stringify(this.#map().answers)) return this.questions()
    this.#mapping = { ...this.#map(), answers }
    this.#unread()
    this.#forget()
    return this.questions()
  }

  #context(): WorkSetup {
    if (this.#setup === null) throw new Error('no file is open')
    return this.#setup
  }
  /** The columns that go somewhere; `at` is their place among one another, not in the file. */
  #columns(): readonly Mapped[] {
    const byPath = new Map(this.#targets.map((target) => [target.path, target]))
    const { mapping, columnOf } = mappedWith(this.#map().mapping, this.#standIns)
    return columnsOf(mapping, this.#targets).flatMap((column, at) => {
      const target = byPath.get(column.path)
      if (target === undefined) return []
      const fileColumn = columnOf(column.at)
      const how = fileColumn === column.at ? {} : ({ isStoodIn: true } as const)
      return [{ ...column, at, fileColumn, target, ...how }]
    })
  }
  #ask(): Asked {
    return this.#read().asked
  }
  #read(): Reading {
    if (this.#reading !== null) return this.#reading
    const plain = this.#readPlain()
    const entered = this.#daysEntered(plain)
    const reading = entered.size === 0 ? plain : this.#readingOf(entered)
    this.#reading = reading
    this.#spellings?.collect(
      reading.columns.flatMap((column, i) =>
        hasSpellings(column.rule)
          ? [{ path: column.path, cells: this.#cellsUnder(reading, column, i) }]
          : [],
      ),
    )
    return reading
  }
  #unread(): void {
    this.#reading = null
    this.#plain = null
  }
  #readPlain(): Reading {
    this.#plain ??= this.#readingOf(new Set())
    return this.#plain
  }
  /** `entered`: columns whose questions are about what was moved into them as well. */
  #readingOf(entered: ReadonlySet<string>): Reading {
    const all = this.#columns()
    const { context } = this.#context()
    const read = (apart: ReadonlySet<string>): Evidence & { readonly asked: Asked } => {
      const evidence = this.#texts(all, entered, apart)
      const rows = this.#withoutEmptyParts(evidence.rows, all)
      return { ...evidence, asked: askedOf(rows, all, this.#map().answers, context) }
    }
    // A day that was moved here does not answer for the others: where they are asked about it only suggests the answer.
    const first = read(entered)
    const open = new Set(
      first.asked.questions.flatMap(({ doubt }) =>
        doubt.kind === 'date_order' ? doubt.columns : [],
      ),
    )
    const isAsked = [...first.orders.keys()].every((path) => open.has(path))
    const { rows: evidence, orders, asked: plainly } = isAsked ? first : read(open)
    const asked = suggested(plainly, orders)
    const left = new Set(asked.doubts.columns.map(({ path }) => path))
    const columns = all.filter(({ path }) => left.has(path))
    const parts = new Map(keyPartsOf(evidence, columns, asked.doubts))
    if (this.#ownWork.isOn)
      for (const one of evidence)
        if (!one.isBlank && this.#ownWork.hasMark(one.row)) {
          const own = keyPartsOf([one], columns, asked.doubts).get(one.row)
          if (own !== undefined) parts.set(one.row, own)
        }
    return { columns, asked, parts, texts: columns.map(() => new Map<string, FileCell>()) }
  }
  /** In a row that was taken out of here an empty part of the number is none: it is not asked what is meant. */
  #withoutEmptyParts(rows: readonly PastedRow[], columns: readonly Mapped[]): readonly PastedRow[] {
    if (!this.#ownWork.isOn) return rows
    return rows.map((row) => {
      if (row.isBlank || !this.#ownWork.hasMark(row.row)) return row
      const cells = row.cells.map((text, i) =>
        columns[i]?.key !== undefined && text.trim() === '' ? '0' : text,
      )
      return { ...row, cells }
    })
  }
  /** What nobody has touched is asked nothing about. */
  #isTouched(index: number, path: string): boolean {
    return this.#ownWork.isTouched(this.#data[index]?.number ?? 0, path)
  }
  /** The cells an answer is about: of a record that is there only what was touched. */
  #cellsMeant(
    index: number,
    answer: RowAnswer,
    cells: readonly Read[] = this.#cells(index),
  ): readonly Read[] {
    if (answer.is === 'moved') return []
    if (answer.is !== 'differs' && answer.is !== 'same') return cells
    return cells.filter(({ column }) => this.#isTouched(index, column.path))
  }
  /**
   * Columns of days whose own cells say nothing of the order of their parts, and into which something was moved. Of every
   * other one a cell that was moved changes nothing: how the others are read, and what was answered, stands.
   */
  #daysEntered({ columns, asked }: Reading): ReadonlySet<string> {
    const days = new Set(
      columns.flatMap(({ path, rule }) => {
        const { dateOrder, isMixed } = asked.doubts.readings[path] ?? UNREAD
        return rule.type === 'date' && dateOrder === null && !isMixed ? [path] : []
      }),
    )
    const entered = new Set<string>()
    for (const cells of this.#moved.values())
      for (const [path, { from }] of cells) if (from !== null && days.has(path)) entered.add(path)
    return entered
  }
  /** What stands in a cell after what was moved. */
  #rawAt(index: number, row: SheetRow, { path, fileColumn }: Mapped): CellValue {
    const moved = this.#moved.get(index)?.get(path)
    return moved === undefined ? (row.cells[fileColumn] ?? null) : moved.raw
  }
  *#cellsUnder(
    reading: Reading,
    column: Mapped,
    i: number,
  ): Iterable<{ readonly cell: FileCell; readonly text: string }> {
    for (const [index, row] of this.#data.entries()) {
      if (!this.#isTouched(index, column.path)) continue
      const raw = this.#rawAt(index, row, column)
      yield { cell: this.#cellOf(reading, column, i, raw), text: shownText(raw) }
    }
  }
  /** As the file has it, whatever was said of its text. `i`: the place of the column in the reading. */
  #cellOf({ asked, texts }: Reading, column: Mapped, i: number, raw: CellValue): FileCell {
    const reading = asked.doubts.readings[column.path] ?? UNREAD
    const { context } = this.#context()
    const read = (): FileCell => readFileCell(raw, column, reading, asked.doubts, context)
    if (typeof raw !== 'string') return read()
    // A file says the same again and again.
    const known = texts[i]
    const cell = known?.get(raw) ?? read()
    known?.set(raw, cell)
    return cell
  }
  /** `apart`: of these columns a cell that was moved and says the order of its parts is left out, and told besides. */
  #texts(
    columns: readonly Mapped[],
    entered: ReadonlySet<string>,
    apart: ReadonlySet<string>,
  ): Evidence {
    const { today } = this.#context().context
    const orders = new Map<string, Set<DateOrder>>()
    const rows: PastedRow[] = []
    let before: number | null = null
    for (const [index, row] of this.#data.entries()) {
      const { number, cells } = row
      // An empty row ends what a merged cell of the number holds for.
      if (before !== null && number > before + 1)
        rows.push({ row: number - 1, cells: [], isBlank: true })
      before = number
      const own = columns.map((column) => {
        if (column.key === undefined && !this.#isTouched(index, column.path)) return ''
        const isEntered = entered.has(column.path)
        const raw = isEntered ? this.#rawAt(index, row, column) : cells[column.fileColumn]
        const text = this.#ownerWork.given(column.path, raw)?.name ?? evidenceText(raw, column)
        if (!isEntered || !apart.has(column.path)) return text
        const { settled, ask } = dateEvidence([{ text, row: number, count: 1 }], today)
        const order = settled?.order ?? ask?.suggested ?? null
        if (order === null) return text
        orders.set(column.path, (orders.get(column.path) ?? new Set()).add(order))
        return ''
      })
      // A second record without a number is none: it is not asked whether that is the one above.
      const isNameless = columns.every(({ key }, i) => key === undefined || own[i]?.trim() === '')
      if (this.#beside !== null && isNameless) continue
      rows.push({ row: number, cells: own, isBlank: false })
    }
    return { rows, orders }
  }

  // ------------------------------------------------------------------------- values in a wrong column (fix/fix-work.ts)
  #fixSource(plain: Reading): FixSource {
    const { columns, asked } = plain
    const { entry, context } = this.#context()
    // Its number may be written for a part of the number of the row.
    const lenders = new Set(Object.values(entry.standIn ?? {}))
    const open = columns.flatMap((column, i) => {
      const { path, key, rule, target, isStoodIn } = column
      const isClosed = key !== undefined || rule.type === 'party' || target.isOwner
      if (isClosed || isStoodIn === true || target.spot === null || lenders.has(path)) return []
      return [{ column, i }]
    })
    return {
      columns: open.map(({ column: { path, fileColumn, rule, target } }) => ({
        ...{ path, rule, at: fileColumn, reading: asked.doubts.readings[path] ?? UNREAD },
        field: rule.type === 'link' ? (target.spot?.field ?? null) : null,
      })),
      rows: this.#data.map(({ number, cells }, index) => ({
        ...{ index, row: number },
        cells: open.map(({ column }) => cells[column.fileColumn] ?? null),
      })),
      read: (at, raw) => {
        const one = open[at]
        return one === undefined ? { kind: 'empty' } : this.#cellOf(plain, one.column, one.i, raw)
      },
      meant: (path, text) => this.#spellings?.meant(path, text) ?? null,
      isOpen: (index, at) => this.#isTouched(index, open[at]?.column.path ?? ''),
      today: context.today,
      mapping: documentOf(this.#map(), this.#targets, this.#hasData, []),
    }
  }
  /** Texts the server is asked about before `findFixes`, of one link at a time; null: nothing is left to ask. */
  nextFixTexts(): { readonly path: string; readonly texts: readonly string[] } | null {
    const [plain, said] = [this.#readPlain(), JSON.stringify(this.#spellings?.answers() ?? [])]
    if (this.#fixedFrom?.plain !== plain || this.#fixedFrom.said !== said) {
      this.#fixes.begin(this.#fixSource(plain))
      this.#fixedFrom = { plain, said }
    }
    return this.#fixes.nextTexts()
  }
  fixTextsTold(
    path: string,
    texts: readonly string[],
    found: ResolvedCells['resolved'] | null,
  ): void {
    this.#fixes.textsTold(path, texts, found)
  }
  /** What is proposed of the file as it is. Nothing is moved before the person has gone on from it. */
  findFixes(): FixesView {
    this.#fixes.find()
    this.#move()
    return this.#fixes.view()
  }
  /** Proposals of somebody else, before `findFixes`; they pass the same check. Nothing makes any yet. */
  suggestFixes(all: readonly FixProposal[]): void {
    this.#fixes.suggest(all)
  }
  sayFix(answer: FixAnswer): FixesView {
    this.#fixes.say(answer)
    return this.#fixes.view()
  }
  goOnFromFixes(): FixesView {
    this.#fixes.goOn()
    this.#move()
    return this.#fixes.view()
  }
  fixRows(id: string, from: number, count: number): readonly FixRowView[] {
    return this.#fixes
      .list(id, from, count)
      .map(({ index, row, cells }) => ({ row, cells, key: this.#keyOf(index) }))
  }
  #move(): void {
    const moved = this.#fixes.moved()
    const nameOf = (all: MovedCells): string =>
      JSON.stringify(
        [...all].map(([index, cells]) => [
          index,
          [...cells].map(([path, one]) => [path, one.from]),
        ]),
      )
    // What was said of the comparison stands where nothing else is moved than before.
    if (nameOf(moved) === nameOf(this.#moved)) return
    this.#moved = moved
    this.#reading = null
    this.#forget()
  }

  /** Every cell of a row that has something in it; one that names several records is several of them. */
  #cells(index: number): readonly Read[] {
    const cells = this.#cellsInFile(index)
    return (
      this.#splits?.spread(cells, (one, target) => ({
        ...one,
        column: { ...one.column, path: target.path, rule: target.rule, target },
      })) ?? cells
    )
  }
  #cellsInFile(index: number): readonly Read[] {
    const reading = this.#read()
    const { columns, parts } = reading
    const row = this.#data[index]
    if (row === undefined) return []
    const own = parts.get(row.number) ?? {}
    const filled = this.#filled.get(index) ?? new Set<string>()
    const inFile = columns.flatMap((column, i): Read[] => {
      const { path } = column
      const part = own[path]
      const raw: CellValue =
        part?.isFromAbove === true ? part.text : this.#rawAt(index, row, column)
      const given = this.#ownerWork.given(path, raw)
      if (given !== null) return [ownedBy(given, column)]
      const asIs = this.#cellOf(reading, column, i, raw)
      const cell = this.#spellings?.read(path, asIs, shownText(raw)) ?? asIs
      if (cell.kind === 'empty') return filled.has(path) ? [...this.#fill(column)] : []
      const isHourDropped = hasHour(raw, column)
      const movedFrom = this.#moved.get(index)?.get(path)?.from ?? undefined
      return [
        {
          ...{ column, cell, text: shownText(raw) },
          ...(isHourDropped ? { isHourDropped } : {}),
          ...(movedFrom === undefined ? {} : { movedFrom }),
        },
      ]
    })
    if (this.#link !== null && inFile.length > 0) {
      const { id } = this.#hostOf(index)
      // Without one it is nobody else's either: the same number in two rows is never taken for one record.
      const value = id ?? `row ${String(row.number)}`
      // The file says it by the row alone.
      const text = named(this.#beside?.hostKeyOf(row.number) ?? [])
      inFile.push({ column: extra(this.#link), cell: { kind: 'value', value }, text })
    }
    const owner = this.#ownerWork.outside
    if (owner !== null) inFile.push(ownedBy(owner.company, extra(owner.target)))
    if (filled.size === 0) return inFile
    const outside = this.#targets.filter(
      ({ path }) => filled.has(path) && !columns.some((column) => column.path === path),
    )
    return [...inFile, ...outside.flatMap((target) => this.#fill(extra(target)))]
  }

  #fill(column: Mapped): readonly Read[] {
    const cell = this.#fills.get(column.path)?.cell
    if (cell === undefined) return []
    return [{ column, cell, text: cell.kind === 'lookup' ? cell.text : '' }]
  }

  // ------------------------------------------------------------------------- the comparison
  #forget(): void {
    this.#answers = []
    this.#forgetWritten()
    this.#hostless.clear()
    this.#without.clear()
    this.#hosts = []
    // What was agreed to were other records, also where they are as many.
    this.#sharing.agree(false)
    this.#leftCounts = []
    this.#keptLate.clear()
    this.#notTaken.clear()
    this.#queue = []
    this.#ticks = new Map()
    this.#before.clear()
    this.#left = null
    this.#isShown = false
    this.#fills.clear()
    this.#filled.clear()
    this.#questions.clear()
    this.#askedOf.clear()
    this.#picked.clear()
    this.#toWrite = []
    this.#opens?.forget()
    this.#ownWork.forget()
    this.#shown.clear()
    this.#already.forget()
    this.#splits?.forget()
    this.#mayBind = null
  }

  #forgetWritten(): void {
    this.#ids.clear()
    this.#heads.clear()
    this.#begun.clear()
    this.#taken.clear()
  }
  /**
   * From the first row again. What the person answered before stands, and what they ticked where the answer is the same
   * (`#recall`). `isResumed`: the upload was begun in another window.
   */
  startCompare(isResumed = false): { readonly rows: number } {
    this.#isResumed = isResumed
    // New ids as well: one may have been taken, and what is linked to them is compared again after this.
    this.#forgetWritten()
    // What the server did not take is asked about once more.
    this.#written = nothingWritten()
    if (this.#isShown) {
      const answers = this.#answers.map((answer, index) => answer ?? this.#before.get(index))
      this.#left = { answers, ticks: this.#ticks }
    }
    this.#isShown = false
    this.#before.clear()
    this.#areTicksLost = isResumed && this.#left === null
    this.#answers = Array.from({ length: this.#data.length })
    this.#leftCounts = []
    this.#keptLate.clear()
    this.#notTaken.clear()
    this.#ticks = new Map()
    // Each is asked about as the file has it, and gets the answer once more: the records may be other ones by now.
    this.#filled.clear()
    this.#picked.clear()
    this.#askedOf.clear()
    for (const { rows } of this.#questions.values()) rows.clear()
    this.#opens?.restart()
    this.#already.restart()
    if (this.#beside === null) this.#sameNumbers()
    else this.#sameSeconds()
    this.#queue = this.#answers.flatMap((answer, index) =>
      answer === undefined && !this.#hostless.has(index) && !this.#without.has(index)
        ? [index]
        : [],
    )
    return { rows: this.#queue.length }
  }

  /** Rows that cannot be found by a number, and those whose number another row has as well. */
  #sameNumbers(): void {
    const { parts, columns } = this.#read()
    const keys = columns.filter(({ key }) => key !== undefined)
    const byNumber = new Map<string, number[]>()
    const unsaid = new Set<number>()
    /** Rows that are the record of their mark, and numbers two of them have already. */
    const marked = new Map<string, number[]>()
    const twice = new Set<string>()
    this.#data.forEach((row, index) => {
      const { number } = row
      const code = this.#ownWork.refusalOf(number)
      if (code !== null) {
        this.#put(index, { is: 'own', code, paths: [] })
        if (code === 'key_twice') twice.add(this.#numberOf(index))
        const head = this.#indexes.get(this.#ownWork.headOf(number) ?? 0)
        if (head !== undefined) this.#heads.set(index, head)
        return
      }
      const keep = (): void => {
        const name = this.#numberOf(index)
        marked.set(name, [...(marked.get(name) ?? []), index])
      }
      if (this.#ownWork.isQuiet(number)) {
        keep()
        return
      }
      const own = parts.get(number) ?? {}
      const wrong = keys.filter(({ path }) => own[path]?.code !== undefined).map(({ path }) => path)
      const unread = wrong.length > 0 ? wrong : this.#wrongParts(index)
      if (unread.length > 0) {
        const code = this.#context().entry.isNumbered && wrong.length > 0 ? 'key_none' : 'key_text'
        this.#put(index, { is: 'own', code, paths: unread })
        return
      }
      if (this.#owner !== undefined && this.#ownerWork.isUnsaid(row)) {
        if (!this.#hasSeconds) {
          this.#put(index, { is: 'own', code: 'owner_empty', paths: [this.#owner] })
          return
        }
        unsaid.add(index)
      }
      // Whose a record is says who sees it: that is never written as a text.
      const firms = this.#cells(index).flatMap(({ column, cell }) =>
        column.rule.type === 'party' && cell.kind === 'problem' ? [column.path] : [],
      )
      if (firms.length > 0) {
        this.#put(index, { is: 'own', code: 'party_unknown', paths: firms })
        // Its record is still the one of its mark: a copy beside it is not written there either.
        if (this.#ownWork.keepsNumber(number)) keep()
        return
      }
      // Its mark says which record it is, whatever number another row was given.
      if (this.#ownWork.keepsNumber(number)) {
        keep()
        return
      }
      const name = this.#numberOf(index)
      const others = byNumber.get(name)
      if (others === undefined) byNumber.set(name, [index])
      else others.push(index)
    })
    for (const [name, rows] of byNumber) {
      // One without a mark is found by its number: beside a row that has it, it may be a copy of that one.
      const isAdded = rows.some((index) => !this.#ownWork.isMarked(this.#data[index]?.number ?? 0))
      const own = isAdded ? (marked.get(name) ?? []) : []
      // Another row of the same number may say whose it is.
      if (rows.every((index) => unsaid.has(index)))
        for (const index of rows)
          this.#put(index, { is: 'own', code: 'owner_empty', paths: [this.#owner ?? ''] })
      else if (isAdded && twice.has(name))
        for (const index of rows) this.#put(index, { is: 'own', code: 'key_twice', paths: [] })
      else this.#oneOf([...own, ...rows], true, own.length > 0)
    }
  }
  /** The number as the file has it, the same however it is written. */
  #numberOf(index: number): string {
    const { parts, columns } = this.#read()
    const own = parts.get(this.#data[index]?.number ?? 0) ?? {}
    return columns
      .filter(({ key }) => key !== undefined)
      .map(({ path }) => foldKey(visible(own[path]?.text ?? '')))
      .join('\t')
  }
  /** Of second records: a row without any cell of them has none, and one number in two rows is looked for in all. */
  #sameSeconds(): void {
    this.#hostless.clear()
    this.#without.clear()
    this.#hosts = this.#data.map((_, index) => this.#hostOf(index).id)
    const { parts, columns } = this.#read()
    const keys = columns.filter(({ key }) => key !== undefined).map(({ path }) => path)
    const byNumber = new Map<string, number[]>()
    this.#data.forEach(({ number }, index) => {
      if (this.#cells(index).length === 0) {
        this.#without.add(index)
        return
      }
      const own = parts.get(number)
      const wrong = keys.filter((path) => own?.[path]?.code !== undefined)
      const unread = wrong.length > 0 ? wrong : this.#wrongParts(index)
      if (own === undefined || unread.length > 0) {
        const code = own === undefined ? 'key_none' : 'key_text'
        this.#put(index, { is: 'own', code, paths: own === undefined ? keys : unread })
        return
      }
      const name = this.#numberOf(index)
      byNumber.set(name, [...(byNumber.get(name) ?? []), index])
    })
    for (const rows of byNumber.values()) {
      this.#oneOf(rows, true)
      for (const index of rows)
        if (this.#answers[index] === undefined && this.#hosts[index] === null)
          this.#hostless.add(index)
    }
  }
  #wrongParts(index: number): readonly string[] {
    return this.#cells(index).flatMap(({ column, cell }) =>
      column.key !== undefined && cell.kind === 'problem' ? [column.path] : [],
    )
  }
  /**
   * Rows of one record: the first of them where all say the same, and else none. Where each row has a second record the
   * one that says all the others say is written, and rows with two numbers are never taken for each other: a number may
   * have gone to another record since. `isHeadFirst`: none but the first is written for all.
   */
  #oneOf(rows: readonly number[], isOneNumber: boolean, isHeadFirst = false): void {
    if (rows.length < 2) return
    const said = rows.map(
      (index) =>
        new Set(
          this.#cells(index).flatMap(({ column, cell, text }) =>
            column.key !== undefined
              ? []
              : [JSON.stringify([column.path, cell.kind === 'value' ? cell.value : visible(text)])],
          ),
        ),
    )
    const isStrict = this.#hasSeconds || this.#beside !== null
    const isAll = (one: ReadonlySet<string>): boolean =>
      said.every((other) => [...other].every((cell) => one.has(cell)))
    const isSame = said.every((one) => one.size === said[0]?.size) && said.slice(0, 1).every(isAll)
    let first = isSame ? 0 : -1
    if (!isSame && this.#hasSeconds) first = said.findIndex(isAll)
    if ((isStrict && !isOneNumber) || (isHeadFirst && first > 0)) first = -1
    const head = rows[first]
    const apart = isOneNumber ? 'key_twice' : 'key_same'
    for (const index of rows) {
      if (index === head) continue
      if (head !== undefined) this.#heads.set(index, head)
      this.#put(index, {
        ...{ is: 'own', code: head === undefined ? apart : 'repeated', paths: [] },
      })
    }
  }

  // ------------------------------------------------------------------------- second records of the rows (then-work.ts)
  setSeconds(hasSeconds: boolean): void {
    this.#hasSeconds = hasSeconds
  }
  /** Nothing more is written of these rows: their upload is done. */
  endWriting(): void {
    this.#isEnded = true
  }
  #hostOf(index: number): Host {
    return this.#beside?.hostOf(this.#data[index]?.number ?? 0) ?? NO_HOST
  }
  #idOf(index: number): string {
    const id = this.#ids.get(index) ?? crypto.randomUUID()
    this.#ids.set(index, id)
    return id
  }
  hostKeyOf(row: number): readonly string[] {
    return this.#keyOf(this.#indexes.get(row) ?? -1)
  }
  /** The record of a row, once all have been compared. Asked anew each time: it hangs on what is ticked. */
  hostOf(row: number): Host {
    const index = this.#indexes.get(row)
    if (index === undefined) return NO_HOST
    const answer = this.#answers[index]
    if (answer?.is !== 'own') return this.#asHost(index)
    const head = answer.code === 'repeated' ? this.#heads.get(index) : undefined
    if (head === undefined || this.#numberOf(head) !== this.#numberOf(index)) return NO_HOST
    return this.#asHost(head)
  }
  #asHost(index: number): Host {
    const answer = this.#answers[index]
    if (answer === undefined || answer.is === 'own' || answer.is === 'refused') return NO_HOST
    // nobody knows yet which record it is
    if (answer.is === 'moved') return NO_HOST
    const isReady = this.#isHostReady(index, answer)
    if ('id' in answer) return { id: answer.id, isReady, opens: () => [] }
    const id = this.#idOf(index)
    const links = firstLinks(answer.links)
    return { id, isReady, opens: () => this.#asOpened(index, id, links) }
  }
  #asOpened(
    index: number,
    id: string,
    links: Readonly<Record<string, string>>,
  ): readonly { readonly id: string; readonly text: string }[] {
    const key = Object.fromEntries(
      this.#cells(index).flatMap(({ column: { key: part, path }, cell, text }) => {
        if (part === undefined) return []
        const own = cell.kind === 'value' ? cell.value : visible(text)
        return [[path, links[path] ?? own]]
      }),
    )
    const text = JSON.stringify({ type: this.#context().table.recordType, id, key })
    return [...(this.#opens?.opensOf(index) ?? []), { id, text }]
  }
  /**
   * Whether the record has the number and the company the row says, today or with what is written. What else differs
   * says nothing of who it is (decision 236).
   */
  #isHostReady(index: number, answer: Exclude<CompareAnswer, Answer<'refused'>>): boolean {
    if (this.#notTaken.has(index)) return false
    if (this.#begun.has(index) && !this.#taken.has(index)) return false
    const owner = this.#owner
    if (answer.is === 'moved') return false
    const isOpen = (path: string): boolean =>
      Object.hasOwn(answer.texts, path) ||
      [...answer.many, ...answer.kept].some((one) => one.path === path)
    if (owner !== undefined && isOpen(owner)) return false
    if (answer.is === 'new' || answer.is === 'binned')
      return this.#isTicked(index, this.#groupOf(answer))
    const cells = answer.is === 'differs' ? answer.cells : []
    const said = owner === undefined ? undefined : firstLinks(answer.links)[owner]
    const isOther = said !== undefined && typeof answer.party === 'string' && said !== answer.party
    if (isOther && !cells.some(({ path }) => path === owner)) return false
    if (answer.is === 'same') return true
    // The person has said of a row that it is this record: its number is not asked about then.
    const isChosen = this.#already.asFor(index) !== null
    const keys = new Set(
      this.#targets.flatMap(({ key, path }) => (key === undefined || isChosen ? [] : [path])),
    )
    const isOfIt = (path: string): boolean => path === owner || keys.has(path)
    if (answer.formerKey !== null && !isChosen && !cells.some(({ path }) => keys.has(path)))
      return false
    if (answer.locked.some(isOfIt)) return false
    const group = this.#groupOf(answer)
    return cells
      .filter(({ path }) => isOfIt(path))
      .every(
        (cell) =>
          cell.next !== null && 'value' in cell.next && this.#isCellTicked(index, group, cell),
      )
  }
  #isWaiting(index: number): boolean {
    if (this.#hostless.has(index)) return true
    const answer = this.#answers[index]
    if (this.#beside === null || answer === undefined) return false
    const group = this.#groupOf(answer)
    return group !== 'refused' && group !== 'repeated' && !this.#hostOf(index).isReady
  }
  waitingRows(from: number, count: number): readonly WaitingRow[] {
    return this.#data
      .flatMap(({ number }, index) => (this.#isWaiting(index) ? [{ number, index }] : []))
      .slice(from, from + count)
      .map(({ number, index }) => ({
        ...{ row: number, key: this.#keyOf(index) },
        hostKey: this.#beside?.hostKeyOf(number) ?? [],
      }))
  }
  /** The records of the rows may be other ones by now: only what is linked to another one is asked about again. */
  followHosts(): { readonly rows: number } {
    const now = this.#data.map((_, index) => this.#hostOf(index).id)
    const [was, old] = [this.#hosts, this.#answers]
    if (now.every((id, index) => id === was[index])) return { rows: 0 }
    const isSaid = old.map((_, index) => this.#already.asFor(index) !== null)
    this.startCompare(this.#isResumed)
    this.#queue = this.#queue.filter((index) => {
      const answer = old[index]
      const isOpen = answer?.is === 'new' && answer.similar.length > 0
      if (answer === undefined || answer.is === 'own' || isOpen || isSaid[index] === true)
        return true
      if (now[index] !== was[index]) return true
      this.#question(index, answer)
      this.#put(index, answer)
      return false
    })
    return { rows: this.#queue.length }
  }

  /** The text of the next CompareRequest; null: every row was asked about. `most`: rows. */
  nextCompare(runId: string | null, most: number): NextRequest | null {
    const { entry } = this.#context()
    const standIn = standInAsked(entry, this.#standIns)
    const rows: string[] = []
    const sent: number[] = []
    const opens = new Map<string, string>()
    let [bytes, values] = [FRAME_BYTES, 0]
    for (const index of this.#queue) {
      if (sent.length >= Math.min(most, MOST.records)) break
      const cells: Record<string, unknown> = {}
      const number = this.#data[index]?.number ?? 0
      for (const { column, cell, text } of this.#cells(index)) {
        const { path } = column
        if (this.#ownWork.isCut(number, path)) continue
        if (cell.kind === 'lookup') {
          const company =
            column.rule.type === 'party' ? this.#companies.idFor(visible(cell.text)) : undefined
          const picked = this.#picked.get(index)?.get(path)
          const id = picked ?? company ?? this.#opens?.idFor(index, path)
          cells[path] =
            id !== undefined
              ? { value: id }
              : {
                  ref: cell.text,
                  ...(isOpenList(column.target) ? this.#partsPicked(index, path) : {}),
                }
        } else if (cell.kind === 'value') cells[path] = { value: cell.value }
        else {
          const own = textOfCell(cell, text, column.target)
          if (own !== null) cells[path] = { text: own }
        }
      }
      const as = this.#already.asFor(index)
      const said = cellsAsked(cells, standIn)
      const row = JSON.stringify({
        ...{ row: number, as, cells: said },
        own: this.#ownWork.sentWith(number, new Set(Object.keys(said))),
      })
      const named = [...(this.#opens?.opensOf(index) ?? []), ...this.#hostOf(index).opens()]
      const own = named.filter(({ id }) => !opens.has(id))
      const size = [row, ...own.map(({ text }) => text)].reduce(
        (sum, text) => sum + encoder.encode(text).length + 1,
        0,
      )
      const count = Object.keys(cells).length
      if (sent.length > 0 && (bytes + size > MOST.bytes || values + count > MOST.values)) break
      bytes += size
      values += count
      for (const { id, text } of own) opens.set(id, text)
      rows.push(row)
      sent.push(index)
    }
    if (sent.length === 0) return null
    this.#sent = sent
    const head = JSON.stringify({
      ...{ importId: entry.id, runId, proposes: true, standIn },
      fileSource: this.#ownWork.source ?? undefined,
    })
    const lists = `"opens":[${[...opens.values()].join(',')}],"rows":[${rows.join(',')}]`
    return { text: `${head.slice(0, -1)},${lists}}`, rows: sent.length }
  }

  /** What was chosen for parts of a cell that names several. */
  #partsPicked(
    index: number,
    path: string,
  ): { readonly chosen?: Readonly<Record<string, string>> } {
    const own = [...(this.#picked.get(index) ?? [])].flatMap(([name, id]) =>
      pathOfAsked(name) === path ? [[name.slice(path.length + 1), id] as const] : [],
    )
    return own.length === 0 ? {} : { chosen: Object.fromEntries(own) }
  }
  #target(path: string): ImportTarget | undefined {
    return this.#targets.find((one) => one.path === path)
  }
  #textIn(index: number, path: string): string {
    return visible(this.#cells(index).find(({ column }) => column.path === path)?.text ?? '')
  }

  // ------------------------------------------------------------------------- what is not in the program (open-work.ts)
  /** Asked when every row has its answer. */
  findOpens(): { readonly isNews: boolean } {
    const isUsed = this.#opens?.isUsed === true
    return (isUsed ? this.#opens?.collect(this.#namedRows()) : undefined) ?? { isNews: false }
  }
  *#namedRows(): Iterable<NamedRow> {
    const day = this.#context().entry.open?.day ?? null
    for (const [index, now] of this.#answers.entries()) {
      // A row that is said to be a record names what it named before: that says nothing new about what is opened.
      const answer = this.#already.asked(index) ?? now
      if (answer === undefined || answer.is === 'own') continue
      if (answer.is === 'refused' && answer.code !== 'key_text' && answer.code !== 'required')
        continue
      const number = this.#data[index]?.number ?? 0
      // What a row with another number stands on may be opened with it, and takes its values from all of the row: also
      // where the person has yet to say what it is, and where of its record only what was touched is told.
      const isShown =
        answer.is === 'moved' ||
        (this.#shown.has(index) && (answer.is === 'differs' || answer.is === 'same'))
      const cells = isShown ? this.#cells(index) : this.#cellsMeant(index, answer)
      const on = cells.find(({ column }) => column.path === day)?.cell
      const untouched = cells.flatMap(({ column: { path } }) =>
        isShown && !this.#isTouched(index, path) && this.#opens?.idFor(index, path) === undefined
          ? [path]
          : [],
      )
      yield {
        ...{ index, number },
        links: { ...(isShown ? this.#shown.get(index) : {}), ...firstLinks(answer.links) },
        isWaiting: cells.some(
          ({ column, cell }) =>
            column.rule.type === 'party' &&
            cell.kind === 'lookup' &&
            this.#companies.isWaiting(visible(cell.text)),
        ),
        texts: new Map(
          cells.flatMap(({ column, cell }) =>
            cell.kind === 'lookup' ? [[column.path, visible(cell.text)] as const] : [],
          ),
        ),
        settled: new Set([
          ...answer.many.map(({ path }) => path),
          // What keeps a record its number is not in the way of another one.
          ...(answer.is === 'moved' ? [] : answer.kept.map(({ path }) => path)),
          ...(answer.is === 'differs' ? answer.locked : []),
          ...untouched,
        ]),
        day: on?.kind === 'value' && typeof on.value === 'string' ? on.value : null,
      }
    }
  }
  /** The text of the next OpensRequest; null: all that is new was asked about. */
  nextOpens(most: number): NextRequest | null {
    const next = this.#opens?.nextRequest(most) ?? null
    if (next === null) return null
    const importId = JSON.stringify(this.#context().entry.id)
    return { text: `{"importId":${importId},"opens":${next.text}}`, rows: next.rows }
  }
  opensTold(answer: OpensAnswer): void {
    this.#opens?.told(answer)
  }
  openView(): BeforeView {
    const opens = this.#opens?.view() ?? { types: [], others: [], isReady: true }
    return { ...opens, companies: this.#companies.view(), splits: this.#splits?.view() ?? [] }
  }
  openRows(path: string, part: OpenPart, from: number, count: number): readonly OpenRowView[] {
    return this.#opens?.list(path, part, from, count) ?? []
  }
  sayOpen(id: string, said: OpenSaid): BeforeView {
    this.#opens?.say(id, said)
    return this.openView()
  }
  chooseOpenCompany(id: string, company: string): BeforeView {
    this.#opens?.chooseCompany(id, company)
    return this.openView()
  }
  tickOpens(path: string, isTicked: boolean): BeforeView {
    this.#opens?.tickAll(path, isTicked)
    return this.openView()
  }
  fillOpens(type: string, field: string, text: string): BeforeView {
    this.#opens?.fill(type, field, text)
    return this.openView()
  }
  // ------------------------------------------------------------------------- cells that name several (split-work.ts)
  /** Asked when every row has its answer, before all else: so many rows are asked about once more. */
  findSplits(): { readonly rows: number; readonly isNews: boolean } {
    const { rows = [], isNews = false } = this.#splits?.collect([...this.#splitRows()]) ?? {}
    return { rows: this.#resplit(rows), isNews }
  }
  *#splitRows(): Iterable<SplitRow> {
    for (const [index, answer] of this.#answers.entries()) {
      if (answer === undefined || answer.is === 'own') continue
      const isFound = (path: string): boolean =>
        answer.links[path] !== undefined || answer.many.some((one) => one.path === path)
      const cells = this.#cellsMeant(index, answer, this.#cellsInFile(index)).filter(
        ({ column }) => column.target.spot?.slot != null,
      )
      if (cells.length > 0) yield { index, cells, isFound }
    }
  }
  saySplit(id: string, said: SplitSaid): { readonly rows: number } {
    return { rows: this.#resplit(this.#splits?.say(id, said) ?? []) }
  }
  #resplit(indexes: readonly number[]): number {
    const rows = new Set(indexes)
    for (const index of rows) {
      this.#opens?.release(index)
      this.#picked.delete(index)
    }
    if (rows.size > 0) this.#again((_, index) => rows.has(index))
    return rows.size
  }

  // ------------------------------------------------------------------------- companies (company-work.ts)
  #noCompanies(): CompanyWork {
    return new CompanyWork((asked) => this.#memory.chosen(asked))
  }
  findCompanies(): CompaniesFound {
    return this.#companies.collect(this.#companyRows())
  }
  *#companyRows(): Iterable<CompanyRow> {
    for (const [index, answer] of this.#answers.entries()) {
      if (answer === undefined || answer.is === 'own') continue
      const texts = this.#cellsMeant(index, answer).flatMap(({ column, cell }) =>
        cell.kind === 'lookup' &&
        column.rule.type === 'party' &&
        !answer.many.some(({ path }) => path === column.path)
          ? [[column.path, visible(cell.text)] as const]
          : [],
      )
      if (texts.length > 0) yield { index, texts: new Map(texts), links: firstLinks(answer.links) }
    }
  }
  companiesTold(parties: readonly Party[] | null): boolean {
    return this.#companies.told(parties)
  }
  sayCompany(id: string, said: CompanySaid | null): BeforeView {
    this.#companies.say(id, said)
    return this.openView()
  }
  /** The person goes on from the page: what is suggested there of the cells is said with it. */
  goOnFromOpens(): { readonly open: readonly CompanyToOpen[]; readonly isChanged: boolean } {
    this.#splits?.confirm()
    return this.#companies.goOn()
  }
  companyOpened(id: string, company: string): void {
    this.#companies.opened(id, company)
  }
  companyRefused(id: string, code: ErrorCode): void {
    this.#companies.refused(id, code)
  }
  /** Of the companies that were opened: whether one is there for nothing that is written, and which ones are needed. */
  companiesNeeded(): CompaniesNeeded {
    const used = new Set(this.#opens?.values())
    for (const [index, answer] of this.#answers.entries()) {
      if (answer === undefined || answer.is === 'own') continue
      for (const { column, cell } of this.#cells(index)) {
        const { path, rule } = column
        if (rule.type !== 'party' || cell.kind !== 'lookup' || !this.#isWritten(index, path))
          continue
        const id = firstLinks(answer.links)[path] ?? this.#picked.get(index)?.get(path)
        if (id !== undefined) used.add(id)
      }
    }
    return this.#companies.needed(used)
  }
  /** The upload they were opened under is undone, and with it they are closed. */
  companiesClosed(): void {
    this.#companies.closed()
  }

  /** What was said of them goes into the comparison: so many rows are asked about once more. */
  applyOpens(): { readonly rows: number } {
    const rows = new Set(this.#opens?.apply() ?? [])
    this.#again((_, index) => rows.has(index))
    return { rows: rows.size }
  }

  /** What the server said of the rows sent last. */
  compared(answers: readonly CompareAnswer[]): void {
    const isOwn = this.#sent.every((index, i) => answers[i]?.row === this.#data[index]?.number)
    if (answers.length !== this.#sent.length || !isOwn)
      throw new Error('the answer is about other rows')
    this.#queue = this.#queue.slice(this.#sent.length)
    this.#sent.forEach((index, i) => {
      const answer = answers[i]
      if (answer === undefined) return
      // Its record is there, or it is nobody's business: nobody has touched it.
      if (this.#ownWork.isQuiet(answer.row) && answer.is !== 'same') return
      if (answer.is === 'moved') this.#shown.set(index, firstLinks(answer.links))
      this.#ownWork.meet(answer)
      const judged = this.#judged(index, answer)
      // Whose it is can still be chosen, though without that nothing of the row is written.
      const asked = judged.is === 'own' && judged.code === 'party_many' ? answer : judged
      const isOutdated = this.#question(index, asked)
      const isNews = this.#isAnswered(index, asked) || isOutdated
      if (isNews || this.#already.hear(index, judged)) this.#queue.push(index)
      else this.#put(index, this.#ownWork.heard(answer.row, judged))
    })
    this.#sent = []
  }
  #groupOf(answer: RowAnswer): Group {
    return groupOf(answer, this.#link?.path ?? this.#owner)
  }
  /** Companies of which it has to be known whether everybody sees what is theirs, before `settle`. */
  ownersToAsk(): { readonly field: string; readonly ids: readonly string[] } | null {
    const owner = this.#targets.find(({ isShared }) => isShared)
    if (owner?.spot == null) return null
    const ids = this.#sharing.toAsk(this.#answers, owner.path)
    return ids.length === 0 ? null : { field: owner.spot.field, ids }
  }
  ownersTold(asked: readonly string[], shared: readonly string[]): void {
    this.#sharing.told(asked, shared)
  }
  agreeSharing(isYes: boolean): ComparedView {
    this.#sharing.agree(isYes)
    return this.view()
  }
  #sharingView(): SharingView | null {
    const owner = this.#targets.find(({ isShared }) => isShared)?.path
    if (owner === undefined) return null
    const written = this.#answers.flatMap((answer, index) =>
      answer !== undefined && this.#isWritten(index, owner) ? [{ index, answer }] : [],
    )
    return this.#sharing.view(written, owner)
  }
  /** Whose the row will be; null: that is not known, or it hangs on what is ticked. Undefined: nobody's. */
  #companyOf(answer: Exclude<CompareAnswer, Answer<'refused'>>): string | null | undefined {
    const owner = this.#owner
    const isMoved = answer.is === 'differs' && answer.cells.some(({ path }) => path === owner)
    return isMoved ? null : answer.party
  }
  /**
   * What the row is asked is worked out from every answer anew. True: something was chosen in it for another company
   * than it is of by now, so that the choice is gone and the row has to be asked about once more.
   */
  #question(index: number, answer: RowAnswer): boolean {
    const asked = this.#askedOf.get(index) ?? new Map<string, Question>()
    this.#askedOf.set(index, asked)
    const picked = this.#picked.get(index)
    const drop = (name: string): void => {
      asked.get(name)?.rows.delete(index)
      asked.delete(name)
    }
    for (const name of [...asked.keys()]) if (picked?.has(name) !== true) drop(name)
    // Nothing of the row is written: it is asked when it can be, as when a field it needs is filled in.
    if (answer.is === 'own' || answer.is === 'refused' || answer.is === 'moved') return false
    const [owner, company] = [this.#owner, this.#companyOf(answer)]
    const of = (path: string): string => (path === owner ? '' : (company ?? ''))
    let isOutdated = false
    for (const [name, one] of [...asked]) {
      if (one.of === of(one.path)) continue
      picked?.delete(name)
      drop(name)
      isOutdated = true
    }
    const isInFile = owner !== undefined && answer.links[owner] === company
    for (const { path, text, ids } of answer.many) {
      const isUnsettled = path !== owner && company === null
      const key = JSON.stringify([
        ...[path, foldKey(visible(text)), of(path), isUnsettled, ids.toSorted()],
      ])
      let one = this.#questions.get(key)
      if (one === undefined) {
        const own = isInFile ? this.#cells(index).find(({ column }) => column.path === owner) : null
        const chosen = isUnsettled ? null : this.#memory.chosen({ path, text, ids, of: of(path) })
        one = {
          ...{ key, path, text, ids, isUnsettled, of: of(path), rows: new Set(), chosen },
          companyText: own == null ? null : visible(own.text),
        }
        this.#questions.set(key, one)
      }
      one.rows.add(index)
      asked.set(askedName(this.#target(path), path, text), one)
    }
    return isOutdated
  }
  /** Whether what the server asks of the row was answered already: then it is asked about with that. */
  #isAnswered(index: number, answer: RowAnswer): boolean {
    if (answer.is === 'own' || answer.is === 'moved') return false
    let isNews = false
    const asked = this.#askedOf.get(index)
    // One link at a time, first what the others hang on: with it they may be other records. Of a list all its parts.
    const picked = new Map(this.#picked.get(index))
    let first: string | null = null
    for (const { path, text } of answer.many) {
      const name = askedName(this.#target(path), path, text)
      const { chosen = null } = asked?.get(name) ?? {}
      if (chosen === null || picked.get(name) === chosen || (first ?? path) !== path) continue
      picked.set(name, chosen)
      first = path
      isNews = true
    }
    if (first !== null) this.#picked.set(index, picked)
    const filled = this.#filled.get(index) ?? new Set<string>()
    for (const path of requiredIn(answer)) {
      if (!this.#fills.has(path) || filled.has(path)) continue
      this.#filled.set(index, filled.add(path))
      isNews = true
    }
    return isNews
  }
  /**
   * A new record that would be without a field it needs, because what the file has there is not written; or that nobody
   * would know whose it is, because the company in the file fits several.
   */
  #judged(index: number, answer: CompareAnswer): RowAnswer {
    const isNew = answer.is === 'new' || answer.is === 'binned'
    const isEmpty = answer.is === 'refused' && answer.code === 'required'
    if (!isNew && !isEmpty) return answer
    const firms = answer.many.flatMap(({ path }) =>
      this.#targets.some((one) => one.path === path && one.rule.type === 'party') ? [path] : [],
    )
    if (isNew && firms.length > 0) return { is: 'own', code: 'party_many', paths: firms }
    const lost = new Set([
      ...answer.kept.map(({ path }) => path),
      ...this.#cells(index).flatMap(({ column, cell, text }) =>
        cell.kind === 'problem' && textOfCell(cell, text, column.target) === null
          ? [column.path]
          : [],
      ),
      // What may be written as a text fills its field.
      ...[...Object.keys(answer.texts), ...answer.many.map(({ path }) => path)].filter(
        (path) => !this.#targets.some((one) => one.path === path && mayStandAsText(one)),
      ),
    ])
    const paths = this.#targets
      .filter(({ path, rule, key }) => (rule.required || key !== undefined) && lost.has(path))
      .map(({ path }) => path)
    return paths.length === 0 ? answer : { is: 'own', code: 'validation_failed', paths }
  }

  /** Two rows may be written in two ways and find one record. Asked when every row has its answer. */
  settle(): ComparedView {
    const byRecord = new Map<string, number[]>()
    this.#answers.forEach((answer, index) => {
      if (answer === undefined || answer.is === 'own' || answer.is === 'refused') return
      // Which record it is the person has yet to say.
      if (answer.is === 'moved') return
      const name = 'id' in answer ? answer.id : this.#newName(index, firstLinks(answer.links))
      const others = byRecord.get(name)
      if (others === undefined) byRecord.set(name, [index])
      else others.push(index)
    })
    for (const rows of byRecord.values()) this.#oneOf(rows, false)
    this.#already.settled(
      this.#answers.flatMap((answer, index) =>
        answer !== undefined && 'id' in answer && answer.is !== 'moved'
          ? [[index, answer.id] as const]
          : [],
      ),
    )
    this.#ownWork.findMixed(
      this.#data.map(({ number }, index) => [number, this.#answers[index]] as const),
    )
    for (const [index, old] of this.#before) {
      this.#leaveTicks(index, old)
      this.#leaveClears(index, old)
    }
    this.#isRecalling = true
    this.#recall()
    this.#isRecalling = false
    this.#before.clear()
    this.#isShown = true
    return this.view()
  }
  /** What was ticked while it was no other company's says nothing of it now, nor the other way round. */
  #leaveTicks(index: number, old: RowAnswer): boolean {
    const answer = this.#answers[index]
    if (answer === undefined) return false
    const isCrossed =
      (this.#groupOf(answer) === 'elsewhere') !== (this.#groupOf(old) === 'elsewhere')
    if (isCrossed)
      for (const path of ['', ...this.#targets.map((target) => target.path)])
        this.#ticks.delete(tickName(String(index), path))
    return isCrossed
  }
  /**
   * A deleted value is ticked as the person saw it: one that is another by now, or of another record, is not; nor one
   * that has its tick with other cells by now, which may have been ticked without it.
   */
  #leaveClears(index: number, old: RowAnswer): void {
    const answer = this.#answers[index]
    if (answer?.is !== 'differs') return
    const before = old.is === 'differs' && old.id === answer.id ? old : null
    for (const cell of cleared(answer)) {
      const { paths } = this.#unitOf(answer, cell.path)
      const was =
        before === null ? undefined : cleared(before).find((one) => one.path === cell.path)
      const isAsSeen =
        before !== null &&
        was !== undefined &&
        isSameChange(was, cell) &&
        paths.join() === this.#unitOf(before, cell.path).paths.join()
      if (isAsSeen) continue
      for (const path of paths) this.#ticks.delete(tickName(String(index), path))
    }
  }
  /**
   * What was ticked, and what was not, in the comparison before this one: of whole groups and columns as well, which
   * hold for what is answered later too. A cell that somebody has changed since comes unticked: the person has not seen
   * what would be written over.
   */
  #recall(): void {
    const left = this.#left
    this.#left = null
    if (left === null) return
    this.#ticks = new Map(left.ticks)
    this.#answers.forEach((answer, index) => {
      const old = left.answers[index]
      if (answer === undefined || old === undefined) return
      if (this.#leaveTicks(index, old)) return
      const [group, oldGroup] = [this.#groupOf(answer), this.#groupOf(old)]
      // Of what may be there already the answers say it, not the ticks.
      if (!canBeTicked(group) || group === 'similar') return
      const say = (cell: ChangedCell | undefined, ofIt: (isTicked: boolean) => boolean): void => {
        const isTicked =
          cell === undefined ? this.#isTicked(index, group) : this.#isCellTicked(index, group, cell)
        const next = ofIt(isTicked)
        if (next === isTicked) return
        this.#turn += 1
        this.#ticks.set(tickName(String(index), cell?.path), { isTicked: next, turn: this.#turn })
      }
      // Nothing of it could be ticked: it is new to the person, and only a group or a column they unticked counts.
      const isNews = (cell?: ChangedCell): void => {
        say(cell, (isTicked) => isTicked && this.#atFirst(group, cell))
      }
      const wasClosed = !canBeTicked(oldGroup) && oldGroup !== 'same'
      if (answer.is !== 'differs') {
        if (wasClosed) isNews()
        else
          say(
            undefined,
            () =>
              group === oldGroup &&
              (this.#said(index, group, [], left.ticks) ?? this.#atFirst(group)),
          )
        return
      }
      const before = old.is === 'differs' && old.id === answer.id ? old : null
      const cells = before === null ? [] : tickable(before)
      // A value that would be deleted is never ticked as news: the person has not said so of it.
      const isNewsOf = (cell: TickCell): boolean =>
        cell.clears !== true &&
        (wasClosed || (wasTold(old, cell.path) && cells.every(({ path }) => path !== cell.path)))
      const wasTicked = (cell: TickCell): boolean => {
        const was = cells.find(({ path }) => path === cell.path)
        return (
          was !== undefined &&
          before !== null &&
          isSameChange(was, cell) &&
          this.#isCellTicked(index, oldGroup, was, left.ticks, before)
        )
      }
      // What has one tick is ticked when nothing in it was left out.
      for (const cell of tickable(answer)) {
        const { cells: unit } = this.#unitOf(answer, cell.path)
        if (unit[0]?.path !== cell.path) continue
        if (unit.every(isNewsOf)) isNews(cell)
        else say(cell, () => unit.every((one) => isNewsOf(one) || wasTicked(one)))
      }
    })
  }
  #newName(index: number, links: Readonly<Record<string, string>>): string {
    const texts = this.#cells(index).flatMap(({ column: { key, path, rule }, cell, text }) => {
      const own = rule.type === 'party' && cell.kind === 'value' ? cell.value : null
      const id = typeof own === 'string' ? own : undefined
      return key === undefined ? [] : [`${path} ${links[path] ?? id ?? foldKey(visible(text))}`]
    })
    return `new ${texts.join('\t')}`
  }

  view(): ComparedView {
    const groups = Object.fromEntries(
      GROUPS.map((group) => [group, { count: 0, ticked: 0, held: 0 }]),
    ) as Record<Group, { count: number; ticked: number; held: number }>
    const changes = new Map<
      string,
      { group: DifferentGroup; path: string; count: number; empty: number; ticked: number }
    >()
    let [since, drops, toClear] = [0, 0, 0]
    const clears = { count: 0, together: 0, ticked: 0 }
    const clearedPaths = new Set<string>()
    const required = new Map<string, number>()
    const needs = (path: string): unknown => required.set(path, (required.get(path) ?? 0) + 1)
    const companies = new Set<string>()
    const owner = this.#owner
    let [left, red, waiting] = [0, 0, 0]
    let [atOnce, onlyAsked, toAsk, toTakeBack] = [0, 0, 0, 0]
    let [withdraws, stands, waits] = [0, 0, 0]
    const refused: Refused[] = []
    const moved = { renumber: 0, open: 0 }
    this.#answers.forEach((answer, index) => {
      if (this.#isWaiting(index)) {
        waiting += 1
        return
      }
      if (answer === undefined) return
      const group = this.#groupOf(answer)
      if (this.#isHidden(index, group)) return
      if (group === 'renumbered' && canRenumber(answer)) moved.renumber += 1
      if (group === 'copied' && answer.is === 'moved' && answer.canOpen) moved.open += 1
      const isTicked = this.#isTicked(index, group)
      groups[group].count += 1
      if (isTicked) groups[group].ticked += 1
      if (this.#isHeld(index)) groups[group].held += 1
      left += this.#leftCount(index)
      red += Object.keys(this.#redOf(index)).length
      const wrong = group === 'refused' ? refusedOf(answer) : null
      if (wrong !== null) refused.push(wrong)
      if (answer.is === 'differs') {
        stands += answer.stands?.length ?? 0
        waits += answer.waits?.length ?? 0
        const back = this.#backOf(answer)
        withdraws += back.length
        toTakeBack += back.filter(({ path }) => this.#isPathTicked(index, answer, path)).length
        if (isTicked && !this.#writesNow(index, answer)) onlyAsked += 1
        for (const cell of cleared(answer)) {
          const isOn = this.#isCellTicked(index, group, cell)
          clears.count += 1
          clearedPaths.add(cell.path)
          if (this.#goesWithAll(index, answer, cell.path)) {
            clears.together += 1
            if (isOn) clears.ticked += 1
          }
          if (isOn && cell.approval === null) toClear += 1
          else if (isOn) toAsk += 1
        }
      }
      if (
        answer.is === 'differs' &&
        (group === 'differs' || group === 'former' || group === 'elsewhere' || group === 'lost')
      ) {
        const all = writable(answer.cells)
        if (group === 'differs' && all.some(({ approval }) => approval === null)) atOnce += 1
        for (const cell of all) {
          const isAsked = cell.approval !== null
          if (isAsked && this.#isCellTicked(index, group, cell)) toAsk += 1
          if (isAlone(cell)) {
            if (cell.changedSince) since += 1
            else drops += 1
            continue
          }
          const { path } = cell
          if (this.#isMixed(index, path)) continue
          const part = group === 'differs' && isAsked ? 'approval' : group
          const name = tickName(part, path)
          const one = changes.get(name) ?? { group: part, path, count: 0, empty: 0, ticked: 0 }
          one.count += 1
          if (cell.wasEmpty) one.empty += 1
          if (this.#isCellTicked(index, group, cell)) one.ticked += 1
          changes.set(name, one)
        }
      }
      for (const path of this.#filled.get(index) ?? []) needs(path)
      if (answer.is === 'own') return
      for (const path of requiredIn(answer))
        if (this.#filled.get(index)?.has(path) !== true) needs(path)
      companies.add(
        (answer.is === 'refused' ? firstLinks(answer.links)[owner ?? ''] : answer.party) ?? '',
      )
    })
    const asked = [...this.#questions.values()].filter(({ rows }) => rows.size > 0)
    this.#keepUsed()
    const openings = this.#opens?.counts() ?? []
    const toSend = [
      ...GROUPS.map((group) => groups[group].ticked),
      ...openings.map(({ count }) => count),
    ].reduce((sum, count) => sum + count, 0)
    return {
      ...{ own: this.#ownWork.sum(), moved, notCopied: this.#notCopied() },
      ...{ already: this.#already.view(), bound: this.#bound() },
      ...{ groups, since, drops, left, red, refusals: sumsOf(refused) },
      clears: {
        ...clears,
        wiped: this.#ownWork.wiped().filter((path) => clearedPaths.has(path)),
      },
      many: asked.map(({ key, path, text, ids, rows, chosen, isUnsettled, of, companyText }) => ({
        ...{ key, path, text, ids, chosen, isUnsettled, count: rows.size },
        company:
          isUnsettled || path === owner || of === '' || companies.size < 2
            ? null
            : { id: of, text: companyText },
      })),
      changes: [...changes.values()],
      ...(this.#beside === null ? {} : { waiting }),
      // One value for all would be the wrong one for most of the second records.
      required: (this.#beside === null ? this.#targets : []).flatMap(({ path }) => {
        const count = required.get(path)
        return count === undefined
          ? []
          : [{ path, count, given: this.#fills.get(path)?.text ?? null }]
      }),
      ...{ openings, sharing: this.#sharingView() },
      ...{ toSend, toWrite: toSend - onlyAsked, toAsk, toTakeBack, toClear },
      ...{ atOnce, withdraws, stands, waits },
      ticksLost: this.#areTicksLost,
    }
  }

  /** What is written into the empty cells of `path` in new rows. False: the field does not take it. */
  fillRequired(path: string, text: string): boolean {
    const { columns, asked } = this.#read()
    const target = this.#targets.find((one) => one.path === path)
    if (target === undefined) return false
    const column = columns.find((one) => one.path === path) ?? extra(target)
    const reading = asked.doubts.readings[path] ?? UNREAD
    const cell = readPasted(text, column, reading, { nothing: null }, this.#context().context)
    if (cell.kind !== 'value' && cell.kind !== 'lookup') return false
    this.#fills.set(path, { cell, text })
    this.#again((answer, index) => {
      const isAsked =
        requiredIn(answer).includes(path) || this.#filled.get(index)?.has(path) === true
      if (!isAsked) return false
      this.#filled.set(index, new Set([...(this.#filled.get(index) ?? []), path]))
      // With another value there may be other records to choose from.
      this.#picked.delete(index)
      return true
    })
    return true
  }
  /** Which of several records a text means, in the rows the question is about (`ManyAsked.key`). */
  choose(key: string, id: string): void {
    const one = this.#questions.get(key)
    if (one?.ids.includes(id) !== true || one.isUnsettled) return
    one.chosen = id
    // The other links of the row may be other ones with it: they are found, and asked about, once more. The other parts
    // of the same cell stay as they were chosen.
    for (const index of one.rows) {
      const names = [...(this.#askedOf.get(index) ?? [])].filter(([, asked]) => asked === one)
      const beside = [...(this.#picked.get(index) ?? [])].filter(
        ([name]) => pathOfAsked(name) === one.path,
      )
      this.#picked.set(index, new Map([...beside, ...names.map(([name]) => [name, id] as const)]))
    }
    this.#again((_, index) => one.rows.has(index))
  }
  /** These rows are asked about once more; the others keep their answers. */
  #again(isMeant: (answer: RowAnswer, index: number) => boolean): void {
    this.#answers.forEach((answer, index) => {
      if (answer === undefined || !isMeant(answer, index)) return
      if (!this.#before.has(index)) this.#before.set(index, answer)
      this.#put(index, undefined)
      this.#queue.push(index)
    })
  }

  // ------------------------------------------------------------------------- what is ticked
  tick(part: TickedPart, isTicked: boolean): ComparedView {
    this.#turn += 1
    for (const name of this.#namesOf(part)) this.#ticks.set(name, { isTicked, turn: this.#turn })
    return this.view()
  }
  /** Another company's are ticked one by one also where all are: none that comes later is ticked along. */
  #namesOf(part: TickedPart): readonly string[] {
    if ('index' in part) {
      const answer = this.#answers[part.index]
      // A second record that is another one's is written as a whole or not at all.
      const isWhole =
        this.#link !== null && answer !== undefined && this.#groupOf(answer) === 'elsewhere'
      return [tickName(String(part.index), isWhole ? undefined : part.path)]
    }
    // Nor is a value deleted that the person has not seen: one that is answered later is not ticked along.
    if (part.group === 'clears')
      return this.#answers.flatMap((answer, index) =>
        answer?.is !== 'differs' || this.#isWaiting(index)
          ? []
          : cleared(answer).flatMap(({ path }) =>
              this.#goesWithAll(index, answer, path) ? [tickName(String(index), path)] : [],
            ),
      )
    if (part.group !== 'elsewhere') return [tickName(part.group, part.path)]
    return this.#answers.flatMap((answer, index) =>
      answer?.is !== 'differs' || this.#groupOf(answer) !== 'elsewhere'
        ? []
        : tickable(answer).flatMap((cell) =>
            // Nor what has one tick with a value that would be deleted.
            isAlone(cell) || this.#unitOf(answer, cell.path).cells.some(({ clears }) => clears)
              ? []
              : [tickName(String(index), cell.path)],
          ),
    )
  }
  #unitOf(answer: Answer<'differs'>, path: string): Unit {
    return unitOf(answer, path, this.#together.get(path))
  }
  /** Whether the box of all deleted values stands for this one: nothing it is ticked with is asked about by itself. */
  #goesWithAll(index: number, answer: Answer<'differs'>, path: string): boolean {
    return this.#unitOf(answer, path).cells.every((one) =>
      one.clears === true
        ? !one.changedSince && !this.#ownWork.isMixedColumn(one.path)
        : !isAlone(one) && !this.#isMixed(index, one.path),
    )
  }
  /** What is taken back with something the row sends; where it sends nothing, nothing is. */
  #backOf(answer: Answer<'differs'>): NonNullable<Answer<'differs'>['withdraws']> {
    const { withdraws = [] } = answer
    return withdraws.filter(({ path }) => this.#unitOf(answer, path).cells.length > 0)
  }
  #isPathTicked(index: number, answer: Answer<'differs'>, path: string): boolean {
    const [cell] = this.#unitOf(answer, path).cells
    return cell !== undefined && this.#isCellTicked(index, this.#groupOf(answer), cell)
  }
  /** Whether the record gets a value without anybody's yes. */
  #writesNow(index: number, answer: Answer<'differs'>): boolean {
    const group = this.#groupOf(answer)
    return [...writable(answer.cells), ...cleared(answer)].some(
      (cell) => cell.approval === null && this.#isCellTicked(index, group, cell),
    )
  }
  #said(
    index: number,
    group: Group | Kind | null,
    paths: readonly string[] = [],
    ticks: Ticks = this.#ticks,
  ): boolean | undefined {
    return this.#lastOf(
      [String(index), ...(group === null ? [] : [group])].flatMap((of) => [
        tickName(of),
        ...paths.map((path) => tickName(of, path)),
      ]),
      ticks,
    )
  }
  #lastOf(names: readonly string[], ticks: Ticks): boolean | undefined {
    return names
      .flatMap((name) => ticks.get(name) ?? [])
      .reduce<{ isTicked?: boolean; turn: number }>(
        (last, one) => (one.turn > last.turn ? one : last),
        { turn: 0 },
      ).isTicked
  }
  /**
   * Of an upload begun in another window the person has to look at what differs once more, and where the program gives
   * the number, the same one in the file may be of another record (decision 0034 §3, 230).
   */
  get #mustBeLookedAt(): boolean {
    return this.#isResumed || this.#context().entry.isNumbered
  }
  #atFirst(group: Group, cell?: ChangedCell): boolean {
    return isTickedAtFirst(group, cell) && !(this.#mustBeLookedAt && group === 'differs')
  }
  #isCellTicked(
    index: number,
    group: Group,
    cell: ChangedCell,
    ticks: Ticks = this.#ticks,
    answer: RowAnswer | undefined = this.#answers[index],
  ): boolean {
    if (!canBeTicked(group) || this.#isShut(index)) return false
    const link = this.#link?.path
    if (link !== undefined && group === 'elsewhere' && cell.path !== link) {
      const own =
        answer?.is === 'differs' ? answer.cells.find(({ path }) => path === link) : undefined
      if (own === undefined || !this.#isCellTicked(index, group, own, ticks)) return false
    }
    const unit: Unit =
      answer?.is === 'differs'
        ? this.#unitOf(answer, cell.path)
        : { paths: [cell.path], cells: [cell] }
    // No tick of a row or of a group deletes a value: only that of the value itself does.
    if (unit.cells.some(({ clears }) => clears === true)) {
      const names = unit.paths.map((path) => tickName(String(index), path))
      return this.#lastOf(names, ticks) ?? false
    }
    const isByItself = unit.cells.some((one) => isAlone(one) || this.#isMixed(index, one.path))
    const of = group === 'differs' ? kindOf(unit) : group
    // What the person has just said it is they need not say once more, in an upload that goes on either.
    const row = this.#data[index]?.number ?? 0
    const isKnown = !this.#isResumed && this.#ownWork.keepsNumber(row)
    const isChosen = this.#already.asFor(index) !== null || this.#ownWork.isSaid(row) || isKnown
    const atFirst = isChosen ? isTickedAtFirst(group) : this.#atFirst(group)
    return this.#said(index, isByItself ? null : of, unit.paths, ticks) ?? (atFirst && !isByItself)
  }
  /** Nothing of the row can be written, whatever is ticked. */
  #isShut(index: number): boolean {
    if (this.#isEnded) return true
    return this.#beside !== null && !this.#isRecalling && !this.#hostOf(index).isReady
  }
  #isTicked(index: number, group: Group): boolean {
    const answer = this.#answers[index]
    if (answer === undefined || !canBeTicked(group) || this.#isShut(index)) return false
    const isNew = answer.is === 'new' || answer.is === 'binned'
    if (isNew && this.#beside?.then.canCreate === false) return false
    if (answer.is === 'differs')
      return tickable(answer).some((cell) => this.#isCellTicked(index, group, cell))
    if (this.#isHeld(index)) return false
    if (group === 'similar') return this.#already.isApart(index)
    return this.#said(index, group) ?? this.#atFirst(group)
  }

  // ------------------------------------------------------------------------- what may be there already (already-work.ts)
  /** The answer is written down at once; so many rows are asked about with it. */
  sayAlready(index: number, said: AlreadySaid): { readonly rows: number } {
    return this.#sayAlready(this.#already.say(index, said))
  }
  sayAllAlready(isYes: boolean): { readonly rows: number } {
    return this.#sayAlready(this.#already.sayTogether(isYes))
  }
  #sayAlready({ again, back }: AlreadyChange): { readonly rows: number } {
    for (const [index, answer] of back) {
      this.#question(index, answer)
      this.#put(index, answer)
    }
    const rows = new Set(again)
    if (rows.size > 0) this.#again((_, index) => rows.has(index))
    return { rows: rows.size }
  }
  alreadyRows(part: AlreadyPart, from: number, count: number): readonly AlreadyRowView[] {
    const rowOf = (index: number): number => this.#data[index]?.number ?? 0
    return this.#already.list(part, from, count).map((one) => ({
      ...one,
      ...{ row: rowOf(one.index), key: this.#keyOf(one.index), isHeld: this.#isHeld(one.index) },
      takenByRow: one.similar.map(({ takenBy }) => (takenBy === null ? null : rowOf(takenBy))),
    }))
  }

  // ------------------------------------------------------------------------- a file that came back (own-work.ts)
  #isMixed(index: number, path: string): boolean {
    return this.#ownWork.isMixed(this.#data[index]?.number ?? 0, path)
  }
  /** One nobody has touched is told of with all of them (`OwnSum.untouched`). */
  #isHidden(index: number, group: Group): boolean {
    return group === 'same' && this.#ownWork.isQuiet(this.#data[index]?.number ?? 0)
  }
  /** Values of the record itself: what is worked out, or stands in a linked record, is there without a file. */
  #notCopied(): readonly string[] {
    const { columns, others = [] } = this.#context().table
    const all = [...columns, ...others]
    const links = new Set(all.flatMap(({ path, type }) => (type === 'link' ? [path] : [])))
    const isOfIt = (path: string): boolean => {
      const type = all.find((one) => one.path === path)?.type
      const [head = ''] = path.split('.')
      const isBeyond = head !== path && links.has(head)
      return type !== undefined && type !== 'computed' && type !== 'state' && !isBeyond
    }
    const found = new Set<string>()
    this.#answers.forEach((answer, index) => {
      const row = this.#data[index]?.number ?? 0
      const isOpened = answer?.is === 'new' || (answer?.is === 'moved' && answer.canOpen)
      if (isOpened && this.#ownWork.isOfAnother(row))
        for (const path of this.#ownWork.closedIn(row)) if (isOfIt(path)) found.add(path)
    })
    return [...found]
  }
  /** What the rows are whose number is another one; so many are asked about with it. */
  sayMoved(part: MovedPart, said: MovedSaid): { readonly rows: number } {
    const rows = new Set<number>()
    this.#answers.forEach((answer, index) => {
      if (answer?.is !== 'moved') return
      if ('index' in part ? part.index !== index : this.#groupOf(answer) !== part.group) return
      const isOpen =
        said.do === 'other'
          ? answer.holders.some(({ id }) => id === said.id)
          : said.do === 'new'
            ? answer.canOpen
            : canRenumber(answer)
      if (!isOpen) return
      this.#ownWork.say(this.#data[index]?.number ?? 0, said)
      rows.add(index)
    })
    if (rows.size > 0) this.#again((_, index) => rows.has(index))
    return { rows: rows.size }
  }
  /** Whether the values of a column that look as if they had changed places are right. */
  sayMixed(path: string, isRight: boolean): ComparedView {
    this.#ownWork.sayMixed(path, isRight)
    return this.view()
  }

  // ------------------------------------------------------------------------- a link another one stands in for (stand-in.ts)
  /** The record a new row would be put on only because it has the number of the stand-in; null: there is none. */
  #boundTo(index: number, holder: string): string | null {
    const answer = this.#answers[index]
    if (answer?.is !== 'new' && answer?.is !== 'binned') return null
    const id = firstLinks(answer.links)[holder]
    // The person said that it is this one, or this upload has opened it.
    const isSaid =
      this.#opens?.idFor(index, holder) !== undefined ||
      this.#picked.get(index)?.has(holder) === true
    return id === undefined || isSaid || this.#opens?.isOwn(id) === true ? null : id
  }
  #isHeld(index: number): boolean {
    if (this.#mayBind === true) return false
    return this.#standIns.some(({ holder }) => this.#boundTo(index, holder) !== null)
  }
  #bound(): readonly BoundAsked[] {
    return this.#standIns.flatMap(({ holder, by }) => {
      const first = new Map<string, number>()
      let rows = 0
      for (const index of this.#answers.keys()) {
        const id = this.#boundTo(index, holder)
        if (id === null) continue
        rows += 1
        if (!first.has(id)) first.set(id, index)
      }
      if (rows === 0) return []
      const examples = [...first.values()].slice(0, 3).map((index) => {
        const cell = this.#cells(index).find(({ column }) => column.path === holder)
        return visible(cell?.text ?? '')
      })
      return [{ holder, by, rows, count: first.size, examples, said: this.#mayBind }]
    })
  }
  sayBound(isYes: boolean): ComparedView {
    this.#mayBind = isYes
    return this.view()
  }
  /** What is only named in rows, or in cells, that are not written is not opened (decision 0034 §4). */
  #keepUsed(): void {
    this.#opens?.keepUsed((index, path) => this.#isWritten(index, path))
  }
  /** Whether what the cell names is written with the ticks there are. */
  #isWritten(index: number, path: string): boolean {
    const answer = this.#answers[index]
    if (answer === undefined) return false
    const group = this.#groupOf(answer)
    if (answer.is === 'new' || answer.is === 'binned') return this.#isTicked(index, group)
    if (answer.is !== 'differs') return false
    return writable(answer.cells).some(
      (cell) => cell.path === path && this.#isCellTicked(index, group, cell),
    )
  }

  // ------------------------------------------------------------------------- what the page shows
  #keyOf(index: number): readonly string[] {
    const parts = this.#read().parts.get(this.#data[index]?.number ?? 0) ?? {}
    return Object.values(parts).map(({ text }) => text)
  }
  /** The rows of a group, a window of them. */
  list(group: Group, from: number, count: number): readonly RowView[] {
    const found: RowView[] = []
    let at = 0
    for (const [index, answer] of this.#answers.entries()) {
      if (answer === undefined || this.#groupOf(answer) !== group || this.#isWaiting(index))
        continue
      if (this.#isHidden(index, group)) continue
      at += 1
      if (at <= from) continue
      if (found.length === count) break
      const cells = answer.is === 'differs' ? writable(answer.cells) : []
      found.push({
        ...{ index, row: this.#data[index]?.number ?? 0, group, answer },
        key: this.#keyOf(index),
        isTicked: this.#isTicked(index, group),
        isHeld: this.#isHeld(index),
        isMoved: this.#moved.has(index),
        tickedCells: cells
          .filter((cell) => this.#isCellTicked(index, group, cell))
          .map(({ path }) => path),
      })
    }
    return found
  }
  /** Cells that would become other ones, a window of them. */
  lines(part: LinePart, from: number, count: number): readonly LineView[] {
    const found: LineView[] = []
    let at = 0
    for (const [index, answer] of this.#answers.entries()) {
      if (answer?.is !== 'differs' || this.#isWaiting(index)) continue
      const group = this.#groupOf(answer)
      for (const cell of this.#linesOf(part, answer)) {
        const isOfDiffers = group !== 'former' && group !== 'elsewhere' && group !== 'lost'
        const filled = cell.wasEmpty ? 'empty' : 'changed'
        const own = isOfDiffers ? (cell.approval === null ? filled : 'approval') : group
        const isMixed = this.#isMixed(index, cell.path)
        const byItself = isAlone(cell) ? 'drops' : isMixed ? 'mixed' : null
        const alone = cell.changedSince ? 'since' : byItself
        if (part !== 'withdraws' && part !== 'clears' && (alone ?? own) !== part) continue
        at += 1
        if (at <= from) continue
        if (found.length === count) return found
        const row = this.#data[index]?.number ?? 0
        const inFile = this.#cells(index)
        const read = inFile.find(({ column }) => column.path === cell.path)
        const firm = inFile.find(({ column }) => column.path === this.#owner)?.text ?? ''
        found.push({
          ...{ index, row, cell, keyNow: answer.formerKey === null ? null : answer.key },
          key: this.#keyOf(index),
          text: read?.text ?? '',
          movedFrom: read?.movedFrom ?? null,
          company:
            group === 'elsewhere' && this.#link === null && typeof answer.party === 'string'
              ? { now: answer.party, text: visible(firm) }
              : null,
          isTicked: this.#isPathTicked(index, answer, cell.path),
        })
      }
    }
    return found
  }
  #linesOf(part: LinePart, answer: Answer<'differs'>): readonly LineView['cell'][] {
    if (part === 'clears') return cleared(answer)
    if (part !== 'withdraws') return writable(answer.cells)
    return this.#backOf(answer).map((one) => ({
      ...one,
      ...{ wasEmpty: one.now === null, changedSince: false, approval: null },
    }))
  }
  /** Values nothing is asked of the person for, a window of them. */
  told(part: ToldPart, from: number, count: number): readonly ToldView[] {
    return this.#answers
      .flatMap((answer, index) => {
        if (answer?.is !== 'differs' || this.#isWaiting(index)) return []
        const all: readonly { readonly path: string; readonly now?: ChangedCell['now'] }[] =
          part === 'stands' ? (answer.stands ?? []) : (answer.waits ?? []).map((path) => ({ path }))
        return all.map(({ path, now = null }) => ({ index, path, now }))
      })
      .slice(from, from + count)
      .map(({ index, path, now }) => ({
        ...{ row: this.#data[index]?.number ?? 0, key: this.#keyOf(index), path, now },
        text: this.#textIn(index, path),
      }))
  }
  /** Cells that are not written, a window of them, in the order of the file. */
  leftCells(from: number, count: number): readonly LeftCell[] {
    const found: LeftCell[] = []
    let at = 0
    for (const index of this.#answers.keys()) {
      const own = this.#leftCount(index)
      if (own === 0 || at + own <= from) {
        at += own
        continue
      }
      for (const one of this.#leftIn(index)) {
        if (at >= from && found.length < count) found.push(one)
        at += 1
      }
      if (found.length === count) break
    }
    return found
  }
  /** By path, the texts that are written of what is ticked in a row. */
  #redOf(index: number): Readonly<Record<string, string>> {
    const answer = this.#answers[index]
    if (answer === undefined || this.#notTaken.has(index)) return {}
    const late = this.#keptLate.get(index)
    const group = this.#groupOf(answer)
    let all: Readonly<Record<string, string>> = {}
    if (answer.is === 'differs')
      all = Object.fromEntries(
        writable(answer.cells).flatMap((cell) =>
          'text' in cell.next && this.#isCellTicked(index, group, cell)
            ? [[cell.path, cell.next.text]]
            : [],
        ),
      )
    else if ((answer.is === 'new' || answer.is === 'binned') && this.#isTicked(index, group))
      all = textsOfNew(answer, this.#targets, (path) => this.#textIn(index, path))
    if (late === undefined) return all
    return Object.fromEntries(Object.entries(all).filter(([path]) => !late.has(path)))
  }
  /** Cells that are written and stay red, a window of them, in the order of the file. */
  redCells(from: number, count: number): readonly RedCell[] {
    const found: RedCell[] = []
    let at = 0
    for (const index of this.#answers.keys()) {
      const texts = this.#redOf(index)
      const own = Object.keys(texts).length
      if (own === 0 || at + own <= from) {
        at += own
        continue
      }
      const answer = this.#answers[index]
      const many = new Set(
        answer === undefined || answer.is === 'own' ? [] : answer.many.map(({ path }) => path),
      )
      const cells = new Map(this.#cells(index).map((read) => [read.column.path, read]))
      for (const [path, text] of Object.entries(texts)) {
        if (at >= from && found.length < count) {
          const { cell, column } = cells.get(path) ?? {}
          const isLink = column !== undefined && isLinked(column)
          const code = many.has(path) ? 'many' : isLink ? 'undefined' : 'unfit'
          found.push({
            ...{ row: this.#data[index]?.number ?? 0, column: (column?.fileColumn ?? -1) + 1 },
            ...{ path, text, code: cell?.kind === 'problem' ? cell.code : code },
          })
        }
        at += 1
      }
      if (found.length === count) break
    }
    return found
  }
  #leftCount(index: number): number {
    // All of it waits, and is told of as such.
    if (this.#isWaiting(index)) return 0
    const count = this.#leftCounts[index] ?? this.#leftIn(index).length
    this.#leftCounts[index] = count
    return count
  }
  #put(index: number, answer: RowAnswer | undefined): void {
    this.#answers[index] = answer
    this.#leftCounts[index] = undefined
  }
  #leftIn(index: number): readonly LeftCell[] {
    const answer = this.#answers[index]
    const row = this.#data[index]?.number ?? 0
    // What the server says of a cell, by its path. What is written as a text is not in it (`redCells`).
    const said = new Map<string, LeftCode>()
    const isCompared = answer !== undefined && answer.is !== 'own' && answer.is !== 'refused'
    const isNew = answer?.is === 'new' || answer?.is === 'binned'
    if (isCompared) {
      const red = isNew
        ? textsOfNew(answer, this.#targets, (path) => this.#textIn(index, path))
        : answer.texts
      if (answer.is === 'differs') for (const path of answer.locked) said.set(path, 'locked')
      for (const { path } of answer.kept) said.set(path, 'kept')
      for (const path of Object.keys(answer.texts))
        if (!Object.hasOwn(red, path)) said.set(path, 'unfit')
      for (const { path } of answer.many) if (!Object.hasOwn(red, path)) said.set(path, 'many')
      for (const [path, code] of this.#keptLate.get(index) ?? []) said.set(path, code)
      if (isNew)
        for (const { path, only, spot } of this.#targets)
          if (spot !== null && only === 'update') said.set(path, 'field_read_only')
      if (answer.is === 'new') for (const path of answer.leftOut ?? []) said.set(path, 'asks_later')
    }
    const isNewRow = isNew || answer?.is === 'refused'
    const ofFile = this.#cells(index).flatMap((read): readonly LeftCell[] => {
      const { column, cell, text, isHourDropped } = read
      if (this.#ownWork.isCut(row, column.path)) {
        // Of a record that is there it is told only where it was touched, with the others below.
        const isTold =
          !isNewRow || this.#ownWork.asideOf(row).some(({ at }) => at === column.fileColumn)
        if (isTold) return []
        return [{ row, column: column.fileColumn + 1, path: column.path, code: 'cut', text }]
      }
      // Nobody has touched it, and it stands there as it is.
      if (!isNewRow && !this.#isTouched(index, column.path)) return []
      // It is told of in its own column.
      if (column.isStoodIn === true) return []
      const own = cell.kind === 'problem' ? cell.code : undefined
      let code = said.get(column.path)
      // Nothing keeps it out but the field itself: that says why better than the place.
      const isOfField =
        !mayStandAsText(column.target) || textOfCell(cell, text, column.target) === null
      const isNumber = column.key !== undefined && this.#ownWork.isMarked(row)
      if (code === 'kept' && isNumber) code = 'number_kept'
      else if (code === 'kept' && own !== undefined && isOfField) code = own
      else if (code === 'kept' && !mayStandAsText(column.target)) code = 'unfit'
      // Asked about as a text and not told of: it is written, or stands there already.
      const isAsked = isCompared && textOfCell(cell, text, column.target) !== null
      if (!isAsked) code ??= own
      if (isHourDropped === true) code ??= 'hour_dropped'
      if (code === undefined) return []
      if (code === 'unfit' && isLinked(column)) code = 'undefined'
      return [{ row, column: column.fileColumn + 1, path: column.path, code, text }]
    })
    const aside = this.#ownWork
      .asideOf(row)
      .map(({ at, ...one }): LeftCell => ({ ...one, row, column: at + 1 }))
    const stays = takenOutOf(answer).flatMap(({ path, links }): readonly LeftCell[] => {
      const column = this.#map().mapping.indexOf(path) + 1
      return links.map(({ key }) => ({
        row,
        column,
        path,
        code: 'taken_out',
        text: numberText(key),
      }))
    })
    const notCleared = answer === undefined || answer.is === 'own' ? [] : (answer.notCleared ?? [])
    const deleted = notCleared.map(({ path, why }): LeftCell => {
      const column = this.#map().mapping.indexOf(path) + 1
      return { ...{ row, column, path }, code: `not_cleared_${why}`, text: '' }
    })
    return [...ofFile, ...aside, ...stays, ...deleted]
  }

  // ------------------------------------------------------------------------- the file of what is not written
  /** Rows of which something is not written, in the order of the file. */
  *#problems(): Iterable<ProblemRow> {
    const { parts } = this.#read()
    const later = Map.groupBy(this.#written.refused, ({ row }) => row)
    for (const [index, answer] of this.#answers.entries()) {
      const row = this.#data[index]
      if (row === undefined) continue
      const isWaiting = this.#isWaiting(index)
      if (answer === undefined && !isWaiting) continue
      const isRefused =
        !isWaiting &&
        answer !== undefined &&
        (answer.is === 'moved' || this.#groupOf(answer) === 'refused')
      const own = isRefused ? refusedOf(answer) : null
      const key = named(this.#keyOf(index))
      const refused = [
        ...(own === null ? [] : [{ why: own, of: '' }]),
        ...(later.get(row.number) ?? []).map((why) => {
          const of = named(why.key)
          return { why, of: of === key ? '' : of }
        }),
      ]
      const left = [
        ...(this.#leftCount(index) === 0 ? [] : this.#leftIn(index)),
        ...(isWaiting ? [] : this.#standsIn(index)),
      ]
      if (refused.length + left.length === 0 && !isWaiting) continue
      const isApart = Object.values(parts.get(row.number) ?? {}).some(
        ({ code }) => code !== undefined,
      )
      yield {
        number: row.number,
        cells: this.#cellsWithNumber(index),
        isApart,
        refused,
        left,
        isWaiting,
      }
    }
  }
  /** In the comparison they have a list of their own; the file says of them as of all that is not written. */
  #standsIn(index: number): readonly LeftCell[] {
    const answer = this.#answers[index]
    const paths = new Set(
      answer?.is === 'differs' ? (answer.stands ?? []).map(({ path }) => path) : [],
    )
    if (paths.size === 0) return []
    return this.#cells(index).flatMap(({ column: { path, fileColumn }, text }) =>
      paths.has(path)
        ? [
            {
              row: this.#data[index]?.number ?? 0,
              column: fileColumn + 1,
              path,
              code: 'stands',
              text,
            },
          ]
        : [],
    )
  }
  #cellsWithNumber(index: number): readonly CellValue[] {
    const row = this.#data[index]
    if (row === undefined) return []
    const { parts, columns } = this.#read()
    const numbers = parts.get(row.number) ?? {}
    // What a merged cell above says of its number is written into it: that row may not be in the new file.
    const above = new Map(
      columns.flatMap(({ path, fileColumn }) =>
        numbers[path]?.isFromAbove === true ? [[fileColumn, numbers[path].text] as const] : [],
      ),
    )
    return Array.from({ length: this.#width }, (_, at) => above.get(at) ?? row.cells[at] ?? null)
  }
  protected cellsOfRow(row: number): readonly CellValue[] {
    return this.#cellsWithNumber(this.#indexes.get(row) ?? -1)
  }
  problemReasons(): ProblemReasons {
    return reasonsOf(this.#problems())
  }
  problemRows(texts: ReasonTexts): readonly ReasonedRow[] {
    return [...this.#problems()].map((row) => reasoned(row, texts))
  }
  problemFile(texts: ReasonTexts): Blob {
    return this.fileOfRows(this.problemRows(texts))
  }
  protected fileOfRows(all: readonly ReasonedRow[]): Blob {
    const { first, rows } = this.#map().place
    const { locale } = this.#context().context
    return problemFile({
      ...{ name: this.#sheetName, width: this.#width, locale, hasHeading: rows > 0 },
      ...{ top: this.#rows.slice(0, first + rows), rows: all },
    })
  }

  // ------------------------------------------------------------------------- the writing
  startWriting(): { readonly rows: number } {
    this.#toWrite = this.#answers.flatMap((answer, index) =>
      answer !== undefined && this.#isTicked(index, this.#groupOf(answer)) ? [index] : [],
    )
    this.#keepUsed()
    this.#at = 0
    this.#writing = []
    this.#written = nothingWritten()
    this.#keptLate.clear()
    this.#notTaken.clear()
    this.#taken.clear()
    this.#begun.clear()
    for (const index of this.#toWrite) this.#begun.add(index)
    return { rows: this.#toWrite.length + (this.#opens?.startWriting() ?? 0) }
  }
  /** The text of the next ChunkRequest: with no row, and the last one, when none is left. */
  nextChunk(person: string, planned: number, most: number): NextRequest {
    const frame = (rows: readonly string[], isLast: boolean): NextRequest => {
      const head = `"person":${JSON.stringify(person)},"planned":${String(planned)},"proposes":true`
      return {
        text: `{${head},"last":${String(isLast)},"rows":[${rows.join(',')}]}`,
        rows: rows.length,
      }
    }
    // What the rows name comes before them.
    const first = this.#opens?.nextRows(most)
    if (first !== undefined && first.rows.length > 0)
      return frame(first.rows, first.isLast && this.#toWrite.length === 0)
    const rows: string[] = []
    let [bytes, values, at] = [FRAME_BYTES, 0, this.#at]
    while (at < this.#toWrite.length && rows.length < Math.min(most, MOST.records)) {
      const { row, count } = this.#request(this.#toWrite[at] ?? 0)
      const text = JSON.stringify(row)
      const size = encoder.encode(text).length + 1
      if (rows.length > 0 && (bytes + size > MOST.bytes || values + count > MOST.values)) break
      bytes += size
      values += count
      rows.push(text)
      at += 1
    }
    this.#writing = this.#toWrite.slice(this.#at, at)
    return frame(rows, at >= this.#toWrite.length)
  }
  chunkWritten(answer: ChunkResponse): WrittenView {
    const { written, unchanged, refused } = answer
    const besides = this.#opens?.chunkWritten(answer) ?? null
    const { locale } = this.#context().context
    if (besides !== null) {
      this.#written.written += written.length
      this.#written.refusedBesides += besides.length
      for (const { label, under, text, ...one } of besides) {
        const key = [labelText(label, locale, ''), under, text]
        this.#written.refused.push({ ...one, key })
      }
      return this.#writtenView()
    }
    const byRow = new Map(this.#writing.map((index) => [this.#data[index]?.number, index]))
    const isWritten = new Set(written.map(({ id }) => id))
    const there = new Set([...isWritten, ...unchanged])
    const no = new Set(refused.map(({ id }) => id))
    for (const index of this.#writing) {
      const own = this.#answers[index]
      const id = own?.is === 'differs' ? own.id : this.#ids.get(index)
      if (id === undefined || no.has(id)) continue
      // of what is only asked for the record is in none of the lists, and is there all the same
      const isOnlyAsked = !there.has(id) && own?.is === 'differs' && !this.#writesNow(index, own)
      if (isOnlyAsked) this.#written.onlyAsked += 1
      if (isOnlyAsked || there.has(id)) this.#taken.add(index)
      if (own?.is === 'differs' && isWritten.has(id))
        this.#written.cleared += cleared(own).filter(
          (cell) => cell.approval === null && this.#isCellTicked(index, this.#groupOf(own), cell),
        ).length
    }
    this.#written.proposed += answer.proposed
    this.#at += this.#writing.length
    this.#writing = []
    this.#written.written += written.length
    this.#written.unchanged += unchanged.length
    const late = (row: number, path: string, code: LeftCode): void => {
      const index = byRow.get(row)
      if (index === undefined) return
      this.#keptLate.set(
        index,
        (this.#keptLate.get(index) ?? new Map<string, LeftCode>()).set(path, code),
      )
      this.#leftCounts[index] = undefined
    }
    for (const { row, path } of answer.kept) late(row, path, 'kept')
    for (const { row, path, why } of answer.left ?? [])
      if (why === 'stands' || why === 'text') late(row, path, why === 'text' ? 'kept' : why)
    for (const one of refused) {
      const index = byRow.get(one.row)
      if (index !== undefined) this.#notTaken.add(index)
      this.#written.refused.push({ ...one, key: this.#keyOf(index ?? -1) })
    }
    return this.#writtenView()
  }
  #writtenView(): WrittenView {
    const { refusedBesides, ...told } = this.#written
    return { ...told, besides: { opened: this.#opens?.written ?? 0, refused: refusedBesides } }
  }

  #request(index: number): { readonly row: object; readonly count: number } {
    const answer = this.#answers[index]
    const { recordType } = this.#context().table
    const row = this.#data[index]?.number ?? 0
    const all = this.#link === null ? this.#targets : [...this.#targets, this.#link]
    const byPath = new Map(all.map((target) => [target.path, target]))
    const spotValue = (
      path: string,
      value: Value,
      isNew: boolean,
      drops?: string,
    ): readonly SpotValue[] => {
      const { spot = null, heading } = byPath.get(path) ?? {}
      if (spot === null) return []
      const isList = isOpenList({ spot })
      const agreed = drops === undefined ? {} : { drops }
      const edit = { add: [value].flat().map(String), remove: [], ...agreed }
      return [
        {
          ...{ spot, value },
          ...(heading === null || heading === undefined ? {} : { heading }),
          // Links that stand there stay: the file adds its own.
          ...(isList && !isNew ? { edit } : {}),
        },
      ]
    }
    const texts = this.#redOf(index)
    const withTexts = Object.keys(texts).length === 0 ? {} : { texts }
    if (answer?.is === 'differs') {
      const chosen = tickable(answer).filter((cell) =>
        this.#isCellTicked(index, this.#groupOf(answer), cell),
      )
      const ticked = chosen.flatMap(({ path, now, next, drops }) => {
        if (next === null || !('value' in next)) return []
        const text = drops !== undefined && now !== null && 'text' in now ? now.text : undefined
        return spotValue(path, next.value as Value, false, text)
      })
      // Left out, what waits would be taken back with the rest of what is decided together.
      const waiting = new Set(answer.waits)
      const again = this.#cells(index).flatMap(({ column: { path }, cell }) =>
        waiting.has(path) && cell.kind === 'value' ? spotValue(path, cell.value, false) : [],
      )
      const cells = [...ticked, ...again]
      const clears = [
        ...chosen.flatMap((cell) => (cell.clears === true ? [cell.path] : [])),
        ...[...waiting].filter((path) => this.#ownWork.isCleared(row, path)),
      ]
      const { id, version } = answer
      const changes = changesOf(cells)
      return {
        row: {
          ...{ op: 'update', id, type: recordType, version, row, changes, ...withTexts },
          ...(clears.length === 0 ? {} : { clears }),
        },
        count: cells.length + clears.length + Object.keys(texts).length,
      }
    }
    if (answer?.is !== 'new' && answer?.is !== 'binned')
      throw new Error('the row is not to be written')
    const { links } = answer
    const cells = this.#cells(index).flatMap(({ column: { path, target }, cell }) => {
      if (target.only === 'update' || Object.hasOwn(texts, path)) return []
      if (this.#ownWork.isCut(row, path)) return []
      if (cell.kind === 'value') return spotValue(path, cell.value, true)
      const id =
        cell.kind === 'lookup' ? (links[path] ?? this.#picked.get(index)?.get(path)) : undefined
      return id === undefined ? [] : spotValue(path, id, true)
    })
    const values = changesOf(cells)
    const id = this.#idOf(index)
    return {
      row: { op: 'create', id, type: recordType, row, values, ...withTexts },
      count: cells.length + Object.keys(texts).length,
    }
  }
}
