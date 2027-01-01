import { written, type Heading } from '../grid/paste/headings.ts'
import type { MappingDocument } from '../api/imports-schema.ts'
import type { ImportMapping } from './mapping.ts'
import type { ImportTarget } from './targets.ts'

// By what a column of a file is known again in the next one (decision 0034 §6): its heading with the one over it. Where
// the file has that more than once, or several columns of the table may be meant by it, also the nearest headings
// beside it that say by themselves what they are, how far away they are, and the text over a heading of one row.

export type SavedColumn = MappingDocument['columns'][number]
export type Identity = Pick<
  SavedColumn,
  'group' | 'name' | 'nth' | 'left' | 'left_gap' | 'right' | 'right_gap'
> & {
  /** The heading with the one over it (`pairOf`). */
  readonly pair: string
  /** Its name says not which column of the table it is. */
  readonly isVague: boolean
}

/** Empty: the column has no heading. */
export const pairOf = (group: string, name: string): string =>
  written(name) === '' ? '' : JSON.stringify([written(group), written(name)])
/** Over a heading of one row the `group` is what stood there, and no part of the heading. */
export const pairIn = (
  { header_rows: rows }: Pick<MappingDocument, 'header_rows'>,
  { group, name }: Pick<SavedColumn, 'group' | 'name'>,
): string => pairOf(rows === 2 ? group : '', name)

export interface FileHeading extends Heading {
  /** Of a heading of one row: what stands over it. */
  readonly over: string
  readonly isVague: boolean
}

/**
 * `pathOf`: where the column went. A heading the table does not know is as vague as the name of the column the person
 * has chosen for it.
 */
export function fileHeadings(
  { headings, over, fits }: Pick<ImportMapping, 'headings' | 'over' | 'fits'>,
  targets: readonly ImportTarget[],
  pathOf: (at: number) => string | null,
): readonly FileHeading[] {
  const labels = targets.flatMap(({ path, label }) =>
    [...new Set(Object.values(label).map(written))].map((text) => ({ path, text })),
  )
  const shared = new Set(
    [...Map.groupBy(labels, ({ text }) => text).values()].flatMap((all) =>
      all.length > 1 ? all.map(({ path }) => path) : [],
    ),
  )
  return headings.map((heading, at) => ({
    ...heading,
    over: over[at] ?? '',
    isVague: fits[at] === 'several' || (fits[at] === 'none' && shared.has(pathOf(at) ?? '')),
  }))
}

export function identitiesOf(headings: readonly FileHeading[]): readonly Identity[] {
  const pairs = headings.map(({ name, above }) => pairOf(above, name))
  const count = Map.groupBy(pairs, (pair) => pair)
  const isOnce = (pair: string): boolean => pair !== '' && count.get(pair)?.length === 1
  const passed = new Map<string, number>()
  return headings.map(({ name, above, over, isVague }, at) => {
    const pair = pairs[at] ?? ''
    const nth = passed.get(pair) ?? 0
    passed.set(pair, nth + 1)
    const own = { pair, isVague, group: above, name, nth }
    if (pair === '' || (isOnce(pair) && !isVague))
      return { ...own, left: null, left_gap: null, right: null, right_gap: null }
    // The same name under another upper heading: these tell them apart, and only what is under its own stands beside it.
    const isGrouped =
      isOnce(pair) &&
      headings.some(
        (one) => written(one.name) === written(name) && written(one.above) !== written(above),
      )
    const isBeside = (one: string, i: number): boolean =>
      isOnce(one) &&
      headings[i]?.isVague === false &&
      (!isGrouped || written(headings[i].above) === written(above))
    const left = pairs.findLastIndex((one, i) => i < at && isBeside(one, i))
    const right = pairs.findIndex((one, i) => i > at && isBeside(one, i))
    return {
      ...{ ...own, group: above === '' ? over : above },
      ...{ left: pairs[left] ?? null, left_gap: left === -1 ? null : at - left },
      ...{ right: pairs[right] ?? null, right_gap: right === -1 ? null : right - at },
    }
  })
}

/** The same for the same headings in any order; null: there is none. */
export async function headerHash(headings: readonly Heading[]): Promise<string | null> {
  const pairs = headings.map(({ name, above }) => pairOf(above, name)).filter((one) => one !== '')
  if (pairs.length === 0) return null
  const bytes = new TextEncoder().encode(JSON.stringify(pairs.toSorted()))
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

type Beside = Pick<SavedColumn, 'group' | 'left' | 'left_gap' | 'right' | 'right_gap'>
/** Without the numbers of what stands over it: a date or a revision there is another one every week. */
export const spotOf = ({ group, left, left_gap, right, right_gap }: Beside): string =>
  JSON.stringify([written(group).replace(/\p{Nd}+/gu, ''), left, left_gap, right, right_gap])

/**
 * A heading is gone and one came that was not there: whatever does not say by itself what it is may be about that one
 * now, also where a column between the two is still the same (RT request, rate, date -> UT request, rate, date).
 */
export function isExchanged(
  old: ReadonlyMap<string, readonly SavedColumn[]>,
  now: readonly Identity[],
): boolean {
  const own = new Set(now.map(({ pair }) => pair))
  return (
    [...old.keys()].some((pair) => pair !== '' && !own.has(pair)) &&
    [...own].some((pair) => pair !== '' && !old.has(pair))
  )
}

const wordsIn = (text: string): string =>
  ` ${(written(text).match(/[\p{L}\p{Nd}]+/gu) ?? []).join(' ')} `
/**
 * What the table calls a group of columns whose names it has more than once: what stands over them ("RT" over "Report"),
 * and what stands before such a name in another column ("VT" of "VT result").
 */
export function signsOf(targets: readonly ImportTarget[]): ReadonlySet<string> {
  const labelsOf = ({ label }: ImportTarget): readonly string[] => [
    ...new Set(Object.values(label).map(written)),
  ]
  const shared = new Set(
    [...Map.groupBy(targets.flatMap(labelsOf), (text) => text)].flatMap(([text, all]) =>
      text !== '' && all.length > 1 ? [text] : [],
    ),
  )
  const signs = targets.flatMap((target) => {
    const names = [...Object.values(target.name), ...Object.values(target.ownName)].map(written)
    const before = names.flatMap((name) =>
      [...shared].flatMap((end) => {
        const start = name.slice(0, -end.length - 1)
        return name.endsWith(` ${end}`) && !shared.has(start) ? [start] : []
      }),
    )
    return [...(labelsOf(target).some((text) => shared.has(text)) ? target.uppers : []), ...before]
  })
  return wordsOf(signs)
}
/** "MT/PT" is either. */
const wordsOf = (signs: readonly string[]): ReadonlySet<string> =>
  new Set(
    signs
      .flatMap((sign) => [sign, ...sign.split('/')])
      .map(wordsIn)
      .filter((words) => words.trim() !== ''),
  )
/** What the group of one column of the table is called. */
export const signsOfPath =
  (targets: readonly ImportTarget[]) =>
  (path: string | null): ReadonlySet<string> =>
    wordsOf([...(targets.find((target) => target.path === path)?.uppers ?? [])])
/** The heading, or the one over it, says itself which group it is of. */
export const isSigned = (
  signs: ReadonlySet<string>,
  { name, group }: Pick<Identity, 'name' | 'group'>,
): boolean =>
  [name, group].map(wordsIn).some((words) => [...signs].some((sign) => words.includes(sign)))

/**
 * The headings that come more than once, in this file or in the one before, and are asked about: none where each is
 * surely the one it was, and else all of them. What stands between the same two headings as another of its name is
 * asked about every time: two blocks that change places leave the heading as it was, to the byte. For the same reason so
 * is a name of which one or more do not say, themselves or over them, which group they are of (`isSigned`), unless each
 * of them has on the same side a heading that says the group it went to ("RT Request | Date | UT Request | Date").
 */
export function repeatsToAsk(
  old: ReadonlyMap<string, readonly SavedColumn[]>,
  now: readonly Identity[],
  signs: ReadonlySet<string>,
  signsAt: (path: string | null) => ReadonlySet<string>,
): ReadonlySet<string> {
  const own = Map.groupBy(now, ({ pair }) => pair)
  const repeated = new Set(
    [...old, ...own].flatMap(([pair, all]) => (pair !== '' && all.length > 1 ? [pair] : [])),
  )
  const isSure = (pair: string): boolean => {
    const [was, is] = [old.get(pair) ?? [], own.get(pair) ?? []]
    const between = new Set(is.map(({ left, right }) => JSON.stringify([left, right])))
    const spots = (all: readonly Beside[]): string => JSON.stringify(all.map(spotOf).toSorted())
    return (
      between.size === is.length &&
      spots(was) === spots(is) &&
      was.every(({ origin }) => origin !== 'suggested')
    )
  }
  if (isExchanged(old, now) || ![...repeated].every(isSure)) return repeated
  // What is beside them is as it was. It has to say the group they went to: "RT Film no" may stand before those of UT. Any group
  // will do for a column that is not written.
  const isSaidBeside = (was: readonly SavedColumn[], side: 'left' | 'right'): boolean =>
    was.every(({ path, [side]: beside }) =>
      isSigned(path === null ? signs : signsAt(path), { name: beside ?? '', group: '' }),
    )
  const isPlain = (pair: string): boolean => {
    const was = old.get(pair) ?? []
    return !(
      own.get(pair)?.every((one) => isSigned(signs, one)) === true ||
      isSaidBeside(was, 'left') ||
      isSaidBeside(was, 'right')
    )
  }
  return new Set([...repeated].filter(isPlain))
}
