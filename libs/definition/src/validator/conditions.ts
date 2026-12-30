/**
 * Values and conditions (port of check_setting, check_role_list, check_recipients, check_value,
 * check_group_item_value, check_condition, check_group_condition, cond_deps).
 */
import { listOfStrings, pyStr, repr, sortedStrings, truthy } from '../json/py.ts'
import { arr, entries, get, has, isArray, isObject, isString, obj } from '../json/value.ts'
import type { JsonObject, JsonValue, Maybe } from '../json/value.ts'
import { optionIds } from './model.ts'
import { noteFieldOptions } from './option-uses.ts'
import { GROUP_ITEM, resolve, ResolveError, quietResolve, tryResolve } from './resolve.ts'
import type { RtArg } from './resolve.ts'
import { valueDef } from './rollups.ts'
import { but, depKey, err, note } from './state.ts'
import type { Ctx, DepKey, FieldDef, Group, State } from './state.ts'
import { checkValueTypes } from './value-types.ts'

export const OPS = ['is', 'is_not', 'in', 'gt', 'gte', 'lt', 'lte', 'contains', 'shares'] as const
const LITERAL_OPS = new Set(['is', 'is_not', 'in'])

export function checkSetting(v: State, where: string, ref: string): void {
  const name = ref.slice(ref.indexOf('.') + 1)
  note(v, where, ['setting', name])
  if (!has(v.settings, name)) err(v, where, 'unknown_setting', `unknown setting '${name}'`)
}

export function checkRoleList(v: State, where: string, roles: Maybe): void {
  for (const r of arr(roles)) {
    const id = pyStr(r)
    note(v, where, ['role', id])
    if (!isString(r) || !has(v.roles, r)) err(v, where, 'unknown_role', `unknown role '${id}'`)
  }
}

export function checkRecipients(v: State, where: string, to: Maybe, rt?: RtArg): void {
  if (isArray(to)) {
    checkRoleList(v, where, to)
  } else if (isString(to)) {
    if (to.startsWith('lists.')) {
      const id = to.slice(6)
      note(v, where, ['list', id])
      if (!has(obj(get(get(v.d, 'project'), 'lists')), id)) {
        err(v, where, 'unknown_recipient_list', `unknown recipient list '${id}'`)
      }
    } else if (to.startsWith('field:') && truthy(rt)) {
      tryResolve(v, where, rt, to.slice(6))
    }
  }
}

const ROOTS = ['this', 'source', 'item'] as const

/** A value: a literal checked against the field's option list / states, or a reference checked to resolve. */
export function checkValue(
  v: State,
  where: string,
  val: Maybe,
  ctx: Ctx,
  field?: FieldDef | null,
): void {
  if (isArray(val)) {
    for (const x of val) checkValue(v, where, x, ctx, field)
    return
  }
  if (!isString(val)) return
  if (val.startsWith('settings.')) {
    checkSetting(v, where, val)
    return
  }
  for (const root of ROOTS) {
    const rt = ctx[root]
    if (val === root) {
      if (rt === undefined)
        err(v, where, 'reference_without_meaning', `'${root}' used where it has no meaning`)
      return
    }
    if (val.startsWith(`${root}.`)) {
      if (rt === undefined) {
        err(
          v,
          where,
          'reference_without_meaning',
          `'${root}.' reference used where it has no meaning: '${val}'`,
        )
      } else {
        tryResolve(v, where, rt, val.slice(root.length + 1))
      }
      return
    }
  }
  if (val.startsWith('lookup.')) {
    if (ctx.lookup === undefined)
      err(v, where, 'lookup_without_lookup', `'${val}' used without a lookup`)
    else tryResolve(v, where, ctx.lookup, val.slice(7))
    return
  }
  if (val.startsWith('link.')) {
    if (ctx.link === undefined) {
      err(v, where, 'link_value_outside_link', `'${val}' used outside a link with 'through' fields`)
    } else if (!has(ctx.link, val.slice(5))) {
      err(v, where, 'link_value_unknown', `'${val.slice(5)}' is not a 'through' field of the link`)
    }
    return
  }
  if (val === 'today') return
  if (val === GROUP_ITEM) {
    checkGroupItemValue(v, where, ctx, field)
    return
  }
  checkLiteral(v, where, val, field)
}

function checkLiteral(
  v: State,
  where: string,
  val: string,
  field: FieldDef | null | undefined,
): void {
  if (field === undefined || field === null) return
  const t = get(field, 'type')
  const options = get(field, 'options')
  if (
    t === 'choice' &&
    isString(options) &&
    has(v.options, options) &&
    !optionIds(v, options).has(val)
  ) {
    err(
      v,
      where,
      'value_not_in_option_list',
      `value '${val}' is not an item of option list '${options}'`,
    )
  } else if (t === '_state' || t === '_enum') {
    const values = arr(get(field, 'values'))
    if (!values.includes(val)) {
      const shown = listOfStrings(sortedStrings(values.filter((x) => truthy(x)).map(String)))
      err(v, where, 'value_not_a_state', `value '${val}' is not a valid state/value (${shown})`)
    }
  }
}

/** '{method}' as a value: the current item of the field group that holds the rollup being checked. */
function checkGroupItemValue(
  v: State,
  where: string,
  ctx: Ctx,
  field: FieldDef | null | undefined,
): void {
  if (ctx.groupOver === undefined || ctx.groupOver === null) {
    err(
      v,
      where,
      'group_item_outside_group',
      `'${GROUP_ITEM}' as a value is only meaningful in the 'where' of a rollup inside a field group`,
    )
  } else if (
    get(field ?? undefined, 'type') !== 'choice' ||
    get(field ?? undefined, 'options') !== ctx.groupOver
  ) {
    err(
      v,
      where,
      'group_item_wrong_field',
      `'${GROUP_ITEM}' must be compared (is/is_not/in) with a choice field over '${pyStr(ctx.groupOver)}'`,
    )
  }
}

export function checkCondition(v: State, where: string, c: Maybe, rt: RtArg, ctx: Ctx): void {
  if (!isObject(c)) return
  if (has(c, 'all') || has(c, 'any')) {
    const key = has(c, 'all') ? 'all' : 'any'
    arr(get(c, key)).forEach((sub, i) => {
      checkCondition(v, `${where}.${key}[${String(i)}]`, sub, rt, ctx)
    })
    return
  }
  if (has(c, 'not')) {
    checkCondition(v, `${where}.not`, get(c, 'not'), rt, ctx)
    return
  }
  const itemRt = eachItem(v, where, c, rt)
  if (has(c, 'related')) {
    checkRelated(v, where, c, rt, ctx, itemRt)
    return
  }
  checkFieldCondition(v, where, c, rt, ctx, itemRt)
}

function eachItem(v: State, where: string, c: JsonObject, rt: RtArg): string | undefined {
  const each = get(c, 'each')
  if (!truthy(each)) return undefined
  const r = tryResolve(v, `${where}.each`, rt, pyStr(each))
  if (!r) return undefined
  if (!truthy(r.fdef ?? undefined) || get(r.fdef ?? undefined, 'type') !== 'link') {
    err(v, `${where}.each`, 'each_not_a_link', `'${pyStr(each)}' is not a link field`)
    return undefined
  }
  return pyStr(get(r.fdef ?? undefined, 'to'))
}

function checkRelated(
  v: State,
  where: string,
  c: JsonObject,
  rt: RtArg,
  ctx: Ctx,
  itemRt?: string,
): void {
  const rel = get(c, 'related')
  if (!isString(rel) || !v.rts.has(rel)) {
    err(v, `${where}.related`, 'unknown_record_type', `unknown record type '${pyStr(rel)}'`)
    return
  }
  const ictx = but(ctx, {
    this: ctx.this === undefined ? rtOrUndefined(rt) : ctx.this,
    item: truthy(itemRt) ? itemRt : ctx.item,
  })
  if (has(c, 'where')) checkCondition(v, `${where}.where`, get(c, 'where'), rel, ictx)
  for (const [k, val] of entries(get(c, 'count'))) {
    if (isString(val)) checkSetting(v, `${where}.count`, val)
    checkValueTypes(v, `${where}.count`, k, val, { type: 'number' }, ctx)
  }
}

function rtOrUndefined(rt: RtArg): string | undefined {
  return isString(rt) ? rt : rt === undefined || rt === null ? undefined : pyStr(rt)
}

function checkFieldCondition(
  v: State,
  where: string,
  c: JsonObject,
  rt: RtArg,
  ctx: Ctx,
  itemRt?: string,
): void {
  const ops = OPS.filter((o) => has(c, o))
  if (ops.length !== 1) {
    const found = ops.length > 0 ? listOfStrings(ops) : 'none'
    err(
      v,
      where,
      'condition_operator_count',
      `a field condition needs exactly one operator, found ${found}`,
    )
    return
  }
  const op = ops[0] as string
  const targetRt = truthy(get(c, 'each')) ? itemRt : rt
  if (targetRt === undefined || targetRt === null) return
  const fieldPath = pyStr(get(c, 'field'))
  let fdef: FieldDef | null | undefined = undefined
  try {
    const r = resolve(v, targetRt, fieldPath, { where: `${where}.field` })
    fdef = valueDef(v, r.owner, r.fdef)
  } catch (e) {
    if (!(e instanceof ResolveError)) throw e
    err(v, `${where}.field`, e.code, e.message)
  }
  const vctx = truthy(itemRt) ? but(ctx, { item: itemRt }) : ctx
  const val = get(c, op)
  noteFieldOptions(v, `${where}.${op}`, val, fdef)
  if (op === 'is' || op === 'in') {
    for (const lit of isArray(val) ? val : [val]) {
      if (isString(lit)) note(v, `${where}.${op}`, ['literal', pyStr(targetRt), fieldPath, lit])
    }
  }
  if (op === 'in' && isString(val)) {
    if (val.startsWith('settings.')) checkSetting(v, `${where}.in`, val)
    else err(v, `${where}.in`, 'in_needs_list', "'in' needs a list or a setting")
  } else {
    checkValue(v, `${where}.${op}`, val, vctx, LITERAL_OPS.has(op) ? fdef : null)
  }
  if (!(op === 'in' && isString(val) && !val.startsWith('settings.'))) {
    checkValueTypes(v, `${where}.${op}`, op, val, fdef, vctx)
  }
}

/** Conditions inside a field group: bare names refer to sibling group fields. */
export function checkGroupCondition(
  v: State,
  where: string,
  c: Maybe,
  rt: string,
  group: Group,
): void {
  if (!isObject(c)) return
  if (has(c, 'all') || has(c, 'any')) {
    arr(has(c, 'all') ? get(c, 'all') : get(c, 'any')).forEach((sub, i) => {
      checkGroupCondition(v, `${where}[${String(i)}]`, sub, rt, group)
    })
    return
  }
  if (has(c, 'not')) {
    checkGroupCondition(v, where, get(c, 'not'), rt, group)
    return
  }
  const field = get(c, 'field')
  if (has(c, 'field') && isString(field) && has(group.fields, field)) {
    const f = valueDef(v, rt, obj(group.fields[field]))
    for (const op of OPS) {
      if (!has(c, op)) continue
      noteFieldOptions(v, `${where}.${op}`, get(c, op), f)
      checkValue(v, `${where}.${op}`, get(c, op), { this: rt }, LITERAL_OPS.has(op) ? f : null)
      checkValueTypes(v, `${where}.${op}`, op, get(c, op), f, { this: rt })
    }
    return
  }
  checkCondition(v, where, c, rt, { this: rt })
}

/** Dependency edges of a condition (fields it reads), for the derived-field cycle check. */
export function condDeps(v: State, c: Maybe, rt: RtArg, deps: Set<DepKey>): void {
  if (!isObject(c)) return
  for (const k of ['all', 'any']) {
    for (const sub of arr(get(c, k))) condDeps(v, sub, rt, deps)
  }
  if (has(c, 'not')) condDeps(v, get(c, 'not'), rt, deps)
  if (has(c, 'field') && !has(c, 'each')) {
    const r = quietResolve(v, rt, pyStr(get(c, 'field')))
    if (r) deps.add(depKey(r.owner, String(r.key)))
  }
}

/** Python str() of a value list for messages: `['a', 'b']`. */
export function showList(xs: readonly JsonValue[]): string {
  return repr(xs)
}
