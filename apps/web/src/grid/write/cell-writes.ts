import { cellText, cellView, rawValue, type CellContext } from '../cell-value.ts'
import { tooMany } from '../cell-use.ts'
import { labelText } from '../../ui/show.ts'
import { rowName } from '../row-name.ts'
import { isAheadRight, marksWithout, misfitAfter, misfitOf, textAt } from '../marks/marks.ts'
import type { Doubt, GridColumn, GridCreate, GridRow, Label } from '../types.ts'
import type {
  CellOver,
  EditMode,
  EditStart,
  GridWrites,
  Mark,
  PastCell,
  RowOver,
} from '../writing.ts'
import {
  drawnLinks,
  drawnName,
  isAskable,
  isChosenName,
  isNamed,
  lookupOf,
  lookupParts,
  namesAt,
  partsOf,
  rowGrounds,
  SEVERAL,
  typedName,
  withLast,
  type AskCell,
  type CellOptions,
  type ChosenName,
} from './cell-names.ts'
import { isOutrun, type Waits } from './asked.ts'
import { openIn, type CellRule } from './cell-rule.ts'
import { isToldOf, plainOf, spotKey, valueAt, withValueAt, type CellSpot } from './cell-spot.ts'
import { editText } from './edit-text.ts'
import type { Meanwhile } from './known-rows.ts'
import { MISSING, type LookupPart } from './lookup.ts'
import {
  changeNow,
  changeText,
  linkedAt,
  madeOver,
  NOTHING_SAID,
  partsAfter,
  type LinkChange,
  type LinkedOne,
  type LinkWord,
  type ListDraft,
  wordsIn,
  wordsOfWrite,
} from './link-change.ts'
import { remember } from './made-cells.ts'
import { missingCells, type MissingCells } from './missing-cells.ts'
import { cellsText } from './messages-cells.ts'
import { newRowsOf } from './new-rows.ts'
import { oldValue, restoreUse, stoodThere, type RestoreAt } from './old-values.ts'
import type { ProblemCell } from './problem-lines.ts'
import { readCell, type CellValue } from './read-cell.ts'
import { redParts, redTexts, type RedText } from './red-parts.ts'
import type { RefusalCode } from './refusal-text.ts'
import type { UndoCode } from './undo-codes.ts'
import { isDeleting, type Notice, type Shown } from './undo-notice.ts'
import type { WriteView } from './write-state.ts'
import type { CellAt, WriteStore } from './write-store.ts'
import type { DrawnCell, NewRowSeen, Problem, SeenRow, WritesSeen } from './writes-seen.ts'

// Between the cells of one table and the queue of its project (decision 0024): what a cell is opened with,
// what is made of the text in it, and how a row looks while something of it waits. It knows no React.

export interface TypedText {
  readonly text: string
  /** Chosen from a list: nothing is read. */
  readonly chosen?: CellValue | ChosenName
  /** Of a cell with several names: those of the text that were chosen from the list. */
  readonly picked?: readonly ChosenName[]
  /** Of a cell with more links than a box takes: what was done in its list; `text` is not read. */
  readonly change?: ListDraft
  /**
   * What was chosen from the red text was taken out of the box: the text goes, and this is the one they saw. Empty: it
   * names more than was in the box, and of that they are asked first.
   */
  readonly drops?: string
  /** Ended with a key, in sight of what the list suggests; not by going elsewhere. */
  readonly isByKey: boolean
}

/** The box of an open cell. It outlives its element: the table may become narrow around it. */
export interface Draft {
  readonly text: string
  /** Something was typed or chosen: a cell that was only looked at writes nothing. */
  readonly isTouched: boolean
  readonly mode: EditMode
  /** Where the caret was when the element went, and what was chosen; null: where it begins. */
  readonly caret: readonly [number, number] | null
  /** Of a cell with several names: those that were chosen from the list. */
  readonly picked?: readonly ChosenName[]
  /** As in TypedText. */
  readonly change?: ListDraft
  /** Of a cell of links with a red text in it: what that names. The box began with what was found. */
  readonly red?: RedText
}

export interface News {
  readonly column: GridColumn
  readonly value: string | null
  /** This person may not see it. */
  readonly isClosed: boolean
}

export interface CellWrites extends GridWrites, Omit<MissingCells, 'missingOf'> {
  readonly store: WriteStore
  readonly view: WriteView
  readonly columns: readonly GridColumn[]
  readonly seen: () => WritesSeen
  readonly ruleOf: (column: GridColumn) => CellRule
  /** What the red text in a cell of links names; null: there is none, or nobody can say. */
  readonly redPartsOf: (row: GridRow, column: GridColumn) => Promise<RedText | null>
  /** What the box begins with. */
  readonly textOf: (row: GridRow, column: GridColumn) => string
  /** Every record that is linked there, with what waits to be saved. */
  readonly linkedIn: (row: GridRow, column: GridColumn) => readonly LinkedOne[]
  /** Linked records are among them that this person does not see. */
  readonly hidesSome: (row: GridRow, column: GridColumn) => boolean
  /** What is to come there and to go: what could not be saved, and what was done in the open list. */
  readonly changeOf: (row: GridRow, column: GridColumn, draft?: ListDraft) => LinkChange
  /** What stands in the cell, with what waits to be saved. */
  readonly valueOf: (row: GridRow, column: GridColumn) => CellValue | null
  /** Rows of a list, and when they were asked for (`turn` of the store). */
  readonly saw: (rows: readonly GridRow[], turn: number) => void
  /** The day it is in the project. */
  readonly today: () => string
  readonly isOpen: () => boolean
  /** "Mine is to be written", or: into the place as it is called now. */
  readonly insist: (line: Pick<ProblemCell, 'record' | 'column' | 'cell'>) => void

  /** What is in the box of this edit; null: it was not opened yet, or is over. */
  readonly draftOf: (edit: EditStart) => Draft | null
  /** False: it is open already, and its box was only drawn anew. */
  readonly open: (edit: EditStart, row: GridRow, column: GridColumn, draft: Draft) => boolean
  readonly drafted: (edit: EditStart, change: Partial<Draft>) => void
  readonly commit: (row: GridRow, column: GridColumn, typed: TypedText) => void
  readonly cancel: (row: GridRow, column: GridColumn) => void
  /** How the box is closed when it is not the box that says so. */
  readonly onShut: (edit: EditStart, shut: () => void) => void

  /** The record as it was read last, also when it is in no list; null: it was not since the page is there. */
  readonly known: (record: string) => GridRow | null
  /** `view`: where the cell was typed in. Another type may have a field of the same name, which is another column. */
  readonly columnAt: (spot: CellSpot, view: string) => GridColumn | undefined
  /** What stands in the cell for others; null: it is empty, undefined: nobody can say. */
  readonly standsIn: (record: string, column: GridColumn) => string | null | undefined
  /** Where a text could not be saved: what is there without it, also when that is not saved yet; null: nothing. */
  readonly standsUnder: (row: GridRow, column: GridColumn) => string | null
  /** A value as the table shows it; null: it is empty. */
  readonly shownAs: (column: GridColumn, value: CellValue | null) => string | null
  readonly problemAt: (row: GridRow, column: GridColumn) => DrawnCell | null
  /** What waits there for a yes, whoever asked for it. */
  readonly waitsAt: (row: GridRow, column: GridColumn) => readonly Waits[]
  /** "Onay bekliyor: ACC". */
  readonly waitsText: (column: GridColumn, waits: readonly Waits[]) => string
  /** Rows under the list; the same array for as long as they are the same. */
  readonly newRows: (since: number) => readonly GridRow[]
  /** A row that is no record yet; null: there is none, or it is one by now. */
  readonly draftRow: (record: string) => { readonly row: GridRow; readonly seen: NewRowSeen } | null
  /** Enter was pressed in the cell: on the number of a new row it says that the row is meant as it is. */
  readonly entered: (row: GridRow, column: GridColumn) => void
  /** Leaves a new row that is not saved, with all that was typed into it. */
  readonly discard: (record: string) => void
  /** A new row that is no record yet, or of which nobody knows whether it is one. */
  readonly isUnsavedRow: (record: string) => boolean
  /** What people would call it: of a new row the number that was typed. `number`: for a record that is not known here. */
  readonly nameOf: (record: string, number?: string) => string
  /** Of a new row the number that was typed; empty: none. */
  readonly numberIn: (record: string) => string
  /** As the table shows it, or as it was typed; null: it is empty. */
  readonly shownText: (column: GridColumn, shown: Shown) => string | null
  /**
   * Whether a rule has put this there (decision 0030), when it was not the person. Not of a default, which stands
   * there without a rule; and false where this person is not told that there is one.
   */
  readonly isOfRule: (column: GridColumn, shown: Shown) => boolean
  /** What was typed there, or the name of what was chosen. */
  readonly typedIn: (cell: DrawnCell) => string
  /** The list of a cell that names something; `waits`: another cell of the row is to be known first. */
  readonly ask: (
    row: GridRow,
    column: GridColumn,
    search: string,
  ) => Promise<CellOptions | null> | 'waits'
  /** Beside which records that list is; `waits`: as in `ask`. */
  readonly beside: (row: GridRow, column: GridColumn) => ReturnType<typeof rowGrounds>
  /** What the cell is called that says among which records those of this column are looked for. */
  readonly groundOf: (column: GridColumn) => string
  readonly newsOf: (record: string) => readonly News[]
  /** Why a cell that was saved is marked. */
  /** A doubtful value of the row is right, or to be looked at again. */
  readonly judge: (row: GridRow, doubt: Doubt, isApproved: boolean) => void
  readonly warningAt: (
    row: GridRow,
    column: GridColumn,
  ) => 'ahead' | 'party_missing' | 'file_missing' | null
}

/** Only the kit makes them. */
export const cellWrites = (writes: GridWrites): CellWrites => writes as CellWrites

export const spotOf = ({ write }: GridColumn): CellSpot | null => {
  if (write === undefined) return null
  const { field, item, slot, link, many, key, shares, within } = write
  return { field, item, slot, link, many, key, shares, within }
}

export function ruleOf(column: GridColumn, { lists }: Pick<CellContext, 'lists'>): CellRule {
  const { type, unit, list, write } = column
  const { required = false, many, decimals, min, max, pattern, key } = write ?? {}
  return {
    ...{ type, required },
    ...(unit === undefined ? {} : { unit }),
    ...(many === undefined ? {} : { many }),
    ...(decimals === undefined ? {} : { decimals }),
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    ...(pattern === undefined ? {} : { pattern }),
    ...(key === undefined ? {} : { inKey: key }),
    ...(list === undefined
      ? {}
      : { options: (lists[list] ?? []).map((one) => ({ ...one, active: one.active !== false })) }),
  }
}

/** What the queue is told of a row. */
export const seenRow = ({
  id,
  version,
  key,
  closed,
  can,
  values,
  texts,
  doubts,
  approved,
}: GridRow): SeenRow => ({
  ...{ id, version, key, closed, values },
  ...(can === undefined ? {} : { can }),
  ...(texts === undefined ? {} : { texts }),
  ...(doubts === undefined ? {} : { doubts }),
  ...(approved === undefined ? {} : { approved }),
})

/** The day it is where the project is, `YYYY-MM-DD`. */
export function dayIn(timeZone: string, now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    ...{ timeZone, year: 'numeric', month: '2-digit', day: '2-digit' },
  }).formatToParts(now)
  const of = (type: string): string => parts.find((part) => part.type === type)?.value ?? ''
  return [of('year'), of('month'), of('day')].join('-')
}

export interface CellWritesOptions {
  readonly store: WriteStore
  readonly view: WriteView
  readonly columns: readonly GridColumn[]
  readonly context: CellContext
  readonly today: () => string
  readonly ask: AskCell
  readonly parts: Pick<
    GridWrites,
    | 'CellEditor'
    | 'CellTip'
    | 'WriteStatus'
    | 'ProblemList'
    | 'NewRowsBand'
    | 'NewRowPage'
    | 'ValueWhy'
    | 'WaitsNote'
  >
  /** Left out: this person adds no row. */
  readonly create?: GridCreate | undefined
  readonly newId?: () => string
}

/** The one box that is open in a store: the table and the card before it each have cells of their own. */
interface OpenBox {
  /** Null: it is not open any more. */
  readonly isTouched: () => boolean | null
  /** `isDropped`: with its text; otherwise the store has that already. */
  readonly close: (isDropped: boolean) => void
}
const OPEN_BOX = new WeakMap<WriteStore, OpenBox>()

interface Kept {
  readonly seen: WritesSeen
  readonly read: GridRow
  readonly over: RowOver | null
  /** What it was made of: when that is the same, so is it. */
  readonly made: string
  readonly values: GridRow['values'] | null
}

const MOST_KEPT = 1000
const LOOKS: Readonly<Record<DrawnCell['state'], CellOver['look'] | null>> = {
  draft: null,
  ...{ saving: 'saving', waiting: 'waiting', refused: 'refused', asked: 'refused' },
}
const WARNINGS: ReadonlySet<string> = new Set(['party_missing', 'file_missing'])
/** There is no cell to go to, or none that would help. */
const NOWHERE: ReadonlySet<UndoCode | undefined> = new Set(['record_deleted', 'not_found', 'none'])
const NOBODY = { version: -1, key: '', values: {}, closed: [] }

export function createCellWrites(options: CellWritesOptions): CellWrites {
  const { store, columns, context, today, parts, create } = options
  const { locale } = context
  const names = Object.fromEntries(
    columns.flatMap((column): [string, Label][] => {
      const spot = spotOf(column)
      return spot?.slot === undefined ? [] : [[spotKey(spot), column.name]]
    }),
  )
  const view = Object.keys(names).length === 0 ? options.view : { ...options.view, names }
  // It is there from now on: what the card writes is told to a table that was read before, and nobody has typed into.
  store.saw(view, [], store.turn())
  const written = columns.flatMap((column) => {
    const spot = spotOf(column)
    return spot === null ? [] : [{ column, spot, key: spotKey(spot) }]
  })
  /** With the cells of a new row that begin with what the record linked there has. */
  const spotIn = (column: GridColumn): CellSpot | null => {
    const spot = spotOf(column)
    const gives = create?.carry.find(({ path }) => path === column.path)?.gives
    if (spot === null || gives === undefined) return spot
    const given = gives.flatMap(({ path, from }) => {
      const target = columns.find((one) => one.path === path)
      const own = target === undefined ? null : spotOf(target)
      if (target === undefined || own === null) return []
      const { of } = lookupOf(target, [])
      const open = openIn(ruleFor(target))
      return [
        {
          ...{ spot: own, from },
          ...(isNamed(target) ? { look: { path, of } } : {}),
          ...(open === undefined ? {} : { open }),
        },
      ]
    })
    return { ...spot, gives: given }
  }
  /** Of a new row also what the server fills in by itself, in a column nobody writes in. */
  const drawnIn = [
    ...written,
    ...(create?.preset ?? []).flatMap(({ path }) => {
      const column = columns.find((one) => one.path === path)
      if (column === undefined || column.write !== undefined) return []
      const spot: CellSpot = { field: path }
      return [{ column, spot, key: spotKey(spot) }]
    }),
  ]
  const byKey = new Map(written.map((one) => [one.key, one.column]))
  const rules = new Map(columns.map((column) => [column, ruleOf(column, context)]))
  const ruleFor = (column: GridColumn): CellRule => rules.get(column) ?? ruleOf(column, context)
  const unnamed = cellsText(locale, 'chosen_unnamed')
  const typedIn = (cell: DrawnCell): string => typedName(cell, unnamed)
  /** By column: what was chosen last from its list. */
  const lastChosen = new Map<string, string>()
  /** Days after today that were typed here, by record and spot. */
  const ahead = new Map<string, string>()
  const kept = new Map<string, Kept>()
  let box: {
    readonly edit: EditStart
    readonly draft: Draft
    readonly over: string | null
  } | null = null
  /** For whichever cells of the store want to know what is open (`OPEN_BOX`). */
  const mine: OpenBox = {
    isTouched: () => box?.draft.isTouched ?? null,
    close: (isDropped) => {
      const edit = box?.edit
      box = null
      if (isDropped) store.close(view.id)
      if (shut !== null && shut.edit === edit) shut.run()
    },
  }
  let shut: { readonly edit: EditStart; readonly run: () => void } | null = null
  let lastMark: { readonly notice: Notice; readonly mark: Mark | null } | null = null

  const columnAt: CellWrites['columnAt'] = (spot, from) =>
    from === view.id || store.seen().typeOf(from) === view.type
      ? byKey.get(spotKey(spot))
      : undefined
  const nameOf = (record: string, spot: CellSpot): string => `${record}|${spotKey(spot)}`
  const drawnAt = (row: GridRow, column: GridColumn): DrawnCell | undefined => {
    const spot = spotOf(column)
    return spot === null ? undefined : store.seen().cellAt(row.id, spot)
  }
  const asRead = (row: GridRow): GridRow => store.seen().rowOf(row, view.id)
  const known = (record: string): GridRow | null => {
    const row = store.seen().known(record, view.id)
    return row === null ? null : { ...row, key: row.key ?? '' }
  }
  /** A row under the list that is no record yet, as far as the queue knows by now. */
  const isDraftRow = (row: GridRow): boolean => row.isNew === 'draft' && known(row.id) === null
  const at = (row: GridRow, column: GridColumn): CellAt => {
    const spot = spotIn(column)
    if (spot === null) throw new Error('nobody writes in this column')
    const own = { view, record: row.id, spot, heading: column.name }
    return isDraftRow(row) ? own : { ...own, row: seenRow(asRead(row)) }
  }

  const warningAt: CellWrites['warningAt'] = (row, column) => {
    const spot = spotOf(column)
    if (spot === null) return null
    const day = ahead.get(nameOf(row.id, spot))
    const read = asRead(row)
    const isAhead = day !== undefined && valueAt(read.values, spot) === day
    if (isAhead && !isAheadRight(read, spot)) return 'ahead'
    const own = store.seen().warnings.get(row.id) ?? []
    const found = own.find(({ code, path }) => WARNINGS.has(code) && path === spot.field)
    return (found?.code as 'party_missing' | 'file_missing' | undefined) ?? null
  }

  const wholeText = (row: GridRow, column: GridColumn): string | null =>
    cellText(cellView(row, column, context), context)
  /** As a sentence can take it in: of a long list how many there are. */
  const textIn = (row: GridRow, column: GridColumn): string | null => {
    const count = tooMany(row, column)
    return count === null ? wholeText(row, column) : cellsText(locale, 'links_in', { n: count })
  }

  const news = new WeakMap<Meanwhile, readonly News[]>()
  function newsOf(record: string): readonly News[] {
    const said = store.seen().meanwhile.get(record)
    if (said?.now.view !== view.id) return []
    const before = news.get(said)
    if (before !== undefined) return before
    const mine = new Set(said.mine.map(spotKey))
    const asRow = ({ key, ...row }: Meanwhile['now']): GridRow => ({ ...row, key: key ?? '' })
    const [then, now] = [asRow(said.before), asRow(said.now)]
    const found = columns.flatMap((column) => {
      const spot = spotOf(column)
      const value = textIn(now, column)
      const isSame = wholeText(now, column) === wholeText(then, column)
      const isMine = spot !== null && mine.has(spotKey(spot))
      const isClosed = cellView(now, column, context).kind === 'closed'
      return isMine || isSame ? [] : [{ column, value, isClosed }]
    })
    news.set(said, found)
    return found
  }

  /** What the last press was about, in this table and as far as this person still sees it. */
  const noticeOf = (record: string): Notice | null => {
    const { notice } = store.seen().undoIn(view.id)
    return notice?.record === record ? notice : null
  }
  /** What was undone there, and what somebody else has written meanwhile. */
  const markedIn = (record: string): readonly CellSpot[] => {
    const notice = noticeOf(record)
    const { done = [], stayed = null, opening } = notice ?? {}
    const isBack = notice !== null && opening?.isDone === true && !isDeleting(notice)
    const number = isBack ? numberSpot : null
    return [
      ...[...done, ...(stayed?.code === 'changed' ? stayed.cells : [])].map(({ spot }) => spot),
      ...(number === null ? [] : [number]),
    ]
  }

  /** Why a row that was filled in on its page is not saved: beside its number, for the cell itself may be far off. */
  function heldSign(
    record: string,
    { heldBy }: WritesSeen,
    cells: ReadonlyMap<string, CellOver>,
  ): string | null {
    const wrong = (heldBy.get(record) ?? []).flatMap((spot) => {
      const column = byKey.get(spotKey(spot))
      // One that is asked about says so itself, where it stands beside the number wherever the table is scrolled to.
      const isSaid = column?.frozen === true && cells.get(column.path)?.look === 'asks'
      return column === undefined || isSaid ? [] : [column]
    })
    if (wrong.length === 0) return null
    const names = wrong.map((column) => columnName(column, context))
    return cellsText(locale, 'held_sign', { columns: names.join(context.t('list_separator')) })
  }

  const waitsText: CellWrites['waitsText'] = ({ type, unit, list, label, name }, waits) => {
    // It has no row here, and no heading over it.
    const plain = { path: 'value', label, name, type, unit, list }
    const textOf = (all: readonly Waits[]): string => {
      const values = all.map(({ value }) => {
        const view = cellView({ ...NOBODY, id: '', values: { value } }, plain, context)
        return cellText(view, context) ?? context.t('proposals_empty')
      })
      return [...new Set(values)].join(context.t('list_separator'))
    }
    const [open, outrun] = [
      waits.filter(({ isChanged }) => !isChanged),
      waits.filter(({ isChanged }) => isChanged),
    ]
    return [
      ...(open.length === 0 ? [] : [context.t('proposals_waits', { value: textOf(open) })]),
      ...(outrun.length === 0 ? [] : [context.t('proposals_outrun', { value: textOf(outrun) })]),
    ].join('. ')
  }
  /** What the person has written there since has outrun it as well, whenever the page has read that it waits. */
  const waitsOn = (row: GridRow, column: GridColumn, all: readonly Waits[]): readonly Waits[] =>
    all.map((one) => ({ ...one, isChanged: isOutrun(one, rawValue(row, column)) }))
  const waitingIn = (row: GridRow, seen: WritesSeen): ReadonlyMap<string, string> | undefined => {
    const all = seen.waitsIn(row.id)
    if (all.size === 0) return undefined
    const told = columns.flatMap((column) => {
      const here = all.get(column.path)
      return here === undefined
        ? []
        : [[column.path, waitsText(column, waitsOn(row, column, here))] as const]
    })
    return told.length === 0 ? undefined : new Map(told)
  }

  function made(read: GridRow, seen: WritesSeen): Omit<Kept, 'seen' | 'read'> {
    const known = seen.rowOf(read, view.id)
    const cellsIn = read.isNew === undefined ? written : drawnIn
    const isDeleted = seen.deleted.has(read.id)
    const isGone = isDeleted || seen.closed.has(read.id)
    const isUnsettled = seen.unsettled.has(read.id)
    const drawn = isUnsettled
      ? cellsIn.flatMap(({ column, spot }) => {
          const cell = seen.cellAt(read.id, spot)
          return cell === undefined ? [] : [{ column, spot, cell }]
        })
      : []
    const marked = written.flatMap(({ column }) => {
      const code = warningAt(read, column)
      return code === null ? [] : [[column.path, { look: 'warned' }] as const]
    })
    const changed = newsOf(read.id).map(
      ({ column }) => [column.path, { look: 'news' }] as [string, CellOver],
    )
    const undone = markedIn(read.id).flatMap((spot) => {
      const column = byKey.get(spotKey(spot))
      return column === undefined ? [] : [[column.path, { look: 'undone' }] as const]
    })
    const isWaiting = seen.isOffline || seen.halted !== null
    const undoing = isUnsettled
      ? written.flatMap(({ column, spot }) =>
          seen.isUndoing(read.id, spot)
            ? [[column.path, { look: isWaiting ? 'waiting' : 'saving' }] as const]
            : [],
        )
      : []
    const signs = [...marked, ...changed, ...undone, ...undoing]
    const waits = waitingIn(known, seen)
    if (known === read && !isGone && drawn.length + signs.length === 0 && waits === undefined)
      return { over: null, made: '', values: null }
    const isValue = ({ value }: DrawnCell): boolean => value !== undefined
    const values = drawn.reduce((all, { column, spot, cell }) => {
      if (LOOKS[cell.state] === 'refused') return all
      if (cell.isChange === true)
        return withValueAt(all, spot, drawnLinks(valueAt(all, spot), seen.typedInto(read.id, spot)))
      if (isNamed(column)) return withValueAt(all, spot, drawnName(spot, cell, unnamed))
      return isValue(cell) ? withValueAt(all, spot, cell.value ?? null) : all
    }, known.values)
    // What is typed there stands for what the upload had left, until the server has said what does.
    const typedOver = drawn.flatMap(({ column, cell }) =>
      LOOKS[cell.state] === 'refused' ? [] : [column.path],
    )
    const own = drawn.map(({ column, cell }): [string, CellOver] => {
      const look = LOOKS[cell.state] ?? 'carried'
      const text = isNamed(column) ? typedIn(cell) : cell.text
      if (look !== 'refused') return [column.path, { look }]
      if (asked.missingOf(read.id, column, cell) !== null)
        return [column.path, { look: 'asks', text }]
      const isMissing = cell.isOfRow === true && text === ''
      return [column.path, { look, text, ...(isMissing ? { isMissing } : {}) }]
    })
    const plain = new Set(
      drawn.flatMap(({ column, cell }) =>
        cell.state === 'draft' && cell.isCarried !== true ? [column.path] : [],
      ),
    )
    const inRecord = drawn.flatMap(({ spot, cell }) => (cell.isChange === true ? [spot.field] : []))
    const cells = new Map<string, CellOver>([...signs, ...own.filter(([path]) => !plain.has(path))])
    const sign = isDeleted ? cellsText(locale, 'deleted_sign') : heldSign(read.id, seen, cells)
    return {
      over: {
        ...{ cells, isGone, sign, ...(waits === undefined ? {} : { waits }) },
        row: {
          ...{ ...read, ...known, values, ...marksWithout(known, typedOver) },
          ...(inRecord.length === 0 ? {} : { inRecord }),
        },
      },
      values: known.values,
      made: JSON.stringify([
        ...[known.version, known.key, isGone, sign, [...cells], [...(waits ?? [])]],
        // One may go without another version: a rule was changed, or a day has come.
        ...[known.doubts, known.approved],
        drawn.map(({ cell }) => [
          ...[plainOf(cell.value), cell.text, cell.shown, cell.isChosen],
          ...[cell.isCarried, cell.isChange],
        ]),
      ]),
    }
  }

  function over(read: GridRow): RowOver | null {
    const seen = store.seen()
    const name = rowName(read)
    const before = kept.get(name)
    const isSameRow = before?.read === read
    if (isSameRow && before.seen === seen) return before.over
    const next = made(read, seen)
    const isSame = isSameRow && before.made === next.made && before.values === next.values
    if (kept.size > MOST_KEPT) kept.clear()
    kept.set(name, { ...next, seen, read, over: isSame ? before.over : next.over })
    return isSame ? before.over : next.over
  }

  const valueOf = (row: GridRow, column: GridColumn): CellValue | null => {
    const spot = spotOf(column)
    if (spot === null) return null
    const value = valueAt((over(row)?.row ?? row).values, spot)
    return value === undefined || value === '' ? null : (value as CellValue | null)
  }
  const problemAt = (row: GridRow, column: GridColumn): DrawnCell | null => {
    const cell = drawnAt(row, column)
    return cell !== undefined && LOOKS[cell.state] === 'refused' ? cell : null
  }

  /** A name: the server is asked whom it means, unless it was chosen or stands there already. */
  function commitName(row: GridRow, column: GridColumn, spot: CellSpot, typed: TypedText): void {
    const { text, chosen, picked = [], drops } = typed
    const lookUp = (parts: readonly LookupPart[]): void => {
      store.lookUp(at(row, column), { text, look: lookupOf(column, parts) })
    }
    if (isChosenName(chosen)) {
      const { id, name, shares = false, gives } = chosen
      lastChosen.set(column.path, id)
      const part = {
        ...{ text, id, ...(spot.shares === true ? { shares } : {}) },
        ...(gives === undefined || spotIn(column)?.gives === undefined ? {} : { gives }),
      }
      const look = { ...lookupOf(column, [part]), isChosen: true } as const
      store.lookUp(at(row, column), { text, look, shown: name })
      return
    }
    const read = readCell(text, ruleFor(column), { locale, today: today() })
    if (read.kind === 'value') {
      const agreed = drops === undefined ? {} : { drops }
      store.write(at(row, column), { text, value: read.value, ...agreed })
      return
    }
    const texts = spot.many === true ? partsOf(text) : [text.trim()]
    // One that the server does not read would have all that are asked with it refused.
    if (read.kind === 'lookup' && texts.some((one) => !isAskable(one))) {
      store.refuse(at(row, column), text, { code: MISSING[lookupOf(column, []).of] })
      return
    }
    if (read.kind !== 'lookup' || texts.length === 0) {
      const code = read.kind === 'refused' ? read.code : 'dash_is_not_empty'
      store.refuse(at(row, column), text, { code })
      return
    }
    if (spot.many !== true) {
      lookUp([{ text: read.text }])
      return
    }
    const last = picked.at(-1)
    if (last !== undefined) lastChosen.set(column.path, last.id)
    const there = namesAt(asRead(row).values, spot)
    // Of one that waits there it is known whom it names, also when somebody else has taken that one out since.
    const waiting = (drawnAt(row, column)?.parts ?? []).flatMap(({ id, text: name }) =>
      id === undefined || there.some((one) => one.id === id) ? [] : [{ id, name }],
    )
    lookUp(lookupParts(texts, [...there, ...waiting, ...picked]))
  }

  const linkedIn: CellWrites['linkedIn'] = (row, column) => {
    const spot = spotOf(column)
    if (spot === null) return []
    const { values } = asRead(row)
    const typed = store.seen().typedInto(row.id, spot)
    if (typed.length === 0) return linkedAt(values, spot)
    return linkedAt(withValueAt(values, spot, drawnLinks(valueAt(values, spot), typed)), spot)
  }
  const hidesSome: CellWrites['hidesSome'] = (row, column) => {
    const spot = spotOf(column)
    const value = spot === null ? null : valueAt(asRead(row).values, spot)
    return (value as { readonly hasHidden?: boolean } | null | undefined)?.hasHidden === true
  }
  /** All that was typed there and could not be saved, the last first: a list left open is listed behind another one. */
  const problemsAt = (row: GridRow, column: GridColumn): Problem['cells'] => {
    if (problemAt(row, column) === null) return []
    const { spot } = at(row, column)
    return store
      .seen()
      .problems.filter(({ record }) => record === row.id)
      .flatMap(({ cells }) => cells.filter((cell) => spotKey(cell.spot) === spotKey(spot)))
      .toReversed()
  }
  const saidBefore = (problems: Problem['cells']): readonly LinkWord[] =>
    problems.flatMap(({ links, parts = [], value, text }) =>
      links === undefined || (parts.length === 0 && value !== null)
        ? wordsIn(text)
        : wordsOfWrite(parts, links),
    )
  const changeOf: CellWrites['changeOf'] = (row, column, draft = NOTHING_SAID) =>
    changeNow(linkedIn(row, column), saidBefore(problemsAt(row, column)), draft)
  /**
   * What comes and what goes, and never the whole: the queue is told what it was made of (`links`), and sends only what
   * differs from that (`ownLinkEdit`). What could not be saved before is a part of it: it leaves the list of problems.
   */
  function commitChange(row: GridRow, column: GridColumn, draft: ListDraft): void {
    const [stands, problems] = [linkedIn(row, column), problemsAt(row, column)]
    const before = saidBefore(problems)
    const change = changeNow(stands, before, draft)
    const text = changeText(change)
    // Over one that may have been written also that nothing is to change is something to say.
    const isUnsure = problems.some((one) => one.isUnsure === true)
    const parts = partsAfter(change, stands, isUnsure)
    if (parts === null) {
      // Nothing is left of what was done in it: it is not to be listed as one that was left open.
      store.close(view.id)
      for (const { id } of problems) store.drop(id)
      return
    }
    const links = madeOver(stands, before, draft)
    const own = { isChange: true, links } as const
    if (parts.some((one) => one.id === undefined && !isAskable(one.text))) {
      store.refuse(at(row, column), text, { code: MISSING[lookupOf(column, []).of] }, own)
      return
    }
    if (parts.length > 0) {
      // What stands there is known by its id: its name is not kept. Not of one that was typed: it may not stand there
      // when this is drawn, as when it was taken out on the way and put back.
      const place = at(row, column)
      const typed = store.seen().typedInto(row.id, place.spot)
      const names = typed.flatMap(({ look }) =>
        (look?.parts ?? []).filter((one) => one.text !== ''),
      )
      const named = new Set([...names, ...change.added].map(({ id }) => id))
      const made = new Set(links.map(({ id }) => id))
      const server = new Set(
        idsOnServer(row, column).filter((id) => made.has(id) && !named.has(id)),
      )
      const kept = parts.map((one) =>
        one.id !== undefined && server.has(one.id) ? { ...one, text: '' } : one,
      )
      store.lookUp(place, { text, look: lookupOf(column, kept), ...own })
      return
    }
    if (ruleFor(column).required) store.refuse(at(row, column), text, { code: 'required' }, own)
    else store.write(at(row, column), { text, value: null, ...own })
  }
  const idsOnServer = (row: GridRow, column: GridColumn): readonly string[] => {
    const spot = spotOf(column)
    return spot === null ? [] : linkedAt(asRead(row).values, spot).map(({ id }) => id)
  }

  /** A text that an upload has left stands in the cell, with nothing written over it. */
  const isTextUnder = (row: GridRow, column: GridColumn): boolean =>
    textAt(over(row)?.row ?? row, column.path) !== undefined
  /** The same in a list of links, where it may name several. */
  const redTextIn = (row: GridRow, column: GridColumn): string | undefined => {
    const spot = spotOf(column)
    const isList = spot?.link === true && spot.many === true && spot.slot === undefined
    return isList ? textAt(over(row)?.row ?? row, column.path) : undefined
  }

  function commit(row: GridRow, column: GridColumn, typed: TypedText): void {
    const { text, chosen, isByKey, change } = typed
    const spot = spotOf(column)
    if (spot === null) return
    if (change !== undefined) {
      commitChange(row, column, change)
      return
    }
    // In a row that is still being filled in a cell may be empty, whatever it is.
    if (isDraftRow(row) && text.trim() === '' && chosen === undefined) {
      store.write(at(row, column), { text: '', value: null })
      return
    }
    // Nothing is in the box, and what an upload had left is still under it: only Delete takes that away.
    const isLeft = chosen === undefined && typed.drops === undefined && text.trim() === ''
    if (isLeft && isTextUnder(row, column)) {
      // Nor is it listed as one that was left open.
      store.close(view.id)
      forget(row, column)
      return
    }
    const name = nameOf(row.id, spot)
    const refuse = (code: RefusalCode): void => {
      store.refuse(at(row, column), text, { code })
    }
    if (isNamed(column)) {
      commitName(row, column, spot, typed)
      return
    }
    const write = (value: CellValue | null, isAhead = false): void => {
      if (isAhead && typeof value === 'string') ahead.set(name, value)
      else ahead.delete(name)
      store.write(at(row, column), { text, value })
    }
    if (chosen !== undefined && !isChosenName(chosen)) {
      write(chosen)
      return
    }
    const now = valueOf(row, column)
    const read = readCell(text, ruleFor(column), {
      ...{ locale, today: today() },
      ...(now === null ? {} : { now }),
    })
    // Of what was done, not of what is planned: a warning nobody needs hides the one they do.
    if (read.kind === 'value')
      write(read.value, read.isAhead === true && column.write?.happened === true)
    // Whoever goes elsewhere has not chosen what the list suggests.
    else if (read.kind === 'guess' && isByKey) write(read.suggested)
    else if (read.kind === 'guess') refuse('unknown_option')
    else refuse(read.kind === 'refused' ? read.code : 'not_supported')
  }

  const insist: CellWrites['insist'] = ({ record, column, cell }) => {
    const { id, trouble, value, look, text } = cell
    const isText = trouble?.asks === 'place' && value === undefined && look === undefined
    if (!isText || column === undefined) {
      store.insist(id)
      return
    }
    // Its box went away before anybody had read what was in it: that is done now, as if it was typed there.
    const row = draftRow(record)?.row ?? known(record)
    const spot = spotIn(column)
    if (row !== null) commit(row, column, { text, isByKey: false })
    else if (spot !== null && isNamed(column))
      store.lookUp(
        { view, record, spot, heading: column.name },
        { text, look: lookupOf(column, [{ text: text.trim() }]) },
      )
  }

  function restoreAt(read: GridRow, past: PastCell): RestoreAt | null {
    const column = byKey.get(spotKey(past))
    const spot = column === undefined ? null : spotOf(column)
    if (column === undefined || spot === null || store.seen().closed.has(read.id)) return null
    const row = { ...read, ...asRead(read) }
    const isUndoing = store.seen().isUndoing(row.id, spot)
    return {
      ...{ past, column, spot, row, isUndoing },
      ...{ rule: ruleFor(column), drawn: drawnAt(row, column) },
    }
  }
  const restorable: CellWrites['restorable'] = (row, past) => {
    const found = restoreAt(row, past)
    return found === null ? null : restoreUse(found)
  }
  const restore: CellWrites['restore'] = (read, past) => {
    const found = restoreAt(read, past)
    if (found === null || restoreUse(found) !== 'open') return null
    const { column, spot, rule, row } = found
    const value = oldValue(past.old, column, rule)
    if (value === undefined) return null
    const place = { ...at(row, column), stood: stoodThere(past, row, spot) }
    if (isChosenName(value)) {
      // Whether others see the record with this company nobody has said: the server is asked, and then the person.
      const { id, name } = value
      const look = { ...lookupOf(column, [{ text: name, id }]), isChosen: true } as const
      store.lookUp(place, { text: name, look, shown: name })
      return column.path
    }
    const name = nameOf(row.id, spot)
    const isDay = column.write?.happened === true && typeof value === 'string'
    if (isDay && value > today()) ahead.set(name, value)
    else ahead.delete(name)
    store.write(place, { text: editText(value, rule, locale), value })
    return column.path
  }

  const forget = (row: GridRow, column: GridColumn): boolean => {
    const problem = problemAt(row, column)
    // Of a new row it is all of it that is not saved: one key must not take away what was typed there.
    // Nor what came along: whoever only leaves the cell would have the row saved without it, and nobody has looked.
    if (problem === null || problem.isOfRow === true || problem.isCarried === true) return false
    store.drop(problem.id)
    return true
  }
  const leave: CellWrites['leave'] = (edit) => {
    if (edit !== undefined && box?.edit !== edit) return
    box = null
    store.leave(view.id)
  }

  function textOf(row: GridRow, column: GridColumn): string {
    const spot = spotOf(column)
    const typed = drawnAt(row, column)
    // What comes and what goes is no text of a box: written from there it would be the whole list.
    const cell = typed?.isChange === true ? undefined : typed
    if (spot === null || !isNamed(column))
      return problemAt(row, column)?.text ?? editText(valueOf(row, column), ruleFor(column), locale)
    if (cell?.value === null) return ''
    // Of one that was chosen the text is not its number; what it is called may not be known.
    if (cell !== undefined) return cell.shown ?? (cell.isChosen === true ? '' : cell.text)
    return namesAt(asRead(row).values, spot)
      .map(({ name }) => name)
      .join(SEVERAL)
  }
  const isEmpty = (row: GridRow, column: GridColumn): boolean => {
    const spot = spotOf(column)
    return spot === null || plainOf(valueAt((over(row)?.row ?? row).values, spot)) === ''
  }
  const beside: CellWrites['beside'] = (row, column) => {
    const spot = spotOf(column)
    return spot === null ? 'waits' : rowGrounds(spot, asRead(row), store.seen())
  }
  const ask: CellWrites['ask'] = (row, column, search) => {
    const others = beside(row, column)
    if (others === 'waits') return 'waits'
    const asked = { field: column.path, for: 'write', search, with: others } as const
    return options
      .ask(asked)
      .then((found) => (found === null ? null : withLast(found, lastChosen.get(column.path))))
  }
  const redPartsOf: CellWrites['redPartsOf'] = async (row, column) => {
    const text = redTextIn(row, column)
    const others = text === undefined ? 'waits' : beside(row, column)
    if (text === undefined || others === 'waits' || problemAt(row, column) !== null) return null
    const asked = redTexts(text).filter(isAskable)
    const resolve = asked.map((one) => ({ text: one, with: others }))
    const found = await store.whom(view, { field: column.path, resolve })
    return found === null ? null : { ...redParts(text, asked, found), text }
  }
  const groundOf: CellWrites['groundOf'] = ({ write }) =>
    columns
      .filter(({ write: own, path }) =>
        write?.within?.includes(own === undefined ? path : own.field),
      )
      .map((column) => columnName(column, context))
      .join(', ')

  const asked = missingCells({
    ...{ store, view, columns, locale, spotOf, unnamed, beside },
    valuesOf: (record) => known(record)?.values ?? {},
  })
  const newRows = newRowsOf({
    ...{ store, view, columns, context, create, spotOf: spotIn, unnamed, ruleOf: ruleFor },
    newId: options.newId ?? (() => crypto.randomUUID()),
    isAsked: (record, column) => {
      const spot = spotOf(column)
      const cell = spot === null ? undefined : store.seen().cellAt(record, spot)
      return cell !== undefined && asked.missingOf(record, column, cell) !== null
    },
  })
  const numbered = columns.find(newRows.isNumber)
  const numberSpot = numbered === undefined ? null : spotOf(numbered)
  const isOfRule: CellWrites['isOfRule'] = ({ path }, shown) => {
    if (create?.byRule?.includes(path) !== true || !('value' in shown)) return false
    const preset = create.preset.find((one) => one.path === path)
    return preset === undefined || plainOf(preset.value) !== plainOf(shown.value)
  }
  const shownText: CellWrites['shownText'] = (column, shown) => {
    const spot = spotOf(column)
    if (spot === null) return null
    if ('value' in shown && shown.misfit !== undefined)
      return misfitAfter(context.t, misfitOf(column.type), shown.misfit)
    if ('value' in shown)
      return textIn({ ...NOBODY, id: '', values: withValueAt({}, spot, shown.value) }, column)
    const { typed } = shown
    const { value, text, look } = typed
    if (value === null) return null
    if (isNamed(column))
      return typedName(look?.isChosen === true ? { ...typed, isChosen: true } : typed, unnamed)
    if (value === undefined) return text
    return textIn({ ...NOBODY, id: '', values: withValueAt({}, spot, value) }, column)
  }
  const standsIn: CellWrites['standsIn'] = (record, column) => {
    const row = known(record)
    const spot = spotOf(column)
    if (row !== null) {
      const text = textIn(row, column)
      // As the table beside the card has the row, which need not have the column: that is not an empty cell.
      return text === null && spot !== null && !isToldOf(row.values, spot) ? undefined : text
    }
    // Of a new row the value under the text that could not be read.
    const one = store.seen().newRows.find((other) => other.record === record)
    if (spot === null || one === undefined) return undefined
    const cell = one.cells.find((other) => spotKey(other.spot) === spotKey(spot))
    if (cell?.value == null) return null
    if (isNamed(column))
      return typedName(cell.look?.isChosen === true ? { ...cell, isChosen: true } : cell, unnamed)
    return textIn({ ...NOBODY, id: '', values: withValueAt({}, spot, cell.value) }, column)
  }
  const marked: CellWrites['marked'] = () => {
    const { notice } = store.seen().undoIn(view.id)
    if (notice === null) return null
    if (lastMark?.notice === notice) return lastMark.mark
    const { record, done, stayed, opening, of } = notice
    const isDeleted = opening?.isDone === true && isDeleting(notice)
    const number = opening === undefined || isDeleted || numberSpot === null ? [] : [numberSpot]
    const spots = [...[...done, ...(stayed?.cells ?? [])].map(({ spot }) => spot), ...number]
    const [column] = spots.flatMap((spot) => columnAt(spot, notice.view) ?? [])
    const isThere =
      record !== null && of === undefined && column !== undefined && !NOWHERE.has(stayed?.code)
    const mark = isThere ? { record, key: nameOfRow(record, notice.name), path: column.path } : null
    lastMark = { notice, mark }
    return mark
  }
  const step: CellWrites['step'] = (way) => {
    const open = OPEN_BOX.get(store)
    const isTouched = open?.isTouched() ?? null
    if (open !== undefined && isTouched !== null) {
      if (isTouched && way === 'redo') return 'box_open'
      // Not `cancel`: what could not be saved there before stays in the list.
      open.close(true)
      if (isTouched) return 'done'
    }
    store[way](view)
    return 'done'
  }
  const isUnsavedRow = (record: string): boolean =>
    store.seen().newRows.some((one) => one.record === record && one.openedAt === null)
  const draftRow: CellWrites['draftRow'] = (record) => {
    const one = store.seen().newRows.find((other) => other.record === record)
    return one?.openedAt === null ? { row: newRows.draftOf(record), seen: one } : null
  }
  const numberIn = (record: string): string =>
    (numberSpot === null ? undefined : store.seen().cellAt(record, numberSpot)?.text) ?? ''
  const nameOfRow = (record: string, number = ''): string =>
    isUnsavedRow(record)
      ? cellsText(locale, 'new_row', { number: numberIn(record) }).trim()
      : (known(record)?.key ?? number)

  const cells: CellWrites = {
    ...parts,
    newRows: newRows.rows,
    addRow: (shown, given) => {
      const added = newRows.add(shown, given)
      return added === null || (given === null && !added.isAnother) ? null : added
    },
    draftRow,
    hasPage: (record) => create !== undefined && draftRow(record)?.seen.isSent === false,
    stand: (row) => {
      store.stand(row?.isNew === undefined ? null : row.id)
    },
    entered: (row, column) => {
      // One that could not be read is as good as none: that is not what they want.
      if (isDraftRow(row) && newRows.isNumber(column) && !isEmpty(row, column)) store.accept(row.id)
    },
    discard: store.discard,
    nameOf: nameOfRow,
    isUnsavedRow,
    known,
    ...{
      textOf,
      linkedIn,
      hidesSome,
      changeOf,
      typedIn,
      ask,
      beside,
      groundOf,
      numberIn,
      shownText,
      isOfRule,
      marked,
      step,
    },
    ...{ restorable, restore, insist, redPartsOf },
    ...{ missing: asked.missing, missingIn: asked.missingIn, companyOf: asked.companyOf },
    ...{ seek: asked.seek, seekAgain: asked.seekAgain },
    onShut: (edit, run) => {
      shut = { edit, run }
    },
    ...{ store, view, columns, today, over, valueOf, problemAt, newsOf, warningAt, commit, forget },
    subscribe: store.subscribe,
    seen: store.seen,
    judge: (row, { path, rule }, isApproved) => {
      const heading = columns.find((one) => one.path === path)?.name ?? {}
      const name = row.key === '' ? undefined : row.key
      store.judge({ view, row: seenRow(asRead(row)), path, rule, isApproved, heading, name })
    },
    ruleOf: ruleFor,
    isOpen: () => box !== null,
    saw: (rows, turn) => {
      store.saw(view, rows.map(seenRow), turn)
    },
    draftOf: (edit) => (box?.edit === edit ? box.draft : null),
    open: (edit, row, column, draft) => {
      if (box?.edit === edit) return false
      const before = OPEN_BOX.get(store)
      box = { edit, draft, over: problemAt(row, column)?.id ?? null }
      OPEN_BOX.set(store, mine)
      store.open(at(row, column))
      // The store has listed its text: it is not to be typed into any more.
      if (before !== mine) before?.close(false)
      if (draft.isTouched) store.type(draft.text)
      return true
    },
    drafted: (edit, change) => {
      if (box?.edit !== edit) return
      box = { ...box, draft: { ...box.draft, ...change } }
      // What the box began with by itself is nothing they typed.
      if (change.text !== undefined && box.draft.isTouched) store.type(change.text)
    },
    leave,
    cancel: (row, column) => {
      const over = box?.over
      box = null
      store.close(view.id)
      // An earlier change of a list that was refused while this one was open is not what they leave.
      const problem = problemAt(row, column)
      if (problem?.isChange !== true || problem.id === over) forget(row, column)
    },
    empty: (row, column) => {
      if (ruleFor(column).required && !isDraftRow(row)) return 'required'
      // Empty as it looks, something may be on its way back into it.
      const isUnknown =
        store.seen().mayChange(row.id) || store.seen().isAwaited(row.id, at(row, column).spot)
      if (
        !isEmpty(row, column) ||
        isTextUnder(row, column) ||
        problemAt(row, column) !== null ||
        isUnknown
      ) {
        // All of it goes, unasked: that one which is seen, and not what has come there since.
        const drops = redTextIn(row, column)
        const seen = drops === undefined ? {} : { drops }
        store.write(at(row, column), { text: '', value: null, ...seen })
      }
      return 'done'
    },
    waitsAt: (row, column) =>
      waitsOn(asRead(row), column, store.seen().waitsIn(row.id).get(column.path) ?? []),
    waitsText,
    shownAs: (column, value) => {
      const spot = spotOf(column)
      if (spot === null) return null
      return textIn({ ...NOBODY, id: '', values: withValueAt({}, spot, value) }, column)
    },
    columnAt,
    standsUnder: (row, column) => {
      const spot = spotOf(column)
      const typed = spot === null ? undefined : store.seen().beneath(row.id, spot)
      if (typed !== undefined) return shownText(column, { typed })
      return row.isNew === 'draft'
        ? (standsIn(row.id, column) ?? null)
        : textIn(known(row.id) ?? row, column)
    },
    standsIn,
  }
  remember(cells, [...byKey.keys()])
  return cells
}

export const columnName = ({ name, path }: GridColumn, { locale }: CellContext): string =>
  labelText(name, locale, path)
