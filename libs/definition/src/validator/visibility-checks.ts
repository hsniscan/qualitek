/**
 * Rules that follow from what each field is worked out from (port of tools/visibility_checks.py; decision 0014 §5, §6):
 * a field listed in visible_fields, and a key or party field of a record type the role reads, does not depend on a
 * field hidden from the role; no field depends on one a path's 'whole' closes. The reasons are in that file's docstring.
 */
import { truthy } from '../json/py.ts'
import { arr, entries, get, keys, strings } from '../json/value.ts'
import type { Maybe } from '../json/value.ts'
import { recordTypeDef } from './model.ts'
import { covers, fixedFields, hidingList, listed } from './role-fields.ts'
import { err } from './state.ts'
import type { State } from './state.ts'
import { visibilityOf } from './visibility.ts'
import type { FieldDependencies, VisibilityDependencies } from './visibility.ts'

export function checkVisibility(v: State): void {
  const deps = visibilityOf(v)
  for (const [rid, role] of entries(v.roles)) {
    checkListed(v, rid, role, deps)
    checkFixed(v, rid, role, deps)
  }
  checkWholeFields(v, deps)
}

interface Reason {
  readonly code: 'depends_on_hidden' | 'unresolved'
  readonly text: string
}

function hidesAnything(role: Maybe): boolean {
  const hidden = entries(get(role, 'hidden_fields'))
  return truthy(get(role, 'visible_fields')) || hidden.some(([, paths]) => arr(paths).length > 0)
}

/** Why a field with these dependencies is hidden from the role, or undefined when it is not. */
function hiddenReason(v: State, role: Maybe, info: FieldDependencies): Reason | undefined {
  const source = info.fields.find(
    ([rt, path]) => hidingList(role, rt, recordTypeDef(v, rt), path) !== undefined,
  )
  if (source !== undefined) {
    const text = `it depends on '${source.join('.')}', which is hidden`
    return { code: 'depends_on_hidden', text }
  }
  return info.unresolved && hidesAnything(role)
    ? { code: 'unresolved', text: 'what it depends on cannot be followed' }
    : undefined
}

function checkListed(v: State, rid: string, role: Maybe, deps: VisibilityDependencies): void {
  for (const rt of keys(get(role, 'visible_fields'))) {
    const shown = listed(role, 'visible_fields', rt)
    const hidden = listed(role, 'hidden_fields', rt)
    const fixed = fixedFields(recordTypeDef(v, rt))
    for (const [path, info] of Object.entries(deps[rt] ?? {})) {
      if (fixed.has(path) || !covers(shown, path) || covers(hidden, path)) continue
      const reason = hiddenReason(v, role, info)
      if (reason === undefined) continue
      err(
        v,
        `roles.${rid}.visible_fields.${rt}`,
        `visible_field_${reason.code}`,
        `'${path}' is listed but stays hidden from role '${rid}': ${reason.text}`,
        { field: path },
      )
    }
  }
}

function checkFixed(v: State, rid: string, role: Maybe, deps: VisibilityDependencies): void {
  for (const [rt, actions] of entries(get(role, 'records'))) {
    if (!arr(actions).includes('read')) continue
    const fixed = fixedFields(recordTypeDef(v, rt))
    for (const [path, info] of Object.entries(deps[rt] ?? {})) {
      const reason = fixed.has(path) ? hiddenReason(v, role, info) : undefined
      if (reason === undefined) continue
      err(
        v,
        `roles.${rid}.records.${rt}`,
        `fixed_field_${reason.code}`,
        `'${path}' is a key or party field of '${rt}', always visible to role '${rid}', but ${reason.text}`,
        { field: path },
      )
    }
  }
}

/** Record type -> the fields some path of it closes. */
function wholeFields(v: State): ReadonlyMap<string, readonly string[]> {
  return new Map(
    entries(get(v.d, 'record_types')).map(([rt, r]) => [
      rt,
      arr(get(get(r, 'party_access'), 'via')).flatMap((path) =>
        strings(get(get(path, 'whole'), 'fields')),
      ),
    ]),
  )
}

function checkWholeFields(v: State, deps: VisibilityDependencies): void {
  const closed = wholeFields(v)
  for (const [rt, fields] of Object.entries(deps)) {
    for (const [path, info] of Object.entries(fields)) {
      const source = info.fields.find(([r, p]) => covers(closed.get(r) ?? [], p))
      if (source === undefined) continue
      err(
        v,
        `record_types.${rt}`,
        'depends_on_whole_field',
        `'${path}' depends on '${source.join('.')}', which a path of '${source[0]}' closes with 'whole'; its value would stay open`,
      )
    }
  }
}
