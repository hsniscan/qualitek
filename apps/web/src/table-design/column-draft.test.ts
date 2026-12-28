import { describe, expect, it } from 'vitest'
import {
  COLUMN_TYPES as SERVER_TYPES,
  COLUMN_UNITS as SERVER_UNITS,
  MAX_COLUMN_LABEL,
  MAX_DECIMALS as SERVER_DECIMALS,
  MAX_OPTIONS as SERVER_MAX_OPTIONS,
  MIN_OPTIONS as SERVER_MIN_OPTIONS,
  parseNewColumn,
} from '../../../../libs/engine/src/tables/column.ts'
import { looks as serverLooks } from '../../../../libs/engine/src/tables/names.ts'
import {
  COLUMN_TYPES,
  COLUMN_UNITS,
  columnOf,
  EMPTY_DRAFT,
  isTyped,
  MAX_DECIMALS,
  MAX_LABEL,
  placeBeside,
  typedText,
  wrongIn,
  type ColumnDraft,
} from './column-draft.ts'
import {
  BLANK_OPTIONS,
  looks,
  MAX_OPTIONS,
  MIN_OPTIONS,
  movedTo,
  withBox,
  writtenIn,
  type OwnOption,
} from './option-draft.ts'
import { DESIGN, LIFT_COLUMNS } from './test-design.ts'

const draft = (part: Partial<ColumnDraft>): ColumnDraft => ({
  ...{ ...EMPTY_DRAFT, label: 'Boya', type: 'text', after: 'load' },
  ...part,
})
type Json = Parameters<typeof parseNewColumn>[0]

describe('a column somebody describes', () => {
  it('is offered as the server takes it', () => {
    expect(COLUMN_TYPES).toEqual(SERVER_TYPES)
    expect(COLUMN_UNITS).toEqual(SERVER_UNITS)
    expect([MAX_LABEL, MAX_DECIMALS]).toEqual([MAX_COLUMN_LABEL, SERVER_DECIMALS])
    expect([MIN_OPTIONS, MAX_OPTIONS]).toEqual([SERVER_MIN_OPTIONS, SERVER_MAX_OPTIONS])
  })

  it('says only what belongs to its type, without the space around its name', () => {
    const more = { unit: 'mm', decimals: 1, happened: true }
    const of = (type: ColumnDraft['type']): unknown => columnOf(draft({ ...more, type }))
    const base = { label: 'Boya', after: 'load' }
    expect(columnOf(draft({ label: '  Boya ' }))).toEqual({ ...base, type: 'text' })
    expect(of('text')).toEqual({ ...base, type: 'text' })
    expect(of('boolean')).toEqual({ ...base, type: 'boolean' })
    expect(of('number')).toEqual({ ...base, type: 'number', unit: 'mm', decimals: 1 })
    expect(of('date')).toEqual({ ...base, type: 'date', happened: true })
    expect(columnOf(draft({ type: 'number' }))).toEqual({ ...base, type: 'number', decimals: 3 })
    expect(columnOf(draft({ type: 'date', happened: false }))).toEqual({ ...base, type: 'date' })
  })

  it.each([
    ['nothing', '', 'empty'],
    ['only space', '   ', 'empty'],
    ['61 letters', 'a'.repeat(61), 'long'],
    ['60 letters', 'a'.repeat(60), null],
    ['60 letters beyond the first plane', '𝒜'.repeat(60), null],
    ['a letter without width', 'Bo​ya', 'unseen'],
    ['an empty cell of Braille', '⠀', 'unseen'],
    ['a tab in it', 'Bo\tya', 'unseen'],
    ['what is on a keyboard', 'PWHT date (°C) %5 ş', null],
  ])('is wrong here where it is at the server: %s', (_, label, rule) => {
    const wrong = wrongIn(draft({ label }))
    expect(wrong).toEqual(rule === null ? null : { at: 'label', rule })
    const asked = { label, type: 'text', after: 'load' } as unknown as Json
    expect(parseNewColumn(asked).ok).toBe(rule === null)
  })

  it('has no type before one is chosen: it cannot be changed afterwards', () => {
    expect(EMPTY_DRAFT.type).toBeNull()
    expect(wrongIn(draft({ type: null }))).toEqual({ at: 'type', rule: 'none' })
    expect(columnOf(draft({ type: null }))).toBeNull()
  })
})

const boxes = (...names: readonly string[]): readonly OwnOption[] =>
  names.map((name, i) => ({ id: `box-${String(i)}`, name }))
const own = (...names: readonly string[]): ColumnDraft =>
  draft({ type: 'choice', source: 'own', options: boxes(...names) })

describe('a column something is chosen in', () => {
  it('takes a ready list or options of its own, never both', () => {
    const both = { list: 'colours', options: boxes('Day', 'Night') }
    const base = { label: 'Boya', type: 'choice', after: 'load' }
    expect(columnOf(draft({ ...both, type: 'choice' }))).toEqual({ ...base, list: 'colours' })
    expect(columnOf(draft({ ...both, type: 'choice', source: 'own' }))).toEqual({
      ...{ ...base, options: ['Day', 'Night'] },
    })
    for (const type of ['user', 'party'] as const)
      expect(columnOf(draft({ ...both, type }))).toEqual({ ...base, type })
  })

  it('has no list before one is chosen, and no option before two are written', () => {
    const wrong = (part: Partial<ColumnDraft>): unknown =>
      wrongIn(draft({ type: 'choice', ...part }))
    expect(wrong({})).toEqual({ at: 'list', rule: 'unlisted' })
    expect(wrong({ source: 'own' })).toEqual({ at: 'options', rule: 'few', option: null })
    expect(wrongIn(own('Day', '  ', ''))).toEqual({ at: 'options', rule: 'few', option: null })
  })

  it('does not send a box nobody wrote in, nor the space around a name', () => {
    expect(columnOf(own(' Day ', '', 'Night', '  '))).toMatchObject({ options: ['Day', 'Night'] })
  })

  it.each([
    ['two', ['Day', 'Night'], null],
    ['one name twice', ['Day', 'Night', 'Day'], 'option_same'],
    ['in capitals', ['Day', 'DAY'], 'option_same'],
    ['with the other i', ['Fit-up', 'FIT-UP'], 'option_same'],
    ['with spare spaces', ['Day shift', ' day   shift '], 'option_same'],
    ['in wide letters', ['Day', 'Ｄay'], 'option_same'],
    ['told apart by a hook', ['Suç', 'Suc'], null],
    ['60 letters', ['a'.repeat(60), 'b'], null],
    ['61 letters', ['a'.repeat(61), 'b'], 'option_long'],
    ['a letter without width', ['Da\u200by', 'Night'], 'option_unseen'],
    ['one alone', ['Day'], 'few'],
    ['as many as can be', Array.from({ length: 30 }, (_, i) => `Option ${String(i)}`), null],
  ] as const)('is wrong here where it is at the server: %s', (_, names, rule) => {
    expect(wrongIn(own(...names))?.rule ?? null).toBe(rule)
    const asked = { label: 'Boya', type: 'choice', after: 'load', options: [...names] }
    expect(parseNewColumn(asked).ok).toBe(rule === null)
  })

  it('says of the option that is wrong, the first from the top', () => {
    expect(wrongIn(own('Day', '', 'day', 'x'.repeat(61)))).toEqual({
      ...{ at: 'options', rule: 'option_same', option: 'box-2' },
    })
  })

  it('compares two names as the server does', () => {
    for (const name of ['İnşaat', 'INSAAT', 'ı', 'ﬁt', ' A  b ', 'Ｗ', 'ÇĞÖŞÜ', '２–３'])
      expect(looks(name)).toBe(serverLooks(name))
  })

  it('has as many boxes as can be sent, and no more', () => {
    let options = BLANK_OPTIONS
    for (let i = 0; i < 40; i += 1) ({ options } = withBox(options, null))
    expect(options).toHaveLength(MAX_OPTIONS)
    expect(new Set(options.map(({ id }) => id)).size).toBe(MAX_OPTIONS)
    expect(withBox(options, null).id).toBeNull()
  })

  it('puts another box under the one they are at, and moves one with what is in it', () => {
    const { options, id } = withBox(boxes('a', 'b'), 'box-0')
    expect(options.map((one) => one.name)).toEqual(['a', '', 'b'])
    expect(options[1]?.id).toBe(id)
    const moved = (to: number): readonly string[] =>
      writtenIn(movedTo(boxes('a', 'b', 'c'), 'box-0', to))
    expect([moved(0), moved(1), moved(2)]).toEqual([
      ...[
        ['a', 'b', 'c'],
        ['b', 'a', 'c'],
        ['b', 'c', 'a'],
      ],
    ])
  })

  it('is missed when it goes: an option that was written, and a list that was chosen', () => {
    expect(isTyped(EMPTY_DRAFT)).toBe(false)
    expect(isTyped({ ...EMPTY_DRAFT, list: 'colours' })).toBe(true)
    expect(isTyped({ ...EMPTY_DRAFT, options: boxes('', 'Night') })).toBe(true)
    expect(typedText(own('Day', '', 'Night'))).toBe('Boya, Day, Night')
  })
})

describe('where it is put when nobody says so', () => {
  const beside = (path: string | null): string => placeBeside(path, DESIGN.places, LIFT_COLUMNS)
  it('is beside the column they were at; a group is one place', () => {
    expect(beside('load')).toBe('load')
    expect(beside('door.width')).toBe('group:parts')
    expect(beside('cabin.width')).toBe('group:parts')
  })
  it('is at the end where they were at none, or at one nothing can stand beside', () => {
    expect(beside(null)).toBe('built')
    expect(beside('other')).toBe('built')
  })
  it('is beside the one item of a group that is a place of its own', () => {
    const places = [
      { after: 'group:parts:door', label: {} },
      { after: 'group:parts:cabin', label: {} },
    ]
    expect(placeBeside('door.width', places, LIFT_COLUMNS)).toBe('group:parts:door')
    expect(placeBeside('cabin.width', places, LIFT_COLUMNS)).toBe('group:parts:cabin')
  })
})
