import type { Move } from './contract.ts'

// Where the values of one row that stand in a wrong column would go (decision 0034 §4b). Where more than one place is
// possible nothing is guessed: the person is asked. Two things say more than an empty cell does: two values that stand in
// each other's column, and a block of which each value has moved by as many columns as the one beside it.

export interface Misplaced {
  readonly path: string
  /** Columns the value is surely one of. */
  readonly places: ReadonlySet<string>
}
export interface RowPlan {
  /** All of them together, in the order of the file. */
  readonly moves: readonly Move[]
  readonly asks: readonly { readonly from: string; readonly choices: readonly string[] }[]
}

/** `order`: the columns as the file has them. */
export function planRow(
  all: readonly Misplaced[],
  isEmpty: (path: string) => boolean,
  order: ReadonlyMap<string, number>,
): RowPlan {
  const settled = new Map<string, string>()
  const taken = new Set<string>()
  const settle = (from: string, to: string): void => {
    settled.set(from, to)
    taken.add(to)
  }
  const at = (path: string): number => order.get(path) ?? 0
  const open = (): readonly Misplaced[] => all.filter(({ path }) => !settled.has(path))

  const partners = new Map(
    all.map(({ path, places }) => [
      path,
      all.filter((one) => places.has(one.path) && one.places.has(path)).map((one) => one.path),
    ]),
  )
  for (const [path, [other, ...more]] of partners)
    if (other !== undefined && more.length === 0 && partners.get(other)?.length === 1)
      settle(path, other)

  const block = shifted(open(), isEmpty, at)
  for (const [from, to] of block) settle(from, to)

  for (let isNews = true; isNews;) {
    isNews = false
    for (const { path, places } of open()) {
      const isHeld = (to: string): boolean => open().some((one) => one.path === to)
      const possible = [...places].filter(
        (to) => !taken.has(to) && (isEmpty(to) || settled.has(to) || isHeld(to)),
      )
      const [only, ...others] = possible
      if (only === undefined || others.length > 0 || isHeld(only)) continue
      // Another value could go there as well.
      if (open().some((one) => one.path !== path && one.places.has(only))) continue
      settle(path, only)
      isNews = true
    }
  }

  const inOrder = open().toSorted((a, b) => at(a.path) - at(b.path))
  const asks = inOrder.flatMap(({ path, places }) => {
    const choices = [...places].filter((to) => isEmpty(to) && !taken.has(to))
    return choices.length === 0
      ? []
      : [{ from: path, choices: choices.toSorted((a, b) => at(a) - at(b)) }]
  })
  const moves = [...settled].map(([from, to]) => ({ from, to }))
  return { moves: moves.toSorted((a, b) => at(a.from) - at(b.from)), asks }
}

/** One block of two values or more: each goes where the next one stood, and the last into an empty cell. */
function shifted(
  all: readonly Misplaced[],
  isEmpty: (path: string) => boolean,
  at: (path: string) => number,
): ReadonlyMap<string, string> {
  const NONE: ReadonlyMap<string, string> = new Map()
  const byDistance = Map.groupBy(
    all.flatMap(({ path, places }) =>
      [...places].map((to) => ({ from: path, to, by: at(to) - at(path) })),
    ),
    ({ by }) => by,
  )
  const blocks = [...byDistance.values()].flatMap((steps) => {
    const next = new Map(steps.map(({ from, to }) => [from, to]))
    const entered = new Set(next.values())
    return [...next.keys()]
      .filter((from) => !entered.has(from))
      .flatMap((first) => {
        const block = new Map<string, string>()
        let from = first
        for (let to = next.get(from); to !== undefined; to = next.get(from)) {
          block.set(from, to)
          from = to
        }
        return block.size > 1 && isEmpty(from) ? [block] : []
      })
  })
  const [only, ...others] = blocks
  return only === undefined || others.length > 0 ? NONE : only
}
