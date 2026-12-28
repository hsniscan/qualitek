// Which fields say nothing on a record (decision 0032 §2, K3): worked out from what the person is given of it.
import { describe, expect, it } from 'vitest'
import type { FixtureOp } from '@qualitek/definition/testing'
import { readerOf } from '../../src/cards/fields.ts'
import { pastConditions, unmetOn } from '../../src/cards/unmet.ts'
import { clockAt } from '../../src/records/model/clock.ts'
import { change } from '../support.ts'
import { named } from '../view-fixture.ts'
import { accessTo, CARDS, hidingFields } from './card-fixture.ts'

const CLOCK = clockAt(new Date('2026-12-28T09:00:00Z'), 'Europe/Istanbul')
const field = (at: readonly string[], type: string, when: object): FixtureOp => ({
  at: ['record_types', 'asset', ...at],
  set: { type, label: named(at.at(-1) ?? ''), visible_when: when },
})
/** `asked`: a text shown under the condition. */
const under = (when: object, ...more: FixtureOp[]): ReturnType<typeof unmet> =>
  unmet(field(['fields', 'asked'], 'text', when), ...more)
function unmet(...ops: FixtureOp[]): (values: object) => readonly string[] {
  const reader = readerOf(accessTo(change(CARDS, ...ops)), 'asset')
  if (reader === null) throw new Error('the reader reads it')
  return (values) => unmetOn(reader, { shade: 'sad', reason: null, ...values }, CLOCK)
}
const cell = (...ids: string[]): object => ({ items: ids.map((id) => ({ id })), hasHidden: false })

describe('a field under a condition', () => {
  it('is named only where it does not hold', () => {
    const asked = unmet()
    expect(asked({})).toEqual([])
    expect(asked({ shade: 'glad' })).toEqual(['reason'])
    expect(asked({ shade: null, reason: 'left from before' })).toEqual(['reason'])
  })

  it.each([
    [{ field: 'mass', gt: 5 }, { mass: 6 }, { mass: 5 }],
    [{ field: 'mass', is: null }, { mass: null }, { mass: 1 }],
    [{ field: 'day', lt: 'today' }, { day: '2026-12-27' }, { day: '2026-12-28' }],
    [
      { field: 'keeper', is: 'p1' },
      { keeper: { id: 'p1', name: 'P' } },
      { keeper: { id: 'p2', name: 'Q' } },
    ],
    [{ field: 'job', is_not: null }, { job: cell('j1') }, { job: cell() }],
    [{ field: 'job', is: 'j1' }, { job: cell('j1') }, { job: cell('j2') }],
    [
      { field: 'mass', gt: 'this.other' },
      { mass: 2, other: 1 },
      { mass: 1, other: 2 },
    ],
    [
      { field: 'job.note', is: 'x' },
      { job: { items: [{ id: 'j', values: { note: 'x' } }], hasHidden: false } },
      { job: { items: [{ id: 'j', values: { note: 'y' } }], hasHidden: false } },
    ],
    [
      { field: 's1.grade', is: 'A' },
      { ends: { s1: { grade: 'A' } } },
      { ends: { s1: { grade: null } } },
    ],
    [{ not: { field: 'mass', is: 1 } }, { mass: 2 }, { mass: 1 }],
  ])('%j', (when, held, failed) => {
    const other: FixtureOp = {
      at: ['record_types', 'asset', 'fields', 'other'],
      set: { type: 'number', label: named('other') },
    }
    const asked = under(when, other)
    expect([asked({ asked: null, ...held }), asked({ asked: null, ...failed })]).toEqual([
      [],
      ['asked'],
    ])
  })

  it.each([
    ['the field is closed', { field: 'mass', is: null }, {}],
    ['the field is closed, and the other way round', { field: 'mass', is_not: null }, {}],
    [
      'a linked record is not seen',
      { field: 'job', is: null },
      { job: { items: [], hasHidden: true } },
    ],
    [
      'the field past a link is closed',
      { field: 'job.note', is: null },
      { job: { items: [{ id: 'j', values: {} }], hasHidden: false } },
    ],
    ['whose name is not told', { field: 'keeper', is_not: 'p1' }, { keeper: { other: true } }],
    ['it waits for a part of the program', { field: 'total', is: null }, { total: null }],
  ])('does not hold when what it leans on is not known: %s', (_, when, values) => {
    expect(under(when)({ asked: null, ...values })).toEqual(['asked'])
  })

  it('holds by what is known when that is enough', () => {
    const asked = under({
      any: [
        { field: 'shade', is: 'sad' },
        { field: 'mass', is: 1 },
      ],
    })
    expect(asked({ asked: null })).toEqual([])
  })

  it('that is closed itself, to the person or on this record, is not named', () => {
    expect(unmet(hidingFields({ asset: ['reason'] }))({ shade: 'glad' })).toEqual([])
    const reader = readerOf(accessTo(CARDS), 'asset')
    expect(reader && unmetOn(reader, { shade: 'glad' }, CLOCK)).toEqual([])
  })

  it('in a group is asked item by item, inside a link and a table once', () => {
    const asked = unmet(
      field(['field_groups', 'ends', 'fields', 'why'], 'text', { field: 'grade', is: 'bad' }),
      field(['fields', 'helpers', 'through', 'late'], 'text', { field: 'shade', is: 'glad' }),
      field(['fields', 'log', 'columns', 'more'], 'text', { field: 'shade', is: 'glad' }),
    )
    const ends = { s1: { grade: 'bad', why: null }, s2: { grade: 'good', why: null } }
    const found = asked({ ends, helpers: cell(), log: [] })
    expect(found.toSorted()).toEqual(['helpers.late', 'log.more', 's2.why'])
  })

  it('names what is to be read past a link', () => {
    const reader = readerOf(
      accessTo(change(CARDS, field(['fields', 'asked'], 'text', { field: 'job.note', is: 'x' }))),
      'asset',
    )
    expect(reader && pastConditions(reader)).toEqual(['job.note'])
  })
})
