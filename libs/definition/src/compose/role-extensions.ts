/**
 * extend_roles (port of compose.py apply_role_extensions): a package adds grants to a role of a package it requires, only
 * for its own modules, record types and fields. No grant is ever taken away; visible_fields hides what it does not
 * list, so only the package that gives the role its 'read' on a record type opens that list (decision 0014 §5).
 */
import { packageProblem } from '../errors.ts'
import type { DefinitionError } from '../errors.ts'
import { withKeys } from '../json/copy.ts'
import { listOfStrings, pyStr, sortedStrings, truthy } from '../json/py.ts'
import { arr, entries, get, has, isString, keys, obj } from '../json/value.ts'
import type { JsonObject, JsonValue, Maybe } from '../json/value.ts'
import { ALWAYS_RETURNED, ENGINE_FIELDS, workflowFieldModule } from '../validator/model.ts'
import { FIELD_LISTS } from '../validator/role-fields.ts'
import type { Package } from './package-load.ts'

type FieldList = (typeof FIELD_LISTS)[number]

const FIELD_LIST_WORD: Readonly<Record<FieldList, readonly [code: string, word: string]>> = {
  hidden_fields: ['hidden', 'hidden'],
  readonly_fields: ['readonly', 'read-only'],
  visible_fields: ['visible', 'visible'],
}

/**
 * Module that owns the field a role's field list names (the head of the path), or undefined when it is unknown. State,
 * held_by and step fields belong to their workflow's module, the other engine fields and field groups to the record
 * type's. The inner part of the path is checked by the validator (validator/role-fields.ts).
 */
function fieldPathModule(defn: JsonObject, rt: string, path: string): Maybe {
  const r = get(defn['record_types'], rt)
  const head = path.split('.')[0] ?? path
  const own = get(get(r, 'fields'), head)
  if (own !== undefined) return get(own, 'module') ?? get(r, 'module')
  const engine = Object.hasOwn(ENGINE_FIELDS, head) || ALWAYS_RETURNED.includes(head)
  if (engine || has(get(r, 'field_groups'), head)) return get(r, 'module')
  return workflowFieldModule(defn['workflows'], rt, head)
}

function ownedFieldProblems(
  w: string,
  defn: JsonObject,
  name: FieldList,
  lists: Maybe,
  own: ReadonlySet<string>,
): DefinitionError[] {
  const [code, word] = FIELD_LIST_WORD[name]
  return entries(lists).flatMap(([rt, fields]) => {
    if (!has(defn['record_types'], rt)) {
      return [
        packageProblem(
          `package.${code}_unknown_record_type`,
          w,
          `${name} names unknown record type '${rt}'`,
        ),
      ]
    }
    return arr(fields)
      .map(pyStr)
      .filter((f) => {
        const owner = fieldPathModule(defn, rt, f)
        return !(isString(owner) && own.has(owner))
      })
      .map((f) =>
        packageProblem(
          `package.${code}_field_not_owned`,
          w,
          `${word} field '${rt}.${f}' is not a field owned by this package`,
        ),
      )
  })
}

function reads(role: Maybe, rt: string): boolean {
  return arr(get(get(role, 'records'), rt)).includes('read')
}

/** `before`: the role without this package's grants; `role`: with those of its earlier entries. */
function visibleListProblems(
  w: string,
  before: Maybe,
  role: JsonObject,
  ext: JsonObject,
): DefinitionError[] {
  const rid = pyStr(ext['role'])
  return keys(ext['visible_fields']).flatMap((rt) => {
    if (has(role['visible_fields'], rt)) return []
    if (reads(before, rt)) {
      return [
        packageProblem(
          'package.visible_fields_narrow',
          w,
          `visible_fields for '${rt}' would narrow the 'read' that role '${rid}' already has`,
        ),
      ]
    }
    if (reads(role, rt) || reads(ext, rt)) return []
    return [
      packageProblem(
        'package.visible_fields_without_read',
        w,
        `visible_fields for '${rt}' opens a list, but this package gives role '${rid}' no 'read' on it`,
      ),
    ]
  })
}

function appendNew(base: Maybe, more: Maybe): JsonValue[] {
  const list = [...arr(base)]
  return [...list, ...arr(more).filter((x) => !list.includes(x))]
}

/** Lists per record type with the added items appended. */
function appendPerType(base: Maybe, more: Maybe): JsonObject {
  const out: Record<string, JsonValue> = Object.fromEntries(
    entries(base).map(([k, x]) => [k, [...arr(x)]]),
  )
  for (const [rt, items] of entries(more)) out[rt] = appendNew(out[rt], items)
  return out
}

function extendRole(role: JsonObject, ext: JsonObject): JsonObject {
  const lists = FIELD_LISTS.filter((name) => truthy(ext[name])).map(
    (name) => [name, appendPerType(role[name], ext[name])] as const,
  )
  return withKeys(role, {
    modules: appendNew(role['modules'], ext['modules']),
    records: appendPerType(role['records'], ext['records']),
    ...Object.fromEntries(lists),
  })
}

export function applyRoleExtensions<D extends Record<string, JsonValue>>(
  defn: D,
  pkg: Package,
): [D, DefinitionError[]] {
  const problems: DefinitionError[] = []
  const before = obj(defn['roles'])
  const roles: Record<string, JsonValue> = { ...before }
  const own = new Set(keys(pkg.content['modules']))
  const ownRts = new Set(
    entries(defn['record_types'])
      .filter(([, r]) => own.has(pyStr(get(r, 'module'))))
      .map(([rt]) => rt),
  )
  const requires = new Set(keys(get(pkg.content['package'], 'requires')))
  for (const [i, extValue] of arr(pkg.content['extend_roles']).entries()) {
    const ext = obj(extValue)
    const rid = pyStr(ext['role'])
    const w = `package '${pkg.id}': extend_roles[${String(i)}] (${rid})`
    const role = has(roles, rid) ? roles[rid] : undefined
    if (role === undefined || role === null) {
      problems.push(
        packageProblem('package.role_extension_unknown_role', w, 'role is not installed'),
      )
      continue
    }
    const rolePkg = get(role, 'package')
    if (!(isString(rolePkg) && requires.has(rolePkg))) {
      problems.push(
        packageProblem(
          'package.role_extension_not_required',
          w,
          `role belongs to package '${pyStr(rolePkg)}', which '${pkg.id}' does not require`,
        ),
      )
      continue
    }
    const badM = sortedStrings(
      arr(ext['modules'])
        .map(pyStr)
        .filter((m) => !own.has(m)),
      true,
    )
    const badR = sortedStrings(
      keys(ext['records']).filter((r) => !ownRts.has(r)),
      true,
    )
    if (badM.length > 0)
      problems.push(
        packageProblem(
          'package.role_extension_foreign_modules',
          w,
          `modules ${listOfStrings(badM)} are not modules of '${pkg.id}'`,
        ),
      )
    if (badR.length > 0)
      problems.push(
        packageProblem(
          'package.role_extension_foreign_records',
          w,
          `records ${listOfStrings(badR)} are not record types of '${pkg.id}'`,
        ),
      )
    for (const name of FIELD_LISTS)
      problems.push(...ownedFieldProblems(w, defn, name, ext[name], own))
    problems.push(...visibleListProblems(w, before[rid], obj(role), ext))
    if (badM.length > 0 || badR.length > 0) continue
    roles[rid] = extendRole(obj(role), ext)
  }
  return [{ ...defn, roles }, problems]
}
