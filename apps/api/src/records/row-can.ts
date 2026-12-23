// What the person may do with each record of an answer (decision 0019 §1, `can`). The rows of a page
// have the same few lists of fields: each is sent once and the rows say which is theirs.
import type { ReadRecord } from '@qualitek/engine'

export interface WithSets<T> {
  readonly rows: readonly T[]
  /** `can.writable` of a row is a place in it. */
  readonly writableSets: readonly (readonly string[])[]
}

type WithoutCan<R> = Omit<R, 'can'>
export type NumberedRow<R> = WithoutCan<R> & {
  readonly can?: { readonly delete: boolean; readonly assign: boolean; readonly writable: number }
}

/** A record of the bin has no `can`, and gets none. */
export function withSets<R extends ReadRecord>(records: readonly R[]): WithSets<NumberedRow<R>> {
  const places = new Map<string, number>()
  const sets: (readonly string[])[] = []
  const placeOf = (paths: readonly string[]): number => {
    const name = paths.join(' ')
    const there = places.get(name)
    if (there !== undefined) return there
    places.set(name, sets.length)
    sets.push(paths)
    return sets.length - 1
  }
  const rows = records.map(({ can, ...row }): NumberedRow<R> => {
    if (can === undefined) return row
    return {
      ...row,
      can: { delete: can.delete, assign: can.assign, writable: placeOf(can.writable) },
    }
  })
  return { rows, writableSets: sets }
}
