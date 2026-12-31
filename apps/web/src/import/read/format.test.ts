import { describe, expect, it } from 'vitest'
import type { CellValue } from './contract.ts'
import { cellFormat, formattedCell } from './format.ts'

// What Excel itself shows is in workbook.test.ts. Here are the cases that Excel does not write, and
// those where the text is not certain.

const read = (code: string, value: number): CellValue =>
  formattedCell(value, cellFormat(code), false)

describe('a number that is shown as a name', () => {
  it.each([
    ['000', 0, '000'],
    ['0000', 14, '0014'],
    ['[$-tr-TR]"K-"000', 14, 'K-014'],
    ['[$-en-US]000', 14, '014'],
    ['[$-F800]000', 14, '014'],
    ['[Color 10]000', 14, '014'],
    ['"12-"0', 14, '12-14'],
    ['"TL-"0', 14, 'TL-14'],
    ['"TL"000', 14, 'TL014'],
    ['"K-"0;-0;0;@', 14, 'K-14'],
    ['[<>5]"K-"0;0', 14, 'K-14'],
    ['[>=20]"A-"0;[<=14]"B-"0;"C-"0', 14, 'B-14'],
    ['[>=20]"A-"0;[<14]"B-"0;"C-"0', 14, 'C-14'],
  ])('%s with %s is %s', (code, value, text) => {
    expect(read(code, value)).toEqual({ text, number: value })
  })

  it.each([
    ['000', -1],
    ['000', 1.5],
    ['000', 1e15],
    ['000.00', 1],
    ['0,000', 1],
    ['000;-000;""', 0],
    ['"K-"General', 1e11],
    // It would look like a negative number.
    ['"-"0', 14],
    ['###\\-####', 14],
    // Which section Excel takes is not certain.
    ['[=0]"";000;', 14],
    ['[=1]000', 14],
    ['[=0]"";dd.mm.yyyy;', 46081],
    // Digits of another script, a filled width, a letter that Excel would have quoted.
    ['[$-2000401]000', 14],
    ['[$-ar-SA,2]000', 14],
    ['* 000', 14],
    ['K-000', 14],
    ['[Kırmızı]000', 14],
    ['"Var";"Yok"', 1],
  ])('%s with %s keeps the number and the format', (code, value) => {
    expect(read(code, value)).toEqual({ number: value, format: code })
  })

  it.each([
    ['General', 7],
    ['@', 7],
    ['', 7],
    [';;;', 7],
    ['0', 7],
    ['0.00', 1],
    ['#,##0', 1234],
    ['#\\ ##0', 1234],
    ['#,##0;-#,##0;"-"', 0],
    ['#,##0;-#,##0;"-"', -5],
    ['_-* #,##0.00\\ "TL"_-;-* #,##0.00\\ "TL"_-;_-* "-"??\\ "TL"_-;_-@_-', 5],
    ['_("$"* #,##0.00_);_("$"* \\(#,##0.00\\);_("$"* "-"??_);_(@_)', -5],
    ['"₺"0', 5],
    ['"USD "#,##0', 5],
    ['[$CHF-807]\\ 0', 5],
    ['00%', 0.1],
    ['0.00E+00', 5],
    ['# ??/??', 1.5],
    ['0 "inch"', 6],
    ['0" mm"', 6],
    ['0;"K-"@', 6],
  ])('%s with %s is only the number', (code, value) => {
    expect(read(code, value)).toBe(value)
  })

  it('finds the date behind a condition', () => {
    expect(read('[=0]"";dd.mm.yyyy', 46081)).toEqual({ date: '2026-02-28' })
    expect(read('[>0]dd.mm.yyyy;;', 46081)).toEqual({ date: '2026-02-28' })
    expect(read('dd.mm.yyyy;[=0]""', 46081)).toEqual({ date: '2026-02-28' })
    expect(read('[=0]"";dd.mm.yyyy', 0)).toBe(0)
    expect(read('[=0]"";hh:mm', 0.5)).toBe('12:00')
    expect(cellFormat('[$-41F]d mmmm yyyy;@')).toBe('date')
  })
})
