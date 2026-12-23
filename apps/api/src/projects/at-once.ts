// How many requests of one person a route works on at the same time (decision 0014 §15), counted in
// this process's memory. A limit by the hour does not stop somebody from sending the whole hour at
// once. One more is refused without waiting and before anything is worked out for it.

export interface AtOnce {
  /** What gives the place back, or null when the person has them all. Called once. */
  readonly enter: (userId: string) => (() => void) | null
}

export function createAtOnce(limit: number): AtOnce {
  /** Only people who have a request here now. */
  const running = new Map<string, number>()
  return {
    enter: (userId) => {
      const count = running.get(userId) ?? 0
      if (count >= limit) return null
      running.set(userId, count + 1)
      return () => {
        const left = (running.get(userId) ?? 0) - 1
        if (left > 0) running.set(userId, left)
        else running.delete(userId)
      }
    },
  }
}
