// What a request that writes records sends (decision 0019 §1). Only its frame is checked here: the
// values are the engine's, which knows the fields and says what is wrong with each.
import type { Approval } from '@qualitek/engine'
import { parseId } from '../projects/ids.ts'
import type { Validated } from '../projects/project-route.ts'
import { TYPE } from './record-params.ts'

/** Columns of one view, and the characters of one path; as in a list. */
const COLUMNS = { count: 200, length: 200 }
/** The database counts no further. */
const LAST_VERSION = 2_147_483_647

/** What is done with one record. */
type RecordWork =
  | { readonly op: 'create'; readonly id: string; readonly values: unknown }
  | {
      readonly op: 'update'
      readonly id: string
      readonly version: number
      readonly changes: unknown
      /** Only the route of its own gives it. */
      readonly approves?: Approval
      /** The page knows that a value may wait for a yes (decision 0034 §7). */
      readonly proposes?: boolean
    }
  | { readonly op: 'delete'; readonly id: string; readonly version: number }
  | { readonly op: 'restore'; readonly id: string }
/** `type`: of a record among many that is of another type than the address says. */
export type RecordInput = RecordWork & { readonly type?: string }
export type TypedInput = RecordWork & { readonly type: string }

interface Frame {
  readonly requestId: string
  /** On whose behalf the page sends it. */
  readonly person: string
  /** What the answer shows of the records; null: every field. */
  readonly columns: readonly string[] | null
}
export interface WriteInput extends Frame {
  /** Then the answer tells what was asked for. */
  readonly proposes?: boolean
  readonly records: readonly RecordInput[]
}
/** The body of a request about the record in the address: which one it is comes with the path. */
export interface OneInput extends Frame {
  readonly proposes?: boolean
  readonly of: (id: string) => RecordInput
}

type Body = Readonly<Record<string, unknown>>

const invalid = (...fields: readonly string[]): Validated<never> => ({
  ok: false,
  fields: fields.map((field) => ({ field, rule: 'invalid' })),
})

const isObject = (value: unknown): value is Body =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Undefined: they are not a list of paths. */
function columnsOf(raw: unknown): readonly string[] | null | undefined {
  if (raw === undefined || raw === null) return null
  if (!Array.isArray(raw) || raw.length > COLUMNS.count) return undefined
  const isPath = (one: unknown): one is string =>
    typeof one === 'string' && one.length <= COLUMNS.length
  return raw.every(isPath) ? raw : undefined
}

export const versionOf = (raw: unknown): number | null =>
  typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= LAST_VERSION ? raw : null

const FRAME = ['requestId', 'person', 'columns']

/** `own`: the names beside the frame, each with whether it is right. */
function frameOf(body: Body, own: Readonly<Record<string, boolean>>): Validated<Frame> {
  const [requestId, person] = [parseId(body['requestId']), parseId(body['person'])]
  const columns = columnsOf(body['columns'])
  const wrong = Object.entries(own).flatMap(([name, isRight]) => (isRight ? [] : [name]))
  // a name nobody knows is told as such; it may be anything, so it is not repeated
  const spare = Object.keys(body).some((name) => !FRAME.includes(name) && !Object.hasOwn(own, name))
  if (requestId !== null && person !== null && columns !== undefined)
    if (wrong.length === 0 && !spare) return { ok: true, value: { requestId, person, columns } }
  return invalid(
    ...(requestId === null ? ['requestId'] : []),
    ...(person === null ? ['person'] : []),
    ...(columns === undefined ? ['columns'] : []),
    ...wrong,
    ...(spare ? ['?'] : []),
  )
}

/** The record that the answer is to show, as in the answer to a write. */
export interface ShownRecord extends Pick<Frame, 'columns'> {
  readonly type: string
  readonly id: string
}
/** Which request it is, and on whose behalf; the operation is in the address. */
export interface UndoInput extends Pick<Frame, 'requestId' | 'person'> {
  /** Null: the answer shows none. */
  readonly record: ShownRecord | null
}

/** Undefined: it is not one. */
function shownRecordOf(raw: unknown): ShownRecord | null | undefined {
  if (raw === undefined) return null
  if (!isObject(raw) || !hasOnly(raw, 'type', 'id', 'columns')) return undefined
  const [type, id, columns] = [raw['type'], parseId(raw['id']), columnsOf(raw['columns'])]
  const isRight = typeof type === 'string' && TYPE.test(type) && id !== null
  return isRight && columns !== undefined ? { type, id, columns } : undefined
}

/** `{ requestId, person, record?: { type, id, columns? } }` */
export function validateUndo(body: Body): Validated<UndoInput> {
  const record = shownRecordOf(body['record'])
  const frame = frameOf(body, {
    ...(Object.hasOwn(body, 'record') ? { record: record !== undefined } : {}),
    ...(Object.hasOwn(body, 'columns') ? { columns: false } : {}),
  })
  if (!frame.ok || record === undefined) return frame.ok ? invalid('record') : frame
  const { requestId, person } = frame.value
  return { ok: true, value: { requestId, person, record } }
}

export interface ApplyInput extends UndoInput {
  /** As the count said it (engine, RulesNow). */
  readonly seen: string
}
const SEEN = /^[\da-f]{64}$/

/** `{ requestId, person, seen }` */
export function validateApply({ seen, ...body }: Body): Validated<ApplyInput> {
  const frame = validateUndo(body)
  if (typeof seen !== 'string' || !SEEN.test(seen)) {
    const wrong = { field: 'seen', rule: 'invalid' }
    return { ok: false, fields: frame.ok ? [wrong] : [...frame.fields, wrong] }
  }
  return frame.ok ? { ok: true, value: { ...frame.value, seen } } : frame
}

/** `{ requestId, person, id, values, columns? }` */
export function validateCreate(body: Body): Validated<WriteInput> {
  const [id, values] = [parseId(body['id']), body['values']]
  const frame = frameOf(body, { id: id !== null, values: isObject(values) })
  if (!frame.ok || id === null) return frame.ok ? invalid('id') : frame
  return { ok: true, value: { ...frame.value, records: [{ op: 'create', id, values }] } }
}

/** Of a body that may say whether the page knows of values that wait; one that does not say it is read as before. */
const knownOf = (
  body: Body,
): { readonly own: Record<string, boolean>; readonly proposes: boolean } => ({
  own: Object.hasOwn(body, 'proposes') ? { proposes: typeof body['proposes'] === 'boolean' } : {},
  proposes: body['proposes'] === true,
})

/** `{ requestId, person, version, changes, proposes?, columns? }` */
export function validateUpdate(body: Body): Validated<OneInput> {
  const [version, changes] = [versionOf(body['version']), body['changes']]
  const { own, proposes } = knownOf(body)
  const isRight = { version: version !== null, changes: isObject(changes), ...own }
  const frame = frameOf(body, isRight)
  if (!frame.ok || version === null) return frame.ok ? invalid('version') : frame
  return {
    ok: true,
    value: {
      ...{ ...frame.value, ...(proposes && { proposes }) },
      of: (id) => ({ op: 'update', id, version, changes, ...(proposes && { proposes }) }),
    },
  }
}

/** `{ requestId, person, version, columns? }` */
export function validateDelete(body: Body): Validated<OneInput> {
  const version = versionOf(body['version'])
  const frame = frameOf(body, { version: version !== null })
  if (!frame.ok || version === null) return frame.ok ? invalid('version') : frame
  return { ok: true, value: { ...frame.value, of: (id) => ({ op: 'delete', id, version }) } }
}

/** Of an id of the definition and of a path of a view; what the definition has the engine says. */
const isName = (raw: unknown): raw is string =>
  typeof raw === 'string' && raw.length > 0 && raw.length <= COLUMNS.length

/** `{ requestId, person, version, rule, path, approved, columns? }` */
export function validateApprove(body: Body): Validated<OneInput> {
  const [version, rule, path] = [versionOf(body['version']), body['rule'], body['path']]
  const approved = body['approved']
  const isRight = {
    rule: isName(rule),
    path: isName(path),
    approved: typeof approved === 'boolean',
  }
  const frame = frameOf(body, { version: version !== null, ...isRight })
  if (!frame.ok) return frame
  if (version === null || !isName(rule) || !isName(path) || typeof approved !== 'boolean')
    return invalid('version')
  const approves = { rule, path, approved }
  return {
    ok: true,
    value: { ...frame.value, of: (id) => ({ op: 'update', id, version, changes: {}, approves }) },
  }
}

/** `{ requestId, person, columns? }` */
export function validateRestore(body: Body): Validated<OneInput> {
  const frame = frameOf(body, {})
  return frame.ok
    ? { ok: true, value: { ...frame.value, of: (id) => ({ op: 'restore', id }) } }
    : frame
}

const hasOnly = (item: Body, ...names: readonly string[]): boolean =>
  Object.keys(item).every((name) => names.includes(name))

/** Null: a name nobody knows is in it, or something is missing. */
function itemOf(raw: unknown): RecordInput | null {
  if (!isObject(raw)) return null
  const { type, ...item } = raw
  const work = workOf(item)
  if (work === null || !Object.hasOwn(raw, 'type')) return work
  return typeof type === 'string' && TYPE.test(type) ? { ...work, type } : null
}

function workOf(item: Body): RecordWork | null {
  const [id, version] = [parseId(item['id']), versionOf(item['version'])]
  const { op, values, changes } = item
  if (id === null) return null
  switch (op) {
    case 'create':
      return hasOnly(item, 'op', 'id', 'values') && isObject(values) ? { op, id, values } : null
    case 'update':
      return hasOnly(item, 'op', 'id', 'version', 'changes') &&
        version !== null &&
        isObject(changes)
        ? { op, id, version, changes }
        : null
    case 'delete':
      return hasOnly(item, 'op', 'id', 'version') && version !== null ? { op, id, version } : null
    default:
      return null
  }
}

/** New records that share an id are told so by the engine; two things done with one record are no request. */
function namesTwice(records: readonly RecordInput[]): boolean {
  const byId = Map.groupBy(records, ({ id }) => id)
  return [...byId.values()].some((all) => all.length > 1 && all.some(({ op }) => op !== 'create'))
}

/**
 * `{ requestId, person, items: [{ op: 'create', id, values } | { op: 'update', id, version, changes } |
 * { op: 'delete', id, version }], proposes?, columns? }`; an item may say its `type`, or it is that of the address.
 */
export function validateBatch(body: Body): Validated<WriteInput> {
  const items: readonly unknown[] = Array.isArray(body['items']) ? body['items'] : []
  const records = items.map(itemOf).filter((item) => item !== null)
  const isRight = records.length > 0 && records.length === items.length && !namesTwice(records)
  const { own, proposes } = knownOf(body)
  const frame = frameOf(body, { items: isRight, ...own })
  if (!frame.ok) return frame
  const told = records.map((one) => (one.op === 'update' && proposes ? { ...one, proposes } : one))
  return { ok: true, value: { ...frame.value, ...(proposes && { proposes }), records: told } }
}
