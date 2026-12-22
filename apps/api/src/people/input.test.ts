// Request bodies of the people routes (decision 0013 §12): each field's rules, and that no other
// field and rule pair is ever produced. The hidden ids are reported under `id`.
import { describe, expect, it } from 'vitest'
import {
  validateInvitation,
  validateInvitationId,
  validateMemberChange,
  validateMemberId,
  validateParty,
  validatePartyChange,
  validateRoleChoice,
  validateUserId,
} from './input.ts'

const ID = '0190a000-0000-7000-8000-0000000000c1'
const PARTY_ID = '0190a000-0000-7000-8000-0000000000c2'

const party = { id: ID, name: 'Örnek Taşeron', kind: 'subcontractor' }
const invitation = {
  id: ID,
  email: 'davetli@example.test',
  roleKeys: ['sample_role'],
  partyId: PARTY_ID,
}
const change = {
  memberId: ID,
  roleKeys: ['sample_role'],
  partyId: PARTY_ID,
  expectActive: true,
}

type Validate = (body: Record<string, unknown>) => { ok: boolean; fields?: readonly unknown[] }
const without = (body: object, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(body).filter(([name]) => name !== key))
const BAD_IDS: readonly unknown[] = [undefined, null, '', 'x', 7, [ID], `${ID}0`, `{${ID}}`]

const rulesOf = (validate: Validate, body: Record<string, unknown>): unknown =>
  validate(body).fields ?? 'accepted'

describe('ids', () => {
  it.each<[string, Validate, object, string]>([
    ['party id', validateParty, party, 'id'],
    ['party change', validatePartyChange, { ...without(party, 'id'), partyId: ID }, 'partyId'],
    ['invitation id', validateInvitation, invitation, 'id'],
    ['invitation to withdraw', validateInvitationId, { invitationId: ID }, 'invitationId'],
    ['member to change', validateMemberChange, change, 'memberId'],
    ['member to deactivate', validateMemberId, { memberId: ID }, 'memberId'],
    ['person of the account', validateUserId, { userId: ID }, 'userId'],
  ])(
    '%s: anything but a UUID is id/invalid; upper case is accepted',
    (_name, validate, body, key) => {
      for (const value of BAD_IDS) {
        expect(rulesOf(validate, { ...body, [key]: value })).toEqual([
          { field: 'id', rule: 'invalid' },
        ])
      }
      expect(rulesOf(validate, without(body, key))).toEqual([{ field: 'id', rule: 'invalid' }])
      expect(validate({ ...body, [key]: ID.toUpperCase() })).toMatchObject({
        ok: true,
        value: { [key]: ID },
      })
    },
  )
})

describe('party name and kind', () => {
  it.each<[unknown, string]>([
    [undefined, 'required'],
    [null, 'required'],
    ['', 'required'],
    ['   ', 'required'],
    ['ö'.repeat(121), 'too_long'],
    [7, 'invalid_characters'],
    ['a\nb', 'invalid_characters'],
    ['a\u0000b', 'invalid_characters'],
    ['\ud800a', 'invalid_characters'],
    ['---', 'invalid_characters'],
  ])('name %j is %s', (name, rule) => {
    expect(rulesOf(validateParty, { ...party, name })).toEqual([{ field: 'name', rule }])
    expect(rulesOf(validatePartyChange, { ...party, partyId: ID, name })).toEqual([
      { field: 'name', rule },
    ])
  })

  it('a name is trimmed of spaces and composed; 120 characters pass', () => {
    const typed = '  o\u0308rnek  '
    expect(validateParty({ ...party, name: typed })).toMatchObject({ value: { name: 'örnek' } })
    expect(rulesOf(validateParty, { ...party, name: 'ö'.repeat(120) })).toBe('accepted')
  })

  it.each<[unknown, string]>([
    [undefined, 'required'],
    [null, 'required'],
    ['', 'required'],
    ['any', 'invalid'],
    ['Client', 'invalid'],
    [['client'], 'invalid'],
  ])('kind %j is %s', (kind, rule) => {
    expect(rulesOf(validateParty, { ...party, kind })).toEqual([{ field: 'kind', rule }])
  })

  it.each(['main_contractor', 'subcontractor', 'client', 'third_party'])(
    'kind %s passes',
    (kind) => {
      expect(rulesOf(validateParty, { ...party, kind })).toBe('accepted')
    },
  )
})

describe('e-mail', () => {
  it.each<[unknown, string]>([
    [undefined, 'required'],
    [null, 'required'],
    ['', 'required'],
    [' \t ', 'required'],
    [`${'a'.repeat(65)}@example.test`, 'too_long'],
    [`a@${'b'.repeat(253)}`, 'too_long'],
    [7, 'invalid'],
    ['davetli', 'invalid'],
    ['a@b@c', 'invalid'],
    ['@example.test', 'invalid'],
    ['davetli@', 'invalid'],
    ['a b@example.test', 'invalid'],
    ['şahıs@example.test', 'invalid'],
  ])('%j is %s, never invalid_characters', (email, rule) => {
    expect(rulesOf(validateInvitation, { ...invitation, email })).toEqual([
      { field: 'email', rule },
    ])
  })

  it('is trimmed and keeps its letter case', () => {
    expect(validateInvitation({ ...invitation, email: ' Davetli@Example.test\n' })).toMatchObject({
      value: { email: 'Davetli@Example.test' },
    })
  })
})

describe('roles and party', () => {
  const eleven = Array.from({ length: 11 }, (_v, i) => `role_${String(i)}`)
  it.each<[unknown, string]>([
    [undefined, 'required'],
    [null, 'required'],
    [[], 'required'],
    ['sample_role', 'invalid'],
    [{ 0: 'sample_role' }, 'invalid'],
    [['sample_role', 'sample_role'], 'invalid'],
    [eleven, 'invalid'],
    [['Sample'], 'invalid'],
    [['sample role'], 'invalid'],
    [['sample_role\n'], 'invalid'],
    [[''], 'invalid'],
    [['a'.repeat(65)], 'invalid'],
    [[7], 'invalid'],
    [[null], 'invalid'],
  ])('roleKeys %j is %s', (roleKeys, rule) => {
    const expected = [{ field: 'roleKeys', rule }]
    expect(rulesOf(validateInvitation, { ...invitation, roleKeys })).toEqual(expected)
    expect(rulesOf(validateMemberChange, { ...change, roleKeys })).toEqual(expected)
    expect(rulesOf(validateRoleChoice, { roleKeys, partyId: null })).toEqual(expected)
  })

  it('ten roles pass, in the order they came', () => {
    const roleKeys = eleven.slice(0, 10).reverse()
    expect(validateRoleChoice({ roleKeys, partyId: null })).toEqual({
      ok: true,
      value: { roleKeys, partyId: null },
    })
  })

  it('an invitation needs a party; null is an answer only for a member', () => {
    for (const partyId of [undefined, null]) {
      expect(rulesOf(validateInvitation, { ...invitation, partyId })).toEqual([
        { field: 'partyId', rule: 'required' },
      ])
    }
    expect(validateMemberChange({ ...change, partyId: null })).toMatchObject({
      ok: true,
      value: { partyId: null },
    })
    for (const validate of [validateMemberChange, validateRoleChoice]) {
      expect(rulesOf(validate, without(change, 'partyId'))).toEqual([
        { field: 'partyId', rule: 'required' },
      ])
    }
    for (const validate of [validateInvitation, validateMemberChange, validateRoleChoice]) {
      expect(rulesOf(validate, { ...invitation, ...change, partyId: 'x' })).toEqual([
        { field: 'partyId', rule: 'invalid' },
      ])
    }
  })
})

describe('expectActive', () => {
  it.each([true, false])('%s is passed on as it is', (expectActive) => {
    expect(validateMemberChange({ ...change, expectActive })).toMatchObject({
      ok: true,
      value: { expectActive },
    })
  })

  it('must be there and be true or false; nothing is taken for either', () => {
    const expected = [{ field: 'id', rule: 'invalid' }]
    expect(rulesOf(validateMemberChange, without(change, 'expectActive'))).toEqual(expected)
    for (const expectActive of [undefined, null, 0, 1, '', 'true', 'false', [], {}]) {
      expect(rulesOf(validateMemberChange, { ...change, expectActive })).toEqual(expected)
    }
  })
})

it('every problem is reported at once, in the order of the form, without a value', () => {
  expect(validateInvitation({})).toEqual({
    ok: false,
    fields: [
      { field: 'id', rule: 'invalid' },
      { field: 'email', rule: 'required' },
      { field: 'roleKeys', rule: 'required' },
      { field: 'partyId', rule: 'required' },
    ],
  })
})

it('a field nobody asked for is not passed on', () => {
  expect(validateUserId({ userId: ID, role: 'owner' })).toEqual({ ok: true, value: { userId: ID } })
})
