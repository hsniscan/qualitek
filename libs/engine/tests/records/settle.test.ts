// What a checked request still leaves open (decision 0019 §2, "Yazıcıya kalan"): it is no value to write until every
// question in it is answered, and the type says so.
import { describe, expect, expectTypeOf, it } from 'vitest'
import { settleWrite } from '../../src/index.ts'
import type { OpenWrite, Question, SettledWrite, WriteAnswers } from '../../src/index.ts'
import {
  answered,
  create,
  f,
  id,
  thing,
  thingWith,
  thingWithTrue,
  told,
  update,
} from './made-up.ts'

const LINK = id(500)
const link = (n: number, more: object = {}): object => ({ id: id(n), ...more })
const visibleLinks = {
  crew: new Map([[LINK, { target: id(7), position: 0, through: { hours: 5 } }]]),
  friends: new Map([[LINK, { target: id(7), position: 0, through: {} }]]),
  places: new Map([[LINK, { target: id(7), position: 0, through: {} }]]),
}
function openOf(checked: ReturnType<typeof create>): OpenWrite {
  if (!checked.ok) throw new Error(`refused: ${told(checked).join()}`)
  return checked.open
}
const asked = (checked: ReturnType<typeof create>): string[] =>
  openOf(checked).questions.map(({ of, place }) => `${of} ${place.path}`)
const YES = answered(null, () => true)
const change = (raw: object, model = thing): ReturnType<typeof create> =>
  update(raw, { visibleLinks }, { model })

describe('an open write', () => {
  it('is not a settled one: a writer that takes that cannot be given this', () => {
    const open = openOf(create({}))
    expectTypeOf(open).not.toExtend<SettledWrite>()
    expect(open).not.toHaveProperty('data')
    const settled = settleWrite(open, YES)
    if (!settled.ok) throw new Error('refused')
    expectTypeOf(settled.write).toEqualTypeOf<SettledWrite>()
    expect(settled.write.data['mark']).toBe('M1')
    const { data, filled, links, tables, missingFiles } = settled.write
    expectTypeOf({ data, filled, links, tables, missingFiles }).not.toExtend<SettledWrite>()
  })

  it('every question answered with no is an error in its place', () => {
    const checked = create({ maker: id(1), by: id(2), twin: link(3) })
    expect(asked(checked)).toEqual(['party maker', 'user by', 'link twin'])
    const none = settleWrite(
      openOf(checked),
      answered(null, () => false),
    )
    expect(told(none)).toEqual([
      ...['maker: party_unknown', 'by: user_unknown', 'twin: link_not_found'],
    ])
    const holds = ({ of }: Question): boolean => of !== 'user'
    expect(told(settleWrite(openOf(checked), answered(null, holds)))).toEqual(['by: user_unknown'])
  })
})

describe('the answers', () => {
  it('are those of an allowed write, with one for every kind of question', () => {
    expectTypeOf<{ ok: false; code: 'forbidden'; fields: [] }>().not.toExtend<
      WriteAnswers['rights']
    >()
    expectTypeOf<Omit<WriteAnswers['answers'], 'kept'>>().not.toExtend<WriteAnswers['answers']>()
  })
})

describe('an answer that is not yes', () => {
  it('is no, also a promise of one that slipped past the types', () => {
    const checked = create({ maker: id(1) })
    for (const answer of [undefined, null, 1, 'yes', {}, Promise.resolve(true)]) {
      const holds = (() => answer) as unknown as () => boolean
      expect(told(settleWrite(openOf(checked), answered(null, holds)))).toEqual([
        'maker: party_unknown',
      ])
    }
  })
})

describe('what only the links that are there can tell', () => {
  const no = (checked: ReturnType<typeof create>, of: Question['of']): string[] =>
    told(
      settleWrite(
        openOf(checked),
        answered(null, (q) => q.of !== of),
      ),
    )

  it('how many there are, hidden ones too, and whether one stands twice', () => {
    const add = change({ friends: { add: [link(1)] } })
    expect(asked(add)).toEqual(['link friends', 'max friends', 'once friends'])
    expect(openOf(add).questions.find(({ of }) => of === 'max')).toMatchObject({ max: 3 })
    expect(no(add, 'max')).toEqual(['friends: too_many'])
    expect(no(add, 'once')).toEqual(['friends: duplicate'])
    expect(asked(change({ friends: { replace: [link(1)] } }))).toContain('max friends')
    // nothing comes in, so there is nothing to ask
    expect(asked(change({ friends: { remove: [LINK] } }))).toEqual([])
    // the links of one field say something of their own each, and it has no limit
    expect(asked(change({ crew: { add: [link(1, { through: { hours: 1 } })] } }))).toEqual([
      'link crew',
    ])
  })

  it('whether a required field keeps one', () => {
    const model = thingWithTrue('fields', 'friends', 'required')
    for (const raw of [{ remove: [LINK] }, { replace: [] }])
      expect(no(change({ friends: raw }, model), 'kept')).toEqual(['friends: required'])
    expect(asked(change({ friends: { add: [link(1)] } }, model))).not.toContain('kept friends')
    const places = thingWithTrue('fields', 'places', 'required')
    const emptied = change({ places: { set: [{ slot: 0, id: null }] } }, places)
    expect(no(emptied, 'kept')).toEqual(['places: required'])
  })

  it('whether a link of the list is there already, and what a new one needs', () => {
    const checked = change({ crew: { replace: [link(7), link(8)] } })
    const stands = openOf(checked).questions.filter((q) => q.of === 'stands')
    expect(stands).toMatchObject([
      { target: id(7), place: { path: 'crew', index: 0 } },
      { target: id(8), place: { path: 'crew', index: 1 } },
    ])
    const holds = (q: Question): boolean => q.of !== 'stands' || q.target === id(7)
    expect(told(settleWrite(openOf(checked), answered(null, holds)))).toEqual([
      'crew.hours[#1]: required',
    ])
  })

  it('of a new record nothing of the kind is open', () => {
    const friends = { replace: [link(1), link(2)] }
    expect(asked(create({ friends }))).toEqual(['link friends', 'link friends'])
  })
})

describe('the party a new record gets', () => {
  it('counts in the conditions once it is known', () => {
    const when = { required: true, visible_when: { field: 'maker', is: null } }
    const model = thingWith({ code: f('text', when) })
    const open = openOf(create({}, { model }))
    expect(told(settleWrite(open, YES))).toEqual(['code: required'])
    expect(
      told(
        settleWrite(
          open,
          answered(id(1), () => true),
        ),
      ),
    ).toEqual([])
    const other = thingWith({
      code: f('text', { ...when, visible_when: { field: 'maker', is: id(1) } }),
    })
    const second = openOf(create({}, { model: other }))
    expect(
      told(
        settleWrite(
          second,
          answered(id(1), () => true),
        ),
      ),
    ).toEqual(['code: required'])
  })
})

describe('a record that is there', () => {
  it('its links and rows must be given for a field that is written', () => {
    const now = { data: {}, visibleLinks: {}, allRows: {} }
    expect(() => create({ crew: { add: [] } }, { now })).toThrow('crew')
    expect(() => create({ readings: { add: [] } }, { now })).toThrow('readings')
    expect(told(create({ weight: 1 }, { now }))).toEqual([])
  })
})
