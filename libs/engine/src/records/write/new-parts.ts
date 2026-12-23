/** The links and table rows of a new record, as they are stored; the history names them by their ids. */
import { randomUUID } from 'node:crypto'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import type { LinkChange, LinkEntry } from '../model/links.ts'
import type { TableChange, WrittenRow } from '../model/tables.ts'
import type { NewRecord } from './settled-row.ts'

/** Values beside each other, and which of them the engine wrote. */
export interface Cells {
  readonly data: JsonObject
  readonly filled: ReadonlySet<string>
}

export interface NewLink extends Cells {
  readonly id: string
  readonly field: string
  readonly to: string
  readonly position: number
}

export interface NewTableRow extends Cells {
  readonly id: string
  readonly field: string
  readonly rowKey: string
  readonly position: number
}

/** Without what is empty: that has no place in the database. */
export function cellsOf(
  written: Readonly<Record<string, JsonValue | null>>,
  filled: JsonObject,
): Cells {
  const own = Object.entries(written).filter((e): e is [string, JsonValue] => e[1] !== null)
  return { data: { ...filled, ...Object.fromEntries(own) }, filled: new Set(Object.keys(filled)) }
}

type Placed = LinkEntry & { readonly position: number }

function placed(change: LinkChange): readonly Placed[] {
  switch (change.form) {
    case 'one':
      return change.to === null ? [] : [{ ...change.to, position: 0 }]
    case 'replace':
      return change.to.map((entry, position) => ({ ...entry, position }))
    case 'slots':
      return change.set.flatMap(({ slot, to }) => (to === null ? [] : [{ ...to, position: slot }]))
    case 'edit': {
      // those without a place come after the ones that have one
      const last = change.add.reduce((max, { position }) => Math.max(max, position ?? -1), -1)
      const unplaced = change.add.filter(({ position }) => position === null)
      return change.add.map((entry) => ({
        ...entry,
        position: entry.position ?? last + 1 + unplaced.indexOf(entry),
      }))
    }
  }
}

export const newLinks = ({ write }: Pick<NewRecord, 'write'>): readonly NewLink[] =>
  [...write.links].flatMap(([field, change]) =>
    placed(change).map(({ target, through, filled, position }) => ({
      ...{ id: randomUUID(), field, to: target, position },
      ...cellsOf(through, filled),
    })),
  )

/** The rows of a table without a list are named by their id. */
const keyed = (change: TableChange): readonly (readonly [string | null, WrittenRow])[] =>
  change.form === 'free' ? change.add.map((row) => [null, row] as const) : [...change.set]

/** `item`: of a table that has a row for each option. */
export function newTableRow(
  field: string,
  item: string | null,
  { values, filled }: WrittenRow,
  position: number,
): NewTableRow {
  const id = randomUUID()
  return { id, field, rowKey: item ?? id, position, ...cellsOf(values, filled) }
}

export const newTableRows = ({ write }: Pick<NewRecord, 'write'>): readonly NewTableRow[] =>
  [...write.tables].flatMap(([field, change]) =>
    keyed(change).map(([item, row], position) => newTableRow(field, item, row, position)),
  )
