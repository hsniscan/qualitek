/**
 * The reference model (port of `Validator.__init__` / `build_model`): every record type's fields including the
 * fields the engine adds (id, created_at/_by, updated_at/_by, 'parent', the workflow state field, 'held_by', the actor fields
 * of inspection steps), field groups, and the built-in 'step_event' record type.
 */
import type { DefinitionError } from '../errors.ts'
import { pyStr, truthy } from '../json/py.ts'
import { arr, entries, get, has, isObject, isString, obj, str } from '../json/value.ts'
import type { JsonObject, JsonValue, Maybe } from '../json/value.ts'
import { err } from './state.ts'
import type { FieldDef, Group, RecordModel, State } from './state.ts'

export const ENGINE_FIELDS: Readonly<Record<string, FieldDef>> = {
  id: { type: 'text' },
  created_at: { type: 'datetime' },
  created_by: { type: 'user' },
  updated_at: { type: 'datetime' },
  updated_by: { type: 'user' },
}

/**
 * Returned with every record a role sees: linking, writing and the conflict check need them, and they tell nothing. No
 * field list of a role or a path names them (decision 0014 §5).
 */
export const ALWAYS_RETURNED: readonly string[] = ['id', 'version']

/**
 * Names no field, field group, state field or held_by field may take. A workflow is checked for the rest of its names.
 */
export const RESERVED_NAMES: ReadonlySet<string> = new Set([
  ...Object.keys(ENGINE_FIELDS),
  ...ALWAYS_RETURNED,
  'parent',
  'children',
])

export const BUILTIN_RECORD_TYPES: Readonly<Record<string, Readonly<Record<string, FieldDef>>>> = {
  step_event: {
    workflow: { type: 'text' },
    step: { type: 'text' },
    record: { type: 'text' },
    action: { type: '_enum', values: ['submitted', 'approved', 'rejected', 'revoked'] },
    actor: { type: 'user' },
    submitted_by: { type: 'user' },
    at: { type: 'datetime' },
    reason: { type: 'text' },
    photo: { type: 'photo' },
    party: { type: 'party' },
  },
}

/** Module of the workflow that adds field `name` (state, held_by, step actor) to record type rt, if any. */
export function workflowFieldModule(workflows: Maybe, rt: string, name: string): Maybe {
  for (const [wid, wf] of entries(workflows)) {
    if (wid === 'inspection_plans' || get(wf, 'record_type') !== rt) continue
    if (name === get(wf, 'state_field') || name === get(get(wf, 'held_by'), 'field'))
      return get(wf, 'module')
    const inspection = (get(wf, 'kind') ?? 'inspection') === 'inspection'
    if (inspection && actorFields(wf).some(([n]) => n === name)) return get(wf, 'module')
  }
  return undefined
}

/** The definition of a declared record type (undefined for a built-in or unknown one). */
export function recordTypeDef(v: State, rt: string): Maybe {
  return get(get(v.d, 'record_types'), rt)
}

/** The party fields that decide whose record it is: party_field, then party_access.field. */
export function partyFields(rtDef: Maybe): string[] {
  return [get(rtDef, 'party_field'), get(get(rtDef, 'party_access'), 'field')].filter(isString)
}

/** Extra fields of a link or columns of a table (empty for every other field). */
export function innerFields(f: Maybe): JsonObject {
  const type = get(f, 'type')
  if (type === 'link') return obj(get(f, 'through'))
  return type === 'table' ? obj(get(f, 'columns')) : {}
}

export interface ValidateOptions {
  /**
   * Also report narrow roles with permissions on record types nothing opens to them ('role_scope_undefined', see
   * party-access.ts). Off by default until the packages pass it (decision 0014, part 4-1b).
   */
  readonly roleScopes?: boolean
  /** Member count per role id, for the exact separation-of-duty check (see role-access.ts). */
  readonly roleMembers?: Readonly<Record<string, number>>
}

/** (name, type) of the engine actor fields an inspection workflow adds (decision 0003 §6). */
export function actorFields(wf: JsonValue | undefined): [string, string][] {
  const out: [string, string][] = []
  for (const s of arr(get(wf, 'steps'))) {
    const sid = pyStr(get(s, 'id'))
    out.push([`${sid}_submitted_by`, 'user'], [`${sid}_submitted_at`, 'datetime'])
    if (truthy(get(s, 'approve_roles'))) {
      out.push([`${sid}_approved_by`, 'user'], [`${sid}_approved_at`, 'datetime'])
    }
  }
  return out
}

export function isActor(f: FieldDef | undefined | null): boolean {
  return isObject(f) && get(f, '_engine_actor') === true
}

/** Option ids of an option list (empty when the list does not exist). */
export function optionIds(v: State, listId: JsonValue | undefined): Set<string> {
  const ol = isString(listId) ? get(v.options, listId) : undefined
  if (!isObject(ol)) return new Set()
  return new Set(arr(get(ol, 'items')).map((i) => pyStr(get(i, 'id'))))
}

export function createState(d: JsonObject, options: ValidateOptions = {}): State {
  const project = obj(get(d, 'project'))
  const rules = new Map<JsonValue, JsonObject>()
  for (const r of arr(get(d, 'rules'))) {
    if (isObject(r)) rules.set(get(r, 'id') ?? null, r)
  }
  const workflows = Object.fromEntries(
    entries(get(d, 'workflows')).filter(([k]) => k !== 'inspection_plans'),
  )
  const v: State = {
    d,
    langs: has(project, 'languages') ? (get(project, 'languages') ?? null) : ['tr', 'en'],
    settings: obj(get(project, 'settings')),
    options: obj(get(d, 'option_lists')),
    roles: obj(get(d, 'roles')),
    views: obj(get(d, 'views')),
    metrics: obj(get(d, 'metrics')),
    templates: obj(get(d, 'templates')),
    rules,
    workflows,
    rts: new Map(),
    groups: new Map(),
    roleMembers: options.roleMembers,
    errors: [] as DefinitionError[],
    dep: new Map(),
    notes: [],
  }
  buildModel(v)
  return v
}

function buildModel(v: State): void {
  for (const [name, fields] of Object.entries(BUILTIN_RECORD_TYPES)) {
    v.rts.set(name, { fields: { ...fields }, measures: {}, builtin: true, childrenOf: [] })
    v.groups.set(name, new Map())
  }
  for (const [name, rt] of entries(get(v.d, 'record_types'))) {
    const fields: Record<string, FieldDef> = { ...ENGINE_FIELDS }
    for (const [k, f] of entries(get(rt, 'fields'))) fields[k] = obj(f)
    const parent = get(rt, 'parent')
    if (truthy(parent)) fields['parent'] = { type: 'link', to: parent ?? null }
    v.rts.set(name, { fields, measures: obj(get(rt, 'measures')), builtin: false, childrenOf: [] })
    const groups = new Map<string, Group>()
    for (const [g, gd] of entries(get(rt, 'field_groups'))) {
      groups.set(g, {
        items: optionIds(v, get(gd, 'repeat_over')),
        fields: obj(get(gd, 'fields')),
        over: get(gd, 'repeat_over'),
      })
    }
    v.groups.set(name, groups)
  }
  addWorkflowFields(v)
  for (const [name, rt] of entries(get(v.d, 'record_types'))) {
    const parent = get(rt, 'parent')
    const model = isString(parent) ? v.rts.get(parent) : undefined
    if (model !== undefined) model.childrenOf.push(name)
  }
}

function declaredFields(v: State, rt: string): JsonObject {
  return obj(get(obj(get(v.d, 'record_types'))[rt], 'fields'))
}

function addWorkflowFields(v: State): void {
  for (const [wid, wf] of Object.entries(v.workflows)) {
    const rt = str(get(wf, 'record_type'))
    const model = rt === undefined ? undefined : v.rts.get(rt)
    if (rt === undefined || model === undefined) continue
    const sf = get(wf, 'state_field')
    checkEngineNames(v, wid, str(sf), str(get(get(wf, 'held_by'), 'field')))
    if (truthy(sf) && isString(sf)) {
      if (has(declaredFields(v, rt), sf)) {
        err(
          v,
          `workflows.${wid}.state_field`,
          'engine_state_field_declared',
          `'${sf}' is engine-managed and must not be declared in record_types.${rt}.fields`,
        )
      }
      model.fields[sf] = { type: '_state', values: stateValues(wf), workflow: wid }
    }
    const hb = get(wf, 'held_by')
    const hbField = get(hb, 'field')
    if (truthy(hb) && truthy(hbField) && isString(hbField)) {
      if (has(declaredFields(v, rt), hbField)) {
        err(
          v,
          `workflows.${wid}.held_by`,
          'engine_holder_field_declared',
          `'${hbField}' is engine-managed and must not be declared in record_types.${rt}.fields`,
        )
      }
      model.fields[hbField] = { type: 'choice', options: get(hb, 'options') ?? null, _engine: true }
    }
    if ((get(wf, 'kind') ?? 'inspection') === 'inspection') addActorFields(v, wid, wf, rt, model)
  }
}

/** A state or held_by field named like a field that is always returned could not be hidden from any role. */
function checkEngineNames(
  v: State,
  wid: string,
  state: string | undefined,
  holder: string | undefined,
): void {
  const w = `workflows.${wid}`
  if (state !== undefined && RESERVED_NAMES.has(state)) {
    const message = `'${state}' is a name of the engine and cannot be the state_field`
    err(v, `${w}.state_field`, 'reserved_field_name', message)
  }
  if (holder === undefined) return
  if (RESERVED_NAMES.has(holder)) {
    const message = `'${holder}' is a name of the engine and cannot be the held_by field`
    err(v, `${w}.held_by`, 'reserved_field_name', message)
  } else if (holder === state) {
    const message = `'${holder}' is also the state_field of the workflow`
    err(v, `${w}.held_by`, 'engine_holder_is_state_field', message)
  }
}

function stateValues(wf: JsonValue): JsonValue[] {
  if (get(wf, 'kind') === 'status') {
    const vals = arr(get(wf, 'states')).map((s) => (isString(s) ? s : (get(s, 'id') ?? null)))
    return [...new Set(vals)]
  }
  const vals: JsonValue[] = [null]
  for (const s of arr(get(wf, 'steps'))) {
    for (const st of ['pending', 'approved', 'rejected']) vals.push(`${pyStr(get(s, 'id'))}:${st}`)
  }
  return [...new Set(vals)]
}

/** Decision 0003 §6: per inspection step the engine adds read-only <step>_submitted_by/_at and, when the step
 * has approvers, <step>_approved_by/_at, derived from step events. */
function addActorFields(
  v: State,
  wid: string,
  wf: JsonValue,
  rt: string,
  model: RecordModel,
): void {
  const declared = declaredFields(v, rt)
  for (const [name, ftype] of actorFields(wf)) {
    if (has(declared, name)) {
      err(
        v,
        `record_types.${rt}.fields.${name}`,
        'engine_actor_field_declared',
        `'${name}' is an engine actor field of workflow '${wid}' and must not be declared`,
      )
    }
    model.fields[name] = { type: ftype, _engine_actor: true, workflow: wid }
  }
}
