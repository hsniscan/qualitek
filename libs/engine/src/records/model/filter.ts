/**
 * A filter as a person sends it (decision 0019 §1): the conditions of a definition without its references. Of a value
 * only the type is asked, not the rules for writing it: an option out of use and a person who left stand on old
 * records. Which fields the person may ask about is said by `fieldOf`.
 */
import type { JsonValue } from '@qualitek/definition'
import { isArray, isObject } from '@qualitek/definition/json'
import { FIELD_OPS } from './condition.ts'
import type { Condition, FieldOp, Operand } from './condition.ts'
import { rowId } from './ids.ts'
import { LIMITS } from './limits.ts'
import type { ReadAs, RecordField } from './types.ts'
import { cleanText, isLonger, isStorable, withoutJoiners } from './text.ts'
import { checkDay, checkMoment } from './times.ts'

export interface FilterField {
  readonly field: RecordField
  /** A link, or reached through one: each such condition reads the links of every record. */
  readonly linked: boolean
  /** The person sees the field and may not ask for it: what it says of a row is not said of the row alone. */
  readonly closed?: boolean
}

export type FilterCode = 'invalid_filter' | 'unknown_field' | 'not_filterable'
export type ReadFilter =
  /** `timeZone` goes with it: the days in it are days there. */
  | { readonly ok: true; readonly filter: Condition; readonly timeZone: string }
  /** `path` only of a field `fieldOf` knows. */
  | { readonly ok: false; readonly code: FilterCode; readonly path?: string }

type Part = { readonly filter: Condition; readonly linked: number; readonly count: number }
type Read = Part | { readonly code: FilterCode; readonly path?: string }

const INVALID = { code: 'invalid_filter' } as const

/** Null: the field is compared with nothing but "no value". */
export function comparedAs(field: RecordField): ReadAs {
  switch (field.type) {
    case 'closed':
      return field.readAs
    case 'long_text':
      return 'text'
    case 'link':
      return 'link'
    case 'range':
    case 'file':
    case 'group':
    case 'table':
      return null
    default:
      return field.type
  }
}

const isWhole = ({ type }: RecordField): boolean => type === 'group' || type === 'table'

const ORDER_OPS: readonly FieldOp[] = ['gt', 'gte', 'lt', 'lte']
const ORDERED: readonly ReadAs[] = ['number', 'date', 'datetime', 'any']
const PARTLY: readonly ReadAs[] = ['text', 'choice', 'link', 'any']

/** Whether values of the kind can be asked it: only some have an order or a part. */
export function fits(op: FieldOp, as: ReadAs): boolean {
  if (ORDER_OPS.includes(op)) return ORDERED.includes(as)
  return op !== 'contains' || PARTLY.includes(as)
}

const isShort = (raw: unknown): raw is string =>
  typeof raw === 'string' && !isLonger(raw, LIMITS.text) && isStorable(raw)

const REFERENCE = /^(?:settings|this)\./u

/** The value in the form it is stored in; undefined: it is of another type. */
function valueAs(as: ReadAs, raw: unknown): JsonValue | undefined {
  // a person has no references; written in a definition the same words would mean something else
  if (typeof raw === 'string' && REFERENCE.test(raw)) return undefined
  switch (as) {
    case 'number':
      return typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined
    case 'boolean':
      return typeof raw === 'boolean' ? raw : undefined
    case 'text':
      return isShort(raw) ? cleanText(raw) || undefined : undefined
    case 'choice':
      return isShort(raw) && raw !== '' ? raw : undefined
    case 'date':
      return typeof raw === 'string' ? (checkDay(raw) ?? undefined) : undefined
    case 'datetime':
      return typeof raw === 'string' ? (checkMoment(raw) ?? checkDay(raw) ?? undefined) : undefined
    case 'party':
    case 'user':
      return rowId(raw) ?? undefined
    case 'link':
      return isObject(raw) && Object.keys(raw).length === 1
        ? (rowId(raw['id']) ?? undefined)
        : undefined
    case 'any':
      return typeof raw === 'boolean' || Number.isFinite(raw) || (isShort(raw) && raw !== '')
        ? (raw as JsonValue)
        : undefined
    case null:
      return undefined
  }
}

function readValues(op: FieldOp, as: ReadAs, raw: unknown): readonly JsonValue[] | null {
  if ((op === 'in') !== isArray(raw)) return null
  const list: readonly unknown[] = isArray(raw) ? raw : [raw]
  if (list.length > LIMITS.filter.list) return null
  const mayBeEmpty = op === 'in' || op === 'is' || op === 'is_not'
  const values = list.map((one) => (one === null && mayBeEmpty ? null : valueAs(as, one)))
  const good = values.filter((value) => value !== undefined)
  // a part nobody sees anything of is looked for as nothing
  const asksNothing =
    op === 'contains' && good.some((v) => typeof v === 'string' && withoutJoiners(v) === '')
  return good.length === values.length && !asksNothing ? good : null
}

const operandOf = (as: ReadAs, value: JsonValue): Operand =>
  as === 'datetime' && typeof value === 'string' && checkDay(value) !== null
    ? { is: 'day', value }
    : { is: 'fixed', value }

function readField(
  raw: Readonly<Record<string, unknown>>,
  fieldOf: (path: string) => FilterField | null,
): Read {
  const { field: path, ...rest } = raw
  const [op, ...more] = Object.keys(rest)
  const known = FIELD_OPS.find((one) => one === op)
  if (typeof path !== 'string' || known === undefined || more.length > 0) return INVALID
  const found = path.length > LIMITS.path ? null : fieldOf(path)
  if (found === null) return { code: 'unknown_field' }
  const as = comparedAs(found.field)
  if (found.closed === true || isWhole(found.field) || !fits(known, as))
    return { code: 'not_filterable', path }
  const values = readValues(known, as, rest[known])
  if (values === null) return { ...INVALID, path }
  const to = values.map((value) => operandOf(as, value))
  return { filter: { op: known, path, as, to }, linked: found.linked ? 1 : 0, count: 1 }
}

/** `{ has_text: path }`, or `{ has_text: true }` for every field of the record the person may ask about. */
function readHasText(
  raw: Readonly<Record<string, unknown>>,
  fieldOf: (path: string) => FilterField | null,
  own: readonly string[],
): Read {
  const { has_text: asked, ...rest } = raw
  if (Object.keys(rest).length > 0) return INVALID
  // a text stands on the record itself, never behind a link; `crew[1]` is one place of `crew`
  const isOpen = (path: string): boolean => {
    const found = fieldOf(path)
    const isOwn = own.includes(path) || own.includes(path.split('[')[0] ?? '')
    return found !== null && found.closed !== true && isOwn && !isWhole(found.field)
  }
  if (asked === true)
    return { filter: { op: 'has_text', paths: own.filter(isOpen) }, linked: 0, count: 1 }
  if (typeof asked !== 'string') return INVALID
  if (asked.length > LIMITS.path || fieldOf(asked) === null) return { code: 'unknown_field' }
  if (!isOpen(asked)) return { code: 'not_filterable', path: asked }
  return { filter: { op: 'has_text', paths: [asked] }, linked: 0, count: 1 }
}

/**
 * `{ has_doubt: path }`, or `{ has_doubt: true }` for every field. Whether anything can be doubtful there is not said:
 * the answer would tell of a rule that asks a field the person does not see.
 */
function readHasDoubt(
  raw: Readonly<Record<string, unknown>>,
  fieldOf: (path: string) => FilterField | null,
): Read {
  const { has_doubt: asked, ...rest } = raw
  if (Object.keys(rest).length > 0) return INVALID
  if (asked === true) return { filter: { op: 'has_doubt', paths: null }, linked: 0, count: 1 }
  if (typeof asked !== 'string') return INVALID
  const found = asked.length > LIMITS.path ? null : fieldOf(asked)
  if (found === null) return { code: 'unknown_field' }
  if (found.closed === true || found.linked || found.field.type === 'link' || isWhole(found.field))
    return { code: 'not_filterable', path: asked }
  return { filter: { op: 'has_doubt', paths: [asked] }, linked: 0, count: 1 }
}

function readPart(
  raw: unknown,
  fieldOf: (path: string) => FilterField | null,
  depth: number,
  own: readonly string[],
): Read {
  if (!isObject(raw) || depth > LIMITS.filter.depth) return INVALID
  const op = (['all', 'any', 'not'] as const).find((one) => Object.hasOwn(raw, one))
  if (op === undefined) {
    if (Object.hasOwn(raw, 'has_doubt')) return readHasDoubt(raw, fieldOf)
    return Object.hasOwn(raw, 'has_text') ? readHasText(raw, fieldOf, own) : readField(raw, fieldOf)
  }
  const inner = raw[op]
  const list: readonly unknown[] = op === 'not' ? [inner] : isArray(inner) ? inner : []
  const tooMany = list.length === 0 || list.length > LIMITS.filter.conditions
  if (Object.keys(raw).length !== 1 || tooMany) return INVALID
  const read = list.map((one) => readPart(one, fieldOf, depth + 1, own))
  const wrong = read.find((one) => 'code' in one)
  if (wrong !== undefined) return wrong
  const parts = read.filter((one) => 'filter' in one)
  const of = parts.map(({ filter }) => filter)
  const [first] = of
  if (first === undefined) return INVALID
  return {
    filter: op === 'not' ? { op, of: first } : { op, of },
    linked: parts.reduce((n, part) => n + part.linked, 0),
    count: parts.reduce((n, part) => n + part.count, 0),
  }
}

/**
 * `timeZone`: `project.timezone`; who asks for a day means one on the site. `own`: the paths of the fields of the record,
 * for the question whether a text stands in any of them (`placesOf`, texts.ts).
 */
export function readFilter(
  raw: unknown,
  fieldOf: (path: string) => FilterField | null,
  timeZone: string,
  own: readonly string[] = [],
): ReadFilter {
  const read = readPart(raw, fieldOf, 1, own)
  if ('code' in read) return { ok: false, ...read }
  const { conditions, linked } = LIMITS.filter
  if (read.count > conditions || read.linked > linked) return { ok: false, code: 'invalid_filter' }
  return { ok: true, filter: read.filter, timeZone }
}
