/**
 * Rollups (port of check_rollup and helpers): source resolution ('rt.link', own link, 'children'), aggregates
 * (count_distinct, percent, value-keeping min/max/latest/previous), 'link.<through field>', 'order_by',
 * '{method}' in a field group's rollup 'where', and the derived-field dependency edges.
 */
import { listOfStrings, pyStr, sortedStrings, truthy } from '../json/py.ts'
import { get, has, isObject, isString, obj, str } from '../json/value.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { checkCondition, condDeps } from './conditions.ts'
import { quietResolve, tryResolve } from './resolve.ts'
import { depKey, err, note } from './state.ts'
import type { DepKey, FieldDef, State } from './state.ts'

export const DATA_AGGS = new Set(['sum', 'min', 'max', 'avg', 'latest', 'previous'])
/** The rollup's value is one value of its 'field' (same type). */
export const VALUE_AGGS = new Set(['min', 'max', 'latest', 'previous'])
export const ORDERABLE_TYPES = new Set(['date', 'datetime', 'number', 'sequence'])

/** The link field definition a rollup walks ('record_type.link_field' or own link field), or undefined. */
export function rollupLink(
  v: State,
  rt: JsonValue | undefined,
  frm: JsonValue | undefined,
): FieldDef | undefined {
  if (!isString(frm) || frm === 'children') return undefined
  const dot = frm.indexOf('.')
  if (dot >= 0) {
    const f = v.rts.get(frm.slice(0, dot))?.fields[frm.slice(dot + 1)]
    return f ?? undefined
  }
  if (!isString(rt)) return undefined
  const model = v.rts.get(rt)
  return model !== undefined && Object.hasOwn(model.fields, frm) ? model.fields[frm] : undefined
}

/**
 * Field definition describing the VALUE of field f of record type rt: for a rollup keeping one value of its
 * source field (min/max/latest/previous with 'field') that source field's definition, else f itself.
 */
export function valueDef(
  v: State,
  rt: JsonValue | undefined,
  f: FieldDef | null | undefined,
  depth = 0,
): FieldDef | null | undefined {
  if (!truthy(f ?? undefined) || !isObject(f)) return f
  const field = get(f, 'field')
  if (
    get(f, 'type') !== 'rollup' ||
    !VALUE_AGGS.has(pyStr(get(f, 'aggregate'))) ||
    !truthy(field) ||
    depth > 8
  ) {
    return f
  }
  const lk = rollupLink(v, rt, get(f, 'from'))
  if (!truthy(lk) || get(lk, 'type') !== 'link') return f
  const frm = pyStr(get(f, 'from'))
  const src = frm.includes('.') ? frm.slice(0, frm.indexOf('.')) : get(lk, 'to')
  const path = pyStr(field)
  if (path.startsWith('link.')) {
    const through = obj(get(lk, 'through'))
    const name = path.slice(5)
    return has(through, name) ? obj(through[name]) : f
  }
  const r = quietResolve(v, src, path)
  if (r === undefined) return f
  return r.fdef !== null && truthy(r.fdef) ? valueDef(v, r.owner, r.fdef, depth + 1) : f
}

/** Source record type of a rollup 'from' / 'by'. */
function rollupSource(v: State, where: string, rt: string, frm: string): string | undefined {
  if (frm === 'children') {
    const kids = v.rts.get(rt)?.childrenOf ?? []
    if (kids.length === 0) {
      err(
        v,
        where,
        'rollup_children_without_child',
        `'children' used but no record type has parent '${rt}'`,
      )
      return undefined
    }
    return kids[0]
  }
  if (frm.includes('.')) {
    const dot = frm.indexOf('.')
    const src = frm.slice(0, dot)
    const lf = frm.slice(dot + 1)
    const model = v.rts.get(src)
    if (model === undefined) {
      err(v, where, 'rollup_unknown_source', `rollup source record type '${src}' does not exist`)
      return undefined
    }
    const f = Object.hasOwn(model.fields, lf) ? model.fields[lf] : undefined
    if (!truthy(f)) {
      err(
        v,
        where,
        'rollup_unknown_source_field',
        `rollup source field '${src}.${lf}' does not exist`,
      )
      return undefined
    }
    if (get(f, 'type') !== 'link' || get(f, 'to') !== rt) {
      err(v, where, 'rollup_source_not_link', `'${src}.${lf}' is not a link to '${rt}'`)
      return undefined
    }
    return src
  }
  const model = v.rts.get(rt)
  const f = model !== undefined && Object.hasOwn(model.fields, frm) ? model.fields[frm] : undefined
  if (!truthy(f) || get(f, 'type') !== 'link') {
    err(
      v,
      where,
      'rollup_bad_from',
      `rollup 'from' '${frm}' is neither 'record_type.link_field', 'children' nor an own link field`,
    )
    return undefined
  }
  return str(get(f, 'to')) ?? pyStr(get(f, 'to'))
}

export function checkRollup(
  v: State,
  where: string,
  fname: string,
  f: JsonObject,
  rt: string,
  group?: string,
): void {
  const deps = new Set<DepKey>()
  if (has(f, 'metric')) {
    checkMetricRollup(v, where, f, rt)
  } else {
    const src = rollupSource(v, `${where}.from`, rt, pyStr(get(f, 'from') ?? ''))
    if (src !== undefined && src !== '') checkDataRollup(v, where, f, rt, src, deps, group)
  }
  v.dep.set(depKey(rt, group !== undefined ? `${group}.${fname}` : fname), deps)
}

function checkMetricRollup(v: State, where: string, f: JsonObject, rt: string): void {
  const metric = get(f, 'metric')
  const known = isString(metric) && has(v.metrics, metric)
  if (!known) err(v, where, 'unknown_metric', `unknown metric '${pyStr(metric)}'`)
  const src = rollupSource(v, `${where}.by`, rt, pyStr(get(f, 'by') ?? ''))
  if (src !== undefined && src !== '' && known) {
    const mrt = get(v.metrics[metric], 'record_type')
    if (mrt !== src) {
      err(
        v,
        where,
        'rollup_metric_wrong_record_type',
        `metric '${metric}' is on '${pyStr(mrt)}', not on rollup source '${src}'`,
      )
    }
  }
}

function checkDataRollup(
  v: State,
  where: string,
  f: JsonObject,
  rt: string,
  src: string,
  deps: Set<DepKey>,
  group: string | undefined,
): void {
  const agg = get(f, 'aggregate')
  const field = get(f, 'field')
  if (DATA_AGGS.has(pyStr(agg)) && isString(agg) && !truthy(field) && !truthy(get(f, 'measure'))) {
    err(v, where, 'rollup_needs_field_or_measure', `aggregate '${agg}' needs 'field' or 'measure'`)
  }
  if (agg === 'count_distinct') {
    if (!truthy(field)) {
      err(
        v,
        where,
        'rollup_count_distinct_needs_field',
        "aggregate 'count_distinct' needs 'field' (the value whose distinct occurrences are counted)",
      )
    }
    if (truthy(get(f, 'measure'))) {
      err(
        v,
        where,
        'rollup_count_distinct_measure',
        "aggregate 'count_distinct' takes 'field', not 'measure'",
      )
    }
  }
  if (truthy(get(f, 'order_by'))) checkOrderBy(v, `${where}.order_by`, rt, f, src, agg, deps)
  if (agg === 'percent' && !truthy(get(f, 'where'))) {
    err(v, where, 'rollup_percent_needs_where', "aggregate 'percent' needs a 'where' condition")
  }
  if (isString(field) && field.startsWith('link.')) {
    checkLinkField(v, `${where}.field`, rt, f, src, deps)
  } else if (truthy(field)) {
    const r = tryResolve(v, `${where}.field`, src, pyStr(field))
    if (r) deps.add(depKey(r.owner, String(r.key)))
  }
  checkMeasure(v, where, f, src, deps)
  if (truthy(get(f, 'where'))) {
    const over = group !== undefined ? v.groups.get(rt)?.get(group)?.over : undefined
    checkCondition(v, `${where}.where`, get(f, 'where'), src, { this: rt, groupOver: over })
    condDeps(v, get(f, 'where'), src, deps)
  }
}

function checkMeasure(
  v: State,
  where: string,
  f: JsonObject,
  src: string,
  deps: Set<DepKey>,
): void {
  const measure = get(f, 'measure')
  if (!truthy(measure)) return
  const ms = v.rts.get(src)?.measures ?? {}
  const m = pyStr(measure)
  if (!has(ms, m)) {
    err(v, where, 'unknown_measure', `measure '${pyStr(measure)}' not defined on '${src}'`)
  } else if (isString(ms[m])) {
    deps.add(depKey(src, ms[m]))
  }
}

/** 'order_by': which value orders the linked records for latest/previous (default: creation time). */
function checkOrderBy(
  v: State,
  where: string,
  rt: string,
  f: JsonObject,
  src: string,
  agg: JsonValue | undefined,
  deps: Set<DepKey>,
): void {
  if (agg !== 'latest' && agg !== 'previous') {
    err(
      v,
      where,
      'rollup_order_by_aggregate',
      `'order_by' is only meaningful with aggregate 'latest' or 'previous', not '${pyStr(agg)}'`,
    )
  }
  const path = pyStr(get(f, 'order_by'))
  let od: FieldDef | null | undefined
  if (path.startsWith('link.')) {
    const through = obj(get(rollupLink(v, rt, get(f, 'from')), 'through'))
    od = has(through, path.slice(5)) ? obj(through[path.slice(5)]) : undefined
    if (od === undefined) {
      err(
        v,
        where,
        'rollup_order_by_not_through',
        `order_by '${path}' is not a 'through' field of link '${pyStr(get(f, 'from'))}'`,
      )
      return
    }
  } else {
    const r = tryResolve(v, where, src, path)
    if (!r) return
    deps.add(depKey(r.owner, String(r.key)))
    od = valueDef(v, r.owner, r.fdef)
  }
  const t = get(od ?? undefined, 'type')
  if (!isString(t) || !ORDERABLE_TYPES.has(t)) {
    const shown = truthy(t) ? pyStr(t) : 'record set'
    err(
      v,
      where,
      'rollup_order_by_type',
      `order_by '${path}' is a ${shown} field; it must be one of ${listOfStrings(sortedStrings(ORDERABLE_TYPES))}`,
    )
  }
}

/** 'field': 'link.<name>' reads a 'through' field of the link the rollup walks (one value per linked record). */
function checkLinkField(
  v: State,
  where: string,
  rt: string,
  f: JsonObject,
  src: string,
  deps: Set<DepKey>,
): void {
  const lk = rollupLink(v, rt, get(f, 'from'))
  const field = pyStr(get(f, 'field'))
  const name = field.slice(5)
  const through = get(lk, 'through')
  if (!truthy(lk) || !truthy(through)) {
    err(
      v,
      where,
      'rollup_link_field_without_through',
      `'${field}' used but the rollup's link '${pyStr(get(f, 'from'))}' has no 'through' fields`,
    )
    return
  }
  if (!has(through, name)) {
    err(
      v,
      where,
      'rollup_link_field_unknown',
      `'${name}' is not a 'through' field of link '${pyStr(get(f, 'from'))}'`,
    )
    return
  }
  const frm = pyStr(get(f, 'from'))
  const [owner, lf] = frm.includes('.') ? [src, frm.slice(frm.indexOf('.') + 1)] : [rt, frm]
  note(v, where, ['field', owner, lf])
  deps.add(depKey(owner, lf))
}
