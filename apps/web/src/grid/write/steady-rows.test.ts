import { describe, expect, it } from 'vitest'
import { askedAfter, inPlace, MOST_ROWS, newRows } from './steady-rows.ts'

const PAGE = 100
const all = Array.from({ length: 450 }, (_, i) => ({
  id: `r${String(i)}`,
  day: null as string | null,
}))

describe('a list with a filter that is being written in', () => {
  /** The server: only the rows that have no day yet. */
  const ask = (
    rows: typeof all,
    { offset, limit }: { readonly offset: number; readonly limit: number },
  ): { readonly rows: typeof all; readonly hasMore: boolean } => {
    const left = rows.filter(({ day }) => day === null)
    return { rows: left.slice(offset, offset + limit), hasMore: left.length > offset + limit }
  }

  it.each([0, 1, 50, 100])('%i rows left it: the next page has every row after them', (written) => {
    let rows = all
    let shown = ask(rows, { offset: 0, limit: PAGE }).rows
    const changed = new Set<string>()
    while (shown.length < all.length) {
      const now = shown.slice(-PAGE).slice(0, written)
      for (const { id } of now) changed.add(id)
      rows = rows.map((row) => (changed.has(row.id) ? { ...row, day: '2026-12-24' } : row))
      const first = askedAfter(shown.length, changed.size)
      // too many: the list is read again first
      if (first === null) {
        expect(changed.size).toBeGreaterThan(MOST_ROWS)
        return
      }
      const known = new Set(shown.map(({ id }) => id))
      let found: typeof all = []
      let next: number | null = first.offset
      while (next !== null) {
        const answer = ask(rows, { offset: next, limit: first.limit })
        const page: ReturnType<typeof newRows<(typeof all)[number]>> = newRows(
          answer,
          next,
          known,
          PAGE - found.length,
        )
        found = [...found, ...page.rows]
        next = page.next
      }
      expect(found.length).toBeGreaterThan(0)
      shown = [...shown, ...found]
      expect(shown.map(({ id }) => id)).toEqual(all.slice(0, shown.length).map(({ id }) => id))
    }
  })

  it('rows that are read again keep their places and say that the list has moved', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id, n: 1 })) as [Row, Row, Row]
    interface Row {
      readonly id: string
      readonly n: number
    }
    expect(inPlace([a, b, c], [{ ...b, n: 2 }, a, c])).toEqual({
      ...{ rows: [a, { ...b, n: 2 }, c], isMoved: true },
    })
    expect(inPlace([a, b], [a, { ...b, n: 2 }]).isMoved).toBe(false)
    expect(inPlace([a, b], [a])).toEqual({ rows: [a, b], isMoved: true })
  })
})
