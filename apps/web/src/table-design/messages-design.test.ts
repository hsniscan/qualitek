import { describe, expect, it } from 'vitest'
import { designEn, designTr } from './messages-design.ts'

const paramsOf = (text: string): readonly string[] =>
  [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? '').toSorted()

describe('the texts of "Tabloyu düzenle"', () => {
  it('say the same in both languages, with the same names in them', () => {
    expect(Object.keys(designEn)).toEqual(Object.keys(designTr))
    for (const key of Object.keys(designTr) as (keyof typeof designTr)[]) {
      expect(paramsOf(designEn[key]), key).toEqual(paramsOf(designTr[key]))
      expect(designEn[key], key).not.toBe('')
    }
  })

  it('say on the last button that it is for everybody', () => {
    const KEYS = [
      ...(['agree', 'name_agree', 'archive_agree', 'restore_agree', 'layout_agree'] as const),
      ...(['hide_all', 'show_all'] as const),
    ]
    for (const key of KEYS) {
      expect(designTr[key]).toContain('Herkes için')
      expect(designEn[key]).toContain('everybody')
    }
  })

  it('speak of the table, and not of roles as the general texts of the same codes do', () => {
    const own = ['keeps_changing', 'outdated', 'not_latest', 'busy'] as const
    for (const key of own) expect(designTr[key], key).not.toMatch(/rol/i)
  })
})
