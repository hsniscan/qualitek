// What the card of a record is made of (decision 0032 §1, §2; K1, K4): a made-up type, its boxes written by hand.
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import { cardOf } from '../../src/index.ts'
import type { CardDefinition } from '../../src/index.ts'
import { change } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  ASSET_CARD,
  boxOf,
  card,
  CARDS,
  cellsOn,
  accessTo,
  hidingFields,
  inBox,
  PLAIN,
  readsAll,
  tabOf,
  turned,
} from './card-fixture.ts'

const FIELDS = ['record_types', 'asset', 'fields']
const outline = ({ tabs }: CardDefinition): object =>
  Object.fromEntries(
    tabs.map(({ id, label, boxes }) => [
      `${id}: ${label?.['en'] ?? '-'}`,
      boxes.map((box) => `${box.kind} ${box.label?.['en'] ?? '-'}: ${inBox(box).join(' ')}`),
    ]),
  )
const withView = (view: object): JsonObject =>
  change(CARDS, { at: ['views', 'asset_card'], set: { ...ASSET_CARD, ...view } })
const rows = (...items: string[]): string =>
  items.flatMap((item) => [`${item}.by_rule`, `${item}.rate`]).join(' ')

describe('the card of a type', () => {
  it('has the sections of its `detail` view, and what none of them names around them', () => {
    const seen = card(CARDS)
    expect(seen.tabs.map(({ id }) => id)).toEqual([
      ...['general', 'group:trials', 'linked:letter.about', 'linked:letter.copied'],
      ...['linked:piece.asset', 'links', 'history'],
    ])
    expect(outline(seen)).toEqual({
      'general: -': [
        'facts -: doc twin',
        'facts Where en: job keeper',
        'facts Made en: day doc.title',
        'places places en: places[0] places[1] places[2]',
        'group Stuff en: s2.batch s2.grade s1.batch s1.deep s1.grade',
        'facts Tests en: mass',
        'links Pieces en: helpers',
        'facts Site: shade',
        'facts -: asset_no note reason',
        'rows log en: log',
        'facts -: extra bonus',
      ],
      'group:trials: Tests en': [`group Tests en: ${rows('t5', 't4', 't3', 't2', 't1')}`],
      // two of one type in one section: the type and the link say which is which
      'linked:letter.about: letter en, about en': ['linked letter en, about en: letter.about'],
      'linked:letter.copied: letter en, copied en': ['linked letter en, copied en: letter.copied'],
      'linked:piece.asset: Pieces en': ['linked Pieces en: piece.asset'],
      'links: -': [
        'links -: doc helpers job places twin',
        'linked asset en, twin en: asset.twin',
        'linked slip en: slip.of',
      ],
      'history: -': ['history -: '],
    })
  })

  it('without one follows its first table in the menu, and lists who has it in their number', () => {
    expect(outline(card(PLAIN))).toEqual({
      'general: -': [
        'facts -: keeper doc job twin',
        'facts -: asset_no shade mass day note reason',
        'group ends en: s2.batch s2.grade s1.batch s1.deep s1.grade',
        'links helpers en: helpers',
        'rows log en: log',
        'places places en: places[0] places[1] places[2]',
        'facts -: extra bonus',
      ],
      'group:trials: trials en': [`group trials en: ${rows('t5', 't4', 't3', 't2', 't1')}`],
      'linked:piece.asset: piece en': ['linked piece en: piece.asset'],
      'links: -': [
        'links -: doc helpers job places twin',
        'linked asset en, twin en: asset.twin',
        'linked letter en, about en: letter.about',
        'linked letter en, copied en: letter.copied',
        'linked slip en: slip.of',
      ],
      'history: -': ['history -: '],
    })
  })

  it('names the boxes and the tabs that are its own by their ids, each once', () => {
    const { tabs } = card(CARDS)
    const boxes = tabs.flatMap((tab) => tab.boxes)
    expect(new Set(boxes.map(({ id }) => id)).size).toBe(boxes.length)
    const own = [...tabs, ...boxes].filter(({ label }) => label === null).map(({ id }) => id)
    expect(own).toEqual([
      'general',
      'links',
      'history',
      'parents',
      'rest',
      'custom',
      'own_links',
      'history',
    ])
  })

  it('does not depend on the order of the keys of a stored definition', () => {
    for (const definition of [CARDS, PLAIN]) {
      const stored = card(turned(definition) as JsonObject)
      expect(stored).toEqual(card(definition))
      expect(cellsOn(stored)).toEqual(cellsOn(card(definition)))
      expect(outline(stored)).toEqual(outline(card(definition)))
    }
  })

  it('has a field that is called as something every object has', () => {
    const at = [...FIELDS, 'constructor']
    const one = card(change(CARDS, { at, set: { type: 'text', label: named('builder') } }))
    expect(boxOf(one, 'facts', 'rest').fields).toContainEqual({
      ...{ path: 'constructor', label: named('builder'), type: 'text' },
    })
  })

  it('is nobody’s who does not read the type, as one that is not there', () => {
    const access = accessTo(change(CARDS, readsAll({ records: { job: ['read'] } })))
    expect([cardOf(access, 'asset'), cardOf(access, 'nothing')]).toEqual([null, null])
  })
})

describe('a field', () => {
  it('is named and read as the column of a table', () => {
    const one = card(CARDS)
    expect(boxOf(one, 'facts', 'section:3').fields).toEqual([
      { path: 'mass', label: named('mass'), type: 'number', unit: 'kg' },
    ])
    expect(boxOf(one, 'facts', 'section:2').fields[0]).toEqual({
      ...{ path: 'day', label: named('day'), type: 'date', emptyLabel: named('any day') },
    })
    const night = { id: 'places#0', label: named('night') }
    expect(boxOf(one, 'places', 'places:places').fields).toEqual([
      ...['first', 'second'].map((name, n) => ({
        ...{ path: `places[${String(n)}]`, label: named(name), type: 'link', opens: 'person' },
        top: night,
      })),
      { path: 'places[2]', label: named('alone'), type: 'link', opens: 'person' },
    ])
    expect(boxOf(one, 'links', 'links:helpers').fields).toEqual([
      {
        ...{ path: 'helpers', label: named('helpers'), type: 'link', opens: 'person' },
        through: [{ path: 'helpers.hours', label: named('hours'), type: 'number', unit: 'h' }],
      },
    ])
    expect(boxOf(one, 'rows', 'rows:log')).toMatchObject({
      ...{ field: 'log', list: 'small', columns: [{ path: 'log.point', label: named('point') }] },
    })
    expect(Object.keys(one.lists).toSorted()).toEqual(['moods', 'paces', 'small'])
    expect(one.lists['paces']).toMatchObject([{ id: 'slow', label: named('slow') }])
  })

  it('of a group says what the program writes beside a value, and which items have no such field', () => {
    const one = card(CARDS)
    expect(boxOf(one, 'group', 'group:trials')).toMatchObject({
      onlyFilled: true,
      columns: [
        { path: 'by_rule', aside: true },
        { path: 'rate', unit: '%' },
      ],
    })
    expect(boxOf(one, 'group', 'group:trials').columns[1]).not.toHaveProperty('aside')
    const small = boxOf(one, 'group', 'group:ends')
    expect(small).not.toHaveProperty('onlyFilled')
    expect(small.columns.map(({ path }) => path)).toEqual(['batch', 'deep', 'grade'])
    expect(small.rows).toEqual([
      { item: 's2', label: named('s2'), without: ['deep'] },
      { item: 's1', label: named('s1') },
    ])
  })

  it('that a link leads from opens a card only of a type the person reads', () => {
    const records = { asset: ['read'], job: ['read'] }
    const one = card(change(CARDS, readsAll({ records, modules: ['jobs', 'site'] })))
    expect(boxOf(one, 'facts', 'section').fields[0]).toMatchObject({ path: 'job', opens: 'job' })
    expect(JSON.stringify(one)).not.toContain('"opens":"person"')
  })

  it('that waits for a part of the program is not drawn, and comes with the part', () => {
    expect(JSON.stringify(card(CARDS))).not.toMatch(/total|outcome/)
    const runs = { computed: true, steps: false, rules: false, fills: true }
    const later = card(CARDS, 'asset', runs)
    expect(inBox(boxOf(later, 'facts', 'section:2'))).toEqual(['day', 'doc.title', 'total'])
    expect(boxOf(later, 'group', 'group:trials').columns).toHaveLength(3)
    expect(later.header.fields.map(({ path }) => path)).toEqual(['mass', 'total', 'doc.title'])
  })
})

describe('a column of the table', () => {
  const at = [...FIELDS, 'fresh']
  const fresh = (label: string): JsonObject =>
    change(CARDS, { at, set: { type: 'text', custom: true, label: named(label) } })
  const added = (one: CardDefinition): object => boxOf(one, 'facts', 'custom').fields

  it('that is added, renamed, taken away and brought back is so on the card', () => {
    const extra = [{ path: 'extra' }, { path: 'bonus' }]
    expect(added(card(CARDS))).toMatchObject(extra)
    expect(added(card(fresh('new')))).toMatchObject([
      ...extra,
      { path: 'fresh', label: named('new') },
    ])
    expect(added(card(fresh('other')))).toMatchObject([
      ...extra,
      { path: 'fresh', label: named('other') },
    ])
    expect(card(change(fresh('new'), { at, remove: true }))).toEqual(card(CARDS))
    expect(
      card(
        change(change(fresh('new'), { at, remove: true }), {
          at,
          set: { type: 'text', custom: true, label: named('new') },
        }),
      ),
    ).toEqual(card(fresh('new')))
  })
})

describe('a section', () => {
  it('may have a part of a group, a place and a single cell: each stands once', () => {
    const one = card(
      withView({
        sections: [
          { label: named('A'), fields: ['group:ends:s1', 'places[1]', 'note'] },
          { label: named('B'), fields: ['s2.grade', 'places', 'note', 'group:ends:s2'] },
          { label: named('C'), fields: ['t1.rate', 'nothing.at_all', 'places'] },
        ],
      }),
    )
    expect(outline(one)).toMatchObject({
      'general: -': [
        'facts -: keeper doc job twin',
        'facts A en: note',
        'group ends en: s1.batch s1.deep s1.grade',
        'places places en: places[1]',
        'facts B en: s2.grade',
        'places places en: places[0] places[2]',
        'group ends en: s2.batch',
        // C: the places are gone, and a cell of a group that is a tab stays there
        'facts Site: shade',
        'facts -: asset_no mass day reason',
        'links helpers en: helpers',
        'rows log en: log',
        'facts -: extra bonus',
      ],
    })
    const ids = one.tabs.flatMap(({ boxes }) => boxes.map(({ id }) => id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('with two boxes and no field of its own names both', () => {
    const one = card(
      withView({ sections: [{ label: named('Both'), fields: ['group:ends', 'helpers'] }] }),
    )
    const labels = tabOf(one, 'general')?.boxes.map(({ label }) => label?.['en'])
    expect(labels).toEqual(expect.arrayContaining(['Both en, ends en', 'Both en, helpers en']))
  })
})

describe('a group', () => {
  it('is a tab with more than four items and more than one field, also when all but one wait', () => {
    const without = (...names: string[]): JsonObject =>
      change(
        CARDS,
        ...names.map((name) => ({
          at: ['record_types', 'asset', 'field_groups', 'trials', 'fields', name],
          remove: true as const,
        })),
      )
    expect(tabOf(card(without('by_rule')), 'group:trials')).toBeDefined()
    // one field and nothing that comes: a small table among the others
    const small = card(without('by_rule', 'outcome'))
    expect(tabOf(small, 'group:trials')).toBeUndefined()
    expect(boxOf(small, 'group', 'group:trials')).not.toHaveProperty('onlyFilled')
    // nothing to draw: neither a tab nor a box
    expect(JSON.stringify(card(without('by_rule', 'rate')))).not.toContain('trials')
  })
})

describe('what stands under the number', () => {
  const header = (definition: JsonObject, id?: string): readonly string[] =>
    card(definition, id).header.fields.map(({ path }) => path)

  it('is the header without the number, or what the type says of itself, or its first table', () => {
    expect(header(CARDS)).toEqual(['mass', 'doc.title'])
    expect(header(PLAIN, 'letter')).toEqual(['subject'])
    // the fields of the record first; a company and what is read through a link only fill up
    expect(header(PLAIN)).toEqual(['shade', 'mass', 'extra', 't1.by_rule'])
    const at = ['views', 'asset_table', 'columns']
    expect(header(change(PLAIN, { at, set: ['asset_no', 'job.note', 'keeper', 'mass'] }))).toEqual([
      ...['mass', 'job.note', 'keeper'],
    ])
  })

  it('is what tells the record apart when nothing in the header is drawn', () => {
    const written = Object.entries(CARDS['views'] as JsonObject).find(
      ([, view]) => (view as JsonObject)['header'] !== undefined,
    )
    const at = ['views', written?.[0] ?? '', 'header']
    // the number is the title, and the other one waits for a part of the program
    for (const set of [['total'], ['asset_no', 'total'], []])
      expect(header(change(CARDS, { at, set }))).toEqual(header(PLAIN))
  })

  it('leaves out what the table has hidden for everybody', () => {
    const layout = { id: 'l1', order: [], hidden: ['shade', 'extra', 't1.by_rule'] }
    const hidden = change(PLAIN, { at: ['views', 'asset_table', 'layout'], set: layout })
    expect(header(hidden)).toEqual(['mass', 'keeper', 'job.note'])
  })

  it('names a record without a number by its links', () => {
    const { header: slip } = card(PLAIN, 'slip')
    expect(slip.namedBy).toEqual(['by', 'of'])
    expect(slip.fields.map(({ path }) => path)).toEqual(['text', 'by', 'of'])
    expect(card(PLAIN).header).not.toHaveProperty('namedBy')
  })
})

describe('what is closed to the person', () => {
  const without = (gone: Readonly<Record<string, readonly string[]>>, view: object): JsonObject =>
    change(
      withView(view),
      ...Object.entries(gone).flatMap(([type, names]) =>
        names.map((name) => {
          const [group = '', part] = name.split('.')
          const at = part === undefined ? ['fields', name] : ['field_groups', group, 'fields', part]
          return { at: ['record_types', type, ...at], remove: true as const }
        }),
      ),
    )
  const sections = (...gone: string[]): object => ({
    header: ASSET_CARD.header.filter((path) => !gone.includes(path)),
    sections: ASSET_CARD.sections.map((one) => ({
      ...one,
      fields: one.fields.filter((path) => !gone.includes(path)),
    })),
  })

  it.each([
    ['a field, and what is worked out from it', { asset: ['mass'] }, ['mass', 'total'], ['total']],
    ['a link that a tab is of', { letter: ['copied'] }, ['letter.copied'], []],
    ['the only list of a section', { piece: ['asset'] }, ['piece.asset'], []],
    ['a field past a link', { doc: ['title'] }, ['doc.title'], []],
    ['a link', { asset: ['helpers'] }, ['helpers'], []],
  ])('is not on the card at all: %s', (_, hidden: Record<string, string[]>, paths, more) => {
    const role = hidingFields(hidden)
    const own = Object.keys(hidden).includes('asset')
      ? { ...hidden, asset: [...(hidden['asset'] ?? []), ...more] }
      : hidden
    const clean =
      'piece' in hidden
        ? change(without(own, sections(...paths)), {
            at: ['record_types', 'piece', 'key'],
            set: ['piece_no'],
          })
        : without(own, sections(...paths))
    expect(card(change(CARDS, role))).toEqual(card(clean))
  })

  it('takes the last field of a group and of a section away with their boxes', () => {
    const closed = { asset: ['trials.by_rule', 'trials.rate', 'trials.outcome', 'ends', 'shade'] }
    const text = JSON.stringify(card(change(CARDS, hidingFields(closed))))
    expect(text).not.toMatch(/trials|ends|shade|Stuff|Site|moods|rate|batch/)
  })

  it('may leave one field of a big group: then it is a small one', () => {
    const closed = { asset: ['trials.by_rule', 'trials.outcome'] }
    const one = card(change(CARDS, hidingFields(closed)))
    expect(tabOf(one, 'group:trials')).toBeUndefined()
    expect(boxOf(one, 'group', 'group:trials').columns.map(({ path }) => path)).toEqual(['rate'])
  })
})
