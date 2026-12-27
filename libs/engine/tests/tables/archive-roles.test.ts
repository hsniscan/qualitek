// Who sees a column that comes back (decision 0031 §9, K25; decision 143). Of another company: whoever saw it on the day it
// went, and nobody else, whatever happened to the role meanwhile. Of the house: whoever it was not hidden from by name.
import { validateDefinition } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { get, strings } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import { compileAccess, planArchiveColumn, planRestoreColumn } from '../../src/index.ts'
import type { StandingEffect } from '../../src/index.ts'
import { change, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import { added, expectSameDefinition, FIELD, gone, JOINTS, returned } from './support.ts'

const READS = { joint: ['read'], plan: ['read'] }
const outside = (more: object = {}): object =>
  role({ label: named('outside'), party_kind: 'client', records: READS, ...more })
const house = (more: object = {}): object =>
  role({ label: named('house'), party_kind: 'main_contractor', records: READS, ...more })
const as = (id: string, set: object): FixtureOp => ({ at: ['roles', id], set })
const without = (id: string): FixtureOp => ({ at: ['roles', id], remove: true })

/** A field of the package, and one that was added in the project: hidden from every role that is not of the house. */
const KINDS: readonly (readonly [string, string])[] = [
  ['a column of the package', 'span'],
  ['an added column', FIELD],
]
const BASE = added(JOINTS).definition

const seesIt = (definition: JsonObject, id: string, field: string): boolean => {
  const record = compileAccess(definition).roles.get(id)?.records.get('joint')
  return record?.hasModule === true && record.actions.has('read') && record.visible.has(field)
}
const listOf = (definition: JsonObject, id: string, list: string): readonly string[] | null => {
  const all = get(get(get(definition['roles'], id), list), 'joint')
  return all === undefined ? null : strings(all)
}
interface Story {
  /** On the day the column goes. */
  readonly was?: object
  /** On the day it comes back. */
  readonly is?: object
}
/** The role as it was, the column gone, the role as it is, the column back. */
function told(field: string, { was, is }: Story): JsonObject {
  const before = was === undefined ? BASE : change(BASE, as('one', was))
  const away = gone(before, field)
  const after = is === undefined ? change(away, without('one')) : change(away, as('one', is))
  const back = returned(after, field)
  expect(validateDefinition(back)).toEqual([])
  return back
}

describe('somebody of another company', () => {
  const hides = (field: string): object => ({ hidden_fields: { joint: [field] } })

  it.each(KINDS)('does not see %s that was closed on the day it went', (_name, field) => {
    const cases: readonly [string, object][] = [
      ['hidden by name', outside(hides(field))],
      ['not among the fields it is shown', outside({ visible_fields: { joint: ['zone'] } })],
      ['shown no field at all', outside({ visible_fields: { joint: [] } })],
      ['did not read the records', outside({ records: { plan: ['read'] } })],
      ['did not have the module', outside({ modules: ['papers', 'site'] })],
    ]
    for (const [reason, was] of cases) {
      const back = told(field, { was, is: outside() })
      expect(seesIt(back, 'one', field), reason).toBe(false)
      expect(listOf(back, 'one', 'hidden_fields'), reason).toEqual([field])
    }
  })

  it.each(KINDS)('does not see %s in a role that was made meanwhile', (_name, field) => {
    const back = told(field, { is: outside() })
    expect(seesIt(back, 'one', field)).toBe(false)
    expect(listOf(back, 'one', 'hidden_fields')).toEqual([field])
    // also of the house, but for some of the records only, or for any company
    for (const kind of [
      { party_kind: 'main_contractor', party_scope: 'own', records: { joint: ['read'] } },
      { party_kind: 'any' },
      { party_kind: 'third_party' },
    ])
      expect(seesIt(told(field, { is: outside(kind) }), 'one', field)).toBe(false)
  })

  it('is given an added column by nobody who lets it read the records later', () => {
    const is = outside({ records: { plan: ['read'] } })
    const back = told(FIELD, { is })
    expect(listOf(back, 'one', 'hidden_fields')).toEqual([FIELD])
    const later = change(back, { at: ['roles', 'one', 'records'], set: READS })
    expect(seesIt(later, 'one', FIELD)).toBe(false)
    // a column of the package is hidden from who would see it now
    expect(listOf(told('span', { is }), 'one', 'hidden_fields')).toBeNull()
  })

  it.each(KINDS)('sees %s that it saw', (_name, field) => {
    for (const was of [outside(), outside({ visible_fields: { joint: ['zone', field] } })]) {
      expect(seesIt(told(field, { was, is: was }), 'one', field)).toBe(true)
      // the role as it is written once the column is gone
      const names = 'visible_fields' in was ? { visible_fields: { joint: ['zone'] } } : {}
      const back = told(field, {
        was,
        is: outside({ ...names, records: { ...READS, hand: ['read'] } }),
      })
      expect(seesIt(back, 'one', field)).toBe(true)
      expect(listOf(back, 'one', 'hidden_fields')).toBeNull()
    }
  })

  it('is not given a list of what it sees by it: it would see nothing else', () => {
    const was = outside({ visible_fields: { joint: ['zone', 'span'] } })
    const back = told('span', { was, is: outside() })
    expect(listOf(back, 'one', 'visible_fields')).toBeNull()
    expect(seesIt(back, 'one', 'zone') && seesIt(back, 'one', 'span')).toBe(true)
  })

  it('that has a list of what it sees since then is not given the column in it', () => {
    const is = outside({ visible_fields: { joint: ['zone'] } })
    const back = told('span', { was: outside(), is })
    expect(listOf(back, 'one', 'visible_fields')).toEqual(['zone'])
    expect(seesIt(back, 'one', 'span')).toBe(false)
  })

  it('may still not write what it could only read', () => {
    const was = outside({ readonly_fields: { joint: ['span', 'zone'] } })
    const back = told('span', { was, is: outside() })
    expect(listOf(back, 'one', 'readonly_fields')).toEqual(['span'])
  })
})

describe('somebody of the house', () => {
  it.each(KINDS)(
    'sees %s, also in a role that was made meanwhile or did not read it',
    (_n, field) => {
      const others = [
        undefined,
        house({ records: { plan: ['read'] } }),
        house({ modules: ['papers', 'site'] }),
        house(),
      ]
      for (const was of others) {
        const back = told(field, { ...(was === undefined ? {} : { was }), is: house() })
        expect(seesIt(back, 'one', field)).toBe(true)
        expect(listOf(back, 'one', 'hidden_fields')).toBeNull()
      }
    },
  )

  it.each(KINDS)('is given %s in a list of what it sees that is new', (_name, field) => {
    const is = house({ visible_fields: { joint: ['zone'] } })
    for (const was of [undefined, house()]) {
      const back = told(field, { ...(was === undefined ? {} : { was }), is })
      expect(listOf(back, 'one', 'visible_fields')).toEqual(['zone', field])
      expect(seesIt(back, 'one', field)).toBe(true)
    }
  })

  it.each(KINDS)(
    'does not see %s that its list left out, or that was hidden by name',
    (_n, field) => {
      const listed = house({ visible_fields: { joint: ['zone'] } })
      const back = told(field, { was: listed, is: listed })
      expect(listOf(back, 'one', 'visible_fields')).toEqual(['zone'])
      expect(seesIt(back, 'one', field)).toBe(false)
      const was = house({ hidden_fields: { joint: [field] } })
      for (const is of [house(), listed]) {
        const hidden = told(field, { was, is })
        expect(listOf(hidden, 'one', 'hidden_fields')).toEqual([field])
        expect(listOf(hidden, 'one', 'visible_fields')).toEqual(is === listed ? ['zone'] : null)
        expect(seesIt(hidden, 'one', field)).toBe(false)
      }
    },
  )
})

describe('the roles of a column that comes back', () => {
  it.each(KINDS)('are written the same when nothing happened meanwhile: %s', (_name, field) => {
    const names = ['hidden_fields', 'readonly_fields', 'visible_fields']
    const lists = names.flatMap((list) => [
      {},
      { [list]: { joint: [field] } },
      { [list]: { joint: ['zone'] } },
    ])
    const roles = [house, outside].flatMap((make) =>
      lists.flatMap((more) => [make(more), make({ ...more, records: { plan: ['read'] } })]),
    )
    const base = change(BASE, ...roles.map((one, i) => as(`role_${String(i)}`, one)))
    expect(validateDefinition(base)).toEqual([])
    expectSameDefinition(returned(gone(base, field), field), base)
  })

  it('are written the same also where the list of what is shown names what is hidden by name', () => {
    const lists = {
      hidden_fields: { joint: ['size', 'volume'] },
      visible_fields: { joint: ['zone', 'volume'] },
    }
    const base = change(BASE, as('one', house(lists)), as('two', outside(lists)))
    expect(validateDefinition(base)).toEqual([])
    expectSameDefinition(returned(gone(base, 'volume'), 'volume'), base)
  })

  it('may be gone: a role that was removed does not come back', () => {
    const back = told('span', { was: outside({ hidden_fields: { joint: ['span'] } }) })
    expect(get(back['roles'], 'one')).toBeUndefined()
  })

  it('are told as they are then', () => {
    const away = gone(change(BASE, as('one', outside())), 'span')
    const later = change(
      away,
      as('two', outside()),
      as('three', house()),
      as('blind', house({ records: {} })),
    )
    const plan = planRestoreColumn(later, { view: 'joints', field: 'span' })
    if (!plan.ok) throw new Error(JSON.stringify(plan))
    const ids = (part: 'sees' | 'hidden'): readonly string[] =>
      (plan.effect satisfies StandingEffect)[part].map(({ role: id }) => id)
    expect(ids('sees')).toEqual(['writer', 'opener', 'fixer', 'looker', 'one', 'three'])
    expect(ids('hidden')).toEqual(['two'])
  })
})

describe('a column that is worked out from one that was hidden meanwhile', () => {
  const shows = (more: object = {}): object => ({
    visible_fields: { joint: ['zone', 'volume'] },
    ...more,
  })
  // 'volume' is worked out from 'size'
  const SOURCE_HIDDEN = { visible_fields: { joint: ['zone'] } }

  it('comes back all the same, and is put in no list that could not show it', () => {
    const was = { visible_fields: { joint: ['zone', 'size', 'volume'] } }
    for (const make of [outside, house]) {
      const back = told('volume', { was: make(was), is: make(SOURCE_HIDDEN) })
      expect(listOf(back, 'one', 'visible_fields')).toEqual(['zone'])
      expect(seesIt(back, 'one', 'volume')).toBe(false)
    }
    // the list is new, and the role is of the house
    const back = told('volume', { was: house(), is: house(SOURCE_HIDDEN) })
    expect(listOf(back, 'one', 'visible_fields')).toEqual(['zone'])
    // no list may show it
    expect(validateDefinition(change(BASE, as('one', house(shows()))))).not.toEqual([])
  })

  it('is put in no list when nobody can follow what it is worked out from', () => {
    // the validator does not look for the field in the formula of the metric
    const lost = {
      cases: [
        { when: { field: 'gone', is: 1 }, value: 1 },
        { otherwise: true, value: 0 },
      ],
    }
    const jobs = { module: 'jobs', label: named('made up'), record_type: 'joint' }
    const definition = change(
      BASE,
      { at: ['metrics', 'made'], set: { ...jobs, group_by: ['piece'], formula: lost } },
      {
        at: ['record_types', 'piece', 'fields', 'share'],
        set: { type: 'rollup', label: named('share'), metric: 'made', by: 'joint.piece' },
      },
      {
        at: ['views', 'pieces'],
        set: {
          ...{ ...jobs, record_type: 'piece', type: 'grid', edit: 'inline' },
          columns: ['piece_no', 'share'],
        },
      },
      { at: ['modules', 'jobs', 'menu'], set: ['joints', 'pieces'] },
    )
    expect(validateDefinition(definition)).toEqual([])
    const is = house({
      records: { ...READS, piece: ['read'] },
      visible_fields: { piece: ['piece_no'] },
    })
    const later = change(gone(definition, 'share', 'pieces'), as('one', is))
    const back = returned(later, 'share', 'pieces')
    expect(get(get(get(back['roles'], 'one'), 'visible_fields'), 'piece')).toEqual(['piece_no'])
  })

  it('is hidden by name from whoever is new and of another company, whether or not that is needed today', () => {
    const is = outside({ hidden_fields: { joint: ['size'] } })
    const back = told('volume', { is })
    expect(listOf(back, 'one', 'hidden_fields')).toEqual(['size', 'volume'])
    const opened = change(back, { at: ['roles', 'one', 'hidden_fields', 'joint'], set: ['volume'] })
    expect(seesIt(opened, 'one', 'size')).toBe(true)
    expect(seesIt(opened, 'one', 'volume')).toBe(false)
  })
})

describe('what the archive says of the roles', () => {
  it('is that they saw it, whether they had a list, and which of them named it', () => {
    const definition = change(
      BASE,
      as(
        'one',
        house({ visible_fields: { joint: ['span'] }, readonly_fields: { joint: ['span'] } }),
      ),
      as('two', outside({ visible_fields: { joint: [] }, hidden_fields: { joint: ['span'] } })),
      as('three', house({ modules: [], records: {} })),
    )
    const plan = planArchiveColumn(definition, { view: 'joints', field: 'span' })
    if (!plan.ok) throw new Error(JSON.stringify(plan))
    const types = plan.definition['record_types']
    const archived = get(get(get(types, 'joint'), 'archived_fields'), 'span')
    expect(get(archived, 'roles')).toMatchObject({
      one: { sees: true, listed: true, in: ['readonly_fields', 'visible_fields'] },
      two: { sees: false, listed: true, in: ['hidden_fields'] },
      three: { sees: false, listed: false, in: [] },
    })
    // an empty list says that no field is shown, and one that is not there that all are
    expect(listOf(plan.definition, 'one', 'visible_fields')).toEqual([])
    expect(listOf(plan.definition, 'two', 'hidden_fields')).toEqual([])
  })
})
