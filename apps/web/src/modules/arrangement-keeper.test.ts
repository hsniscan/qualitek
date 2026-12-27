import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import type { ApiResult, ErrorCode } from '../api/contract.ts'
import { AS_DEFINED, type OwnArrangement } from '../grid/columns/arrangement.ts'
import { arrangementKeeper, type ArrangementKeeper } from './arrangement-keeper.ts'

const hiding = (path: string): OwnArrangement => ({
  ...{ ...AS_DEFINED, layout: null, shown: [], hidden: [path] },
})
const DONE: ApiResult<unknown> = { ok: true, data: {} }
const failed = (code: ErrorCode): ApiResult<unknown> => ({
  ok: false,
  error: { code, fields: [], retryAfterSeconds: null },
})

interface Trial {
  readonly keeper: ArrangementKeeper
  /** What was sent, by the columns it hides. */
  readonly sent: readonly string[]
  readonly onKept: Mock
  readonly onOtherPerson: Mock
  readonly answer: (result: ApiResult<unknown>) => Promise<void>
  readonly settle: () => Promise<void>
}

/** A server that answers when it is told to. */
function trial(): Trial {
  const sent: string[] = []
  const answers: ((result: ApiResult<unknown>) => void)[] = []
  const [onKept, onOtherPerson] = [vi.fn(), vi.fn()]
  const keeper = arrangementKeeper({
    save: ({ hidden }) => {
      sent.push(hidden.join())
      return new Promise((resolve) => answers.push(resolve))
    },
    ...{ onKept, onOtherPerson },
  })
  const settle = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(0)
  }
  const answer = async (result: ApiResult<unknown>): Promise<void> => {
    answers.shift()?.(result)
    await settle()
  }
  return { keeper, sent, onKept, onOtherPerson, answer, settle }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('keeping an arrangement', () => {
  it('sends one at a time, and of those that came meanwhile only the last', async () => {
    const { keeper, sent, onKept, answer, settle } = trial()
    keeper.keep(hiding('a'))
    await settle()
    keeper.keep(hiding('b'))
    keeper.keep(hiding('c'))
    await settle()
    expect(sent).toEqual(['a'])
    await answer(DONE)
    expect(sent).toEqual(['a', 'c'])
    expect(onKept).not.toHaveBeenCalled()
    await answer(DONE)
    expect(onKept.mock.calls).toEqual([[true]])
    keeper.keep(hiding('d'))
    await settle()
    expect(sent).toEqual(['a', 'c', 'd'])
  })

  it('says that it was not kept, and sends the last one again when asked to', async () => {
    const { keeper, sent, onKept, answer, settle } = trial()
    keeper.keep(hiding('a'))
    await settle()
    await answer(failed('network_error'))
    expect(onKept.mock.calls).toEqual([[false]])
    keeper.again()
    await settle()
    expect(sent).toEqual(['a', 'a'])
    await answer(DONE)
    expect(onKept).toHaveBeenLastCalledWith(true)
  })

  it('a failure is not said of one that was changed again', async () => {
    const { keeper, sent, onKept, answer, settle } = trial()
    keeper.keep(hiding('a'))
    await settle()
    keeper.keep(hiding('b'))
    await answer(failed('network_error'))
    expect(onKept).not.toHaveBeenCalled()
    await answer(DONE)
    expect([sent, onKept.mock.calls]).toEqual([['a', 'b'], [[true]]])
  })

  it('waits when the server is busy, and sends what is the last by then', async () => {
    const { keeper, sent, onKept, answer } = trial()
    keeper.keep(hiding('a'))
    await vi.advanceTimersByTimeAsync(0)
    await answer(failed('service_busy'))
    expect(onKept).not.toHaveBeenCalled()
    keeper.keep(hiding('b'))
    await vi.advanceTimersByTimeAsync(5_000)
    expect(sent).toEqual(['a', 'b'])
    await answer(DONE)
    expect(onKept.mock.calls).toEqual([[true]])
  })

  it('asks who is here when the tab is another person’s by now', async () => {
    const { keeper, onKept, onOtherPerson, answer, settle } = trial()
    keeper.keep(hiding('a'))
    await settle()
    expect(onOtherPerson).not.toHaveBeenCalled()
    await answer(failed('person_changed'))
    expect(onOtherPerson).toHaveBeenCalledOnce()
    expect(onKept.mock.calls).toEqual([[false]])
  })
})
