// The per-person install limit (decision 0012 §3): 20 requests in a sliding hour, with a fake clock.
import { describe, expect, it } from 'vitest'
import { createRateLimiter, RATE_LIMIT, RATE_MAX_PEOPLE, RATE_WINDOW_MS } from './rate-limit.ts'

const HOUR = 60 * 60 * 1000

function clock(start = 1_000): { now: () => number; advance: (ms: number) => void } {
  let time = start
  return {
    now: () => time,
    advance: (ms) => {
      time += ms
    },
  }
}

describe('createRateLimiter', () => {
  it('has the numbers of decision 0012', () => {
    expect([RATE_LIMIT, RATE_WINDOW_MS, RATE_MAX_PEOPLE]).toEqual([20, HOUR, 10_000])
  })

  it('accepts 20 requests, refuses the 21st and says when the oldest one leaves the window', () => {
    const time = clock()
    const limiter = createRateLimiter({ now: time.now })
    for (let i = 0; i < 20; i += 1) {
      expect(limiter.take('u'), String(i)).toEqual({ ok: true })
      time.advance(1000)
    }
    expect(limiter.take('u')).toEqual({ ok: false, retryAfterSeconds: 3580 })
    // Another person is not affected.
    expect(limiter.take('v')).toEqual({ ok: true })
    // The window slides: exactly one request becomes free with each one that leaves.
    time.advance(HOUR - 20_000 - 1)
    expect(limiter.take('u')).toEqual({ ok: false, retryAfterSeconds: 1 })
    time.advance(1)
    expect(limiter.take('u')).toEqual({ ok: true })
    expect(limiter.take('u')).toEqual({ ok: false, retryAfterSeconds: 1 })
  })

  it('does not count a refused request: asking again never makes the wait longer', () => {
    const time = clock()
    const limiter = createRateLimiter({ now: time.now, limit: 1 })
    limiter.take('u')
    for (let i = 0; i < 100; i += 1) limiter.take('u')
    time.advance(HOUR)
    expect(limiter.take('u')).toEqual({ ok: true })
  })

  it('when full, forgets the person whose last request is the oldest, and only them', () => {
    const time = clock()
    const limiter = createRateLimiter({ now: time.now, limit: 2, maxPeople: 3 })
    const accepted = (user: string): boolean => limiter.take(user).ok
    for (const user of ['a', 'a', 'b', 'b', 'c', 'c']) {
      expect(accepted(user)).toBe(true)
      time.advance(10)
    }
    expect(accepted('a')).toBe(false)
    // `a` was asking, but its last counted request is the oldest: it is forgotten.
    expect(accepted('d')).toBe(true)
    expect(accepted('b')).toBe(false)
    expect(accepted('c')).toBe(false)
    expect(accepted('a')).toBe(true)
  })

  it('when full, people whose requests have all left the window go first', () => {
    const time = clock()
    const limiter = createRateLimiter({ now: time.now, limit: 1, maxPeople: 2 })
    limiter.take('old')
    time.advance(HOUR - 1)
    limiter.take('new')
    time.advance(1)
    expect(limiter.take('x').ok).toBe(true)
    expect(limiter.take('new').ok).toBe(false)
  })
})
