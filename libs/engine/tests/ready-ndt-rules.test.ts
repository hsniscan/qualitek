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

const model = compileRecords(definition).types.get('ndt_rule')
/** What is wrong with these values of a new rule; empty: it can be written. */
function wrongIn(values: object): readonly string[] {
  if (model === undefined) throw new Error('no such type')
  const checked = write(values, { model })
  return checked.ok ? [] : told(checked)
}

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

  it('can be written with a type and one rate, and not with a type there is none of', () => {
    if (model === undefined) throw new Error('no such type')
    const made = write({ weld_types: ['bw'], rates: { rt: { percent: 10 } } }, { model })
    if (!made.ok) throw new Error(told(made).join())
    const settled = settleWrite(made.open, { owner: null, holds: () => true })
    if (!settled.ok) throw new Error(told(settled).join())
    expect(settled.write.data).toMatchObject({ weld_types: ['bw'], rates: { rt: { percent: 10 } } })
    expect(wrongIn({ weld_types: ['zz'], rates: { rt: { percent: 10 } } })).toEqual([
      'weld_types: unknown_option',
    ])
  })

  it('takes a rate from 0 to 100, the visual inspection and every method alike', () => {
    for (const rate of [0, 100]) {
      const rates = Object.fromEntries(METHODS.map((method) => [method, { percent: rate }]))
      expect(wrongIn({ vt_rate: rate, rates }), String(rate)).toEqual([])
    }
    for (const [rate, code] of [
      [-1, 'too_small'],
      [101, 'too_large'],
    ] as const) {
      expect(wrongIn({ vt_rate: rate })).toEqual([`vt_rate: ${code}`])
      for (const method of METHODS)
        expect(wrongIn({ rates: { [method]: { percent: rate } } })).toEqual([
          `rates.percent[${method}]: ${code}`,
        ])
    }
  })

  it('takes the diameters of three decimals (1/8, 3/8), as the weld and the drawing do', () => {
    for (const size of [0.125, 0.375, 0.5, 2, 24])
      expect(wrongIn({ size_min: size, size_max: size }), String(size)).toEqual([])
    const inInches = (type: string): readonly unknown[] =>
      Object.entries(at('record_types', type, 'fields'))
        .filter(([, field]) => (field as JsonObject)['unit'] === 'in')
        .map(([name, field]) => [name, (field as JsonObject)['decimals']])
    expect(inInches('ndt_rule')).toEqual([
      ['size_min', 3],
      ['size_max', 3],
    ])
    for (const type of ['weld', 'isometric', 'iso_weld_draft'])
      expect(inInches(type), type).toEqual([['size_inch', 3]])
  })

  it('says beside the box which diameter is meant, and what an empty rate and a zero are', () => {
    const branch = {
      tr: 'Branş kaynağında (LET) branşın çapı yazılır, ana borunun değil.',
      en: 'For a branch outlet (LET), the diameter of the branch, not of the run pipe.',
    }
    const rate = {
      tr: 'Kurala uyan her 100 kaynaktan kaçına uygulanacağı. Boş: kural bu yöntem için bir şey söylemez. 0: istenmiyor.',
      en: 'How many of every 100 welds the rule fits it is applied to. Empty: the rule says nothing about this method. 0: it is not asked for.',
    }
    expect((FIELDS['size_min'] as JsonObject)['help']).toEqual(branch)
    expect((FIELDS['size_max'] as JsonObject)['help']).toEqual(branch)
    expect(at('record_types', 'weld', 'fields', 'size_inch')['help']).toEqual(branch)
    expect((FIELDS['vt_rate'] as JsonObject)['help']).toEqual(rate)
    expect(
      at('record_types', 'ndt_rule', 'field_groups', 'rates', 'fields', 'percent')['help'],
    ).toEqual(rate)
  })

  // written by hand from the headings of the file: with two of them swapped every rule would load, and be wrong
  it('is loaded from a file in which every heading is the field it names', () => {
    expect(at('imports', 'ndt_rule_import')).toMatchObject({
      ...{ record_type: 'ndt_rule', mode: 'upsert', match: ['rule_no'] },
    })
    expect(at('imports', 'ndt_rule_import', 'columns')).toEqual({
      'RULE NO': 'rule_no',
      'WELD TYPE': 'weld_types',
      'SIZE MIN (IN)': 'size_min',
      'SIZE MAX (IN)': 'size_max',
      'THK MIN (MM)': 'thickness_min',
      'THK MAX (MM)': 'thickness_max',
      'PIPING CLASS': 'piping_classes',
      FLUID: 'fluid_codes',
      VT: 'vt_rate',
      'MT/PT': 'mt_pt.percent',
      RT: 'rt.percent',
      UT: 'ut.percent',
      PAUT: 'paut.percent',
      PMI: 'pmi.percent',
      FERRITE: 'ferrite.percent',
      PWHT: 'pwht.percent',
      HT: 'ht.percent',
      NOTE: 'note',
    })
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
    [
      { size_min: 0.375, size_max: 4, rates: { rt: { percent: 10 } } },
      'Bütün kaynaklarda, 3/8 ile 4 inç arasında: RT %10',
      'All welds, 3/8 to 4 inch: RT 10%',
    ],
    [
      { thickness_min: 6.35, piping_classes: ['pc_02'], rates: { ut: { percent: 20 } } },
      'Bütün kaynaklarda, et kalınlığı 6,35 mm ve üstünde, Piping class 02 boru sınıfında: UT %20',
      'All welds, wall thickness 6.35 mm and over, piping class Piping class 02: UT 20%',
    ],
    [
      { fluid_codes: ['fc_01', 'fc_03'], rates: { paut: { percent: 5 }, pmi: { percent: 100 } } },
      'Bütün kaynaklarda, Fluid 01 ve Fluid 03 akışkanında: PAUT %5, PMI %100',
      'All welds, fluid Fluid 01 and Fluid 03: PAUT 5%, PMI 100%',
    ],
    [
      { weld_types: ['other'], rates: { pwht: { percent: 0 }, ht: { percent: 10 } } },
      'Diğer kaynaklarında: PWHT %0, HT %10',
      'Other welds: PWHT 0%, HT 10%',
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

  it('carries the number of its rule, method by method; the visual inspection is 100 and has none without a rule', () => {
    expect(actions).toEqual([
      {
        ...{ set: '{method}.group_rate', to: 'lookup.{method}.percent' },
        row: { '{method}.group_rule': 'rule_no' },
      },
      { set: 'vt_rate', to: 'lookup.vt_rate', row: { vt_rule: 'rule_no' } },
    ])
    expect((WELD['fields'] as JsonObject)['vt_rate']).toMatchObject({ default: 100, max: 100 })
    expect((WELD['fields'] as JsonObject)['vt_rule']).not.toHaveProperty('default')
    const ofMethods = at('record_types', 'weld', 'field_groups', 'ndt', 'fields')
    expect(ofMethods['group_rate']).toMatchObject({ min: 0, max: 100 })
    const help = (ofMethods['group_rule'] as JsonObject)['help']
    expect((WELD['fields'] as JsonObject)['vt_rule']).toMatchObject({ type: 'text', help })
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
    for (const path of ['vt_rule', 'ndt.group_rule']) expect(able(path), path).toEqual([])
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
