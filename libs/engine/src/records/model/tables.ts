/** What a request does to the rows of a table (decision 0019 §2, "Tablo"). */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import type { Ask } from './asks.ts'
import { errorAt, nameTold } from './errors.ts'
import type { FieldCode, FieldError, Place } from './errors.ts'
import { rowId } from './ids.ts'
import { LIMITS } from './limits.ts'
import { readParts } from './parts.ts'
import type { Missing, Parts } from './parts.ts'
import type { TableField } from './types.ts'

type Cells = Readonly<Record<string, JsonValue | null>>

export interface NewRow {
  readonly values: Cells
  /** Defaults. */
  readonly filled: JsonObject
}

export type TableChange =
  | {
      readonly form: 'free'
      readonly add: readonly NewRow[]
      readonly update: readonly { readonly row: string; readonly values: Cells }[]
      readonly remove: readonly string[]
    }
  /** Rows that belong to an option; `filled` only for one that has no row yet. */
  | { readonly form: 'items'; readonly set: ReadonlyMap<string, NewRow> }

/** The cells of a table as they are, by the id of the row, or by its item. */
export type RowsNow = ReadonlyMap<string, JsonObject>

export interface TableRequest {
  readonly field: TableField
  readonly sees: (path: string) => boolean
  /** Null: the record is new. */
  readonly now: RowsNow | null
  readonly required: (missing: readonly Missing[]) => readonly FieldError[]
}

export interface CheckedTable {
  readonly errors: readonly FieldError[]
  readonly asks: readonly Ask[]
  /** Null when there are errors. */
  readonly change: TableChange | null
}

const tableError = (
  { field }: TableRequest,
  code: FieldCode,
  at: Omit<Place, 'path'> = {},
): FieldError => errorAt({ path: field.path, ...at }, code)

const refused = (...errors: readonly FieldError[]): CheckedTable => ({
  errors,
  asks: [],
  change: null,
})

interface RowRead {
  readonly errors: readonly FieldError[]
  readonly parts: Parts | null
}

function readRow(
  request: TableRequest,
  raw: unknown,
  now: JsonObject | null,
  at: Omit<Place, 'path'>,
): RowRead {
  const { field, sees, required } = request
  if (!isObject(raw)) return { errors: [tableError(request, 'wrong_type', at)], parts: null }
  const parts = readParts({ fields: field.columns, prefix: `${field.path}.`, at, sees }, raw, now)
  const errors = [...parts.errors, ...required(parts.missing)]
  return { errors, parts }
}

const newRow = ({ written, filled }: Parts): NewRow => ({ values: written, filled })
const partsOf = (rows: readonly RowRead[]): readonly Parts[] =>
  rows.flatMap(({ parts }) => (parts === null ? [] : [parts]))

function readUpdated(
  request: TableRequest,
  raw: unknown,
): RowRead & { readonly row: string | null } {
  const row = isObject(raw) ? rowId(raw['row']) : null
  if (!isObject(raw) || row === null || Object.keys(raw).length !== 2)
    return { errors: [tableError(request, 'wrong_type')], parts: null, row: null }
  const now = request.now?.get(row)
  if (now === undefined)
    return { errors: [tableError(request, 'unknown_field', { item: row })], parts: null, row }
  return { ...readRow(request, raw['values'], now, { item: row }), row }
}

function readRemoved(request: TableRequest, raw: unknown): FieldError | null {
  const row = rowId(raw)
  if (row === null) return tableError(request, 'wrong_type')
  return request.now?.has(row) === true ? null : tableError(request, 'unknown_field', { item: row })
}

const FREE_FORMS = ['add', 'update', 'remove']

function checkFree(request: TableRequest, raw: JsonObject): CheckedTable {
  const lists = FREE_FORMS.map((form) => raw[form] ?? [])
  const known = Object.keys(raw).every((key) => FREE_FORMS.includes(key))
  if (!known || !lists.every(Array.isArray)) return refused(tableError(request, 'wrong_type'))
  const [add = [], update = [], remove = []] = lists as (readonly unknown[])[]
  if (lists.some((list) => (list as readonly unknown[]).length > LIMITS.rows))
    return refused(tableError(request, 'too_many'))
  const added = add.map((row, index) => readRow(request, row, null, { index }))
  const updated = update.map((row) => readUpdated(request, row))
  const removed = remove.map((row) => readRemoved(request, row))
  const named = [...updated.map(({ row }) => row), ...remove.map(rowId)].filter((r) => r !== null)
  const twice = new Set(named.filter((row, i) => named.indexOf(row) < i))
  const errors = [
    ...[...added, ...updated].flatMap((row) => row.errors),
    ...removed.filter((error) => error !== null),
    ...[...twice].map((item) => tableError(request, 'duplicate', { item })),
  ]
  if (errors.length > 0) return refused(...errors)
  const change: TableChange = {
    form: 'free',
    add: partsOf(added).map(newRow),
    update: updated.flatMap(({ row, parts }) =>
      row === null || parts === null ? [] : [{ row, values: parts.written }],
    ),
    remove: remove.map(rowId).filter((row) => row !== null),
  }
  return { errors, asks: partsOf([...added, ...updated]).flatMap(({ asks }) => asks), change }
}

function checkItems(request: TableRequest, rows: readonly string[], raw: JsonObject): CheckedTable {
  const set = raw['set']
  if (!isObject(set) || Object.keys(raw).length !== 1)
    return refused(tableError(request, 'wrong_type'))
  const read = Object.entries(set).map(([item, cells]) => {
    if (!rows.includes(item)) {
      const errors = [tableError(request, 'unknown_field', { item: nameTold(item) })]
      return { item, errors, parts: null }
    }
    return { item, ...readRow(request, cells, request.now?.get(item) ?? null, { item }) }
  })
  const errors = read.flatMap((row) => row.errors)
  if (errors.length > 0) return refused(...errors)
  const written = read.flatMap(({ item, parts }) =>
    parts === null ? [] : [[item, newRow(parts)] as const],
  )
  const asks = partsOf(read).flatMap((parts) => parts.asks)
  return { errors, asks, change: { form: 'items', set: new Map(written) } }
}

export function checkTable(request: TableRequest, raw: unknown): CheckedTable {
  if (!isObject(raw)) return refused(tableError(request, 'wrong_type'))
  const { rows } = request.field
  return rows === null ? checkFree(request, raw) : checkItems(request, rows, raw)
}

/** Whether the change surely leaves a new record without a row. */
export const addsNoRow = (change: TableChange): boolean =>
  change.form === 'free' ? change.add.length === 0 : change.set.size === 0
