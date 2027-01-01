/** One field of a definition as the record functions read it, and what is wrong with it (decision 0019 §2). */
import { placeNames } from '@qualitek/definition'
import type { AccessField, JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, has, isObject, strings } from '@qualitek/definition/json'
import { compileCondition } from './condition.ts'
import type { ConditionPlace } from './condition.ts'
import { frozenMap } from './frozen.ts'
import { LIMITS } from './limits.ts'
import { readNumberPattern } from './number-pattern.ts'
import { readAsOf } from './read-as.ts'
import type {
  ClosedField,
  LinkField,
  NotReady,
  PartFields,
  RecordField,
  TableField,
  ValueField,
} from './types.ts'
import { checkValue, isEmpty } from './values.ts'

/** What the fields of a record type are read with. */
export interface FieldContext {
  readonly settings: JsonObject
  readonly optionLists: JsonObject
  readonly typeIds: ReadonlySet<string>
  /** Key fields of the record type. */
  readonly key: readonly string[]
  /** Names of the fields beside it when the field is in a group; null outside one. */
  readonly siblings: ReadonlySet<string> | null
  /** The type of the field at the end of a path, for the conditions. */
  readonly asOf: ConditionPlace['asOf']
  /** It stands in a link or a table row. */
  readonly inContainer: boolean
}

export interface FieldProblem {
  readonly path: string
  readonly reason: NotReady
}

export interface CompiledOne<T> {
  readonly field: T
  readonly problems: readonly FieldProblem[]
}

type Base = Pick<ValueField, 'path' | 'required' | 'visibleWhen'>

const numberOf = (def: JsonValue, key: string): number | null => {
  const value = get(def, key)
  return typeof value === 'number' ? value : null
}

/** An id as the definition writes it; '' where there is none. */
const textOf = (value: JsonValue | undefined): string => (typeof value === 'string' ? value : '')

const isTrue = (def: JsonValue, key: string): boolean => get(def, key) === true

function baseOf(ctx: FieldContext, path: string, def: JsonValue): Base {
  const when = get(def, 'visible_when') ?? null
  const { settings, asOf } = ctx
  const place = { settings, asOf, siblings: ctx.siblings ?? new Set<string>() }
  const visibleWhen = when === null ? null : compileCondition(when, place)
  return { path, required: isTrue(def, 'required'), visibleWhen }
}

const only = <T>(field: T): CompiledOne<T> => ({ field, problems: [] })
const flawed = <T extends { readonly path: string }>(
  field: T,
  reason: NotReady,
): CompiledOne<T> => ({ field, problems: [{ path: field.path, reason }] })

// ----------------------------------------------------------------------------- fields no request writes
/**
 * The value as an upload writes it: of the kind of the field it is gathered from, without what that one asks of a number
 * the program gives itself. Nothing is needed and nothing is filled in.
 */
function loadedField(ctx: FieldContext, access: AccessField, def: JsonValue): ValueField | null {
  if (access.loaded === undefined) return null
  const { type = '', options = '' } = access
  const decimals = get(def, 'decimals') ?? get(access.loaded, 'decimals')
  const own: JsonObject = {
    ...Object.fromEntries(
      Object.entries(access.loaded).filter(([name]) => name !== 'pattern' && name !== 'required'),
    ),
    ...{ type, options },
    ...(decimals === undefined ? {} : { decimals }),
  }
  const base: Base = { path: access.path, required: false, visibleWhen: null }
  return valueField(ctx, base, own)?.field ?? null
}

function closed(
  ctx: FieldContext,
  access: AccessField,
  def: JsonValue,
  code: ClosedField['code'],
): CompiledOne<ClosedField> {
  const pattern = get(def, 'type') === 'sequence' ? get(def, 'pattern') : undefined
  const numbered = typeof pattern === 'string' ? readNumberPattern(pattern) : null
  const loaded = code === 'field_read_only' ? loadedField(ctx, access, def) : null
  const field: ClosedField = {
    type: 'closed',
    code,
    loaded,
    readAs: readAsOf(access, def),
    numbered,
    path: access.path,
    required: false,
    visibleWhen: null,
  }
  return pattern !== undefined && numbered === null ? flawed(field, 'number_pattern') : only(field)
}

// ----------------------------------------------------------------------------- fields that hold a value
/** Null: the pattern cannot be read. */
function regexpOf(def: JsonValue): RegExp | null | undefined {
  const pattern = get(def, 'pattern')
  if (typeof pattern !== 'string') return undefined
  try {
    return Object.freeze(new RegExp(pattern, 'u'))
  } catch {
    // reported by the caller as a problem of the type
    return null
  }
}

function textField(
  ctx: FieldContext,
  base: Base,
  def: JsonValue,
  type: 'text' | 'long_text',
): CompiledOne<ValueField> {
  const pattern = regexpOf(def)
  const field: ValueField = {
    ...base,
    type,
    max: type === 'text' ? LIMITS.text : LIMITS.longText,
    inKey: ctx.key.includes(base.path),
    pattern: pattern ?? null,
    preset: null,
  }
  return pattern === null ? flawed(field, 'pattern') : only(field)
}

/** The options of a list -> whether they can still be chosen, in the order of the list and not of the file. */
export function optionsOf(list: JsonValue | undefined): readonly (readonly [string, boolean])[] {
  const items = arr(get(list, 'items')).toSorted(
    (a, b) => (numberOf(a, 'order') ?? 0) - (numberOf(b, 'order') ?? 0),
  )
  return items.map((item) => [textOf(get(item, 'id')), get(item, 'active') !== false] as const)
}

function choiceField(ctx: FieldContext, base: Base, def: JsonValue): CompiledOne<ValueField> {
  const list = get(ctx.optionLists, textOf(get(def, 'options')))
  const field: ValueField = {
    ...base,
    type: 'choice',
    many: isTrue(def, 'many'),
    options: frozenMap(optionsOf(list)),
    preset: null,
  }
  return list === undefined ? flawed(field, 'option_list') : only(field)
}

function valueField(ctx: FieldContext, base: Base, def: JsonValue): CompiledOne<ValueField> | null {
  const type = get(def, 'type')
  const decimals = numberOf(def, 'decimals')
  const preset = null
  switch (type) {
    case 'text':
    case 'long_text':
      return textField(ctx, base, def, type)
    case 'number': {
      const [min, max] = [numberOf(def, 'min'), numberOf(def, 'max')]
      return only({ ...base, type, min, max, decimals, preset })
    }
    case 'date':
      return only({ ...base, type, ...(isTrue(def, 'happened') ? { happened: true } : {}), preset })
    case 'datetime':
    case 'boolean':
    case 'party':
      return only({ ...base, type, preset })
    case 'choice':
      return choiceField(ctx, base, def)
    case 'user': {
      const roles = has(def, 'roles') ? Object.freeze(strings(get(def, 'roles'))) : null
      return only({ ...base, type, roles, preset })
    }
    case 'range':
      return only({ ...base, type, decimals, preset })
    case 'file':
    case 'photo':
      return only({ ...base, type: 'file', many: isTrue(def, 'many'), preset })
    default:
      return null
  }
}

const NO_DEFAULT = { code: 'not_supported' } as const

/** A default is a constant and passes the check of its field; the id of a person or a party is none. */
function withPreset(made: CompiledOne<ValueField>, def: JsonValue): CompiledOne<ValueField> {
  const { field, problems } = made
  const raw = get(def, 'default')
  if (isEmpty(raw)) return made
  // a reference is no constant, also where it would pass for a text and stand on every new record
  const isReference = raw === 'today' || (typeof raw === 'string' && raw.startsWith('settings.'))
  const checked = isReference ? NO_DEFAULT : checkValue(field, raw, undefined)
  const isId = field.type === 'party' || field.type === 'user'
  if ('code' in checked || isId) {
    // an option taken out of use must not stop everybody from opening records
    const reason =
      'code' in checked && checked.code === 'inactive_option' ? 'default_inactive' : 'default'
    return { field, problems: [...problems, { path: field.path, reason }] }
  }
  return { field: { ...field, preset: checked.value }, problems }
}

// ----------------------------------------------------------------------------- fields with fields inside
/** The fields inside one: a part of it that cannot be kept is closed, and the rest goes on. */
function insideOf(
  ctx: FieldContext,
  inner: AccessField['inner'],
  defs: JsonObject,
): CompiledOne<PartFields> {
  const made = [...inner].map(
    ([name, part]) => [name, compilePart({ ...ctx, inContainer: true }, part, defs[name])] as const,
  )
  return {
    field: frozenMap(made.map(([name, { field }]) => [name, field])),
    problems: made.flatMap(([, { problems }]) => problems),
  }
}

function linkField(
  ctx: FieldContext,
  access: AccessField,
  base: Base,
  def: JsonValue,
): CompiledOne<LinkField> {
  const defs = get(def, 'through')
  const { field: through, problems } = insideOf(ctx, access.inner, isObject(defs) ? defs : {})
  const field: LinkField = {
    ...base,
    type: 'link',
    to: access.to ?? '',
    many: isTrue(def, 'many'),
    max: numberOf(def, 'max'),
    slots: isTrue(def, 'slots'),
    places: placeNames(def).map(({ full }) => full),
    through,
  }
  const target = ctx.typeIds.has(field.to) ? [] : flawed(field, 'link_target').problems
  return { field, problems: [...problems, ...target] }
}

function tableField(
  ctx: FieldContext,
  access: AccessField,
  base: Base,
  def: JsonValue,
): CompiledOne<TableField> {
  const defs = get(def, 'columns')
  const { field: columns, problems } = insideOf(ctx, access.inner, isObject(defs) ? defs : {})
  const over = get(get(def, 'rows'), 'over')
  const list = over === undefined ? undefined : get(ctx.optionLists, textOf(over))
  const rows = over === undefined ? null : frozenMap(optionsOf(list))
  const field: TableField = { ...base, type: 'table', rows, columns }
  const missing = over !== undefined && list === undefined
  return {
    field,
    problems: missing ? [...problems, { path: field.path, reason: 'option_list' }] : problems,
  }
}

/** A field inside a group, a link or a table: a link or a table in there cannot be kept. */
export function compilePart(
  ctx: FieldContext,
  access: AccessField,
  def: JsonValue | undefined,
): CompiledOne<ValueField | ClosedField> {
  const known = def ?? {}
  if (access.engineWritten) {
    // numbers are counted by record type and field; inside another field nobody counts them
    const inside = ctx.siblings !== null || ctx.inContainer
    const counted = inside && get(known, 'type') === 'sequence'
    return closed(ctx, access, known, counted ? 'not_supported' : 'field_read_only')
  }
  const made = valueField(ctx, baseOf(ctx, access.path, known), known)
  return made === null ? closed(ctx, access, known, 'not_supported') : withPreset(made, known)
}

/** A field of the record type itself. `def` undefined: the engine adds it. */
export function compileField(
  ctx: FieldContext,
  access: AccessField,
  def: JsonValue | undefined,
): CompiledOne<Exclude<RecordField, { type: 'group' }>> {
  const type = get(def, 'type')
  if (def === undefined || access.engineWritten || (type !== 'link' && type !== 'table'))
    return compilePart(ctx, access, def)
  const base = baseOf(ctx, access.path, def)
  const made =
    type === 'link' ? linkField(ctx, access, base, def) : tableField(ctx, access, base, def)
  const preset = isEmpty(get(def, 'default')) ? [] : flawed(made.field, 'default').problems
  return { field: made.field, problems: [...made.problems, ...preset] }
}

export const defsOf = (def: JsonValue | undefined, key: string): JsonObject =>
  Object.fromEntries(entries(get(def, key)))
