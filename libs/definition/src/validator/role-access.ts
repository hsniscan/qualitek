/**
 * Role access and separation of duty (port of tools/role_access.py; İş 1, known limits b and c). The rules are in
 * that file's docstring and in docs/06-paket-yazimi-notlari.md.
 */
import { listOfStrings, pyStr, sortedStrings, truthy } from '../json/py.ts'
import { arr, entries, get, has, isObject, isString, keys, obj, strings } from '../json/value.ts'
import type { JsonObject, JsonValue, Maybe } from '../json/value.ts'
import { err } from './state.ts'
import type { State } from './state.ts'

type Opt = JsonValue | undefined

function roleCan(v: State, role: string, module: Opt, rt: Opt, perm: string): [boolean, boolean] {
  const r = obj(v.roles[role])
  const hasModule =
    module === undefined || module === null || arr(get(r, 'modules')).includes(module)
  const hasPerm =
    rt === undefined ||
    rt === null ||
    (isString(rt) && arr(get(get(r, 'records'), rt)).includes(perm))
  return [hasModule, hasPerm]
}

function checkActor(
  v: State,
  where: string,
  role: JsonValue,
  action: string,
  module: Opt,
  rt: Opt,
  perm: string,
): void {
  if (!isString(role) || !has(v.roles, role)) return
  const [hasModule, hasPerm] = roleCan(v, role, module, rt, perm)
  if (!hasModule) {
    err(
      v,
      where,
      'role_without_module',
      `role '${role}' ${action} but has no access to module '${pyStr(module)}'`,
    )
  }
  if (!hasPerm) {
    err(
      v,
      where,
      'role_without_permission',
      `role '${role}' ${action} but has no '${perm}' permission on record type '${pyStr(rt)}'`,
    )
  }
}

function capable(v: State, roles: Maybe, module: Opt, rt: Opt, perm: string): string[] {
  return arr(roles).filter(
    (r): r is string =>
      isString(r) && has(v.roles, r) && roleCan(v, r, module, rt, perm).every(Boolean),
  )
}

export function checkRoleAccess(v: State): void {
  for (const [wid, wf] of Object.entries(v.workflows)) {
    const rt = get(wf, 'record_type')
    const mod = get(wf, 'module')
    const w = `workflows.${wid}`
    if (!(isString(rt) && v.rts.has(rt))) continue
    for (const r of arr(get(wf, 'revoke_roles'))) {
      checkActor(
        v,
        `${w}.revoke_roles`,
        r,
        `revokes approvals of workflow '${wid}'`,
        mod,
        rt,
        'read',
      )
    }
    if (get(wf, 'kind') === 'status') checkStatusActors(v, wid, obj(wf), w, mod, rt)
    else {
      for (const s of arr(get(wf, 'steps')))
        checkStepActors(v, wid, obj(s), `${w}.steps.${pyStr(get(s, 'id'))}`, mod, rt)
    }
  }
  arr(get(get(v.d, 'workflows'), 'inspection_plans')).forEach((ip, i) => {
    const wid = get(ip, 'workflow')
    const wf = isString(wid) && has(v.workflows, wid) ? v.workflows[wid] : undefined
    const rt = get(wf, 'record_type')
    if (!truthy(wf) || get(wf, 'kind') === 'status' || !(isString(rt) && v.rts.has(rt))) return
    for (const [sid, sd] of entries(get(ip, 'steps'))) {
      for (const r of keys(get(sd, 'points'))) {
        checkActor(
          v,
          `workflows.inspection_plans[${String(i)}].steps.${sid}.points`,
          r,
          `has an inspection point on step '${sid}' of workflow '${pyStr(wid)}'`,
          get(wf, 'module'),
          rt,
          'read',
        )
      }
    }
  })
  checkImportActors(v)
  checkFieldActors(v)
}

function checkStepActors(
  v: State,
  wid: string,
  s: JsonObject,
  ws: string,
  mod: Opt,
  rt: string,
): void {
  const sid = pyStr(get(s, 'id'))
  for (const r of arr(get(s, 'submit_roles'))) {
    checkActor(
      v,
      `${ws}.submit_roles`,
      r,
      `submits step '${sid}' of workflow '${wid}'`,
      mod,
      rt,
      'read',
    )
  }
  for (const r of arr(get(s, 'approve_roles'))) {
    checkActor(
      v,
      `${ws}.approve_roles`,
      r,
      `approves step '${sid}' of workflow '${wid}'`,
      mod,
      rt,
      'read',
    )
  }
  for (const r of keys(get(s, 'points'))) {
    checkActor(
      v,
      `${ws}.points`,
      r,
      `has an inspection point on step '${sid}' of workflow '${wid}'`,
      mod,
      rt,
      'read',
    )
  }
}

function checkStatusActors(
  v: State,
  wid: string,
  wf: JsonObject,
  w: string,
  mod: Opt,
  rt: string,
): void {
  for (const r of arr(get(wf, 'submit_roles'))) {
    checkActor(v, `${w}.submit_roles`, r, `moves records of status chain '${wid}'`, mod, rt, 'read')
  }
  for (const s of arr(get(wf, 'states'))) {
    if (isString(s)) continue
    const sid = pyStr(get(s, 'id'))
    const ws = `${w}.states.${sid}`
    for (const r of arr(get(s, 'submit_roles'))) {
      checkActor(
        v,
        `${ws}.submit_roles`,
        r,
        `moves records of '${wid}' into state '${sid}'`,
        mod,
        rt,
        'read',
      )
    }
    for (const r of arr(get(s, 'approve_roles'))) {
      checkActor(
        v,
        `${ws}.approve_roles`,
        r,
        `approves state '${sid}' of '${wid}'`,
        mod,
        rt,
        'read',
      )
    }
  }
  const transitions = get(wf, 'transitions')
  if (!Array.isArray(transitions)) return
  for (const t of arr(transitions)) {
    for (const r of arr(get(t, 'roles'))) {
      const action = `moves records of '${wid}' from '${pyStr(get(t, 'from'))}' to '${pyStr(get(t, 'to'))}'`
      checkActor(v, `${w}.transitions`, r, action, mod, rt, 'read')
    }
  }
}

function checkImportActors(v: State): void {
  for (const [iid, im] of entries(get(v.d, 'imports'))) {
    const rt = get(im, 'record_type')
    if (!(isString(rt) && v.rts.has(rt))) continue
    for (const r of arr(get(im, 'approval_roles'))) {
      checkActor(
        v,
        `imports.${iid}.approval_roles`,
        r,
        `approves import '${iid}'`,
        get(im, 'module'),
        rt,
        'read',
      )
    }
  }
}

function checkFieldActors(v: State): void {
  for (const [rt, r] of entries(get(v.d, 'record_types'))) {
    for (const [fname, f] of entries(get(r, 'fields'))) {
      const mod = has(f, 'module') ? get(f, 'module') : get(r, 'module')
      checkEditableBy(v, `record_types.${rt}.fields.${fname}`, rt, fname, f, mod)
    }
    for (const [g, gd] of entries(get(r, 'field_groups'))) {
      for (const [fname, f] of entries(get(gd, 'fields'))) {
        checkEditableBy(
          v,
          `record_types.${rt}.field_groups.${g}.fields.${fname}`,
          rt,
          `${g}.${fname}`,
          f,
          get(r, 'module'),
        )
      }
    }
  }
}

function checkEditableBy(
  v: State,
  where: string,
  rt: string,
  fname: string,
  f: JsonValue,
  mod: Opt,
): void {
  if (!isObject(f)) return
  for (const r of arr(get(f, 'editable_by'))) {
    checkActor(v, `${where}.editable_by`, r, `may edit field '${rt}.${fname}'`, mod, rt, 'update')
  }
}

// ----------------------------------------------------------------------------- separation of duty
export function checkSeparationOfDuty(v: State): void {
  for (const [wid, wf] of Object.entries(v.workflows)) {
    const rt = get(wf, 'record_type')
    if (!truthy(get(wf, 'separation_of_duty')) || !(isString(rt) && v.rts.has(rt))) continue
    const mod = get(wf, 'module')
    const w = `workflows.${wid}`
    if (get(wf, 'kind') === 'status') {
      for (const s of arr(get(wf, 'states'))) {
        if (!isObject(s) || !truthy(get(s, 'approve_roles'))) continue
        const submit = truthy(get(s, 'submit_roles'))
          ? get(s, 'submit_roles')
          : get(wf, 'submit_roles')
        const sid = pyStr(get(s, 'id'))
        secondPerson(
          v,
          `${w}.states.${sid}`,
          `state '${sid}'`,
          capable(v, submit, mod, rt, 'read'),
          get(s, 'approve_roles'),
          capable(v, get(s, 'approve_roles'), mod, rt, 'read'),
        )
      }
    } else {
      for (const s of arr(get(wf, 'steps'))) {
        if (!truthy(get(s, 'approve_roles'))) continue
        const sid = pyStr(get(s, 'id'))
        secondPerson(
          v,
          `${w}.steps.${sid}`,
          `step '${sid}'`,
          capable(v, get(s, 'submit_roles'), mod, rt, 'read'),
          get(s, 'approve_roles'),
          capable(v, get(s, 'approve_roles'), mod, rt, 'read'),
        )
      }
    }
  }
}

const SOD = 'under separation_of_duty no second person can approve'

function secondPerson(
  v: State,
  where: string,
  what: string,
  submitters: string[],
  declared: Maybe,
  approvers: string[],
): void {
  if (!arr(declared).some((r) => isString(r) && has(v.roles, r))) return
  if (approvers.length === 0) {
    const shown = listOfStrings(sortedStrings(strings(declared)))
    err(
      v,
      where,
      'sod_no_capable_approver',
      `${SOD} ${what}: none of its approver roles ${shown} can act on the record`,
    )
    return
  }
  const members = v.roleMembers
  if (
    members === undefined ||
    [...approvers, ...submitters].some((r) => !Object.hasOwn(members, r))
  )
    return
  const count = (roles: string[]): number => roles.reduce((n, r) => n + (members[r] ?? 0), 0)
  const approverCount = count(approvers)
  if (approverCount === 0) {
    err(
      v,
      where,
      'sod_no_approver_member',
      `${SOD} ${what}: its approver roles ${listOfStrings(sortedStrings(approvers))} have no members`,
    )
    return
  }
  const sole = approvers.filter((r) => members[r] === 1)
  const only = sole[0]
  if (
    approverCount === 1 &&
    only !== undefined &&
    submitters.includes(only) &&
    count(submitters) === 1
  ) {
    err(
      v,
      where,
      'sod_single_person',
      `${SOD} ${what}: the only member who can approve (role '${only}') is also the only member who can submit`,
    )
  }
}
