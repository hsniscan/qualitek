/**
 * What a rule writes of the row it found (port of tools/lookup_writes.py; decision 0023 §4, §5): 'lookup.<field>' as a
 * value, 'prefer' and 'row'. The rules and their reasons are in that file's docstring.
 */
import { pyStr, truthy } from '../json/py.ts'
import { arr, entries, get, has, isArray, isObject, isString } from '../json/value.ts'
import type { JsonObject, JsonValue, Maybe } from '../json/value.ts'
import { isOrdered, kindOf, typeOf } from './lookups.ts'
import { groupField, GROUP_ITEM, quietResolve, tryResolve } from './resolve.ts'
import type { Resolved } from './resolve.ts'
import { err } from './state.ts'
import type { FieldDef, State } from './state.ts'

const TEXT = ['text', 'long_text', 'sequence']

const isRowValue = (value: Maybe): value is string => isString(value) && value.startsWith('lookup.')

/** Undefined: the path leads nowhere, which is reported where the value is checked. */
const rowField = (v: State, table: string, value: string): FieldDef | undefined =>
  quietResolve(v, table, value.slice(7))?.fdef ?? undefined

// ----------------------------------------------------------------------------- 'prefer'
/** The highest of several values: only of what has an order. */
export function checkPrefer(v: State, w: string, rule: JsonObject, table: string): void {
  if (!has(get(rule, 'lookup'), 'prefer')) return
  for (const [where, value] of usedValues(w, rule)) {
    const field = isRowValue(value) ? rowField(v, table, value) : undefined
    if (field === undefined || kindOf(field) === undefined || isOrdered(field)) continue
    const message = `'${pyStr(value)}' has no highest value (${typeOf(field)})`
    err(v, where, 'lookup_prefer_no_order', message)
  }
}

function usedValues(w: string, rule: JsonObject): readonly (readonly [string, JsonValue])[] {
  const placed = (at: string, node: Maybe): (readonly [string, JsonValue])[] =>
    valuesIn(node).map((value) => [at, value])
  const written = arr(get(rule, 'do')).flatMap((a, i) => {
    const at = `${w}.do[${String(i)}]`
    const named = (key: string, values: Maybe): (readonly [string, JsonValue])[] =>
      entries(values).flatMap(([k, x]) => placed(`${at}.${key}.${k}`, x))
    return [
      ...placed(`${at}.to`, get(a, 'to')),
      ...named('values', get(a, 'values')),
      ...named('task.values', get(get(a, 'task'), 'values')),
    ]
  })
  return [...written, ...placed(`${w}.check`, get(rule, 'check'))]
}

/** Every value in a value, a list of values or a condition. */
function valuesIn(node: Maybe): readonly JsonValue[] {
  if (node === undefined) return []
  if (isArray(node)) return node.flatMap(valuesIn)
  return isObject(node) ? Object.values(node).flatMap(valuesIn) : [node]
}

// ----------------------------------------------------------------------------- kinds
interface Target {
  readonly path: string
  readonly field: FieldDef | undefined
  /** Written for each item of a group. */
  readonly repeats: boolean
}

export function checkWritten(
  v: State,
  where: string,
  value: Maybe,
  table: string | undefined,
  target: Target,
): void {
  if (table === undefined) return
  for (const x of isArray(value) ? value : [value]) {
    if (!isRowValue(x)) continue
    if (x.startsWith(`lookup.${GROUP_ITEM}.`) && !target.repeats) {
      const message = `'${x}' has no item here; only 'set' repeats for each`
      err(v, where, 'group_item_in_record', message)
    } else {
      checkFits(v, where, [x, rowField(v, table, x)], [target.path, target.field])
    }
  }
}

type Named = readonly [name: string, field: FieldDef | undefined]

function checkFits(v: State, where: string, [name, f]: Named, [path, to]: Named): void {
  if (f === undefined || to === undefined) return
  const [kind, toKind] = [writeKind(f), writeKind(to)]
  if (kind !== undefined && toKind !== undefined && kind !== toKind) {
    const message = `'${name}' (${kind}) cannot be written into '${path}' (${toKind})`
    err(v, where, 'lookup_value_kind', message)
  } else if (holdsSeveral(name, f) && !holdsSeveral(path, to)) {
    const message = `'${name}' holds several values and cannot be written into '${path}', which holds one`
    err(v, where, 'lookup_value_many', message)
  }
}

const writeKind = (f: FieldDef): string | undefined =>
  TEXT.includes(typeOf(f)) ? 'text' : kindOf(f)

const holdsSeveral = (path: string, f: FieldDef): boolean =>
  truthy(get(f, 'many')) && !path.endsWith(']')

// ----------------------------------------------------------------------------- items of a group
/**
 * Whether the value of a 'set' is that of the current item of a group of the row ('lookup.{method}.percent'): then
 * 'set' names the same item, of a group over the same list.
 */
export function checkItemLists(
  v: State,
  where: string,
  action: JsonObject,
  rt: string,
  table: string | undefined,
): boolean {
  const [path, value] = [pyStr(get(action, 'set')), get(action, 'to')]
  if (table === undefined || !isString(value) || !value.startsWith(`lookup.${GROUP_ITEM}.`))
    return false
  if (!path.includes(GROUP_ITEM)) {
    const message = `'${GROUP_ITEM}' in the value needs '${GROUP_ITEM}' in 'set'`
    err(v, where, 'group_item_only_in_value', message)
    return true
  }
  const [over, rowOver] = [itemList(v, rt, path), itemList(v, table, value.slice(7))]
  if (over !== undefined && rowOver !== undefined && over !== rowOver) {
    const message = `'set' repeats over '${pyStr(over)}', the value over '${pyStr(rowOver)}'`
    err(v, where, 'group_item_lists_differ', message)
  }
  return true
}

/** The option list of the group a path '{method}.field' is in; undefined: another path, or no such field. */
function itemList(v: State, rt: string, path: string): Maybe {
  const dot = path.indexOf('.')
  if (dot < 0 || path.slice(0, dot) !== GROUP_ITEM) return undefined
  const found = groupField(v, rt, GROUP_ITEM, path.slice(dot + 1))
  return found === undefined ? undefined : v.groups.get(rt)?.get(found.group)?.over
}

// ----------------------------------------------------------------------------- 'row'
/** `targetOf` checks a field the rule writes and returns what it resolves to. */
export function checkRow(
  v: State,
  wa: string,
  action: JsonObject,
  rt: string,
  table: string | undefined,
  targetOf: (where: string, path: string) => Resolved | undefined,
): void {
  if (!has(action, 'row')) return
  if (!isRowValue(get(action, 'to'))) {
    const message = "needs a value of the row in 'to' ('lookup.<field>')"
    err(v, `${wa}.row`, 'row_without_row_value', message)
    return
  }
  for (const [path, name] of entries(get(action, 'row'))) {
    const where = `${wa}.row.${path}`
    checkSameItem(v, where, rt, pyStr(get(action, 'set')), path)
    const res = targetOf(where, path)
    const found = table === undefined ? undefined : tryResolve(v, where, table, pyStr(name))
    checkFits(v, where, [pyStr(name), found?.fdef ?? undefined], [path, res?.fdef ?? undefined])
  }
}

/** Each item of a group has a row of its own: what is copied of it stays beside the value. */
function checkSameItem(v: State, where: string, rt: string, path: string, other: string): void {
  if (path === other) {
    err(v, where, 'row_target_is_set', `'${other}' is written by 'set'`)
  } else if (path.includes(GROUP_ITEM) !== other.includes(GROUP_ITEM)) {
    const message = `'${path}' and '${other}' have to name '${GROUP_ITEM}' both or neither`
    err(v, where, 'row_item_only_in_one', message)
  } else {
    const [over, otherOver] = [itemList(v, rt, path), itemList(v, rt, other)]
    if (over === undefined || otherOver === undefined || over === otherOver) return
    const message = `'set' repeats over '${pyStr(over)}', '${other}' over '${pyStr(otherOver)}'`
    err(v, where, 'group_item_lists_differ', message)
  }
}
