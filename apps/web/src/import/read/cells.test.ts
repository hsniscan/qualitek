import { describe, expect, it } from 'vitest'
import { builtInKind, cellText, columnOf, formatKind, isoCell, numberCell } from './cells.ts'
import { crc32 } from './crc32.ts'

describe('what a number format shows', () => {
  it.each([
    ['General', 'number'],
    ['0.00%', 'number'],
    ['0 "gün"', 'number'],
    ['[Red]0.0', 'number'],
    ['0.0_d', 'number'],
    ['0.00E+00', 'number'],
    ['@', 'number'],
    ['dd\\.mm\\.yyyy', 'date'],
    ['[$-41F]d mmmm yyyy;@', 'date'],
    ['mmm', 'date'],
    ['yyyy-mm-dd hh:mm', 'date'],
    ['hh:mm', 'time'],
    ['mm:ss.0', 'time'],
    ['h:mm AM/PM', 'time'],
    ['[h]:mm', 'elapsed'],
  ])('%s is %s', (code, kind) => {
    expect(formatKind(code)).toBe(kind)
  })

  it('knows the formats that have no text in the file', () => {
    expect([0, 9, 14, 20, 22, 46, 49, 57].map(builtInKind)).toEqual([
      'number',
      'number',
      'date',
      'time',
      'date',
      'elapsed',
      'number',
      'date',
    ])
  })
})

describe('numbers that are dates', () => {
  it.each([
    [46081, { date: '2026-02-28' }],
    [46081.5733796296, { date: '2026-02-28T13:45:40' }],
    [46081.999999, { date: '2026-03-01' }],
    [1, { date: '1900-01-01' }],
    [59, { date: '1900-02-28' }],
    [61, { date: '1900-03-01' }],
    [2_958_465, { date: '9999-12-31' }],
    // No such day: the number is kept, so that nobody sees a date that is not in the file.
    [0, 0],
    [-5, -5],
    [2_958_466, 2_958_466],
  ])('%s', (value, cell) => {
    expect(numberCell(value, 'date', false)).toEqual(cell)
  })

  it('counts from 1904 if the file does', () => {
    expect(numberCell(44_619, 'date', true)).toEqual({ date: '2026-02-28' })
  })

  it('gives a time without a day as text, never as a day of 1900', () => {
    expect(numberCell(0.5625, 'time', false)).toBe('13:30')
    expect(numberCell(0.573379629629, 'time', false)).toBe('13:45:40')
    expect(numberCell(1.5, 'elapsed', false)).toBe('36:00')
    expect(numberCell(46081.5, 'time', false)).toEqual({ date: '2026-02-28T12:00:00' })
  })

  it('reads the dates that the strict kind writes as text', () => {
    expect(isoCell('2026-02-28')).toEqual({ date: '2026-02-28' })
    expect(isoCell('2026-02-28T00:00:00.000Z')).toEqual({ date: '2026-02-28' })
    expect(isoCell('2026-02-28T13:45:40')).toEqual({ date: '2026-02-28T13:45:40' })
    expect(isoCell('13:30:00.000')).toBe('13:30')
    expect(isoCell('13:45:40')).toBe('13:45:40')
    expect(isoCell('başka')).toBe('başka')
  })
})

describe('texts, addresses and checksums', () => {
  it('unescapes once, and takes spaces for an empty cell', () => {
    expect(cellText('a_x000D_\nb')).toBe('a\nb')
    expect(cellText('_x005F_x000D_')).toBe('_x000D_')
    expect(cellText('  baş son  ')).toBe('  baş son  ')
    expect(cellText(' \n\u00a0')).toBeNull()
  })

  it('leaves out what the database or the eye cannot take, and keeps lines and tabs', () => {
    expect(cellText('K_x0000_-014\u0000')).toBe('K-014')
    expect(cellText('a\u0007b\u009f\tc\r\nd_x000B_e')).toBe('ab\tc\nd\ne')
    expect(cellText('_xD83D__xDE00_ _xD83D_')).toBe('\u{1f600} \ufffd')
    expect(cellText('_x0000_')).toBeNull()
  })

  it('finds the column', () => {
    expect(['A1', 'Z9', 'AA10', 'XFD1'].map(columnOf)).toEqual([1, 26, 27, 16_384])
    expect(() => columnOf('XFE1')).toThrow('damaged')
    expect(() => columnOf('12')).toThrow('damaged')
  })

  it('has the checksum of zip, however the data is cut', () => {
    const data = new TextEncoder().encode('123456789')
    expect(crc32(data)).toBe(0xcbf43926)
    for (let cut = 0; cut <= 9; cut++) {
      expect(crc32(data.subarray(cut), crc32(data.subarray(0, cut)))).toBe(0xcbf43926)
    }
  })
})
