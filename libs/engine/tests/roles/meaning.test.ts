// A change that changes nothing makes no patch (decision 0014 §13), however the request is written and in whatever order
// the database gives the definition back; and a patch says no more than what is different.
import type { JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { planRoleRevert } from '../../src/index.ts'
import type { RoleChange, RoleGrants, RolePlan } from '../../src/index.ts'
import { change as edit, readRealDefinition } from '../support.ts'
import {
  accepted,
  bothWays,
  grantsOf,
  manager,
  names,
  NEW,
  OWNER,
  roleOf,
  ROLES_DEFINITION,
  stored,
} from './support.ts'

const REAL = readRealDefinition()
const grants = (role: string, all: object): RoleChange =>
  ({ kind: 'grants', role, grants: all }) as unknown as RoleChange
const reversed = (map: object): object => Object.fromEntries(Object.entries(map).reverse())
const paths = ({ patch }: Pick<RolePlan, 'patch'>): string[] =>
  patch.ops.map(({ op, path }) => `${op} ${path}`)
const taken = (now: JsonObject, before: JsonObject): RolePlan => {
  const back = planRoleRevert(now, before, OWNER)
  if (!back.ok) throw new Error(back.code)
  bothWays(now, back)
  return back
}

const SAME: readonly (readonly [string, (all: RoleGrants) => object])[] = [
  ['the same', (all) => all],
  ['another order of types', (all) => ({ ...all, records: reversed(all.records) })],
  ['another order of keys', (all) => reversed(all)],
  ['another order of modules', (all) => ({ ...all, modules: [...all.modules].reverse() })],
  [
    'another order of actions',
    (all) => ({
      ...all,
      records: Object.fromEntries(
        Object.entries(all.records).map(([type, actions]) => [type, [...actions].reverse()]),
      ),
    }),
  ],
  [
    'lists that are empty',
    (all) => ({ hidden_fields: {}, readonly_fields: {}, visible_fields: {}, ...all }),
  ],
  [
    'an empty list for a type',
    (all) => ({
      ...all,
      records: { nothing: [], ...all.records },
      hidden_fields: { nothing: [], ...all.hidden_fields },
      readonly_fields: { nothing: [], ...all.readonly_fields },
    }),
  ],
  ['no power written as false', (all) => ({ manage_users: false, ...all })],
  [
    'no power not written',
    ({ manage_users, ...all }) => (manage_users === true ? { ...all, manage_users } : all),
  ],
]

describe('a request that changes nothing', () => {
  it.each(SAME)(
    '%s',
    (_name, write) => {
      for (const [from, roles] of [
        [stored(REAL), ['project_manager', 'client_qc']],
        [ROLES_DEFINITION, Object.keys(ROLES_DEFINITION['roles'] as object)],
      ] as const)
        for (const role of roles) {
          const made = accepted(grants(role, write(grantsOf(role, {}, from))), OWNER, from)
          expect(paths(made), role).toEqual([])
          expect(made.inverse.ops).toEqual([])
          expect(made.definition).toEqual(from)
          expect(made.effect).toMatchObject({ gained: [], lost: [], wider: false })
        }
    },
    60_000,
  )

  it('beside an empty list that is written: it stays', () => {
    const lists = { hidden_fields: {}, readonly_fields: {}, visible_fields: {} }
    const from = edit(ROLES_DEFINITION, {
      at: ['roles', 'clerk'],
      set: { ...roleOf(ROLES_DEFINITION, 'clerk'), ...lists },
    })
    const all = grantsOf('clerk')
    expect(paths(accepted(grants('clerk', all), OWNER, from))).toEqual([])
    const made = accepted(grants('clerk', { ...all, ai_spend: true }), OWNER, from)
    expect(paths(made)).toEqual(['replace /roles/clerk/ai_spend'])
  })

  it('and a version that says the same is taken back with nothing to do', () => {
    const other = edit(ROLES_DEFINITION, {
      at: ['roles', 'clerk', 'records'],
      set: reversed(roleOf(ROLES_DEFINITION, 'clerk')['records'] as object),
    })
    const listed = edit(other, {
      at: ['record_types', 'job', 'fields', 'fee', 'editable_by'],
      set: ['clerk', 'boss'],
    })
    const empty = edit(ROLES_DEFINITION, {
      at: ['roles', 'clerk', 'hidden_fields'],
      set: { job: [] },
    })
    for (const now of [ROLES_DEFINITION, stored(ROLES_DEFINITION), other, empty]) {
      const back = taken(now, ROLES_DEFINITION)
      expect(back).toMatchObject({ role: null, patch: { ops: [] }, inverse: { ops: [] } })
      expect(back.effect).toMatchObject({ role: null, gained: [], lost: [], opens_hidden: {} })
      expect(planRoleRevert(now, ROLES_DEFINITION, manager('chief')).ok).toBe(true)
    }
    expect(taken(listed, ROLES_DEFINITION).role).toBeNull()
  })
})

describe('what is not nothing', () => {
  it('naming no field at all as the only ones a role sees', () => {
    const made = accepted(grants('clerk', grantsOf('clerk', { visible_fields: { job: [] } })))
    expect(paths(made)).toEqual(['add /roles/clerk/visible_fields'])
    expect(made.effect.lost.length).toBeGreaterThan(5)
    const back = grants('clerk', grantsOf('clerk'))
    expect(paths(accepted(back, OWNER, made.definition))).toEqual([
      'remove /roles/clerk/visible_fields',
    ])
  })

  it('one thing beside an order that says nothing', () => {
    const all = grantsOf('clerk')
    const records = { ...reversed(all.records), job: ['export', 'update', 'read'] }
    const made = accepted(grants('clerk', { ...all, records, modules: [...all.modules].reverse() }))
    expect(paths(made)).toEqual(['replace /roles/clerk/records/job'])
    expect(made.patch.ops[0]?.value).toEqual(['read', 'update', 'export'])
  })

  it('a kind of inspection point, which is no change of a role', () => {
    const at = ['workflows', 'job_flow', 'steps', 1, 'points', 'checker']
    const other = edit(ROLES_DEFINITION, { at, set: 'hold' })
    expect(() => planRoleRevert(other, ROLES_DEFINITION, OWNER)).toThrow(RangeError)
  })
})

describe('the patch on a definition from the database', () => {
  const FROM = stored(ROLES_DEFINITION)

  it('brings one role back, not all of them', () => {
    const { definition, inverse } = accepted({ kind: 'remove', role: 'helper' }, OWNER, FROM)
    expect(inverse.ops.map(({ op, path }) => `${op} ${path}`)).toContain('add /roles/helper')
    expect(inverse.ops.map(({ path }) => path)).not.toContain('/roles')
    const back = taken(stored(definition), FROM)
    expect(paths(back)).toContain('add /roles/helper')
    expect(paths(back)).not.toContain('replace /roles')
  })

  it.each<[RoleChange, number]>([
    [{ kind: 'copy', from: 'helper', label: names('Copy') }, 3],
    [{ kind: 'rename', role: 'helper', label: names('Name') }, 2],
    [grants('helper', grantsOf('helper', { ai_spend: true })), 1],
  ])('is small: %o', (change, ops) => {
    const made = accepted(change, OWNER, FROM)
    expect(paths(made)).toHaveLength(ops)
    const back = taken(stored(made.definition), FROM)
    expect(back.patch.ops).toHaveLength(ops)
    expect(back.role).toBe(change.kind === 'copy' ? NEW : 'helper')
  })
})
