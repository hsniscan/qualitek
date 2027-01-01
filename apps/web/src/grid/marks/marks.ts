import type { Translate } from '../../messages.ts'
import { labelText } from '../../ui/show.ts'
import type { CellContext } from '../cell-value.ts'
import type { Doubt, GridRow } from '../types.ts'
import type { CellSpot } from '../write/cell-spot.ts'

// What an upload has left on a record that is to be looked at (decision 0034, sections 4a and 4c): a text that does not
// fit its field stands where a value would (red), and a value that fits may still be doubtful (yellow). The server says
// both with the row, by the path a column has; what a rule says of its value comes with the table or the card.

/** What a row carries of them. */
export type Marked = Pick<GridRow, 'texts' | 'doubts' | 'approved'>

/** `undefined`: nothing of that name is known, or none this person sees: the two are one answer. */
export type Misfit = 'undefined' | 'unfit'

/** The day of something done is still to come: the one rule no definition writes. */
const AHEAD = '$ahead'

export const misfitOf = (type: string): Misfit => (type === 'link' ? 'undefined' : 'unfit')

/** The text that stands at the path instead of a value. */
export const textAt = ({ texts }: Marked, path: string): string | undefined =>
  texts !== undefined && Object.hasOwn(texts, path) ? texts[path] : undefined

/** The path of a cell, as the server writes it beside a text: 'day', 'crew[1]', 'left.grade'. */
export function pathOf({ field, item, slot }: CellSpot): string {
  if (item !== undefined) return `${item}.${field.slice(field.indexOf('.') + 1)}`
  return slot === undefined ? field : `${field}[${String(slot)}]`
}

/** Somebody has said that the day there is right although it is still to come. */
export const isAheadRight = ({ approved = [] }: Marked, spot: CellSpot): boolean =>
  approved.some(({ path, rule }) => rule === AHEAD && path === pathOf(spot))

const isMarked = ({ texts, doubts, approved }: Marked): boolean =>
  texts !== undefined || doubts !== undefined || approved !== undefined

/** The row with the marks in some of its places taken from a newer one of the same record. */
export function marksFrom(row: Marked, newer: Marked, paths: readonly string[]): Marked {
  if (!isMarked(row) && !isMarked(newer)) return {}
  const told = new Set(paths)
  const texts = [
    ...Object.entries(row.texts ?? {}).filter(([path]) => !told.has(path)),
    ...Object.entries(newer.texts ?? {}).filter(([path]) => told.has(path)),
  ]
  const both = (of: 'doubts' | 'approved'): Marked['doubts'] => {
    const all = [
      ...(row[of] ?? []).filter(({ path }) => !told.has(path)),
      ...(newer[of] ?? []).filter(({ path }) => told.has(path)),
    ]
    return all.length === 0 ? undefined : all
  }
  return {
    texts: texts.length === 0 ? undefined : Object.fromEntries(texts),
    ...{ doubts: both('doubts'), approved: both('approved') },
  }
}

/** Something else was typed there, and is on its way: the text goes with it, and the rules are asked anew. */
export const marksWithout = (row: Marked, paths: readonly string[]): Marked =>
  marksFrom(row, {}, paths)

const TOLD = {
  undefined: { whole: 'mark_undefined', after: 'mark_undefined_after', why: 'mark_undefined_why' },
  unfit: { whole: 'mark_unfit', after: 'mark_unfit_after', why: 'mark_unfit_why' },
} as const

/** "Tanımsız ya da size açık değil: WPS-09". */
export const misfitTitle = (t: Translate, misfit: Misfit, text: string): string =>
  t(TOLD[misfit].whole, { text })
/** The same behind the text: "WPS-09 (tanımsız ya da size açık değil)". */
export const misfitAfter = (t: Translate, misfit: Misfit, text = ''): string =>
  t(TOLD[misfit].after, { text })

/** The reason by itself: "Tanımsız ya da size açık değil". */
export const misfitWhy = (t: Translate, misfit: Misfit): string => t(TOLD[misfit].why)

/** What the rule says of it; empty: nothing. */
export const reasonText = (
  { rule }: Pick<Doubt, 'rule'>,
  { t, locale, doubts: words = {} }: Pick<CellContext, 't' | 'locale' | 'doubts'>,
): string => (rule === AHEAD ? t('mark_ahead') : labelText(words[rule] ?? {}, locale, ''))

/** What is doubtful of the value at the path, in the words of the rules; null: nothing. */
export function doubtText(
  { doubts }: Marked,
  path: string,
  { t, locale, doubts: words = {} }: CellContext,
): string | null {
  const own = doubts?.filter((one) => one.path === path) ?? []
  if (own.length === 0) return null
  const said = own.map((one) => reasonText(one, { t, locale, doubts: words }))
  const reasons = [...new Set(said)].filter((one) => one !== '')
  return reasons.length === 0 ? t('mark_check') : t('mark_doubt', { reason: reasons.join(' ') })
}
