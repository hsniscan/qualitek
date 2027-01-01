/** Record types and their fields (port of check_field / check_record_types / check_derived_cycles). */
import { compareStr, listOfStrings, pyStr, sortedStrings, truthy } from '../json/py.ts'
import { arr, entries, get, has, isArray, isObject, isString, keys, obj } from '../json/value.ts'
import type { JsonObject, Maybe } from '../json/value.ts'
import { checkDescribe } from './cell-entry.ts'
import { checkCondition, checkGroupCondition, checkRoleList, checkSetting } from './conditions.ts'
import { checkExpression } from './expressions.ts'
import { BUILTIN_RECORD_TYPES, optionIds, RESERVED_NAMES } from './model.ts'
import { caseValues, noteOptions } from './option-uses.ts'
import { checkRollup } from './rollups.ts'
import { checkSlots } from './slots.ts'
import { depKey, err, parseDepKey } from './state.ts'
import type { DepKey, Group, State } from './state.ts'
import { checkDecidedTogether, checkImportable, checkReplaceBy } from './uploads.ts'

type NamedGroup = Group & { readonly name: string }

function knownList(v: State, id: Maybe): id is string {
  return isString(id) && has(v.options, id)
}

/** Blank text, an empty list or an empty object: written, but it leaves the field without a value. */
function isEmptyDefault(x: Maybe): boolean {
  if (isString(x)) return /^\s*$/.test(x)
  return (isArray(x) || isObject(x)) && !truthy(x)
}

/** `inner`: the field is a table column or an extra field of a link. */
export function checkField(
  v: State,
  where: string,
  fname: string,
  fv: Maybe,
  rt: string,
  group?: NamedGroup,
  inner = false,
): void {
  const f = obj(fv)
  const t = get(f, 'type')
  if (inner || group !== undefined) checkNotContainer(v, where, f)
  if (!has(f, 'label')) err(v, where, 'field_without_label', 'field has no label')
  if (get(f, 'required') === true && isEmptyDefault(get(f, 'default'))) {
    const message = 'a required field cannot have an empty default'
    err(v, where, 'required_empty_default', message)
  }
  checkRoleList(v, `${where}.editable_by`, get(f, 'editable_by'))
  checkReplaceBy(v, where, f, inner)
  checkOnlyFor(v, where, f, group)
  if (has(f, 'order') && (group === undefined || get(f, 'custom') !== true)) {
    const message =
      "'order' is only for a field added in the project ('custom') inside a field group"
    err(v, where, 'order_not_in_group', message)
  }
  if (truthy(get(f, 'visible_when'))) {
    if (group !== undefined)
      checkGroupCondition(v, `${where}.visible_when`, get(f, 'visible_when'), rt, group)
    else checkCondition(v, `${where}.visible_when`, get(f, 'visible_when'), rt, { this: rt })
  }
  if (t === 'choice') checkChoice(v, where, f)
  else if (t === 'link') checkLink(v, where, f, rt, inner || group !== undefined)
  else if (t === 'user') checkRoleList(v, `${where}.roles`, get(f, 'roles'))
  else if (t === 'computed') checkComputed(v, where, fname, f, rt, group)
  else if (t === 'rollup') {
    checkRollup(v, where, fname, f, rt, group?.name)
    checkImportable(v, where, rt, f)
  } else if (t === 'table') checkTable(v, where, f, rt)
  if (isSettingDefault(f)) {
    // the engine begins a record with a fixed value alone: with any other no record of the type could be written
    const message = `default '${pyStr(get(f, 'default'))}' is a setting; a default is a fixed value`
    err(v, where, 'default_is_setting', message)
  }
}

function isSettingDefault(f: JsonObject): boolean {
  const written = get(f, 'default')
  return isString(written) && written.startsWith('settings.')
}

/** No field list and no dependency map can name what is inside such a field, so it could not be hidden. */
function checkNotContainer(v: State, where: string, f: JsonObject): void {
  const type = get(f, 'type')
  if (type !== 'table' && !(type === 'link' && truthy(get(f, 'through')))) return
  const message =
    "a field inside a field group, a table or a link's 'through' cannot be a table or carry 'through' fields"
  err(v, where, 'nested_container', message)
}

function checkOnlyFor(v: State, where: string, f: JsonObject, group: NamedGroup | undefined): void {
  const onlyFor = get(f, 'only_for')
  if (group !== undefined && truthy(onlyFor)) {
    noteOptions(v, `${where}.only_for`, onlyFor, group.over)
    const bad = sortedStrings(arr(onlyFor).map(pyStr), true).filter((x) => !group.items.has(x))
    if (bad.length > 0) {
      err(
        v,
        `${where}.only_for`,
        'only_for_unknown_items',
        `not items of '${pyStr(group.over)}': ${listOfStrings(bad)}`,
      )
    }
  } else if (truthy(onlyFor)) {
    err(
      v,
      `${where}.only_for`,
      'only_for_outside_group',
      'only_for is only meaningful inside a field group',
    )
  }
}

function checkChoice(v: State, where: string, f: JsonObject): void {
  const options = get(f, 'options')
  if (!isSettingDefault(f)) noteOptions(v, where, get(f, 'default'), options)
  if (!knownList(v, options)) {
    err(v, where, 'unknown_option_list', `unknown option list '${pyStr(options)}'`)
  } else if (
    has(f, 'default') &&
    !isSettingDefault(f) &&
    !(isString(get(f, 'default')) && optionIds(v, options).has(pyStr(get(f, 'default'))))
  ) {
    err(
      v,
      where,
      'default_not_in_option_list',
      `default '${pyStr(get(f, 'default'))}' is not in option list '${options}'`,
    )
  }
}

/** `nested`: the field is inside a field group, a table or another link's 'through'. */
function checkLink(v: State, where: string, f: JsonObject, rt: string, nested: boolean): void {
  const to = get(f, 'to')
  if (!isString(to) || !v.rts.has(to))
    err(v, where, 'unknown_link_target', `link target '${pyStr(to)}' does not exist`)
  if (truthy(get(f, 'max')) && !truthy(get(f, 'many')))
    err(v, where, 'link_max_without_many', "'max' needs many: true")
  checkSlots(v, where, f, nested)
  for (const [tn, tf] of entries(get(f, 'through'))) {
    if (!truthy(get(f, 'many')))
      err(v, where, 'link_through_without_many', "'through' needs many: true")
    checkField(v, `${where}.through.${tn}`, tn, tf, rt, undefined, true)
  }
}

function checkComputed(
  v: State,
  where: string,
  fname: string,
  f: JsonObject,
  rt: string,
  group?: NamedGroup,
): void {
  const deps = new Set<DepKey>()
  for (const ref of checkExpression(v, `${where}.formula`, get(f, 'formula'), rt, deps)) {
    if (!(isString(ref) && has(v.metrics, ref)))
      err(v, `${where}.formula`, 'unknown_metric', `unknown metric '${pyStr(ref)}'`)
  }
  v.dep.set(depKey(rt, group !== undefined ? `${group.name}.${fname}` : fname), deps)
  const options = get(f, 'options')
  noteOptions(v, `${where}.formula`, [...caseValues(get(f, 'formula'))], options)
  if (truthy(options) && !knownList(v, options)) {
    err(v, where, 'unknown_option_list', `unknown option list '${pyStr(options)}'`)
  } else if (truthy(options) && isObject(get(f, 'formula'))) {
    const ids = optionIds(v, options)
    for (const c of arr(get(get(f, 'formula'), 'cases'))) {
      const value = get(c, 'value')
      if (isString(value) && !ids.has(value)) {
        err(
          v,
          where,
          'case_value_not_in_option_list',
          `case value '${value}' is not in option list '${pyStr(options)}'`,
        )
      }
    }
  }
}

function checkTable(v: State, where: string, f: JsonObject, rt: string): void {
  for (const [cn, cf] of entries(get(f, 'columns')))
    checkField(v, `${where}.columns.${cn}`, cn, cf, rt, undefined, true)
  const rows = get(f, 'rows')
  if (isObject(rows) && !knownList(v, get(rows, 'over'))) {
    err(
      v,
      where,
      'table_rows_unknown_list',
      `table rows over unknown option list '${pyStr(get(rows, 'over'))}'`,
    )
  }
  const tol = obj(get(f, 'tolerance'))
  for (const k of ['abs_max', 'min', 'max']) {
    const x = get(tol, k)
    if (isString(x)) checkSetting(v, `${where}.tolerance`, x)
  }
  const column = get(tol, 'column')
  if (truthy(column) && !(isString(column) && has(get(f, 'columns') ?? {}, column))) {
    err(v, where, 'tolerance_column_unknown', `tolerance column '${pyStr(column)}' is not a column`)
  }
}

export function checkRecordTypes(v: State): void {
  for (const [name, rt] of entries(get(v.d, 'record_types'))) {
    const w = `record_types.${name}`
    if (Object.hasOwn(BUILTIN_RECORD_TYPES, name))
      err(v, w, 'reserved_record_type', 'name is reserved for a built-in record type')
    checkReservedNames(v, w, rt)
    for (const [fname, f] of entries(get(rt, 'fields')))
      checkField(v, `${w}.fields.${fname}`, fname, f, name)
    checkFieldGroups(v, w, name, obj(rt))
    checkRecordTypeKeys(v, w, name, obj(rt))
    checkDescribe(v, w, name, rt)
    checkDecidedTogether(v, w, name, obj(rt))
  }
}

function checkReservedNames(v: State, w: string, rt: Maybe): void {
  for (const part of ['fields', 'field_groups']) {
    for (const name of keys(get(rt, part)).filter((x) => RESERVED_NAMES.has(x))) {
      const message = `'${name}' is a name of the engine and must not be declared`
      err(v, `${w}.${part}.${name}`, 'reserved_field_name', message)
    }
  }
}

function checkFieldGroups(v: State, w: string, name: string, rt: JsonObject): void {
  for (const [g, gd] of entries(get(rt, 'field_groups'))) {
    const wg = `${w}.field_groups.${g}`
    if (!knownList(v, get(gd, 'repeat_over'))) {
      err(v, wg, 'unknown_option_list', `unknown option list '${pyStr(get(gd, 'repeat_over'))}'`)
      continue
    }
    if (!has(gd, 'label')) err(v, wg, 'field_group_without_label', 'field group has no label')
    const group = v.groups.get(name)?.get(g)
    if (group === undefined) continue
    if (Object.hasOwn(v.rts.get(name)?.fields ?? {}, g)) {
      err(
        v,
        wg,
        'group_named_like_field',
        `field group '${g}' has the same id as a field of '${name}'`,
      )
    }
    const declared = new Set(keys(get(rt, 'fields')))
    const clash = sortedStrings([...group.items].filter((i) => declared.has(i)))
    if (clash.length > 0) {
      err(
        v,
        wg,
        'group_items_collide',
        `option ids collide with field names: ${listOfStrings(clash)}`,
      )
    }
    for (const [fname, f] of entries(get(gd, 'fields'))) {
      checkField(v, `${wg}.fields.${fname}`, fname, f, name, { ...group, name: g })
    }
  }
}

function checkRecordTypeKeys(v: State, w: string, name: string, rt: JsonObject): void {
  const fields = v.rts.get(name)?.fields ?? {}
  for (const k of arr(get(rt, 'key'))) {
    if (!isString(k) || !Object.hasOwn(fields, k))
      err(v, `${w}.key`, 'unknown_key_field', `key field '${pyStr(k)}' does not exist`)
  }
  const pf = get(rt, 'party_field')
  if (
    truthy(pf) &&
    get(isString(pf) && Object.hasOwn(fields, pf) ? fields[pf] : undefined, 'type') !== 'party'
  ) {
    err(v, `${w}.party_field`, 'party_field_not_party', `'${pyStr(pf)}' is not a party field`)
  }
  const parent = get(rt, 'parent')
  if (truthy(parent) && !(isString(parent) && v.rts.has(parent))) {
    err(v, `${w}.parent`, 'unknown_record_type', `unknown record type '${pyStr(parent)}'`)
  }
  for (const [m, src] of entries(get(rt, 'measures'))) {
    if (!isString(src)) continue
    const f = Object.hasOwn(fields, src) ? fields[src] : undefined
    if (!truthy(f))
      err(v, `${w}.measures.${m}`, 'measure_unknown_field', `field '${src}' does not exist`)
    else if (!['number', 'computed', 'rollup'].includes(pyStr(get(f, 'type')))) {
      err(v, `${w}.measures.${m}`, 'measure_not_numeric', `field '${src}' is not numeric`)
    }
  }
}

/** Cycles among rollup and computed fields. */
export function checkDerivedCycles(v: State): void {
  const derived = new Set(v.dep.keys())
  const graph = new Map([...v.dep].map(([n, deps]) => [n, [...deps].filter((d) => derived.has(d))]))
  const state = new Map<DepKey, number>()
  const stack: DepKey[] = []
  const dfs = (n: DepKey): void => {
    state.set(n, 1)
    stack.push(n)
    for (const m of graph.get(n) ?? []) {
      if (state.get(m) === 1) {
        const cyc = [...stack.slice(stack.indexOf(m)), m]
        const shown = cyc.map((k) => parseDepKey(k).join('.')).join(' -> ')
        err(v, 'record_types', 'derived_cycle', `cyclic rollup/computed dependency: ${shown}`)
      } else if (state.get(m) === undefined) {
        dfs(m)
      }
    }
    stack.pop()
    state.set(n, 2)
  }
  const nodes = [...graph.keys()].sort((a, b) => {
    const [ra, ka] = parseDepKey(a)
    const [rb, kb] = parseDepKey(b)
    return compareStr(ra, rb) || compareStr(ka, kb)
  })
  for (const n of nodes) if (state.get(n) === undefined) dfs(n)
}
