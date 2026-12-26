// What the rows of a rule table give a record, without a database (decision 0030 §2; N6, N7 of decision 0023).
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import { validateDefinition } from '@qualitek/definition'
import { compileRecords } from '../../src/index.ts'
import type { CompiledRecords } from '../../src/index.ts'
import {
  filledPair,
  giver,
  inKeyOrder,
  ownerOf,
  rowsByNumber,
} from '../../src/records/model/fills.ts'
import type { Fill, FillPair, Owner, RuleRow } from '../../src/records/model/fills.ts'
import { change } from '../support.ts'
import { FILLED_DEFINITION, RULE, SEAM, withRule } from './filled-types.ts'
import { f, id, told, update, valuesOf, write } from './made-up.ts'

const records = compileRecords(FILLED_DEFINITION)
const fillIn = ({ fills }: CompiledRecords): Fill => {
  const [fill] = fills.get('seam') ?? []
  if (fill === undefined) throw new Error('no rule runs')
  return fill
}
const fill = fillIn(records)

const row = (no: number, data: JsonObject): RuleRow => ({
  ...{ id: id(no), type: 'norm', key: `N-${String(no)}` },
  data: { norm_no: `N-${String(no)}`, ...data },
})
const nameOf = ({ parts: [{ place }] }: FillPair): string =>
  place.at === 'group' ? place.groupItem : place.field

/** 'flat 10 N-1', of the pairs a rule gives something. */
const gives = (data: JsonObject, ...rows: readonly RuleRow[]): readonly string[] =>
  giver(
    fill,
    inKeyOrder(rows),
  )(data).flatMap((given, i) => {
    const pair = fill.pairs[i]
    if (pair === undefined || given === 'none') return []
    return [`${nameOf(pair)} ${given === 'misfit' ? given : given.row.map(String).join(' ')}`]
  })

describe('which rows fit', () => {
  const RED = { kind: 'red', size: 2, grade: 'left', made: '2026-05-01' }
  it('is made of a definition the validator accepts', () => {
    expect(validateDefinition(FILLED_DEFINITION)).toEqual([])
    expect([records.idleRules, [...records.appliedTables]]).toEqual([[], ['norm']])
  })

  it.each<[string, JsonObject, JsonObject, boolean]>([
    ['no criterion at all', {}, {}, true],
    ['one of the kinds', { kinds: ['blue', 'red'] }, RED, true],
    ['another kind', { kinds: ['blue'] }, RED, false],
    ['no kind on the record', { kinds: ['blue'] }, { size: 2 }, false],
    ['the lower end itself', { size_min: 2 }, RED, true],
    ['the upper end itself', { size_max: 2 }, RED, true],
    ['both ends itself', { size_min: 2, size_max: 2 }, RED, true],
    ['just under the lower end', { size_min: 2.001 }, RED, false],
    ['just over the upper end', { size_max: 1.999 }, RED, false],
    ['no size on the record', { size_min: 0 }, { kind: 'red' }, false],
    ['a size of zero', { size_min: 0 }, { size: 0 }, true],
    ['the same grade', { grade: 'left' }, RED, true],
    ['another grade', { grade: 'right' }, RED, false],
    ['no grade on the record', { grade: 'right' }, {}, false],
    ['the day itself', { made_from: '2026-05-01' }, RED, true],
    ['the day after', { made_from: '2026-05-02' }, RED, false],
    ['all but one', { kinds: ['red'], size_min: 1, grade: 'right' }, RED, false],
    ['all of them', { kinds: ['red'], size_min: 1, size_max: 3, grade: 'left' }, RED, true],
  ])('%s', (_name, criteria, data, isFitting) => {
    expect(gives(data, row(1, { ...criteria, flat: 10 }))).toEqual(isFitting ? ['flat 10 N-1'] : [])
  })
})

describe('which of them counts', () => {
  it('is the highest, for each value by itself, and zero is a value', () => {
    const rows = [
      row(1, { flat: 0, rates: { w1: { percent: 20 } } }),
      row(2, { rates: { w1: { percent: 10 }, w2: { percent: 0 } } }),
    ]
    expect(gives({}, ...rows)).toEqual(['w1 20 N-1', 'w2 0 N-2', 'flat 0 N-1'])
  })

  it('is the first by its number when they say the same, whatever the order they are read in', () => {
    const rows = [10, 2, 9, 100].map((no) => row(no, { flat: 5 }))
    for (const some of [rows, rows.toReversed()]) expect(gives({}, ...some)).toEqual(['flat 5 N-2'])
  })

  it('puts keys in the order of docs/03', () => {
    const keys = ['K-10', 'K-2', 'k-2|b', 'K-2|', 'A-9', '', 'K-02', 'K', 'Ş1', 'İ-1', 'i-0', '|x']
    const rows = keys.map((key, i): RuleRow => ({ id: id(i), type: 'norm', key, data: {} }))
    const nameless = { id: id(0), type: 'norm', key: null, data: {} }
    const inOrder = [
      ...['', '|x', 'A-9', 'i-0', 'İ-1', 'K'],
      // two that are the same number go by their ids; an empty part comes before a full one
      ...['K-2', 'K-2|', 'K-02', 'k-2|b', 'K-10', 'Ş1', null],
    ]
    for (const some of [rows, rows.toReversed()])
      expect(inKeyOrder([nameless, ...some]).map(({ key }) => key)).toEqual(inOrder)
  })
})

describe('whose value it is (§2)', () => {
  const [flat, share] = ['flat', 'w1'].map((name) => {
    const pair = fill.pairs.find((one) => nameOf(one) === name)
    if (pair === undefined) throw new Error(name)
    return pair
  }) as [FillPair, FillPair]

  it('says it by the number and the value; of a default only the history can', () => {
    expect(ownerOf(flat, [50, 'N-1'])).toBe('rule')
    expect(ownerOf(flat, [null, null])).toBe('nobody')
    expect(ownerOf(flat, [50, null])).toBe('person')
    expect(ownerOf(flat, [100, null])).toBeNull()
    expect(ownerOf(share, [100, null])).toBe('person')
  })

  // the number is unique today; a rule of which it is not known whether it was used is not said to be unused
  it('counts for every row that writes the number, and for none that has no number', () => {
    const rows = [row(1, {}), row(2, { norm_no: 'N-1' }), row(3, {}), row(4, { norm_no: null })]
    expect([...rowsByNumber(flat, rows)]).toEqual([
      ['N-1', [id(1), id(2)]],
      ['N-3', [id(3)]],
    ])
  })

  const GIVEN = { row: [10, 'N-1'] }
  it.each<[Owner, readonly [number | null, string | null], readonly unknown[], readonly unknown[]]>(
    [
      ['rule', [50, 'N-9'], [10, 'N-1'], [100, null]],
      ['nobody', [null, null], [10, 'N-1'], [null, null]],
      ['default', [100, null], [10, 'N-1'], [100, null]],
      ['person', [50, null], [50, null], [50, null]],
    ],
  )('%s: what is written with a rule and without one', (owner, now, withOne, without) => {
    expect(filledPair(flat, now, owner, GIVEN)).toEqual(withOne)
    expect(filledPair(flat, now, owner, 'none')).toEqual(without)
    expect(filledPair(flat, now, owner, 'misfit')).toEqual(now)
    expect(filledPair({ ...flat, active: false }, now, owner, GIVEN)).toEqual(now)
    expect(filledPair({ ...flat, active: false }, now, owner, 'none')).toEqual(now)
  })

  it('empties a value without a default', () => {
    expect(filledPair(share, [50, 'N-9'], 'rule', 'none')).toEqual([null, null])
  })

  it('knows the item that is out of use', () => {
    expect(fill.pairs.map((pair) => [nameOf(pair), pair.active])).toEqual([
      ...[['w1', true] as const, ['w2', true] as const],
      ...[['w_old', false] as const, ['flat', true] as const],
    ])
  })

  it('does not write what the field does not take', () => {
    const tight = change(FILLED_DEFINITION, {
      ...{ at: ['record_types', 'seam', 'fields', 'flat', 'max'], set: 40 },
    })
    const own = fillIn(compileRecords(tight))
    const given = giver(own, [row(1, { flat: 50, rates: { w1: { percent: 50 } } })])({})
    expect(given).toEqual([{ row: [50, 'N-1'] }, 'none', 'none', 'misfit'])
  })
})

describe('which rules run (§1)', () => {
  const [each, flat] = RULE.do
  const seam = (name: string, field: object): Parameters<typeof withRule>[1] => ({
    ...{ at: ['record_types', 'seam', 'fields', name], set: field },
  })
  const matching = (...match: readonly unknown[]): object => ({ lookup: { ...RULE.lookup, match } })
  const idle: readonly [string, string, JsonObject][] = [
    [
      'a value without the number of its row',
      'operation',
      withRule({ do: [{ set: 'flat', to: 'lookup.flat' }] }),
    ],
    [
      'a value that is not of the row',
      'operation',
      withRule({ do: [each, { set: 'flat', to: 5 }] }),
    ],
    [
      'another thing to do',
      'operation',
      withRule({ do: [flat, { notify: { to: ['opener'], message: 'x' } }] }),
    ],
    ['nothing to do', 'operation', withRule({ do: [] })],
    ['a condition', 'when', withRule({ when: { field: 'words', is: 'x' } })],
    ['a step', 'trigger', withRule({ on: ['create', 'step:x:approved'] })],
    ['a schedule', 'trigger', withRule({ on: ['schedule'] })],
    ['a change past a link', 'trigger', withRule({ on: ['create', 'update:near.box_no'] })],
    [
      'its own records as the table',
      'table',
      withRule({ lookup: { ...RULE.lookup, table: 'seam' } }),
    ],
    ['a link looked up by', 'criterion', withRule(matching('near'))],
    ['a field past a link', 'criterion', withRule(matching({ field: 'near.box_no', in: 'kinds' }))],
    ['a field that is not there', 'criterion', withRule(matching('nothing'))],
    ['no end at all', 'criterion', withRule(matching({ field: 'size' }))],
    [
      'a field that holds several',
      'criterion',
      withRule({}, seam('kind', f('choice', { options: 'colours', many: true }))),
    ],
    [
      'a value that is needed',
      'target',
      withRule({}, seam('flat', { ...SEAM.fields.flat, required: true })),
    ],
    [
      'a value that is worked out',
      'target',
      withRule({}, seam('flat', f('computed', { formula: 'size' }))),
    ],
    [
      'a value of the key',
      'target',
      withRule({}, { at: ['record_types', 'seam', 'key'], set: ['seam_no', 'flat'] }),
    ],
    [
      'a value past a link',
      'target',
      withRule({ do: [{ set: 'near.flat', to: 'lookup.flat', row: { flat_rule: 'norm_no' } }] }),
    ],
    [
      'a value that decides what else is needed',
      'target',
      withRule(
        {},
        seam('words', f('text', { required: true, visible_when: { field: 'flat', gt: 5 } })),
      ),
    ],
    [
      'a number that may be missing',
      'number',
      withRule({}, { at: ['record_types', 'norm', 'fields', 'norm_no'], set: f('text') }),
    ],
    [
      'a number that is needed only sometimes',
      'number',
      withRule(
        {},
        {
          at: ['record_types', 'norm', 'fields', 'norm_no'],
          set: f('text', { required: true, visible_when: { field: 'flat', gt: 5 } }),
        },
      ),
    ],
    [
      'a number that is there from the beginning',
      'number',
      withRule({}, seam('flat_rule', f('text', { default: 'x' }))),
    ],
    ['a value looked up by', 'chain', withRule(matching({ field: 'flat', from: 'flat' }))],
    ['a value written twice', 'chain', withRule({ do: [flat, flat] })],
  ]
  it.each(idle)('not one with %s: %s', (_name, reason, definition) => {
    const made = compileRecords(definition)
    expect(made.idleRules).toEqual([{ type: 'seam', rule: 'seam_rates', reason }])
    expect([made.fills.size, made.appliedTables.size]).toEqual([0, 0])
    // the records are written as before, also the number
    expect(made.types.get('seam')?.ready).toBe(true)
    if (reason === 'target' || reason === 'number') return
    const model = made.types.get('seam')
    expect(model && write({ seam_no: 'S', flat_rule: 'x' }, { model }).ok).toBe(true)
  })

  it('neither of two when one hangs on what the other writes', () => {
    const second = {
      ...{ ...RULE, id: 'other', do: [{ ...flat, set: 'turn', row: { words: 'norm_no' } }] },
      lookup: { ...RULE.lookup, match: ['grade', { field: 'flat', from: 'flat' }] },
    }
    const both = change(FILLED_DEFINITION, { at: ['rules'], set: [RULE, second] })
    const made = compileRecords(both)
    expect(made.idleRules.map(({ rule, reason }) => `${rule} ${reason}`)).toEqual([
      ...['seam_rates chain', 'other chain'],
    ])
    expect([made.fills.size, made.appliedTables.size]).toEqual([0, 0])
  })

  it('both of two that have nothing to do with each other; the table waits while one of its rules does', () => {
    const second = {
      ...RULE,
      id: 'other',
      do: [{ ...flat, set: 'turn', row: { words: 'norm_no' } }],
    }
    const free = {
      ...second,
      on: ['create', 'update'],
      lookup: { ...RULE.lookup, match: ['grade'] },
    }
    const made = compileRecords(change(FILLED_DEFINITION, { at: ['rules'], set: [RULE, free] }))
    expect([made.idleRules, made.fills.get('seam')?.length]).toEqual([[], 2])
    const waiting = { ...free, when: { field: 'words', is: 'x' } }
    const half = compileRecords(change(FILLED_DEFINITION, { at: ['rules'], set: [RULE, waiting] }))
    expect([half.fills.get('seam')?.length, half.appliedTables.size]).toEqual([1, 0])
  })

  it('takes the number from the field that is never empty, not from the one named first', () => {
    const row = { flat_rule: 'norm_no', words: 'grade' }
    const own = { at: ['record_types', 'norm', 'fields', 'grade'], set: f('text') }
    const made = compileRecords(
      withRule({ do: [{ ...flat, row }], ...matching({ field: 'kind', in: 'kinds' }) }, own),
    )
    expect(fillIn(made).pairs[0]?.parts.map(({ field }) => field.path)).toEqual([
      ...['flat', 'flat_rule', 'words'],
    ])
  })
})

describe('an item that cannot say which rule wrote its value', () => {
  const only = (field: string, ...items: string[]): Parameters<typeof withRule>[1] => ({
    at: ['record_types', 'seam', 'field_groups', 'looks', 'fields', field, 'only_for'],
    set: items,
  })

  it('is not filled in, and that is told; the others are', () => {
    const made = compileRecords(withRule({}, only('share_rule', 'w1', 'w_old')))
    expect(made.idleRules).toEqual([
      { type: 'seam', rule: 'seam_rates', reason: 'item', item: 'w2' },
    ])
    expect(fillIn(made).pairs.map(({ parts: [{ place }] }) => place)).toMatchObject([
      ...[{ groupItem: 'w1' }, { groupItem: 'w_old' }, { field: 'flat' }],
    ])
    expect([...made.appliedTables]).toEqual(['norm'])
  })

  it('and one that has no such value lacks nothing', () => {
    const items = ['w1', 'w_old']
    const made = compileRecords(withRule({}, only('share_rule', ...items), only('share', ...items)))
    expect(made.idleRules).toEqual([])
  })
})

describe('the number is written by nobody else', () => {
  const model = records.types.get('seam')
  if (model === undefined) throw new Error('no seam')

  it('in a new record and in one that is there, in a group as well', () => {
    const open = { ...SEAM.fields.flat_rule, editable_by: ['opener'] }
    const opened = compileRecords(
      change(FILLED_DEFINITION, { at: ['record_types', 'seam', 'fields', 'flat_rule'], set: open }),
    ).types.get('seam')
    for (const own of [model, opened ?? model]) {
      expect(told(write({ seam_no: 'S', flat_rule: 'mine' }, { model: own }))).toEqual([
        'flat_rule: field_read_only',
      ])
      const change = { flat_rule: null, looks: { w1: { share_rule: 'mine', share: 5 } } }
      expect(told(update(change, { data: { seam_no: 'S' } }, { model: own }))).toEqual([
        ...['flat_rule: field_read_only', 'looks.share_rule[w1]: field_read_only'],
      ])
    }
  })

  it('and whoever does not see it is told that there is no such field', () => {
    const sees = (path: string): boolean => path !== 'flat_rule'
    expect(told(write({ seam_no: 'S', flat_rule: 'mine' }, { model, sees }))).toEqual([
      'flat_rule: unknown_field',
    ])
  })

  it('leaves the other fields as they were', () => {
    const made = valuesOf(write({ seam_no: 'S', flat: 5, looks: { w1: { share: 1 } } }, { model }))
    expect(made.data).toEqual({ seam_no: 'S', flat: 5, looks: { w1: { share: 1 } } })
  })
})
