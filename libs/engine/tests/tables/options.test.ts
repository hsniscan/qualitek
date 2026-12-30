// The options of a list, changed for everybody (decision 0031, "6b-4'ün tarifi"; K57 to K64 as far as the definition says
// them): what may be asked, what becomes of the list, and which name would be taken for another one.
import { applyPatch, validateDefinition } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { get, jsonEqual } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import {
  choiceLists,
  lookedUpFields,
  MAX_LISTED,
  optionFacts,
  optionFields,
  planEditOptions,
} from '../../src/index.ts'
import type { EditOptions, OptionFacts, OptionsPlan } from '../../src/index.ts'
import { change } from '../support.ts'
import { named } from '../view-fixture.ts'
import { doing, FIELDS, fieldOf, HAND, JOINT, put, type, view } from './place-parts.ts'
import { added, FIELD, JOINTS, LIST } from './support.ts'

type Item = Readonly<Record<string, unknown>>
const both = (name: string): object => ({ tr: name, en: name })
const say = (tr: string, en: string): object => ({ tr, en })
const TYPES: readonly Item[] = [
  { id: 'bw', label: say('Alın kaynağı (BW)', 'Butt weld (BW)'), short: both('BW'), order: 1 },
  { id: 'fw', label: say('Köşe kaynağı (FW)', 'Fillet weld (FW)'), order: 2, color: '#112233' },
  { id: 'plain', label: both('Lap'), order: 5 },
  { id: 'shut', label: both('Old way'), order: 4, active: false },
]
const withItems = (items: readonly Item[], ...ops: readonly FixtureOp[]): JsonObject =>
  change(
    JOINTS,
    put(['option_lists', 'types'], { module: 'jobs', label: named('types'), items }),
    put([...FIELDS, 'zone'], fieldOf('choice', { options: 'types' })),
    ...ops,
  )
const BASE = withItems(TYPES)

const IDS = ['option_0123456789ab', 'option_ba9876543210', 'option_00000000000c']
const NOTHING = { names: [], added: [], closed: [], opened: [] }
type Asked = Partial<EditOptions>
const plan = (definition: JsonObject, asked: Asked): ReturnType<typeof planEditOptions> =>
  planEditOptions(definition, { view: 'joints', field: 'zone', ...NOTHING, ...asked }, IDS)
function edited(definition: JsonObject, asked: Asked): OptionsPlan {
  const one = plan(definition, asked)
  if (!one.ok) throw new Error(JSON.stringify(one))
  return one
}
const itemsOf = (definition: JsonObject, list = 'types'): readonly Item[] =>
  get(get(definition['option_lists'], list), 'items') as readonly Item[]
/** 'edited', or the code and what is wrong with the request. */
function answer(definition: JsonObject, asked: Asked): string {
  const one = plan(definition, asked)
  if (one.ok) return 'edited'
  if (one.code === 'option_name_taken')
    return `${one.code} ${one.at} ${one.like['en'] ?? ''}${one.isOpen ? '' : ' (closed)'}`
  if (one.code !== 'validation_failed') return one.code
  return one.problems.map(({ at, rule }) => `${at}: ${rule}`).join(', ')
}
function facts(definition: JsonObject, field = 'zone', view = 'joints'): OptionFacts {
  const one = optionFacts(definition, { view, field })
  if (!one.ok) throw new Error(JSON.stringify(one))
  return one
}

describe('a change of the options', () => {
  const ASKED = {
    names: [{ option: 'bw', label: ' Butt ' }],
    added: ['Pipe rack', ' Tank yard '],
    closed: ['plain'],
    opened: ['shut'],
  }

  it('goes through in one: a name, two more, one closed, one opened', () => {
    const done = edited(BASE, ASKED)
    expect(itemsOf(done.definition)).toEqual([
      { id: 'bw', label: both('Butt'), order: 1 },
      TYPES[1],
      { ...TYPES[2], active: false },
      { id: 'shut', label: both('Old way'), order: 4 },
      { id: IDS[0], label: both('Pipe rack'), order: 6 },
      { id: IDS[1], label: both('Tank yard'), order: 7 },
    ])
    expect(done).toMatchObject({ recordType: 'joint', list: 'types' })
    expect(done.effect).toEqual({
      kind: 'options',
      renamed: [
        {
          ...{ option: 'bw', was: TYPES[0]?.['label'], label: both('Butt'), usedIn: [] },
          losesShort: both('BW'),
        },
      ],
      added: [both('Pipe rack'), both('Tank yard')],
      closed: [{ option: 'plain', label: both('Lap') }],
      opened: [{ option: 'shut', label: both('Old way') }],
      ...{ onlyNames: false, tables: [named('joints')], ruleTables: [] },
    })
  })

  it('touches nothing but the items of that list, and is taken back as one', () => {
    const done = edited(BASE, ASKED)
    expect(done.patch.ops.length).toBeGreaterThan(0)
    expect(done.patch.ops.every(({ path }) => path.startsWith('/option_lists/types/items'))).toBe(
      true,
    )
    const back = applyPatch(done.definition, done.inverse)
    expect(back.ok && jsonEqual(back.definition, BASE)).toBe(true)
  })

  it('a list that has no order is not given one', () => {
    const bare = withItems(TYPES.map(({ id, label }) => ({ id, label })))
    const last = itemsOf(edited(bare, { added: ['Pipe rack'] }).definition).at(-1)
    expect(last).toEqual({ id: IDS[0], label: both('Pipe rack') })
  })

  it('what is written already is no change: of the rest nothing is touched', () => {
    expect(answer(BASE, {})).toBe('options: same')
    expect(answer(BASE, { names: [{ option: 'plain', label: 'Lap' }] })).toBe('options: same')
    expect(answer(BASE, { closed: ['shut'], opened: ['plain'] })).toBe('options: same')
    const beside = [{ option: 'plain', label: 'Lap' }]
    const { definition, effect } = edited(BASE, { names: beside, closed: ['fw'] })
    expect(effect.renamed).toEqual([])
    // the two languages of a name nobody touched stay two
    expect(itemsOf(definition)[1]).toEqual({ ...TYPES[1], active: false })
  })

  it('one name for two that differ by language is a change', () => {
    const one = edited(BASE, { names: [{ option: 'fw', label: 'Fillet weld (FW)' }] })
    expect(itemsOf(one.definition)[1]).toEqual({ ...TYPES[1], label: both('Fillet weld (FW)') })
  })
})

describe('a request that is none', () => {
  it.each<[string, Asked, string]>([
    ['another table', { view: 'nowhere' }, 'not_found'],
    ['no column', { field: 'nothing' }, 'field: enum'],
    ['a column without options', { field: 'size' }, 'field: enum'],
    ['a column past a link', { field: 'plan.zone' }, 'field: enum'],
    [
      'options that are not there',
      { names: [{ option: 'x', label: 'X' }], closed: ['bw', 'y'], opened: ['z'] },
      'names.0: enum, closed.1: enum, opened.0: enum',
    ],
    [
      'names nobody could read',
      { names: [{ option: 'bw', label: ' ' }], added: ['Fine', 'x'.repeat(61), 'a\u200bb'] },
      'names.0: minLength, added.1: maxLength, added.2: pattern',
    ],
    [
      'the same twice',
      { names: ['A', 'B'].map((label) => ({ option: 'bw', label })) },
      'options: twice',
    ],
    ['closed twice', { closed: ['bw', 'bw'] }, 'options: twice'],
    ['closed and opened', { closed: ['shut'], opened: ['shut'] }, 'options: twice'],
    [
      'closed and called otherwise',
      { closed: ['bw'], names: [{ option: 'bw', label: 'A' }] },
      'options: twice',
    ],
    [
      'the name of one that stays closed',
      { names: [{ option: 'shut', label: 'New way' }] },
      'names.0: closed',
    ],
  ])('%s', (_what, asked, said) => {
    expect(answer(BASE, asked)).toBe(said)
  })

  it('one that is opened may be given a name with it', () => {
    const asked = { opened: ['shut'], names: [{ option: 'shut', label: 'New way' }] }
    expect(itemsOf(edited(BASE, asked).definition)[3]).toEqual({
      ...{ id: 'shut', label: both('New way'), order: 4 },
    })
  })
})

describe('how many there are', () => {
  it('the last one that is open stays open, unless another comes with it', () => {
    const all = ['bw', 'fw', 'plain']
    expect(answer(BASE, { closed: all })).toBe('closed: last')
    expect(answer(BASE, { closed: all, opened: ['shut'] })).toBe('edited')
    expect(answer(BASE, { closed: all, added: ['Pipe rack'] })).toBe('edited')
  })

  it('at most 200, closed ones with them; the limit stops nothing but adding', () => {
    const many = (n: number): JsonObject =>
      withItems(
        Array.from({ length: n }, (_one, i) => ({
          ...{ id: `o${String(i)}`, label: both(`Option ${String(i)}`) },
          ...(i % 2 === 1 ? { active: false } : {}),
        })),
      )
    expect(MAX_LISTED).toBe(200)
    expect(facts(BASE).limit).toBe(200)
    expect(answer(many(199), { added: ['One more'] })).toBe('edited')
    expect(plan(many(199), { added: ['One more', 'And one'] })).toEqual({
      ...{ ok: false, code: 'options_full', limit: 200 },
    })
    const names = [{ option: 'o0', label: 'Another' }]
    expect(answer(many(201), { names, closed: ['o2'], opened: ['o1'] })).toBe('edited')
    expect(answer(many(201), { added: ['One more'], closed: ['o2'] })).toBe('options_full')
  })
})

describe('a name another option has', () => {
  it.each([
    ['as it is written', 'Lap', 'Lap'],
    ['in another case, width and spacing', ' ｌａｐ ', 'Lap'],
    ['in the other language', 'ALIN KAYNAĞI (bw)', 'Butt weld (BW)'],
    ['what stands in brackets', 'BW', 'Butt weld (BW)'],
    ['what stands before them', 'butt  weld', 'Butt weld (BW)'],
    ['the same of one without a short name', 'fw', 'Fillet weld (FW)'],
    ['one that is closed, to be opened instead', 'old way', 'Old way (closed)'],
    ['its id, by which a text is found last', 'Plain', 'Lap'],
    ['its id in brackets', 'Something (plain)', 'Lap'],
  ])('%s', (_what, name, like) => {
    expect(answer(BASE, { added: [name] })).toBe(`option_name_taken added.0 ${like}`)
    // of the one that is called so itself it is no other
    if (name !== 'BW' && name !== 'butt  weld' && !like.startsWith('Butt'))
      expect(answer(BASE, { names: [{ option: 'bw', label: name }] })).toBe(
        `option_name_taken names.0 ${like}`,
      )
  })

  it('its short name, when that stands nowhere else', () => {
    const items = [{ id: 'x1', label: both('Other'), short: both('Oth') }, ...TYPES]
    expect(answer(withItems(items), { added: ['OTH'] })).toBe('option_name_taken added.0 Other')
    expect(answer(withItems(items), { added: ['Something (oth)'] })).toBe(
      'option_name_taken added.0 Other',
    )
  })

  it('its own parts are its own', () => {
    expect(answer(BASE, { names: [{ option: 'bw', label: 'BW' }] })).toBe('edited')
    expect(answer(BASE, { names: [{ option: 'bw', label: 'Butt weld' }] })).toBe('edited')
  })

  it('two that share a part and nothing more are told apart by whoever types it', () => {
    expect(answer(BASE, { added: ['Butt weld (shop)', 'Butt weld (field)'] })).toBe('edited')
  })

  it('two that come together', () => {
    expect(answer(BASE, { added: ['Rack', 'RACK'] })).toBe('option_name_taken added.0 RACK')
    const names = [{ option: 'plain', label: 'Rack' }]
    expect(answer(BASE, { names, added: ['rack'] })).toBe('option_name_taken names.0 rack')
  })

  it('two may change places, also where the names are their ids', () => {
    const swap = (one: string, other: string, names: readonly [string, string]): Asked => ({
      names: [
        { option: one, label: names[1] },
        { option: other, label: names[0] },
      ],
    })
    expect(answer(BASE, swap('bw', 'fw', ['Butt weld (BW)', 'Fillet weld (FW)']))).toBe('edited')
    const bare = withItems([
      { id: 'a', label: both('A') },
      { id: 'b', label: both('B') },
    ])
    expect(answer(bare, swap('a', 'b', ['A', 'B']))).toBe('edited')
    // alone it would be the name of two, and a new one under the old name would be found instead of the old one
    expect(answer(bare, { names: [{ option: 'a', label: 'B' }] })).toMatch(/taken names.0 B$/u)
    const moved = { names: [{ option: 'a', label: 'C' }], added: ['A'] }
    expect(answer(bare, moved)).toBe('option_name_taken added.0 C')
  })

  it('two that look alike already are no fault of a change that touches neither', () => {
    const alike = withItems([...TYPES, { id: 'lap2', label: both('LAP') }])
    expect(answer(alike, { added: ['Pipe rack'] })).toBe('edited')
    expect(answer(alike, { closed: ['bw'] })).toBe('edited')
  })
})

describe('an option the project names', () => {
  const RULE = doing({ set: 'remarks', to: 'x' }, { when: { field: 'zone', in: ['bw', 'fw'] } })
  const used = withItems(TYPES, RULE)
  const place = { kind: 'rule', where: 'rules.made.when.in' }

  it('is not closed, and all of them are said at once', () => {
    expect(plan(used, { closed: ['bw', 'plain', 'fw'], opened: ['shut'] })).toEqual({
      ...{ ok: false, code: 'option_not_closable' },
      options: ['bw', 'fw'].map((option) => ({ option, places: [place] })),
    })
    expect(facts(used).items.map(({ id, places }) => [id, places.length])).toEqual([
      ...[
        ['bw', 1],
        ['fw', 1],
      ],
      // in the order they are offered in
      ...[
        ['shut', 0],
        ['plain', 0],
      ],
    ])
  })

  it('may be called otherwise, and the page says where it is used', () => {
    const { effect } = edited(used, { names: [{ option: 'bw', label: 'Butt' }] })
    expect(effect.renamed[0]?.usedIn).toEqual([place])
  })
})

describe('a list the parts of something are made of', () => {
  const rows = put([...FIELDS, 'limits'], {
    ...{ type: 'table', label: named('limits'), rows: { over: 'types' } },
    columns: { top: fieldOf('number') },
  })
  const group = put([...JOINT, 'field_groups', 'made'], {
    ...{ label: named('made'), repeat_over: 'types', fields: { heat: fieldOf('text') } },
  })
  it.each([
    ['a table with a row for each', rows],
    ['a group for each', group],
    // of other records than those of the table
    [
      'a group of other records',
      put(['record_types', 'hand', 'field_groups', 'made'], {
        ...{ label: named('made'), repeat_over: 'types', fields: { heat: fieldOf('text') } },
      }),
    ],
  ])('%s: only its names change', (_what, op) => {
    const built = withItems(TYPES, op)
    expect(validateDefinition(built)).toEqual([])
    expect(facts(built).onlyNames).toBe(true)
    for (const asked of [{ added: ['Rack'] }, { closed: ['plain'] }, { opened: ['shut'] }])
      expect(answer(built, asked)).toBe('options: only_names')
    const { effect } = edited(built, { names: [{ option: 'bw', label: 'Butt' }] })
    expect(effect.onlyNames).toBe(true)
  })
  it('of any other list the rest changes too', () => {
    expect(facts(BASE).onlyNames).toBe(false)
  })
})

describe('the tables that change', () => {
  const grid = (id: string, record: string, columns: readonly string[]): FixtureOp =>
    view({ type: 'grid', record_type: record, label: named(id), columns }, id)
  it('are all that show the list: past a link, over a group and with several of it as well', () => {
    const definition = withItems(
      TYPES,
      put([...HAND, 'state'], fieldOf('choice', { options: 'types', many: true })),
      grid('hands', 'hand', ['hand_no', 'state']),
      grid('nicks', 'hand', ['hand_no', 'nick']),
      type('tag', { fields: { of: fieldOf('link', { to: 'joint' }) } }),
      grid('tags', 'tag', ['no', 'of.zone']),
      grid('bare_tags', 'tag', ['no', 'of']),
      type('sheet_of', {
        fields: { other: fieldOf('text') },
        field_groups: {
          each: { label: named('each'), repeat_over: 'types', fields: { heat: fieldOf('text') } },
        },
      } as Parameters<typeof type>[1]),
      grid('sheets', 'sheet_of', ['no', 'group:each']),
      put(['modules', 'jobs', 'menu'], ['joints', 'hands', 'nicks', 'tags', 'bare_tags', 'sheets']),
    )
    expect(validateDefinition(definition)).toEqual([])
    const labels = ['joints', 'hands', 'tags', 'sheets'].map(named)
    expect(
      facts(definition)
        .tables.map(({ en }) => en)
        .toSorted(),
    ).toEqual(labels.map(({ en }) => en).toSorted())
  })
})

describe('the fields it is written in', () => {
  const OF = { options: 'types' }
  const everywhere = withItems(
    TYPES,
    put([...HAND, 'state'], fieldOf('choice', { options: 'types', many: true })),
    put([...FIELDS, 'gang', 'through', 'way'], fieldOf('choice', OF)),
    put([...FIELDS, 'gang', 'through', 'note'], fieldOf('text')),
    put([...FIELDS, 'passes'], {
      ...{ type: 'table', label: named('passes'), rows: 'free' },
      columns: { by: fieldOf('choice', OF), at: fieldOf('text') },
    }),
    put([...JOINT, 'field_groups', 'sides', 'fields', 'way'], fieldOf('choice', OF)),
    put([...FIELDS, 'worked'], {
      ...{ type: 'computed', label: named('worked'), options: 'types' },
      formula: { cases: [{ otherwise: true, value: 'bw' }] },
    }),
    put([...JOINT, 'archived_fields'], {
      gone: { field: fieldOf('choice', OF), places: [], roles: {} },
    }),
  )

  it('are all that hold a value: not one that is worked out, nor one in the archive', () => {
    expect(validateDefinition(everywhere)).toEqual([])
    const text = optionFields(everywhere, 'types').map(({ type: of, in: where, field, part }) =>
      [of, where, field, ...(part === null ? [] : [part])].join(' '),
    )
    expect(text.toSorted()).toEqual(
      [
        'hand record state',
        ...['group sides way', 'link gang way', 'record zone', 'table passes by'].map(
          (one) => `joint ${one}`,
        ),
      ].toSorted(),
    )
    expect(optionFields(everywhere, 'nothing')).toEqual([])
  })
})

describe('a table rules look records up in', () => {
  const table = (match: readonly unknown[], to = 'x'): FixtureOp =>
    doing(
      { set: 'remarks', to },
      { on: ['create', 'update'], lookup: { table: 'norm', match, prefer: 'highest' } },
    )
  const NORM = type('norm', {
    fields: {
      kinds: fieldOf('choice', { options: 'types', many: true }),
      kind: fieldOf('choice', { options: 'types' }),
      zone: fieldOf('choice', { options: 'types' }),
      gives: fieldOf('choice', { options: 'types' }),
    },
  })
  const GRID = [
    view({ type: 'grid', record_type: 'norm', label: named('norms'), columns: ['no', 'gives'] }),
    put(['modules', 'jobs', 'menu'], ['joints', 'made']),
  ]
  const looked = (definition: JsonObject): readonly string[] =>
    lookedUpFields(definition, 'types').map(({ type: of, field }) => `${of}.${field}`)

  it('is asked by the fields the rule looks at, whichever way it is written', () => {
    const several = withItems(TYPES, NORM, ...GRID, table([{ field: 'zone', in: 'kinds' }]))
    expect(validateDefinition(several)).toEqual([])
    expect(looked(several)).toEqual(['norm.kinds'])
    expect(looked(withItems(TYPES, NORM, table(['zone'])))).toEqual(['norm.zone'])
    expect(facts(several).ruleTables).toEqual([
      { type: 'norm', label: named('norms'), appliesTo: [named('joint')] },
    ])
    expect(edited(several, { added: ['Rack'] }).effect.ruleTables).toHaveLength(1)
  })

  it('is none for a list the rule only gives, or does not look at', () => {
    const giving = withItems(TYPES, NORM, ...GRID, table([], 'lookup.gives'))
    expect([looked(giving), facts(giving).ruleTables]).toEqual([[], []])
    expect(looked(withItems(TYPES, NORM))).toEqual([])
  })
})

describe('a list that was written for one column', () => {
  const column = { type: 'choice' as const, label: 'Shift', options: ['Day', 'Night'] }
  const own = added(JOINTS, column).definition
  const zone = { field: FIELD }

  it('is changed in the same way, and offered to no other column', () => {
    const done = edited(own, {
      ...zone,
      names: [{ option: 'option_1', label: 'Early' }],
      added: ['Late'],
    })
    expect(itemsOf(done.definition, LIST).map(({ id }) => id)).toEqual([
      'option_1',
      'option_2',
      IDS[0],
    ])
    expect(get(get(done.definition['option_lists'], LIST), 'custom')).toBe(true)
    expect(choiceLists(done.definition, 'joints')?.map(({ id }) => id)).not.toContain(LIST)
  })

  it('is told of by no name of its own', () => {
    const elsewhere = change(own, put([...FIELDS, FIELD, 'label'], both('Turn')))
    const { list, ...told } = facts(elsewhere, FIELD)
    expect(list).toBe(LIST)
    const { effect } = edited(elsewhere, { ...zone, closed: ['option_1'] })
    for (const one of [told, effect]) expect(JSON.stringify(one)).not.toMatch(/Shift|list_/u)
  })
})

it('a project that is not valid by the rules of today is not changed', () => {
  const outdated = withItems(TYPES, put([...FIELDS, 'remarks', 'default'], 'settings.x'))
  expect(answer(outdated, { added: ['Rack'] })).toBe('definition_outdated')
})
