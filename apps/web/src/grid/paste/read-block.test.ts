import { describe, expect, it } from 'vitest'
import {
  answersTo,
  blockOf,
  column,
  copied,
  FOREST,
  paste,
  PLOT,
  said,
  target,
  TREE,
  type Choices,
} from './test-sheet.ts'
import type { PastedCell } from './read-block.ts'
import { sheetFault } from './sheet-fault.ts'

const NOTE = target('note', 'Note')
const PEST = target('pest', 'Pest', {
  type: 'choice',
  options: [
    { id: 'none', label: { tr: 'NA', en: 'NA' }, active: true },
    { id: 'beetle', label: { tr: 'Böcek', en: 'Beetle' }, active: true },
  ],
})
const TREES = [FOREST, PLOT, TREE, NOTE]
type Cells = Parameters<typeof paste>[0]

const written = (cell: PastedCell): string => {
  const value = said(cell)
  return typeof value === 'string' ? value : JSON.stringify(value ?? '').replace('""', '')
}

const lines = (cells: Cells, choices: Choices = {}, targets = TREES): readonly unknown[] =>
  paste(cells, targets, answersTo(cells, targets, choices)).rows.map(
    ({ row, cells: read, fromAbove, code }) =>
      [
        row,
        code ?? Object.values(read).map(written).join(' '),
        ...fromAbove.map((path) => `^${path}`),
      ].join(' '),
  )

describe('a cell of several lines', () => {
  it.each([
    ['text', 'N-1\nN-2', '!several_lines'],
    ['number', '12\n13', '!several_lines'],
    ['date', '2026-12-08\n2026-12-09', '!several_lines'],
    ['link', 'K-1\r\nK-2', '!several_lines'],
    ['long_text', 'N-1\nN-2', 'N-1\nN-2'],
    // a line end nobody sees is none
    ['text', 'N-1\n', 'N-1'],
    ['number', '12\n', 12],
    // what else is wrong has its own name
    ['text', 'N-\u200b1', '!invisible_character'],
    ['long_text', 'N-\u200b1\nN-2', '!invisible_character'],
  ])('in a column of %s: %j is %j', (type, text, cell) => {
    expect(column([text], { type }).cells).toEqual([cell])
  })

  it('is a list where the column takes several', () => {
    const options = ['A', 'B'].map((id) => ({ id, label: { tr: id, en: id }, active: true }))
    const rule = { type: 'choice', many: true, options }
    expect(column(['A\nB', 'A\nC'], rule).cells).toEqual([['A', 'B'], '!unknown_option'])
    expect(column(['A\nB'], { type: 'choice', options }).cells).toEqual(['!several_lines'])
  })
})

describe('what a worksheet shows for no value', () => {
  it.each([
    ...['#NV', '#GETTING_DATA'],
    ...['#N/A', '#YOK', '#REF!', '#BAŞV!', '#VALUE!', '#DEĞER!', '#DIV/0!', '#SAYI/0!'],
    ...['#NAME?', '#AD?', '#NUM!', '#SAYI!', '#NULL!', '#BOŞ!', '#SPILL!', '#TAŞMA!', ' #n/a '],
    ...['Err:502', '#ERROR!'],
  ])('%s is a formula that failed, in a text too', (text) => {
    for (const type of ['text', 'number', 'date', 'link']) {
      expect(column([text], { type })).toMatchObject({ doubts: [], cells: ['!formula_error'] })
    }
    expect(sheetFault(text)).toBe('formula_error')
  })

  it.each([
    ['####', 'too_narrow'],
    ['#', 'too_narrow'],
    ['1,23457E+11', 'exponent'],
    ['1.2E-05', 'exponent'],
    ['1E+11', 'exponent'],
    ['1E\u221205', 'exponent'],
    ['"', 'ditto_sign'],
    ['”', 'ditto_sign'],
    ["''", 'ditto_sign'],
    ['""', 'ditto_sign'],
    [' -"- ', 'ditto_sign'],
  ])('%s: %s', (text, code) => {
    for (const type of ['text', 'number', 'date', 'link', 'long_text']) {
      expect(column([text], { type }).cells).toEqual([`!${code}`])
    }
  })

  it.each(['#12', 'No #4!', '5E10', 'E+11', '6"', '#A 1!', 'Err: 5', "6''", '-"A"-'])(
    '%s is a text',
    (text) => {
      expect(sheetFault(text)).toBeNull()
      expect(column([text], {}).cells).toEqual([text])
    },
  )
})

describe('signs for nothing', () => {
  const cells = [
    ['F1', 'P1', '1', '-'],
    ['F1', 'P1', '2', 'n/a'],
    ['F1', 'P1', '3', 'NR'],
    ['F1', 'P1', '4', 'dry'],
  ]

  it('are asked once, in a text too', () => {
    const { doubts } = paste(cells, TREES)
    expect(doubts).toEqual([
      {
        ...{
          kind: 'nothing',
          basis: 'nothing',
          columns: ['note'],
          words: ['-', 'n/a', 'NR'],
          count: 3,
        },
        ...{ chosen: null, suggested: null, canSkip: false },
      },
    ])
    const notes = (choices: Choices): readonly unknown[] =>
      paste(cells, TREES, answersTo(cells, TREES, choices)).rows.map((row) => said(row.cells.note))
    const open = '!nothing_not_said'
    expect(notes({})).toEqual([open, open, open, 'dry'])
    expect(notes({ nothing: 'empty' })).toEqual([null, null, null, 'dry'])
    expect(notes({ nothing: 'written' })).toEqual(['-', 'n/a', 'NR', 'dry'])
  })

  it.each(['N.A.', 'n.a', 'N/A', 'na'])('%s is one of them', (text) => {
    expect(column([text], {}).cells).toEqual(['!nothing_not_said'])
    expect(column([text], {}, 'empty').cells).toEqual([null])
  })

  it('are the option where the list has one of that name', () => {
    const read = paste([['NA'], ['Böcek']], [PEST])
    expect(read.doubts).toEqual([])
    expect(read.rows.map((row) => said(row.cells.pest))).toEqual(['none', 'beetle'])
  })

  it('make a part of the number empty when they mean nothing', () => {
    const parts = [
      ['F1', 'P1', '1', ''],
      ['F1', '-', '2', ''],
    ]
    expect(paste(parts, TREES).doubts.map(({ kind }) => kind)).toEqual(['nothing'])
    const { doubts } = paste(parts, TREES, answersTo(parts, TREES, { nothing: 'empty' }))
    expect(doubts.map(({ kind }) => kind)).toEqual(['nothing', 'empty_part'])
  })
})

describe('a cell of a paste', () => {
  it('that is empty never empties one of the program', () => {
    for (const type of ['text', 'number', 'date', 'choice', 'link', 'boolean', 'long_text']) {
      for (const text of ['', ' ', '\u00a0', '\u200b']) {
        const read = paste([['x', text]], [target('a', 'A'), target('b', 'B', { type })])
        expect(read.rows[0]?.cells.b, type).toEqual({ kind: 'empty' })
      }
    }
  })

  it('is no guess, and says nothing of what it may have meant', () => {
    expect(paste([['Böc']], [PEST]).rows[0]?.cells.pest).toEqual({
      ...{ kind: 'problem', code: 'unknown_option' },
    })
  })

  it('is read by the reader of the cells', () => {
    expect(column(['K-014\nK-022'], { type: 'link' }).cells).toEqual(['!several_lines'])
    expect(column(['K-014'], { type: 'link' }).cells).toEqual(['?K-014'])
    expect(column(['evet', 'h'], { type: 'boolean' }).cells).toEqual([true, false])
    expect(column([' W 1\u00a0'], {}).cells).toEqual(['W 1'])
    expect(column(['34 cm'], { type: 'number', unit: 'mm' }).cells).toEqual(['!other_unit'])
  })

  it('that is a day to come says so', () => {
    expect(column(['25.12.2026', '23.12.2026'], { type: 'date' }).read.rows).toMatchObject([
      { cells: { one: { kind: 'value', value: '2026-12-25', isAhead: true } } },
      { cells: { one: { kind: 'value', value: '2026-12-23' } } },
    ])
  })
})

describe('empty parts of the number', () => {
  const cells = [
    ['F1', 'P1', '1', 'a'],
    ['F1', '', '2', 'b'],
    ['F2', '', '3', 'c'],
    ['F2', 'P9', '4', 'd'],
    ['F2', '', '5', 'e'],
  ]

  it('are asked, and no row is read before', () => {
    expect(paste(cells, TREES).doubts).toEqual([
      {
        ...{ kind: 'empty_part', columns: ['plot'], count: 3, chosen: null, suggested: null },
        basis: 'empty_part above none leave_rows',
        ...{ options: ['above', 'none', 'leave_rows'], canSkip: false },
      },
    ])
    expect(lines(cells)).toEqual([
      ...['1 ?F1 ?P1 1 a', '2 key_part_not_said', '3 key_part_not_said'],
      ...['4 ?F2 ?P9 4 d', '5 key_part_not_said'],
    ])
  })

  it('are the one above only within the same forest, and marked', () => {
    expect(lines(cells, { empty_part: { plot: 'above' } })).toEqual([
      ...['1 ?F1 ?P1 1 a', '2 ?F1 ?P1 2 b ^plot', '3 nothing_above'],
      ...['4 ?F2 ?P9 4 d', '5 ?F2 ?P9 5 e ^plot'],
    ])
  })

  it('are none, or their rows are left out', () => {
    expect(lines(cells, { empty_part: { plot: 'none' } })[1]).toBe('2 ?F1  2 b')
    expect(lines(cells, { empty_part: { plot: 'leave_rows' } })).toEqual([
      ...['1 ?F1 ?P1 1 a', '2 key_part_left_out', '3 key_part_left_out'],
      ...['4 ?F2 ?P9 4 d', '5 key_part_left_out'],
    ])
  })

  it('are not asked where the whole column is empty', () => {
    const none = cells.map(([forest = '', , tree = '', note = '']) => [forest, '', tree, note])
    expect(paste(none, TREES).doubts).toEqual([])
    expect(lines(none)[0]).toBe('1 ?F1  1 a')
  })

  it('that no record is without cannot be none', () => {
    const merged = [
      ['F1', 'P1', '1', 'a'],
      ['', '', '2', 'b'],
    ]
    const { doubts } = paste(merged, TREES)
    expect(doubts).toMatchObject([
      { columns: ['forest'], options: ['above', 'leave_rows'] },
      { columns: ['plot'], options: ['above', 'none', 'leave_rows'] },
    ])
    const none = { empty_part: { forest: 'none', plot: 'none' } }
    expect(lines(merged, none)[1]).toBe('2 key_part_not_said')
    const above = { empty_part: { forest: 'above', plot: 'above' } }
    expect(lines(merged, above)[1]).toBe('2 ?F1 ?P1 2 b ^forest ^plot')
    // Nothing in the whole column.
    expect(lines([['F1', 'P1', '', 'a']])).toEqual(['1 key_part_missing'])
  })

  it('are not taken across an empty row, nor over a cell that is wrong', () => {
    const above = { empty_part: { plot: 'above' } }
    const gap = [
      ['F1', 'P1', '1', ''],
      ['', '', '', ''],
      ['F1', '', '2', ''],
      ['F1', '', '3', ''],
    ]
    expect(lines(gap, above)).toEqual(['1 ?F1 ?P1 1 ', '3 nothing_above', '4 nothing_above'])
    const wrong = [
      ['F1', 'P1', '1', ''],
      ['F1', '#N/A', '2', ''],
      ['F1', '', '3', ''],
    ]
    expect(lines(wrong, above)).toEqual([
      ...['1 ?F1 ?P1 1 ', '2 key_part_problem', '3 key_part_problem ^plot'],
    ])
    // Back in the same forest after another one it is another cell of the worksheet.
    const back = [
      ['F1', 'P1', '1', ''],
      ['F2', '', '2', ''],
      ['F1', '', '3', ''],
    ]
    expect(lines(back, above)).toEqual(['1 ?F1 ?P1 1 ', '2 nothing_above', '3 nothing_above'])
  })

  it('cannot be the one above where nothing before them says it is still the same', () => {
    const first = [{ ...PLOT, key: { place: 0, isOptional: true } }, TREE]
    const { doubts } = paste(
      [
        ['P1', '1'],
        ['', '2'],
      ],
      first,
    )
    expect(doubts).toMatchObject([{ options: ['none', 'leave_rows'] }])
    const above = { empty_part: { plot: 'above' } }
    expect(
      lines(
        [
          ['P1', '1'],
          ['', '2'],
        ],
        above,
        first,
      )[1],
    ).toBe('2 key_part_not_said')
  })
})

describe('time', () => {
  it('a thousand rows of a hundred columns are read within a second', () => {
    const rules = [
      { type: 'date' },
      { type: 'number', decimals: 2 },
      { type: 'number', unit: '%' },
      { type: 'text' },
      { type: 'link' },
    ]
    const targets = [
      ...[FOREST, PLOT, TREE],
      ...Array.from({ length: 97 }, (_, i) =>
        target(`c${String(i)}`, `C${String(i)}`, rules[i % rules.length]),
      ),
    ]
    const block = copied(
      Array.from({ length: 1000 }, (_, row) => [
        ...[`F${String(row % 40)}`, `P${String(row % 7)}`, `T${String(row)}`],
        ...Array.from({ length: 97 }, (_, at) => {
          const n = row * 97 + at
          const day = `${String(1 + (n % 28))}.${String(1 + (n % 12))}.2026`
          return (
            [
              day,
              `${String(n)},${String(n % 100)}`,
              String(n % 101),
              `note ${String(n)}`,
              `K-${String(n)}`,
            ][at % 5] ?? ''
          )
        }),
      ]),
    )
    const start = performance.now()
    const cells = blockOf(block)
    const middle = performance.now()
    if (typeof cells === 'string') throw new Error(cells)
    const { rows } = paste(cells, targets)
    const end = performance.now()
    process.stdout.write(
      `clipboard ${(middle - start).toFixed(0)} ms, cells ${(end - middle).toFixed(0)} ms\n`,
    )
    expect(rows).toHaveLength(1000)
    expect(middle - start).toBeLessThan(1000)
    expect(end - middle).toBeLessThan(3000)
  })
})
