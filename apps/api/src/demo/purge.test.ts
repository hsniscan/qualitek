// When the server asks for the next step of the purge, and what it logs (decision 0026 §4.1).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLogger } from '../logger.ts'
import { DEFAULT_PURGE_OPTIONS, startDemoPurge } from './purge.ts'
import type { PurgeStep } from './purge.ts'

const MINUTE = 60_000
const idle: PurgeStep = { outcome: 'idle', projectId: null, late: 0 }
const more: PurgeStep = { outcome: 'more', projectId: 'p1', late: 0 }
const purged: PurgeStep = { outcome: 'purged', projectId: 'p1', late: 0 }

let lines: Record<string, unknown>[]
let stop: () => void = () => undefined

beforeEach(() => {
  vi.useFakeTimers()
  lines = []
})
afterEach(() => {
  stop()
  vi.useRealTimers()
})

/** Answers one after another and 'idle' from then on; an Error is thrown. */
function started(answers: readonly (PurgeStep | Error)[]): { calls: () => number } {
  let calls = 0
  const step = (): Promise<PurgeStep> => {
    const answer = answers[calls] ?? idle
    calls += 1
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)
  }
  const write = (line: string): void => {
    const entry = JSON.parse(line) as Record<string, unknown>
    delete entry['time']
    lines.push(entry)
  }
  stop = startDemoPurge(step, createLogger({ level: 'debug', write }))
  return { calls: () => calls }
}

const failed = Object.assign(new Error('a value of somebody'), { code: '23503' })
const stepFailed = {
  level: 'error',
  message: 'demo project purge step failed',
  sqlstate: '23503',
}

describe('the rounds', () => {
  it('once a minute, step after step until nothing is left, with a pause between', async () => {
    const { calls } = started([more, more, purged])
    await vi.advanceTimersByTimeAsync(MINUTE - 1)
    expect(calls()).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(calls()).toBe(1)
    await vi.advanceTimersByTimeAsync(DEFAULT_PURGE_OPTIONS.pauseMs - 1)
    expect(calls()).toBe(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls()).toBe(4)
    expect(lines).toEqual([{ level: 'info', message: 'demo project purged', projectId: 'p1' }])
    await vi.advanceTimersByTimeAsync(MINUTE)
    expect(calls()).toBe(5)
  })

  it('an error is logged without its text and the same round goes on', async () => {
    const { calls } = started([failed, more, failed, purged])
    await vi.advanceTimersByTimeAsync(MINUTE + 1000)
    expect(calls()).toBe(5)
    expect(lines).toEqual([
      stepFailed,
      stepFailed,
      { level: 'info', message: 'demo project purged', projectId: 'p1' },
    ])
  })

  it('ten errors end the round; the next one begins a minute later', async () => {
    const { calls } = started(Array.from({ length: 11 }, () => failed))
    await vi.advanceTimersByTimeAsync(MINUTE + 30_000)
    expect(calls()).toBe(10)
    expect(lines).toEqual([
      ...Array.from({ length: 10 }, () => stepFailed),
      {
        level: 'error',
        message: 'demo project purge gave up until the next round',
        failures: 10,
      },
    ])
    await vi.advanceTimersByTimeAsync(MINUTE)
    expect(calls()).toBe(12)
  })

  it('a project that is late is one line of the round, as an error', async () => {
    started([{ ...more, late: 2 }, { ...idle, late: 1 }, idle])
    await vi.advanceTimersByTimeAsync(MINUTE + 1000)
    expect(lines).toEqual([
      { level: 'error', message: 'deleted demo projects are still there', late: 1 },
    ])
  })

  it('a slow step is waited for: two never run at once', async () => {
    let running = 0
    let most = 0
    stop = startDemoPurge(
      async () => {
        running += 1
        most = Math.max(most, running)
        await new Promise((resolve) => setTimeout(resolve, 3 * MINUTE))
        running -= 1
        return more
      },
      createLogger({ level: 'error', write: () => undefined }),
    )
    await vi.advanceTimersByTimeAsync(20 * MINUTE)
    expect(most).toBe(1)
  })

  it('stopped, it asks for nothing more', async () => {
    const { calls } = started(Array.from({ length: 100 }, () => more))
    await vi.advanceTimersByTimeAsync(MINUTE + 100)
    const asked = calls()
    expect(asked).toBeGreaterThan(0)
    stop()
    await vi.advanceTimersByTimeAsync(10 * MINUTE)
    expect(calls()).toBe(asked)
    expect(lines).toEqual([])
  })
})
