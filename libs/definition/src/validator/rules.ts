/** Rules (port of check_rules): triggers, conditions, lookups, actions, checks and rule trigger cycles. */
import { listOfStrings, pyStr, sortedStrings, truthy } from '../json/py.ts'
import { arr, entries, get, has, isString, obj } from '../json/value.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { checkCondition, checkRecipients, checkSetting, checkValue } from './conditions.ts'
import { checkItemLists, checkPrefer, checkRow, checkWritten } from './lookup-writes.ts'
import { checkLookup } from './lookups.ts'
import { isActor, optionIds } from './model.ts'
import { noteFieldOptions, noteOptions } from './option-uses.ts'
import { tryResolve } from './resolve.ts'
import type { Resolved } from './resolve.ts'
import { but, depKey, err } from './state.ts'
import type { Ctx, DepKey, FieldDef, RecordModel, State } from './state.ts'
import { workflowStepsFor } from './workflows.ts'

interface Acc {
  readonly sets: Map<string, DepKey[]>
  readonly triggers: Map<DepKey, string[]>
}

function fieldOf(
  model: RecordModel | undefined,
  name: JsonValue | undefined,
): FieldDef | undefined {
  return model !== undefined && isString(name) && Object.hasOwn(model.fields, name)
    ? model.fields[name]
    : undefined
}

export function checkRules(v: State): void {
  const rules = arr(get(v.d, 'rules'))
  const ids = rules.map((r) => get(r, 'id') ?? null)
  const counts = new Map<string, number>()
  for (const id of ids) counts.set(pyStr(id), (counts.get(pyStr(id)) ?? 0) + 1)
  const dup = [...counts].filter(([, n]) => n > 1).map(([id]) => id)
  if (dup.length > 0)
    err(
      v,
      'rules',
      'duplicate_rule_id',
      `duplicate rule id(s) ${listOfStrings(sortedStrings(dup))}`,
    )
  const acc: Acc = { sets: new Map(), triggers: new Map() }
  for (const r of rules) checkRule(v, obj(r), acc)
  checkRuleCycles(v, acc)
}

function checkRule(v: State, r: JsonObject, acc: Acc): void {
  const id = pyStr(get(r, 'id'))
  const w = `rules.${id}`
  const rt = get(r, 'record_type')
  const model = isString(rt) ? v.rts.get(rt) : undefined
  if (!isString(rt) || model === undefined) {
    err(v, w, 'unknown_record_type', `unknown record type '${pyStr(rt)}'`)
    return
  }
  let ctx: Ctx = { this: rt }
  checkTriggers(v, w, r, rt, acc)
  if (truthy(get(r, 'when'))) checkCondition(v, `${w}.when`, get(r, 'when'), rt, ctx)
  const lookup = get(r, 'lookup')
  if (truthy(lookup)) {
    const tbl = get(lookup, 'table')
    const table = isString(tbl) ? v.rts.get(tbl) : undefined
    if (!isString(tbl) || table === undefined) {
      err(v, `${w}.lookup`, 'unknown_rule_table', `unknown rule table '${pyStr(tbl)}'`)
    } else {
      ctx = but(ctx, { lookup: tbl })
      checkLookup(v, w, r, { type: rt, model }, { type: tbl, model: table })
      checkPrefer(v, w, r, tbl)
    }
  }
  arr(get(r, 'do')).forEach((a, i) => {
    checkAction(v, `${w}.do[${String(i)}]`, obj(a), id, rt, model, ctx, acc)
  })
  if (has(r, 'check')) checkCheck(v, w, r, rt, ctx)
  const ef = get(r, 'exception_field')
  if (truthy(ef) && fieldOf(model, ef) === undefined) {
    err(v, w, 'unknown_exception_field', `exception_field '${pyStr(ef)}' does not exist`)
  }
}

function checkTriggers(v: State, w: string, r: JsonObject, rt: string, acc: Acc): void {
  for (const t of arr(get(r, 'on'))) {
    if (!isString(t)) continue
    if (t.startsWith('update:')) {
      const res = tryResolve(v, `${w}.on`, rt, t.slice(7))
      if (res) {
        const k = depKey(res.owner, String(res.key))
        acc.triggers.set(k, [...(acc.triggers.get(k) ?? []), pyStr(get(r, 'id'))])
      }
    } else if (t.startsWith('step:')) {
      const sid = t.split(':')[1] ?? ''
      if (!workflowStepsFor(v, rt).has(sid)) {
        err(
          v,
          `${w}.on`,
          'unknown_trigger_step',
          `step '${sid}' is not a step of any workflow on '${rt}'`,
        )
      }
    }
  }
}

function checkAction(
  v: State,
  wa: string,
  a: JsonObject,
  ruleId: string,
  rt: string,
  model: RecordModel,
  ctx: Ctx,
  acc: Acc,
): void {
  if (has(a, 'set')) checkSet(v, wa, a, ruleId, rt, model, ctx, acc)
  else if (has(a, 'create')) checkCreate(v, wa, a, rt, ctx)
  else if (has(a, 'assign')) checkAssign(v, wa, a, rt)
  else if (has(a, 'notify')) checkRecipients(v, `${wa}.notify.to`, get(get(a, 'notify'), 'to'), rt)
  else if (has(a, 'task')) checkTask(v, wa, a, ctx)
}

function checkSet(
  v: State,
  wa: string,
  a: JsonObject,
  ruleId: string,
  rt: string,
  model: RecordModel,
  ctx: Ctx,
  acc: Acc,
): void {
  const path = pyStr(get(a, 'set'))
  const lookupFields = ctx.lookup !== undefined ? v.rts.get(ctx.lookup)?.fields : undefined
  const hasMethod =
    (lookupFields !== undefined && Object.hasOwn(lookupFields, 'method')) ||
    Object.hasOwn(model.fields, 'method')
  // each item of the group is written from the same item of the row
  const itemByItem = checkItemLists(v, wa, a, rt, ctx.lookup)
  if (!itemByItem && path.includes('{method}') && !hasMethod) {
    err(
      v,
      wa,
      'group_item_without_method_field',
      "'{method}' used but neither the lookup table nor the record has a 'method' field",
    )
  }
  const target = (at: string, to: string, w: string): Resolved | undefined =>
    checkTarget(v, { w, at }, rt, to, ruleId, acc)
  const res = target(`${wa}.set`, path, wa)
  const first = obj(fieldOf(model, path.split('.')[0]))
  const through = get(first, 'through')
  const lctx =
    get(first, 'type') === 'link' && truthy(through) ? but(ctx, { link: obj(through) }) : ctx
  checkValue(v, `${wa}.to`, get(a, 'to'), lctx, res ? res.fdef : null)
  noteFieldOptions(v, `${wa}.to`, get(a, 'to'), res?.fdef)
  const to = { path, field: res?.fdef ?? undefined, repeats: true }
  checkWritten(v, `${wa}.to`, get(a, 'to'), ctx.lookup, to)
  checkRow(v, wa, a, rt, ctx.lookup, (at, other) => target(at, other, at))
}

/** A field a rule writes; kept for the rules that trigger each other. */
function checkTarget(
  v: State,
  { w, at }: { readonly w: string; readonly at: string },
  rt: string,
  path: string,
  ruleId: string,
  acc: Acc,
): Resolved | undefined {
  const res = tryResolve(v, at, rt, path)
  if (!res) return undefined
  acc.sets.set(ruleId, [...(acc.sets.get(ruleId) ?? []), depKey(res.owner, String(res.key))])
  if (
    truthy(res.fdef ?? undefined) &&
    ['rollup', 'computed', 'sequence'].includes(pyStr(get(res.fdef ?? undefined, 'type')))
  ) {
    err(v, w, 'set_derived_field', `cannot set derived field '${path}'`)
  } else if (isActor(res.fdef)) {
    err(v, w, 'set_actor_field', `cannot set engine actor field '${path}'`)
  }
  return res
}

function checkCreate(v: State, wa: string, a: JsonObject, rt: string, ctx: Ctx): void {
  const crt = get(a, 'create')
  const model = isString(crt) ? v.rts.get(crt) : undefined
  if (!isString(crt) || model === undefined) {
    err(v, wa, 'unknown_record_type', `unknown record type '${pyStr(crt)}'`)
    return
  }
  for (const [k, val] of entries(get(a, 'values'))) {
    const res = tryResolve(v, `${wa}.values`, crt, k)
    checkValue(v, `${wa}.values.${k}`, val, ctx, res ? res.fdef : null)
    noteFieldOptions(v, `${wa}.values.${k}`, val, res?.fdef)
    const to = { path: k, field: res?.fdef ?? undefined, repeats: false }
    checkWritten(v, `${wa}.values.${k}`, val, ctx.lookup, to)
  }
  const collect = get(a, 'collect')
  if (truthy(collect)) {
    const cf = fieldOf(model, collect)
    if (get(cf, 'type') !== 'link' || !truthy(get(cf, 'many')) || get(cf, 'to') !== rt) {
      err(
        v,
        wa,
        'collect_not_many_link',
        `collect field '${pyStr(collect)}' must be a many-link from '${crt}' to '${rt}'`,
      )
    }
  }
}

function checkAssign(v: State, wa: string, a: JsonObject, rt: string): void {
  const art = get(a, 'assign')
  const known = isString(art) && v.rts.has(art)
  if (!known) err(v, wa, 'unknown_record_type', `unknown record type '${pyStr(art)}'`)
  const candidates = obj(get(a, 'candidates'))
  const cand = get(candidates, 'record_type')
  if (!(isString(cand) && v.rts.has(cand))) {
    err(v, wa, 'unknown_candidate_record_type', `unknown candidate record type '${pyStr(cand)}'`)
    return
  }
  const count = get(a, 'count')
  if (isString(count)) checkSetting(v, wa, count)
  if (truthy(get(candidates, 'where'))) {
    checkCondition(v, `${wa}.candidates.where`, get(candidates, 'where'), cand, {
      this: cand,
      source: rt,
    })
  }
  for (const p of arr(get(a, 'prefer'))) {
    const text = pyStr(p)
    tryResolve(v, `${wa}.prefer`, cand, text.slice(text.indexOf(':') + 1))
  }
  for (const [k, want] of [
    ['source_field', rt],
    ['target_field', cand],
  ] as const) {
    const name = get(a, k)
    if (!truthy(name) || !known) continue
    const ff = fieldOf(v.rts.get(art), name)
    if (get(ff, 'type') !== 'link' || get(ff, 'to') !== want) {
      err(
        v,
        wa,
        'assign_field_not_link',
        `${k} '${pyStr(name)}' must be a link from '${art}' to '${want}'`,
      )
    }
  }
}

function checkTask(v: State, wa: string, a: JsonObject, ctx: Ctx): void {
  const task = get(a, 'task')
  const trt = get(task, 'record_type')
  if (!(isString(trt) && v.rts.has(trt))) {
    err(v, wa, 'unknown_record_type', `unknown record type '${pyStr(trt)}'`)
    return
  }
  for (const [k, val] of entries(get(task, 'values'))) {
    const res = tryResolve(v, `${wa}.task.values`, trt, k)
    checkValue(v, `${wa}.task.values.${k}`, val, ctx, res ? res.fdef : null)
    noteFieldOptions(v, `${wa}.task.values.${k}`, val, res?.fdef)
    const to = { path: k, field: res?.fdef ?? undefined, repeats: false }
    checkWritten(v, `${wa}.task.values.${k}`, val, ctx.lookup, to)
  }
}

function checkCheck(v: State, w: string, r: JsonObject, rt: string, ctx: Ctx): void {
  checkCondition(v, `${w}.check`, get(r, 'check'), rt, ctx)
  const els = get(r, 'else')
  if (!(isString(els) && els.startsWith('settings.'))) return
  checkSetting(v, `${w}.else`, els)
  const name = els.slice(9)
  const s = Object.hasOwn(v.settings, name) ? v.settings[name] : undefined
  if (!truthy(s)) return
  const ids = optionIds(v, get(s, 'options'))
  // the setting has to offer both, whichever it is set to
  noteOptions(v, `${w}.else`, ['block', 'warn'], get(s, 'options'))
  if (get(s, 'type') !== 'choice' || !ids.has('block') || !ids.has('warn')) {
    err(
      v,
      `${w}.else`,
      'check_setting_not_block_warn',
      "setting must be a choice offering 'block' and 'warn'",
    )
  }
}

/** A sets X, B triggers on update:X, ... */
function checkRuleCycles(v: State, acc: Acc): void {
  const graph = new Map<string, string[]>()
  for (const [a, targets] of acc.sets) {
    const next = new Set<string>()
    for (const t of targets) for (const b of acc.triggers.get(t) ?? []) next.add(b)
    graph.set(a, sortedStrings(next))
  }
  const state = new Map<string, number>()
  const dfs = (n: string, stack: string[]): void => {
    state.set(n, 1)
    for (const m of graph.get(n) ?? []) {
      if (state.get(m) === 1) {
        const cyc = [...stack.slice(stack.indexOf(m)), m]
        err(v, 'rules', 'rule_cycle', `rules trigger each other in a cycle: ${cyc.join(' -> ')}`)
      } else if (state.get(m) === undefined) {
        dfs(m, [...stack, m])
      }
    }
    state.set(n, 2)
  }
  for (const n of graph.keys()) if (state.get(n) === undefined) dfs(n, [n])
}
