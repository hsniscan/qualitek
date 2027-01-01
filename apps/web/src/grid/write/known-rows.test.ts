import { describe, expect, it } from 'vitest'
import { asNewest, inTables, withOwn, withRow, type KnownRow } from './known-rows.ts'
import { SPOTS } from './test-writes.ts'

// The rows of one record in several tables (decision 0024, section 4).

const row = (view: string, version: number, size: string, asked = 0): KnownRow => ({
  ...{ id: 'r1', key: null, closed: [], values: { size } },
  ...{ view, version, asked },
})
const tables = new Map(['a', 'b', 'c'].map((view) => [view, { spots: [SPOTS.size] }]))

describe('the rows of a record', () => {
  it('of three tables the newest says what stands there, in whatever order they were read', () => {
    for (const read of [
      [row('b', 2, 'older'), row('c', 3, 'newest')],
      [row('c', 2, 'older'), row('b', 3, 'newest')],
    ]) {
      const rows = read.reduce(withRow, new Map())
      expect(asNewest(rows, row('a', 1, 'oldest'), tables).values).toEqual({ size: 'newest' })
    }
  })

  it('the marks of a cell are those of the newest, and the other cells keep theirs', () => {
    const read = row('a', 1, '')
    const doubts = [{ path: 'size', rule: 'r' }]
    const marked = { ...read, texts: { size: 'left', note: 'other' }, doubts }
    const written = { row: row('b', 2, 'corrected'), over: 1, turn: 1, end: 2 }
    const known = withRow(withRow(new Map(), marked), row('b', 1, ''))
    const corrected = { texts: { note: 'other' }, doubts: undefined }
    const [own] = [...inTables(known, written, tables).values()]
    expect(own).toMatchObject({ ...corrected, values: { size: 'corrected' } })
    // Also of a list that was read before it.
    const since = withRow(new Map(), written.row)
    expect(asNewest(since, marked, tables)).toMatchObject(corrected)
    const back = withRow(new Map(), { ...row('b', 3, ''), texts: { size: 'left again' } })
    expect(asNewest(back, marked, tables).texts).toEqual({ size: 'left again', note: 'other' })
  })

  it('the rights changed: of the own write nothing is kept that an upload had left', () => {
    const left = {
      ...row('a', 2, 'S'),
      texts: { note: 'left' },
      doubts: [{ path: 'x', rule: 'r' }],
    }
    const [own] = [...withOwn(new Map(), left, [SPOTS.size]).values()]
    expect([own?.texts, own?.doubts]).toEqual([undefined, undefined])
  })

  it('one that has the version of the answer already stays as it was read', () => {
    const rows = withRow(new Map(), row('b', 2, 'read since', 5))
    const written = { row: row('a', 2, 'as answered'), over: 1, turn: 1, end: 6 }
    expect([...inTables(rows, written, tables).values()]).toEqual([...rows.values()])
  })

  it('the rights changed: of the own write the name of a linked record is not kept', () => {
    const link = { field: 'welder', link: true } as const
    const values = { size: 'S', welder: { id: 'w1', key: 'Name of a record' } }
    const rows = withOwn(new Map(), { ...row('a', 2, ''), values }, [SPOTS.size, link])
    expect([...rows.values()].map((one) => one.values)).toEqual([{ size: 'S' }])
  })
})
