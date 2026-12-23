// One value of every type of field (decision 0019 §2): what is stored of it, what is refused, and what "empty" is.
import { describe, expect, it } from 'vitest'
import type { JsonValue } from '@qualitek/definition'
import { validateDefinition } from '@qualitek/definition'
import { create, RECORDS, told, update, valuesOf } from './made-up.ts'
import { CASES, EMPTIES, VALUE_FIELDS } from './value-cases.ts'

it('the made-up types are ones the validator accepts', () => {
  expect(validateDefinition(RECORDS)).toEqual([])
})

describe('a value', () => {
  it.each(CASES)('%s (%s)', (_name, field, raw, expected) => {
    const checked = create({ reason: 'r', [field]: raw })
    if (typeof expected === 'string') expect(told(checked)).toEqual([`${field}: ${expected}`])
    else {
      expect(valuesOf(checked).data[field]).toStrictEqual(expected.is)
      // and in a record that is there already
      const { data, asked } = valuesOf(update({ [field]: raw }, { data: { mark: 'other' } }))
      expect([data[field], asked[field]]).toStrictEqual([expected.is, expected.is])
    }
  })

  it('no error says the value', () => {
    const secret = 'Zx81'
    for (const field of VALUE_FIELDS) {
      const checked = create({ [field]: `${secret}\u200b`, [secret]: 1, ends: { [secret]: {} } })
      expect(JSON.stringify(checked)).not.toContain(secret)
    }
  })
})

describe('no value', () => {
  const FULL: Readonly<Record<string, JsonValue>> = {
    ...{ remark: 'a', code: 'AB-1', weight: 1, day: '2026-01-01', sure: false, colour: 'red' },
    ...{ moment: '2026-12-23T09:15:00.000Z', colours: ['red'], maker: 'm', by: 'b', size: 's' },
    ...{ picture: 'p', span: { from: 1, to: 2 } },
  }

  it.each(EMPTIES.map((raw) => [JSON.stringify(raw), raw] as const))(
    '%s empties every type of field',
    (_name, raw) => {
      for (const field of VALUE_FIELDS) {
        const data = { mark: 'M1', [field]: FULL[field] ?? null }
        expect(valuesOf(update({ [field]: raw }, { data })).data, field).toStrictEqual({
          [field]: null,
        })
        // nothing is stored for it in a new record: not null, and no default either
        expect(valuesOf(create({ [field]: raw })).data, field).not.toHaveProperty(field)
      }
    },
  )

  it('false and zero are values', () => {
    const data = { mark: 'M1', reason: 'r' }
    expect(valuesOf(update({ sure: false, weight: 0 }, { data })).data).toStrictEqual({
      sure: false,
      weight: 0,
    })
  })
})

describe('what stands on the record already', () => {
  const data = {
    mark: 'M1',
    colour: 'old',
    colours: ['old', 'red'],
    ends: { left: { shade: 'old' } },
  }

  it('an option out of use stays where it is, and nowhere else', () => {
    const changes = { colour: 'old', colours: ['blue', 'old'], ends: { left: { shade: 'old' } } }
    expect(valuesOf(update(changes, { data })).data).toStrictEqual({ colours: ['blue', 'old'] })
    expect(told(update({ ends: { right: { shade: 'old' } } }, { data }))).toEqual([
      'ends.shade[right]: inactive_option',
    ])
    expect(told(update({ colour: 'old' }, { data: { mark: 'M1', colours: ['old'] } }))).toEqual([
      'colour: inactive_option',
    ])
  })
})
