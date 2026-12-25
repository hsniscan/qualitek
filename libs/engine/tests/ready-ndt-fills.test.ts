// The rates the NDT rules of the piping package give a weld (decision 0023, N6 and N7; decision 0030, F1): twelve welds
// and six rules. The table is worked out by hand from the sentences of decision 0023 §1 to §4: an empty criterion fits
// every weld, a weld without the value fits no criterion that is filled in, both ends of a range belong to it, of a LET
// the diameter is that of the branch, the highest rate of each method counts and brings the number of its rule, an
// empty rate says nothing and 0 is a rate. When the rule of the package changes, this table changes by hand as well.
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import { compileRecords } from '../src/index.ts'
import { giver, inKeyOrder } from '../src/records/model/fills.ts'
import { change, readJson, readRealDefinition } from './support.ts'

const definition = readRealDefinition()
const records = compileRecords(definition)

const RULES: readonly JsonObject[] = [
  // butt and branch welds from 2 inches on
  { rule_no: 'NDT-001', weld_types: ['bw', 'let'], size_min: 2, rates: { rt: { percent: 10 } } },
  // the same up to 2 inches: 2 inches itself fits both
  { rule_no: 'NDT-002', weld_types: ['bw'], size_max: 2, rates: { mt_pt: { percent: 10 } } },
  // a stricter class, and a visual inspection that is not all of them
  { rule_no: 'NDT-003', piping_classes: ['pc_02'], vt_rate: 50, rates: { rt: { percent: 100 } } },
  // everybody, not asked for: 0 is a rate
  { rule_no: 'NDT-004', rates: { ut: { percent: 0 }, rt: { percent: 0 } } },
  // the same rate as the first one: the lower number counts
  {
    rule_no: 'NDT-010',
    size_min: 2,
    size_max: 6,
    thickness_min: 6,
    rates: { rt: { percent: 10 }, ut: { percent: 20 } },
  },
  {
    rule_no: 'NDT-011',
    fluid_codes: ['fc_01'],
    weld_types: ['sw'],
    vt_rate: 100,
    rates: { mt_pt: { percent: 5 } },
  },
]

const NONE = { mt_pt: '-', rt: '0 NDT-004', ut: '0 NDT-004', vt: '-' }
const WELDS: readonly [string, JsonObject, Partial<typeof NONE>][] = [
  ['nothing is known of it', {}, {}],
  ['BW, 4 inch', { weld_type: 'bw', size_inch: 4 }, { rt: '10 NDT-001' }],
  [
    'BW, just at the end of both',
    { weld_type: 'bw', size_inch: 2 },
    { rt: '10 NDT-001', mt_pt: '10 NDT-002' },
  ],
  ['BW, 3/8 inch', { weld_type: 'bw', size_inch: 0.375 }, { mt_pt: '10 NDT-002' }],
  ['BW, no diameter', { weld_type: 'bw' }, {}],
  ['a diameter and no type', { size_inch: 4 }, {}],
  ['LET, a branch of 3 inch', { weld_type: 'let', size_inch: 3 }, { rt: '10 NDT-001' }],
  ['LET, a branch of 1 inch', { weld_type: 'let', size_inch: 1 }, {}],
  [
    'BW, 4 inch, 6 mm: two rules say the same rate',
    { weld_type: 'bw', size_inch: 4, thickness_mm: 6 },
    { rt: '10 NDT-001', ut: '20 NDT-010' },
  ],
  ['BW, 8 inch, 6 mm', { weld_type: 'bw', size_inch: 8, thickness_mm: 6 }, { rt: '10 NDT-001' }],
  [
    'the stricter class over the others',
    { weld_type: 'bw', size_inch: 1, piping_class: 'pc_02' },
    { rt: '100 NDT-003', mt_pt: '10 NDT-002', vt: '50 NDT-003' },
  ],
  [
    'SW in the fluid and the class: the visual inspection of the higher rule',
    { weld_type: 'sw', fluid_code: 'fc_01', piping_class: 'pc_02' },
    { rt: '100 NDT-003', mt_pt: '5 NDT-011', vt: '100 NDT-011' },
  ],
]

describe('the NDT rates of a weld', () => {
  const [fill, ...others] = records.fills.get('weld') ?? []
  if (fill === undefined) throw new Error('the rule does not run')
  const rows = inKeyOrder(
    RULES.map((data) => {
      const key = data['rule_no'] as string
      return { id: key, type: 'ndt_rule', key, data }
    }),
  )

  it.each(WELDS)('%s', (_name, weld, expected) => {
    const said = giver(
      fill,
      rows,
    )(weld).map((given, i) => {
      const place = fill.pairs[i]?.parts[0].place
      const name = place?.at === 'group' ? place.groupItem : 'vt'
      return [name, typeof given === 'string' ? '-' : given.row.map(String).join(' ')] as const
    })
    const all = Object.fromEntries(said)
    expect({ mt_pt: all['mt_pt'], rt: all['rt'], ut: all['ut'], vt: all['vt'] }).toEqual({
      ...NONE,
      ...expected,
    })
  })

  it('come from the one rule of the package that runs, for every method', () => {
    expect([others.length, records.idleRules, [...records.appliedTables]]).toEqual([
      0,
      [],
      ['ndt_rule'],
    ])
    expect(fill.pairs.map(({ parts }) => parts.map(({ field }) => field.path))).toEqual([
      ...Array.from({ length: 8 }, () => ['ndt.group_rate', 'ndt.group_rule']),
      ['vt_rate', 'vt_rule'],
    ])
  })

  it('do not come in a project of an early package, and its page goes on saying so', () => {
    const early = readJson(
      ...['apps', 'api', 'src', 'test-support', 'published', 'piping-1.0.0', 'weld_log.json'],
    ) as JsonObject
    const looking = (early['rules'] as unknown as readonly JsonObject[]).filter(
      (r) => 'lookup' in r,
    )
    expect(looking.length).toBeGreaterThan(0)
    const made = compileRecords(change(definition, { at: ['rules'], set: looking }))
    expect([made.fills.size, made.appliedTables.size, made.idleRules.length]).toEqual([
      0,
      0,
      looking.length,
    ])
    expect(made.types.get('weld')?.ready).toBe(true)
  })
})
