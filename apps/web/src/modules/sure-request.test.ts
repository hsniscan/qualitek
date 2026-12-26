import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiResult, ErrorCode } from '../api/contract.ts'
import { askSurely, type Outcome } from './sure-request.ts'

// A request a window sends itself (decision 0023, NK-3 §2): once more by itself where that can help, and never said to
// be done, or not to be, when nobody knows.

const no = (code: ErrorCode, retryAfterSeconds: number | null = null): ApiResult<string> => ({
  ok: false,
  error: { code, fields: [], retryAfterSeconds },
})
const yes: ApiResult<string> = { ok: true, data: 'done' }

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

/** With these answers in turn, the last one for good. */
async function ask(
  answers: readonly ApiResult<string>[],
  wasLost = false,
): Promise<{ readonly outcome: Outcome<string>; readonly sent: number }> {
  let sent = 0
  const asked = askSurely(() => {
    sent += 1
    return Promise.resolve(answers[sent - 1] ?? answers.at(-1) ?? yes)
  }, wasLost)
  await vi.advanceTimersByTimeAsync(120_000)
  return { outcome: await asked, sent }
}

describe('a request of a window', () => {
  it('is done, or refused with its reason, by the first answer that says so', async () => {
    expect(await ask([yes])).toEqual({ outcome: { is: 'done', data: 'done' }, sent: 1 })
    const refusal = await ask([no('version_conflict')])
    expect(refusal).toMatchObject({
      outcome: { is: 'refused', error: { code: 'version_conflict' } },
      sent: 1,
    })
  })

  it('goes again where the server is busy, a few times', async () => {
    expect(await ask([no('service_busy', 1), no('service_busy'), yes])).toMatchObject({
      outcome: { is: 'done' },
      sent: 3,
    })
    expect(await ask([no('service_busy')])).toMatchObject({
      outcome: { is: 'refused', error: { code: 'service_busy' } },
      sent: 4,
    })
  })

  it.each(['network_error', 'unknown_error', 'internal_error'] as const)(
    '%s says nothing of what was done: once more, and then nobody knows',
    async (code) => {
      expect(await ask([no(code)])).toEqual({ outcome: { is: 'unknown' }, sent: 2 })
      expect(await ask([no(code), yes])).toMatchObject({ outcome: { is: 'done' }, sent: 2 })
    },
  )

  it.each(['forbidden', 'not_found', 'project_archived', 'setup_pending', 'service_busy'] as const)(
    'after an answer that was lost %s does not say that nothing was done',
    async (code) => {
      expect((await ask([no('network_error'), no(code)])).outcome).toEqual({ is: 'unknown' })
      expect((await ask([no(code)], true)).outcome).toEqual({ is: 'unknown' })
      expect((await ask([no(code)])).outcome).toMatchObject({ is: 'refused' })
    },
  )

  it('what the server says after it has looked for the request is true also then', async () => {
    for (const code of ['version_conflict', 'record_linked', 'record_deleted'] as const)
      expect((await ask([no('network_error'), no(code)])).outcome).toMatchObject({
        is: 'refused',
        error: { code },
      })
  })

  it('of another person, or of nobody, it is no refusal', async () => {
    expect((await ask([no('person_changed')])).outcome).toEqual({
      ...{ is: 'session', whose: 'other', mayBeDone: false },
    })
    expect((await ask([no('network_error'), no('not_authenticated')])).outcome).toEqual({
      ...{ is: 'session', whose: 'nobody', mayBeDone: true },
    })
  })
})
