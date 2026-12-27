/**
 * Where an entry of a list stood, and where it comes back to (decision 0031, "Komşu ve sıra"): from its two neighbours,
 * looked for past the ones that were taken out as well. Columns that stood side by side come back in their old order,
 * whichever of them was taken out first and whichever comes back first.
 */
export interface Neighbours {
  /** Absent: it was the first. */
  readonly before?: string
  /** Absent: it was the last. */
  readonly after?: string
}
export interface TakenOut extends Neighbours {
  readonly entry: string
}

/** The nearest entry of the list on that side; 'end': there is none, it is the edge; null: nobody knows. */
function nearest(
  list: readonly string[],
  taken: readonly TakenOut[],
  of: Neighbours,
  side: 'before' | 'after',
): { readonly at: number } | 'end' | null {
  const asked = new Set<string>()
  let name = of[side]
  while (name !== undefined) {
    const at = list.indexOf(name)
    if (at !== -1) return { at }
    const beyond = taken.find(({ entry }) => entry === name)
    if (beyond === undefined || asked.has(name)) return null
    asked.add(name)
    name = beyond[side]
  }
  return 'end'
}

/** The index at which the entry is put in. `taken`: all that was taken out of this list and is not back. */
export function placeIn(
  list: readonly string[],
  taken: readonly TakenOut[],
  of: Neighbours,
): number {
  const before = nearest(list, taken, of, 'before')
  if (before !== null) return before === 'end' ? 0 : before.at + 1
  const after = nearest(list, taken, of, 'after')
  return after === null || after === 'end' ? list.length : after.at
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** The list as if everything that was taken out were back in it. */
export function wholeList(list: readonly string[], taken: readonly TakenOut[]): readonly string[] {
  // the database keeps no order of keys, so the order they are read in says nothing
  let rest = taken.toSorted(
    (a, b) => compare(a.entry, b.entry) || compare(a.before ?? '', b.before ?? ''),
  )
  let whole = list
  while (rest.length > 0) {
    const isPlaced = ({ before }: TakenOut): boolean =>
      before === undefined || whole.includes(before)
    const next = rest.find(isPlaced) ?? rest[0]
    if (next === undefined) break
    whole = whole.toSpliced(placeIn(whole, taken, next), 0, next.entry)
    rest = rest.filter((one) => one !== next)
  }
  return whole
}

/** The neighbours of the entry at the index. */
export const neighboursOf = (whole: readonly string[], index: number): Neighbours => {
  const [before, after] = [whole[index - 1], whole[index + 1]]
  return {
    ...(before === undefined ? {} : { before }),
    ...(after === undefined ? {} : { after }),
  }
}
