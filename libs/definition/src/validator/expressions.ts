/** Computed-field and metric formulas (port of expr_refs / check_expression) and bilingual labels. */
import { repr } from '../json/py.ts'
import { arr, get, has, isObject, isString } from '../json/value.ts'
import type { JsonValue, Maybe } from '../json/value.ts'
import { checkCondition, checkSetting, condDeps } from './conditions.ts'
import { tryResolve } from './resolve.ts'
import type { RtArg } from './resolve.ts'
import { depKey, err } from './state.ts'
import type { DepKey, State } from './state.ts'

function exprRefs(e: Maybe, out: string[], metrics: JsonValue[]): void {
  if (isString(e)) {
    out.push(e)
    return
  }
  if (!isObject(e)) return
  if (has(e, 'metric')) metrics.push(get(e, 'metric') ?? null)
  for (const a of arr(get(e, 'args'))) exprRefs(a, out, metrics)
  for (const c of arr(get(e, 'cases'))) {
    // decision: a bare string as a case value is a literal (option id), not a field reference
    if (has(c, 'value') && !isString(get(c, 'value'))) exprRefs(get(c, 'value'), out, metrics)
  }
}

/** Every condition of an expression with its place, those of the expressions inside it as well. */
function caseConditions(where: string, e: Maybe): readonly (readonly [string, Maybe])[] {
  const args = arr(get(e, 'args')).flatMap((a, i) =>
    caseConditions(`${where}.args[${String(i)}]`, a),
  )
  const cases = arr(get(e, 'cases')).flatMap((c, i) => {
    const at = `${where}.cases[${String(i)}]`
    const own = has(c, 'when') ? [[`${at}.when`, get(c, 'when')] as const] : []
    return [...own, ...caseConditions(`${at}.value`, get(c, 'value'))]
  })
  return [...args, ...cases]
}

/** Checks the field references of an expression; returns the metric ids it names. */
export function checkExpression(
  v: State,
  where: string,
  e: Maybe,
  rt: RtArg,
  deps?: Set<DepKey>,
): JsonValue[] {
  const refs: string[] = []
  const mrefs: JsonValue[] = []
  exprRefs(e, refs, mrefs)
  for (const r of refs) {
    if (r === 'today') continue
    if (r.startsWith('settings.')) {
      checkSetting(v, where, r)
      continue
    }
    if (rt === undefined || rt === null) continue
    const res = tryResolve(v, where, rt, r)
    if (res && deps !== undefined) deps.add(depKey(res.owner, String(res.key)))
  }
  for (const [at, when] of caseConditions(where, e)) {
    checkCondition(v, at, when, rt, { this: isString(rt) ? rt : undefined })
    if (deps !== undefined) condDeps(v, when, rt, deps)
  }
  return mrefs
}

const LABEL_KEYS = new Set([
  ...['label', 'message', 'help', 'description'],
  ...['short', 'empty_label', 'empty'],
])

export function checkLabel(v: State, where: string, label: JsonValue): void {
  const missing = arr(v.langs).filter((l) => !(isString(l) && has(label, l)))
  if (missing.length > 0)
    err(v, where, 'label_missing_language', `missing label language(s) ${repr(missing)}`)
}

/** Every label-like object must carry all project languages. */
export function checkLabels(v: State, node: Maybe, path = '$'): void {
  if (Array.isArray(node)) {
    node.forEach((x: JsonValue, i: number) => {
      checkLabels(v, x, `${path}[${String(i)}]`)
    })
    return
  }
  if (!isObject(node)) return
  for (const [k, x] of Object.entries(node)) {
    if (LABEL_KEYS.has(k) && isObject(x) && Object.values(x).every(isString)) {
      checkLabel(v, `${path}.${k}`, x)
    } else if (k === 'slot_labels' && Array.isArray(x)) {
      x.forEach((name: JsonValue, i: number) => {
        const at = `${path}.${k}[${String(i)}]`
        if (has(name, 'group')) checkLabel(v, `${at}.group`, get(name, 'group') ?? null)
        checkLabels(v, name, at)
      })
    } else {
      checkLabels(v, x, `${path}.${k}`)
    }
  }
}
