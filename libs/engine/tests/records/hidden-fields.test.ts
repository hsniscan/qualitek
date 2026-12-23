// A hidden field and no field at all are one thing (decision 0014 §5, 0019 §1): a definition with fields the person does
// not see gives, to every request, the errors of the same definition without them.
import { inspect } from 'node:util'
import { describe, expect, it } from 'vitest'
import { compileRecords } from '../../src/index.ts'
import type { RecordModel } from '../../src/index.ts'
import { change } from '../support.ts'
import { create, errorsOf, f, id, modelOf, RECORDS, thingWith, told } from './made-up.ts'
import { unseenOf, update, valuesOf, write } from './made-up.ts'
import { pick, randomFrom } from './random.ts'
import type { Random } from './random.ts'

const hides =
  (...hidden: string[]) =>
  (path: string): boolean =>
    !hidden.includes(path)

describe('a required field the person does not see', () => {
  const on = thingWith({ sure: f('boolean', { default: true }) })
  const sees = hides('sure', 'reason')

  it('is told without its name, and to the log with it', () => {
    const checked = create({}, { model: on, sees })
    expect(told(checked)).toEqual([': closed_to_you'])
    expect(unseenOf(checked)).toEqual([{ path: 'reason' }])
  })

  it('neither the errors nor their number say that there is one', () => {
    expect(told(create({ nope: 1 }, { model: on, sees }))).toEqual(['nope: unknown_field'])
    expect(told(create({ reason: 1 }, { model: on, sees }))).toEqual(['reason: unknown_field'])
    expect(told(create({ reason: 'r', nope: 1 }, { model: on, sees }))).toHaveLength(2)
    expect(told(write({}, { model: on, sees }))).toEqual(['mark: required'])
  })

  it('no copy of the answer carries the name, whatever is done with it', () => {
    const checked = create({}, { model: on, sees })
    if (checked.ok) throw new Error('not refused')
    // what a careless route would do: spreading takes the fields of the object, and must not find it there
    const spread: object = Object.assign({}, checked)
    const copies = [checked, spread, { details: spread }, structuredClone(checked)]
    for (const copy of copies) expect(JSON.stringify(copy)).not.toContain('reason')
    expect(JSON.stringify(checked)).toBe(
      '{"ok":false,"errors":[{"path":"","code":"closed_to_you"}]}',
    )
    expect(inspect(checked)).not.toContain('reason')
    expect(checked.forLog()).toEqual([{ path: 'reason' }])
  })

  it('the log is told of it also when the request names it', () => {
    const named = create({ reason: 'r', mark: 5 }, { model: on, sees })
    expect(unseenOf(named)).toEqual([{ path: 'reason' }])
    const model = thingWith({ box: f('link', { to: 'box', required: true }) })
    const box = create({ box: { id: id(1) } }, { model, sees: hides('box') })
    expect(unseenOf(box)).toEqual([{ path: 'box' }])
  })

  it('also when its default can no longer be chosen', () => {
    const set = f('choice', { options: 'colours', default: 'old', required: true })
    const model = thingWith({ colour: set })
    expect(told(create({}, { model, sees: hides('colour') }))).toEqual([': closed_to_you'])
    expect(told(create({}, { model }))).toEqual(['colour: required'])
  })

  it('beside a link, in a row, in a group and of a link itself', () => {
    const crew = { add: [{ id: id(1) }] }
    expect(told(create({ crew }, { sees: hides('crew.hours') }))).toEqual([': closed_to_you'])
    const readings = { add: [{ value: 1 }] }
    expect(told(create({ readings }, { sees: hides('readings.point') }))).toEqual([
      ': closed_to_you',
    ])
    const box = thingWith({ box: f('link', { to: 'box', required: true }) })
    expect(told(create({}, { model: box, sees: hides('box') }))).toEqual([': closed_to_you'])
    expect(told(create({ box: { id: id(1) } }, { model: box, sees: hides('box') }))).toEqual([
      'box: unknown_field',
    ])
  })

  it('a file the person does not see is no warning', () => {
    const model = thingWith({ picture: f('photo', { required: true }) })
    expect(valuesOf(create({}, { model })).missingFiles).toEqual(['picture'])
    expect(valuesOf(create({}, { model, sees: hides('picture') })).missingFiles).toEqual([])
  })
})

/** What the person of the random requests does not see. */
const FIELDS = ['weight', 'counted', 'late_reason', 'twin', 'friends', 'limits', 'colours', 'plan']
const PARTS = [
  ['fields', 'crew', 'through', 'shade'],
  ['fields', 'readings', 'columns', 'value'],
  ['field_groups', 'ends', 'fields', 'only_left'],
  ['field_groups', 'ends', 'fields', 'shade'],
]
const HIDDEN = [...FIELDS, 'crew.shade', 'readings.value', 'ends.only_left', 'ends.shade']

const without: RecordModel = modelOf(
  'thing',
  compileRecords(
    change(
      RECORDS,
      ...[...FIELDS.map((name) => ['fields', name]), ...PARTS].map((at) => ({
        at: ['record_types', 'thing', ...at],
        remove: true,
      })),
    ),
  ),
)

const VALUES: readonly unknown[] = [
  ...[
    'a',
    'red',
    'a',
    'red',
    null,
    null,
    1,
    2,
    'old',
    5,
    0.123,
    null,
    '',
    true,
    {},
    [],
    ['red'],
    '2026-01-01',
    id(1),
    'x\u200b',
  ],
  ...[{ id: id(1) }, { id: 'x' }, { from: 1, to: 2 }, { set: {} }, { set: { left: {} } }],
]
const through = (r: Random): object =>
  Object.fromEntries(
    ['hours', 'shade', 'note', 'nope'].filter(() => r() < 0.4).map((n) => [n, pick(r, VALUES)]),
  )
const FORMS: Readonly<Record<string, (r: Random) => unknown>> = {
  crew: (r) => ({ [pick(r, ['add', 'replace'])]: [{ id: id(1), through: through(r) }] }),
  friends: () => ({ replace: [{ id: id(2) }] }),
  readings: (r) => ({
    add: [
      Object.fromEntries(
        ['point', 'value', 'who', 'nope'].filter(() => r() < 0.5).map((n) => [n, pick(r, VALUES)]),
      ),
    ],
  }),
  ends: (r) => ({
    [pick(r, ['left', 'right', 'top'])]: Object.fromEntries(
      ['heat', 'shade', 'only_left', 'why', 'nope']
        .filter(() => r() < 0.4)
        .map((n) => [n, pick(r, VALUES)]),
    ),
  }),
}
const NAMES = [...new Set([...without.fields.keys(), ...FIELDS, 'nope'])]
const request = (r: Random): Record<string, unknown> =>
  Object.fromEntries(
    NAMES.filter((name) => r() < (Object.hasOwn(FORMS, name) ? 0.15 : 0.04)).map((name) => {
      const form = r() < 0.8 ? FORMS[name] : undefined
      return [name, form === undefined ? pick(r, VALUES) : form(r)]
    }),
  )

describe('the same definition with and without the hidden fields', () => {
  const sees = hides(...HIDDEN)

  it('gives the same errors to every request', () => {
    const random = randomFrom(5)
    let [refused, accepted] = [0, 0]
    for (let i = 0; i < 20_000; i++) {
      const raw = request(random)
      const values = random() < 0.7 ? { mark: 'M1', ...raw } : raw
      for (const checked of [write, (v: object, more: object) => update(v, {}, more)]) {
        const hidden = errorsOf(checked(values, { sees }))
        expect(hidden, JSON.stringify(values)).toEqual(
          errorsOf(checked(values, { model: without })),
        )
        if (hidden.length > 0) refused += 1
        else accepted += 1
      }
    }
    expect(Math.min(refused, accepted)).toBeGreaterThan(2000)
  })

  it('and where a hidden field is needed, errors the person can mend come first', () => {
    // every record needs 'weight', which the person does not see
    const at = ['record_types', 'thing', 'fields', 'weight', 'required']
    const needs = modelOf('thing', compileRecords(change(RECORDS, { at, set: true })))
    const random = randomFrom(6)
    let closed = 0
    for (let i = 0; i < 10_000; i++) {
      const raw = { mark: 'M1', ...request(random) }
      const hidden = errorsOf(write(raw, { sees, model: needs }))
      const plain = errorsOf(write(raw, { model: without }))
      const expected = plain.length > 0 ? plain : [{ path: '', code: 'closed_to_you' }]
      expect(hidden, JSON.stringify(raw)).toEqual(expected)
      if (plain.length === 0) closed += 1
    }
    expect(closed).toBeGreaterThan(500)
  })
})
