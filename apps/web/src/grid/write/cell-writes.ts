import { cellText, cellView, type CellContext } from '../cell-value.ts'
import { labelText } from '../../ui/show.ts'
import type { GridColumn, GridRow } from '../types.ts'
import type { CellOver, EditMode, EditStart, GridWrites, RowOver } from '../writing.ts'
import type { CellRule } from './cell-rule.ts'
import { plainOf, spotKey, valueAt, withValueAt, type CellSpot } from './cell-spot.ts'
import { editText } from './edit-text.ts'
import type { Meanwhile } from './known-rows.ts'
import { readCell, type CellValue } from './read-cell.ts'
import type { RefusalCode } from './refusal-text.ts'
import type { WriteView } from './write-state.ts'
import type { CellAt, WriteStore } from './write-store.ts'
import type { DrawnCell, SeenRow, WritesSeen } from './writes-seen.ts'

// Between the cells of one table and the queue of its project (decision 0024): what a cell is opened with,
// what is made of the text in it, and how a row looks while something of it waits. It knows no React.

export interface TypedText {
  readonly text: string
  /** Chosen from a list: nothing is read. */
  readonly chosen?: CellValue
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
}

export interface News {
  readonly column: GridColumn
  readonly value: string | null
}

export interface CellWrites extends GridWrites {
  readonly store: WriteStore
  readonly view: WriteView
  readonly columns: readonly GridColumn[]
  readonly seen: () => WritesSeen
  readonly ruleOf: (column: GridColumn) => CellRule
  /** What the box begins with. */
  readonly textOf: (row: GridRow, column: GridColumn) => string
  /** What stands in the cell, with what waits to be saved. */
  readonly valueOf: (row: GridRow, column: GridColumn) => CellValue | null
  /** Rows of a list, and when they were asked for (`turn` of the store). */
  readonly saw: (rows: readonly GridRow[], turn: number) => void
  /** The day it is in the project. */
  readonly today: () => string
  readonly isOpen: () => boolean

  /** What is in the box of this edit; null: it was not opened yet, or is over. */
  readonly draftOf: (edit: EditStart) => Draft | null
  /** False: it is open already, and its box was only drawn anew. */
  readonly open: (edit: EditStart, row: GridRow, column: GridColumn, draft: Draft) => boolean
  readonly drafted: (edit: EditStart, change: Partial<Draft>) => void
  readonly commit: (row: GridRow, column: GridColumn, typed: TypedText) => void
  readonly cancel: (row: GridRow, column: GridColumn) => void
  /** Without `edit`: whichever is open. */
  readonly leave: (edit?: EditStart) => void

  /** The record as it was read last, also when it is in no list; null: it was not since the page is there. */
  readonly known: (record: string) => GridRow | null
  readonly columnAt: (spot: CellSpot) => GridColumn | undefined
  /** What stands in the cell for others; null: it is empty, undefined: nobody can say. */
  readonly standsIn: (record: string, column: GridColumn) => string | null | undefined
  /** A value as the table shows it; null: it is empty. */
  readonly shownAs: (column: GridColumn, value: CellValue | null) => string | null
  readonly problemAt: (row: GridRow, column: GridColumn) => DrawnCell | null
  readonly newsOf: (record: string) => readonly News[]
  /** Why a cell that was saved is marked. */
  readonly warningAt: (
    row: GridRow,
    column: GridColumn,
  ) => 'ahead' | 'party_missing' | 'file_missing' | null
}

/** Only the kit makes them. */
export const cellWrites = (writes: GridWrites): CellWrites => writes as CellWrites

export const spotOf = ({ write }: GridColumn): CellSpot | null => {
  if (write === undefined) return null
  const { field, item, slot, link, many, key, shares } = write
  return { field, item, slot, link, many, key, shares }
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
export const seenRow = ({ id, version, key, closed, can, values }: GridRow): SeenRow => ({
  ...{ id, version, key, closed, values },
  ...(can === undefined ? {} : { can }),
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
  readonly parts: Pick<GridWrites, 'CellEditor' | 'CellTip' | 'WriteStatus' | 'ProblemList'>
}

interface Kept {
  readonly seen: WritesSeen
  readonly read: GridRow
  readonly over: RowOver | null
  /** What it was made of: when that is the same, so is it. */
  readonly made: string
  readonly values: GridRow['values'] | null
}

const MOST_KEPT = 1000
const LOOKS: Readonly<Record<DrawnCell['state'], CellOver['look']>> = {
  ...{ saving: 'saving', waiting: 'waiting', refused: 'refused', asked: 'refused' },
}
const WARNINGS: ReadonlySet<string> = new Set(['party_missing', 'file_missing'])
const NOBODY = { version: -1, key: '', values: {}, closed: [] }

export function createCellWrites(options: CellWritesOptions): CellWrites {
  const { store, view, columns, context, today, parts } = options
  const { locale } = context
  const written = columns.flatMap((column) => {
    const spot = spotOf(column)
    return spot === null ? [] : [{ column, spot, key: spotKey(spot) }]
  })
  const byKey = new Map(written.map((one) => [one.key, one.column]))
  const rules = new Map(columns.map((column) => [column, ruleOf(column, context)]))
  const ruleFor = (column: GridColumn): CellRule => rules.get(column) ?? ruleOf(column, context)
  /** Days after today that were typed here, by record and spot. */
  const ahead = new Map<string, string>()
  const kept = new Map<string, Kept>()
  let box: { readonly edit: EditStart; readonly draft: Draft } | null = null

  const nameOf = (record: string, spot: CellSpot): string => `${record}|${spotKey(spot)}`
  const drawnAt = (row: GridRow, column: GridColumn): DrawnCell | undefined => {
    const spot = spotOf(column)
    return spot === null ? undefined : store.seen().cellAt(row.id, spot)
  }
  const asRead = (row: GridRow): GridRow => store.seen().rowOf(row, view.id)
  const at = (row: GridRow, column: GridColumn): CellAt => {
    const spot = spotOf(column)
    if (spot === null) throw new Error('nobody writes in this column')
    return { view, record: row.id, spot, row: seenRow(asRead(row)) }
  }

  const warningAt: CellWrites['warningAt'] = (row, column) => {
    const spot = spotOf(column)
    if (spot === null) return null
    const day = ahead.get(nameOf(row.id, spot))
    if (day !== undefined && valueAt(asRead(row).values, spot) === day) return 'ahead'
    const own = store.seen().warnings.get(row.id) ?? []
    const found = own.find(({ code, path }) => WARNINGS.has(code) && path === spot.field)
    return (found?.code as 'party_missing' | 'file_missing' | undefined) ?? null
  }

  const textIn = (row: GridRow, column: GridColumn): string | null =>
    cellText(cellView(row, column, context), context)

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
      const isMine = spot !== null && mine.has(spotKey(spot))
      return isMine || value === textIn(then, column) ? [] : [{ column, value }]
    })
    news.set(said, found)
    return found
  }

  function made(read: GridRow, seen: WritesSeen): Omit<Kept, 'seen' | 'read'> {
    const known = seen.rowOf(read, view.id)
    const isGone = seen.closed.has(read.id)
    const isUnsettled = seen.unsettled.has(read.id)
    const drawn = isUnsettled
      ? written.flatMap(({ column, spot }) => {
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
    if (known === read && !isGone && drawn.length + marked.length + changed.length === 0)
      return { over: null, made: '', values: null }
    const isValue = ({ value }: DrawnCell): boolean => value !== undefined
    const values = drawn.reduce(
      (all, { spot, cell }) =>
        LOOKS[cell.state] !== 'refused' && isValue(cell)
          ? withValueAt(all, spot, cell.value ?? null)
          : all,
      known.values,
    )
    const own = drawn.map(({ column, cell }): [string, CellOver] => {
      const look = LOOKS[cell.state]
      return [column.path, look === 'refused' ? { look, text: cell.text } : { look }]
    })
    const cells = new Map<string, CellOver>([...marked, ...changed, ...own])
    return {
      over: { row: { ...read, ...known, values }, cells, isGone },
      values: known.values,
      made: JSON.stringify([
        ...[known.version, known.key, isGone, [...cells]],
        drawn.map(({ cell }) => plainOf(cell.value)),
      ]),
    }
  }

  function over(read: GridRow): RowOver | null {
    const seen = store.seen()
    const before = kept.get(read.id)
    const isSameRow = before?.read === read
    if (isSameRow && before.seen === seen) return before.over
    const next = made(read, seen)
    const isSame = isSameRow && before.made === next.made && before.values === next.values
    if (kept.size > MOST_KEPT) kept.clear()
    kept.set(read.id, { ...next, seen, read, over: isSame ? before.over : next.over })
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

  function commit(row: GridRow, column: GridColumn, { text, chosen, isByKey }: TypedText): void {
    const spot = spotOf(column)
    if (spot === null) return
    const name = nameOf(row.id, spot)
    const refuse = (code: RefusalCode): void => {
      store.refuse(at(row, column), text, { code })
    }
    const write = (value: CellValue | null, isAhead = false): void => {
      if (isAhead && typeof value === 'string') ahead.set(name, value)
      else ahead.delete(name)
      store.write(at(row, column), { text, value })
    }
    if (chosen !== undefined) {
      write(chosen)
      return
    }
    const now = valueOf(row, column)
    const read = readCell(text, ruleFor(column), {
      ...{ locale, today: today() },
      ...(now === null ? {} : { now }),
    })
    if (read.kind === 'value') write(read.value, read.isAhead)
    // Whoever goes elsewhere has not chosen what the list suggests.
    else if (read.kind === 'guess' && isByKey) write(read.suggested)
    else if (read.kind === 'guess') refuse('unknown_option')
    else refuse(read.kind === 'refused' ? read.code : 'not_supported')
  }

  const forget = (row: GridRow, column: GridColumn): boolean => {
    const problem = problemAt(row, column)
    if (problem === null) return false
    store.drop(problem.id)
    return true
  }
  const leave: CellWrites['leave'] = (edit) => {
    if (edit !== undefined && box?.edit !== edit) return
    box = null
    store.leave()
  }

  return {
    ...parts,
    ...{ store, view, columns, today, over, valueOf, problemAt, newsOf, warningAt, commit, forget },
    subscribe: store.subscribe,
    seen: store.seen,
    ruleOf: ruleFor,
    isOpen: () => box !== null,
    saw: (rows, turn) => {
      store.saw(view, rows.map(seenRow), turn)
    },
    textOf: (row, column) =>
      problemAt(row, column)?.text ?? editText(valueOf(row, column), ruleFor(column), locale),
    draftOf: (edit) => (box?.edit === edit ? box.draft : null),
    open: (edit, row, column, draft) => {
      if (box?.edit === edit) return false
      box = { edit, draft }
      store.open(at(row, column))
      if (draft.isTouched) store.type(draft.text)
      return true
    },
    drafted: (edit, change) => {
      if (box?.edit !== edit) return
      box = { edit, draft: { ...box.draft, ...change } }
      if (change.text !== undefined) store.type(change.text)
    },
    leave,
    cancel: (row, column) => {
      box = null
      store.close()
      forget(row, column)
    },
    empty: (row, column) => {
      if (ruleFor(column).required) return 'required'
      if (valueOf(row, column) !== null || problemAt(row, column) !== null)
        store.write(at(row, column), { text: '', value: null })
      return 'done'
    },
    known: (record) => {
      const row = store.seen().rowOf({ ...NOBODY, id: record }, view.id)
      return row.version < 0 ? null : row
    },
    shownAs: (column, value) => {
      const spot = spotOf(column)
      if (spot === null) return null
      return textIn({ ...NOBODY, id: '', values: withValueAt({}, spot, value) }, column)
    },
    columnAt: (spot) => byKey.get(spotKey(spot)),
    standsIn: (record, column) => {
      const row = store.seen().rowOf({ ...NOBODY, id: record }, view.id)
      return row.version < 0 ? undefined : textIn(row, column)
    },
  }
}

export const columnName = ({ name, path }: GridColumn, { locale }: CellContext): string =>
  labelText(name, locale, path)
