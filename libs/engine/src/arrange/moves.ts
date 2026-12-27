/** What was moved to come from one order to another: as few as it can be, so that one that is put first moves no other. */

/**
 * `after` has the names of `before`, each once. The answer is in the order of `after`. Where as few explain it in more than
 * one way (of two neighbours that changed places either may be it), those of `taken` are it: what somebody took hold of.
 */
export function fewestMoved(
  before: readonly string[],
  after: readonly string[],
  taken: readonly string[] = [],
): readonly string[] {
  const places = new Map(before.map((name, at) => [name, at]))
  const was = after.map((name) => places.get(name) ?? -1)
  const held = new Set(taken)
  // the longest run that keeps its order stays, of these one with the fewest that were taken hold of: how long the one that
  // ends here is, how many of those are in it, and what stands before in it
  interface Run {
    readonly length: number
    readonly held: number
    readonly from: number
  }
  const isBetter = (one: Run, other: Run): boolean =>
    one.length === other.length ? one.held < other.held : one.length > other.length
  const runs: Run[] = []
  for (const [at, place] of was.entries()) {
    const own = held.has(after[at] ?? '') ? 1 : 0
    let best: Run = { length: 1, held: own, from: -1 }
    for (const [i, run] of runs.entries()) {
      const next = { length: run.length + 1, held: run.held + own, from: i }
      if ((was[i] ?? 0) < place && isBetter(next, best)) best = next
    }
    runs.push(best)
  }
  const stays = new Set<number>()
  let at = runs.reduce((found, run, i) => {
    const best = runs[found]
    return best === undefined || isBetter(run, best) ? i : found
  }, -1)
  while (at !== -1) {
    stays.add(at)
    at = runs[at]?.from ?? -1
  }
  return after.filter((_, i) => !stays.has(i))
}
