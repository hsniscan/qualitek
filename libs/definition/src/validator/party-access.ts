/**
 * Party access of record types (port of tools/party_access.py; decision 0014 §6, §7): the second party field, the
 * read-only 'via' paths, shared owners and assignment, and the separate default-deny rule for narrow roles
 * (checkRoleScopes, 'role_scope_undefined'). The rules are in that file's docstring.
 */
import { pyStr, truthy } from '../json/py.ts'
import { arr, entries, get, has, isString, obj, strings } from '../json/value.ts'
import type { JsonObject } from '../json/value.ts'
import { partyFields, recordTypeDef } from './model.ts'
import { checkFieldList } from './role-fields.ts'
import { err, note } from './state.ts'
import type { State } from './state.ts'

const ASSIGNED = 'assigned'

export function checkPartyAccess(v: State): void {
  for (const [rt, r] of entries(get(v.d, 'record_types'))) {
    const pa = get(r, 'party_access')
    if (!truthy(pa)) continue
    const w = `record_types.${rt}.party_access`
    const second = get(pa, 'field')
    if (isString(second)) checkSecondParty(v, `${w}.field`, rt, second)
    if (truthy(get(pa, 'shared')) && !truthy(get(r, 'party_field'))) {
      err(
        v,
        `${w}.shared`,
        'shared_without_party_field',
        "shared needs the record type's party_field",
      )
    }
    arr(get(pa, 'via')).forEach((path, i) => {
      checkPath(v, `${w}.via[${String(i)}]`, rt, obj(path))
    })
  }
}

function checkSecondParty(v: State, where: string, rt: string, name: string): void {
  note(v, where, ['field', rt, name])
  const fields = v.rts.get(rt)?.fields ?? {}
  const f = Object.hasOwn(fields, name) ? fields[name] : undefined
  if (get(f, 'type') !== 'party') {
    err(v, where, 'party_field_not_party', `'${name}' is not a party field`)
  } else if (name === get(recordTypeDef(v, rt), 'party_field')) {
    err(v, where, 'party_access_field_repeats', `'${name}' is already the party_field`)
  }
}

function checkPath(v: State, where: string, rt: string, path: JsonObject): void {
  const whole = get(path, 'whole')
  const scopes = strings(get(path, 'scopes'))
  checkReached(v, where, rt, path, scopes)
  if (truthy(whole)) {
    const fields = strings(get(whole, 'fields'))
    for (const p of fields)
      note(v, `${where}.whole.fields`, ['field', rt, p.split('.')[0] as string])
    checkFieldList(v, `${where}.whole.fields`, rt, fields, true)
    checkReached(v, `${where}.whole`, rt, obj(whole), scopes)
  }
  const onlyAssigned = scopes.length === 1 && scopes[0] === ASSIGNED
  if ((has(path, ASSIGNED) || has(whole, ASSIGNED)) && !onlyAssigned) {
    err(
      v,
      `${where}.scopes`,
      'via_assigned_scopes',
      `an assigned path may only have scopes ['${ASSIGNED}']`,
    )
  }
}

/** Walk the node's link from rt and check whose the reached record must be; `scopes`: those of the path. */
function checkReached(
  v: State,
  where: string,
  rt: string,
  node: JsonObject,
  scopes: readonly string[],
): void {
  const end = walkLink(v, where, rt, strings(get(node, 'link')))
  if (end === undefined) return
  const party = get(node, 'party')
  if (isString(party)) {
    note(v, `${where}.party`, ['field', end, party])
    if (!partyFields(recordTypeDef(v, end)).includes(party)) {
      err(
        v,
        `${where}.party`,
        'via_party_not_party_field',
        `'${party}' is not the party_field or party_access.field of '${end}'`,
      )
    } else if (scopes.includes(ASSIGNED) && party !== get(recordTypeDef(v, end), 'party_field')) {
      err(
        v,
        `${where}.party`,
        'via_assigned_second_party',
        `'${party}' is the party_access.field of '${end}'; a path open to '${ASSIGNED}' needs its party_field`,
      )
    }
  } else if (!isAssignable(v, end)) {
    err(
      v,
      `${where}.assigned`,
      'via_target_not_assignable',
      `'${end}' has no party_access.assignable, so no record of it is ever assigned`,
    )
  }
}

/** The record type the steps end on, or undefined after reporting the first bad step. */
function walkLink(
  v: State,
  where: string,
  rt: string,
  steps: readonly string[],
): string | undefined {
  const declared = get(v.d, 'record_types')
  let cur = rt
  for (const [i, step] of steps.entries()) {
    const w = `${where}.link[${String(i)}]`
    const dot = step.lastIndexOf('.')
    const src = dot < 0 ? undefined : step.slice(0, dot)
    const owner = src ?? cur
    const name = step.slice(dot + 1)
    if (!has(declared, owner)) {
      err(v, w, 'unknown_record_type', `unknown record type '${owner}'`)
      return undefined
    }
    note(v, w, ['rt', owner])
    note(v, w, ['field', owner, name])
    const f = get(get(get(declared, owner), 'fields'), name)
    const to = get(f, 'to')
    if (get(f, 'type') !== 'link') {
      err(v, w, 'via_step_not_link', `'${step}' is not a link field`)
      return undefined
    }
    if (src !== undefined && to !== cur) {
      err(v, w, 'via_step_wrong_target', `'${step}' links to '${pyStr(to)}', not to '${cur}'`)
      return undefined
    }
    cur = src ?? pyStr(to)
    if (!has(declared, cur)) return undefined // reported on the link field itself
    note(v, w, ['rt', cur])
  }
  return cur
}

function isAssignable(v: State, rt: string): boolean {
  return arr(get(get(recordTypeDef(v, rt), 'party_access'), 'assignable')).length > 0
}

// ----------------------------------------------------------------------------- default deny (separate rule)
/**
 * Whether anything opens rt's records to a narrow scope. party_access.field counts for 'own' only: being the second
 * party of a record is not being assigned to it. Records the party opened itself do not count; 'shared' adds nothing
 * here because it needs a party_field.
 */
function opens(v: State, rt: string, scope: string): boolean {
  const rtDef = recordTypeDef(v, rt)
  const pa = get(rtDef, 'party_access')
  return (
    truthy(get(rtDef, 'party_field')) ||
    (scope === 'own' && truthy(get(pa, 'field'))) ||
    arr(get(pa, 'via')).some((path) => arr(get(path, 'scopes')).includes(scope)) ||
    (scope === ASSIGNED && isAssignable(v, rt))
  )
}

/**
 * Default deny: a role with a narrow party_scope has no permission on a record type nothing opens to that scope. Runs
 * only with the option `roleScopes`; part 4-1b makes it a regular check, because the packages before it do not pass.
 */
export function checkRoleScopes(v: State): void {
  for (const [rid, role] of entries(v.roles)) {
    const scope = pyStr(get(role, 'party_scope'))
    if (scope === 'all') continue
    for (const [rt, actions] of entries(get(role, 'records'))) {
      if (arr(actions).length === 0 || !v.rts.has(rt) || opens(v, rt, scope)) continue
      err(
        v,
        `roles.${rid}.records.${rt}`,
        'role_scope_undefined',
        `role '${rid}' has permissions on '${rt}', but nothing opens '${rt}' records to party_scope '${scope}'`,
      )
    }
  }
}
