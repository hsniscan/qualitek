/**
 * Fields that were taken away in the project (decision 0031 §9; port of tools/archived_fields.py): `archived_fields` of
 * a record type. An archived field comes back as it was, so it is checked like the live ones. Where it stood (`places`)
 * and the roles it was closed to (`roles`) are not looked up: they may be gone by now, and whatever brings the field back
 * decides then.
 */
import { pyStr } from '../json/py.ts'
import { entries, get, has } from '../json/value.ts'
import type { Maybe } from '../json/value.ts'
import { checkField } from './fields.ts'
import { RESERVED_NAMES } from './model.ts'
import { isGroupItem } from './resolve.ts'
import { err } from './state.ts'
import type { State } from './state.ts'

const NOT_ARCHIVED = ['link', 'table']
const LISTS_OF_ROLES = ['editable_by', 'replace_by', 'roles']

const isLive = (v: State, rt: string, name: string): boolean =>
  RESERVED_NAMES.has(name) ||
  Object.hasOwn(v.rts.get(rt)?.fields ?? {}, name) ||
  v.groups.get(rt)?.has(name) === true ||
  isGroupItem(v, rt, name)

/** What such a field may not be: a kind that is never taken away. */
function kindProblems(f: Maybe): readonly string[] {
  const type = pyStr(get(f, 'type'))
  return [
    ...(NOT_ARCHIVED.includes(type) ? [`a ${type} field cannot be archived`] : []),
    ...LISTS_OF_ROLES.filter((key) => has(f, key)).map(
      (key) => `a field with '${key}' cannot be archived`,
    ),
    ...(get(f, 'required') === true ? ['a required field cannot be archived'] : []),
  ]
}

function checkArchived(v: State, at: string, rt: string, name: string, f: Maybe): void {
  if (isLive(v, rt, name)) {
    const message = `'${name}' is archived, and '${rt}' has a field, a field group, a group item or a name of the engine called that`
    err(v, at, 'archived_field_is_live', message)
  }
  for (const message of kindProblems(f)) err(v, at, 'archived_field_kind', message)
  checkField(v, at, name, f, rt)
}

export function checkArchivedFields(v: State): void {
  for (const [rt, r] of entries(get(v.d, 'record_types')))
    for (const [name, archived] of entries(get(r, 'archived_fields')))
      checkArchived(
        v,
        `record_types.${rt}.archived_fields.${name}`,
        rt,
        name,
        get(archived, 'field'),
      )
}
