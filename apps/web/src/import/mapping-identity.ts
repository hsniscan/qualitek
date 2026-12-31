import { written, type Heading } from '../grid/paste/headings.ts'
import type { MappingDocument } from '../api/imports-schema.ts'

// By what a column of a file is known again in the next one (decision 0034 §6): its heading with the one over it, and
// where the file has that more than once, the nearest headings beside it that it has once, and how far away they are.

export type SavedColumn = MappingDocument['columns'][number]
export type Identity = Pick<
  SavedColumn,
  'group' | 'name' | 'nth' | 'left' | 'left_gap' | 'right' | 'right_gap'
>

/** Empty: the column has no heading. */
export const pairOf = (group: string, name: string): string =>
  written(name) === '' ? '' : JSON.stringify([written(group), written(name)])

export function identitiesOf(headings: readonly Heading[]): readonly Identity[] {
  const pairs = headings.map(({ name, above }) => pairOf(above, name))
  const count = Map.groupBy(pairs, (pair) => pair)
  const isOnce = (pair: string): boolean => pair !== '' && count.get(pair)?.length === 1
  const passed = new Map<string, number>()
  return headings.map(({ name, above }, at) => {
    const pair = pairs[at] ?? ''
    const nth = passed.get(pair) ?? 0
    passed.set(pair, nth + 1)
    const own = { group: above, name, nth }
    if (pair === '' || isOnce(pair))
      return { ...own, left: null, left_gap: null, right: null, right_gap: null }
    const left = pairs.findLastIndex((one, i) => i < at && isOnce(one))
    const right = pairs.findIndex((one, i) => i > at && isOnce(one))
    return {
      ...own,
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

type Beside = Pick<Identity, 'left' | 'left_gap' | 'right' | 'right_gap'>
export const spotOf = ({ left, left_gap, right, right_gap }: Beside): string =>
  JSON.stringify([left, left_gap, right, right_gap])

/**
 * The headings that come more than once, in this file or in the one before, and are asked about: none where each is
 * surely the one it was, and else all of them. What stands between the same two headings as another of its name is
 * asked about every time: two blocks that change places leave the heading as it was, to the byte.
 */
export function repeatsToAsk(
  before: readonly SavedColumn[],
  now: readonly Identity[],
): ReadonlySet<string> {
  const byPair = <T extends Identity>(all: readonly T[]): Map<string, T[]> =>
    Map.groupBy(all, ({ group, name }) => pairOf(group, name))
  const [old, own] = [byPair(before), byPair(now)]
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
  return [...repeated].every(isSure) ? new Set() : repeated
}
