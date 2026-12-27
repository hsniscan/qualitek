// What somebody may ask for when a column is added (decision 0031 §3, §8): an intent and nothing else.
import { describe, expect, it } from 'vitest'
import type { JsonValue } from '@qualitek/definition'
import { COLUMN_TYPES, COLUMN_UNITS, parseNewColumn } from '../../src/index.ts'

const TEXT = { type: 'text', label: 'Paint', after: 'zone' }
const NAMES = ['Day', 'Night']
const CHOICE = { ...TEXT, type: 'choice' }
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
    { ...TEXT, type: 'choice', list: 'zones' },
    { ...TEXT, type: 'choice', options: ['Day', 'Night'] },
    { ...TEXT, type: 'choice', options: Array.from({ length: 30 }, (_, i) => `N${String(i)}`) },
    { ...TEXT, type: 'user' },
    { ...TEXT, type: 'party' },
  ])('%j is taken as it is', (column) => {
    expect(parseNewColumn(column)).toEqual({ ok: true, column })
  })

  it('is of seven types, and of seven units or none', () => {
    const types = ['boolean', 'choice', 'date', 'number', 'party', 'text', 'user']
    expect([...COLUMN_TYPES].sort()).toEqual(types)
    expect(COLUMN_UNITS).toEqual(['mm', 'in', 'm', 'kg', '°C', 'bar', '%'])
  })

  it.each<[string, JsonValue, readonly string[]]>([
    ['no object', [TEXT], ['$: type']],
    ['no type', { label: 'x', after: 'zone' }, ['type: enum']],
    ['a type nobody can add', { ...TEXT, type: 'link', to: 'plan' }, ['type: enum']],
    ['a choice from nothing', CHOICE, ['$: oneOf']],
    ['a choice from two lists', { ...CHOICE, list: 'zones', options: NAMES }, ['$: oneOf']],
    ['a list that is no text', { ...CHOICE, list: ['zones'] }, ['list: type']],
    ['options that are the id of a list', { ...CHOICE, options: 'zones' }, ['options: type']],
    ['one option', { ...CHOICE, options: ['Day'] }, ['options: minItems']],
    ['31 options', { ...CHOICE, options: Array(31).fill('x') }, ['options: maxItems']],
    ['an option with an id', { ...CHOICE, options: ['Day', { id: 'n' }] }, ['options/1: type']],
    [
      'more than one of them',
      { ...CHOICE, list: 'zones', many: true },
      ['$: additionalProperties'],
    ],
    [
      'the options of a person',
      { ...TEXT, type: 'user', options: NAMES },
      ['$: additionalProperties'],
    ],
    ['the roles of a person', { ...TEXT, type: 'user', roles: ['x'] }, ['$: additionalProperties']],
    ['the list of a party', { ...TEXT, type: 'party', list: 'zones' }, ['$: additionalProperties']],
    [
      'options that are no names',
      { ...CHOICE, options: [' ', 'Day', 'x'.repeat(61), 'Ni\u200bght'] },
      ['options/0: minLength', 'options/2: maxLength', 'options/3: pattern'],
    ],
    [
      'options that look the same',
      { ...CHOICE, options: ['Fit-up', 'Night', ' FIT-UP', 'FİT-UP', 'night'] },
      ['options/2: uniqueItems', 'options/3: uniqueItems', 'options/4: uniqueItems'],
    ],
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
    ['a letter that nobody has assigned', { ...TEXT, label: 'Pa\u0378int' }, ['label: pattern']],
    ['a letter of private use', { ...TEXT, label: 'Pa\ue000int' }, ['label: pattern']],
    ['nothing but a filler', { ...TEXT, label: '\u3164' }, ['label: pattern']],
    ['nothing but another filler', { ...TEXT, label: '\u115f' }, ['label: pattern']],
    ['nothing but an empty cell', { ...TEXT, label: '\u2800' }, ['label: pattern']],
    ['a filler behind the name', { ...TEXT, label: 'Weld date\u3164' }, ['label: pattern']],
    ['a choice of how it is drawn', { ...TEXT, label: 'Weld date\ufe0f' }, ['label: pattern']],
    ['a joiner of letters', { ...TEXT, label: 'We\u034fld date' }, ['label: pattern']],
    ['61 letters', { ...TEXT, label: 'x'.repeat(61) }, ['label: maxLength']],
  ])('%s is refused', (_what, input, problems) => {
    expect(wrong(input)).toEqual(problems)
  })

  it('may begin as a formula does: a sheet it is written to takes it as a text (decision 0031)', () => {
    for (const label of ['=1+1', '+90', '-20 °C', '@site'])
      expect(wrong({ ...TEXT, label })).toBe('taken')
  })

  it('is called by its name without the space around it, which is not counted', () => {
    const parsed = parseNewColumn({ ...TEXT, label: `\n  ${'ş'.repeat(60)} \t` })
    expect(parsed).toMatchObject({ ok: true, column: { label: 'ş'.repeat(60) } })
    expect(wrong({ ...TEXT, label: '𝒳'.repeat(60) })).toBe('taken')
  })

  it('has options without the space around them', () => {
    const parsed = parseNewColumn({ ...CHOICE, label: ' Shift ', options: [' Day', 'Night\t'] })
    expect(parsed).toEqual({
      ok: true,
      column: { ...CHOICE, label: 'Shift', options: ['Day', 'Night'] },
    })
  })
})
