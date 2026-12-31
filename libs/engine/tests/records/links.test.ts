// The links of a request (decision 0019 §2, "Bağ", "Sıralı yer"): every form, every wrong form, and what the writer is
// told so that it can compare them with the links that are there.
import { describe, expect, it } from 'vitest'
import { writtenPaths } from '../../src/access/changes.ts'
import { compileAccess } from '../../src/index.ts'
import type { LinkChange } from '../../src/index.ts'
import { create, f, id, RECORDS, SELF, told, thingWith, thingWithTrue } from './made-up.ts'
import { update, valuesOf } from './made-up.ts'

const LINK = id(500)
const link = (n: number, through?: object): object =>
  through === undefined ? { id: id(n) } : { id: id(n), through }
const entry = (n: number, more: object = {}): object => ({
  ...{ target: id(n), through: {}, filled: {} },
  ...more,
})

const inNew = (field: string, raw: unknown): LinkChange | undefined =>
  valuesOf(create({ [field]: raw })).links.get(field)
const wrongInNew = (field: string, raw: unknown): string[] => told(create({ [field]: raw }))
const now = {
  visibleLinks: {
    crew: new Map([
      [LINK, { target: id(7), position: 0, through: { hours: 5, shade: 'old' } }],
      [id(502), { target: id(7), position: 1, through: { hours: 6 } }],
    ]),
    friends: new Map([[LINK, { target: id(7), position: 0, through: {} }]]),
  },
}

describe('the only link of a field', () => {
  it('is a record or none', () => {
    expect(inNew('twin', link(1))).toEqual({ form: 'one', to: entry(1) })
    expect(inNew('twin', null)).toEqual({ form: 'one', to: null })
    const upper = { id: 'ABCDEF00-0000-4000-8000-00000000000A' }
    expect(inNew('twin', upper)).toMatchObject({ to: { target: upper.id.toLowerCase() } })
  })

  it.each([
    ['an id alone', id(1)],
    ['a list', [link(1)]],
    ['nothing in it', {}],
    ['something that is no id', { id: 'W01' }],
    ['no id', { through: {} }],
    ['a key too many', { id: id(1), key: 'x' }],
    ['the form of many', { replace: [link(1)] }],
    ['extra fields it does not have', link(1, { hours: 1 })],
    ['extra fields that are no object', { id: id(1), through: 5 }],
    ['extra fields that are null', { id: id(1), through: null }],
    ['an empty text', ''],
  ])('%s: malformed', (_name, raw) => {
    expect(wrongInNew('twin', raw)).toEqual(['twin: link_malformed'])
  })

  it('never goes to the record itself', () => {
    expect(wrongInNew('twin', { id: SELF })).toEqual(['twin: link_not_found'])
    expect(told(update({ twin: { id: SELF.toUpperCase() } }))).toEqual(['twin: link_not_found'])
  })

  it('that is required is asked for in a new record, and cannot be taken away', () => {
    const model = thingWithTrue('fields', 'box', 'required')
    expect(told(create({}, { model }))).toEqual(['box: required'])
    expect(told(create({ box: null }, { model }))).toEqual(['box: required'])
    expect(told(create({ box: link(1) }, { model }))).toEqual([])
    expect(told(update({ box: null }, {}, { model }))).toEqual(['box: required'])
    expect(told(update({}, {}, { model }))).toEqual([])
    const when = { to: 'box', required: true, visible_when: { field: 'sure', is: true } }
    const asked = thingWith({ box: f('link', when) })
    expect(told(create({}, { model: asked }))).toEqual([])
    expect(told(create({ sure: true, reason: 'r' }, { model: asked }))).toEqual(['box: required'])
  })

  it('counts in a condition by whether there is one', () => {
    const when = { required: true, visible_when: { field: 'twin', is_not: null } }
    const model = thingWith({ code: f('text', when) })
    expect(told(create({}, { model }))).toEqual([])
    expect(told(create({ twin: link(1) }, { model }))).toEqual(['code: required'])
    expect(told(update({ code: null }, {}, { model }))).toEqual([])
    expect(told(update({ code: null, twin: link(1) }, {}, { model }))).toEqual(['code: required'])
  })
})

describe('many links as one list', () => {
  it('keeps the order and says what each brings', () => {
    expect(inNew('friends', { replace: [link(2), link(1)] })).toEqual({
      form: 'replace',
      to: [entry(2), entry(1)],
    })
    const crew = { replace: [link(1, { hours: 5 }), link(1, { hours: 6, note: null })] }
    expect(inNew('crew', crew)).toEqual({
      form: 'replace',
      to: [
        entry(1, { through: { hours: 5 }, filled: { note: 'none' } }),
        entry(1, { through: { hours: 6, note: null } }),
      ],
    })
  })

  it('has each record once, unless the link says something of its own', () => {
    expect(wrongInNew('friends', { replace: [link(1), link(2), link(1)] })).toEqual([
      'friends[#2]: duplicate',
    ])
    const upper = { id: id(1).toUpperCase() }
    expect(wrongInNew('friends', { add: [link(1), upper] })).toEqual(['friends[#1]: duplicate'])
  })

  it('is not longer than the field allows, and never than one request may', () => {
    const four = [1, 2, 3, 4].map((n) => link(n))
    expect(wrongInNew('friends', { replace: four })).toEqual(['friends: too_many'])
    expect(wrongInNew('friends', { add: four })).toEqual(['friends: too_many'])
    const hours = (n: number): object => link(n, { hours: 1 })
    const most = Array.from({ length: 500 }, (_, i) => hours(i))
    expect(wrongInNew('crew', { replace: most })).toEqual([])
    expect(wrongInNew('crew', { replace: [...most, hours(500)] })).toEqual(['crew: too_many'])
    expect(told(update({ crew: { add: most, remove: [LINK] } }, now))).toEqual(['crew: too_many'])
  })

  it('a new link needs its required extra fields; one that may be there is left to the writer', () => {
    expect(wrongInNew('crew', { replace: [link(1), link(2, { hours: 'x' })] })).toEqual([
      'crew.hours[#1]: wrong_type',
      'crew.hours[#0]: required',
    ])
    const { questions } = valuesOf(update({ crew: { replace: [link(1)] } }, now))
    expect(questions).toContainEqual(
      expect.objectContaining({ of: 'stands', target: id(1), place: { path: 'crew', index: 0 } }),
    )
    expect(told(update({ crew: { add: [link(1)] } }, now))).toEqual(['crew.hours[#0]: required'])
  })
})

describe('a list sent back as it is', () => {
  const replace = (...crew: object[]): string[] => told(update({ crew: { replace: crew } }, now))

  it('keeps an option out of use on the link that has it, and on no other', () => {
    const old = { hours: 5, shade: 'old' }
    expect(replace(link(7, old), link(7, { hours: 6 }))).toEqual([])
    expect(replace(link(7, { hours: 6 }), link(7, old))).toEqual([
      'crew.shade[#1]: inactive_option',
    ])
    expect(replace(link(8, old))).toEqual(['crew.shade[#0]: inactive_option'])
    // a link that is added is new, whoever it goes to
    expect(told(update({ crew: { add: [link(7, old)] } }, now))).toEqual([
      'crew.shade[#0]: inactive_option',
    ])
  })
})

describe('many links changed one by one', () => {
  it('adds, takes away and changes', () => {
    const crew = {
      add: [{ ...link(1, { hours: 1 }), position: 2 }, link(2, { hours: 2 })],
      update: [{ link: LINK, position: 0, through: { hours: 7 } }],
    }
    const values = valuesOf(update({ crew }, now))
    expect(values.links.get('crew')).toEqual({
      form: 'edit',
      add: [
        entry(1, { through: { hours: 1 }, filled: { note: 'none' }, position: 2 }),
        entry(2, { through: { hours: 2 }, filled: { note: 'none' }, position: null }),
      ],
      remove: [],
      update: [{ link: LINK, position: 0, through: { hours: 7 } }],
    })
    expect(valuesOf(update({ friends: { remove: [LINK] } }, now)).links.get('friends')).toEqual({
      ...{ form: 'edit', add: [], update: [], remove: [LINK] },
    })
  })

  it('an extra field that is not named stays, a required one cannot be emptied', () => {
    const change = (through: object): string[] =>
      told(update({ crew: { update: [{ link: LINK, through }] } }, now))
    expect(change({})).toEqual([])
    expect(change({ note: null })).toEqual([])
    expect(change({ hours: null })).toEqual([`crew.hours[${LINK}]: required`])
    // an option out of use stays on the link that has it
    expect(change({ shade: 'old' })).toEqual([])
    expect(wrongInNew('crew', { add: [link(1, { hours: 1, shade: 'old' })] })).toEqual([
      'crew.shade[#0]: inactive_option',
    ])
  })

  it('only of links the person sees on this record', () => {
    const other = id(501)
    const missing = [`crew[${other}]: link_not_found`]
    expect(told(update({ crew: { remove: [other] } }, now))).toEqual(missing)
    expect(told(update({ crew: { update: [{ link: other }] } }, now))).toEqual(missing)
    expect(wrongInNew('friends', { remove: [LINK] })).toEqual([`friends[${LINK}]: link_not_found`])
  })

  it('a link is not taken away and changed at once', () => {
    const crew = { remove: [LINK], update: [{ link: LINK, position: 1 }] }
    expect(told(update({ crew }, now))).toEqual(['crew: duplicate'])
    expect(told(update({ friends: { remove: [LINK, LINK] } }, now))).toEqual(['friends: duplicate'])
  })

  it.each([
    ['nothing said', null],
    ['nothing in it', {}],
    ['a list', [link(1)]],
    ['one record', link(1)],
    ['two forms at once', { replace: [], add: [] }],
    ['the form of places', { set: [] }],
    ['a list that is none', { add: link(1) }],
    ['a list that is null', { replace: null }],
    ['an unknown key', { add: [], drop: [] }],
  ])('%s: malformed', (_name, raw) => {
    expect(told(update({ friends: raw }, now))).toEqual(['friends: link_malformed'])
  })

  it.each([
    ['a place below zero', { ...link(1), position: -1 }],
    ['half a place', { ...link(1), position: 1.5 }],
    ['a place written as text', { ...link(1), position: '1' }],
    ['a place too far', { ...link(1), position: 1e9 }],
    ['an unknown key', { ...link(1), at: 1 }],
    ['an id alone', id(1)],
  ])('%s: malformed, and which one it is', (_name, raw) => {
    expect(told(update({ friends: { add: [link(2), raw] } }, now))).toEqual([
      'friends[#1]: link_malformed',
    ])
  })

  it('of a new record that has none, a required field is missing', () => {
    const model = thingWithTrue('fields', 'friends', 'required')
    for (const raw of [{ replace: [] }, { add: [] }])
      expect(told(create({ friends: raw }, { model }))).toEqual(['friends: required'])
    // what is left of the links that are there is the writer's to say
    expect(told(update({ friends: { replace: [] } }, now, { model }))).toEqual([])
  })
})

describe('links in numbered places', () => {
  const set = (...places: object[]): object => ({ set: places })
  const at = (slot: unknown, n: number | null): object => ({ slot, id: n === null ? null : id(n) })

  it('says each place that changes; one record may stand in several', () => {
    expect(inNew('places', set(at(0, 1), at(3, 1), at(1, null)))).toEqual({
      form: 'slots',
      set: [
        { slot: 0, to: entry(1) },
        { slot: 3, to: entry(1) },
        { slot: 1, to: null },
      ],
    })
  })

  it('there are as many as the field says, and each is named once', () => {
    expect(wrongInNew('places', set(at(0, 1), at(4, 1)))).toEqual(['places[#1]: slot_out_of_range'])
    expect(wrongInNew('places', set(at(-1, 1)))).toEqual(['places[#0]: slot_out_of_range'])
    expect(wrongInNew('places', set(at(2, 1), at(2, null)))).toEqual(['places[#1]: duplicate'])
  })

  /** K87: the number of a place stays when somebody gives it another name. */
  it('is refused under a name the place does not have any more, filled or emptied', () => {
    const named = (slot: number, n: number | null, name: unknown): object => ({
      ...at(slot, n),
      name,
    })
    const second = { tr: 'x 2', en: 'x 2' }
    for (const n of [1, null]) {
      expect(wrongInNew('places', set(named(1, n, second)))).toEqual([])
      // whoever says one language has only that one compared
      expect(wrongInNew('places', set(named(1, n, { tr: 'x 2' })))).toEqual([])
      expect(wrongInNew('places', set(named(1, n, { tr: 'x 2', de: 'y' })))).toEqual([])
      for (const other of [{ tr: 'x 2', en: 'x 1' }, { tr: 'x 1' }, { de: 'x 2' }, {}])
        expect(wrongInNew('places', set(at(0, 1), named(1, n, other)))).toEqual([
          'places[#1]: place_renamed',
        ])
    }
    for (const other of ['x 2', null, ['x 2'], { tr: 2 }])
      expect(wrongInNew('places', set(named(1, 1, other)))).toEqual(['places[#0]: link_malformed'])
    // what else is wrong is told with it, and a place that is gone has no name to compare
    expect(wrongInNew('places', set(named(1, 1, {}), named(4, 1, {}), at(0, 1)))).toEqual([
      'places[#0]: place_renamed',
      'places[#1]: slot_out_of_range',
    ])
    expect(told(create({ code: 1, places: set(named(1, 1, {})) }))).toEqual([
      'code: wrong_type',
      'places[#0]: place_renamed',
    ])
    expect(told(update({ places: set(named(1, 1, {})) }, now))).toEqual([
      'places[#0]: place_renamed',
    ])
  })

  it('nothing is said of the name to whoever does not see the field', () => {
    const [closed, none] = ['places', 'no_such'].map((field) =>
      told(
        create(
          { [field]: set({ ...at(1, 1), name: { tr: 'y' } }) },
          { sees: (path) => path !== 'places' },
        ),
      ),
    )
    expect(closed).toEqual(['places: unknown_field'])
    expect(none).toEqual(['no_such: unknown_field'])
  })

  it.each([
    ['a list of the others', { replace: [link(1)] }],
    ['adding', { add: [link(1)] }],
    ['taking away', { remove: [LINK] }],
    ['places and more', { set: [], add: [] }],
    ['no list', { set: at(0, 1) }],
  ])('%s: malformed', (_name, raw) => {
    expect(wrongInNew('places', raw)).toEqual(['places: link_malformed'])
  })

  it.each([
    ['a place written as text', at('0', 1)],
    ['half a place', at(0.5, 1)],
    ['no place', link(1)],
    ['no record', { slot: 0 }],
    ['extra fields of nobody', { slot: 0, id: null, through: {} }],
    ['an unknown key', { ...at(0, 1), position: 1 }],
  ])('%s: malformed', (_name, raw) => {
    expect(wrongInNew('places', set(raw))).toEqual(['places[#0]: link_malformed'])
  })

  it('a new record with every place empty has no link', () => {
    const model = thingWithTrue('fields', 'places', 'required')
    expect(told(create({ places: set(at(0, null)) }, { model }))).toEqual(['places: required'])
    expect(told(create({ places: set(at(3, 1)) }, { model }))).toEqual([])
  })
})

describe('what cannot be kept yet', () => {
  it('a link beside a link, in a group and in a table row', () => {
    const inner = f('link', { to: 'person' })
    const model = thingWith({
      crew: f('link', { to: 'person', many: true, through: { boss: inner } }),
      readings: f('table', { rows: 'free', columns: { boss: inner, file: f('file') } }),
    })
    const crew = { add: [link(1, { boss: link(2) })] }
    const readings = { add: [{ boss: link(2), file: id(3) }] }
    expect(told(create({ crew, readings }, { model }))).toEqual([
      'crew.boss[#0]: not_supported',
      'readings.boss[#0]: not_supported',
      'readings.file[#0]: not_supported',
    ])
  })
})

describe('the rights', () => {
  it('are asked about the field and the extra fields the person wrote, not about defaults', () => {
    const type = compileAccess(RECORDS).types.get('thing')
    if (type === undefined) throw new Error('no such type')
    const paths = (checked: Parameters<typeof valuesOf>[0]): string[] =>
      [...writtenPaths(type, valuesOf(checked).asked)].sort()
    expect(paths(create({ crew: { add: [link(1, { hours: 1 })] } }))).toEqual([
      ...['crew', 'crew.hours', 'mark'],
    ])
    const change = { crew: { update: [{ link: LINK, through: { shade: 'red' } }] } }
    expect(paths(update(change, now))).toEqual(['crew', 'crew.shade'])
  })
})

describe('an option out of use on a link in a numbered place', () => {
  it('stays in its place and does not move to another', () => {
    const through = { shade: f('choice', { options: 'colours' }) }
    const places = f('link', { to: 'person', many: true, max: 4, slots: true, through })
    const model = thingWith({ places })
    const standing = new Map([
      [LINK, { target: id(7), position: 0, through: { shade: 'old' } }],
      [id(502), { target: id(8), position: 2, through: {} }],
    ])
    const set = (slot: number, n: number): string[] =>
      told(
        update(
          { places: { set: [{ slot, ...link(n, { shade: 'old' }) }] } },
          { visibleLinks: { places: standing } },
          { model },
        ),
      )
    expect(set(0, 7)).toEqual([])
    expect(set(2, 7)).toEqual(['places.shade[#0]: inactive_option'])
    expect(set(2, 8)).toEqual(['places.shade[#0]: inactive_option'])
    expect(set(0, 8)).toEqual(['places.shade[#0]: inactive_option'])
  })
})

describe('a link that is wrong', () => {
  it('is not taken for none in a condition', () => {
    const when = { required: true, visible_when: { field: 'twin', is: null } }
    const model = thingWith({ code: f('text', when) })
    expect(told(create({}, { model }))).toEqual(['code: required'])
    expect(told(create({ twin: { id: 'x' } }, { model }))).toEqual(['twin: link_malformed'])
    expect(told(create({ twin: link(1, { nope: 1 }) }, { model }))).toEqual([
      'twin: link_malformed',
    ])
  })

  it('goes to the record itself also when its id is written in capitals', () => {
    const upper = 'ABCDEF00-0000-4000-8000-00000000000A'
    const own = { twin: { id: upper.toLowerCase() } }
    expect(told(create(own, { id: upper }))).toEqual(['twin: link_not_found'])
  })
})
