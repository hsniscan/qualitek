// What somebody may ask for when a column is added (decision 0031 §3, §8): an intent and nothing else.
import { describe, expect, it } from 'vitest'
import type { JsonValue } from '@qualitek/definition'
import { COLUMN_TYPES, COLUMN_UNITS, parseNewColumn } from '../../src/index.ts'

const TEXT = { type: 'text', label: 'Paint', after: 'zone' }
const wrong = (input: JsonValue): unknown => {
  const parsed = parseNewColumn(input)
  if (parsed.ok) return 'taken'
  if (parsed.code !== 'validation_failed') return parsed.code
  return parsed.problems.map(({ at, rule }) => `${at}: ${rule}`)
}

describe('a column that is asked for', () => {
  it.each([
    TEXT,
    { ...TEXT, type: 'boolean' },
    { ...TEXT, type: 'date' },
    { ...TEXT, type: 'date', happened: true },
    { ...TEXT, type: 'number' },
    { ...TEXT, type: 'number', unit: '°C', decimals: 0 },
    { ...TEXT, type: 'number', unit: '%', decimals: 3 },
  ])('%j is taken as it is', (column) => {
    expect(parseNewColumn(column)).toEqual({ ok: true, column })
  })

  it('is of four types, and of seven units or none', () => {
    expect([...COLUMN_TYPES].sort()).toEqual(['boolean', 'date', 'number', 'text'])
    expect(COLUMN_UNITS).toEqual(['mm', 'in', 'm', 'kg', '°C', 'bar', '%'])
  })

  it.each<[string, JsonValue, readonly string[]]>([
    ['no object', [TEXT], ['$: type']],
    ['no type', { label: 'x', after: 'zone' }, ['type: enum']],
    ['a type of a later part', { ...TEXT, type: 'choice', options: 'zones' }, ['type: enum']],
    ['a type of the prototype', { ...TEXT, type: 'constructor' }, ['type: enum']],
    ['no name', { type: 'text', after: 'zone' }, ['$: required']],
    ['no place', { type: 'text', label: 'x' }, ['$: required']],
    ['an id', { ...TEXT, id: 'field_000000000000' }, ['$: additionalProperties']],
    ['a pattern', { ...TEXT, pattern: '(a+)+' }, ['$: additionalProperties']],
    ['a value that must be there', { ...TEXT, required: true }, ['$: additionalProperties']],
    ['a list of writers', { ...TEXT, editable_by: ['x'] }, ['$: additionalProperties']],
    ['the unit of a text', { ...TEXT, unit: 'mm' }, ['$: additionalProperties']],
    ['an unknown unit', { ...TEXT, type: 'number', unit: 'ft' }, ['unit: enum']],
    ['four decimals', { ...TEXT, type: 'number', decimals: 4 }, ['decimals: maximum']],
    ['less than none', { ...TEXT, type: 'number', decimals: -1 }, ['decimals: minimum']],
    ['half a decimal', { ...TEXT, type: 'number', decimals: 0.5 }, ['decimals: type']],
    ['a day that did not happen', { ...TEXT, type: 'date', happened: false }, ['happened: const']],
    ['a name that is no text', { ...TEXT, label: { tr: 'x' } }, ['label: type']],
    ['nothing in the name', { ...TEXT, label: ' \t ' }, ['label: minLength']],
    ['a break of the line', { ...TEXT, label: 'Paint\ndate' }, ['label: pattern']],
    ['one of the others', { ...TEXT, label: 'Paint\u2028date' }, ['label: pattern']],
    ['a mark that is not seen', { ...TEXT, label: 'Pa\u200bint' }, ['label: pattern']],
    ['a control character', { ...TEXT, label: 'Pa\u0007int' }, ['label: pattern']],
    ['61 letters', { ...TEXT, label: 'x'.repeat(61) }, ['label: maxLength']],
  ])('%s is refused', (_what, input, problems) => {
    expect(wrong(input)).toEqual(problems)
  })

  it('is called by its name without the space around it, which is not counted', () => {
    const parsed = parseNewColumn({ ...TEXT, label: `\n  ${'ş'.repeat(60)} \t` })
    expect(parsed).toMatchObject({ ok: true, column: { label: 'ş'.repeat(60) } })
    expect(wrong({ ...TEXT, label: '𝒳'.repeat(60) })).toBe('taken')
  })
})
