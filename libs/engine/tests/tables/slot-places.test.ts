// The places of a link given other names, added at the end and taken away from there (decision 0031, 6b-5; K73 to K80):
// the number of none ever changes, and whatever the project needs the last one for is said.
import { applyPatch, placeNames, validateDefinition } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { get } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import {
  accessDiff,
  compileAccess,
  compileRecords,
  designColumns,
  MAX_COLUMNS,
  MAX_PLACES,
  placeFacts,
  planArrange,
  planEditPlaces,
  viewDefinition,
} from '../../src/index.ts'
import type { EditPlaces, PlacesEffect, PlacesPlan } from '../../src/index.ts'
import { cardOf } from '../../src/cards/index.ts'
import { change } from '../support.ts'
import { CLEANED_CASES, PLACE_CASES } from './place-cases.ts'
import { MARK } from './place-parts.ts'
import { accessOf, JOINTS } from './support.ts'

const HANDS = ['record_types', 'joint', 'fields', 'hands']
const VIEW = ['views', 'joints']
const said = (tr: string, en = tr): { tr: string; en: string } => ({ tr, en })
const [NIGHT, DAY] = [said('Gece', 'Night'), said('Gündüz', 'Day')]
const LABELS = [
  { group: NIGHT, label: said('Birinci', 'First') },
  { group: NIGHT, label: said('İkinci', 'Second') },
  { group: DAY, label: said('Birinci', 'First') },
  { group: DAY, label: said('İkinci', 'Second') },
]
const OWN = [0, 1, 2, 3].map((i) => `hands[${String(i)}]`)
/** Four places under two headings, each a column. */
const CREW: JsonObject = change(
  JOINTS,
  { at: [...HANDS, 'max'], set: 4 },
  { at: [...HANDS, 'slot_labels'], set: LABELS },
  { at: [...VIEW, 'columns'], set: ['plan', 'zone', ...OWN, 'size', 'remarks', 'group:sides'] },
  { at: [...VIEW, 'new_row'], remove: true },
  { at: [...VIEW, 'filters'], remove: true },
)

const HAND = { view: 'joints', field: 'hands' }
const NOTHING: EditPlaces = { ...HAND, names: [], added: [], removesLast: false }
const plan = (
  definition: JsonObject,
  asked: Partial<EditPlaces>,
): ReturnType<typeof planEditPlaces> => planEditPlaces(definition, { ...NOTHING, ...asked })
function planned(definition: JsonObject, asked: Partial<EditPlaces>): PlacesPlan {
  const done = plan(definition, asked)
  if (!done.ok)
    throw new Error(
      [JSON.stringify(done), ...validateDefinition(definition).map((one) => one.message)].join(
        '\n',
      ),
    )
  return done
}
const effect = (definition: JsonObject, asked: Partial<EditPlaces>): PlacesEffect =>
  planned(definition, asked).effect
const fieldIn = (definition: JsonObject): JsonObject =>
  HANDS.reduce<unknown>((node, key) => get(node as JsonObject, key), definition) as JsonObject
const namesIn = (definition: JsonObject, lang: 'tr' | 'en' = 'en'): readonly unknown[] =>
  placeNames(fieldIn(definition)).map(({ full }) => full[lang])
const columnsIn = (definition: JsonObject): readonly unknown[] =>
  get(get(definition['views'], 'joints'), 'columns') as readonly unknown[]
const orderIn = (definition: JsonObject): readonly string[] =>
  compileAccess(definition)
    .tables.get('joints')
    ?.columns.map(({ path }) => path) ?? []
const arranged = (order: readonly string[], hidden: readonly string[] = []): JsonObject =>
  change(CREW, { at: [...VIEW, 'layout'], set: { id: '0123456789ab', order, hidden } })
/** 'size' stands between the two headings. */
const apart = (): JsonObject => {
  const first = ['plan', 'zone', 'hands[0]', 'hands[1]', 'size', 'hands[2]', 'hands[3]']
  return arranged([...first, ...orderIn(CREW).filter((path) => !first.includes(path))])
}
const problems = (definition: JsonObject, asked: Partial<EditPlaces>): unknown => {
  const done = plan(definition, asked)
  return done.ok || done.code !== 'validation_failed' ? done : done.problems
}

describe('the places of a link', () => {
  it('are told with their names, and the last with what keeps it', () => {
    const facts = placeFacts(JOINTS, HAND)
    if (!facts.ok) throw new Error(facts.code)
    expect(facts).toMatchObject({
      ...{ recordType: 'joint', limit: MAX_PLACES, label: { en: 'hands en' }, isCustom: false },
    })
    expect(facts.sees.length).toBeGreaterThan(0)
    expect(facts.items.map(({ place, name, group }) => [place, name['en'], group])).toEqual([
      [0, 'hands en 1', null],
      [1, 'hands en 2', null],
    ])
    // 'hands[1].nick' is a column
    expect(facts.items.map(({ keptBy }) => keptBy)).toEqual([
      [],
      [{ kind: 'screen', where: 'views.joints.columns' }],
    ])
    const crew = placeFacts(CREW, HAND)
    expect(crew).toMatchObject({ items: OWN.map(() => ({ isInTable: true, keptBy: [] })) })
  })

  it('are found from every column of one, and from no other column', () => {
    const columns = designColumns(JOINTS, 'joints', compileAccess(JOINTS)) ?? []
    expect(columns.filter(({ places }) => places !== undefined).map(({ place }) => place)).toEqual([
      ...['hands[0]', 'hands[1]'],
    ])
    for (const field of ['gang', 'zone', 'nothing', 'hands[0]'])
      expect(placeFacts(JOINTS, { view: 'joints', field })).toMatchObject({
        problems: [{ at: 'field', rule: 'enum' }],
      })
    expect(placeFacts(JOINTS, { ...HAND, view: 'nothing' })).toMatchObject({ code: 'not_found' })
  })
})

describe('another name', () => {
  it('changes the names alone, and back: no list, no role, nothing else (K73, K83)', () => {
    const done = planned(CREW, { names: [{ place: 1, group: 'Night', label: 'Helper' }] })
    const nodes = LABELS.with(1, { group: NIGHT, label: said('Helper') })
    expect(done.definition).toEqual(change(CREW, { at: [...HANDS, 'slot_labels'], set: nodes }))
    expect(applyPatch(done.definition, done.inverse)).toMatchObject({ definition: CREW })
    expect(accessDiff(CREW, done.definition)).toEqual(accessDiff(CREW, CREW))
    expect(done.effect).toMatchObject({
      renamed: [{ place: 1, was: said('Gece, İkinci', 'Night, Second'), imports: [] }],
      ...{ added: [], removed: null, moved: [] },
      tables: [{ en: 'joints en' }],
    })
  })

  it('leaves what is not sent in every language, and gives a heading that is there in all of them (K79)', () => {
    const done = planned(CREW, { names: [{ place: 2, group: ' night ', label: 'Third' }] })
    expect(namesIn(done.definition, 'tr')).toEqual([
      ...['Gece, Birinci', 'Gece, İkinci', 'Gece, Third', 'Gündüz, İkinci'],
    ])
    expect(namesIn(done.definition)[2]).toBe('Night, Third')
    const label = planned(CREW, { names: [{ place: 0, label: 'Lead' }] })
    expect(fieldIn(label.definition)['slot_labels']).toEqual(
      LABELS.with(0, { group: NIGHT, label: said('Lead') }),
    )
    const group = planned(CREW, { names: [{ place: 0, group: 'Dawn' }] })
    expect(fieldIn(group.definition)['slot_labels']).toEqual(
      LABELS.with(0, { group: said('Dawn'), label: said('Birinci', 'First') }),
    )
  })

  it('a heading of several is written once, and an empty one takes it away', () => {
    const names = [0, 1].map((place) => ({ place, group: place === 0 ? 'Dusk' : 'DUSK' }))
    const done = planned(CREW, { names })
    expect(namesIn(done.definition, 'tr').slice(0, 2)).toEqual(['Dusk, Birinci', 'Dusk, İkinci'])
    const none = planned(CREW, { names: [{ place: 0, group: '' }] })
    expect(fieldIn(none.definition)['slot_labels']).toEqual(
      LABELS.with(0, { label: said('Birinci', 'First') } as never),
    )
  })

  it('is written for all of them where they had none', () => {
    const done = planned(JOINTS, { names: [{ place: 0, label: 'Lead' }] })
    expect(fieldIn(done.definition)).toMatchObject({
      ...{
        max: 2,
        slot_labels: [{ label: said('Lead') }, { label: said('hands tr 2', 'hands en 2') }],
      },
    })
  })

  it('two change places, also under one heading; two that look the same are refused (K79)', () => {
    const swapped = effect(CREW, {
      names: [
        { place: 0, group: 'Day', label: 'First' },
        { place: 2, group: 'Night', label: 'First' },
      ],
    })
    expect(swapped.renamed.map(({ place, name }) => [place, name['en']])).toEqual([
      [0, 'Day, First'],
      [2, 'Night, First'],
    ])
    expect(plan(CREW, { names: [{ place: 0, label: 'SECOND ' }] })).toEqual({
      ...{ ok: false, code: 'column_name_taken', at: 'names.0.label' },
      takenIn: { kind: 'table', label: { tr: 'joints tr', en: 'joints en' } },
    })
    // in one language of the two
    expect(plan(CREW, { names: [{ place: 0, label: 'ikinci' }] })).toMatchObject({
      code: 'column_name_taken',
    })
    // the name of another column, and that of the link itself
    for (const label of ['Size EN', 'hands en'])
      expect(plan(CREW, { names: [{ place: 0, group: '', label }] })).toMatchObject({
        code: 'column_name_taken',
      })
    // what is read past a place goes by it, and is not in its way
    const pastOne = change(CREW, { at: [...VIEW, 'columns', 6], set: 'hands[0].nick' })
    const names = [
      { place: 0, label: 'Second' },
      { place: 1, label: 'First' },
    ]
    expect(plan(pastOne, { names })).toMatchObject({ ok: true })
  })

  it('names moved along the list are told of one by one (K74)', () => {
    const names = [
      { place: 1, group: 'Fill', label: 'First' },
      { place: 2, group: 'Night', label: 'Second' },
      { place: 3, group: 'Day', label: 'First' },
    ]
    const { renamed } = effect(CREW, { names })
    expect(renamed.map(({ place, was, name }) => [place, was['en'], name['en']])).toEqual([
      [1, 'Night, Second', 'Fill, First'],
      [2, 'Day, First', 'Night, Second'],
      [3, 'Day, Second', 'Day, First'],
    ])
  })

  it('a name that is another one in one language alone is told of (K74)', () => {
    const at = [...HANDS, 'slot_labels', 0, 'label']
    const [turkish, english] = [said('Birinci', 'Lead'), said('Usta', 'First')]
    for (const [label, typed] of [
      [turkish, 'Birinci'],
      [english, 'First'],
    ] as const) {
      const { renamed } = effect(change(CREW, { at, set: label }), {
        names: [{ place: 0, label: typed }],
      })
      expect(renamed.map(({ place }) => place)).toEqual([0])
    }
  })

  it('says which other columns stand elsewhere when a heading gathers its own anew', () => {
    const base = apart()
    const done = planned(base, { names: [{ place: 1, group: 'Day', label: 'Zeroth' }] })
    expect(orderIn(done.definition).slice(2, 7)).toEqual([
      ...['hands[0]', 'hands[1]', 'hands[2]', 'hands[3]', 'size'],
    ])
    expect(done.effect.moved).toEqual([{ tr: 'size tr', en: 'size en' }])
  })

  it('says which headings of a file are written there', () => {
    const base = change(CREW, {
      at: ['imports', 'crew'],
      set: {
        ...{
          module: 'jobs',
          label: said('crew'),
          mode: 'upsert',
          record_type: 'joint',
          match: ['plan', 'joint_no'],
        },
        columns: { PLAN: 'plan', NO: 'joint_no', 'HAND 1': 'hands[0]', 'HAND 4': 'hands[3]' },
      },
    })
    expect(effect(base, { names: [{ place: 0, label: 'Lead' }] }).renamed).toMatchObject([
      { imports: ['HAND 1'] },
    ])
    const gone = planned(base, { removesLast: true })
    expect(gone.effect.removed).toMatchObject({ place: 3, imports: ['HAND 4'] })
    expect(get(get(gone.definition['imports'], 'crew'), 'columns')).not.toHaveProperty('HAND 4')
    expect(applyPatch(gone.definition, gone.inverse)).toMatchObject({ definition: base })
  })
})

describe('new places', () => {
  it('get the next numbers, each to the right of the column that was chosen (K75)', () => {
    const third = { group: 'Night', label: 'Third', after: 'hands[1]' }
    const done = planned(CREW, {
      added: [
        third,
        { ...third, label: 'Fourth' },
        { group: '', label: 'Alone', after: 'group:sides' },
      ],
    })
    expect(columnsIn(done.definition)).toEqual([
      ...['plan', 'zone', 'hands[0]', 'hands[1]', 'hands[4]', 'hands[5]', 'hands[2]', 'hands[3]'],
      ...['size', 'remarks', 'group:sides', 'hands[6]'],
    ])
    expect(fieldIn(done.definition)['max']).toBe(7)
    expect(namesIn(done.definition, 'tr').slice(4)).toEqual([
      'Gece, Third',
      'Gece, Fourth',
      'Alone',
    ])
    expect(
      done.effect.added.map(({ place, name, after }) => [place, name['en'], after?.['en']]),
    ).toEqual([
      [4, 'Night, Third', 'Night, Second'],
      [5, 'Night, Fourth', 'Night, Third'],
      [6, 'Alone', 'old en, metal en'],
    ])
    expect(done.effect.moved).toEqual([])
    // three columns under one heading, and nobody has another right
    const tops = compileAccess(done.definition).tables.get('joints')?.columns.slice(2, 8)
    expect(tops?.map(({ top }) => top?.id)).toEqual([
      ...['hands#0', 'hands#0', 'hands#0', 'hands#0', 'hands#2', 'hands#2'],
    ])
    expect(accessDiff(CREW, done.definition)).toEqual(accessDiff(CREW, CREW))
    expect(applyPatch(done.definition, done.inverse)).toMatchObject({ definition: CREW })
  })

  it('stand on the card in the order of the table, and those of no column at the end', () => {
    const added = [{ group: 'Night', label: 'Third', after: 'hands[1]' }]
    const base = planned(CREW, { added }).definition
    const columns = columnsIn(base).filter((one) => one !== 'hands[0]')
    const on = (definition: JsonObject): unknown => {
      const card = cardOf(accessOf(definition, 'writer'), 'joint')
      const boxes = card?.tabs.flatMap((tab) => tab.boxes) ?? []
      const box = boxes.find((one) => one.kind === 'places')
      return box?.kind === 'places' ? box.fields.map(({ path }) => path) : null
    }
    expect(on(base)).toEqual(['hands[0]', 'hands[1]', 'hands[4]', 'hands[2]', 'hands[3]'])
    expect(on(change(base, { at: [...VIEW, 'columns'], set: columns }))).toEqual([
      ...['hands[1]', 'hands[4]', 'hands[2]', 'hands[3]', 'hands[0]'],
    ])
  })

  it('are told where they really stand when a heading takes them elsewhere', () => {
    const base = apart()
    const { added, moved } = effect(base, {
      added: [{ group: 'Day', label: 'Third', after: 'hands[1]' }],
    })
    expect(added[0]?.after).toEqual({ tr: 'size tr', en: 'size en' })
    expect(moved).toEqual([])
  })

  it('are written into and filtered by as the others are (K75, K80)', () => {
    const { definition } = planned(CREW, {
      added: [{ group: 'Fill', label: 'First', after: 'hands[1]' }],
    })
    const columns = viewDefinition(accessOf(definition, 'writer'), 'joints', {
      models: compileRecords(definition),
    })?.view.columns
    const what = (path: string): unknown => {
      const { write, filter, sort, type } = columns?.find((one) => one.path === path) ?? {}
      return { write: { ...write, slot: null }, filter, sort, type }
    }
    expect(what('hands[4]')).toEqual(what('hands[3]'))
    expect(what('hands[4]')).toMatchObject({ write: { field: 'hands' }, filter: true })
    expect(compileRecords(definition).types.get('joint')?.fields.get('hands')).toMatchObject({
      max: 5,
    })
  })

  it('are at most twelve, which keeps nobody from giving one that has more another name (K76)', () => {
    const more = (n: number): EditPlaces['added'] =>
      Array.from({ length: n }, (_, i) => ({ group: '', label: `P${String(i)}`, after: 'zone' }))
    expect(plan(CREW, { added: more(9) })).toMatchObject({ code: 'places_full', limit: MAX_PLACES })
    const full = planned(CREW, { added: more(8) }).definition
    expect(placeNames(fieldIn(full))).toHaveLength(MAX_PLACES)
    const wide = change(
      CREW,
      { at: [...HANDS, 'max'], set: 14 },
      { at: [...HANDS, 'slot_labels'], remove: true },
    )
    expect(plan(wide, { names: [{ place: 13, label: 'Last' }] })).toMatchObject({ ok: true })
    expect(plan(wide, { added: more(1) })).toMatchObject({ code: 'places_full' })
  })

  it('are no more columns than a table can have', () => {
    const left = MAX_COLUMNS - orderIn(CREW).length
    const fields = Array.from({ length: left - 1 }, (_, i): FixtureOp => ({
      at: ['record_types', 'joint', 'fields', `more_${String(i)}`],
      set: { type: 'text', label: said(`more ${String(i)}`) },
    }))
    const columns = [...columnsIn(CREW), ...fields.map((_, i) => `more_${String(i)}`)]
    const base = change(CREW, ...fields, { at: [...VIEW, 'columns'], set: columns })
    const one = { group: '', label: 'One', after: 'zone' }
    expect(plan(base, { added: [one] })).toMatchObject({ ok: true })
    expect(plan(base, { added: [one, { ...one, label: 'Two' }] })).toMatchObject({
      ...{ code: 'table_full', limit: MAX_COLUMNS },
    })
  })
})

describe('the last place', () => {
  it('goes out of the lists of the table and the arrangements, and comes back to them (K77, K78)', () => {
    const order = ['plan', 'hands[3]', 'zone', ...OWN.slice(0, 3), 'size']
    const layout = { id: '0123456789ab', order, hidden: ['hands[3]'] }
    const other = { ...(get(CREW['views'], 'joints') as object), layout }
    const box = (id: string, fields: readonly string[] = []): object => ({ id, fields })
    const card = {
      tabs: [
        {
          id: 'general',
          boxes: [
            { ...box('box_0123456789ab', ['zone', 'hands[3]']), label: said('Made') },
            ...[box('rest'), box('custom')],
          ],
        },
      ],
      hidden: ['hands[3]', 'size'],
    }
    const base = change(
      CREW,
      { at: ['views', 'joints'], set: other },
      { at: ['views', 'others'], set: { ...other, label: said('others') } },
      { at: ['record_types', 'joint', 'card_layout'], set: card },
    )
    expect(validateDefinition(base)).toEqual([])
    const done = planned(base, { removesLast: true })
    expect(JSON.stringify(done.definition)).not.toContain('hands[3]')
    expect(fieldIn(done.definition)).toMatchObject({ max: 3, slot_labels: LABELS.slice(0, 3) })
    expect(done.effect).toMatchObject({ removed: { place: 3, name: { en: 'Day, Second' } } })
    expect(done.effect).toMatchObject({ renamed: [], added: [] })
    expect(applyPatch(done.definition, done.inverse)).toMatchObject({ definition: base })
    // whoever gets the number next is seen
    const again = planned(done.definition, {
      added: [{ group: 'Day', label: 'Second', after: 'zone' }],
    })
    const column = compileAccess(again.definition)
      .tables.get('joints')
      ?.columns.find(({ path }) => path === 'hands[3]')
    expect(column?.startsHidden).toBe(false)
  })

  it('goes out of what another module has added to the table, and that with it when nothing is left', () => {
    const extended = (fields: readonly string[]): JsonObject =>
      change(
        CREW,
        { at: [...VIEW, 'columns'], set: ['plan', 'zone', ...OWN.slice(0, 3)] },
        {
          at: ['record_types', 'joint', 'fields', 'sheet'],
          set: { type: 'text', module: 'papers', label: said('sheet') },
        },
        { at: [...VIEW, 'extensions'], set: [{ module: 'papers', fields }] },
      )
    const some = plan(extended(['sheet', 'hands[3]']), { removesLast: true })
    const all = plan(extended(['hands[3]']), { removesLast: true })
    expect([some, all]).toMatchObject([{ ok: true }, { ok: true }])
    const left = [some, all].map((one) =>
      one.ok ? get(get(one.definition['views'], 'joints'), 'extensions') : null,
    )
    expect(left).toEqual([[{ module: 'papers', fields: ['sheet'] }], []])
  })

  it('goes alone, and never the only one', () => {
    const added = [{ group: '', label: 'New', after: 'zone' }]
    const twice = [{ at: 'places', rule: 'twice' }]
    expect(problems(CREW, { removesLast: true, added })).toEqual(twice)
    expect(problems(CREW, { removesLast: true, names: [{ place: 3, label: 'X' }] })).toEqual(twice)
    expect(problems(CREW, { names: [0, 0].map((place) => ({ place, label: 'X' })) })).toEqual(twice)
    const one = change(
      CREW,
      { at: [...HANDS, 'max'], set: 1 },
      { at: [...HANDS, 'slot_labels'], remove: true },
      { at: [...VIEW, 'columns'], set: ['plan', 'hands[0]'] },
    )
    expect(problems(one, { removesLast: true })).toEqual([{ at: 'places', rule: 'last' }])
    // another one may get another name with it
    const names = [{ place: 0, label: 'Lead' }]
    expect(effect(CREW, { removesLast: true, names }).renamed).toHaveLength(1)
  })

  it('stays when nobody would see a column any more', () => {
    const own = ['hands[2]', 'hands[3]']
    const layout = { id: '0123456789ab', order: [], hidden: ['hands[2]'] }
    const base = change(
      CREW,
      { at: [...VIEW, 'columns'], set: own },
      { at: [...VIEW, 'layout'], set: layout },
    )
    expect(plan(base, { removesLast: true })).toEqual({
      ...{ ok: false, code: 'place_not_removable' },
      places: [{ kind: 'screen', where: 'views.joints.layout' }],
    })
    const only = change(CREW, {
      at: ['views', 'narrow'],
      set: { ...(get(CREW['views'], 'joints') as object), columns: ['hands[3]'] },
    })
    expect(plan(only, { removesLast: true })).toMatchObject({
      places: [{ kind: 'screen', where: 'views.narrow.columns' }],
    })
  })

  // every place of a definition that can name a field, with the place of the link in it
  it('is taken out of every place that names it, or kept by it and said so (K78)', () => {
    const written = <T>(node: T): T =>
      JSON.parse(
        JSON.stringify(node).replaceAll(new RegExp(`(?<=["-.:])${MARK}(?=[".])`, 'gu'), 'hands[3]'),
      ) as T
    const isNamed = (definition: JsonObject): boolean =>
      JSON.stringify(definition).includes('hands[3]')
    const base = change(CREW, {
      at: [...VIEW, 'columns'],
      set: ['plan', 'zone', ...OWN.slice(0, 3)],
    })
    const kinds = { kept: new Set<string>(), cleaned: new Set<string>() }
    for (const { at, ops } of [...PLACE_CASES, ...CLEANED_CASES]) {
      const definition = change(base, ...written(ops))
      // no place of a link can stand there
      if (!isNamed(definition) || validateDefinition(definition).length > 0) continue
      const done = plan(definition, { removesLast: true })
      if (done.ok) expect(isNamed(done.definition), at).toBe(false)
      else expect(done, at).toMatchObject({ code: 'place_not_removable' })
      const where = done.ok ? [] : done.code === 'place_not_removable' ? done.places : []
      expect(done.ok || where.length > 0, at).toBe(true)
      kinds[done.ok ? 'cleaned' : 'kept'].add(at)
    }
    // those it goes out of are asked above, one by one
    expect([...kinds.cleaned]).toEqual([])
    expect([...kinds.kept].toSorted()).toEqual([
      'condition/all/*',
      'condition/any/*',
      'condition/each',
      'condition/field',
      'condition/not',
      'condition/where',
      'condition/{operator}',
      'expression',
      'expression/args/*',
      'expression/cases/*/value',
      'expression/cases/*/when',
      'field/columns/*',
      'field/field',
      'field/formula',
      'field/through/*',
      'field/visible_when',
      'field/where',
      'imports/*/match/*',
      'metrics/*/avg',
      'metrics/*/count',
      'metrics/*/count_distinct',
      'metrics/*/formula',
      'metrics/*/group_by/*',
      'metrics/*/ratio/den/count',
      'metrics/*/ratio/den/count_distinct',
      'metrics/*/ratio/den/sum',
      'metrics/*/ratio/den/where',
      'metrics/*/ratio/num/count',
      'metrics/*/ratio/num/count_distinct',
      'metrics/*/ratio/num/sum',
      'metrics/*/ratio/num/where',
      'metrics/*/sum',
      'metrics/*/variants/*/avg',
      'metrics/*/variants/*/count',
      'metrics/*/variants/*/count_distinct',
      'metrics/*/variants/*/ratio/den/count',
      'metrics/*/variants/*/ratio/den/count_distinct',
      'metrics/*/variants/*/ratio/den/sum',
      'metrics/*/variants/*/ratio/den/where',
      'metrics/*/variants/*/ratio/num/count',
      'metrics/*/variants/*/ratio/num/count_distinct',
      'metrics/*/variants/*/ratio/num/sum',
      'metrics/*/variants/*/ratio/num/where',
      'metrics/*/variants/*/sum',
      'metrics/*/variants/*/when',
      'metrics/*/where',
      'project/groupings/*/groups/*/when',
      'record_types/*/archived_fields/*/field',
      'record_types/*/field_groups/*/fields/*',
      'record_types/*/fields/*',
      'rules/*/check',
      'rules/*/do/*/candidates/where',
      'rules/*/do/*/set',
      'rules/*/do/*/task/values/*',
      'rules/*/do/*/task/values/{keys}',
      'rules/*/do/*/to',
      'rules/*/do/*/values/*',
      'rules/*/do/*/values/{keys}',
      'rules/*/when',
      'scene/layers/*/color_by',
      'scene/layers/*/scale/*/{operator}',
      'scene/layers/*/visible_when',
      'scene/sources/*/objects/*/match/*',
      'templates/*/bindings/*',
      'templates/*/tables/*/columns/*',
      'templates/*/tables/*/rows',
      'templates/*/where',
      'views:dashboard/*/filters/*',
      'views:dashboard/*/parts/*/group_by/*',
      'views:detail/*/header/*',
      'views:detail/*/sections/*/fields/*',
      'views:form/*/sections/*/fields/*',
      'views:grid/*/filters/*',
      'views:grid/*/saved_filters/*/where',
      'views:grid/*/sort/*',
      'views:grid/*/where',
      'views:matrix/*/cell',
      'views:matrix/*/columns',
      'views:matrix/*/rows',
      'views:queue/*/columns/*',
      'views:queue/*/editable/*',
      'workflows/*/guards/*/when',
      'workflows/*/steps/*/repeat/until',
      'workflows/inspection_plans/*/when',
    ])
  })
})

describe('what is asked for', () => {
  it.each<[string, Partial<EditPlaces>, string, string]>([
    ['nothing', {}, 'places', 'same'],
    ['the name it has', { names: [{ place: 0, group: 'Night' }] }, 'places', 'same'],
    ['a place there is not', { names: [{ place: 4, label: 'X' }] }, 'names.0.place', 'enum'],
    ['no name', { names: [{ place: 0, label: ' ' }] }, 'names.0.label', 'minLength'],
    ['a long one', { names: [{ place: 0, label: 'x'.repeat(61) }] }, 'names.0.label', 'maxLength'],
    ['an unseen letter', { names: [{ place: 0, group: 'a\u200bb' }] }, 'names.0.group', 'pattern'],
    [
      ...(['no column', { added: [{ group: '', label: 'X', after: 'nick' }] }] as const),
      ...(['added.0.after', 'enum'] as const),
    ],
    [
      ...([
        'a new one without a name',
        { added: [{ group: 'X', label: '', after: 'zone' }] },
      ] as const),
      ...(['added.0.label', 'minLength'] as const),
    ],
  ])('is refused: %s', (_, asked, at, rule) => {
    expect(problems(CREW, asked)).toEqual([{ at, rule }])
  })

  it('two blocks under one heading are told apart when they are moved', () => {
    const order = ['plan', 'hands[0]', 'hands[1]', 'zone', 'hands[4]', 'hands[5]', 'hands[2]']
    const base = planned(CREW, {
      added: ['Third', 'Fourth'].map((label) => ({ group: 'Night', label, after: 'size' })),
    }).definition
    const all = orderIn(base)
    const asked = [...order, ...all.filter((path) => !order.includes(path))]
    const done = planArrange(base, { view: 'joints', order: asked, hidden: [] }, '0123456789cd')
    if (!done.ok) throw new Error(done.code)
    expect(done.effect.moved.map(({ label }) => label['en'])).toContain('Night, Third, Fourth')
  })
})
