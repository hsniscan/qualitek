/** What a request does to the rows of a table (decision 0019 §2, "Tablo"). */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import { errorAt, nameTold } from './errors.ts'
import type { FieldCode, Place, Problem } from './errors.ts'
import { rowId } from './ids.ts'
import { LIMITS } from './limits.ts'
import type { CheckedPart } from './links.ts'
import { missingField, readParts } from './parts.ts'
import type { Parts } from './parts.ts'
import type { TableField } from './types.ts'

type Cells = Readonly<Record<string, JsonValue | null>>

export interface WrittenRow {
  /** False: the row stands already and only `values` change. */
  readonly isNew: boolean
  readonly values: Cells
  /** Defaults of a new row. */
  readonly filled: JsonObject
}

export type TableChange =
  | {
      readonly form: 'free'
      readonly add: readonly WrittenRow[]
      readonly update: readonly { readonly row: string; readonly values: Cells }[]
      readonly remove: readonly string[]
    }
  /** Rows that belong to an option. */
  | { readonly form: 'items'; readonly set: ReadonlyMap<string, WrittenRow> }

/** The cells of every row of a table that is not deleted, by the id of the row, or by its item. */
export type AllRows = ReadonlyMap<string, JsonObject>

export interface TableRequest {
  readonly field: TableField
  readonly sees: (path: string) => boolean
  /** Null: the record is new. */
  readonly now: AllRows | null
}
export type CheckedTable = CheckedPart<TableChange>

const tableError = (
  { field }: TableRequest,
  code: FieldCode,
  at: Omit<Place, 'path'> = {},
): Problem => errorAt({ path: field.path, ...at }, code)

const refused = (...problems: readonly Problem[]): CheckedTable => ({
  ...{ problems, missing: [], questions: [], change: null },
})
/** With what is missing in the rows beside the ones that are wrong. */
const refusedRows = (problems: readonly Problem[], rows: readonly RowRead[]): CheckedTable => ({
  ...refused(...problems),
  missing: partsOf(rows).flatMap(({ missing }) => missing),
})

interface RowRead {
  readonly problems: readonly Problem[]
  readonly parts: Parts | null
}
const wrongRow = (problem: Problem): RowRead => ({ problems: [problem], parts: null })

function readRow(
  request: TableRequest,
  raw: unknown,
  now: JsonObject | null,
  at: Omit<Place, 'path'>,
): RowRead {
  const { field, sees } = request
  if (!isObject(raw)) return wrongRow(tableError(request, 'wrong_type', at))
  const parts = readParts(
    { fields: field.columns, prefix: `${field.path}.`, at, sees, loads: false },
    raw,
    now,
  )
  return { problems: parts.problems, parts }
}

const partsOf = (rows: readonly RowRead[]): readonly Parts[] =>
  rows.flatMap(({ parts }) => (parts === null ? [] : [parts]))
const newRow = ({ written, filled }: Parts): WrittenRow => ({
  isNew: true,
  values: written,
  filled,
})

function changed(rows: readonly RowRead[], change: TableChange): CheckedTable {
  const parts = partsOf(rows)
  return {
    problems: [],
    missing: parts.flatMap(({ missing }) => missing),
    questions: parts.flatMap(({ questions }) => questions),
    change,
  }
}

function readUpdated(
  request: TableRequest,
  raw: unknown,
): RowRead & { readonly row: string | null } {
  const row = isObject(raw) ? rowId(raw['row']) : null
  if (!isObject(raw) || row === null || Object.keys(raw).length !== 2)
    return { ...wrongRow(tableError(request, 'wrong_type')), row: null }
  const now = request.now?.get(row)
  if (now === undefined)
    return { ...wrongRow(tableError(request, 'unknown_field', { item: row })), row }
  return { ...readRow(request, raw['values'], now, { item: row }), row }
}

function readRemoved(request: TableRequest, raw: unknown): Problem | null {
  const row = rowId(raw)
  if (row === null) return tableError(request, 'wrong_type')
  return request.now?.has(row) === true ? null : tableError(request, 'unknown_field', { item: row })
}

const FREE_FORMS = ['add', 'update', 'remove']

function checkFree(request: TableRequest, raw: JsonObject): CheckedTable {
  const { field, now, sees } = request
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
  const problems = [
    ...[...added, ...updated].flatMap((row) => row.problems),
    ...removed.filter((problem) => problem !== null),
    ...[...twice].map((item) => tableError(request, 'duplicate', { item })),
  ]
  if (problems.length > 0) return refusedRows(problems, [...added, ...updated])
  const left = (now?.size ?? 0) - remove.length + add.length
  if (left > LIMITS.rows) return refused(tableError(request, 'too_many'))
  const checked = changed([...added, ...updated], {
    form: 'free',
    add: partsOf(added).map(newRow),
    update: updated.flatMap(({ row, parts }) =>
      row === null || parts === null ? [] : [{ row, values: parts.written }],
    ),
    remove: remove.map(rowId).filter((row) => row !== null),
  })
  // a table that was empty before the field was required does not keep the rest of the record from being written
  const empties = left === 0 && field.required && (now === null || remove.length > 0)
  const missing = empties ? [missingField(field, {}, sees)] : []
  return { ...checked, missing: [...checked.missing, ...missing] }
}

function readItem(
  request: TableRequest,
  rows: ReadonlyMap<string, boolean>,
  [item, cells]: readonly [string, unknown],
): RowRead {
  const active = rows.get(item)
  if (active === undefined)
    return wrongRow(tableError(request, 'unknown_field', { item: nameTold(item) }))
  const now = request.now?.get(item) ?? null
  // an option out of use begins no row; the one that is there is still filled in
  if (now === null && !active) return wrongRow(tableError(request, 'inactive_option', { item }))
  return readRow(request, cells, now, { item })
}

function checkItems(
  request: TableRequest,
  rows: ReadonlyMap<string, boolean>,
  raw: JsonObject,
): CheckedTable {
  const { field, now, sees } = request
  const set = raw['set']
  if (!isObject(set) || Object.keys(raw).length !== 1)
    return refused(tableError(request, 'wrong_type'))
  const read = Object.entries(set).map((e) => ({ item: e[0], ...readItem(request, rows, e) }))
  const problems = read.flatMap((row) => row.problems)
  if (problems.length > 0) return refusedRows(problems, read)
  const written = read.flatMap(({ item, parts }) =>
    parts === null ? [] : [[item, { ...newRow(parts), isNew: now?.has(item) !== true }] as const],
  )
  const checked = changed(read, { form: 'items', set: new Map(written) })
  const empties = now === null && written.length === 0 && field.required
  return empties
    ? { ...checked, missing: [...checked.missing, missingField(field, {}, sees)] }
    : checked
}

export function checkTable(request: TableRequest, raw: unknown): CheckedTable {
  if (!isObject(raw)) return refused(tableError(request, 'wrong_type'))
  const { rows } = request.field
  return rows === null ? checkFree(request, raw) : checkItems(request, rows, raw)
}

/** Paths of the cells a request writes. A row comes or goes as a whole: then the whole table must be open. */
export function tablePaths(field: TableField, change: TableChange): readonly string[] {
  const rows = change.form === 'free' ? change.update : [...change.set.values()]
  const names = rows.flatMap(({ values }) => Object.keys(values))
  const comes =
    change.form === 'free'
      ? change.add.length + change.remove.length > 0
      : [...change.set.values()].some(({ isNew }) => isNew)
  const paths = names.map((name) => field.columns.get(name)?.path ?? field.path)
  return comes ? [field.path, ...paths] : paths
}
