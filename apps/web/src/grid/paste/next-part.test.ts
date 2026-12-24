import { describe, expect, it } from 'vitest'
import type { CellRule } from '../write/cell-rule.ts'
import { NO_ANSWERS } from './answers.ts'
import { isAnswered, withAnswer, withOtherOrder } from './doubts.ts'
import { answersTo, FOREST, paste, PLOT, said, target, TREE, type Choices } from './test-sheet.ts'

// An answer counts for the question it was given to. The next part of a long worksheet, and the same part after
// another answer, may show the same column in another light: then it is asked anew.

const RATE = { type: 'number', unit: '%', decimals: 2 }
const COARSE = { type: 'number', decimals: 2 }
const DATE = { type: 'date' }

/** The cells of the second part, read with what was answered to the first; `!`: something is asked. */
function second(
  rule: Partial<CellRule>,
  first: readonly string[],
  choices: Choices,
  next: readonly string[],
): readonly unknown[] {
  const targets = [target('one', 'One', rule)]
  const [before, now] = [first, next].map((texts) => texts.map((text) => [text]))
  const answers = answersTo(before ?? [], targets, choices)
  expect(isAnswered(paste(before ?? [], targets, answers))).toBe(true)
  const read = paste(now ?? [], targets, answers)
  return [...(isAnswered(read) ? [] : ['!']), ...read.rows.map((row) => said(row.cells.one))]
}

describe('an answer to one part of the worksheet, in the next one', () => {
  const unclear = '!ambiguous_percent'

  it.each([
    ['1 among larger ones, then shares', ['10', '25', '1'], 'written', ['0,1', '0,25', '1']],
    ['the same, the other way', ['0,1', '1'], 'share', ['10', '1']],
    ['nothing but 1, then a part of one', ['1'], 'written', ['0,25']],
    ['nothing but 1, then both', ['1'], 'written', ['0,25', '1']],
    ['parts of one only, then 1', ['0,1'], 'written', ['1']],
  ])('of percentages is not taken for another question: %s', (_, first, choice, next) => {
    const cells = second(RATE, first, { percent: choice }, next)
    expect(cells).toEqual(['!', ...next.map((text) => (text === '10' ? 10 : unclear))])
  })

  it('of percentages is filled in where the question is the same', () => {
    expect(second(RATE, ['10', '1'], { percent: 'share' }, ['25', '1'])).toEqual([25, 100])
    expect(second(RATE, ['0,1', '1'], { percent: 'share' }, ['1', '0,25'])).toEqual([100, 25])
  })

  it.each([
    ['the other sign', ['1,250'], ['!', '!ambiguous_number']],
    ['another cell that says something', ['1.250', '7,11'], ['!', '!ambiguous_number', 7.11]],
    ['the same question', ['1.500', '12'], [1.5, 12]],
  ])('of the decimal sign: %s', (_, next, cells) => {
    expect(second(COARSE, ['1.250'], { decimal_sign: '.' }, next)).toEqual(cells)
  })

  it.each([
    ['the same question', ['05.06.2026'], ['2026-05-06']],
    ['evidence for it', ['05.06.2026', '12.13.2026'], ['!', '!ambiguous_date', '2026-12-13']],
    ['the day is first here', ['05.06.2026', '23.08.2026'], ['2026-06-05', '2026-08-23']],
    ['a year of two digits', ['05.06.26'], ['!', '!ambiguous_date']],
  ])('of the order of days: %s', (_, next, cells) => {
    expect(second(DATE, ['12.08.2026'], { date_order: 'month' }, next)).toEqual(cells)
  })

  it.each([
    ['the same hundred years', '5.8.25', ['2025-08-05']],
    ['a year still to come', '5.8.46', ['!', '!ambiguous_date']],
    ['the hundred years before', '5.8.47', ['!', '!ambiguous_date']],
  ])('of years of two digits: %s', (_, next, cells) => {
    expect(second(DATE, ['5.8.26'], { date_order: 'day' }, [next])).toEqual(cells)
  })

  it('of signs for nothing goes for those that were shown, where they were shown', () => {
    const targets = [target('a', 'A'), target('b', 'B')]
    const answers = answersTo(
      [
        ['-', 'x'],
        ['N/A', 'x'],
      ],
      targets,
      { nothing: 'empty' },
    )
    const read = (cells: readonly string[]): readonly unknown[] =>
      Object.values(paste([cells], targets, answers).rows[0]?.cells ?? {}).map(said)
    expect(read(['n/a', 'x'])).toEqual([null, 'x'])
    expect(read(['NR', 'x'])).toEqual(['!nothing_not_said', 'x'])
    expect(read(['x', '-'])).toEqual(['x', '!nothing_not_said'])
  })

  it('of a column that is not written: it is, once that question is gone', () => {
    const targets = [target('one', 'One', COARSE)]
    const answers = answersTo([['1.250']], targets, { decimal_sign: 'skip' })
    const read = (text: string): readonly unknown[] =>
      Object.values(paste([[text]], targets, answers).rows[0]?.cells ?? {}).map(said)
    expect(read('1.500')).toEqual([])
    expect(read('7,11')).toEqual([7.11])
    expect(read('1,500')).toEqual(['!ambiguous_number'])
  })

  it('against what a cell says holds while that cell says it', () => {
    const targets = [target('one', 'One', DATE)]
    const cells = [['23.12.2026'], ['12.08.2026']]
    const told = paste(cells, targets).readings.one?.told
    if (told === null || told === undefined) throw new Error('nothing is told')
    const answers = withOtherOrder(NO_ANSWERS, 'one', told, 'month')
    const read = (rows: typeof cells): readonly unknown[] =>
      paste(rows, targets, answers).rows.map((row) => said(row.cells.one))
    expect(read(cells)).toEqual(['!other_date_order', '2026-12-08'])
    expect(read([['24.12.2026'], ['12.08.2026']])).toEqual(['2026-12-24', '2026-08-12'])
  })
})

describe('an answer after which another question looks otherwise', () => {
  it('is asked again: 1 beside 1.000, which was one and is a thousand', () => {
    const targets = [target('one', 'One', RATE)]
    const cells = [['1.000'], ['1']]
    const share = answersTo(cells, targets, { percent: 'share' })
    expect(paste(cells, targets, share).doubts.map(({ chosen }) => chosen)).toEqual([null, 'share'])
    const both = answersTo(cells, targets, { decimal_sign: ',' }, share)
    expect(paste(cells, targets, both).doubts).toMatchObject([
      { kind: 'decimal_sign', chosen: ',' },
      { kind: 'percent', isOnlyOne: true, chosen: null },
    ])
  })

  it('is asked again: a dash is not the empty cell a merged one leaves', () => {
    const cells = [
      ['F1', 'P1', '1'],
      ['F1', '', '2'],
      ['F1', '-', '3'],
    ]
    const targets = [FOREST, PLOT, TREE]
    const above = answersTo(cells, targets, { empty_part: 'above' })
    expect(paste(cells, targets, above).rows[1]?.fromAbove).toEqual(['plot'])
    const both = answersTo(cells, targets, { nothing: 'empty' }, above)
    const { doubts, rows } = paste(cells, targets, both)
    expect(doubts).toMatchObject([
      { kind: 'nothing', chosen: 'empty' },
      { kind: 'empty_part', count: 2, chosen: null },
    ])
    expect(rows.map(({ code }) => code)).toEqual([
      ...[undefined, 'key_part_not_said', 'key_part_not_said'],
    ])
  })
})

describe('columns with other readings', () => {
  const columnsAsked = (rule: Partial<CellRule>, texts: readonly string[]): readonly unknown[] => {
    const targets = texts.map((_, i) => target('abc'.charAt(i), 'ABC'.charAt(i), rule))
    return paste([texts], targets).doubts.map(({ columns }) => columns.join(''))
  }

  it.each([
    ['a year in full and one that is completed', DATE, ['5.8.2026', '5.8.46'], ['a', 'b']],
    ['years of two hundreds', DATE, ['5.8.26', '5.8.47', '6.8.25'], ['ac', 'b']],
    ['a year still to come', DATE, ['5.8.26', '5.8.46'], ['a', 'b']],
    ['years alike', DATE, ['5.8.26', '5.8.19'], ['ab']],
    ['another sign', COARSE, ['1.250', '1,250', '2.500'], ['ac', 'b']],
    ['1 and a part of it', RATE, ['1', '0,25', '1'], ['ac', 'b']],
  ])('are asked about by themselves: %s', (_, rule, texts, columns) => {
    expect(columnsAsked(rule, texts)).toEqual(columns)
  })

  it('have one answer for all that are asked about together, and only for them', () => {
    const targets = ['a', 'b'].map((path) => target(path, path.toUpperCase(), DATE))
    const cells = [['5.8.26', '5.8.19']]
    const [doubt] = paste(cells, targets).doubts
    if (doubt?.kind !== 'date_order') throw new Error('nothing is asked')
    const read = paste(cells, targets, withAnswer(NO_ANSWERS, doubt, 'day'))
    expect(isAnswered(read)).toBe(true)
    expect(Object.values(read.rows[0]?.cells ?? {}).map(said)).toEqual(['2026-08-05', '2019-08-05'])
  })
})
