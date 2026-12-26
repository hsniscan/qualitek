// An added column stays hidden from other companies also later (decision 0031 §4, K6): from a role that did not read the
// records when it was added, and from one that is made afterwards.
import type { JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import {
  compileRecords,
  isOutsideRole,
  planRoleChange,
  startingHidden,
  viewDefinition,
} from '../../src/index.ts'
import type { RoleChange, RoleGrants } from '../../src/index.ts'
import { change, person, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import { accessOf, added, FIELD, JOINTS } from './support.ts'

const READS = { joint: ['read', 'update'] } as const
const grants = (more: Partial<RoleGrants> = {}): RoleGrants => ({
  party_scope: 'all',
  modules: ['jobs'],
  records: { joint: [...READS.joint] },
  definition: 'none',
  ai_spend: false,
  ...more,
})
const OWNER = person([], { accountOwner: true, isMember: false, partyId: null, people: 'owner' })
/** As the page of the roles does it. */
function changed(definition: JsonObject, asked: RoleChange): JsonObject {
  const plan = planRoleChange(definition, asked, { person: OWNER, newRole: 'made_later' })
  if (!plan.ok) throw new Error(JSON.stringify(plan))
  return plan.definition
}
const isTold = (definition: JsonObject, id: string): boolean => {
  const models = compileRecords(definition)
  const shown = viewDefinition(accessOf(definition, id), 'joints', { models })
  expect(shown, `${id} has the table`).not.toBeNull()
  return JSON.stringify(shown?.view).includes(FIELD)
}
const ADMIN = role({
  ...{ label: named('admin'), party_kind: 'main_contractor' },
  ...{ records: READS, definition: 'edit', manage_users: true },
})

const WITH_ADMIN = change(JOINTS, { at: ['roles', 'admin'], set: ADMIN })

describe('which role is not of the house', () => {
  it.each([
    [{ party_scope: 'all', party_kind: 'main_contractor' }, false],
    [{ party_scope: 'own', party_kind: 'main_contractor' }, true],
    [{ party_scope: 'assigned', party_kind: 'main_contractor' }, true],
    [{ party_scope: 'all', party_kind: 'client' }, true],
    [{ party_scope: 'all', party_kind: 'subcontractor' }, true],
    [{ party_scope: 'all', party_kind: 'any' }, true],
    // written by an older program: what it does not say is not taken for the house
    [{ party_scope: 'all' }, true],
    [{ party_kind: 'main_contractor' }, true],
    [{}, true],
  ])('%j: %s', (one, isOutside) => {
    expect(isOutsideRole(one)).toBe(isOutside)
  })
})

describe('a role that did not read the records when the column was added', () => {
  const base = change(WITH_ADMIN, {
    at: ['roles', 'client'],
    set: role({ label: named('client'), party_kind: 'client', modules: ['jobs'] }),
  })
  const { definition } = added(base)

  it('has it hidden from the start, and nobody has to think of it when it is let in', () => {
    const later = change(definition, {
      at: ['roles', 'client', 'records'],
      set: { joint: ['read', 'update'] },
    })
    expect(isTold(later, 'client')).toBe(false)
  })

  it('also when the page of the roles writes all of its rights anew', () => {
    const { hidden_fields } = (definition['roles'] as Record<string, RoleGrants>)['client'] ?? {}
    const asked = grants(hidden_fields === undefined ? {} : { hidden_fields })
    const later = changed(definition, { kind: 'grants', role: 'client', grants: asked })
    expect(isTold(later, 'client')).toBe(false)
  })
})

describe('a role that named what it sees when the column was added', () => {
  const base = change(WITH_ADMIN, {
    at: ['roles', 'laboratory'],
    set: role({
      ...{ label: named('laboratory'), party_kind: 'third_party', records: READS },
      visible_fields: { joint: ['zone'] },
    }),
  })
  const { definition } = added(base)

  it('has it hidden also when that list is taken away', () => {
    expect(isTold(definition, 'laboratory')).toBe(false)
    const { hidden_fields } =
      (definition['roles'] as Record<string, RoleGrants>)['laboratory'] ?? {}
    const later = changed(definition, {
      ...{ kind: 'grants', role: 'laboratory' },
      grants: grants(hidden_fields === undefined ? {} : { hidden_fields }),
    })
    expect((later['roles'] as Record<string, object>)['laboratory']).not.toHaveProperty(
      'visible_fields',
    )
    expect(isTold(later, 'laboratory')).toBe(false)
  })
})

describe('a role that is made after the column was added', () => {
  const create = (kind: 'client' | 'main_contractor', more: object = {}): RoleChange => ({
    kind: 'create',
    label: { tr: 'Sonradan', en: 'Later' },
    party_kind: kind,
    grants: grants(),
    ...more,
  })
  const { definition } = added(WITH_ADMIN)
  /** Every role of another company has gone: nothing says any more that the column was hidden from somebody. */
  const houseOnly = change(
    definition,
    ...Object.entries(definition['roles'] as Record<string, RoleGrants>).map(([id, one]) => ({
      at: ['roles', id],
      set: { ...one, party_kind: 'main_contractor', party_scope: 'all', hidden_fields: {} },
    })),
  )

  it.each([
    ['with the others there', definition],
    ['when there is no role left from which it is hidden', houseOnly],
  ])('does not see it, %s', (_when, from) => {
    expect(startingHidden(from)['joint']).toEqual([FIELD])
    for (const kind of ['client', 'main_contractor'] as const)
      expect(isTold(changed(from, create(kind)), 'made_later'), kind).toBe(false)
  })

  it('sees it where it was opened while the role was made', () => {
    const open = create('client', { open_fields: { joint: [FIELD] } })
    expect(isTold(changed(houseOnly, open), 'made_later')).toBe(true)
  })

  it('that names what it sees is told of it only by name', () => {
    const naming = (...paths: string[]): RoleChange =>
      create('client', { grants: grants({ visible_fields: { joint: ['zone', ...paths] } }) })
    expect(isTold(changed(houseOnly, naming()), 'made_later')).toBe(false)
    expect(isTold(changed(houseOnly, naming(FIELD)), 'made_later')).toBe(true)
  })

  it('copied from one of another company does not see it either', () => {
    const base = change(WITH_ADMIN, {
      at: ['roles', 'client'],
      set: role({ label: named('client'), party_kind: 'client', records: READS }),
    })
    const copy: RoleChange = { kind: 'copy', from: 'client', label: { tr: 'Kopya', en: 'Copy' } }
    expect(isTold(changed(added(base).definition, copy), 'made_later')).toBe(false)
  })
})
