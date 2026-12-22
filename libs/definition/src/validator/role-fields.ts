/**
 * Field lists of roles (port of tools/role_fields.py; decision 0014 §5): hidden_fields, readonly_fields and
 * visible_fields, plus the fields of a path's 'whole'. Every list takes the same four forms: field, group, group.field,
 * link.extra_field / table.column. A path covers what is inside it; in visible_fields a listed inner path also shows
 * its container with only the listed parts. Key and party fields are always visible; 'id' and 'version' are always
 * returned and no list names them. The rules are in that file's docstring.
 */
import { listOfStrings, pyStr, sortedStrings } from '../json/py.ts'
import { arr, entries, get, has, strings } from '../json/value.ts'
import type { Maybe } from '../json/value.ts'
import { ALWAYS_RETURNED, innerFields, partyFields, recordTypeDef } from './model.ts'
import { err } from './state.ts'
import type { State } from './state.ts'

export const FIELD_LISTS = ['hidden_fields', 'readonly_fields', 'visible_fields'] as const
/** Written by the engine, never by a person. */
export const DERIVED_TYPES = ['computed', 'rollup', 'sequence']

/** Fields every role that sees the record sees: id, version, the key and the party fields. */
export function fixedFields(rtDef: Maybe): Set<string> {
  return new Set([...ALWAYS_RETURNED, ...strings(get(rtDef, 'key')), ...partyFields(rtDef)])
}

/** Why `path` names no field of record type rt (code and message), or undefined when it does. */
export function pathProblem(
  v: State,
  rt: string,
  path: string,
): readonly [string, string] | undefined {
  const [head = '', sub] = path.split('.')
  const fields = v.rts.get(rt)?.fields ?? {}
  const groups = v.groups.get(rt)
  const group = groups?.get(head)
  if (Object.hasOwn(fields, head)) {
    if (sub === undefined || has(innerFields(fields[head]), sub)) return undefined
  } else if (group !== undefined) {
    if (sub === undefined || has(group.fields, sub)) return undefined
  } else {
    const owner = [...(groups ?? [])].find(
      ([, g]) => g.items.has(head) && (sub === undefined || has(g.fields, sub)),
    )?.[0]
    if (owner !== undefined) {
      const use = sub === undefined ? owner : `${owner}.${sub}`
      return [
        'group_item_in_field_list',
        `'${head}' is an item of field group '${owner}'; one item cannot be listed on its own, use '${use}'`,
      ]
    }
  }
  return ['unknown_field', `unknown field '${path}'`]
}

export function checkFieldList(
  v: State,
  where: string,
  rt: string,
  paths: Maybe,
  hides: boolean,
): void {
  const fixed = fixedFields(recordTypeDef(v, rt))
  for (const p of strings(paths)) {
    if (ALWAYS_RETURNED.includes(p)) {
      const message = `'${p}' is always returned and cannot be listed`
      err(v, where, 'always_returned_field_listed', message, { field: p })
      continue
    }
    const problem = pathProblem(v, rt, p)
    if (problem !== undefined) err(v, where, ...problem, { field: p })
    else if (hides && fixed.has(p)) {
      err(
        v,
        where,
        'key_or_party_field_hidden',
        `'${p}' is a key or party field of '${rt}' and cannot be hidden`,
        { field: p },
      )
    }
  }
}

// ----------------------------------------------------------------------------- what a role sees and writes
type ListName = (typeof FIELD_LISTS)[number]

export function covers(paths: readonly string[], path: string): boolean {
  return paths.includes(path) || paths.includes(path.split('.')[0] ?? path)
}

export function listed(role: Maybe, name: ListName, rt: string): string[] {
  return strings(get(get(role, name), rt))
}

/** The role's list that keeps it from seeing `path`, or undefined. */
export function hidingList(
  role: Maybe,
  rt: string,
  rtDef: Maybe,
  path: string,
): ListName | undefined {
  if (covers(listed(role, 'hidden_fields', rt), path)) return 'hidden_fields'
  if (!has(get(role, 'visible_fields'), rt) || fixedFields(rtDef).has(path)) return undefined
  const shown = listed(role, 'visible_fields', rt)
  const visible = covers(shown, path) || shown.some((x) => x.startsWith(`${path}.`))
  return visible ? undefined : 'visible_fields'
}

/** The role's list that keeps it from writing `path`, or undefined. */
export function blockingList(
  role: Maybe,
  rt: string,
  rtDef: Maybe,
  path: string,
): ListName | undefined {
  const hidden = hidingList(role, rt, rtDef, path)
  if (hidden !== undefined) return hidden
  return covers(listed(role, 'readonly_fields', rt), path) ? 'readonly_fields' : undefined
}

function needsValue(f: Maybe): boolean {
  const missing = (get(f, 'default') ?? null) === null
  return get(f, 'required') === true && missing && !DERIVED_TYPES.includes(pyStr(get(f, 'type')))
}

export interface RequiredPath {
  readonly path: string
  /** Link or table that must be writable for the path to matter: without it no such row is made. */
  readonly container?: string
}

/** Every required field without a default. */
export function requiredPaths(rtDef: Maybe): RequiredPath[] {
  const inner = (name: string, fields: Maybe): string[] =>
    entries(fields).flatMap(([s, f]) => (needsValue(f) ? [`${name}.${s}`] : []))
  return [
    ...entries(get(rtDef, 'fields')).flatMap(([name, f]) => [
      ...(needsValue(f) ? [{ path: name }] : []),
      ...inner(name, innerFields(f)).map((path) => ({ path, container: name })),
    ]),
    ...entries(get(rtDef, 'field_groups')).flatMap(([g, gd]) =>
      inner(g, get(gd, 'fields')).map((path) => ({ path })),
    ),
  ]
}

function checkCreate(v: State, rid: string, role: Maybe, rt: string): void {
  const rtDef = recordTypeDef(v, rt)
  // the engine writes the party_field of a record a role of the own scope opens
  const engineWrites = get(role, 'party_scope') === 'own' ? get(rtDef, 'party_field') : undefined
  for (const { path, container } of requiredPaths(rtDef)) {
    if (path === engineWrites) continue
    if (container !== undefined && blockingList(role, rt, rtDef, container) !== undefined) continue
    const name = blockingList(role, rt, rtDef, path)
    if (name === undefined) continue
    const state = name === 'visible_fields' ? 'is not in' : 'is in'
    err(
      v,
      `roles.${rid}.${name}.${rt}`,
      'required_field_not_writable',
      `role '${rid}' may create '${rt}' records, but the required field '${path}' ${state} ${name}`,
      { field: path },
    )
  }
}

// ----------------------------------------------------------------------------- roles
export function checkRoleFields(v: State): void {
  for (const [rid, role] of entries(v.roles)) {
    for (const name of FIELD_LISTS) {
      for (const [rt, paths] of entries(get(role, name))) {
        const w = `roles.${rid}.${name}`
        if (v.rts.has(rt)) checkFieldList(v, `${w}.${rt}`, rt, paths, name === 'hidden_fields')
        else err(v, w, 'unknown_record_type', `unknown record type '${rt}'`)
      }
    }
    for (const [rt, actions] of entries(get(role, 'records'))) {
      if (v.rts.has(rt)) checkActions(v, rid, role, rt, strings(actions))
    }
  }
}

function checkActions(
  v: State,
  rid: string,
  role: Maybe,
  rt: string,
  actions: readonly string[],
): void {
  const where = `roles.${rid}.records.${rt}`
  if (actions.length > 0 && !actions.includes('read')) {
    const shown = listOfStrings(sortedStrings(actions))
    err(v, where, 'action_without_read', `role '${rid}' has ${shown} on '${rt}' without 'read'`)
  }
  const assignable = arr(get(get(recordTypeDef(v, rt), 'party_access'), 'assignable'))
  if (actions.includes('assign') && assignable.length === 0) {
    err(
      v,
      where,
      'assign_not_assignable',
      `role '${rid}' has 'assign' on '${rt}', which has no party_access.assignable`,
    )
  }
  if (actions.includes('create')) checkCreate(v, rid, role, rt)
}
