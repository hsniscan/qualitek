import { describe, expect, it } from 'vitest'
import { endsLook, type EndsLook } from './ends-look.ts'
import type { RowLook } from './fitting.ts'

/** Filters of 100 each beside a search that gives way by 80; in a row of their own there is always room. */
const row =
  (filters: number, search = 80) =>
  ({ width, least }: Pick<EndsLook, 'width' | 'least'>): { inRow: number[]; look: RowLook } => {
    const n = Math.min(filters, Math.floor(width / 100))
    const look = n * 100 <= least ? 'whole' : n * 100 - search <= least ? 'tight' : 'wrapped'
    return {
      inRow: Array.from({ length: n }, (_, at) => at),
      look: n === 0 && filters > 0 ? 'wrapped' : look,
    }
  }
/** Both buttons with an icon take 50 less with it; the filters are chosen as if there were 150 more. */
const ends = (words: number): { chosenFor: number; beside: number[]; closest: number } => ({
  ...{ chosenFor: words + 150, beside: [words, words + 50, words + 100] },
  closest: words + 100,
})
const look = (words: number, filters: number, search?: number): EndsLook =>
  endsLook(ends(words), row(filters, search), 120)

describe('the buttons at the end of the bar', () => {
  it('keep their words where all has room, and where there is no filter', () => {
    expect(look(600, 4)).toEqual({ width: 750, least: 600, icons: 0 })
    expect(look(120, 0).icons).toBe(0)
  })

  it('give up one word after the other before the search gives way', () => {
    expect(look(350, 4)).toMatchObject({ least: 400, icons: 1 })
    expect(look(300, 4)).toMatchObject({ least: 400, icons: 2 })
    // 4 filters stand there, and the search is narrower for the last of them
    expect(look(260, 6)).toEqual({ width: 410, least: 360, icons: 2 })
  })

  it('never take a filter: where not even that is enough, the filters have a row of their own', () => {
    for (let words = 0; words < 700; words += 10) {
      const { width, least } = look(words, 6, 20)
      expect(width, String(words)).toBe(words + 150)
      expect(row(6)({ width, least }).inRow).toHaveLength(Math.min(6, Math.floor(width / 100)))
    }
    // and the words are there again
    expect(look(260, 6, 0)).toMatchObject({ least: 260, icons: 0 })
  })

  it('give them up in that row too where the search would not have room beside them', () => {
    expect(look(60, 6, 0)).toMatchObject({ least: 160, icons: 2 })
    expect(look(80, 6, 0)).toMatchObject({ least: 130, icons: 1 })
    // nor would it beside the icons: it has a line of its own either way
    expect(look(-20, 6, 0).icons).toBe(0)
  })

  it('go on to the next one where three have an icon, and pass over one that is not there', () => {
    const three = (words: number): EndsLook =>
      endsLook(
        {
          chosenFor: words + 200,
          beside: [words, words + 50, words + 100, words + 150],
          closest: 0,
        },
        row(4),
        120,
      )
    expect([400, 350, 300, 250].map((words) => three(words).icons)).toEqual([0, 1, 2, 3])
    const without = { chosenFor: 450, beside: [300, 300, 350, 400], closest: 0 }
    expect(endsLook(without, row(4), 120)).toMatchObject({ least: 400, icons: 3 })
    expect(endsLook(without, row(3), 120)).toMatchObject({ least: 300, icons: 0 })
  })

  it('stand closer together at last, where that keeps the filters in the one row', () => {
    const closer = (words: number, search = 0): EndsLook =>
      endsLook({ ...ends(words), closest: words + 150 }, row(4, search), 120)
    expect(closer(250)).toEqual({ width: 400, least: 400, icons: 2, isClose: true })
    // not where the search can give way instead, nor where it is of no use
    expect(closer(250, 80).isClose).toBeUndefined()
    expect(endsLook({ ...ends(200), chosenFor: 450, closest: 350 }, row(4, 0), 120)).toEqual({
      width: 450,
      least: 200,
      icons: 0,
    })
  })

  it('that are not there, or not laid out yet, change nothing', () => {
    expect(
      endsLook({ chosenFor: 300, beside: [300, 300, 300, 300], closest: 300 }, row(6), 120).icons,
    ).toBe(0)
    expect(
      endsLook(
        { chosenFor: 0, beside: [0, 0, 0, 0], closest: 0 },
        () => ({ inRow: [], look: 'whole' }),
        120,
      ),
    ).toEqual({ width: 0, least: 0, icons: 0 })
  })
})
