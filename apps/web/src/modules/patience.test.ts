import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import { askPatiently } from './patience.ts'

// How a table asks (decision 0021, section 3): "busy" is waited out, and a tab nobody sees asks nothing.

const refused = (
  retryAfterSeconds: number | null = null,
  code = 'service_busy',
): ApiResult<never> =>
  ({ ok: false, error: { code, fields: [], retryAfterSeconds } }) as ApiResult<never>
const fine: ApiResult<string> = { ok: true, data: 'rows' }

let isHidden = false
const show = (hidden: boolean): void => {
  isHidden = hidden
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers()
  isHidden = false
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() =>
    isHidden ? 'hidden' : 'visible',
  )
  vi.spyOn(Math, 'random').mockReturnValue(1)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

interface Asking {
  readonly asked: () => number
  /** Undefined: none yet. */
  readonly result: () => ApiResult<string> | null | undefined
  readonly leave: () => void
}

/** Asks a server that gives these answers in turn, the last one for good. */
function asking(...answers: readonly ApiResult<string>[]): Asking {
  let asked = 0
  let isOpen = true
  let result: ApiResult<string> | null | undefined
  const ask = (): Promise<ApiResult<string>> => {
    asked += 1
    return Promise.resolve(answers[asked - 1] ?? answers.at(-1) ?? fine)
  }
  void askPatiently(ask, () => isOpen).then((given) => {
    result = given
  })
  return {
    asked: () => asked,
    result: () => result,
    leave: () => {
      isOpen = false
    },
  }
}
const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)

describe('a busy server', () => {
  it('is asked again after a second and a little more, and nobody hears of it', async () => {
    const one = asking(refused(), fine)
    await pass(1_499)
    expect([one.asked(), one.result()]).toEqual([1, undefined])
    await pass(1)
    expect([one.asked(), one.result()]).toEqual([2, fine])
  })

  it('is given the time it asked for', async () => {
    const one = asking(refused(4), fine)
    await pass(4_499)
    expect(one.asked()).toBe(1)
    await pass(1)
    expect(one.result()).toBe(fine)
  })

  it('is given up after the third time again', async () => {
    const one = asking(refused())
    await pass(4_499)
    expect(one.result()).toBeUndefined()
    await pass(1)
    expect(one.result()).toEqual(refused())
    await pass(60_000)
    expect(one.asked()).toBe(4)
  })
})

it('another refusal is an answer', async () => {
  const one = asking(refused(null, 'unknown_field'))
  await pass(0)
  expect([one.asked(), one.result()]).toEqual([1, refused(null, 'unknown_field')])
})

it('a tab nobody sees asks nothing until it is looked at', async () => {
  isHidden = true
  const one = asking(fine)
  await pass(60_000)
  expect(one.asked()).toBe(0)
  show(false)
  await pass(0)
  expect(one.result()).toBe(fine)
})

it('a table that was left is asked for no more, and its last answer is nobody’s', async () => {
  const one = asking(refused(), fine)
  await pass(0)
  one.leave()
  await pass(60_000)
  expect([one.asked(), one.result()]).toEqual([1, null])
})

it('an answer that comes after the table was left is nobody’s either', async () => {
  let isOpen = true
  let answer: (result: ApiResult<string>) => void = () => undefined
  const ask = (): Promise<ApiResult<string>> =>
    new Promise((resolve) => {
      answer = resolve
    })
  const asked = askPatiently(ask, () => isOpen)
  await pass(0)
  isOpen = false
  answer(fine)
  expect(await asked).toBeNull()
})
