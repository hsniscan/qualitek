/**
 * compileAccess: everything about a definition version that does not depend on who asks (decision 0014 §1). Run once
 * per version and kept by the caller; the result holds no reference that a later change of the definition could move.
 */
import { accessModel, adminRoleKeys } from '@qualitek/definition'
import type { AccessField, AccessModel, AccessRecordType } from '@qualitek/definition'
import { arr, entries, get, keys, strings } from '@qualitek/definition/json'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { compileCards } from '../cards/compile.ts'
import { innerPaths, pathsOf, visiblePaths } from './hiding.ts'
import { labelOf } from './column-names.ts'
import { canWait } from './fields.ts'
import { compileForms } from './form-compile.ts'
import { laterFields } from './later.ts'
import { compileMenu } from './menu-compile.ts'
import { compileOpenings } from './opening.ts'
import { pastFields } from './past-fields.ts'
import { pathsToAsk, pathTypes } from './path-type.ts'
import { roleNeedsParty, roleProblem } from './role.ts'
import type {
  AccessProblem,
  CompiledAccess,
  CompiledRole,
  CompiledType,
  DefinitionLevel,
  RecordAction,
  RoleRecord,
} from './types.ts'
import { reachFor, waysOf } from './ways.ts'
import type { NarrowScope, TypeWays } from './ways.ts'
import { compileDecidedTogether, compileReplaceBy } from './replace.ts'
import { compileDescribed, compileTables } from './view-compile.ts'

const FIELD_LISTS = ['hidden_fields', 'readonly_fields', 'visible_fields'] as const

interface Context {
  readonly model: AccessModel
  readonly ways: ReadonlyMap<string, TypeWays>
  readonly admins: ReadonlySet<string>
  readonly modules: ReadonlySet<string>
}

/** The first path in a field list that names nothing: what it was meant to hide would be open. */
function unknownListPath(model: AccessModel, role: JsonValue): string | undefined {
  for (const name of FIELD_LISTS)
    for (const [type, paths] of entries(get(role, name))) {
      if (!model.recordTypes.has(type)) return `${name}.${type}`
      const unknown = strings(paths).find((path) => !model.knows(type, path))
      if (unknown !== undefined) return `${name}.${type}: ${unknown}`
    }
  return undefined
}

/** Modules and record types the role names that do not exist: they give nothing, and somebody meant them to. */
function unknownNames({ model, modules }: Context, id: string, def: JsonValue): AccessProblem[] {
  const paths = [
    ...strings(get(def, 'modules')).flatMap((m) => (modules.has(m) ? [] : [`modules.${m}`])),
    ...keys(get(def, 'records')).flatMap((t) => (model.recordTypes.has(t) ? [] : [`records.${t}`])),
  ]
  return paths.map((path) => ({ kind: 'role_unknown_name', role: id, path }))
}

function writes(role: string, modules: ReadonlySet<string>, field: AccessField): boolean {
  if (field.engineWritten) return false
  if (field.editableBy !== undefined && !field.editableBy.includes(role)) return false
  return field.kind === 'group' || (field.module !== undefined && modules.has(field.module))
}

/**
 * What the role may upload although nobody writes it: `editable_by` names who, and is never left out there. Whoever it
 * does not name may propose it (decision 0034 §7).
 */
function uploadPaths(
  model: AccessModel,
  type: string,
  role: RoleOf,
  visible: ReadonlySet<string>,
): Pick<RoleRecord, 'loadable' | 'proposable'> {
  const recordType = model.recordTypes.get(type)
  const open = [...(recordType?.fields.values() ?? [])]
    .flatMap((field) => [field, ...field.inner.values()])
    .filter(
      ({ path, loaded, editableBy, module }) =>
        loaded !== undefined &&
        editableBy !== undefined &&
        module !== undefined &&
        role.modules.has(module) &&
        visible.has(path) &&
        !model.blocks(role.def, type, path),
    )
  const named = ({ editableBy }: AccessField): boolean => editableBy?.includes(role.id) === true
  const pathsOfAll = (fields: readonly AccessField[]): ReadonlySet<string> =>
    new Set(fields.map(({ path }) => path))
  return {
    loadable: pathsOfAll(open.filter(named)),
    proposable: pathsOfAll(
      open.filter((field) => !named(field) && canWait(recordType, field.path)),
    ),
  }
}

interface RoleOf {
  readonly id: string
  readonly def: JsonValue
  readonly modules: ReadonlySet<string>
}

function writablePaths(
  model: AccessModel,
  type: string,
  role: RoleOf,
  visible: ReadonlySet<string>,
): ReadonlySet<string> {
  const may = (field: AccessField): boolean =>
    visible.has(field.path) &&
    writes(role.id, role.modules, field) &&
    !model.blocks(role.def, type, field.path)
  const writable = new Set<string>()
  for (const field of model.recordTypes.get(type)?.fields.values() ?? []) {
    if (!may(field)) continue
    const inner = [...field.inner.values()].filter(may).map((part) => part.path)
    for (const path of inner) writable.add(path)
    // a link is added or removed by itself; a group or table written as one value carries all its parts
    const whole = field.kind === 'link' || inner.length === innerPaths(field).length
    if (whole) writable.add(field.path)
  }
  return writable
}

function roleRecord(ctx: Context, role: RoleOf, type: string, actions: JsonValue): RoleRecord {
  const { model, ways } = ctx
  const recordType = model.recordTypes.get(type) as AccessRecordType
  const hidesAny =
    entries(get(role.def, 'hidden_fields')).some(([, paths]) => arr(paths).length > 0) ||
    keys(get(role.def, 'visible_fields')).length > 0
  const visible = visiblePaths(model, type, (t, p) => model.hides(role.def, t, p), hidesAny)
  const scope = get(role.def, 'party_scope')
  const typeWays = ways.get(type)
  const open = scope === 'all' ? null : typeWays?.[scope as NarrowScope]
  // the validator keeps such a role out; nobody gives work of a type that cannot be given
  const never = (action: RecordAction): boolean =>
    action === 'assign' && (typeWays?.assignable ?? []).length === 0
  return {
    actions: new Set(strings(actions) as RecordAction[]),
    hasModule: recordType.module !== undefined && role.modules.has(recordType.module),
    visible,
    writable: writablePaths(model, type, role, visible),
    ...uploadPaths(model, type, role, visible),
    later: laterFields(model, type, role.def, {
      visible,
      writes: (field) => writes(role.id, role.modules, field),
    }),
    reach: (action) => {
      if (never(action)) return []
      return open === null ? 'all' : reachFor(open ?? [], action)
    },
  }
}

function compileRole(ctx: Context, id: string, def: JsonValue): CompiledRole {
  const modules = new Set(strings(get(def, 'modules')).filter((m) => ctx.modules.has(m)))
  const role = { id, def, modules }
  const records = entries(get(def, 'records')).flatMap(([type, actions]) =>
    ctx.model.recordTypes.has(type) ? [[type, roleRecord(ctx, role, type, actions)] as const] : [],
  )
  return {
    needsParty: roleNeedsParty(def),
    definition: get(def, 'definition') as DefinitionLevel,
    managesRoles: ctx.admins.has(id),
    modules,
    records: new Map(records),
  }
}

function compileType(
  t: AccessRecordType,
  given: Pick<CompiledType, 'label' | 'assignable' | 'sharedKinds'>,
): CompiledType {
  const { key, partyField, secondField, fields } = t
  return { key, partyField, secondField, ...given, fields, allPaths: pathsOf(fields) }
}

function unresolved(model: AccessModel): AccessProblem[] {
  return Object.entries(model.dependencies).flatMap(([type, fields]) =>
    Object.entries(fields).flatMap(([path, d]) =>
      d.unresolved ? [{ kind: 'dependency_unresolved' as const, type, path }] : [],
    ),
  )
}

export function compileAccess(source: JsonObject): CompiledAccess {
  const definition = structuredClone(source)
  const model = accessModel(definition)
  const types = [...model.recordTypes]
  const partyAccess = (type: string): JsonValue | undefined =>
    get(get(get(definition, 'record_types'), type), 'party_access')
  const ways = new Map(types.map(([t]) => [t, waysOf(model, t, partyAccess(t))]))
  const modules = new Set(keys(get(definition, 'modules')))
  const ctx: Context = { model, ways, modules, admins: new Set(adminRoleKeys(definition)) }
  const roles = entries(get(definition, 'roles')).map(([id, def]) => {
    const reason = roleProblem(def) ?? unknownListPath(model, def)
    const problems: AccessProblem[] =
      reason === undefined
        ? unknownNames(ctx, id, def)
        : [{ kind: 'role_broken', role: id, reason }]
    return { id, problems, role: reason === undefined ? compileRole(ctx, id, def) : null }
  })
  const asked: AccessModel = { ...model, steps: pathsToAsk(model) }
  const read = {
    types: new Map(
      types.map(([t, recordType]) => {
        const sharedKinds = strings(get(get(partyAccess(t), 'shared'), 'owner_kinds'))
        const label = labelOf(get(get(definition, 'record_types'), t))
        const assignable = ways.get(t)?.assignable ?? []
        return [t, compileType(recordType, { label, assignable, sharedKinds })]
      }),
    ),
    steps: asked.steps,
  }
  const { menu, problems } = compileMenu(definition, asked, read)
  const views = compileTables(definition, asked, menu)
  return Object.freeze({
    modules,
    roles: new Map(roles.map((r) => [r.id, r.role])),
    ...read,
    typeAt: pathTypes(asked),
    menu,
    tables: views.tables,
    described: compileDescribed(definition, asked),
    cards: compileCards(definition, asked, { menu, tables: views.tables }),
    forms: compileForms(definition, model),
    openings: compileOpenings(definition, model),
    replaceBy: compileReplaceBy(definition),
    decidedTogether: compileDecidedTogether(definition),
    past: pastFields(definition, model),
    problems: [
      ...roles.flatMap((role) => role.problems),
      ...[...ways.values()].flatMap((w) => w.problems),
      ...unresolved(model),
      ...problems,
      ...views.problems,
    ],
  })
}
