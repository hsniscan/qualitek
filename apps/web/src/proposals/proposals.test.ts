import { expect, it } from 'vitest'
import {
  ALL,
  chosenByBox,
  contested,
  groupsWithin,
  NO_NAMES,
  NOBODY,
  partsOf,
  usableFilter,
  withChoice,
} from './proposals.ts'
import { groupOf, NAMES, NORTH, SOUTH, waits } from './test-proposals.ts'

// What of the values that wait can be chosen, and how they are sent (decision 0034 §7).

const ids = (rows: readonly { readonly id: string }[]): readonly string[] =>
  rows.map(({ id }) => id)

it('of two values for one place no box chooses either, and the person has one of them at most', () => {
  const [a, b, c] = [waits('a', 'r1'), waits('b', 'r1', { party: SOUTH }), waits('c', 'r2')]
  const spots = contested([a, b, c, a], NAMES)
  expect([...spots.values()].map(ids)).toEqual([['a', 'b']])
  expect(ids(chosenByBox([a, b, c], spots, NAMES))).toEqual(['c'])
  const first = withChoice(new Set(['c']), a, true, spots)
  expect([...first]).toEqual(['c', 'a'])
  expect([...withChoice(first, b, true, spots)]).toEqual(['c', 'b'])
  expect([...withChoice(first, a, false, spots)]).toEqual(['c'])
})

it('what cannot be accepted stands in nobody’s way, and no box chooses it', () => {
  const [changed, lost, closed] = [
    waits('a', 'r1', { isChanged: true }),
    waits('b', 'r2', { isUnreadable: true }),
    waits('c', 'r3', { canDecide: false }),
  ]
  const good = waits('d', 'r1', { party: SOUTH })
  const spots = contested([changed, lost, closed, good], NAMES)
  expect(spots.size).toBe(0)
  expect(ids(chosenByBox([changed, lost, closed, good], spots, NAMES))).toEqual(['d'])
})

it('nobody says yes to what has no name: neither the field nor the option', () => {
  const rows = [
    waits('a', 'r1', { path: 'mystery' }),
    waits('b', 'r2', { path: 'rt.result', value: 'gone' }),
    waits('c', 'r3', { path: 'rt.result', value: 'acc' }),
    // that the place be emptied
    waits('d', 'r4', { path: 'rt.result', value: null }),
  ]
  expect(ids(chosenByBox(rows, new Map(), NAMES))).toEqual(['c', 'd'])
  expect(ids(chosenByBox(rows, new Map(), NO_NAMES))).toEqual([])
})

it('is only warned of what else was changed: that can be accepted', () => {
  expect(chosenByBox([waits('a', 'r1', { isOvertaken: true })], new Map(), NAMES)).toHaveLength(1)
})

it('sends the values of one record together, and no more than the server takes', () => {
  const rows = ['r1', 'r2', 'r1', 'r3', 'r3'].map((record, n) => waits(String(n), record))
  expect(partsOf(rows)).toEqual([['0', '2', '1', '3', '4']])
  expect(partsOf(rows, { values: 9, records: 2 })).toEqual([
    ['0', '2', '1'],
    ['3', '4'],
  ])
  expect(partsOf(rows, { values: 3, records: 9 })).toEqual([
    ['0', '2', '1'],
    ['3', '4'],
  ])
  expect(partsOf([])).toEqual([])
})

it('filters by company and by field, and drops a filter nothing waits for any more', () => {
  const groups = [
    groupOf('a', [waits('a', 'r1')]),
    groupOf('b', [waits('b', 'r1', { party: SOUTH, path: 'day' })]),
    groupOf('c', [waits('c', 'r1', { party: null })]),
  ]
  const within = (party: string | null, path: string | null): readonly string[] =>
    groupsWithin(groups, { party, path }).map(({ like }) => like)
  expect(within(NORTH.id, null)).toEqual(['a'])
  expect(within(NOBODY, null)).toEqual(['c'])
  expect(within(null, 'note')).toEqual(['a', 'c'])
  expect(usableFilter(groups, { party: SOUTH.id, path: 'note' })).toEqual({
    ...{ party: SOUTH.id, path: null },
  })
  expect(usableFilter(groups, { party: 'gone', path: 'note' })).toEqual(ALL)
})
