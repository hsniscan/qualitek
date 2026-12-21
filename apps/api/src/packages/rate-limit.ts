// The per-person limit on installing and undoing (decision 0012 §3): at most 20 requests in a
// sliding hour, counted in this process's memory. It protects the main thread and slows an
// install-and-undo loop down; what a project may write in total is bounded in the database. A
// restart clears it, and every server copy counts on its own.

export const RATE_LIMIT = 20
export const RATE_WINDOW_MS = 60 * 60 * 1000
export const RATE_MAX_PEOPLE = 10_000

export type RateDecision =
  { readonly ok: true } | { readonly ok: false; readonly retryAfterSeconds: number }

export interface RateLimiter {
  /** Counts the request, or refuses it and says when the next one is accepted. */
  readonly take: (userId: string) => RateDecision
}

export interface RateLimiterOptions {
  /** Milliseconds on a clock that never goes back (performance.now). */
  readonly now: () => number
  readonly limit?: number
  readonly windowMs?: number
  readonly maxPeople?: number
}

/**
 * A refused request is not counted, so asking again never makes the wait longer. When the table is
 * full, people whose requests have all left the window go first, then the person whose last request
 * is the oldest: the limit loosens a little for them and nobody is locked out.
 */
export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const limit = options.limit ?? RATE_LIMIT
  const windowMs = options.windowMs ?? RATE_WINDOW_MS
  const maxPeople = options.maxPeople ?? RATE_MAX_PEOPLE
  // In the order of the last counted request, oldest first; times in each entry, oldest first.
  const people = new Map<string, readonly number[]>()

  const makeRoom = (now: number): void => {
    for (const [userId, times] of people) {
      if ((times.at(-1) ?? 0) > now - windowMs && people.size < maxPeople) return
      people.delete(userId)
    }
  }

  return {
    take: (userId) => {
      const now = options.now()
      const recent = (people.get(userId) ?? []).filter((time) => time > now - windowMs)
      const oldest = recent[recent.length - limit]
      if (oldest !== undefined) {
        const waitMs = oldest + windowMs - now
        return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) }
      }
      people.delete(userId)
      makeRoom(now)
      people.set(userId, [...recent, now])
      return { ok: true }
    },
  }
}
