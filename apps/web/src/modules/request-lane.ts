// How many questions a table has on their way (decision 0021, section 3): the server takes three of one
// person at the same time, so a table keeps to two lists, one of them of the filter before, and one
// number or box of options. What waits here is asked only if it is still wanted when its turn comes.

export interface Turn {
  readonly isWanted: () => boolean
  /** Before the others that wait: somebody looks at an open box, and nobody at the number. */
  readonly first?: boolean
}

export interface Lane {
  /** Null: it was not wanted any more, and was not asked. */
  readonly run: <T>(ask: () => Promise<T>, turn: Turn) => Promise<T | null>
}

interface Waiting extends Turn {
  readonly go: (isAsked: boolean) => void
}

export function createLane(atOnce: number): Lane {
  let running = 0
  let waiting: readonly Waiting[] = []

  function next(): void {
    for (const one of waiting.filter(({ isWanted }) => !isWanted())) one.go(false)
    waiting = waiting.filter(({ isWanted }) => isWanted())
    if (running >= atOnce) return
    const chosen = waiting.find(({ first }) => first === true) ?? waiting[0]
    if (chosen === undefined) return
    waiting = waiting.filter((one) => one !== chosen)
    running += 1
    chosen.go(true)
    next()
  }

  return {
    run: async (ask, turn) => {
      const isAsked = await new Promise<boolean>((go) => {
        waiting = [...waiting, { ...turn, go }]
        next()
      })
      if (!isAsked) return null
      try {
        return await ask()
      } finally {
        running -= 1
        next()
      }
    },
  }
}
