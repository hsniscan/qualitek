/** What was moved to come from one order to another: as few as it can be, so that one that is put first moves no other. */

/** `after` has the names of `before`, each once. The answer is in the order of `after`. */
export function fewestMoved(
  before: readonly string[],
  after: readonly string[],
): readonly string[] {
  const places = new Map(before.map((name, at) => [name, at]))
  const was = after.map((name) => places.get(name) ?? -1)
  // the longest run that keeps its order stays: how long the one that ends here is, and what stands before in it
  const runs: { readonly length: number; readonly from: number }[] = []
  for (const place of was) {
    let [length, from] = [1, -1]
    for (const [i, run] of runs.entries()) {
      if ((was[i] ?? 0) < place && run.length >= length) [length, from] = [run.length + 1, i]
    }
    runs.push({ length, from })
  }
  const longest = Math.max(0, ...runs.map(({ length }) => length))
  const stays = new Set<number>()
  let at = runs.findIndex(({ length }) => length === longest)
  while (at !== -1) {
    stays.add(at)
    at = runs[at]?.from ?? -1
  }
  return after.filter((_, i) => !stays.has(i))
}
