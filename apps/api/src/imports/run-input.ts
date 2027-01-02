// What a request of an upload sends (decision 0034, contract §2). Only its frame is checked here, as for any write
// (records/write-input.ts): the values are the engine's.
import {
  IMPORT_LIMITS,
  type ChunkRequest,
  type ImportRow,
  type RunRequest,
  type StopRequest,
  type UndoCheckRequest,
  type UndoRequest,
} from '@qualitek/engine'
import type { JsonValue } from '@qualitek/definition'
import { parseId } from '../projects/ids.ts'
import type { Validated } from '../projects/project-route.ts'
import type { RawParams } from '../projects/route-params.ts'
import { TYPE } from '../records/record-params.ts'
import { FILE_SOURCE } from './compare-input.ts'
import { chunkDigest } from './digest.ts'

type Body = Readonly<Record<string, unknown>>

/** The database counts no further. */
const MOST = 2_147_483_647
const HASH = /^[\da-f]{64}$/

const isObject = (value: unknown): value is Body =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isCount = (value: unknown, least = 0, most = MOST): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most
const isType = (value: unknown): value is string => typeof value === 'string' && TYPE.test(value)

/** Undefined: it is not one. */
const idOf = (raw: unknown): string | undefined => parseId(raw) ?? undefined
const orNull = <T>(raw: unknown, of: (raw: unknown) => T | undefined): T | null | undefined =>
  raw === null ? null : of(raw)
const when =
  <T>(is: (raw: unknown) => raw is T) =>
  (raw: unknown): T | undefined =>
    is(raw) ? raw : undefined

/** Every name of the body with what reads it; one that is missing or that nobody knows is wrong. */
function read<T extends object>(
  body: Body,
  parts: { readonly [K in keyof T]: (raw: unknown) => T[K] | undefined },
): Validated<T> {
  const names = Object.keys(parts) as (keyof T & string)[]
  const found = names.map((name) => [name, parts[name](body[name])] as const)
  const wrong = found.flatMap(([name, value]) => (value === undefined ? [name] : []))
  // a name nobody knows may be anything, so it is not repeated
  const spare = Object.keys(body).some((name) => !Object.hasOwn(parts, name))
  if (wrong.length === 0 && !spare) return { ok: true, value: Object.fromEntries(found) as T }
  const fields = [...wrong, ...(spare ? ['?'] : [])].map((field) => ({ field, rule: 'invalid' }))
  return { ok: false, fields }
}

export const validateRun = (body: Body): Validated<RunRequest> =>
  read<RunRequest>(body, {
    person: idOf,
    type: when(isType),
    importId: when(isType),
    mappingId: (raw) => orNull(raw, idOf),
    fileName: (raw) =>
      typeof raw === 'string' &&
      raw !== '' &&
      Array.from(raw).length <= IMPORT_LIMITS.fileNameLength
        ? raw
        : undefined,
    fileHash: (raw) => (typeof raw === 'string' && HASH.test(raw) ? raw : undefined),
    fileRows: (raw) => (isCount(raw, 0, IMPORT_LIMITS.fileRows) ? raw : undefined),
    // any other file does not name it
    ...(Object.hasOwn(body, 'fileSource')
      ? {
          fileSource: (raw) => (typeof raw === 'string' && FILE_SOURCE.test(raw) ? raw : undefined),
        }
      : {}),
  })

function textsOf(raw: unknown): Readonly<Record<string, string>> | undefined {
  if (!isObject(raw)) return undefined
  const isText = (value: unknown): value is string => typeof value === 'string'
  return Object.values(raw).every(isText) ? (raw as Record<string, string>) : undefined
}

const ROW_NAMES: Readonly<Record<string, readonly string[]>> = {
  create: ['op', 'id', 'type', 'row', 'texts', 'values'],
  update: ['op', 'id', 'type', 'row', 'texts', 'version', 'changes', 'clears'],
}

/** Undefined: it is no list of places, each of them once. */
function clearsOf(raw: unknown): readonly string[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const paths = raw.filter((one): one is string => typeof one === 'string' && one !== '')
  return paths.length === raw.length && new Set(paths).size === raw.length ? paths : undefined
}

/** Null: a name nobody knows is in it, or something is missing. */
function rowOf(raw: unknown): ImportRow | null {
  if (!isObject(raw)) return null
  const { op, type, row, version, values, changes } = raw
  const id = parseId(raw['id'])
  const texts = Object.hasOwn(raw, 'texts') ? textsOf(raw['texts']) : {}
  const names = typeof op === 'string' && Object.hasOwn(ROW_NAMES, op) ? ROW_NAMES[op] : undefined
  if (names === undefined || !Object.keys(raw).every((name) => names.includes(name))) return null
  if (id === null || !isType(type) || !isCount(row, 1) || texts === undefined) return null
  const base = { id, type, row, texts }
  if (op === 'create') return isObject(values) ? { ...base, op, values: values as JsonValue } : null
  const clears = Object.hasOwn(raw, 'clears') ? clearsOf(raw['clears']) : []
  return isCount(version, 1) && isObject(changes) && clears !== undefined
    ? {
        ...{ ...base, op: 'update', version, changes: changes as JsonValue },
        ...(clears.length === 0 ? {} : { clears }),
      }
    : null
}

/** Undefined: one is not right, or one record is named twice. */
function rowsOf(raw: unknown): readonly ImportRow[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const rows = raw.map(rowOf).filter((row) => row !== null)
  const isRight =
    rows.length === raw.length && new Set(rows.map(({ id }) => id)).size === rows.length
  return isRight ? rows : undefined
}

export interface ChunkInput extends ChunkRequest {
  readonly digest: string
}
export function validateChunk(body: Body, raw: Uint8Array): Validated<ChunkInput> {
  const isBoolean = when((one) => typeof one === 'boolean')
  const chunk = read<ChunkRequest>(body, {
    person: idOf,
    planned: (one) => (isCount(one) ? one : undefined),
    rows: rowsOf,
    last: isBoolean,
    // a page that does not know of values that wait does not name it
    ...(Object.hasOwn(body, 'proposes') ? { proposes: isBoolean } : {}),
  })
  if (!chunk.ok) return chunk
  if (chunk.value.rows.length === 0 && !chunk.value.last)
    return { ok: false, fields: [{ field: 'rows', rule: 'invalid' }] }
  return { ok: true, value: { ...chunk.value, digest: chunkDigest(raw) } }
}

export const validateStop = (body: Body): Validated<StopRequest> =>
  read<StopRequest>(body, { person: idOf })
export const validateUndoCheck = (body: Body): Validated<UndoCheckRequest> =>
  read<UndoCheckRequest>(body, {
    person: idOf,
    before: (raw) => orNull(raw, (one) => (isCount(one, 1) ? one : undefined)),
  })
export const validateUndoPart = (body: Body): Validated<UndoRequest> =>
  read<UndoRequest>(body, { person: idOf, part: (raw) => (isCount(raw) ? raw : undefined) })

export interface OneRun {
  readonly runId: string
}
export interface OnePart extends OneRun {
  readonly part: number
}
const invalid = (...fields: readonly string[]): Validated<never> => ({
  ok: false,
  fields: fields.map((field) => ({ field, rule: 'invalid' })),
})
export function runParams({ path }: RawParams): Validated<OneRun> {
  const runId = parseId(path['runId'])
  return runId === null ? invalid('runId') : { ok: true, value: { runId } }
}
const PART = /^[1-9]\d{0,8}$/
export function partParams(raw: RawParams): Validated<OnePart> {
  const run = runParams(raw)
  const part = raw.path['part'] ?? ''
  if (!run.ok || !PART.test(part)) return run.ok ? invalid('part') : run
  return { ok: true, value: { ...run.value, part: Number(part) } }
}
