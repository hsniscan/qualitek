// The cache of install results (decision 0012 §3): one computation per set, and three parts with
// their own limits.
import { describe, expect, it } from 'vitest'
import { countingCompute, fakeEntry } from '../test-support/packages.ts'
import { createInstallCache, lruPart, READY_LIMIT_BYTES, REFUSED_LIMIT } from './install-cache.ts'
import type { InstallOutcome } from './install-compute.ts'

const MIB = 1024 * 1024

const sized = (bytes: number) => (ids: readonly string[]): InstallOutcome => ({
  kind: 'ready',
  entry: fakeEntry(ids, bytes),
})
const refusal = (): InstallOutcome => ({
  kind: 'rejected',
  problems: [{ code: 'no_admin_role' }],
  logged: [],
})

describe('createInstallCache', () => {
  it('has the limits of decision 0012: 8 MiB of definitions, 256 refusals', () => {
    expect(READY_LIMIT_BYTES).toBe(8 * MIB)
    expect(REFUSED_LIMIT).toBe(256)
  })

  it('computes a set once and returns the same object afterwards; peek never computes', () => {
    const { compute, sets } = countingCompute()
    const cache = createInstallCache({ compute })
    expect(cache.peek(['a'])).toBeUndefined()
    const first = cache.resolve(['a', 'b'])
    expect(cache.resolve(['a', 'b'])).toBe(first)
    expect(cache.peek(['a', 'b'])).toBe(first)
    expect(sets).toEqual(['a,b'])
  })

  it('a set of the startup check is not computed again by the first request', () => {
    const { compute, sets } = countingCompute()
    const cache = createInstallCache({ compute })
    const pinned = cache.pin(['a', 'b'])
    expect(cache.resolve(['a', 'b'])).toBe(pinned)
    expect(sets).toEqual(['a,b'])
  })

  it('evicts the least recently used definition when their total passes 8 MiB', () => {
    const { compute, sets } = countingCompute(sized(2 * MIB))
    const cache = createInstallCache({ compute })
    for (const id of ['a', 'b', 'c', 'd']) cache.resolve([id])
    // Exactly 8 MiB: everything is still there. Using `a` makes `b` the oldest.
    expect(['a', 'b', 'c', 'd'].every((id) => cache.peek([id]) !== undefined)).toBe(true)
    for (const id of ['b', 'c', 'd', 'a']) cache.peek([id])
    cache.resolve(['e'])
    expect(cache.peek(['b'])).toBeUndefined()
    for (const id of ['a', 'c', 'd', 'e']) expect(cache.peek([id]), id).toBeDefined()
    expect(sets).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('never evicts a pinned set, however much is added', () => {
    const { compute, sets } = countingCompute(sized(3 * MIB))
    const cache = createInstallCache({ compute })
    const pinned = [cache.pin(['p1']), cache.pin(['p2']), cache.pin(['p3']), cache.pin(['p4'])]
    for (let i = 0; i < 50; i += 1) cache.resolve([`x${String(i)}`])
    expect(['p1', 'p2', 'p3', 'p4'].map((id) => cache.peek([id]))).toEqual(pinned)
    expect(cache.pin(['p1'])).toBe(pinned[0])
    expect(sets.filter((s) => s.startsWith('p'))).toHaveLength(4)
  })

  it('keeps refusals and server faults, at most 256, without touching the definitions', () => {
    const { compute, sets } = countingCompute((ids) =>
      ids[0] === 'good'
        ? { kind: 'ready', entry: fakeEntry(ids) }
        : ids[0] === 'fault'
          ? { kind: 'internal', reason: 'patch_differs' }
          : refusal(),
    )
    const cache = createInstallCache({ compute })
    cache.resolve(['good'])
    cache.resolve(['fault'])
    expect(cache.resolve(['fault'])).toEqual({ kind: 'internal', reason: 'patch_differs' })
    for (let i = 0; i < 255; i += 1) cache.resolve([`r${String(i)}`])
    expect(cache.peek(['r0'])).toBeDefined()
    expect(cache.peek(['fault'])).toBeDefined()
    // The 257th refusal pushes out the least recently used one, which is r1 now.
    cache.resolve(['r255'])
    expect(cache.peek(['r1'])).toBeUndefined()
    expect(cache.peek(['fault'])).toBeDefined()
    expect(cache.peek(['good'])).toBeDefined()
    expect(sets).toHaveLength(258)
  })
})

describe('lruPart', () => {
  it('weighs a value once, however often it is written again', () => {
    const part = lruPart<number>(10, (value) => value)
    part.set('a', 4)
    for (let i = 0; i < 20; i += 1) part.set('b', 5)
    expect([part.get('a'), part.get('b')]).toEqual([4, 5])
    part.set('c', 6)
    expect([part.get('a'), part.get('b'), part.get('c')]).toEqual([undefined, undefined, 6])
  })
})
