// What a screen is told before anybody presses anything (decision 0014 §12, §15): it must say of each role and right what
// the change itself would answer, or a box is open that is refused, or closed that is not.
import { describe, expect, it } from 'vitest'
import { checkRoleRights, planRoleRevert, roleOverview, undoOf } from '../../src/index.ts'
import type { AccessPerson, RecordAction, RoleChange, RoleGrants } from '../../src/index.ts'
import { change, person, readRealDefinition } from '../support.ts'
import {
  accepted,
  grants,
  grantsOf,
  lines,
  manager,
  names,
  OWNER,
  plan,
  ROLES_DEFINITION,
  roleOf,
} from './support.ts'

const ROLES = Object.keys(ROLES_DEFINITION['roles'] as object)
const overview = roleOverview(ROLES_DEFINITION)

describe('which roles a person may touch', () => {
  const PEOPLE: readonly (readonly [string, AccessPerson])[] = [
    ['the owner', OWNER],
    ['a manager', manager()],
    ['a manager with an ordinary role as well', manager('chief', 'helper')],
    ['somebody without the right', person(['clerk'])],
  ]
  it.each(PEOPLE)('%s: the same answer as the change', (_name, by) => {
    for (const role of ROLES) {
      const asked: RoleChange = { kind: 'rename', role, label: names('Another') }
      const made = plan(asked, by)
      const no = overview.refuses(by, role)
      expect(no === null, role).toBe(made.ok)
      if (!made.ok) expect({ ok: false, ...no }, role).toEqual(made)
    }
  })

  it('says why', () => {
    const by = manager('chief', 'helper')
    expect(overview.refuses(by, 'root')).toMatchObject({ reason: 'restricted_role' })
    expect(overview.refuses(by, 'helper')).toMatchObject({ reason: 'own_role' })
    expect(overview.refuses(by, 'clerk')).toBeNull()
    expect(overview.refuses(person(['clerk']), 'clerk')).toEqual({ code: 'forbidden' })
  })
})

describe('the actions of a record type', () => {
  it('has assign only where a record can be assigned', () => {
    const { actions } = overview
    expect(Object.keys(actions)).toEqual(Object.keys(ROLES_DEFINITION['record_types'] as object))
    expect(actions['job']).toContain('assign')
    expect(actions['doc']).toEqual(['read', 'create', 'update', 'delete', 'export', 'import'])
  })
})

describe('what a person cannot give', () => {
  it('is nothing for the owner', () => {
    expect(overview.cannotGive(OWNER)).toEqual([])
  })

  it('is told in short for a manager', () => {
    const told = lines(overview.cannotGive(manager()))
    // the powers, whoever has them
    expect(told).toEqual(expect.arrayContaining(['ai_spend', 'definition edit', 'manage_users']))
    // a module and an action he has not; the fields of the action are not told as well
    expect(told).toContain('module site')
    expect(told).toContain('record job export true')
    expect(told.filter((x) => x.startsWith('field job export'))).toEqual([])
    // a field he does not see, one he does not write, a list he is not in
    expect(told).toContain('field job read cost')
    expect(told).toContain('field job update note')
    expect(told).toContain('list edit /record_types/job/fields/fee/editable_by')
    expect(told).not.toContain('field job read note')
    expect(told).not.toContain('list edit /record_types/doc/fields/title/editable_by')
    // a duty in a workflow is given by no change of roles, so it is not told
    expect(
      told.filter((x) => x.startsWith('list ')).every((x) => /^list (edit|person) /.test(x)),
    ).toBe(true)
  })

  it('says of every module and action what the change answers', () => {
    const by = manager()
    const told = new Set(lines(overview.cannotGive(by)))
    const asks = (grants: Partial<RoleGrants>): boolean =>
      plan(
        {
          kind: 'create',
          label: names('New one'),
          party_kind: 'any',
          grants: { ...grantsOf('viewer'), modules: [], records: {}, hidden_fields: {}, ...grants },
        },
        by,
      ).ok
    for (const module of Object.keys(ROLES_DEFINITION['modules'] as object))
      expect(asks({ modules: [module] }), module).toBe(!told.has(`module ${module}`))
    // without its module an action is only written down: both are asked together, with what comes with them hidden
    const hidden = Object.fromEntries(
      Object.entries(roleOf(ROLES_DEFINITION, 'chief')).filter(([key]) => /_fields$/.test(key)),
    )
    for (const [type, actions] of Object.entries(overview.actions)) {
      if (type === 'job') continue
      const module = roleModule(type)
      for (const action of actions) {
        const records = { [type]: [...new Set<RecordAction>(['read', action])] }
        const wrong = told.has(`module ${module}`) || told.has(`record ${type} ${action} true`)
        const made = asks({ modules: [module], records, ...hidden })
        if (wrong) expect(made, `${type} ${action}`).toBe(false)
      }
    }
  })
  const roleModule = (type: string): string =>
    (ROLES_DEFINITION['record_types'] as Record<string, { module: string }>)[type]?.module ?? ''

  it('counts only the roles that reach every record', () => {
    const narrow = overview.cannotGive(manager('chief', 'sub'))
    expect(lines(narrow)).toEqual(lines(overview.cannotGive(manager())))
    const wide = overview.cannotGive(manager('chief', 'viewer'))
    expect(lines(wide)).not.toContain('record job export true')
  })
})

describe('what a person cannot give, in the lists', () => {
  it('has those of who can be chosen in a person field, as those of who writes', () => {
    // the chief can be chosen as who looked, not as who signed
    const told = lines(overview.cannotGive(manager()))
    const people = told.filter((x) => x.startsWith('list person '))
    expect(people).toEqual(['list person /record_types/job/fields/signed_by/roles'])
    const both = lines(overview.cannotGive(manager('chief', 'clerk')))
    expect(both.filter((x) => x.startsWith('list person '))).toEqual([])
  })
})

describe('whether the person could take a change back', () => {
  const CHANGES: readonly (readonly [string, AccessPerson, RoleChange, string | null])[] = [
    // his duties in a flow come back with him, and the chief has none of them
    ['a role gone', manager(), { kind: 'remove', role: 'helper' }, 'missing_rights'],
    ['a role out of a list', manager(), grants('clerk', {}, { doc: ['title'] }), 'missing_rights'],
    ['more of a role', manager(), grants('helper', { definition: 'view' }), null],
    ['a name', manager(), { kind: 'rename', role: 'helper', label: names('Hand') }, null],
    ['a copy', manager(), { kind: 'copy', from: 'clerk', label: names('Copy') }, null],
    ['less power', OWNER, grants('root', { ai_spend: false }), 'restricted_role'],
    ['another role of his', OWNER, grants('chief', { ai_spend: false }), 'restricted_role'],
    ['a narrower scope', OWNER, grants('viewer', { party_scope: 'own' }), 'missing_rights'],
  ]
  it.each(CHANGES)('%s: said before it is made, afterwards and when it is asked for', (...of) => {
    const [, by, change, reason] = of
    const { comparison, definition } = accepted(change, by)
    for (const person of [manager(), OWNER]) {
      const before = checkRoleRights(undoOf(comparison), person)
      const after = checkRoleRights(roleOverview(definition).undoTo(ROLES_DEFINITION), person)
      const made = planRoleRevert(definition, ROLES_DEFINITION, person)
      expect(before === null ? { ok: true } : { ok: false, ...before }).toEqual(
        made.ok ? { ok: true } : made,
      )
      expect(after).toEqual(before)
      if (person === OWNER || reason === null) expect(before).toBeNull()
      else expect(before).toMatchObject({ code: 'role_escalation', reason })
    }
  })
})

describe('the rest', () => {
  it('starts what another role does not see hidden, and warns as before', () => {
    expect(overview.startsHidden).toEqual({ job: ['cost', 'crew.hours', 'note'] })
    expect(overview.warnings['checker']?.held.map(({ reason }) => reason)).toContain(
      'inspection_point',
    )
  })

  it('works on a definition whose lists are empty and leaves the definition as it is', () => {
    const empty = change(ROLES_DEFINITION, {
      at: ['record_types', 'job', 'fields', 'fee', 'editable_by'],
      set: [],
    })
    const before = JSON.stringify(empty)
    const told = lines(roleOverview(empty).cannotGive(manager()))
    expect(told).toContain('list edit /record_types/job/fields/fee/editable_by')
    expect(JSON.stringify(empty)).toBe(before)
  })

  it('leaves little closed to the manager of the ready roles', () => {
    const real = roleOverview(readRealDefinition())
    const told = lines(real.cannotGive(manager('project_manager')))
    expect(told).toEqual(expect.arrayContaining(['ai_spend', 'definition edit', 'manage_users']))
    expect(told.length).toBeLessThan(80)
  })
})
