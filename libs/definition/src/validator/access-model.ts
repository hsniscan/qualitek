/**
 * What the access layer (libs/engine/src/access, decision 0014 §5) asks about the fields of a definition: every field
 * a role's list can name, engine fields included, and which of them a role's lists hide or keep from writing. The
 * list rules are the validator's own (role-fields.ts, visibility.ts); nothing here decides them a second time.
 */
import { entries, get, has, isObject, isString, strings } from '../json/value.ts'
import type { JsonObject, Maybe } from '../json/value.ts'
import { holdsOf } from './holds.ts'
import type { Holds } from './holds.ts'
import { createState, ENGINE_FIELDS, innerFields, recordTypeDef } from './model.ts'
import { GROUP_ITEM, quietResolve } from './resolve.ts'
import {
  blockingList,
  DERIVED_TYPES,
  hidingList,
  pathProblem,
  requiredPaths,
} from './role-fields.ts'
import type { RequiredPath } from './role-fields.ts'
import { valueDef } from './rollups.ts'
import type { FieldDef, State } from './state.ts'
import { visibilityOf } from './visibility.ts'
import type { VisibilityDependencies } from './visibility.ts'

export interface AccessField {
  /** As in a role's list: field, group, group.field, link.extra_field, table.column. */
  readonly path: string
  /** 'link' also for a rollup whose value is a link. */
  readonly kind: 'value' | 'group' | 'link' | 'table'
  /** Written by the engine, never by a person: derived values, numbers, state, step and record fields. */
  readonly engineWritten: boolean
  /**
   * Of a rollup whose value may also be uploaded (`importable`, decision 0034 §5): the field it is gathered from, whose
   * kind of value stands in the record itself; undefined for every other field.
   */
  readonly loaded: JsonObject | undefined
  /** The module of the field itself; undefined for a group, whose fields have their own. */
  readonly module: string | undefined
  /** The roles that may write the field; undefined when any may. An unreadable list lets nobody write. */
  readonly editableBy: readonly string[] | undefined
  /**
   * Of a field that says who submitted or approved a step, when, or who holds the record now: the state field of its
   * workflow, whose value it gives away.
   */
  readonly stateField: string | undefined
  /** Record type a link points to. */
  readonly to: string | undefined
  /** Of a link: its places are numbered, and an empty one stays empty. */
  readonly slots: boolean
  /** Type of the value: that of the field a rollup keeps a value of, '_state' for a state; undefined for a group. */
  readonly type: string | undefined
  /** The option list its value is one of, also when the value is kept or worked out from other records. */
  readonly options: string | undefined
  readonly unit: string | undefined
  /** The value is the id of a person or of a party, also when it is worked out from one (holds.ts). */
  readonly holds: Holds | undefined
  /** Items of a group. */
  readonly items: ReadonlySet<string>
  /** Fields of a group, extra fields of a link, columns of a table; the parts of a part carry its path. */
  readonly inner: ReadonlyMap<string, AccessField>
}

export interface AccessRecordType {
  readonly module: string | undefined
  readonly key: readonly string[]
  readonly partyField: string | undefined
  readonly secondField: string | undefined
  readonly fields: ReadonlyMap<string, AccessField>
  /** Fields that must have a value and get none by themselves. */
  readonly required: readonly RequiredPath[]
}

/** One field a view path reads. */
export interface AccessStep {
  readonly type: string
  /** As in a role's list. */
  readonly path: string
  /** The item whose value is asked ('k1.result'); null for a field outside a group. */
  readonly item: string | null
  /** The place asked in a link to many ('crew[0]', from 0); null: every linked record. */
  readonly index: number | null
}

export interface AccessModel {
  readonly recordTypes: ReadonlyMap<string, AccessRecordType>
  readonly dependencies: VisibilityDependencies
  /** Whether `path` names a field in the form of a role's list. */
  readonly knows: (recordType: string, path: string) => boolean
  /** Whether a list of the role itself hides `path`; hiding that spreads is worked out from `dependencies`. */
  readonly hides: (role: Maybe, recordType: string, path: string) => boolean
  /** Whether a list of the role keeps it from writing `path`. */
  readonly blocks: (role: Maybe, recordType: string, path: string) => boolean
  /**
   * The fields a view path reads one after the other ('iso.revision', 'rt.result', 'welders[0].name'), or undefined
   * when it does not resolve. Links are followed forwards only.
   */
  readonly steps: (recordType: string, path: string) => readonly AccessStep[] | undefined
}

const NO_FIELDS: ReadonlyMap<string, AccessField> = new Map()
const NO_ITEMS: ReadonlySet<string> = new Set()

interface Place {
  readonly rt: string
  readonly path: string
  readonly module: string | undefined
  readonly engineWritten: boolean
}

const text = (v: Maybe): string | undefined => (isString(v) ? v : undefined)

function kindOf(value: Maybe): AccessField['kind'] {
  const type = get(value, 'type')
  return type === 'link' || type === 'table' ? type : 'value'
}

function stateFieldOf(v: State, { rt, path }: Place, f: FieldDef): string | undefined {
  const holds = (workflow: Maybe): boolean =>
    get(workflow, 'record_type') === rt && get(get(workflow, 'held_by'), 'field') === path
  const workflow =
    get(f, '_engine_actor') === true
      ? get(v.workflows, text(get(f, 'workflow')) ?? '')
      : Object.values(v.workflows).find(holds)
  return text(get(workflow, 'state_field'))
}

function fieldOf(v: State, place: Place, f: FieldDef): AccessField {
  const value = valueDef(v, place.rt, f)
  const kind = kindOf(value ?? undefined)
  const module = text(get(f, 'module')) ?? place.module
  const loaded = get(f, 'type') === 'rollup' && get(f, 'importable') === true && isObject(value)
  const type = text(get(value ?? undefined, 'type'))
  // a part of a part cannot be named on its own: it follows the part it is in
  const pathOf = (name: string): string =>
    place.path.includes('.') ? place.path : `${place.path}.${name}`
  const inner = entries(innerFields(f)).map(([name, part]) => {
    const at = { rt: place.rt, path: pathOf(name), module, engineWritten: false }
    return [name, fieldOf(v, at, isObject(part) ? part : {})] as const
  })
  return {
    path: place.path,
    kind,
    engineWritten: place.engineWritten || DERIVED_TYPES.includes(text(get(f, 'type')) ?? ''),
    loaded: loaded ? value : undefined,
    module,
    editableBy: has(f, 'editable_by') ? strings(get(f, 'editable_by')) : undefined,
    stateField: stateFieldOf(v, place, f),
    to: kind === 'link' ? text(get(value ?? undefined, 'to')) : undefined,
    slots: get(f, 'type') === 'link' && get(f, 'slots') === true,
    // a number another program gave does not follow the pattern of this one
    type: loaded && type === 'sequence' ? 'text' : type,
    options: text(get(f, 'options')) ?? text(get(value ?? undefined, 'options')),
    unit: text(get(f, 'unit')) ?? text(get(value ?? undefined, 'unit')),
    holds: holdsOf(v, place.rt, f),
    items: NO_ITEMS,
    inner: inner.length > 0 ? new Map(inner) : NO_FIELDS,
  }
}

function isEngineField(name: string, f: FieldDef): boolean {
  if (Object.hasOwn(ENGINE_FIELDS, name)) return true
  return get(f, 'type') === '_state' || get(f, '_engine') === true || has(f, '_engine_actor')
}

function recordTypeOf(v: State, rt: string): AccessRecordType {
  const rtDef = recordTypeDef(v, rt)
  const module = text(get(rtDef, 'module'))
  const plain = Object.entries(v.rts.get(rt)?.fields ?? {}).map(([name, f]) => {
    const at = { rt, path: name, module, engineWritten: isEngineField(name, f) }
    return [name, fieldOf(v, at, f)] as const
  })
  const groups = [...(v.groups.get(rt) ?? [])].map(([id, group]) => {
    const inner = entries(group.fields).map(([name, f]) => {
      const at = { rt, path: `${id}.${name}`, module, engineWritten: false }
      return [name, fieldOf(v, at, isObject(f) ? f : {})] as const
    })
    const field: AccessField = {
      path: id,
      kind: 'group',
      engineWritten: false,
      loaded: undefined,
      module: undefined,
      editableBy: undefined,
      stateField: undefined,
      to: undefined,
      slots: false,
      type: undefined,
      options: undefined,
      unit: undefined,
      holds: undefined,
      items: group.items,
      inner: new Map(inner),
    }
    return [id, field] as const
  })
  return {
    module,
    key: strings(get(rtDef, 'key')),
    partyField: text(get(rtDef, 'party_field')),
    secondField: text(get(get(rtDef, 'party_access'), 'field')),
    fields: new Map([...groups, ...plain]),
    required: requiredPaths(rtDef),
  }
}

/** The '[n]' of a segment. */
function indexOf(segment: string): number | null {
  const digits = /\[(\d+)\]$/u.exec(segment)?.[1]
  return digits === undefined ? null : Number(digits)
}

function stepsOf(v: State, rt: string, path: string): readonly AccessStep[] | undefined {
  const segments = path.split('.')
  // stands for "the item at hand" inside a rollup; a path that is asked must name one
  if (segments.includes(GROUP_ITEM)) return undefined
  const steps: AccessStep[] = []
  for (let n = 1; n <= segments.length; n++) {
    const prefix = segments.slice(0, n).join('.')
    const r = quietResolve(v, rt, prefix, { allowReverse: false })
    if (r === undefined || r.fdef === null || r.key === null) {
      // the item of a group resolves only together with the field after it
      if (n === segments.length) return undefined
      continue
    }
    const last = steps.at(-1)
    // the label of a choice or state is read from the same field; a link read again is another record
    const again = last?.type === r.owner && last.path === r.key && get(r.fdef, 'type') !== 'link'
    if (again) continue
    const item = r.key.includes('.') ? (segments[n - 2] ?? null) : null
    steps.push({ type: r.owner, path: r.key, item, index: indexOf(segments[n - 1] ?? '') })
  }
  return steps
}

/** The model of a definition that has passed validateDefinition. */
export function accessModel(definition: JsonObject): AccessModel {
  const v = createState(definition)
  const types = entries(get(definition, 'record_types')).map(([rt]) => rt)
  return {
    recordTypes: new Map(types.map((rt) => [rt, recordTypeOf(v, rt)])),
    dependencies: visibilityOf(v),
    knows: (rt, path) => v.rts.has(rt) && pathProblem(v, rt, path) === undefined,
    hides: (role, rt, path) => hidingList(role, rt, recordTypeDef(v, rt), path) !== undefined,
    blocks: (role, rt, path) => blockingList(role, rt, recordTypeDef(v, rt), path) !== undefined,
    steps: (rt, path) => stepsOf(v, rt, path),
  }
}
