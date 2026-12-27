// A column that is opened to a role outside the house while it is added (decision 0031, "6b-3'ün tarifi"): how it is
// written into the role, who can open it to whom, and that nobody can give here what they could not give on the page of the
// roles.
import type { JsonObject } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import {
  accessDiff,
  checkOpened,
  compileAccess,
  isOutdated,
  planAddColumn,
  planRoleChange,
} from '../../src/index.ts'
import type {
  AccessPerson,
  ColumnRight,
  NewColumn,
  OpenColumn,
  OutsideRole,
  RoleChange,
} from '../../src/index.ts'
import { random } from '../db/random-world.ts'
import { grantsOf } from '../roles/support.ts'
import { change, person, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  accessOf,
  added,
  COLUMN,
  expectOnlyTheField,
  FIELD,
  idsOf,
  JOINTS,
  MANAGER,
  OWNER,
} from './support.ts'

const HOUSE = { party_kind: 'main_contractor' }
const CLIENT = { party_kind: 'client' }
const FIRM = { party_kind: 'subcontractor', party_scope: 'own' }
const POWER = { definition: 'edit', manage_users: true }
const joint = (...actions: string[]): object => ({ records: { joint: ['read', ...actions] } })

const ROLES: Readonly<Record<string, object>> = {
  manager: MANAGER,
  // the manager of another company, who has a role outside the house
  adviser: role({ label: named('adviser'), ...CLIENT, ...POWER, ...joint('create', 'update') }),
  // one of the house who manages and only reads the joints
  overseer: role({ label: named('overseer'), ...HOUSE, ...POWER, ...joint() }),
  clerk: role({ label: named('clerk'), ...HOUSE, ...joint('update') }),
  firm: role({ label: named('firm'), ...FIRM, ...joint('update') }),
  names: role({
    ...{ label: named('names'), ...CLIENT, ...joint('update', 'export') },
    ...{ visible_fields: { joint: ['zone'] }, readonly_fields: { joint: ['zone'] } },
  }),
  reader: role({ label: named('reader'), ...CLIENT, ...joint() }),
  helper: role({ label: named('helper'), ...FIRM, party_scope: 'assigned', ...joint() }),
  elsewhere: role({ label: named('elsewhere'), ...CLIENT, records: { plan: ['read'] } }),
  no_module: role({ label: named('no_module'), ...CLIENT, modules: ['papers'], ...joint() }),
}
const base = change(
  JOINTS,
  ...['writer', 'opener', 'fixer', 'looker'].map((id) => ({ at: ['roles', id], remove: true })),
  ...Object.entries(ROLES).map(([id, set]) => ({ at: ['roles', id], set })),
)
const by = (...roles: string[]): AccessPerson => person(roles, { people: 'manager' })
const open = (one: string, may: ColumnRight): OpenColumn => ({ role: one, may })

/** Of the made-up roles alone: those of the other tests are in the definition too. */
const outsideOf = (
  who: AccessPerson,
  opened: readonly OpenColumn[] = [],
  definition = base,
): Readonly<Record<string, OutsideRole>> =>
  Object.fromEntries(
    added(definition, { by: who, open: opened }).effect.outside.map((one) => [one.role, one]),
  )
const mayOf = (who: AccessPerson, definition = base): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(outsideOf(who, [], definition))
      .filter(([id]) => id in ROLES)
      .map(([id, { may }]) => [id, may.join(' ')]),
  )
const answer = (
  opened: readonly OpenColumn[],
  who: AccessPerson = OWNER,
  definition = base,
): unknown => {
  const add = { view: 'joints', column: COLUMN, open: opened }
  const plan = planAddColumn(definition, add, idsOf(FIELD), who)
  return plan.ok ? 'added' : plan
}
const NOT_OPEN = { ok: false, code: 'validation_failed', problems: [{ at: 'open', rule: 'enum' }] }
const listsOf = (definition: JsonObject, id: string): object => {
  const lists = ['hidden_fields', 'readonly_fields', 'visible_fields'].flatMap((list) => {
    const paths = get(get(get(get(definition, 'roles'), id), list), 'joint')
    return paths === undefined ? [] : [[list, paths]]
  })
  return Object.fromEntries(lists) as object
}

it('the made-up roles are valid', () => {
  expect(isOutdated(base)).toBe(false)
})

describe('how it is written', () => {
  it('hidden, seen or written: one line for each, and the lists it had stay', () => {
    const shown = { visible_fields: ['zone', FIELD], readonly_fields: ['zone'] }
    const { definition } = added(base, { open: [open('firm', 'write'), open('names', 'write')] })
    expect(listsOf(definition, 'firm')).toEqual({})
    expect(listsOf(definition, 'names')).toEqual(shown)
    expect(listsOf(definition, 'reader')).toEqual({ hidden_fields: [FIELD] })

    const seen = added(base, { open: [open('reader', 'see'), open('names', 'see')] }).definition
    expect(listsOf(seen, 'reader')).toEqual({ readonly_fields: [FIELD] })
    expect(listsOf(seen, 'names')).toEqual({ ...shown, readonly_fields: ['zone', FIELD] })
    expect(listsOf(seen, 'firm')).toEqual({ hidden_fields: [FIELD] })
    // the house is written as it always was
    for (const one of [definition, seen])
      for (const id of ['manager', 'clerk'])
        expect(get(one['roles'], id)).toEqual(get(base['roles'], id))
  })

  it('gives a right on this field and on nothing else, and takes none', () => {
    const { definition } = added(base, { open: [open('firm', 'write'), open('names', 'see')] })
    expectOnlyTheField(base, definition)
    const diffs = accessDiff(base, definition)
    const outside = diffs.filter(({ role: id }) => ['firm', 'names', 'reader'].includes(id))
    expect(outside.map(({ role: id, gained }) => [id, gained])).toEqual([
      ['firm', ['read', 'update'].map((action) => fieldRight(action))],
      ['names', ['read', 'export'].map((action) => fieldRight(action))],
    ])
    expect(diffs.flatMap(({ lost }) => lost)).toEqual([])
  })
  const fieldRight = (action: string): object => ({
    ...{ kind: 'field', type: 'joint', action, path: FIELD },
  })

  it('one that sees it does not write it, not even when somebody lets it change the records', () => {
    const { definition } = added(base, { open: [open('reader', 'see'), open('names', 'see')] })
    const may = (from: JsonObject, id: string): readonly boolean[] => {
      const permit = accessOf(from, id).record('joint', 'update')?.permits[0]
      return [permit?.visible.has(FIELD) === true, permit?.writable.has(FIELD) === true]
    }
    expect(may(definition, 'names')).toEqual([true, false])
    const asked: RoleChange = {
      ...{ kind: 'grants', role: 'reader' },
      grants: grantsOf('reader', joint('update'), definition),
    }
    const later = planRoleChange(definition, asked, { person: OWNER, newRole: 'x' })
    if (!later.ok) throw new Error(later.code)
    expect(may(later.definition, 'reader')).toEqual([true, false])
    // the other fields are written from then on
    const permit = accessOf(later.definition, 'reader').record('joint', 'update')?.permits[0]
    expect(permit?.writable.has('zone')).toBe(true)
  })
})

describe('what the page before it is saved says of the roles outside', () => {
  it('those that read the records, on which of them, and what becomes of the column', () => {
    const outside = outsideOf(OWNER, [open('firm', 'write'), open('helper', 'see')])
    const told = Object.entries(outside).filter(([id]) => id in ROLES)
    expect(Object.fromEntries(told)).toEqual({
      adviser: line('adviser', 'all', ['see', 'write'], 'nothing'),
      firm: line('firm', 'own', ['see', 'write'], 'write'),
      helper: line('helper', 'assigned', ['see'], 'see'),
      names: line('names', 'all', ['see', 'write'], 'nothing'),
      reader: line('reader', 'all', ['see'], 'nothing'),
    })
  })
  const line = (id: string, reach: string, may: readonly string[], gets: string): object => ({
    ...{ role: id, label: named(id), reach, may, gets },
  })

  it('and they stand in the lists of before as well', () => {
    const { effect } = added(base, { open: [open('firm', 'write'), open('helper', 'see')] })
    const ids = (all: readonly { readonly role: string }[]): readonly string[] =>
      all.map((one) => one.role).filter((id) => id in ROLES)
    expect(ids(effect.sees).toSorted()).toEqual(['clerk', 'firm', 'helper', 'manager', 'overseer'])
    expect(ids(effect.writes).toSorted()).toEqual(['clerk', 'firm', 'manager'])
    expect(ids(effect.hidden).toSorted()).toEqual(['adviser', 'names', 'reader'])
  })
})

describe('to whom it cannot be opened', () => {
  it.each<[string, readonly OpenColumn[]]>([
    ['a role that is not there', [open('nobody', 'see')]],
    ['one of the prototype', [open('constructor', 'see')]],
    ['one of the house', [open('clerk', 'write')]],
    ['one that does not read the records', [open('elsewhere', 'see')]],
    ['one that has not the module', [open('no_module', 'see')]],
    ['one twice', [open('firm', 'see'), open('firm', 'see')]],
    ['one twice, differently', [open('firm', 'see'), open('firm', 'write')]],
    ['writing, where the role changes no record', [open('reader', 'write')]],
    ['writing, where one of two changes none', [open('firm', 'write'), open('helper', 'write')]],
  ])('%s: refused, and all of them in the same words', (_what, opened) => {
    expect(answer(opened)).toEqual(NOT_OPEN)
  })

  it('a role that opens records and changes none may write it in a new one', () => {
    const opener = change(base, {
      at: ['roles', 'reader', 'records'],
      set: { plan: ['read'], piece: ['read'], hand: ['read'], joint: ['read', 'create'] },
    })
    expect(answer([open('reader', 'write')], OWNER, opener)).toBe('added')
  })
})

describe('who can open it', () => {
  const ALL = { adviser: 'see write', firm: 'see write', names: 'see write' }
  const READERS = { helper: 'see', reader: 'see' }
  const NOTHING = { adviser: '', firm: '', names: '', helper: '', reader: '' }

  it.each<[string, AccessPerson, Readonly<Record<string, string>>]>([
    ['the owner of the account, to all', OWNER, { ...ALL, ...READERS }],
    [
      'a manager of the house, but not to a role with power; `names` could take the records out',
      by('manager'),
      { ...ALL, ...READERS, adviser: '', names: '' },
    ],
    [
      'one who only reads them, reading alone',
      by('overseer'),
      { ...NOTHING, ...READERS, firm: 'see' },
    ],
    ['a manager of another company, to nobody', by('adviser'), NOTHING],
    ['nor with another role from outside', by('adviser', 'names'), NOTHING],
    [
      'with a role in the house, what that one gives',
      by('adviser', 'clerk'),
      {
        ...{ ...ALL, ...READERS, adviser: '', names: '' },
      },
    ],
    [
      'a manager who has one of them himself, not to that one',
      by('manager', 'firm'),
      {
        ...{ ...ALL, ...READERS, adviser: '', names: '', firm: '' },
      },
    ],
    ['one who does not manage, to nobody', by('clerk'), NOTHING],
    ['one whose membership has ended', { ...by('manager'), isMember: false }, NOTHING],
  ])('%s', (_who, who, may) => {
    expect(mayOf(who)).toEqual(may)
    for (const [id, rights] of Object.entries(may))
      for (const right of ['see', 'write'] as const) {
        const expected = rights.split(' ').includes(right) ? 'added' : NOT_OPEN
        expect(answer([open(id, right)], who), `${id} ${right}`).toEqual(expected)
      }
  })

  it('is told the same whatever else is opened with it', () => {
    const [closed, wide] = [[], [open('firm', 'write'), open('reader', 'see')]].map((opened) =>
      Object.values(outsideOf(by('manager'), opened)).map((one) => [one.role, one.may]),
    )
    expect(wide).toEqual(closed)
  })

  it('is asked again under the lock, with the roles the person has then', () => {
    const plan = added(base, { by: by('manager'), open: [open('firm', 'write')] })
    expect(checkOpened(plan, by('manager'))).toBeNull()
    expect(checkOpened(plan, OWNER)).toBeNull()
    for (const now of [by('manager', 'firm'), by('adviser'), by('overseer'), by('clerk')])
      expect(checkOpened(plan, now)).toEqual(NOT_OPEN)
    // where nothing was opened there is nothing to ask
    expect(checkOpened(added(base, { by: by('manager') }), by('clerk'))).toBeNull()
  })

  it('it is what the page of the roles would let the same person give afterwards', () => {
    const next = random(633)
    const some = <T>(all: readonly T[], share: number): T[] => all.filter(() => next() < share)
    const actions = ['create', 'update', 'export', 'import', 'delete']
    let [given, kept] = [0, 0]
    for (let round = 0; round < 60; round += 1) {
      const records = { plan: ['read'], piece: ['read'], hand: ['read'] }
      const ids = ['manager', 'adviser', 'overseer', 'clerk', 'names', 'reader']
      const mixed = change(
        base,
        ...ids.map((id) => ({
          at: ['roles', id, 'records'],
          set: { ...records, joint: ['read', ...some(actions, 0.5)] },
        })),
      )
      if (isOutdated(mixed)) continue
      const who = by(...some(ids, 0.35))
      const { definition, effect } = added(mixed, { by: who })
      for (const { role: id, may } of effect.outside)
        for (const right of ['see', 'write'] as const) {
          const joints = (get(get(get(mixed['roles'], id), 'records'), 'joint') ?? []) as string[]
          const isWriter = ['create', 'update'].some((action) => joints.includes(action))
          const there = planRoleChange(definition, opens(definition, id, right), {
            ...{ person: who, newRole: 'x' },
          })
          const expected = there.ok && (right === 'see' || isWriter)
          const at = `round ${String(round)}: ${who.roleKeys.join(' ')} to ${id}, ${right}`
          expect(may.includes(right), at).toBe(expected)
          if (expected) given += 1
          else kept += 1
        }
    }
    expect(Math.min(given, kept)).toBeGreaterThan(40)
  }, 120_000)
  /** The role as that page would write it: the column taken out of what is hidden, and shown where it names that. */
  const opens = (definition: JsonObject, id: string, right: ColumnRight): RoleChange => {
    const lists = listsOf(definition, id) as Record<string, readonly string[] | undefined>
    const { hidden_fields: hidden = [], readonly_fields: closed = [], visible_fields } = lists
    const more = {
      hidden_fields: { joint: hidden.filter((path) => path !== FIELD) },
      readonly_fields: { joint: [...closed, ...(right === 'see' ? [FIELD] : [])] },
      ...(visible_fields ? { visible_fields: { joint: [...visible_fields, FIELD] } } : {}),
    }
    return { kind: 'grants', role: id, grants: grantsOf(id, more, definition) }
  }
})

describe('a party in it', () => {
  it('opens no record: whose a record is, is read from the fields it was read from', () => {
    const column: Partial<NewColumn> = { type: 'party', label: 'PWHT company' }
    const { definition } = added(base, { ...column, open: [open('firm', 'write')] })
    const waysOf = (from: JsonObject): unknown =>
      ['firm', 'helper'].map((id) =>
        ['read', 'update'].map((action) => {
          const compiled = compileAccess(from).roles.get(id)?.records.get('joint')
          return compiled?.reach(action as 'read')
        }),
      )
    expect(waysOf(definition)).toEqual(waysOf(base))
    expect(JSON.stringify(waysOf(base))).toMatch(/owner/u)
    expect(JSON.stringify(waysOf(definition))).not.toContain(FIELD)
    const joints = (from: JsonObject): unknown => {
      const type = get(from['record_types'], 'joint')
      return [get(type, 'party_field'), get(type, 'party_access')]
    }
    expect(joints(definition)).toEqual(joints(base))
  })
})
