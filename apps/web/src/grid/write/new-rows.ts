import { columnUse } from '../cell-use.ts'
import type { CellContext } from '../cell-value.ts'
import type { GridColumn, GridCreate, GridRow } from '../types.ts'
import type { AddedRow } from '../writing.ts'
import { drawnName, isNamed, lookupOf, namesAt } from './cell-names.ts'
import { openIn, type CellRule } from './cell-rule.ts'
import { plainOf, spotKey, valueAt, withValueAt, type CellSpot } from './cell-spot.ts'
import { editText } from './edit-text.ts'
import { besideIn } from './found-beside.ts'
import { openOnly, type Gives } from './given.ts'
import { isGoneFrom } from './gone-cells.ts'
import type { Beside } from './lookup.ts'
import { nextNumber } from './next-number.ts'
import type { CarriedText, NewCell, Trouble } from './pending.ts'
import { readCell, type CellValue } from './read-cell.ts'
import type { WriteStore } from './write-store.ts'
import type { WriteView } from './write-state.ts'
import type { DrawnCell, NewRowSeen, WritesSeen } from './writes-seen.ts'

// The rows under a table (decision 0024, section 5): which there are, and what another one begins with. What the
// definition says of it comes with the table; no type of record, field or package is known here.

/** One value for a column, as a filter of the table has it. */
export type GivenValues = Readonly<Record<string, unknown>>

export interface NewRowsOptions {
  readonly store: WriteStore
  readonly view: WriteView
  readonly columns: readonly GridColumn[]
  readonly context: CellContext
  readonly create: GridCreate | undefined
  readonly spotOf: (column: GridColumn) => CellSpot | null
  readonly ruleOf: (column: GridColumn) => CellRule
  readonly newId: () => string
  /** What stands for a record of which nobody knows what it is called. */
  readonly unnamed: string
  /** What is typed there is a number that can be opened from the table: nothing is wrong with it. */
  readonly isAsked: (record: string, column: GridColumn) => boolean
}

export interface NewRows {
  /** In their order. A record that was opened before `since` is in the list. The same objects while nothing changes. */
  readonly rows: (since: number) => readonly GridRow[]
  /**
   * Another one under these, with what comes along from the last of them; the last itself when nothing was typed into
   * it yet. `given`: the button was pressed, in a table that shows only these. Null: this person adds none.
   */
  readonly add: (
    shown: readonly GridRow[],
    given: GivenValues | null,
  ) => (AddedRow & { readonly isAnother: boolean }) | null
  /** Of one that is no record yet; the same object for as long as it is none. */
  readonly draftOf: (record: string) => GridRow
  /** The cell people know the record by. */
  readonly isNumber: (column: GridColumn) => boolean
}

interface Begun {
  readonly cells: ReadonlyMap<string, NewCell>
  readonly waits: ReadonlyMap<string, CarriedText>
}
const NOTHING: Begun = { cells: new Map(), waits: new Map() }

/** What the cell begins with, as `plainOf` has it; also of a record of which more is asked than which one it is. */
function plainIn({ cells, waits }: Begun, key: string): string {
  const cell = cells.get(key)
  if (cell !== undefined) return plainOf(cell.value)
  const { cell: known, trouble = null } = waits.get(key) ?? {}
  const [part, ...more] = known?.look?.parts ?? []
  return trouble === null && more.length === 0 ? plainOf(part?.id) : ''
}

/** Of a name: what it was called there, the cell it came with, and beside what it was found. */
interface Along {
  readonly name?: string | undefined
  readonly on?: string | undefined
  readonly beside?: Beside | undefined
  readonly gives?: Gives | undefined
}

const isUsed = (value: unknown): boolean => plainOf(value) !== ''

/** Of a name whose record is known: as before anything was asked about it. */
const unread = ({ spot, text, look, shown, on }: NewCell): NewCell => ({
  ...{ spot, text, isCarried: true },
  ...(look === undefined ? {} : { look }),
  ...(shown === undefined ? {} : { shown }),
  ...(on === undefined ? {} : { on }),
})

/**
 * What is wrong with the cell itself; not that the number of its row is taken or that it has come back there, nor what is only a question: that
 * somebody else has changed that row says nothing of this one.
 */
function wrongIn({ state, trouble }: DrawnCell): Trouble | null {
  if ((state !== 'refused' && state !== 'asked') || trouble === null) return null
  const isOfThatRow = trouble.code === 'key_taken' || trouble.code === 'came_back'
  return isOfThatRow || trouble.asks !== undefined ? null : { code: trouble.code }
}

/** What a record of the rows under the table was given, where it still links the same one. */
const gaveIn = (
  { newRows }: WritesSeen,
  record: string,
  spot: CellSpot,
  id: string,
): Gives | undefined => {
  const gave = newRows.find((one) => one.record === record)?.gave
  const cell = gave?.find((one) => spotKey(one.spot) === spotKey(spot))
  return cell?.value === id ? cell.look?.parts[0]?.gives : undefined
}

export function newRowsOf(options: NewRowsOptions): NewRows {
  const { store, view, columns, context, create, spotOf, ruleOf, newId, unnamed } = options
  const { isAsked } = options
  const { locale } = context
  const comesAlong = (path: string): boolean => create?.byRule?.includes(path) !== true
  const byPath = new Map(columns.map((column) => [column.path, column]))
  const isLocked = (path: string): boolean =>
    create?.preset.some((one) => one.path === path && one.locked === true) === true
  /** What this person types into a new row. */
  const typed = columns.filter(
    ({ path, write }) => write !== undefined && write.only !== 'update' && !isLocked(path),
  )
  const numbered =
    typed.find(({ path }) => path === create?.next) ??
    typed.findLast(({ write }) => write?.key === true && write.link !== true)
  const number = numbered === undefined ? null : spotOf(numbered)
  const spotsOf = (some: readonly GridColumn[]): readonly CellSpot[] => [
    ...new Map(
      some.flatMap((column) => {
        const spot = spotOf(column)
        return spot === null ? [] : [[spotKey(spot), spot] as const]
      }),
    ).values(),
  ]
  const needs = spotsOf(typed.filter(({ write }) => write?.required === true))
  const writable = [...new Set(typed.flatMap(({ write }) => write?.field ?? []))]

  /** A value that nobody has typed. Of a linked record its name is shown, and never kept with the text. */
  function cellOf(
    column: GridColumn,
    spot: CellSpot,
    value: CellValue,
    { name, on, beside, gives }: Along = {},
  ): NewCell {
    const along = { isCarried: true, ...(on === undefined ? {} : { on }) } as const
    if (!isNamed(column))
      return { spot, text: editText(value, ruleOf(column), locale), value, ...along }
    const look = {
      ...lookupOf(column, [
        {
          ...{ text: '', id: typeof value === 'string' ? value : '' },
          ...(gives === undefined ? {} : { gives }),
        },
      ]),
      isChosen: true,
    } as const
    const found = beside === undefined ? {} : { beside }
    const shown = name === undefined ? {} : { shown: name }
    return { spot, text: '', value, look, ...shown, ...found, ...along }
  }

  /** Without the options that are turned off: they are not carried on, and the cell stays empty (decision 179). */
  const stillOpen = (column: GridColumn, value: CellValue | null): CellValue | null =>
    openOnly(value, openIn(ruleOf(column)))

  /**
   * What stands in a cell of the row before. Also what is wrong there, with why: left out, it would be missing in a row
   * that is saved, and nobody would be told.
   */
  function along(
    seen: WritesSeen,
    row: GridRow,
    column: GridColumn,
    on?: string,
  ): CarriedText | null {
    const spot = spotOf(column)
    if (spot === null || (spot.link === true && spot.many === true)) return null
    const cell = seen.cellAt(row.id, spot)
    if (cell !== undefined) {
      const { value, text, look, shown, isChosen } = cell
      const trouble = wrongIn(cell)
      // Its column is gone: it is not wanted in the next row either.
      if (isGoneFrom(cell, spot)) return null
      // Nor what was typed under another name: nobody has said that it is meant for this one.
      if (cell.renamedTo !== undefined) return null
      if (trouble?.code === 'inactive_option') return null
      if (value === undefined) {
        if (look === undefined && trouble === null) return null
        const named = {
          ...(look === undefined ? {} : { look }),
          ...(shown === undefined ? {} : { shown }),
        }
        const from = { isCarried: true, ...(on === undefined ? {} : { on }) } as const
        return { cell: { spot, text, ...named, ...from }, trouble }
      }
      if (value === null || !isUsed(value)) return null
      const name = shown ?? (isChosen === true ? undefined : text)
      const { beside, gives } = cell
      const open = stillOpen(column, value)
      if (open === null) return null
      return { cell: cellOf(column, spot, open, { on, name, beside, gives }), trouble }
    }
    if (row.isNew === 'draft') return null
    if (isNamed(column)) {
      const [one] = namesAt(row.values, spot)
      // As it was read: another drawing may have been typed there, and is not saved yet.
      const beside = besideIn(row.values, spot)
      return one === undefined || one.id === ''
        ? null
        : {
            cell: cellOf(column, spot, one.id, {
              ...{ on, name: one.name, beside },
              gives: gaveIn(seen, row.id, spot, one.id),
            }),
            trouble: null,
          }
    }
    const value = stillOpen(column, (valueAt(row.values, spot) ?? null) as CellValue | null)
    return value !== null && isUsed(value)
      ? { cell: cellOf(column, spot, value, { on }), trouble: null }
      : null
  }

  const withCell = (begun: Begun, { cell, trouble }: CarriedText): Begun => {
    const key = spotKey(cell.spot)
    // Whether with this company others will see the record is asked of every row, however it came there; and what a
    // drawing gives to the row is what that has, not what stood in the row before.
    const { shares, gives } = cell.spot
    const isAsked =
      (shares === true || gives !== undefined) && cell.isFixed !== true && cell.look !== undefined
    if (cell.value !== undefined && trouble === null && !isAsked)
      return { ...begun, cells: new Map([...begun.cells, [key, cell]]) }
    const one = { cell: isAsked ? unread(cell) : cell, trouble }
    return { ...begun, waits: new Map([...begun.waits, [key, one]]) }
  }

  const carried = (seen: WritesSeen, row: GridRow): Begun =>
    (create?.carry ?? []).reduce((begun, { path, with: others = [] }) => {
      const column = typed.find((one) => one.path === path)
      const spot = column === undefined ? null : spotOf(column)
      if (column === undefined || spot === null) return begun
      const found = [
        along(seen, row, column),
        ...others.map((other) => {
          const beside = typed.find((one) => one.path === other)
          return beside === undefined ? null : along(seen, row, beside, spotKey(spot))
        }),
      ]
      return found.reduce((all, one) => (one === null ? all : withCell(all, one)), begun)
    }, NOTHING)

  /**
   * Only these are shown: another record in the cell than the one that came along, and what hangs on that goes. The same
   * one stays as it came, with all that is known of it.
   */
  const givenTo = (begun: Begun, given: GivenValues): Begun =>
    Object.entries(given).reduce((all, [path, value]) => {
      const column = comesAlong(path) ? typed.find((one) => one.path === path) : undefined
      const spot = column === undefined ? null : spotOf(column)
      if (column === undefined || spot === null || !isUsed(value)) return all
      if (stillOpen(column, value as CellValue) === null) return all
      const key = spotKey(spot)
      if (plainIn(all, key) === plainOf(value)) return all
      const stays = (at: string, { on }: NewCell): boolean => at !== key && on !== key
      return withCell(
        {
          cells: new Map([...all.cells].filter(([at, cell]) => stays(at, cell))),
          waits: new Map([...all.waits].filter(([at, { cell }]) => stays(at, cell))),
        },
        { cell: cellOf(column, spot, value as CellValue), trouble: null },
      )
    }, begun)

  /** What the server would write by itself: shown, so that nobody looks for it. */
  const preset = (begun: Begun): Begun =>
    (create?.preset ?? []).reduce((all, { path, value, locked = false }) => {
      const column = byPath.get(path)
      if (column === undefined || !isUsed(value)) return all
      const spot = spotOf(column) ?? { field: path }
      const key = spotKey(spot)
      const isThere = all.cells.has(key) || all.waits.has(key)
      // The default of the row before is not a value somebody has given this one.
      const isSame = plainOf(all.cells.get(key)?.value) === plainOf(value)
      if (!locked && isThere && !isSame) return all
      const cell = cellOf(column, spot, value as CellValue)
      // Whose the record is is said all the same: with some companies others will see it, and that is asked.
      const origin = locked
        ? ({ isFixed: true } as const)
        : isNamed(column)
          ? {}
          : ({ isPreset: true } as const)
      return withCell(all, { cell: { ...cell, ...origin }, trouble: null })
    }, begun)

  function counted(begun: Begun, seen: WritesSeen, row: GridRow): Begun {
    const column = typed.find(({ path }) => path === create?.next)
    if (column === undefined || number === null) return begun
    const cell = seen.cellAt(row.id, number)
    const value = cell === undefined ? valueAt(row.values, number) : cell.value
    const text = typeof value === 'string' || typeof value === 'number' ? String(value) : ''
    const next = nextNumber(text)
    if (next === null) return begun
    const read = readCell(next, ruleOf(column), { locale, today: '' })
    return read.kind === 'value' && read.value !== null
      ? withCell(begun, { cell: cellOf(column, number, read.value), trouble: null })
      : begun
  }

  const drafts = new Map<string, GridRow>()
  const draftRow = (record: string): GridRow => {
    const found = drafts.get(record) ?? {
      ...{ id: record, version: 0, key: '', values: {}, closed: [], isNew: 'draft' as const },
      can: { delete: false, assign: false, writable },
    }
    drafts.set(record, found)
    return found
  }
  /** A record this person has opened and does not see: as they have typed it. */
  const unseen = ({ record, cells }: NewRowSeen): GridRow => ({
    ...{ id: record, version: 0, key: '', closed: [], isNew: 'saved' },
    values: cells.reduce((all, cell) => {
      const column = columns.find(
        (one) => spotKey(spotOf(one) ?? { field: '' }) === spotKey(cell.spot),
      )
      const { spot, text, value = null, shown } = cell
      const isName = column !== undefined && isNamed(column)
      const named = { text, value, ...(shown === undefined ? {} : { shown }) }
      return withValueAt(all, spot, isName ? drawnName(spot, named, unnamed) : value)
    }, {}),
  })
  const [records, deleted] = [new WeakMap<object, GridRow>(), new WeakMap<object, GridRow>()]
  function rowOf(one: NewRowSeen): GridRow {
    if (one.openedAt === null) return draftRow(one.record)
    const row = recordRow(one)
    if (!store.seen().deleted.has(one.record)) return row
    const found = deleted.get(row) ?? { ...row, isNew: 'deleted' }
    deleted.set(row, found)
    return found
  }
  function recordRow(one: NewRowSeen): GridRow {
    const from = one.row ?? one.cells
    const found =
      records.get(from) ??
      (one.row === null
        ? unseen(one)
        : {
            ...{ id: one.row.id, version: one.row.version, key: one.row.key ?? '' },
            ...{ values: one.row.values, closed: one.row.closed, isNew: 'saved' as const },
            ...(one.row.can === undefined ? {} : { can: one.row.can }),
          })
    records.set(from, found)
    return found
  }

  /** The list was read before it was there, or while it was deleted; an earlier or a later one has it. */
  const isUnder = ({ openedAt, away }: NewRowSeen, since: number): boolean =>
    openedAt === null || openedAt > since || away.some(({ from, to }) => from < since && since < to)

  let last: readonly GridRow[] = []
  const rows = (since: number): readonly GridRow[] => {
    const now = store
      .seen()
      .newRows.filter((one) => one.view === view.id && isUnder(one, since))
      .map(rowOf)
    if (now.length !== last.length || now.some((row, at) => row !== last[at])) last = now
    return last
  }

  /**
   * Where typing begins: the first part of the number that is not there or is wrong, or else the last of them. What the
   * row before did without is passed over: a weld may have no spool. A number that is asked about is not wrong: whoever
   * types one row after the other is not to be stopped by it.
   */
  function pathIn(
    row: GridRow,
    isFirst: boolean,
    stands: (spot: CellSpot, column: GridColumn) => 'value' | 'wrong' | 'nothing',
  ): string | null {
    const open = columns.filter((column) => columnUse(row, column) === 'open')
    const found =
      open.find((column) => {
        const { key, required = false } = column.write ?? {}
        const spot = key === true ? spotOf(column) : null
        const now = spot === null ? 'value' : stands(spot, column)
        return now === 'wrong' || (now === 'nothing' && (isFirst || required))
      }) ??
      open.find((column) => column === numbered) ??
      open[0]
    return found?.path ?? null
  }

  const add: NewRows['add'] = (all, given) => {
    if (create === undefined) return null
    const seen = store.seen()
    // Nothing comes along from one that is deleted, and its number is free.
    const shown = all.filter(({ isNew }) => isNew !== 'deleted')
    const before = shown.at(-1)
    const known = seen.newRows.find(({ record }) => record === before?.id)
    if (before !== undefined && known?.openedAt === null && !known.isBegun) {
      const path = pathIn(before, shown.length === 1, (spot, column) => {
        const cell = seen.cellAt(before.id, spot)
        const isRefused = cell?.state === 'refused' || cell?.state === 'asked'
        if (isRefused && !isAsked(before.id, column)) return 'wrong'
        const isThere = cell !== undefined && (cell.value === undefined || isUsed(cell.value))
        return isThere ? 'value' : 'nothing'
      })
      return path === null ? null : { row: before, path, isAnother: false }
    }
    const from = before === undefined ? NOTHING : counted(carried(seen, before), seen, before)
    const row = preset(given === null ? from : givenTo(from, given))
    const record = newId()
    const place = Math.max(0, ...seen.newRows.map((one) => one.place)) + 1
    const next = draftRow(record)
    const path = pathIn(next, before === undefined, (spot, column) => {
      const key = spotKey(spot)
      const waits = row.waits.get(key)
      if (waits !== undefined) {
        const isRight =
          waits.trouble === null || (before !== undefined && isAsked(before.id, column))
        return isRight ? 'value' : 'wrong'
      }
      return isUsed(row.cells.get(key)?.value) ? 'value' : 'nothing'
    })
    if (path === null) return null
    const headed = (cell: NewCell): NewCell => {
      const key = spotKey(cell.spot)
      const column = columns.find((one) => spotKey(spotOf(one) ?? { field: one.path }) === key)
      return column === undefined ? cell : { ...cell, heading: column.name }
    }
    store.begin(
      { view, record },
      {
        cells: [...row.cells.values()].map(headed),
        waits: [...row.waits.values()].map((one) => ({ ...one, cell: headed(one.cell) })),
        info: { place, needs, number },
      },
    )
    return { row: next, path, isAnother: true }
  }
  return { rows, add, draftOf: draftRow, isNumber: (column) => column === numbered }
}
