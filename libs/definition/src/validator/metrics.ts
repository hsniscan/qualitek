/** Metrics (port of check_calc / check_metrics). */
import { pyStr, truthy } from '../json/py.ts'
import { arr, get, has, isString, obj, strings } from '../json/value.ts'
import type { JsonObject, Maybe } from '../json/value.ts'
import { checkCondition, checkRecipients, checkSetting } from './conditions.ts'
import { checkExpression } from './expressions.ts'
import { resolveShown, tryResolve } from './resolve.ts'
import { err } from './state.ts'
import type { State } from './state.ts'

function checkMeasureName(v: State, where: string, m: Maybe, rt: string): void {
  if (!has(m, 'measure')) return
  const measure = get(m, 'measure')
  const measures = v.rts.get(rt)?.measures ?? {}
  if (!(isString(measure) && has(measures, measure))) {
    err(v, where, 'unknown_measure', `measure '${pyStr(measure)}' not defined on '${rt}'`)
  }
}

function checkCalc(v: State, w: string, m: Maybe, rt: string): void {
  if (has(m, 'count') && get(m, 'count') !== '*')
    checkCondition(v, `${w}.count`, get(m, 'count'), rt, { this: rt })
  for (const k of ['sum', 'avg', 'count_distinct']) {
    if (has(m, k)) tryResolve(v, `${w}.${k}`, rt, pyStr(get(m, k)))
  }
  checkMeasureName(v, `${w}.measure`, m, rt)
  if (!has(m, 'ratio')) return
  for (const part of ['num', 'den']) {
    const p = obj(get(get(m, 'ratio'), part))
    if (has(p, 'count') && get(p, 'count') !== '*') {
      checkCondition(v, `${w}.ratio.${part}`, get(p, 'count'), rt, { this: rt })
    }
    for (const k of ['sum', 'count_distinct']) {
      if (has(p, k)) tryResolve(v, `${w}.ratio.${part}`, rt, pyStr(get(p, k)))
    }
    checkMeasureName(v, `${w}.ratio.${part}`, p, rt)
    if (has(p, 'where'))
      checkCondition(v, `${w}.ratio.${part}.where`, get(p, 'where'), rt, { this: rt })
  }
}

export function checkMetrics(v: State): void {
  const groupings = obj(get(get(v.d, 'project'), 'groupings'))
  for (const [mid, m] of Object.entries(v.metrics)) {
    const w = `metrics.${mid}`
    const rt = get(m, 'record_type')
    if (!(isString(rt) && v.rts.has(rt))) {
      err(v, w, 'unknown_record_type', `unknown record type '${pyStr(rt)}'`)
      continue
    }
    if (truthy(get(m, 'where'))) checkCondition(v, `${w}.where`, get(m, 'where'), rt, { this: rt })
    checkCalc(v, w, m, rt)
    arr(get(m, 'variants')).forEach((x, i) => {
      if (truthy(get(x, 'when')))
        checkCondition(v, `${w}.variants[${String(i)}].when`, get(x, 'when'), rt, { this: rt })
      checkCalc(v, `${w}.variants[${String(i)}]`, x, rt)
    })
    if (has(m, 'formula')) checkFormula(v, w, mid, obj(m), rt)
    checkGroupBy(v, w, obj(m), rt, groupings)
    const t = get(m, 'target')
    if (truthy(t) && isString(get(t, 'value')))
      checkSetting(v, `${w}.target`, pyStr(get(t, 'value')))
    if (truthy(t) && truthy(get(t, 'notify')))
      checkRecipients(v, `${w}.target.notify`, get(t, 'notify'))
  }
}

function checkFormula(v: State, w: string, mid: string, m: JsonObject, rt: string): void {
  // What its conditions compare with was never asked, and is no error now: only the options they name are kept.
  const apart: State = { ...v, errors: [], notes: [], dep: new Map() }
  checkExpression(apart, `${w}.formula`, get(m, 'formula'), rt)
  const own = new Set(strings(get(m, 'group_by')))
  for (const ref of checkExpression(v, `${w}.formula`, get(m, 'formula'), undefined)) {
    const other = isString(ref) && has(v.metrics, ref) ? v.metrics[ref] : undefined
    if (other === undefined) {
      err(v, `${w}.formula`, 'unknown_metric', `unknown metric '${pyStr(ref)}'`)
    } else if (ref === mid) {
      err(v, `${w}.formula`, 'metric_refers_to_itself', 'metric refers to itself')
    } else {
      const theirs = new Set(strings(get(other, 'group_by')))
      if (![...own].every((g) => theirs.has(g))) {
        err(
          v,
          `${w}.formula`,
          'metric_group_by_not_subset',
          `group_by of '${mid}' must be a subset of component '${pyStr(ref)}' group_by`,
        )
      }
    }
  }
}

function checkGroupBy(v: State, w: string, m: JsonObject, rt: string, groupings: JsonObject): void {
  for (const g of strings(get(m, 'group_by'))) {
    if (g.startsWith('grouping:')) {
      const gid = g.slice(9)
      const gd = has(groupings, gid) ? groupings[gid] : undefined
      if (!truthy(gd)) {
        err(v, `${w}.group_by`, 'unknown_grouping', `unknown grouping '${gid}'`)
        continue
      }
      const grt = get(gd, 'record_type')
      const fields = Object.values(v.rts.get(rt)?.fields ?? {})
      if (grt !== rt && !fields.some((f) => get(f, 'type') === 'link' && get(f, 'to') === grt)) {
        err(
          v,
          `${w}.group_by`,
          'grouping_not_reachable',
          `grouping '${gid}' is on '${pyStr(grt)}', not reachable from '${rt}'`,
        )
      }
    } else {
      resolveShown(v, `${w}.group_by`, rt, g.slice(g.indexOf(':') + 1))
    }
  }
}
