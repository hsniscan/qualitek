import { describe, expect, it } from 'vitest'
import { invitation, member, party, projectPeople, projectRole } from '../test/people-fixtures.ts'
import {
  asksAboutSeeingAll,
  blockedBy,
  checkChoice,
  daysLeft,
  hasChoice,
  heldByParty,
  idleRoles,
  leavesNoManager,
  possible,
  toggled,
} from './choice.ts'

const main = party({ id: 'main' })
const sub = party({ id: 'sub', kind: 'subcontractor' })
const client = party({ id: 'client', kind: 'client' })
const third = party({ id: 'third', kind: 'third_party' })
const parties = [main, sub, client, third]
const plain = projectRole({ key: 'plain', seesAll: false })
const boss = projectRole({ key: 'boss', restricted: true, admin: true })
// It invites people, or spends on AI, and still does not change the roles.
const host = projectRole({ key: 'host', restricted: true })
const outside = projectRole({ key: 'outside', admin: true, needsParty: true })
const crew = projectRole({
  key: 'crew',
  partyKind: 'subcontractor',
  needsParty: true,
  seesAll: false,
})
const reader = projectRole({ key: 'reader', partyKind: 'any', seesAll: true })
// A role of another side: it sees everything and needs its party all the same.
const watcher = projectRole({ key: 'watcher', partyKind: 'client', needsParty: true })
const roles = [plain, boss, crew, reader, watcher, host, outside]
const people = projectPeople({ parties, roles, members: [] })

describe('blockedBy', () => {
  it.each([
    [plain, main, null],
    [plain, sub, 'party_kind'],
    [reader, third, null],
    [crew, sub, null],
    [crew, null, 'needs_party'],
    [plain, null, null],
    [watcher, null, 'needs_party'],
    [watcher, client, null],
    [watcher, main, 'party_kind'],
    [{ ...plain, assignable: false }, main, 'restricted'],
    [{ ...plain, assignable: false }, sub, 'restricted'],
  ] as const)('%#', (role, chosen, reason) => {
    expect(blockedBy(role, chosen)).toBe(reason)
  })

  it('asks only the server whether a role may be given, not whether it is a management role', () => {
    expect(blockedBy(boss, main)).toBeNull()
    expect(blockedBy({ ...plain, restricted: false, assignable: false }, main)).toBe('restricted')
  })
})

describe('possible', () => {
  it('leaves out roles and a party the project no longer has', () => {
    expect(possible(people, { partyId: 'main', roleKeys: ['gone', 'plain'] })).toEqual({
      partyId: 'main',
      roleKeys: ['plain'],
    })
    expect(possible(people, { partyId: 'gone', roleKeys: ['crew', 'plain'] })).toEqual({
      partyId: null,
      roleKeys: ['plain'],
    })
  })

  it('drops a role that needs a party when there is none, whatever it sees', () => {
    expect(possible(people, { partyId: null, roleKeys: ['watcher', 'plain'] })).toEqual({
      partyId: null,
      roleKeys: ['plain'],
    })
  })

  it('drops roles that do not go with the party', () => {
    expect(possible(people, { partyId: 'sub', roleKeys: ['plain', 'reader'] }).roleKeys).toEqual([
      'reader',
    ])
  })
})

describe('heldByParty', () => {
  it.each([
    ['no party', null, ['crew', 'watcher']],
    ['a party the project no longer has', 'gone', ['crew', 'watcher']],
    ['a party of another kind', 'sub', ['plain', 'watcher']],
    ['the party of one of them', 'client', ['plain', 'crew']],
  ])('the roles that %s keeps from being chosen', (_label, partyId, held) => {
    const roleKeys = ['watcher', 'crew', 'reader', 'plain', 'no_such_role']
    expect(heldByParty(people, { partyId, roleKeys })).toEqual(held)
  })

  it('says nothing of a role this person may not give at all', () => {
    const closed = { ...people, roles: roles.map((role) => ({ ...role, assignable: false })) }
    expect(heldByParty(closed, { partyId: null, roleKeys: ['watcher'] })).toEqual([])
  })
})

it('idleRoles: what gives nothing to an active member without a party', () => {
  const roleKeys = ['watcher', 'reader', 'crew']
  const old = member({ partyId: null, roleKeys })
  expect(idleRoles(people, old)).toEqual(['crew', 'watcher'])
  expect(idleRoles(people, { ...old, partyId: 'client' })).toEqual([])
  expect(idleRoles(people, { ...old, active: false })).toEqual([])
})

it('toggled takes a role in and out without touching the choice it was given', () => {
  const before = { partyId: 'main', roleKeys: ['plain'] } as const
  expect(toggled(before, 'reader').roleKeys).toEqual(['plain', 'reader'])
  expect(toggled(before, 'plain').roleKeys).toEqual([])
  expect(before.roleKeys).toEqual(['plain'])
})

describe('asksAboutSeeingAll', () => {
  it.each([
    ['main', false],
    ['client', false],
    ['sub', true],
    ['third', true],
    [null, false],
  ] as const)('a role that sees everything, for party %s: %s', (partyId, asked) => {
    expect(asksAboutSeeingAll(people, { partyId, roleKeys: ['reader'] })).toBe(asked)
    expect(asksAboutSeeingAll(people, { partyId, roleKeys: ['crew'] })).toBe(false)
  })
})

describe('checkChoice', () => {
  it('asks for the party first, then for a role', () => {
    const nothing = { partyId: null, roleKeys: [] }
    expect(checkChoice(nothing, false)).toEqual([{ field: 'partyId', rule: 'required' }])
    expect(checkChoice(nothing, true)).toEqual([{ field: 'roleKeys', rule: 'required' }])
    expect(checkChoice({ partyId: 'main', roleKeys: ['plain'] }, false)).toEqual([])
  })
})

describe('leavesNoManager', () => {
  const one = member({ id: 'one', roleKeys: ['boss', 'plain'] })
  const other = member({ id: 'other', roleKeys: ['boss'] })
  const withMembers = (...members: (typeof one)[]): typeof people => ({ ...people, members })

  it('is about the last active member who may change the roles', () => {
    expect(leavesNoManager(withMembers(one), one)).toBe(true)
    expect(leavesNoManager(withMembers(one, other), one)).toBe(false)
    expect(leavesNoManager(withMembers(one, { ...other, active: false }), one)).toBe(true)
    expect(leavesNoManager(withMembers(one, { ...other, roleKeys: ['plain'] }), one)).toBe(true)
  })

  it('says nothing about someone who has no such role, or keeps one', () => {
    const plainMember = member({ id: 'one', roleKeys: ['plain'] })
    expect(leavesNoManager(withMembers(plainMember), plainMember)).toBe(false)
    expect(leavesNoManager(withMembers(one), one, { ...one, roleKeys: ['boss'] })).toBe(false)
    expect(leavesNoManager(withMembers(one), one, { ...one, roleKeys: ['plain'] })).toBe(true)
    const gone = { ...one, active: false }
    expect(leavesNoManager(withMembers(gone), gone)).toBe(false)
  })

  it('does not count management permission of another sort', () => {
    const inviting = { ...other, roleKeys: ['host'] }
    expect(leavesNoManager(withMembers(one, inviting), one)).toBe(true)
    expect(leavesNoManager(withMembers(inviting), inviting)).toBe(false)
    expect(leavesNoManager(withMembers(one), one, { ...one, roleKeys: ['host'] })).toBe(true)
  })

  it('does not count a role that waits for a party, as the server does not', () => {
    const waiting = { ...other, roleKeys: ['outside'], partyId: null }
    expect(leavesNoManager(withMembers(one, waiting), one)).toBe(true)
    expect(leavesNoManager(withMembers(one, { ...waiting, partyId: 'sub' }), one)).toBe(false)
    expect(leavesNoManager(withMembers(waiting), waiting)).toBe(false)
    const stays = { roleKeys: ['outside'], partyId: null }
    expect(leavesNoManager(withMembers(one), one, stays)).toBe(true)
    expect(leavesNoManager(withMembers(one), one, { ...stays, partyId: 'sub' })).toBe(false)
  })
})

it('hasChoice compares roles in any order, and only on an active member', () => {
  const someone = member({ roleKeys: ['a', 'b'], partyId: 'main' })
  expect(hasChoice(someone, { roleKeys: ['b', 'a'], partyId: 'main' })).toBe(true)
  expect(hasChoice(someone, { roleKeys: ['a'], partyId: 'main' })).toBe(false)
  expect(hasChoice(someone, { roleKeys: ['a', 'b'], partyId: 'sub' })).toBe(false)
  expect(hasChoice({ ...someone, active: false }, { roleKeys: ['a', 'b'], partyId: 'main' })).toBe(
    false,
  )
})

describe('daysLeft', () => {
  const { expiresAt } = invitation()
  const end = new Date(expiresAt).getTime()
  const hour = 60 * 60 * 1000
  it.each([
    [7 * 24 * hour, 7],
    [7 * 24 * hour - 1, 7],
    [24 * hour + 1, 2],
    [24 * hour, 1],
    [1, 1],
    // The server says it is open; a clock that is a little ahead must not say "0 days".
    [-hour, 1],
  ])('%d ms before the end: %d', (before, days) => {
    expect(daysLeft(expiresAt, end - before)).toBe(days)
  })

  it('does not show NaN for a date it cannot read', () => {
    expect(daysLeft('yakında', end)).toBe(1)
  })
})
