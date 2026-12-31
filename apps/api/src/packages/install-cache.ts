// Results of computeInstall per package set (decision 0012 §3), so the synchronous work runs once
// per set and not once per request. The catalog never changes while the server runs, so a result
// never goes stale. Three parts: the sets of the startup check (never evicted), successful sets
// asked for by requests (bounded by the size of their definitions) and refused sets (bounded by
// count; a server fault is kept here too). The last two evict the least recently used set.
import type { InstallOutcome } from './install-compute.ts'

export const READY_LIMIT_BYTES = 8 * 1024 * 1024
export const REFUSED_LIMIT = 256

export interface InstallCache {
  /** The result when it is already known; never computes. `ids` in catalog order. */
  readonly peek: (ids: readonly string[]) => InstallOutcome | undefined
  /** The result, computed now if it is not known. `ids` in catalog order. */
  readonly resolve: (ids: readonly string[]) => InstallOutcome
  /** Like resolve, and keeps the result for good (the startup check). */
  readonly pin: (ids: readonly string[]) => InstallOutcome
}

export interface InstallCacheOptions {
  readonly compute: (ids: readonly string[]) => InstallOutcome
  readonly readyLimitBytes?: number
  readonly refusedLimit?: number
}

const keyOf = (ids: readonly string[]): string => ids.join(',')

/** A Map in use order: a value that is read or written moves to the end, the front goes first. */
export interface Part<V> {
  readonly get: (key: string) => V | undefined
  readonly set: (key: string, value: V) => void
}

export function lruPart<V>(limit: number, weigh: (value: V) => number): Part<V> {
  const values = new Map<string, V>()
  let total = 0
  return {
    get: (key) => {
      const value = values.get(key)
      if (value === undefined) return undefined
      values.delete(key)
      values.set(key, value)
      return value
    },
    set: (key, value) => {
      // Two requests may have worked it out at the same time: it is there once, and weighs once.
      const before = values.get(key)
      if (before !== undefined) total -= weigh(before)
      values.delete(key)
      values.set(key, value)
      total += weigh(value)
      for (const [oldest, old] of values) {
        if (total <= limit) return
        values.delete(oldest)
        total -= weigh(old)
      }
    },
  }
}

const sizeOf = (outcome: InstallOutcome): number =>
  outcome.kind === 'ready' ? outcome.entry.sizeBytes : 0

export function createInstallCache(options: InstallCacheOptions): InstallCache {
  const pinned = new Map<string, InstallOutcome>()
  const ready = lruPart<InstallOutcome>(options.readyLimitBytes ?? READY_LIMIT_BYTES, sizeOf)
  const refused = lruPart<InstallOutcome>(options.refusedLimit ?? REFUSED_LIMIT, () => 1)

  const find = (key: string): InstallOutcome | undefined =>
    pinned.get(key) ?? ready.get(key) ?? refused.get(key)

  return {
    peek: (ids) => find(keyOf(ids)),
    resolve: (ids) => {
      const key = keyOf(ids)
      const known = find(key)
      if (known !== undefined) return known
      const outcome = options.compute(ids)
      const part = outcome.kind === 'ready' ? ready : refused
      part.set(key, outcome)
      return outcome
    },
    pin: (ids) => {
      const key = keyOf(ids)
      const outcome = pinned.get(key) ?? options.compute(ids)
      pinned.set(key, outcome)
      return outcome
    },
  }
}
