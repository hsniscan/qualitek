import { describe, expect, it } from 'vitest'
import { column } from './test-sheet.ts'

const NUMBER = { type: 'number' }
const COARSE = { type: 'number', decimals: 2 }
const FINE = { type: 'number', decimals: 3 }
const RATE = { type: 'number', unit: '%', min: 0, max: 100, decimals: 1 }

describe('the sign before the decimals', () => {
  it.each([
    ['1.250', COARSE],
    ['1,250', COARSE],
    ['1.250', NUMBER],
    // Also with the sign the language writes its decimals with: the worksheet may be in another one.
    ['1,250', NUMBER],
    // Three decimals are kept, and it may be a thousand all the same.
    ['1.250', FINE],
    ['1,250', FINE],
    ['12.000', FINE],
    ['12,000', FINE],
  ])('%s is asked, and nothing is marked', (text, rule) => {
    const { doubts, cells } = column([text], rule)
    expect(doubts).toMatchObject([
      { kind: 'decimal_sign', samples: [{ text }], suggested: null, chosen: null },
    ])
    expect(cells).toEqual(['!ambiguous_number'])
    const whole = Number(text.replace(/[.,]/u, ''))
    const own = text.includes('.') ? '.' : ','
    expect(column([text], rule, own).cells).toEqual([whole / 1000])
    expect(column([text], rule, own === '.' ? ',' : '.').cells).toEqual([whole])
  })

  it('shows what the sample would be', () => {
    expect(column(['1.250'], COARSE).doubts).toMatchObject([
      {
        options: [
          { sign: '.', numbers: [[1.25]] },
          { sign: ',', numbers: [[1250]] },
        ],
      },
    ])
  })

  it('is not asked where every cell says it itself', () => {
    const texts = ['7,11', '7.11', '1.234,5', '1,234.5', '1.234.567', '12', '0.250']
    expect(column(texts, NUMBER).doubts).toEqual([])
    expect(column(texts, NUMBER).cells).toEqual([7.11, 7.11, 1234.5, 1234.5, 1_234_567, 12, 0.25])
  })

  it.each([
    ['0.250', '.', 0.25],
    ['7.11', '.', 7.11],
    ['1.234,5', ',', 1234.5],
    ['7,11', ',', 7.11],
  ])('%s marks the answer in a column that keeps three decimals, too', (text, sign, value) => {
    const { doubts, cells } = column(['1.250', text], FINE)
    expect(doubts).toMatchObject([{ kind: 'decimal_sign', suggested: sign, chosen: null }])
    expect(cells).toEqual(['!ambiguous_number', value])
    expect(column(['1.250', text], FINE, sign).cells).toEqual([sign === '.' ? 1.25 : 1250, value])
  })

  it('is marked where the rest of the column says it, and still asked', () => {
    const { doubts, cells } = column(['1.250', '7,11'], COARSE)
    expect(doubts).toMatchObject([{ suggested: ',', chosen: null }])
    expect(cells).toEqual(['!ambiguous_number', 7.11])
    expect(column(['1.250', '7,11'], COARSE, ',').cells).toEqual([1250, 7.11])
    expect(column(['1.250', '7,11'], COARSE, '.').cells).toEqual([1.25, '!other_decimal_sign'])
    expect(column(['1,250', '1,234.5'], FINE, '.').cells).toEqual([1250, 1234.5])
  })

  it('is nobody to ask for where the column has both: what is unclear is not read', () => {
    for (const texts of [
      ['7,11', '7.11', '1.250'],
      ['7,11', '7.11', '1,250'],
    ]) {
      const { doubts, cells, read } = column(texts, COARSE)
      expect(doubts).toEqual([])
      expect(read.readings.one?.isMixed).toBe(true)
      expect(cells).toEqual([7.11, 7.11, '!ambiguous_number'])
    }
    expect(column(['1.250', '1,250'], FINE).cells).toEqual([
      ...['!ambiguous_number', '!ambiguous_number'],
    ])
  })

  it('goes for ranges and for numbers with their unit', () => {
    expect(column(['1.250-2.500'], { type: 'range', decimals: 2 }, ',').cells).toEqual([
      { from: 1250, to: 2500 },
    ])
    expect(column(['1.250 mm'], { ...COARSE, unit: 'mm' }, '.').cells).toEqual([1.25])
    expect(column(['3/4', '1 1/2"'], { ...FINE, unit: 'in' }).cells).toEqual([0.75, 1.5])
  })

  it('shows a cell of each sign that is unclear: one answer makes a thousand of one of them', () => {
    const { doubts } = column(['1.250', '2.500', '1,250'], FINE)
    expect(doubts).toMatchObject([
      {
        samples: [
          { text: '1.250', row: 1 },
          { text: '1,250', row: 3 },
        ],
        options: [
          { sign: '.', numbers: [[1.25], [1250]] },
          { sign: ',', numbers: [[1250], [1.25]] },
        ],
      },
    ])
    expect(column(['1.250', '2.500', '1,250'], FINE, '.').cells).toEqual([1.25, 2.5, 1250])
  })
})

describe('percentages', () => {
  it('up to one are asked for the whole column, 1 with them', () => {
    const texts = ['0,1', '0,25', '1', '0', '%10']
    const { doubts, cells } = column(texts, RATE)
    expect(doubts).toMatchObject([
      {
        kind: 'percent',
        samples: [
          { text: '0,1', row: 1, number: 0.1 },
          { text: '1', row: 3, number: 1 },
        ],
        isOnlyOne: false,
        suggested: null,
        chosen: null,
      },
    ])
    const unclear = '!ambiguous_percent'
    expect(cells).toEqual([unclear, unclear, unclear, 0, 10])
    expect(column(texts, RATE, 'share').cells).toEqual([10, 25, 100, 0, 10])
    expect(column(texts, RATE, 'written').cells).toEqual([0.1, '!too_many_decimals', 1, 0, 10])
  })

  it('1 alone is asked', () => {
    expect(column(['1'], RATE).cells).toEqual(['!ambiguous_percent'])
    expect(column(['1'], RATE, 'share').cells).toEqual([100])
    expect(column(['1'], RATE, 'written').cells).toEqual([1])
  })

  it('1 among larger ones is asked by itself', () => {
    const texts = ['10', '1', '12,5']
    expect(column(texts, RATE).doubts).toMatchObject([
      { samples: [{ text: '1', number: 1 }], isOnlyOne: true },
    ])
    expect(column(texts, RATE).cells).toEqual([10, '!ambiguous_percent', 12.5])
    expect(column(texts, RATE, 'share').cells).toEqual([10, 100, 12.5])
    expect(column(texts, RATE, 'written').cells).toEqual([10, 1, 12.5])
  })

  it('that are parts of one and larger ones together are not asked: the small ones are not read', () => {
    const { doubts, cells, read } = column(['10', '0,25', '1', '%0,5'], RATE)
    expect(doubts).toEqual([])
    expect(read.readings.one?.isMixed).toBe(true)
    expect(cells).toEqual([10, '!ambiguous_percent', '!ambiguous_percent', 0.5])
  })

  it.each([[['10', '25', '0']], [['%1', '1%', '% 0,5']], [['0']]])(
    '%j leave nothing open',
    (texts) => {
      expect(column(texts, RATE).doubts).toEqual([])
      expect(column(texts, RATE).cells).not.toContain('!ambiguous_percent')
    },
  )

  it('are moved by their digits, not multiplied', () => {
    const rule = { ...RATE, decimals: 4 }
    expect(column(['0,07', '0.1234', ',5', '0,29'], rule, 'share').cells).toEqual([
      7, 12.34, 50, 29,
    ])
    expect(column(['0,125'], RATE, 'share').cells).toEqual([12.5])
    expect(column(['0-0,25'], { type: 'range', unit: '%' }, 'share').cells).toEqual([
      { from: 0, to: 25 },
    ])
    // The sign says itself what it is, in a range too.
    expect(column(['0-0,25', '%0-1'], { type: 'range', unit: '%' }, 'share').cells).toEqual([
      { from: 0, to: 25 },
      { from: 0, to: 1 },
    ])
  })

  it('that also leave their sign open are asked twice', () => {
    // One, or a thousand.
    const { doubts, cells } = column(['1.000'], RATE)
    expect(doubts.map(({ kind }) => kind)).toEqual(['decimal_sign', 'percent'])
    expect(cells).toEqual(['!ambiguous_number'])
    expect(column(['1.000'], RATE, '.', 'share').cells).toEqual([100])
    expect(column(['1.000'], RATE, ',').doubts.map(({ kind }) => kind)).toEqual(['decimal_sign'])
  })

  it('are only those of a column in percent', () => {
    expect(column(['0,25', '1'], NUMBER).doubts).toEqual([])
  })
})
