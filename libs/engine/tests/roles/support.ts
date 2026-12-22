/**
 * The made-up definition of the role change tests: that of the access tests with roles in every kind of list. `root` and
 * `chief` manage roles; the chief sees and does less than everything, so that there is something he cannot give.
 */
import { applyPatch, validateDefinition } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import { expect } from 'vitest'
import { planRoleChange } from '../../src/index.ts'
import type {
  AccessPerson,
  Refused,
  Right,
  RoleChange,
  RoleGrants,
  RolePlan,
  RoleRefusalCode,
} from '../../src/index.ts'
import { change, DEFINITION, person, role } from '../support.ts'

const label = { tr: 'x', en: 'x' }
const user = (roles: readonly string[]): object => ({ type: 'user', label, roles })
const field = (type: string, name: string, ...rest: string[]): string[] => [
  'record_types',
  type,
  'fields',
  name,
  ...rest,
]
const IN_GROUP = ['record_types', 'job', 'field_groups', 'checks', 'fields', 'reason']
const JOB_FLOW = ['workflows', 'job_flow']
const CALL_FLOW = ['workflows', 'call_flow']
const named = (en: string, more: object): object =>
  role({ label: { tr: `${en} (tr)`, en }, ...more })
const ALL = ['read', 'create', 'update', 'delete', 'export', 'import']

export const CHIEF = {
  modules: ['jobs', 'papers'],
  records: {
    job: ['read', 'create', 'update'],
    call: ALL,
    sheet: ALL,
    person: ALL,
    doc: ['read', 'create', 'update', 'export'],
    // without its module: the chief sees no more of it than its key
    spot: ['read'],
  },
  hidden_fields: { job: ['cost', 'crew.hours'] },
  readonly_fields: { job: ['note', 'readings.value'] },
  definition: 'edit',
  ai_spend: true,
  manage_users: true,
}

export const ROLES_DEFINITION = change(
  DEFINITION,
  // the access tests write every label as 'x'; two roles may not look the same
  ...['boss', 'sub', 'lab', 'checker', 'viewer', 'linker', 'maker', 'auditor'].map((id) => ({
    at: ['roles', id, 'label'],
    set: { tr: `${id} (tr)`, en: id },
  })),
  {
    at: ['roles', 'root'],
    set: named('root', {
      records: Object.fromEntries(
        Object.keys(DEFINITION['record_types'] as object).map((type) => [type, ALL]),
      ),
      definition: 'edit',
      ai_spend: true,
      manage_users: true,
    }),
  },
  { at: ['roles', 'chief'], set: named('chief', { party_kind: 'main_contractor', ...CHIEF }) },
  {
    at: ['roles', 'clerk'],
    set: named('clerk', {
      package: 'base',
      description: { tr: 'Açar', en: 'Opens' },
      records: {
        job: ['read', 'create', 'update', 'export'],
        call: ['read'],
        person: ['read'],
        doc: ['read', 'update'],
        spot: ['read', 'create'],
      },
      manage_users: false,
    }),
  },
  // can be removed: it is alone in no list but one of who is told
  { at: ['roles', 'helper'], set: named('helper', { records: { job: ['read', 'update'] } }) },
  { at: field('job', 'fee', 'editable_by'), set: ['boss', 'clerk'] },
  { at: field('doc', 'title', 'editable_by'), set: ['chief', 'clerk'] },
  { at: field('job', 'crew', 'through', 'hours', 'editable_by'), set: ['clerk', 'helper'] },
  { at: field('job', 'readings', 'columns', 'point', 'editable_by'), set: ['clerk', 'chief'] },
  { at: [...IN_GROUP, 'editable_by'], set: ['clerk', 'helper'] },
  { at: field('job', 'looked_by'), set: user(['clerk', 'chief']) },
  { at: field('job', 'signed_by'), set: user(['clerk']) },
  {
    at: [...JOB_FLOW, 'steps'],
    append: {
      id: 'close',
      label,
      submit_roles: ['clerk', 'helper'],
      approve_roles: ['boss', 'helper'],
      points: { checker: 'witness' },
    },
  },
  { at: [...JOB_FLOW, 'revoke_roles'], set: ['boss', 'helper'] },
  {
    at: [...CALL_FLOW, 'states'],
    set: [
      'open',
      { id: 'closed', label, submit_roles: ['clerk', 'boss'], approve_roles: ['boss'] },
    ],
  },
  {
    at: [...CALL_FLOW, 'transitions'],
    set: [
      { from: 'open', to: 'closed', roles: ['clerk', 'boss'] },
      { from: 'closed', to: 'open', roles: ['boss'] },
    ],
  },
  {
    at: ['workflows', 'inspection_plans'],
    set: [
      {
        module: 'jobs',
        workflow: 'job_flow',
        when: { field: 'done', is: true },
        steps: { open: { points: { checker: 'hold', lab: 'review' } } },
      },
    ],
  },
  {
    at: ['rules'],
    append: {
      id: 'late_job',
      module: 'jobs',
      label,
      on: ['schedule'],
      record_type: 'job',
      when: { field: 'done', is: false },
      do: [{ notify: { to: ['helper'], message: label } }],
    },
  },
  {
    at: ['schedules'],
    append: { id: 'daily', module: 'jobs', label, at: '07:00', do: { rule: 'late_job' } },
  },
  {
    at: ['project', 'lists', 'told'],
    set: { module: 'jobs', label, roles: ['clerk', 'helper'] },
  },
)

export const VALID = validateDefinition(ROLES_DEFINITION).filter(({ kind }) => kind !== 'info')

export const NEW = 'role_0123456789ab'
export const OWNER = person([], {
  accountOwner: true,
  isMember: false,
  partyId: null,
  people: 'owner',
})
export const manager = (...roles: string[]): AccessPerson =>
  person(roles.length > 0 ? roles : ['chief'], { people: 'manager' })

export const plan = (
  asked: RoleChange,
  by: AccessPerson = OWNER,
  from: JsonObject = ROLES_DEFINITION,
): RolePlan | Refused => planRoleChange(from, asked, { person: by, newRole: NEW })

/** The plan, after both patches were tried with the applier of decision 0006. */
export function accepted(
  asked: RoleChange,
  by: AccessPerson = OWNER,
  from: JsonObject = ROLES_DEFINITION,
): RolePlan {
  const made = plan(asked, by, from)
  if (!made.ok) throw new Error(`refused: ${JSON.stringify(made)}`)
  bothWays(from, made)
  return made
}

/** As a jsonb column gives it back: shorter keys first, keys of one length by their bytes. */
export function stored<T extends JsonValue>(value: T): T {
  if (Array.isArray(value)) return value.map(stored) as unknown as T
  if (typeof value !== 'object' || value === null) return value
  const keys = Object.keys(value).sort((a, b) => a.length - b.length || (a < b ? -1 : 1))
  return Object.fromEntries(keys.map((k) => [k, stored((value as JsonObject)[k] ?? null)])) as T
}
const text = (value: JsonObject): string => JSON.stringify(stored(value))

/** Both patches, on the documents as the database gives them back. */
export function bothWays(from: JsonObject, { patch, inverse, definition }: RolePlan): void {
  const there = applyPatch(stored(from), patch)
  expect(there.ok && text(there.definition)).toBe(text(definition))
  const back = applyPatch(stored(definition), inverse)
  expect(back.ok && text(back.definition)).toBe(text(from))
}

type RefusalOf<C extends RoleRefusalCode> = Extract<Refused, { code: C }>

export function refusal<C extends RoleRefusalCode>(
  code: C,
  asked: RoleChange,
  by: AccessPerson = OWNER,
  from: JsonObject = ROLES_DEFINITION,
): RefusalOf<C> {
  const made = plan(asked, by, from)
  expect(made.ok ? 'accepted' : made.code).toBe(code)
  return made as RefusalOf<C>
}

export const at = (definition: JsonObject, path: string): JsonValue | undefined =>
  path
    .split('/')
    .reduce<JsonValue | undefined>(
      (node, key) =>
        Array.isArray(node)
          ? (node as JsonValue[]).find((x, i) => get(x, 'id') === key || String(i) === key)
          : get(node, key),
      definition,
    )

export const roleOf = (definition: JsonObject, id: string): JsonObject =>
  at(definition, `roles/${id}`) as JsonObject

const NOT_GRANTS = ['label', 'description', 'package', 'party_kind']
/** What the role of the definition gives, with changes. */
export const grantsOf = (id: string, more: object = {}, from = ROLES_DEFINITION): RoleGrants =>
  Object.fromEntries(
    Object.entries<unknown>({ ...roleOf(from, id), ...more }).filter(
      ([key, value]) => !NOT_GRANTS.includes(key) && value !== undefined,
    ),
  ) as unknown as RoleGrants

export const grants = (id: string, more: object, editable?: object): RoleChange =>
  ({
    kind: 'grants',
    role: id,
    grants: grantsOf(id, more),
    ...(editable === undefined ? {} : { editable_fields: editable }),
  }) as RoleChange

/** A right in one line: 'field job update note'. */
export const line = (right: Right): string => Object.values(right).map(String).join(' ')
export const lines = (rights: readonly Right[]): string[] => rights.map(line).sort()
export const names = (en: string): { tr: string; en: string } => ({ tr: `${en} (tr)`, en })
