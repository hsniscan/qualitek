// Days are those of the project (decision 0019 §1): which day it is, on which one a moment falls, also where the clock is
// put forward or back.
import { describe, expect, it } from 'vitest'
import { clockAt, evaluate } from '../../src/index.ts'
import type { FieldOp } from '../../src/index.ts'

const at = (now: string, zone: string): ReturnType<typeof clockAt> => clockAt(new Date(now), zone)

describe('the day it is', () => {
  it.each([
    [
      'one minute before midnight in Türkiye',
      'Europe/Istanbul',
      '2026-12-23T20:59:59Z',
      '2026-12-23',
    ],
    [
      'midnight in Türkiye, still the day before in UTC',
      'Europe/Istanbul',
      '2026-12-23T21:00:00Z',
      '2026-12-24',
    ],
    ['the same moment in UTC', 'UTC', '2026-12-23T21:00:00Z', '2026-12-23'],
    [
      'summer in Türkiye, which keeps one time all year',
      'Europe/Istanbul',
      '2026-07-01T21:00:00Z',
      '2026-07-02',
    ],
    [
      'winter in Türkiye when it still changed',
      'Europe/Istanbul',
      '2015-01-01T21:30:00Z',
      '2015-01-01',
    ],
    ['winter in Berlin', 'Europe/Berlin', '2026-01-01T22:30:00Z', '2026-01-01'],
    ['summer in Berlin', 'Europe/Berlin', '2026-07-01T22:30:00Z', '2026-07-02'],
    [
      'the night the clock goes forward, before',
      'Europe/Berlin',
      '2026-03-28T22:59:59Z',
      '2026-03-28',
    ],
    ['its first moment', 'Europe/Berlin', '2026-03-28T23:00:00Z', '2026-03-29'],
    ['the last moment of that short day', 'Europe/Berlin', '2026-03-29T21:59:59Z', '2026-03-29'],
    [
      'the last moment of the long day in autumn',
      'Europe/Berlin',
      '2026-10-25T22:59:59Z',
      '2026-10-25',
    ],
    ['a day without a midnight', 'America/Sao_Paulo', '2018-11-04T03:00:00Z', '2018-11-04'],
    ['half an hour beside the others', 'Asia/Kolkata', '2026-12-23T18:30:00Z', '2026-12-24'],
    ['the end of the year', 'Pacific/Kiritimati', '2026-12-31T10:00:00Z', '2027-01-01'],
  ])('%s', (_name, zone, now, day) => {
    expect(at(now, zone).today).toBe(day)
    expect(at('2000-01-01T00:00:00Z', zone).dayOf(new Date(now))).toBe(day)
  })

  it('a zone nobody knows is an error, not UTC', () => {
    expect(() => at('2026-12-23T00:00:00Z', 'Europe/Nowhere')).toThrow(RangeError)
    expect(() => at('2026-12-23T00:00:00Z', '')).toThrow(RangeError)
  })
})

describe('a moment beside a day', () => {
  const decide = (moment: string, op: FieldOp, day: string, zone: string): boolean | null =>
    evaluate(
      { op, path: 'at', to: [day === 'today' ? { is: 'today' } : { is: 'fixed', value: day }] },
      { read: () => moment, clock: at('2026-12-23T21:30:00Z', zone) },
    )

  it('counts as the day it falls on in the project', () => {
    const late = '2026-12-23T21:30:00.000Z'
    expect(decide(late, 'is', '2026-12-24', 'Europe/Istanbul')).toBe(true)
    expect(decide(late, 'is', '2026-12-23', 'UTC')).toBe(true)
    expect(decide(late, 'gt', '2026-12-23', 'Europe/Istanbul')).toBe(true)
    expect(decide(late, 'gt', '2026-12-23', 'UTC')).toBe(false)
    expect(decide(late, 'lte', '2026-12-23', 'UTC')).toBe(true)
  })

  it('today is the day of the project too', () => {
    expect(decide('2026-12-23T21:00:00.000Z', 'is', 'today', 'Europe/Istanbul')).toBe(true)
    expect(decide('2026-12-23T20:59:00.000Z', 'is', 'today', 'Europe/Istanbul')).toBe(false)
    expect(decide('2026-12-23T00:00:00.000Z', 'is', 'today', 'UTC')).toBe(true)
  })

  it('turned round: a day asked about a moment', () => {
    const read = (path: string): string =>
      path === 'day' ? '2026-12-24' : '2026-12-23T21:30:00.000Z'
    const clock = at('2026-12-23T00:00:00Z', 'Europe/Istanbul')
    const c = { op: 'is', path: 'day', to: [{ is: 'field', path: 'at' }] } as const
    expect(evaluate(c, { read, clock })).toBe(true)
  })

  it('a text that only looks like a moment is a text', () => {
    const text = '2026-12-23Tx'
    expect(decide(text, 'is', text, 'UTC')).toBe(true)
    expect(decide(text, 'is', '2026-12-23', 'UTC')).toBe(false)
  })
})
