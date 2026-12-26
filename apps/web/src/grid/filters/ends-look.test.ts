import { describe, expect, it } from 'vitest'
import { endsLook, type EndsLook } from './ends-look.ts'
import type { RowLook } from './fitting.ts'

/** Filters of 100 each beside a search that gives way by 80; in a row of their own there is always room. */
const row =
  (filters: number, search = 80) =>
  ({ width, least }: Pick<EndsLook, 'width' | 'least'>): { inRow: number[]; look: RowLook } => {
    const n = Math.min(filters, Math.floor(width / 100))
    const look = n * 100 <= least ? 'whole' : n * 100 - search <= least ? 'tight' : 'wrapped'
    return { inRow: Array.from({ length: n }, (_, at) => at), look: n === 0 ? 'wrapped' : look }
  }
/** The button takes 100 with its word and 50 with its icon. */
const ends = (without: number): { beside: number; withIcon: number; without: number } => ({
  ...{ beside: without - 100, withIcon: without - 50, without },
})

describe('the button at the end of the bar', () => {
  it('keeps its word where no filter goes for it, and where there is none', () => {
    expect(endsLook(ends(700), row(4))).toEqual({ width: 600, least: 600, isShort: false })
    expect(endsLook(ends(120), row(0)).isShort).toBe(false)
  })

  it('has its icon where one would go: then there are as many as without the button', () => {
    const { width, least, isShort } = endsLook(ends(410), row(6))
    expect([isShort, least, row(6)({ width, least }).inRow.length]).toEqual([true, 360, 4])
  })

  it('and where the search cannot give way, as many as there is room for beside the icon', () => {
    // three with the word, four with the icon, five without the button
    const at = { beside: 390, withIcon: 440, without: 500 }
    expect(endsLook(at, row(6, 0))).toEqual({ width: 440, least: 440, isShort: true })
    // the icon alone wins nothing
    expect(endsLook({ ...at, withIcon: 395 }, row(6, 0)).isShort).toBe(false)
  })

  it('and where the filters would have to leave the row for the word', () => {
    expect(endsLook(ends(180), row(6)).isShort).toBe(true)
  })

  it('that is not there, or has no icon, changes nothing', () => {
    expect(endsLook({ beside: 300, withIcon: 300, without: 300 }, row(6)).isShort).toBe(false)
  })
})
