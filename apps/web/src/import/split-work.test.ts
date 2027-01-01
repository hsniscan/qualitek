import { describe, expect, it } from 'vitest'
import { SplitWork, partsOf, saysSeveral, type SplitCell } from './split-work.ts'
import type { ImportTarget } from './targets.ts'

const place = (slot: number, group: string): ImportTarget =>
  ({
    path: `keepers[${String(slot)}]`,
    rule: { type: 'link' },
    spot: { field: 'keepers', slot },
    uppers: new Set([group]),
  }) as unknown as ImportTarget
const TARGETS = [place(0, 'day'), place(1, 'night'), place(2, 'day'), place(3, 'day')]
const cell = (slot: number, text: string): SplitCell => ({
  column: { path: `keepers[${String(slot)}]` },
  cell: /\n/u.test(text) ? { kind: 'problem', code: 'several_lines' } : { kind: 'lookup', text },
  text,
})
const placed = (one: SplitCell, { path }: ImportTarget): SplitCell => ({ ...one, column: { path } })

function split(
  cells: readonly SplitCell[],
  found: readonly string[] = [],
): {
  readonly work: SplitWork
  readonly seen: ReturnType<SplitWork['collect']>
  readonly now: () => unknown
} {
  const work = new SplitWork(TARGETS, () => null)
  const row = { index: 0, cells, isFound: (path: string) => found.includes(path) }
  const seen = work.collect([row])
  const now = (): unknown =>
    work
      .spread(cells, placed)
      .map(({ column, cell: one, text }) => [
        column.path.slice(8, 9),
        one.kind === 'problem' ? one.code : text,
      ])
  return { work, seen, now }
}

describe('a cell that names several records (X27)', () => {
  it('is taken apart at every sign, and at the end of a line', () => {
    expect(partsOf('K-1 / K-2, K-3; K-4 + K-5 & K-6\nK-7')).toHaveLength(7)
    expect(split([cell(0, 'K-1\r\nK-2')]).now()).toEqual([
      ['0', 'K-1'],
      ['2', 'K-2'],
    ])
  })
  it('goes to the places of its own group that are empty in the row', () => {
    const { seen, now } = split([cell(0, 'K-1 / K-2'), cell(2, 'K-9')])
    expect(seen).toEqual({ rows: [0], isNews: true })
    expect(now()).toEqual([
      ['0', 'K-1'],
      ['3', 'K-2'],
      ['2', 'K-9'],
    ])
  })
  it('begins at its own place, and never takes one twice', () => {
    expect(split([cell(2, 'K-1 / K-2 / K-3')]).now()).toEqual([
      ['2', 'K-1'],
      ['3', 'K-2'],
      ['0', 'K-3'],
    ])
    expect(split([cell(0, 'K-1/K-2'), cell(2, 'K-3/K-4')]).now()).toEqual([
      ['0', 'K-1'],
      ['3', 'K-2'],
      ['2', 'no_room'],
    ])
  })
  it('stays whole where there is no room, and is not written', () => {
    expect(split([cell(1, 'K-1 / K-2')]).now()).toEqual([['1', 'no_room']])
  })
  it('is one number where the program has it', () => {
    const { seen, now } = split([cell(0, 'K-1/2')], ['keepers[0]'])
    expect(seen).toEqual({ rows: [], isNews: false })
    expect(now()).toEqual([['0', 'K-1/2']])
  })
  it('is one number at first where a part has no digit, and is asked about', () => {
    const { work, seen, now } = split([cell(0, 'A/014')])
    expect(seen).toEqual({ rows: [], isNews: true })
    expect(work.view()).toMatchObject([{ cells: 1, example: 'A/014', said: 'whole' }])
    expect(now()).toEqual([['0', 'A/014']])
    expect(work.say('keepers other', 'apart')).toEqual([0])
    expect(now()).toEqual([
      ['0', 'A'],
      ['2', '014'],
    ])
  })
  it('goes to one place where it says the same number twice', () => {
    expect(split([cell(0, 'K-14 / k-14')]).now()).toEqual([['0', 'K-14']])
    expect(split([cell(0, 'K-14 / K-14 / K-27')]).now()).toEqual([
      ['0', 'K-14'],
      ['2', 'K-27'],
    ])
  })
  it('is one number at first where a later part is not written like the first', () => {
    for (const text of ['K-14/15', 'K-14 / 15 / 16', '14/K-15']) {
      const { work, now } = split([cell(0, text)])
      expect(work.view()).toMatchObject([{ said: 'whole' }])
      expect(now()).toEqual([['0', text]])
      // It is still not opened as a number without a look at it.
      expect(saysSeveral('keepers[0]', text)).toBe(true)
    }
    for (const text of ['K-14 / M-27', '014 / 027', 'K-14 / k15'])
      expect(split([cell(0, text)]).work.view()).toMatchObject([{ said: 'apart' }])
  })
  it('is kept for the next file once the person has gone on', () => {
    const { work } = split([cell(0, 'K-1 / K-2')])
    expect(work.answers()).toEqual([])
    work.confirm()
    expect(work.answers()).toEqual([{ path: 'keepers', kind: 'numbers', said: 'apart' }])
  })
})
