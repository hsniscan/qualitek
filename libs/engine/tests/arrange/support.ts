import type { Random } from '../records/random.ts'

export const shuffled = <T>(next: Random, all: readonly T[]): readonly T[] =>
  all
    .map((one) => ({ one, by: next() }))
    .toSorted((a, b) => a.by - b.by)
    .map(({ one }) => one)
