// The page of the NDT rules in the piping package (decision 0023): what a row is made of, what its window asks and says,
// and how a weld finds its rates. The lists are written by hand from §1 to §4 of the decision.
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import { compileAccess, compileRecords, compileSentence, effectiveAccess } from '../src/index.ts'
import { sentenceOf, settleWrite, viewDefinition } from '../src/index.ts'
import { told, write } from './records/made-up.ts'
import { person, readRealDefinition } from './support.ts'

const definition = readRealDefinition()
const at = (...path: string[]): JsonObject =>
  path.reduce((of, key) => of[key] as JsonObject, definition)
const listAt = (of: JsonObject, key: string): readonly JsonObject[] =>
  of[key] as unknown as readonly JsonObject[]

const RULE = at('record_types', 'ndt_rule')
const FIELDS = RULE['fields'] as JsonObject
const FORM = at('views', 'ndt_rule_form')
const WELD = at('record_types', 'weld')
const METHODS = ['mt_pt', 'rt', 'ut', 'paut', 'pmi', 'ferrite', 'pwht', 'ht']
const CRITERIA = [
  ...['weld_types', 'size_min', 'size_max', 'thickness_min', 'thickness_max'],
  ...['piping_classes', 'fluid_codes'],
]
const lookup = listAt(definition, 'rules').find(({ id }) => id === 'ndt_requirement') ?? {}

describe('a row of the rules (§1)', () => {
  it('has a number of its own, the criteria, every method side by side and a note', () => {
    expect(RULE['key']).toEqual(['rule_no'])
    expect(FIELDS['rule_no']).toMatchObject({ type: 'sequence', pattern: 'NDT-{000}' })
    expect(Object.keys(FIELDS)).toEqual(['rule_no', ...CRITERIA, 'vt_rate', 'note'])
    const methods = listAt(at('option_lists', 'ndt_methods'), 'items')
    expect(methods.map(({ id }) => id)).toEqual(METHODS)
    expect(methods.map(({ short }) => (short as JsonObject)['tr'])).toEqual([
      ...['MT/PT', 'RT', 'UT', 'PAUT', 'PMI', 'Ferrite', 'PWHT', 'HT'],
    ])
  })

  it('asks for nothing: an empty choice says "All"', () => {
    for (const [name, field] of Object.entries(FIELDS))
      expect(field, name).not.toHaveProperty('required')
    for (const name of ['weld_types', 'piping_classes', 'fluid_codes'])
      expect(FIELDS[name], name).toMatchObject({
        ...{ many: true, empty_label: { tr: 'Hepsi', en: 'All' } },
      })
  })

  it('shows its rates in the table, the number stays when it is scrolled', () => {
    const access = effectiveAccess(compileAccess(definition), person(['qc_engineer']))
    const paths = viewDefinition(access, 'ndt_rules_grid')?.view.columns.map(({ path }) => path)
    expect(paths).toEqual([
      ...['rule_no', ...CRITERIA, 'vt_rate'],
      ...METHODS.map((method) => `${method}.percent`),
      'note',
    ])
    expect(at('views', 'ndt_rules_grid')['frozen']).toEqual(['rule_no'])
  })

  it('can be written with a type and one rate, and neither with a wrong rate nor with a wrong type', () => {
    const model = compileRecords(definition).types.get('ndt_rule')
    if (model === undefined) throw new Error('no such type')
    const made = write({ weld_types: ['bw'], rates: { rt: { percent: 10 } } }, { model })
    if (!made.ok) throw new Error(told(made).join())
    const settled = settleWrite(made.open, { owner: null, holds: () => true })
    if (!settled.ok) throw new Error(told(settled).join())
    expect(settled.write.data).toMatchObject({ weld_types: ['bw'], rates: { rt: { percent: 10 } } })
    const wrong = write({ weld_types: ['zz'], rates: { rt: { percent: 101 } } }, { model })
    expect(wrong.ok).toBe(false)
  })
})

describe('its window (§3)', () => {
  const sections = listAt(FORM, 'sections')

  it('asks for the criteria and the usual methods; the others and the note come folded', () => {
    expect(
      sections.map(({ label, folded, fields }) => [
        (label as JsonObject)['tr'],
        folded ?? false,
        fields,
      ]),
    ).toEqual([
      ['Hangi kaynaklar', false, CRITERIA],
      [
        'NDT oranı',
        false,
        ['vt_rate', 'mt_pt.percent', 'rt.percent', 'ut.percent', 'paut.percent'],
      ],
      ['Öteki yöntemler', true, ['pmi.percent', 'ferrite.percent', 'pwht.percent', 'ht.percent']],
      ['Not ekle', true, ['note']],
    ])
  })

  const sentence = compileSentence(definition, 'ndt_rule_form')
  const said = (values: object, lang: string): string | null =>
    sentence === null
      ? null
      : sentenceOf(sentence, values as JsonObject, { lang, sees: () => true })

  it.each<[object, string, string]>([
    [
      { weld_types: ['bw', 'gw'], size_min: 2, rates: { rt: { percent: 10 } } },
      'BW ve GW kaynaklarında, 2 inç ve üstünde: RT %10',
      'BW and GW welds, 2 inch and over: RT 10%',
    ],
    [
      { vt_rate: 50, rates: { mt_pt: { percent: 0 }, ferrite: { percent: 5 } } },
      'Bütün kaynaklarda: VT %50, MT/PT %0, Ferrite %5',
      'All welds: VT 50%, MT/PT 0%, Ferrite 5%',
    ],
    [
      { size_max: 1.5, thickness_min: 6, thickness_max: 19, vt_rate: 100 },
      'Bütün kaynaklarda, 1 1/2 inç ve altında, et kalınlığı 6 ile 19 mm arasında: VT %100',
      'All welds, 1 1/2 inch and under, wall thickness 6 to 19 mm: VT 100%',
    ],
    [
      { weld_types: ['let'], thickness_max: 19 },
      'LET kaynaklarında, et kalınlığı 19 mm ve altında',
      'LET welds, wall thickness 19 mm and under',
    ],
  ])('says %j', (values, tr, en) => {
    expect([said(values, 'tr'), said(values, 'en')]).toEqual([tr, en])
  })
})

describe('the rate of a weld (§2, §4)', () => {
  const match = listAt(lookup['lookup'] as JsonObject, 'match')
  const actions = listAt(lookup, 'do')

  it('comes from the highest of the rules that fit, and follows every criterion', () => {
    expect(lookup['lookup']).toMatchObject({ table: 'ndt_rule', prefer: 'highest' })
    expect(match).toEqual([
      { field: 'weld_type', in: 'weld_types' },
      { field: 'size_inch', from: 'size_min', to: 'size_max' },
      { field: 'thickness_mm', from: 'thickness_min', to: 'thickness_max' },
      { field: 'piping_class', in: 'piping_classes' },
      { field: 'fluid_code', in: 'fluid_codes' },
    ])
    expect(lookup['on']).toEqual([
      'create',
      ...match.map(({ field }) => `update:${field as string}`),
    ])
  })

  it('carries the number of its rule, method by method; that of the visual inspection is 100 without one', () => {
    expect(actions).toEqual([
      {
        ...{ set: '{method}.group_rate', to: 'lookup.{method}.percent' },
        row: { '{method}.group_rule': 'rule_no' },
      },
      { set: 'vt_rate', to: 'lookup.vt_rate' },
    ])
    expect((WELD['fields'] as JsonObject)['vt_rate']).toMatchObject({ default: 100 })
  })

  // decision 0022 §7: the number is written by the rule alone, the rates by the two engineers
  it('is written by the quality and the welding engineer, its number by nobody', () => {
    const access = compileAccess(definition)
    const able = (path: string): readonly string[] =>
      Object.keys(at('roles')).filter(
        (role) =>
          effectiveAccess(access, person([role]))
            .record('weld', 'update')
            ?.permits.some(({ writable }) => writable.has(path)) === true,
      )
    for (const path of ['vt_rate', 'ndt.group_rate'])
      expect(able(path), path).toEqual(['qc_engineer', 'welding_engineer'])
    expect(able('ndt.group_rule')).toEqual([])
    expect(able('weld_date').length).toBeGreaterThan(2)
  })

  it('and the lookup says what the window checks: which fields are two ends, and what a rule is for', () => {
    const ends = match.filter((one) => 'from' in one).map(({ from, to }) => [from, to])
    expect(ends).toEqual([
      ['size_min', 'size_max'],
      ['thickness_min', 'thickness_max'],
    ])
    const values = actions.map(({ to }) => (to as string).slice('lookup.'.length))
    const inWindow = listAt(FORM, 'sections').flatMap(({ fields }) => fields as unknown as string[])
    const rates = values.flatMap((value) =>
      METHODS.map((method) => value.replace('{method}', method)),
    )
    expect(inWindow.filter((path) => path === 'vt_rate' || path.endsWith('.percent'))).toEqual(
      expect.arrayContaining([...new Set(rates)]),
    )
  })

  it('missing in every method is found by a saved filter of the weld log', () => {
    const saved = listAt(at('views', 'weld_log_grid'), 'saved_filters')
    expect(
      saved.find(({ label }) => (label as JsonObject)['tr'] === 'Kuralı olmayan kaynaklar'),
    ).toEqual({
      label: { tr: 'Kuralı olmayan kaynaklar', en: 'Welds without a rule' },
      where: { all: METHODS.map((method) => ({ field: `${method}.group_rule`, is: null })) },
    })
  })
})

it('no rule comes ready and no standard is named (N1)', () => {
  const page = JSON.stringify([RULE, FORM, at('views', 'ndt_rules_grid'), lookup])
  expect(page).not.toMatch(/ASME|B31|\bEN \d|\bISO\b|\bAPI\b/u)
  expect(definition).not.toHaveProperty('record_presets')
})
