// From which cells a record that is not there yet can be opened, by whom, and what is asked for it (decision 0024
// §10.1, §10.3, §7 S9). By hand from the definition in entry-fixture.ts: a joint is numbered by its plan, its piece and
// its own number, and a piece by its plan.
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { describe, expect, it } from 'vitest'
import type { Opens, ViewDefinition } from '../src/index.ts'
import { ENTRY, JOINT, JOINT_VIEW, jointsOf, RECORDS } from './entry-fixture.ts'
import { change, role, US } from './support.ts'
import { named } from './view-fixture.ts'

const OPENING = { ...RECORDS, plan: ['read', 'create'], piece: ['read', 'create'] }
const roleOf = (more: object = {}): FixtureOp => ({
  at: ['roles', 'founder'],
  set: role({ records: OPENING, ...more }),
})
const FOUND = change(ENTRY, roleOf())

const opensIn = ({ columns }: ViewDefinition): Readonly<Record<string, Opens>> =>
  Object.fromEntries(
    columns.flatMap(({ path, write }) =>
      write?.opens === undefined ? [] : [[path, write.opens] as const],
    ),
  )
const opened = (
  definition: JsonObject,
  roles: readonly string[] = ['founder'],
): Readonly<Record<string, Opens>> => opensIn(jointsOf(definition, roles))

const fieldOf = (type: string, name: string, def: object): FixtureOp => ({
  at: ['record_types', type, 'fields', name],
  set: { label: named(name), ...def },
})
const planWith = (name: string, def: object, ...more: readonly FixtureOp[]): JsonObject =>
  change(FOUND, fieldOf('plan', name, def), ...more)
/** What the window asks beside the number: the fields and whether each is needed. */
const asked = ({ form }: Opens): readonly (readonly [string, boolean])[] =>
  form.sections.flatMap(({ fields }) =>
    fields.map(({ path, item, rule }) => [
      item === undefined ? path : `${path} of ${item}`,
      rule.required,
    ]),
  )

const numberRule = { type: 'text', required: true, max: 500, inKey: true }
const emptyForm = (type: string): Opens['form'] => ({
  ...{ recordType: type, recordLabel: named(type), label: named(type) },
  ...{ sections: [], ranges: [], oneOf: [], sentence: null, lookups: [] },
})
const PLAN: Opens = {
  ...{ type: 'plan', label: named('plan') },
  number: { path: 'plan_no', label: named('plan_no'), rule: numberRule },
  form: emptyForm('plan'),
}
const PIECE: Opens = {
  ...{ type: 'piece', label: named('piece'), on: 'plan' },
  number: { path: 'piece_no', label: named('piece_no'), rule: numberRule },
  form: emptyForm('piece'),
}

describe('a record is opened from the cell of a link', () => {
  it('that is part of the number of the row, and from no other', () => {
    expect(opened(FOUND)).toEqual({ plan: PLAN, piece: PIECE })
  })

  it('and no longer when it is none, whatever the person may open', () => {
    const key: FixtureOp = { at: ['record_types', 'joint', 'key'], set: ['plan', 'joint_no'] }
    expect(Object.keys(opened(change(FOUND, key)))).toEqual(['plan'])
  })

  it('nor from one that says something of its own, which no cell can take', () => {
    const through = { share: { type: 'number', label: named('share') } }
    const more: FixtureOp = {
      ...{ at: ['record_types', 'joint', 'fields', 'piece', 'through'], set: through },
    }
    expect(Object.keys(opened(change(FOUND, more)))).toEqual(['plan'])
  })

  it('only by whoever opens records of its type', () => {
    expect(opened(ENTRY, ['writer'])).toEqual({})
    const only = (type: 'plan' | 'piece', ...actions: string[]): JsonObject =>
      change(FOUND, roleOf({ records: { ...OPENING, [type]: ['read', ...actions] } }))
    expect(Object.keys(opened(only('plan', 'update')))).toEqual(['piece'])
    expect(Object.keys(opened(only('piece')))).toEqual(['plan'])
  })

  it('by whoever changes joints and opens none too, and by nobody who only reads them', () => {
    const joint = (...actions: string[]): JsonObject =>
      change(FOUND, roleOf({ records: { ...OPENING, joint: actions } }))
    expect(Object.keys(opened(joint('read', 'update')))).toEqual(['plan', 'piece'])
    expect(opened(joint('read'))).toEqual({})
  })

  it('and nowhere in a project that is put away', () => {
    expect(opensIn(jointsOf(FOUND, ['founder'], { isKept: true }))).toEqual({})
  })

  it('not where the row does not say what it would stand on', () => {
    const hidden = change(FOUND, roleOf({ hidden_fields: { joint: ['plan'] } }))
    expect(opened(hidden)).toEqual({})
    const alone = { ...JOINT.fields, plan: undefined }
    const set = { ...JOINT, key: ['piece', 'joint_no'], fields: alone }
    const columns = JOINT_VIEW.columns.filter((path) => !path.startsWith('plan'))
    const noPlan = change(
      FOUND,
      { at: ['record_types', 'joint'], set },
      { at: ['views', 'joints'], set: { ...JOINT_VIEW, columns, new_row: undefined } },
    )
    expect(opened(noPlan)).toEqual({})
  })

  it('not where its name is more than one text', () => {
    const key = (...parts: string[]): FixtureOp => ({
      at: ['record_types', 'plan', 'key'],
      set: parts,
    })
    const sheet = { type: 'text', required: true }
    expect(opened(planWith('sheet', sheet, key('plan_no', 'sheet')))).not.toHaveProperty('plan')
    expect(opened(planWith('nth', { type: 'number' }, key('nth')))).not.toHaveProperty('plan')
    expect(opened(change(FOUND, key('plan_no', 'keeper')))).not.toHaveProperty('plan')
  })
})

describe('the window asks', () => {
  it('for what a new record cannot do without, by its name and not by its place', () => {
    const several = change(
      FOUND,
      fieldOf('plan', 'revision', { type: 'text', required: true }),
      fieldOf('plan', 'colour', { type: 'choice', options: 'zones', required: true }),
      fieldOf('plan', 'weight', { type: 'number', required: true, decimals: 1 }),
      // written by the engine, or only of some records
      fieldOf('plan', 'grade', {
        type: 'choice',
        options: 'zones',
        required: true,
        default: 'north',
      }),
      fieldOf('plan', 'why', {
        ...{ type: 'text', required: true },
        visible_when: { field: 'zone', is: 'south' },
      }),
    )
    const { plan } = opened(several)
    expect(plan && asked(plan)).toEqual([
      ['colour', true],
      ['revision', true],
      ['weight', true],
    ])
    expect(plan?.form.sections[0]?.fields[1]).toEqual({
      ...{ path: 'revision', label: named('revision') },
      rule: { type: 'text', required: true, max: 500 },
    })
    expect(plan?.form.sections[0]?.fields[0]?.rule.options?.map(({ id }) => id)).toEqual([
      ...['north', 'south'],
    ])
  })

  it('for a field of every item of a group that is in use', () => {
    const grouped = change(FOUND, {
      at: ['record_types', 'plan', 'field_groups'],
      set: {
        sides: {
          ...{ label: named('sides'), repeat_over: 'ends' },
          fields: { heat: { type: 'text', label: named('heat'), required: true } },
        },
      },
    })
    const { plan } = opened(grouped)
    expect(plan && asked(plan)).toEqual([
      ['sides.heat of left', true],
      ['sides.heat of right', true],
    ])
  })

  it.each([
    ['a day', { type: 'date' }],
    ['another record', { type: 'link', to: 'hand' }],
    ['a person', { type: 'user' }],
    ['a picture of a range', { type: 'range' }],
  ])('for no %s: there is no box for it, so nothing is opened', (_what, def) => {
    expect(opened(planWith('extra', { ...def, required: true }))).not.toHaveProperty('plan')
    // one that may be left empty is not asked for and stands in nobody's way
    expect(opened(planWith('extra', def))['plan']).toEqual(PLAN)
  })

  it.each(['hidden_fields', 'readonly_fields'])(
    'for nothing in %s: without a needed one nothing is opened, and it is not named',
    (list) => {
      const definition = planWith(
        'revision',
        { type: 'text', required: true },
        roleOf({ [list]: { plan: ['revision'] } }),
      )
      expect(opened(definition)).not.toHaveProperty('plan')
      expect(JSON.stringify(jointsOf(definition, ['founder']))).not.toContain('revision')
      const number = change(FOUND, roleOf({ [list]: { plan: ['plan_no'] } }))
      expect(opened(number)).not.toHaveProperty('plan')
      const ground = change(FOUND, roleOf({ [list]: { piece: ['plan'] } }))
      expect(Object.keys(opened(ground))).toEqual(['plan'])
    },
  )
})

describe('for what the record gives to the row that waits for it', () => {
  /** A new joint begins with these of its plan, in fields of the same names. */
  const giving = (names: readonly string[], ...more: readonly FixtureOp[]): JsonObject => {
    const from = names.map((name) => ({ field: name, from: name }))
    const carry = [{ field: 'plan', with: ['piece', ...from] }]
    return change(FOUND, { at: ['views', 'joints', 'new_row', 'carry'], set: carry }, ...more)
  }
  const both = (name: string, def: object): readonly FixtureOp[] => [
    fieldOf('plan', name, def),
    fieldOf('joint', name, def),
    { at: ['views', 'joints', 'columns'], set: [...JOINT_VIEW.columns, name] },
  ]
  const HAND = { type: 'link', to: 'hand' }

  it('it is asked, and may be left empty: after what is needed, before whose it is', () => {
    const { plan } = opened(
      giving(
        ['zone', 'lead'],
        ...both('lead', HAND),
        fieldOf('plan', 'revision', { type: 'text', required: true }),
        fieldOf('plan', 'owner', { type: 'party' }),
        { at: ['record_types', 'plan', 'party_field'], set: 'owner' },
      ),
    )
    expect(plan && asked(plan)).toEqual([
      ['revision', true],
      ['lead', false],
      ['zone', false],
      ['owner', false],
    ])
    expect(plan?.form.sections[0]?.fields[1]?.rule).toEqual({ type: 'link', required: false })
  })

  it('it is asked once where a new record cannot do without it', () => {
    const needed = fieldOf('plan', 'zone', { type: 'choice', options: 'zones', required: true })
    const { plan } = opened(giving(['zone'], needed))
    expect(plan && asked(plan)).toEqual([['zone', true]])
  })

  it('and is not where only the row before gives it, nor of another record', () => {
    expect(opened(FOUND)['plan']).toEqual(PLAN)
    expect(opened(giving(['zone']))['piece']).toEqual(PIECE)
  })

  it.each([
    ['a day', { type: 'date' }],
    ['a person', { type: 'user' }],
    ['yes or no', { type: 'boolean' }],
  ])('of %s there is no box: it is left out, and the record is opened without', (_what, def) => {
    expect(opened(giving(['extra'], ...both('extra', def)))['plan']).toEqual(PLAN)
  })

  it('of another record it is asked only of whoever finds one by its number', () => {
    const lead = giving(['lead'], ...both('lead', HAND))
    const { plan } = opened(lead)
    expect(plan && asked(plan)).toEqual([['lead', false]])
    const blind = roleOf({ records: { ...OPENING, hand: [] } })
    expect(opened(change(lead, blind))['plan']).toEqual(PLAN)
  })

  it('but not where a number does not say all: it says more, or stands on what is linked beside', () => {
    const lead = both('lead', HAND)
    const beside = giving(
      ['lead'],
      ...both('lead', { type: 'link', to: 'piece' }),
      fieldOf('plan', 'like', { type: 'link', to: 'plan' }),
    )
    expect(opened(beside)['plan']).toEqual(PLAN)
    const through = { share: { type: 'number', label: named('share') } }
    const more = fieldOf('plan', 'lead', { ...HAND, through })
    expect(opened(giving(['lead'], ...lead, more))['plan']).toEqual(PLAN)
  })

  it.each(['hidden_fields', 'readonly_fields'])(
    'and nothing in %s, neither of the record nor of the row: no answer has its name',
    (list) => {
      const zoned = giving(['zone'])
      expect(opened(zoned)['plan']).not.toEqual(PLAN)
      const closed = change(zoned, roleOf({ [list]: { plan: ['zone'] } }))
      expect(opened(closed)['plan']).toEqual(PLAN)
      const shut = change(zoned, roleOf({ [list]: { joint: ['zone'] } }))
      expect(opened(shut)['plan']).toEqual(PLAN)
    },
  )
})

describe('of whose the record is', () => {
  const PARTIES: readonly FixtureOp[] = [
    fieldOf('plan', 'owner', { type: 'party' }),
    fieldOf('plan', 'second', { type: 'party' }),
    { at: ['record_types', 'plan', 'party_field'], set: 'owner' },
    { at: ['record_types', 'plan', 'party_access'], set: { field: 'second' } },
  ]
  const owned = (...more: readonly FixtureOp[]): JsonObject => change(FOUND, ...PARTIES, ...more)
  const both = [
    ['owner', false],
    ['second', false],
  ]
  const own = roleOf({ party_scope: 'own' })

  it('the window asks, and says nothing by itself', () => {
    const { plan } = opened(owned())
    expect(plan && asked(plan)).toEqual(both)
    expect(plan).not.toHaveProperty('preset')
    // a company that says nothing of who sees the record is no more than another field
    expect(plan && asked(plan).map(([path]) => path)).not.toContain('keeper')
  })

  it('whoever opens only their own is told their company, and can choose no other', () => {
    const { plan } = opened(owned(own))
    expect(plan && asked(plan)).toEqual(both)
    expect(plan?.preset).toEqual({ path: 'owner', value: US, locked: true })
  })

  it('whoever opens for others too is told none, though their company is known', () => {
    // work is given to them: what they open is theirs by having opened it
    const helper = roleOf({ party_scope: 'assigned' })
    const { plan } = opened(owned(helper))
    expect(plan && asked(plan)).toEqual(both)
    expect(plan).not.toHaveProperty('preset')
  })

  it('whoever may name another beside is told the same, and can', () => {
    const wide = { at: ['roles', 'wide'], set: role({ records: OPENING }) }
    expect(opened(owned(own, wide), ['founder', 'wide'])['plan']?.preset).toEqual({
      ...{ path: 'owner', value: US },
    })
  })

  it('where there is only a second company, theirs has to be that one', () => {
    const noOwner: FixtureOp = { at: ['record_types', 'plan', 'party_field'], remove: true }
    const { plan } = opened(owned(own, noOwner))
    expect(plan && asked(plan)).toEqual([['second', false]])
    expect(plan?.preset).toEqual({ path: 'second', value: US, locked: true })
    const shut = roleOf({ party_scope: 'own', readonly_fields: { plan: ['second'] } })
    expect(opened(owned(shut, noOwner))).not.toHaveProperty('plan')
    expect(opened(owned(noOwner))['plan']).not.toHaveProperty('preset')
  })

  it('one that is needed is asked for as such, but not of whom it is written for', () => {
    const needed = fieldOf('plan', 'owner', { type: 'party', required: true })
    const { plan } = opened(owned(needed))
    expect(plan && asked(plan)[0]).toEqual(['owner', true])
    const mine = opened(owned(needed, own))['plan']
    expect(mine && asked(mine)[0]).toEqual(['owner', false])
  })

  it('a closed company is not named', () => {
    const closed = roleOf({ hidden_fields: { plan: ['second'] } })
    const { plan } = opened(owned(closed))
    expect(plan && asked(plan)).toEqual([['owner', false]])
    expect(JSON.stringify(plan)).not.toContain('second')
  })
})
