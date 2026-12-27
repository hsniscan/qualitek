import { describe, expect, it } from 'vitest'
import {
  COLUMN_TYPES as SERVER_TYPES,
  COLUMN_UNITS as SERVER_UNITS,
  MAX_COLUMN_LABEL,
  MAX_DECIMALS as SERVER_DECIMALS,
  parseNewColumn,
} from '../../../../libs/engine/src/tables/column.ts'
import {
  COLUMN_TYPES,
  COLUMN_UNITS,
  columnOf,
  EMPTY_DRAFT,
  MAX_DECIMALS,
  MAX_LABEL,
  placeBeside,
  wrongIn,
  type ColumnDraft,
} from './column-draft.ts'
import { DESIGN, LIFT_COLUMNS } from './test-design.ts'

const draft = (part: Partial<ColumnDraft>): ColumnDraft => ({
  ...{ ...EMPTY_DRAFT, label: 'Boya', type: 'text', after: 'load' },
  ...part,
})
type Json = Parameters<typeof parseNewColumn>[0]

describe('a column somebody describes', () => {
  it('is offered as the server takes it', () => {
    // The page offers choice, user and party with the next part (decision 0031, 6b-3, Adım 3).
    expect(SERVER_TYPES).toEqual([...COLUMN_TYPES, 'choice', 'user', 'party'])
    expect(COLUMN_UNITS).toEqual(SERVER_UNITS)
    expect([MAX_LABEL, MAX_DECIMALS]).toEqual([MAX_COLUMN_LABEL, SERVER_DECIMALS])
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
