// Made-up changes one after the other, drawn from a fixed seed: whatever is accepted can be taken back, the result is
// valid, and in what a manager may do no role ends up with anything he does not have, today or once a field is added
// anywhere (decision 0014 §12).
import { adminRoleKeys, applyPatch, validateDefinition } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { expect, it } from 'vitest'
import {
  compileAccess,
  effectiveAccess,
  isRestrictedRole,
  planRoleChange,
  RECORD_ACTIONS,
  rolePlaces,
} from '../../src/index.ts'
import type { Access, AccessPerson, RoleChange } from '../../src/index.ts'
import { change as edit } from '../support.ts'
import {
  CHIEF,
  bothWays,
  grantsOf,
  manager,
  names,
  OWNER,
  roleOf,
  ROLES_DEFINITION,
} from './support.ts'

const RUNS = 10
const STEPS = 14
const TYPES = ['job', 'call', 'sheet', 'person', 'doc', 'spot', 'proof', 'card']
const PATHS = ['note', 'cost', 'done', 'crew', 'crew.hours', 'readings', 'readings.value', 'checks']
/** A container and all its parts of today say the same today and something else tomorrow. */
const PARTS: Readonly<Record<string, readonly string[]>> = {
  crew: ['crew.hours', 'crew.remark'],
  readings: ['readings.point', 'readings.value'],
  checks: ['checks.result', 'checks.reason', 'checks.sheet_no', 'checks.by'],
}
const EDITABLE = {
  job: ['fee', 'frozen', 'crew.hours', 'readings.point', 'checks.reason'],
  doc: ['title'],
}

/** The same numbers in every run, between 0 and 1. */
let state = 7
const next = (): number => {
  state = (state * 1103515245 + 12345) & 0x7fffffff
  return state / 0x7fffffff
}
const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T
const some = <T>(from: readonly T[], share: number): T[] => from.filter(() => next() < share)

function grants(d: JsonObject, role: string): object {
  const list = (share: number): object => {
    const paths = some(PATHS, share).flatMap((p) => (next() < 0.5 ? (PARTS[p] ?? [p]) : [p]))
    return { job: [...new Set(paths)] }
  }
  const records = Object.fromEntries(
    some(TYPES, 0.5).map((type) => {
      const actions = some(RECORD_ACTIONS.slice(1), 0.3)
      return [type, ['read', ...actions.filter((a) => a !== 'assign' || type === 'job')]]
    }),
  )
  const drawn = {
    party_scope: pick(['own', 'assigned', 'all', 'all']),
    modules: some(['jobs', 'papers', 'site'], 0.7),
    records,
    hidden_fields: next() < 0.6 ? list(0.3) : undefined,
    readonly_fields: next() < 0.4 ? list(0.3) : undefined,
    visible_fields: next() < 0.2 ? list(0.6) : undefined,
    definition: pick(['none', 'none', 'view', 'edit']),
    ai_spend: next() < 0.1,
    manage_users: next() < 0.1,
  }
  // one thing at a time as well: a change of everything is mostly refused
  const keys = next() < 0.5 ? Object.keys(drawn) : some(Object.keys(drawn), 0.2)
  const more = Object.fromEntries(Object.entries(drawn).filter(([key]) => keys.includes(key)))
  return grantsOf(role, more, d)
}

/** Some of what the chief can give. */
function modest(d: JsonObject): object {
  const { modules, records, hidden_fields } = CHIEF
  const kept = Object.entries(records).map(
    ([type, actions]) => [type, ['read', ...some(actions.slice(1), 0.7)]] as const,
  )
  return grantsOf(
    'chief',
    {
      modules: some(modules, 0.8),
      records: Object.fromEntries(some(kept, 0.7)),
      hidden_fields: { job: [...hidden_fields.job, ...some(['done'], 0.3)] },
      definition: pick(['none', 'view']),
      ai_spend: false,
      manage_users: false,
    },
    d,
  )
}

const editable = (): object => ({
  editable_fields: { job: some(EDITABLE.job, 0.3), doc: some(EDITABLE.doc, 0.3) },
})

function draw(d: JsonObject, n: number): RoleChange {
  const roles = Object.keys(d['roles'] as object)
  const role = pick(roles)
  const label = names(`Role ${String(n)}`)
  const change = pick([
    {
      kind: 'create',
      label,
      party_kind: 'any',
      grants: grants(d, role),
      ...(next() < 0.3 ? editable() : {}),
    },
    { kind: 'create', label, party_kind: 'any', grants: modest(d) },
    { kind: 'copy', from: role, label },
    { kind: 'rename', role, label: next() < 0.2 ? roleOf(d, pick(roles))['label'] : label },
    { kind: 'grants', role, grants: grants(d, role), ...(next() < 0.3 ? editable() : {}) },
    { kind: 'grants', role, grants: grants(d, role) },
    { kind: 'grants', role, grants: modest(d) },
    { kind: 'remove', role },
  ])
  return change as RoleChange
}

/**
 * Everything a role lets its holder do on the records of everybody, asked of the access layer and not of the code under
 * test. Of a narrow role nothing is on every record.
 */
function can(access: Access): string[] {
  const rights = TYPES.flatMap((type) =>
    RECORD_ACTIONS.flatMap((action) => {
      const permits = access.record(type, action)?.permits ?? []
      return permits.flatMap(({ reach, visible, writable }) => {
        const paths = ['read', 'export'].includes(action) ? visible : writable
        const where = reach === 'all' ? 'all' : 'some'
        return [
          `${where} ${type} ${action}`,
          ...[...paths].map((p) => `${where} ${type} ${action} ${p}`),
        ]
      })
    }),
  )
  return [...new Set(rights)]
}
const alone = (role: string): AccessPerson => ({ ...manager(role), people: null })

/** What the roles of the definition can do now that they could not, and the manager cannot either. */
function gainedBeyond(before: JsonObject, after: JsonObject, by: AccessPerson): string[] {
  const [was, is] = [compileAccess(before), compileAccess(after)]
  const his = new Set(can(effectiveAccess(was, by)))
  return Object.keys(after['roles'] as object).flatMap((role) => {
    const had = new Set(can(effectiveAccess(was, alone(role))))
    const listed = (d: JsonObject, id: string): string[] =>
      rolePlaces(d).flatMap(({ at, roles }) => (roles.includes(id) ? [at] : []))
    const hisLists = by.roleKeys.flatMap((id) => listed(before, id))
    const lists = listed(after, role).filter(
      (at) => !listed(before, role).includes(at) && !hisLists.includes(at),
    )
    return [
      ...can(effectiveAccess(is, alone(role)))
        .filter((right) => !had.has(right) && !had.has(right.replace(/^some/u, 'all')))
        .filter((right) => !his.has(right.replace(/^some/u, 'all'))),
      ...lists,
    ].map((right) => `${role}: ${right}`)
  })
}

/** The definition with one more field in every type, group, table and link. */
function grown(d: JsonObject): JsonObject {
  const more = (...at: string[]): FixtureOp => ({
    at: ['record_types', ...at, 'added'],
    set: { type: 'text', label: names('added') },
  })
  const parts = (type: string, name: string, field: object): FixtureOp[] =>
    ['through', 'columns']
      .filter((key) => key in field)
      .map((key) => more(type, 'fields', name, key))
  const types = Object.entries(d['record_types'] as Record<string, Record<string, object>>)
  return edit(
    d,
    ...types.flatMap(([type, { fields = {}, field_groups = {} }]) => [
      more(type, 'fields'),
      ...Object.entries(fields).flatMap(([name, field]) => parts(type, name, field as object)),
      ...Object.keys(field_groups).map((group) => more(type, 'field_groups', group, 'fields')),
    ]),
  )
}

/** In every other run the chief sees and writes something else. */
function startOf(run: number): JsonObject {
  if (run % 2 === 0) return ROLES_DEFINITION
  for (;;) {
    const drawn = grants(ROLES_DEFINITION, 'viewer') as Record<string, unknown>
    const lists = ['hidden_fields', 'readonly_fields', 'visible_fields'].map((name) => [
      name,
      drawn[name],
    ])
    const plan = planRoleChange(
      ROLES_DEFINITION,
      {
        kind: 'grants',
        role: 'chief',
        grants: grantsOf('chief', Object.fromEntries(lists) as object),
      },
      { person: OWNER, newRole: '' },
    )
    if (plan.ok) return plan.definition
  }
}

it('any change can be taken back, and gives nobody more than the manager has', () => {
  const seen = new Map<string, number>()
  let made = 0
  for (let run = 0; run < RUNS; run++) {
    const start = startOf(run)
    let now = start
    const inverses: JsonObject[] = []
    const back: unknown[] = []
    for (let step = 0; step < STEPS; step++) {
      const by = pick([OWNER, manager('chief'), manager('chief'), manager('chief', 'viewer')])
      const change = draw(now, ++made)
      const plan = planRoleChange(now, change, { person: by, newRole: `role_${String(made)}` })
      const outcome = `${change.kind} ${by === OWNER ? 'owner' : 'manager'} ${plan.ok ? 'ok' : plan.code}`
      seen.set(outcome, (seen.get(outcome) ?? 0) + 1)
      if (!plan.ok) continue
      bothWays(now, plan)
      if (by !== OWNER) {
        expect(gainedBeyond(now, plan.definition, by)).toEqual([])
        expect(gainedBeyond(grown(now), grown(plan.definition), by)).toEqual([])
        const powers = Object.entries(plan.definition['roles'] as JsonObject).filter(
          ([id, role]) =>
            isRestrictedRole(role) && JSON.stringify(role) !== JSON.stringify(roleOf(now, id)),
        )
        expect(powers).toEqual([])
      }
      expect(adminRoleKeys(plan.definition).length).toBeGreaterThan(0)
      inverses.push(now)
      back.push(plan.inverse)
      now = plan.definition
    }
    expect(validateDefinition(now).filter(({ kind }) => kind !== 'info')).toEqual([])
    // all the way back
    for (const [i, inverse] of [...back.entries()].reverse()) {
      const undone = applyPatch(now, inverse)
      if (!undone.ok) throw new Error('cannot be taken back')
      expect(undone.definition).toEqual(inverses[i])
      now = undone.definition
    }
    expect(now).toEqual(start)
  }
  // the draw reached every intent both ways, and the refusals that matter
  const reached = [...seen.keys()]
  for (const kind of ['create', 'copy', 'rename', 'grants', 'remove'])
    for (const by of ['owner', 'manager']) expect(reached).toContain(`${kind} ${by} ok`)
  for (const code of ['role_escalation', 'role_rejected', 'role_has_duty', 'role_name_taken'])
    expect(reached.some((outcome) => outcome.endsWith(code))).toBe(true)
}, 60_000)
