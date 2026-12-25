// Whether a number that is not there is one that is, written in another way, or looks like none of its neighbours
// (decision 0024 §10.4). The table is the one of the decision, by hand; the plants are numbered as sites number them.
import { describe, expect, it } from 'vitest'
import { alike, DOUBTS, NEIGHBOURS, sieveOf } from '../../src/records/model/alike.ts'
import type { Doubts } from '../../src/records/model/alike.ts'

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
interface Numbered {
  readonly number: string
}
/** Among these numbers alone, as the database hands them over. */
function doubts(typed: string, ...known: readonly string[]): Doubts<Numbered> {
  const keys = known.toSorted(byText)
  return alike(
    typed,
    keys.map((number) => ({ number })),
    {
      before: keys
        .filter((key) => key <= typed)
        .toReversed()
        .slice(0, NEIGHBOURS),
      after: keys.filter((key) => key > typed).slice(0, NEIGHBOURS),
    },
  )
}
const numbers = (all: readonly Numbered[]): readonly string[] => all.map(({ number }) => number)
/** In one word each, as the table of the decision says it. */
function said(typed: string, ...known: readonly string[]): string {
  const { same, meant, like } = doubts(typed, ...known)
  if (same.length > 0) return `same ${numbers(same).join(' ')}`
  if (meant.length > 0) return `meant ${numbers(meant).join(' ')}`
  return like === null ? 'nothing' : `like ${like}`
}
const isSame = (typed: string, known: string): boolean =>
  said(typed, known).startsWith('same') && said(known, typed).startsWith('same')

describe('the table of the decision', () => {
  it.each([
    ['ISO-1013', 'ISO-01013'],
    ['ISO 01013', 'ISO-01013'],
    ['ISO01013', 'ISO-01013'],
    ['ISO-O1013', 'ISO-01013'],
    ['İSO-1013', 'ISO-01013'],
    ['ISO–1013', 'ISO-01013'],
    ['ISO-01013-00', 'ISO-01013-0'],
    ['ISO-01013-1', 'ISO-01013-01'],
    ['L-I2-005', 'L-12-005'],
    ['SP1', 'SP-01'],
  ])('%s is %s, written in another way', (typed, known) => {
    expect(isSame(typed, known)).toBe(true)
  })

  it.each([
    ['10-1-013', '10-11-3'],
    ['ISO-1-13', 'ISO-11-3'],
    ['ISO-101-3', 'ISO-1013'],
    ['ISO-01013-1', 'ISO-010131'],
    ['ISO-1013I', 'ISO-10131'],
    ['ISO-01013A', 'ISO-01013'],
    ['ISO-01013-0', 'ISO-01013'],
  ])('%s is another number than %s', (typed, known) => {
    expect(isSame(typed, known)).toBe(false)
    expect(isSame(known, typed)).toBe(false)
  })

  it.each([
    ['1013', 'ISO-01013'],
    ['IOS-01013', 'ISO-01013'],
    ['6-P-1001', '6"-P-1001'],
  ])('%s looks like none of them, and %s is offered', (typed, known) => {
    expect(said(typed, known)).toBe(`meant ${known}`)
  })

  it.each(['ISO-010133', 'iso-01031'])('%s looks like none of them, and one is shown', (typed) => {
    expect(said(typed, 'ISO-01012', 'ISO-01013', 'ISO-01014')).toMatch(/^like ISO-0101[234]$/u)
  })

  it('a neighbour is never spoken of', () => {
    expect(said('ISO-01031', 'ISO-01013')).toBe('nothing')
    expect(said('ISO-01014', 'ISO-01013', 'ISO-01015')).toBe('nothing')
  })
})

describe('numbers of other sites', () => {
  it.each([
    ['ISO-01013 ', 'ISO-01013'],
    ['10-P-1001-A1A-01', '10-P-1001-A1A-1'],
    ['P1001-A', 'P-1001A'],
    ['SP-1A', 'SP-01-A'],
    ['A-O2-1', 'A-02-1'],
    ['ISO_1013', 'ISO.01013'],
    ['İSO-01013', 'ISO-01013'],
    ['ISO–01013', 'ISO-01013'],
    ['ıso-01013', 'ISO-01013'],
  ])('%s is %s', (typed, known) => {
    expect(isSame(typed, known)).toBe(true)
  })

  it.each([
    ['ISO/01013', 'ISO-01013'],
    ['10-P-1001-A1A-1', '10-P-1001-A-11'],
    ['6"-P-1001', '6-P-1001'],
    ['SP-10', 'SP-1'],
    ['ISO-1.10', 'ISO-1.1'],
    ['L-100-1', 'L-1001'],
    ['CO2-101', 'C-02-101'],
    ['P-1001-I', 'P-1001-1'],
    ['12-I-3', '12-1-3'],
    ['ISO-1O13', 'ISO-1113'],
  ])('%s is not %s', (typed, known) => {
    expect(isSame(typed, known)).toBe(false)
  })

  // a letter is read as a digit only where a digit follows and no letter stands before it: these are not seen through
  it.each([
    ['SPO1', 'SP-01'],
    ['SPL-I', 'SPL-1'],
    ['ISO-0101O', 'ISO-01010'],
    ['U1-OI-005', 'U1-01-005'],
    ['ISO-l013', 'ISO-1013'],
  ])('%s is not taken for %s, though it may be meant', (typed, known) => {
    expect(isSame(typed, known)).toBe(false)
  })
})

describe('the next number of a site', () => {
  const pad = (n: number, width: number): string => String(n).padStart(width, '0')
  const upTo = (n: number, of: (n: number) => string): readonly string[] =>
    Array.from({ length: n }, (_v, i) => of(i + 1))
  /** 200 numbers one after the other, each added to those before it. */
  function spokenOf(known: readonly string[], next: readonly string[]): readonly string[] {
    return next.flatMap((typed, i) => {
      const answer = said(typed, ...known, ...next.slice(0, i))
      return answer === 'nothing' ? [] : [`${typed}: ${answer}`]
    })
  }
  const sites: Readonly<Record<string, (n: number) => string>> = {
    'one after the other': (n) => `ISO-${pad(n, 5)}`,
    'with a unit and an area': (n) => `${pad(10 + (n % 3), 2)}-${pad(1 + (n % 7), 2)}-${pad(n, 4)}`,
    'with sheets': (n) => `ISO-${pad(1 + Math.floor((n - 1) / 3), 5)}-${pad(1 + ((n - 1) % 3), 2)}`,
  }
  it.each(Object.entries(sites))('%s: nothing is said', (_name, of) => {
    const all = upTo(1200, of)
    expect(spokenOf(all.slice(0, 1000), all.slice(1000))).toEqual([])
  })

  it('without zeros: once where the number gets longer, and never else', () => {
    const all = upTo(1100, (n) => `ISO-${String(n)}`)
    expect(spokenOf(all.slice(0, 899), all.slice(899)).map((one) => one.split(':')[0])).toEqual([
      'ISO-1000',
    ])
  })
})

describe('what is said', () => {
  it('is at most three records, in the order they come in', () => {
    const known = ['ISO-01', 'ISO-001', 'ISO-0001', 'ISO-00001'].toSorted(byText)
    expect(numbers(doubts('ISO-1', ...known).same)).toEqual(known.slice(0, DOUBTS))
    expect(numbers(doubts('77', 'A-77', 'B-77', 'C-77', 'D-77').meant)).toEqual([
      ...['A-77', 'B-77', 'C-77'],
    ])
    expect(DOUBTS).toBe(3)
  })

  it('is one thing at a time: what is the same is not also offered for its digits', () => {
    expect(said('ISO-1013', 'ISO-01013', 'PID-1013')).toBe('same ISO-01013')
    expect(doubts('ISO-1013', 'ISO-01013', 'PID-1013')).toMatchObject({ meant: [], like: null })
    expect(doubts('1013', 'ISO-01013').like).toBeNull()
  })

  it('is nothing of the digits where one that looks like it stands near', () => {
    expect(said('PID-01013', 'ISO-01013', 'PID-01012')).toBe('nothing')
  })

  it('is nothing where there is no record yet, and nothing of an empty text', () => {
    expect(said('ISO-01013')).toBe('nothing')
    expect(said('', 'ISO-01013')).toBe('nothing')
    expect(said('  ', 'ISO-01013')).toBe('nothing')
  })

  it('offers no number without a digit for its digits', () => {
    expect(said('SPARE', 'STORE')).toBe('like STORE')
    expect(isSame('SP ARE', 'SPARE')).toBe(true)
  })

  it('shows the neighbour before, and the one after only where none is before', () => {
    expect(said('ISO-010133', 'ISO-01012', 'ISO-01014')).toBe('like ISO-01012')
    expect(said('A', 'ISO-01012', 'ISO-01014')).toBe('like ISO-01012')
  })
})

describe('what the database sorts out by', () => {
  it('keeps every number that is the same or has the same digits', () => {
    const letters = ['ISO', 'SP', 'İSO', 'O', 'I', '', 'A'] as const
    const digits = ['1', '01', '10', '0', '2', '029', '9O', 'I3', '00', 'O5'] as const
    const joints = ['-', '', ' ', '.', '–', '_'] as const
    const all = letters.flatMap((a) =>
      digits.flatMap((n) => joints.map((joint, i) => `${a}${joint}${n}${i % 2 ? '-7' : ''}`)),
    )
    const lost = all.flatMap((typed) =>
      all
        .filter((known) => /^(?:same|meant)/u.test(said(typed, known)))
        .filter((known) => {
          const [mine, theirs] = [sieveOf(typed), sieveOf(known)]
          return JSON.stringify(mine) !== JSON.stringify(theirs)
        }),
    )
    expect(lost).toEqual([])
  })

  it('is the digits two to nine, or the letters where there is no digit', () => {
    expect(sieveOf('ISO-01023')).toEqual({ digits: '23' })
    expect(sieveOf('ISO-O1')).toEqual({ digits: '' })
    expect(sieveOf('Işık_A.b')).toEqual({ letters: 'işikab' })
  })
})
