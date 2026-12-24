import { describe, expect, it } from 'vitest'
import { NO_ANSWERS } from './answers.ts'
import { isAnswered, withAnswer } from './doubts.ts'
import { column, paste, said, target } from './test-sheet.ts'

const DATE = { type: 'date' }
const SIGNS = ['.', '/', '-', ' ']
const dates = (
  texts: readonly string[],
  ...choices: readonly string[]
): ReturnType<typeof column> => column(texts, DATE, ...choices)
const order = (texts: readonly string[], ...choices: readonly string[]): unknown =>
  dates(texts, ...choices).read.readings.one?.dateOrder

describe.each([...SIGNS, ''])('days with "%s" between their numbers', (sign) => {
  const day = (text: string): string => text.replaceAll('.', sign)

  it('the day is first where a number says so: not asked, and told', () => {
    const texts = [day('12.08.2026'), day('23.08.2026')]
    expect(dates(texts).doubts).toEqual([])
    expect(dates(texts).cells).toEqual(['2026-08-12', '2026-08-23'])
    expect(order(texts)).toBe('day')
    expect(dates([...texts, day('24.12.2026'), day('23.08.2026')]).read.readings.one?.told).toEqual(
      {
        ...{ order: 'day', sample: { text: texts[1], row: 2, count: 2 }, count: 3 },
        basis: `day by ${texts[1] ?? ''}`,
      },
    )
  })

  it('the month is first where a number says so: asked, with that marked', () => {
    const texts = [day('12.08.2026'), day('12.13.2026')]
    const { doubts, cells } = dates(texts)
    expect(doubts).toMatchObject([
      {
        kind: 'date_order',
        columns: ['one'],
        samples: [{ text: texts[0], row: 1 }],
        options: [
          { order: 'day', days: ['2026-08-12'], isContradicted: true },
          { order: 'month', days: ['2026-12-08'], isContradicted: false },
        ],
        suggested: 'month',
        chosen: null,
        canSkip: true,
      },
    ])
    // Marked is not answered.
    expect(cells).toEqual(['!ambiguous_date', '2026-12-13'])
    expect(dates(texts, 'month').cells).toEqual(['2026-12-08', '2026-12-13'])
    expect(dates(texts, 'day').cells).toEqual(['2026-08-12', '!other_date_order'])
  })

  it('is asked with nothing marked where no number says it', () => {
    const texts = [day('12.08.2026'), day('01.02.2026')]
    const { doubts, cells } = dates(texts)
    expect(doubts).toMatchObject([{ suggested: null, chosen: null }])
    expect(cells).toEqual(['!ambiguous_date', '!ambiguous_date'])
    expect(dates(texts, 'day').cells).toEqual(['2026-08-12', '2026-02-01'])
    expect(dates(texts, 'month').cells).toEqual(['2026-12-08', '2026-01-02'])
  })

  it('is not asked where both are there: only what can be read in one way is', () => {
    const texts = [day('23.08.2026'), day('12.13.2026'), day('12.08.2026'), day('08.08.2026')]
    const { doubts, cells, read } = dates(texts)
    expect(doubts).toEqual([])
    expect(read.readings.one?.isMixed).toBe(true)
    expect(cells).toEqual(['2026-08-23', '2026-12-13', '!ambiguous_date', '2026-08-08'])
  })
})

describe('a year of two digits', () => {
  it.each(SIGNS)('is asked with its days in full, whatever the rest says (%s)', (sign) => {
    const text = '12.08.24'.replaceAll('.', sign)
    const { doubts, cells } = dates([text, '23.12.2026'])
    expect(doubts).toMatchObject([
      {
        samples: [{ text }],
        options: [
          { order: 'day', days: ['2024-08-12'], isContradicted: false },
          { order: 'month', days: ['2024-12-08'], isContradicted: true },
          { order: 'year', days: ['2012-08-24'], isContradicted: false },
        ],
        suggested: null,
      },
    ])
    expect(cells).toEqual(['!ambiguous_date', '2026-12-23'])
    expect(dates([text, '23.12.2026'], 'day').cells).toEqual(['2024-08-12', '2026-12-23'])
    // A year first says nothing of a day whose year has four digits.
    expect(dates([text, '11.12.2026'], 'year').cells).toEqual(['2012-08-24', '!ambiguous_date'])
  })

  it.each([
    ['24-08-12', { day: '2012-08-24', year: '2024-08-12' }],
    ['26-Dec-12', { day: '2012-12-26', year: '2026-12-12' }],
    ['26.Ara.12', { day: '2012-12-26', year: '2026-12-12' }],
    ['5-Dec-12', { day: '2012-12-05' }],
    ['12.31.24', { month: '2024-12-31' }],
    ['08.08.08', { day: '2008-08-08' }],
  ])('%s may be %o', (text, days) => {
    const { doubts, cells } = dates([text])
    const [doubt] = doubts
    expect(
      doubt?.kind === 'date_order' &&
        Object.fromEntries(doubt.options.map((option) => [option.order, option.days[0]])),
    ).toEqual(days)
    expect(cells).toEqual(['!ambiguous_date'])
    for (const [choice, day] of Object.entries(days)) {
      expect(dates([text], choice).cells).toEqual([day])
    }
  })

  it('is shown by as many days as tell the orders apart', () => {
    // The day and the year are the same in one of them, the day and the month in the other.
    expect(dates(['12/09/12', '09/09/12']).doubts).toMatchObject([
      {
        samples: [{ text: '12/09/12' }, { text: '09/09/12' }],
        options: [
          { order: 'day', days: ['2012-09-12', '2012-09-09'] },
          { order: 'month', days: ['2012-12-09', '2012-09-09'] },
          { order: 'year', days: ['2012-09-12', '2009-09-12'] },
        ],
      },
    ])
    expect(dates(['08.08.2026', '12.13.2026']).doubts).toMatchObject([
      {
        samples: [{ text: '08.08.2026' }, { text: '12.13.2026' }],
        options: [
          { order: 'day', days: ['2026-08-08', null], isContradicted: true },
          { order: 'month', days: ['2026-08-08', '2026-12-13'] },
        ],
      },
    ])
  })

  it('is asked also where only one order makes a day of it', () => {
    const { doubts, cells } = dates(['13.05.46'])
    expect(doubts).toMatchObject([
      { options: [{ order: 'day', days: ['2046-05-13'] }], suggested: null, chosen: null },
    ])
    expect(cells).toEqual(['!ambiguous_date'])
  })

  it('is told with the first and the last year of all its cells', () => {
    expect(dates(['5.8.26', '5.8.46', '5.8.47', '5.8.2050']).doubts).toMatchObject([
      {
        samples: [{ text: '5.8.26' }],
        options: [
          { order: 'day', years: { first: '1947', last: '2046' } },
          { order: 'month', years: { first: '1947', last: '2046' } },
        ],
      },
    ])
    expect(dates(['5.8.2026']).doubts).toMatchObject([{ options: [{ years: null }, {}] }])
    const targets = ['a', 'b'].map((path) => target(path, path.toUpperCase(), DATE))
    expect(paste([['5.8.24', '5.8.19']], targets).doubts).toMatchObject([
      { columns: ['a', 'b'], options: [{ years: { first: '2019', last: '2024' } }, {}] },
    ])
  })

  it('is not read at all where the column contradicts itself', () => {
    const { doubts, cells } = dates(['12.31.24', '23.12.2026', '12.08.24'])
    expect(doubts).toEqual([])
    expect(cells).toEqual(['!ambiguous_date', '2026-12-23', '!ambiguous_date'])
  })
})

describe('days that need no question', () => {
  it.each([
    ['2026-12-08', '2026-12-08'],
    ['2026-12-08 00:00:00', '2026-12-08'],
    ['20261208', '2026-12-08'],
    ['12 Aralık 2026', '2026-12-12'],
    ['12-Dec-2026', '2026-12-12'],
    ['08.08.2026', '2026-08-08'],
  ])('%s', (text, day) => {
    const { doubts, cells } = dates([text])
    expect(doubts).toEqual([])
    expect(cells).toEqual([day])
  })

  it('say nothing of the others in their column', () => {
    expect(dates(['2026-12-23', '23 Aralık 2026', '12.08.2026']).doubts).toMatchObject([
      { suggested: null },
    ])
  })
})

describe('what is no day', () => {
  it.each(['12.Ara', '26-Dec', '12/05', '23.12', '12-05', '5.12.', '31 Aralık'])(
    '%s has no year, and none is made up',
    (text) => {
      const { doubts, cells } = dates([text])
      expect(doubts).toEqual([])
      expect(cells).toEqual(['!no_year'])
      expect(dates([text, '12.08.2026'], 'day').cells[0]).toBe('!no_year')
    },
  )

  it.each([
    ['46361', '!serial_day'],
    ['46361,5', '!serial_day'],
    ['31.11.2026', '!invalid_date'],
    ['45.45.2026', '!invalid_date'],
    ['12.08.2026 14:30', '!invalid_date'],
    ['iptal', '!invalid_date'],
    ['12.08.1066', '!invalid_date'],
  ])('%s: %s', (text, code) => {
    expect(dates([text, '23.12.2026']).cells).toEqual([code, '2026-12-23'])
  })

  it('is no evidence when no order makes a day of it', () => {
    expect(dates(['45.45.2026', '23.12.2026']).read.readings.one?.isMixed).toBe(false)
    // A thirty-first that is not in the calendar still says that the day is first.
    expect(order(['31.11.2026', '12.08.2026'])).toBe('day')
  })
})

describe('several columns of days', () => {
  const targets = ['a', 'b', 'c'].map((path) => target(path, path.toUpperCase(), DATE))
  const cells = [
    ['12.08.2026', '12.08.2026', '12.08.2026'],
    ['01.02.2026', '02.03.2026', '12.13.2026'],
  ]

  it('are one question where their evidence is the same, and another where it is not', () => {
    const { doubts } = paste(cells, targets)
    expect(doubts.map(({ columns, suggested }) => ({ columns, suggested }))).toEqual([
      { columns: ['a', 'b'], suggested: null },
      { columns: ['c'], suggested: 'month' },
    ])
    const [first] = doubts
    if (first?.kind !== 'date_order') throw new Error('no question')
    const answers = withAnswer(NO_ANSWERS, first, 'day')
    const read = paste(cells, targets, answers)
    expect(Object.values(read.rows[0]?.cells ?? {}).map(said)).toEqual([
      ...['2026-08-12', '2026-08-12', '!ambiguous_date'],
    ])
    expect(isAnswered(read)).toBe(false)
  })

  it('are not written when the person says so', () => {
    const [first] = paste(cells, targets).doubts
    if (first === undefined) throw new Error('no question')
    const answers = withAnswer(NO_ANSWERS, first, 'skip')
    expect(Object.keys(paste(cells, targets, answers).rows[0]?.cells ?? {})).toEqual(['c'])
  })
})
