/** Workflows and inspection plans (port of check_workflows / workflow_steps_for). */
import { pyStr, truthy } from '../json/py.ts'
import { arr, get, has, isArray, isObject, isString, keys, obj } from '../json/value.ts'
import type { JsonObject, JsonValue, Maybe } from '../json/value.ts'
import { checkCondition, checkRoleList, checkSetting } from './conditions.ts'
import { err } from './state.ts'
import type { State } from './state.ts'

function anyKnownRole(v: State, roles: Maybe): boolean {
  return arr(roles).some((r) => isString(r) && has(v.roles, r))
}

function duplicates(xs: readonly JsonValue[]): boolean {
  return new Set(xs.map((x) => JSON.stringify(x))).size !== xs.length
}

export function stateIds(wf: Maybe): JsonValue[] {
  return arr(get(wf, 'states')).map((s) => (isString(s) ? s : (get(s, 'id') ?? null)))
}

export function stepIds(wf: Maybe): JsonValue[] {
  return arr(get(wf, 'steps')).map((s) => get(s, 'id') ?? null)
}

export function checkWorkflows(v: State): void {
  for (const [wid, wf] of Object.entries(v.workflows)) {
    const w = `workflows.${wid}`
    const rt = get(wf, 'record_type')
    if (!(isString(rt) && v.rts.has(rt))) {
      err(v, w, 'unknown_record_type', `unknown record type '${pyStr(rt)}'`)
      continue
    }
    checkRoleList(v, `${w}.revoke_roles`, get(wf, 'revoke_roles'))
    if (get(wf, 'kind') === 'status') checkStatusChain(v, w, obj(wf), rt)
    else checkSteps(v, w, obj(wf), rt)
  }
  checkInspectionPlans(v)
}

function checkStatusChain(v: State, w: string, wf: JsonObject, rt: string): void {
  const states = stateIds(wf)
  if (duplicates(states)) err(v, w, 'duplicate_state_id', 'duplicate state id')
  checkRoleList(v, `${w}.submit_roles`, get(wf, 'submit_roles'))
  const defaultOk = anyKnownRole(v, get(wf, 'submit_roles'))
  for (const s of arr(get(wf, 'states'))) {
    if (isString(s)) {
      if (!defaultOk)
        err(
          v,
          `${w}.states.${s}`,
          'state_without_mover',
          'no existing role can move a record into this state',
        )
      continue
    }
    const ws = `${w}.states.${pyStr(get(s, 'id'))}`
    checkRoleList(v, `${ws}.submit_roles`, get(s, 'submit_roles'))
    checkRoleList(v, `${ws}.approve_roles`, get(s, 'approve_roles'))
    if (!(
      anyKnownRole(v, get(s, 'submit_roles')) ||
      (!truthy(get(s, 'submit_roles')) && defaultOk)
    )) {
      err(v, ws, 'state_without_mover', 'no existing role can move a record into this state')
    }
    if (truthy(get(s, 'approve_roles')) && !anyKnownRole(v, get(s, 'approve_roles'))) {
      err(v, ws, 'no_approver', 'approval required but no existing role can approve')
    }
    const due = get(s, 'due_days')
    if (isString(due)) checkSetting(v, ws, due)
  }
  const hb = get(wf, 'held_by')
  const hbOptions = get(hb, 'options')
  if (truthy(hb) && truthy(hbOptions) && !(isString(hbOptions) && has(v.options, hbOptions))) {
    err(v, `${w}.held_by`, 'unknown_option_list', `unknown option list '${pyStr(hbOptions)}'`)
  }
  const transitions = get(wf, 'transitions')
  if (isArray(transitions)) {
    for (const t of transitions) {
      for (const k of ['from', 'to']) {
        if (!states.includes(get(t, k) ?? null)) {
          err(v, `${w}.transitions`, 'unknown_state', `unknown state '${pyStr(get(t, k))}'`)
        }
      }
      checkRoleList(v, `${w}.transitions`, get(t, 'roles'))
    }
  }
  arr(get(wf, 'guards')).forEach((g, i) => {
    if (!states.includes(get(g, 'to') ?? null)) {
      err(v, `${w}.guards[${String(i)}]`, 'unknown_state', `unknown state '${pyStr(get(g, 'to'))}'`)
    }
    checkCondition(v, `${w}.guards[${String(i)}].when`, get(g, 'when'), rt, { this: rt })
    const els = get(g, 'else')
    if (isString(els) && els.startsWith('settings.'))
      checkSetting(v, `${w}.guards[${String(i)}]`, els)
  })
}

function checkSteps(v: State, w: string, wf: JsonObject, rt: string): void {
  const ids = stepIds(wf)
  if (duplicates(ids)) err(v, w, 'duplicate_step_id', 'duplicate step id')
  for (const s of arr(get(wf, 'steps'))) {
    const ws = `${w}.steps.${pyStr(get(s, 'id'))}`
    checkRoleList(v, `${ws}.submit_roles`, get(s, 'submit_roles'))
    checkRoleList(v, `${ws}.approve_roles`, get(s, 'approve_roles'))
    if (!anyKnownRole(v, get(s, 'submit_roles')))
      err(v, ws, 'step_without_submitter', 'no existing role can submit this step')
    const approve = get(s, 'approve_roles')
    if (isArray(approve) && approve.length > 0 && !anyKnownRole(v, approve)) {
      err(v, ws, 'no_approver', 'approval required but no existing role can approve')
    }
    checkRoleList(v, `${ws}.points`, keys(get(s, 'points')))
    checkStepForm(v, ws, obj(s), rt)
    checkStepOrder(v, ws, obj(s), ids)
    checkStepRest(v, ws, obj(s), rt, ids)
  }
}

function checkStepForm(v: State, ws: string, s: JsonObject, rt: string): void {
  const form = get(s, 'form')
  if (!truthy(form)) return
  const view = isString(form) && has(v.views, form) ? v.views[form] : undefined
  if (!truthy(view)) err(v, ws, 'unknown_form_view', `form view '${pyStr(form)}' does not exist`)
  else if (get(view, 'type') !== 'form' || get(view, 'record_type') !== rt) {
    err(v, ws, 'form_view_wrong_record_type', `view '${pyStr(form)}' is not a form of '${rt}'`)
  }
}

function checkStepOrder(v: State, ws: string, s: JsonObject, ids: readonly JsonValue[]): void {
  const own = ids.indexOf(get(s, 'id') ?? null)
  for (const r of arr(get(s, 'requires'))) {
    const at = ids.indexOf(r)
    if (at < 0) err(v, ws, 'requires_unknown_step', `requires unknown step '${pyStr(r)}'`)
    else if (at >= own) err(v, ws, 'requires_later_step', `requires later step '${pyStr(r)}'`)
  }
}

function checkStepRest(
  v: State,
  ws: string,
  s: JsonObject,
  rt: string,
  ids: readonly JsonValue[],
): void {
  const rj = get(s, 'reject')
  if (truthy(rj)) {
    if (!ids.includes(get(rj, 'to') ?? null))
      err(v, `${ws}.reject`, 'unknown_step', `unknown step '${pyStr(get(rj, 'to'))}'`)
    const rl = get(rj, 'reason_list')
    if (truthy(rl) && !(isString(rl) && has(v.options, rl))) {
      err(v, `${ws}.reject`, 'unknown_option_list', `unknown option list '${pyStr(rl)}'`)
    }
  }
  const due = get(s, 'due_days')
  if (isString(due)) checkSetting(v, ws, due)
  if (truthy(get(s, 'repeat'))) {
    checkCondition(v, `${ws}.repeat.until`, get(get(s, 'repeat'), 'until'), rt, { this: rt })
  }
  const op = get(s, 'operation')
  const out = get(op, 'output')
  if (truthy(op) && !(isString(out) && v.rts.has(out))) {
    err(
      v,
      `${ws}.operation`,
      'unknown_output_record_type',
      `unknown output record type '${pyStr(out)}'`,
    )
  }
}

function checkInspectionPlans(v: State): void {
  arr(get(get(v.d, 'workflows'), 'inspection_plans')).forEach((ip, i) => {
    const w = `workflows.inspection_plans[${String(i)}]`
    const wid = get(ip, 'workflow')
    const wf = isString(wid) && has(v.workflows, wid) ? v.workflows[wid] : undefined
    if (!truthy(wf) || !isObject(wf)) {
      err(v, w, 'unknown_workflow', `unknown workflow '${pyStr(wid)}'`)
      return
    }
    if (get(wf, 'kind') === 'status') {
      err(v, w, 'plan_on_status_chain', 'inspection plans apply to inspection workflows only')
      return
    }
    const ids = stepIds(wf)
    const rt = get(wf, 'record_type')
    checkCondition(v, `${w}.when`, get(ip, 'when'), rt, { this: isString(rt) ? rt : undefined })
    for (const [sid, sd] of Object.entries(obj(get(ip, 'steps')))) {
      if (!ids.includes(sid)) err(v, w, 'unknown_step', `unknown step '${sid}'`)
      checkRoleList(v, `${w}.steps.${sid}.points`, keys(get(sd, 'points')))
    }
  })
}

/** Step ids of every workflow on a record type. */
export function workflowStepsFor(v: State, rt: string): Set<JsonValue> {
  const out = new Set<JsonValue>()
  for (const wf of Object.values(v.workflows)) {
    if (get(wf, 'record_type') === rt) for (const id of stepIds(wf)) out.add(id)
  }
  return out
}
