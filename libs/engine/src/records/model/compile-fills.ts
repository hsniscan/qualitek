/**
 * Which rules of a definition run when a record is written (decision 0030 §1): those that look rows up by plain fields
 * of the record and write what they find into plain fields. Any other rule does not run yet; one that looks rows up and
 * still does not run says why, and the records of its type are written all the same.
 */
import { GROUP_ITEM } from '@qualitek/definition'
import type { AccessModel, AccessStep, JsonObject, JsonValue } from '@qualitek/definition'
import { arr, entries, get, has, isObject, isString, str } from '@qualitek/definition/json'
import { samePlace } from './fills.ts'
import type { Compared, FieldAt, Fill, FillPair, PairPart, ValuePlace } from './fills.ts'
import { frozenMap, frozenSet } from './frozen.ts'
import { fieldAtPlace } from './place-field.ts'
import type {
  CompiledRecords,
  GroupField,
  IdleReason,
  IdleRule,
  PartField,
  PartFields,
  RecordField,
  RecordModel,
  ValueField,
} from './types.ts'

type Models = CompiledRecords['types']
type Maybe = JsonValue | undefined

/** Said by whatever finds out that the rule cannot run; caught in one place. */
class Idle extends Error {
  readonly reason: IdleReason
  constructor(reason: IdleReason) {
    super(reason)
    this.reason = reason
  }
}
const idle = (reason: IdleReason): never => {
  throw new Idle(reason)
}

const ROW_VALUE = 'lookup.'
const IN_ITEM = `${GROUP_ITEM}.`
const ORDERED: readonly string[] = ['number', 'date', 'datetime']
const COMPARED: readonly string[] = [...ORDERED, 'choice', 'text', 'long_text']
/** No link, no company and no person: whose a record is, and who may see it, never changes by a rule. */
const WRITTEN: readonly string[] = [...COMPARED, 'boolean', 'range']

interface Context {
  readonly definition: JsonObject
  readonly models: Models
  readonly steps: AccessModel['steps']
}

const placeOf = ({ path, item }: AccessStep): ValuePlace => {
  const [field = '', part = ''] = path.split('.')
  return item === null ? { at: 'field', field } : { at: 'group', field, groupItem: item, part }
}

/** The one group of the type that has a field of this name in its items. */
function groupWith(
  model: RecordModel | undefined,
  part: string,
): readonly [string, GroupField] | null {
  const found = [...(model?.fields ?? [])].flatMap(([name, field]) =>
    field.type === 'group' && [...field.items.values()].some(({ fields }) => fields.has(part))
      ? [[name, field] as const]
      : [],
  )
  return found.length === 1 ? (found[0] ?? null) : null
}

/** The own fields of the type a path leads to, item by item where it says '{method}'; null: there is no such one. */
function placesAt(
  { models, steps }: Context,
  type: string,
  path: string,
): readonly ValuePlace[] | null {
  if (path.startsWith(IN_ITEM)) {
    const part = path.slice(IN_ITEM.length)
    const [name, group] = groupWith(models.get(type), part) ?? []
    if (name === undefined || group === undefined) return null
    return [...group.items].flatMap(([groupItem, { fields }]) =>
      fields.has(part) ? [{ at: 'group', field: name, groupItem, part }] : [],
    )
  }
  const [step, ...more] = steps(type, path) ?? []
  // past a link it is a field of another record
  return step === undefined || more.length > 0 || step.index !== null ? null : [placeOf(step)]
}

const isValue = (field: RecordField | undefined): field is PartField =>
  field !== undefined && field.type !== 'link' && field.type !== 'table' && field.type !== 'group'

/** The plain field of the type with this name. */
function plainAt({ models }: Context, type: string, name: Maybe): FieldAt | null {
  const field = isString(name) ? models.get(type)?.plain.get(name) : undefined
  return field === undefined ? null : { place: { at: 'field', field: name as string }, field }
}

const isMany = (field: RecordField): boolean => field.type === 'choice' && field.many

function comparedBy(ctx: Context, type: string, table: string, entry: JsonValue): Compared {
  const name = isString(entry) ? entry : get(entry, 'field')
  const of = plainAt(ctx, type, name)
  if (
    of === null ||
    of.field.type === 'closed' ||
    !COMPARED.includes(of.field.type) ||
    isMany(of.field)
  )
    return idle('criterion')
  const own = { place: of.place, field: of.field }
  const inRow = (key: Maybe, many: boolean): FieldAt => {
    const found = plainAt(ctx, table, key)
    return found?.field.type === own.field.type && isMany(found.field) === many
      ? found
      : idle('criterion')
  }
  if (isString(entry)) return { of: own, same: inRow(entry, false) }
  if (has(entry, 'in')) return { of: own, in: inRow(get(entry, 'in'), true) }
  if (!ORDERED.includes(own.field.type)) return idle('criterion')
  const end = (key: 'from' | 'to'): FieldAt | null =>
    has(entry, key) ? inRow(get(entry, key), false) : null
  const [from, to] = [end('from'), end('to')]
  return from === null && to === null ? idle('criterion') : { of: own, from, to }
}

/** The last names of the fields a required one asks for, to be needed or not. */
function decidingNames(definition: JsonObject, type: string): ReadonlySet<string> {
  const names = (node: Maybe): readonly string[] =>
    Array.isArray(node)
      ? (node as readonly JsonValue[]).flatMap(names)
      : isObject(node)
        ? Object.entries(node).flatMap(([key, value]) =>
            key === 'field' && isString(value) ? [value.split('.').at(-1) ?? ''] : names(value),
          )
        : []
  // wherever it stands: in a group, beside a link, in the row of a table
  const inside = (node: Maybe): readonly string[] => {
    if (Array.isArray(node)) return (node as readonly JsonValue[]).flatMap(inside)
    if (!isObject(node)) return []
    const own = get(node, 'required') === true ? names(get(node, 'visible_when')) : []
    return [...own, ...Object.values(node).flatMap(inside)]
  }
  // a column that was taken away asks for nothing (decision 0031)
  const live = entries(get(get(definition, 'record_types'), type)).filter(
    ([part]) => part !== 'archived_fields',
  )
  return new Set(live.flatMap(([, part]) => inside(part)))
}

const nameAt = (place: ValuePlace): string => (place.at === 'group' ? place.part : place.field)

function writtenAt(
  ctx: Context,
  model: RecordModel,
  place: ValuePlace,
  deciding: ReadonlySet<string>,
): FieldAt<ValueField> {
  const field = fieldAtPlace(model, place)
  if (!isValue(field) || field.type === 'closed') return idle('target')
  const inKey = model.key.some((part) => part.field === place.field)
  // whether another field is needed is never decided by a rule
  return field.required || inKey || !WRITTEN.includes(field.type) || deciding.has(nameAt(place))
    ? idle('target')
    : { place, field }
}

const itemAt = (place: ValuePlace): string | null => (place.at === 'group' ? place.groupItem : null)

/** Whether no row is without it: a rule without a number would leave a value nobody knows the writer of. */
const isNeverEmpty = ({ field }: FieldAt): boolean =>
  field.type === 'closed' ? field.numbered !== null : field.required && field.visibleWhen === null

/** One field a rule writes, for each item where it says so, and the fields of the row it is read from. */
interface Column {
  readonly targets: readonly ValuePlace[]
  readonly sources: readonly FieldAt[]
}
type Columns = readonly [value: Column, number: Column, ...others: Column[]]

function columnsOf(ctx: Context, type: string, table: string, action: JsonValue): Columns {
  const [set, to, row] = [get(action, 'set'), get(action, 'to'), get(action, 'row')]
  const isPlain =
    isObject(action) && Object.keys(action).every((key) => ['set', 'to', 'row'].includes(key))
  if (!isPlain || !isString(set) || !isString(to) || !to.startsWith(ROW_VALUE))
    return idle('operation')
  const column = (path: string, from: Maybe): Column => {
    const places = isString(from) ? placesAt(ctx, table, from) : null
    const sources = (places ?? idle('operation')).map((place) => {
      const field = fieldAtPlace(ctx.models.get(table), place)
      return isValue(field) ? { place, field } : idle('operation')
    })
    return { targets: placesAt(ctx, type, path) ?? idle('target'), sources }
  }
  // the order in which a stored definition names them is not the one it was written in, so it says nothing
  const copied = entries(row).toSorted(([a], [b]) => (a < b ? -1 : 1))
  if (copied.length === 0) return idle('operation')
  const value = column(set, to.slice(ROW_VALUE.length))
  const others = copied.map(([path, from]) => column(path, from))
  const number = others.find(({ sources }) => sources.length > 0 && sources.every(isNeverEmpty))
  if (number === undefined) return idle('number')
  return [value, number, ...others.filter((one) => one !== number)]
}

function pairsOf(
  ctx: Context,
  type: string,
  table: string,
  action: JsonValue,
  leftOut: (item: string) => void,
): readonly FillPair[] {
  const columns = columnsOf(ctx, type, table, action)
  const model = ctx.models.get(type) ?? idle('target')
  const deciding = decidingNames(ctx.definition, type)
  return columns[0].targets.flatMap((target): readonly FillPair[] => {
    const item = itemAt(target)
    const parts = columns.flatMap(({ targets, sources }): readonly PairPart[] => {
      const place = targets.find((one) => itemAt(one) === item)
      const from = sources.find((one) => [null, item].includes(itemAt(one.place)))
      if (place === undefined || from === undefined) return []
      return [{ ...writtenAt(ctx, model, place, deciding), from }]
    })
    const [first, second, ...rest] = parts
    // an item that lacks one of the fields has no pair, and nothing else would say why it stays empty
    if (parts.length < columns.length || first === undefined || second === undefined) {
      leftOut(item ?? '')
      return []
    }
    // what stands there from the beginning would say that a rule wrote the value
    if ([second, ...rest].some(({ field }) => field.preset !== null)) return idle('number')
    const group = model.fields.get(target.field)
    const active = group?.type !== 'group' || group.items.get(item ?? '')?.active === true
    return [{ parts: [first, second, ...rest], active }]
  })
}

const TRIGGER = /^update:(.+)$/u

function triggers(
  ctx: Context,
  type: string,
  rule: JsonValue,
): Pick<Fill, 'onCreate' | 'onUpdate'> {
  const on = arr(get(rule, 'on')).map((one) => (isString(one) ? one : idle('trigger')))
  const places = on.flatMap((one): readonly ValuePlace[] => {
    if (one === 'create' || one === 'update') return []
    const [place, ...more] = placesAt(ctx, type, TRIGGER.exec(one)?.[1] ?? '') ?? []
    const field = place && fieldAtPlace(ctx.models.get(type), place)
    // what is worked out does not change yet
    const isNone = field === undefined || field.type === 'closed' || more.length > 0
    return place === undefined || isNone ? idle('trigger') : [place]
  })
  return { onCreate: on.includes('create'), onUpdate: on.includes('update') ? null : places }
}

interface Found {
  readonly type: string
  readonly fill: Fill
  /** The items that have the value and not all that is written beside it. */
  readonly leftOut: readonly string[]
}

function fillOf(ctx: Context, type: string, rule: JsonValue): Found {
  const lookup = get(rule, 'lookup')
  const table = str(get(lookup, 'table')) ?? ''
  if (!ctx.models.has(type) || !ctx.models.has(table) || table === type) return idle('table')
  if (has(rule, 'when')) return idle('when')
  if (has(rule, 'check')) return idle('operation')
  const actions = arr(get(rule, 'do'))
  if (actions.length === 0) return idle('operation')
  const leftOut = new Set<string>()
  const fill = {
    ...{ rule: str(get(rule, 'id')) ?? '', table, bulk: get(rule, 'bulk') === true },
    ...triggers(ctx, type, rule),
    criteria: arr(get(lookup, 'match')).map((entry) => comparedBy(ctx, type, table, entry)),
    pairs: actions.flatMap((action) =>
      pairsOf(ctx, type, table, action, (item) => leftOut.add(item)),
    ),
  }
  return { type, fill, leftOut: [...leftOut] }
}

const writtenBy = ({ pairs }: Fill): readonly ValuePlace[] =>
  pairs.flatMap(({ parts }) => parts.map(({ place }) => place))
const readBy = ({ criteria }: Fill): readonly ValuePlace[] => criteria.map(({ of }) => of.place)
const meet = (some: readonly ValuePlace[], others: readonly ValuePlace[]): boolean =>
  some.some((one) => others.some((other) => samePlace(one, other)))

/** Whether it writes one place twice, or what it looks up by itself. */
function runsIntoItself(fill: Fill): boolean {
  const written = writtenBy(fill)
  const isTwice = written.some(
    (one, i) => written.findIndex((other) => samePlace(one, other)) !== i,
  )
  return isTwice || meet(written, readBy(fill))
}
/** One pass is enough only while no rule hangs on what another one writes. */
const runsInto = (a: Fill, b: Fill): boolean =>
  meet(writtenBy(a), [...writtenBy(b), ...readBy(b)]) || meet(writtenBy(b), readBy(a))

/** The number of a rule is written by nobody else (`byRule`). */
function withNumbers(model: RecordModel, fills: readonly Fill[]): RecordModel {
  const paths = new Set(
    fills.flatMap(({ pairs }) =>
      pairs.flatMap(({ parts: [, ...copied] }) => copied.map(({ field }) => field.path)),
    ),
  )
  const mark = (field: PartField): PartField =>
    field.type !== 'closed' && paths.has(field.path)
      ? Object.freeze({ ...field, byRule: true as const })
      : field
  const markAll = (fields: PartFields): PartFields =>
    frozenMap([...fields].map(([name, field]) => [name, mark(field)] as const))
  const markField = (field: RecordField): RecordField => {
    if (field.type === 'link' || field.type === 'table') return field
    if (field.type !== 'group') return mark(field)
    const items = [...field.items].map(
      ([item, one]) => [item, { ...one, fields: markAll(one.fields) }] as const,
    )
    return { ...field, items: frozenMap(items) }
  }
  return {
    ...model,
    plain: markAll(model.plain),
    fields: frozenMap([...model.fields].map(([name, field]) => [name, markField(field)] as const)),
  }
}

export type CompiledFills = Pick<CompiledRecords, 'types' | 'fills' | 'idleRules' | 'appliedTables'>

/** `models`: the record types as they are read without their rules; they come back with what the rules make of them. */
export function compileFills(
  definition: JsonObject,
  { steps }: AccessModel,
  models: Models,
): CompiledFills {
  const ctx = { definition, models, steps }
  const looking = arr(get(definition, 'rules')).filter((rule) => has(rule, 'lookup'))
  const idleRules: IdleRule[] = []
  const found = looking.flatMap((rule): readonly Found[] => {
    const type = str(get(rule, 'record_type')) ?? ''
    try {
      const one = fillOf(ctx, type, rule)
      if (!runsIntoItself(one.fill)) return [one]
      idleRules.push({ type, rule: one.fill.rule, reason: 'chain' })
    } catch (error) {
      if (!(error instanceof Idle)) throw error
      idleRules.push({ type, rule: str(get(rule, 'id')) ?? '', reason: error.reason })
    }
    return []
  })
  const isFree = (one: (typeof found)[number]): boolean =>
    found.every(
      (other) => other === one || other.type !== one.type || !runsInto(one.fill, other.fill),
    )
  const free = found.filter(isFree)
  idleRules.push(
    ...found
      .filter((one) => !isFree(one))
      .map(({ type, fill }) => ({ type, rule: fill.rule, reason: 'chain' as const })),
    ...free.flatMap(({ type, fill, leftOut }) =>
      leftOut.map((item) => ({ type, rule: fill.rule, reason: 'item' as const, item })),
    ),
  )
  const byType = Map.groupBy(free, ({ type }) => type)
  const running = new Set(free.map(({ fill }) => fill.rule))
  const tableOf = (rule: JsonValue): string => str(get(get(rule, 'lookup'), 'table')) ?? ''
  const waiting = new Set(
    looking.filter((rule) => !running.has(str(get(rule, 'id')) ?? '')).map(tableOf),
  )
  const fills = [...byType].map(([type, all]) => [type, all.map(({ fill }) => fill)] as const)
  return {
    fills: frozenMap(fills),
    idleRules,
    appliedTables: frozenSet(looking.map(tableOf).filter((table) => !waiting.has(table))),
    types: frozenMap(
      [...models].map(([id, model]) => [
        id,
        withNumbers(model, byType.get(id)?.map(({ fill }) => fill) ?? []),
      ]),
    ),
  }
}
