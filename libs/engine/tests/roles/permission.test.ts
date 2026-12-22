// Who may make which change (decision 0014 §12). The chief manages roles but does not see and do everything; each way of
// giving more than he has is tried forwards, and by taking a change of the owner back.
import type { JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { checkRoleRights, planRoleRevert } from '../../src/index.ts'
import type { AccessPerson, RoleChange } from '../../src/index.ts'
import { change as edit, person } from '../support.ts'
import {
  accepted,
  bothWays,
  grants,
  grantsOf,
  lines,
  manager,
  names,
  NEW,
  OWNER,
  refusal,
  roleOf,
  ROLES_DEFINITION,
} from './support.ts'

const CHIEF = manager('chief')
const RIGHTS = roleOf(ROLES_DEFINITION, 'helper')['records'] as object
const HELPER_WITH = (more: object, editable?: object): RoleChange =>
  grants('helper', more, editable)

const rename = (role: string): RoleChange => ({ kind: 'rename', role, label: names('Other') })
const remove = (role: string, move_to?: string): RoleChange => ({
  kind: 'remove',
  role,
  ...(move_to === undefined ? {} : { move_to }),
})

describe('who manages roles', () => {
  it.each<[string, AccessPerson]>([
    ['nobody', person([])],
    ['a role that reads', person(['viewer'])],
    ['a role that edits the definition but no users', person(['boss'])],
    ['an ended membership', person(['root'], { isMember: false })],
    ['a role that is not there', person(['nobody'])],
  ])('not %s', (_name, by) => {
    for (const change of [rename('viewer'), remove('helper'), rename('nobody')])
      refusal('forbidden', change, by)
  })

  it('not two roles that have half of it each', () => {
    const halves = edit(
      ROLES_DEFINITION,
      { at: ['roles', 'viewer', 'manage_users'], set: true },
      { at: ['roles', 'linker', 'definition'], set: 'edit' },
    )
    refusal('forbidden', rename('helper'), person(['viewer', 'linker']), halves)
  })

  it('not a role that needs the party the person has not', () => {
    const client = edit(ROLES_DEFINITION, { at: ['roles', 'chief', 'party_kind'], set: 'client' })
    refusal('forbidden', rename('helper'), person(['chief'], { partyId: null }), client)
    accepted(rename('helper'), person(['chief']), client)
  })

  it('the account owner without any role, and a manager', () => {
    accepted(rename('helper'), OWNER)
    accepted(rename('helper'), CHIEF)
  })
})

describe('what a manager does not touch', () => {
  it.each(['boss', 'root'])('a role with power: %s', (role) => {
    for (const change of [rename(role), remove(role), grants(role, {})])
      expect(refusal('role_escalation', change, CHIEF)).toMatchObject({
        role,
        reason: 'restricted_role',
      })
    accepted(rename(role), OWNER)
  })

  it('a role he holds, though it has no power', () => {
    const both = manager('chief', 'helper')
    for (const change of [rename('helper'), remove('helper'), grants('helper', {})])
      expect(refusal('role_escalation', change, both)).toMatchObject({
        role: 'helper',
        reason: 'own_role',
      })
    // also one that gives him nothing now
    const narrow = person(['chief', 'sub'], { partyId: null })
    expect(refusal('role_escalation', rename('sub'), narrow).reason).toBe('own_role')
  })

  it('and he gives no role power', () => {
    for (const more of [{ definition: 'edit' }, { ai_spend: true }, { manage_users: true }]) {
      const told = refusal('role_escalation', HELPER_WITH(more), CHIEF)
      expect(told).toMatchObject({ role: 'helper', reason: 'restricted_role' })
      const made = { ...grantsOf('helper'), ...more }
      const create = { kind: 'create', label: names('n'), party_kind: 'any', grants: made }
      expect(refusal('role_escalation', create as RoleChange, CHIEF).role).toBe(NEW)
    }
    accepted(HELPER_WITH({ definition: 'view' }), CHIEF)
  })

  it('nor moves people to a role with power', () => {
    expect(refusal('role_not_allowed', remove('helper', 'boss'), CHIEF).role).toBe('boss')
    accepted(remove('helper', 'viewer'), CHIEF)
    accepted(remove('helper', 'boss'), OWNER)
  })
})

describe('what a manager cannot give', () => {
  // the helper starts with nothing the chief has not
  const START = accepted(
    HELPER_WITH(
      {
        modules: ['jobs', 'papers'],
        hidden_fields: { job: ['cost', 'crew.hours'] },
        readonly_fields: { job: ['note', 'readings.value'] },
      },
      { job: [] },
    ),
    OWNER,
    edit(ROLES_DEFINITION, {
      // so that its place in the lists does not matter
      at: ['record_types', 'job', 'field_groups', 'checks', 'fields', 'reason', 'editable_by'],
      set: ['clerk', 'helper'],
    }),
  ).definition

  const from = (more: object, editable?: object): RoleChange =>
    ({
      kind: 'grants',
      role: 'helper',
      grants: grantsOf('helper', more, START),
      ...(editable === undefined ? {} : { editable_fields: editable }),
    }) as RoleChange

  const CASES: readonly [string, RoleChange, string[]][] = [
    [
      'a module',
      from({ modules: ['jobs', 'papers', 'site'] }),
      ['field job update site_code', 'module site'],
    ],
    [
      'an action',
      from({ records: { job: ['read', 'update', 'delete'] } }),
      ['record job delete true'],
    ],
    [
      'assigning',
      from({ records: { job: ['read', 'update', 'assign'] } }),
      ['record job assign true'],
    ],
    [
      'a file of what he only reads',
      from({ records: { job: ['read', 'update', 'export'] } }),
      ['record job export true'],
    ],
    [
      'a record type',
      from({ records: { ...RIGHTS, proof: ['read'] } }),
      ['record proof read true'],
    ],
    [
      'an action without its module',
      from({ records: { ...RIGHTS, spot: ['read', 'update'] } }),
      ['record spot update false'],
    ],
    [
      'a field hidden from him',
      from({ hidden_fields: { job: ['crew.hours'] } }),
      [
        'field job read cost',
        'field job read cost_note',
        'field job read double_cost',
        'field job update cost',
        'field job update cost_note',
      ],
    ],
    [
      'a part hidden from him',
      from({ hidden_fields: { job: ['cost'] } }),
      ['field job read crew.hours'],
    ],
    [
      'a field he only reads',
      from({ readonly_fields: { job: ['readings.value'] } }),
      ['field job update note'],
    ],
    [
      'a list he is not in',
      from({}, { job: ['fee'] }),
      ['field job update fee', 'list edit /record_types/job/fields/fee/editable_by'],
    ],
  ]

  it.each(CASES)('%s', (_name, change, rights) => {
    const told = refusal('role_escalation', change, CHIEF, START)
    expect(told).toMatchObject({ role: 'helper', reason: 'missing_rights' })
    expect(lines(told.rights)).toEqual(rights)
    // the owner may, and then the chief does not get there by taking back what took it away
    const given = accepted(change, OWNER, START).definition
    const taken = planRoleRevert(given, START, OWNER)
    if (!taken.ok) throw new Error(taken.code)
    bothWays(given, taken)
    const back = planRoleRevert(START, given, CHIEF)
    expect(back).toMatchObject({ ok: false, code: 'role_escalation', reason: 'missing_rights' })
    // the other direction only takes away
    expect(planRoleRevert(given, START, CHIEF).ok).toBe(true)
  })

  it('what he has, he gives', () => {
    const records = { job: ['read', 'create', 'update'], doc: ['read', 'export'], spot: ['read'] }
    const made = accepted(from({ records }, { doc: [], job: ['readings.point'] }), CHIEF, START)
    expect(made.effect.gained.length).toBeGreaterThan(3)
    expect(checkRoleRights(made.comparison, OWNER)).toBeNull()
    expect(checkRoleRights(made.comparison, CHIEF)).toBeNull()
  })

  it('a wider scope opens everything the role does, its duties too', () => {
    const own = accepted(from({ party_scope: 'own' }), CHIEF, START).definition
    const wide = { ...from({}), role: 'helper' } as RoleChange
    // the helper approves a step, the chief does not
    const told = refusal('role_escalation', wide, CHIEF, own)
    expect(told.reason).toBe('missing_rights')
    expect(lines(told.rights).every((right) => right.startsWith('list '))).toBe(true)
    // without a duty the scope is his to give, but not over a field he does not see
    const bare = (hidden: string[]): JsonObject =>
      edit(ROLES_DEFINITION, {
        at: ['roles', NEW],
        set: {
          ...roleOf(START, 'helper'),
          label: names('n'),
          party_scope: 'own',
          hidden_fields: { job: hidden },
        },
      })
    const widen = (d: JsonObject): RoleChange => ({
      kind: 'grants',
      role: NEW,
      grants: grantsOf(NEW, { party_scope: 'all' }, d),
    })
    const same = bare(['cost', 'crew.hours'])
    expect(accepted(widen(same), CHIEF, same).effect).toMatchObject({ wider: true, gained: [] })
    const more = bare(['crew.hours'])
    expect(lines(refusal('role_escalation', widen(more), CHIEF, more).rights)).toContain(
      'field job read cost',
    )
  })

  it.each(['own', 'assigned'])('a role of the scope %s gives him nothing to give', (scope) => {
    const narrow = edit(
      START,
      { at: ['roles', 'sub', 'records', 'job'], set: ['read', 'update', 'delete'] },
      { at: ['roles', 'sub', 'party_scope'], set: scope },
    )
    const change = from({ records: { job: ['read', 'update', 'delete'] } })
    refusal('role_escalation', change, manager('chief', 'sub'), narrow)
    const wide = edit(narrow, { at: ['roles', 'sub', 'party_scope'], set: 'all' })
    accepted(change, manager('chief', 'sub'), wide)
  })

  it('nor does a role that waits for the party he has not', () => {
    const waiting = edit(
      START,
      { at: ['roles', 'viewer', 'party_kind'], set: 'client' },
      { at: ['roles', 'viewer', 'records', 'job'], set: ['read', 'update', 'delete'] },
    )
    const change = from({ records: { job: ['read', 'update', 'delete'] } })
    const by = (partyId: string | null): AccessPerson => ({
      ...manager('chief', 'viewer'),
      partyId,
    })
    refusal('role_escalation', change, by(null), waiting)
    accepted(change, by('00000000-0000-4000-8000-00000000000a'), waiting)
  })

  it('halves of two of his roles do not make a whole', () => {
    // the chief writes jobs but not the note; the viewer, made to see it, only reads
    const from = (more: object): JsonObject =>
      edit(
        START,
        { at: ['roles', 'viewer', 'records', 'job'], set: ['read'] },
        {
          at: ['roles', 'viewer', 'hidden_fields'],
          set: more,
        },
      )
    const change = grantsChange({ readonly_fields: { job: ['readings.value'] } })
    const told = refusal('role_escalation', change, manager('chief', 'viewer'), from({}))
    expect(lines(told.rights)).toEqual(['field job update note'])
  })

  const grantsChange = (more: object): RoleChange => from(more)
})

describe('asked again under the lock', () => {
  it('goes by the roles the person has then', () => {
    const made = accepted({ kind: 'copy', from: 'clerk', label: names('Copy') }, CHIEF)
    expect(checkRoleRights(made.comparison, CHIEF)).toBeNull()
    expect(checkRoleRights(made.comparison, person(['viewer']))).toEqual({ code: 'forbidden' })
    const touched = accepted(rename('helper'), CHIEF)
    expect(checkRoleRights(touched.comparison, manager('chief', 'helper'))).toMatchObject({
      reason: 'own_role',
    })
  })

  it('refuses what was planned for the owner', () => {
    const made = accepted({ kind: 'copy', from: 'clerk', label: names('Copy') }, OWNER)
    expect(checkRoleRights(made.comparison, CHIEF)).toMatchObject({ reason: 'missing_rights' })
  })
})

describe('taking a change back', () => {
  it('brings a removed role back with its place in every list, for the owner', () => {
    const removed = accepted(remove('helper'), CHIEF)
    const back = planRoleRevert(removed.definition, ROLES_DEFINITION, OWNER)
    if (!back.ok) throw new Error(back.code)
    expect(back.effect).toMatchObject({ role: 'helper', change: 'added', lost: [] })
    expect(back.definition).toEqual(ROLES_DEFINITION)
    // the chief took it away but has not what it gives
    expect(planRoleRevert(removed.definition, ROLES_DEFINITION, CHIEF)).toMatchObject({
      code: 'role_escalation',
    })
  })

  it('gives no power back', () => {
    const less = accepted(grants('boss', { definition: 'none' }), OWNER).definition
    expect(planRoleRevert(less, ROLES_DEFINITION, CHIEF)).toMatchObject({
      code: 'role_escalation',
      reason: 'restricted_role',
    })
    expect(planRoleRevert(less, ROLES_DEFINITION, person(['viewer']))).toMatchObject({
      code: 'forbidden',
    })
  })

  it('takes no power back that the owner gave', () => {
    const given = accepted(grants('helper', { ai_spend: true }), OWNER).definition
    const strong = grantsOf('helper', { definition: 'edit' })
    const made = accepted(
      { kind: 'create', label: names('Strong'), party_kind: 'any', grants: strong },
      OWNER,
    ).definition
    for (const [now, role] of [
      [given, 'helper'],
      [made, NEW],
    ] as const) {
      const back = planRoleRevert(now, ROLES_DEFINITION, CHIEF)
      expect(back).toMatchObject({ code: 'role_escalation', role, reason: 'restricted_role' })
      expect(planRoleRevert(now, ROLES_DEFINITION, OWNER).ok).toBe(true)
    }
  })

  it('does not put a role he holds back into a list, though another of his is in it', () => {
    // out of the list of the title, where the chief is as well: no right is missing
    const lists = { job: ['fee', 'crew.hours', 'checks.reason', 'readings.point'] }
    const out = accepted(grants('clerk', {}, lists), OWNER).definition
    const back = planRoleRevert(out, ROLES_DEFINITION, manager('chief', 'clerk'))
    expect(back).toMatchObject({ code: 'role_escalation', role: 'clerk', reason: 'own_role' })
    expect(planRoleRevert(out, ROLES_DEFINITION, CHIEF).ok).toBe(true)
  })

  it('leaves a role that manages the others', () => {
    const none = edit(
      ROLES_DEFINITION,
      { at: ['roles', 'root', 'manage_users'], set: false },
      { at: ['roles', 'chief', 'manage_users'], set: false },
    )
    const one = edit(none, { at: ['roles', 'chief', 'manage_users'], set: true })
    expect(planRoleRevert(one, none, OWNER)).toMatchObject({ code: 'no_admin_role' })
  })

  it.each<[string, JsonObject]>([
    [
      'two roles',
      edit(
        ROLES_DEFINITION,
        { at: ['roles', 'boss', 'label', 'en'], set: 'a' },
        { at: ['roles', 'sub', 'label', 'en'], set: 'b' },
      ),
    ],
    [
      'something else',
      edit(
        ROLES_DEFINITION,
        { at: ['roles', 'sub', 'label', 'en'], set: 'b' },
        { at: ['modules', 'jobs', 'label', 'en'], set: 'b' },
      ),
    ],
  ])('is not for definitions with %s between them', (_name, other) => {
    expect(() => planRoleRevert(ROLES_DEFINITION, other, OWNER)).toThrow(RangeError)
  })
})
