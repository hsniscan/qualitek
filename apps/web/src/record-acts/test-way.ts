import type { ApiResult, ErrorCode } from '../api/contract.ts'
import type { WroteRecord } from '../api/records-client.ts'
import { failure } from '../grid/write/test-writes.ts'

// The way to the server for made-up sequences of what a window asks for (deletion-random.test.ts,
// restoring-random.test.ts): answers are lost, refused, late; and a request that nobody has heard of any more may still
// be on its way, and is done long after it was given up.

export function randomOf(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 48_271) % 2_147_483_647
    return state / 2_147_483_647
  }
}

export interface Way {
  /** `work`: what the server does with the request. */
  readonly send: (
    requestId: string,
    work: () => Promise<ApiResult<WroteRecord>>,
  ) => Promise<ApiResult<WroteRecord>>
  readonly wait: (ms: number) => Promise<void>
  /** Requests the server has done, whether or not anybody was told. */
  readonly done: ReadonlySet<string>
}

export interface WayOptions {
  readonly roll: () => number
  readonly count: (name: string) => void
  /** The server says so once it has looked, and then the request will never be done. */
  readonly refusal: ErrorCode
  /** How often something was done for this person so far. */
  readonly moves: () => number
  /** One was done that was given up before. */
  readonly onLate: (requestId: string) => void
}

export function createWay({ roll, count, refusal, moves, onLate }: WayOptions): Way {
  const done = new Set<string>()
  /** The server has answered: it does nothing more with these. */
  const settled = new Set<string>()
  const lost = new Set<string>()
  const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
  const reach = async (
    requestId: string,
    work: () => Promise<ApiResult<WroteRecord>>,
  ): Promise<ApiResult<WroteRecord>> => {
    const before = moves()
    const result = await work()
    if (moves() > before) done.add(requestId)
    return result
  }
  return {
    ...{ wait, done },
    send: async (requestId, work) => {
      await wait(roll() * 400)
      // A connection that is gone is gone for a while.
      const luck = roll() * (lost.has(requestId) && roll() < 0.6 ? 0.2 : 1)
      if (luck < 0.2) {
        lost.add(requestId)
        if (luck < 0.15)
          void wait(roll() * 40_000).then(async () => {
            if (settled.has(requestId) || done.has(requestId)) return
            await reach(requestId, work)
            if (done.has(requestId)) onLate(requestId)
          })
        return failure('network_error')
      }
      if (luck < 0.26) return failure('service_busy')
      // these two it says before it looks what became of the request
      if (luck < 0.29) return failure('person_changed')
      if (luck < 0.33) return failure('forbidden')
      if (luck < 0.39 && !done.has(requestId)) {
        settled.add(requestId)
        return failure(refusal)
      }
      const result = await reach(requestId, work)
      if (luck > 0.52) {
        settled.add(requestId)
        return result
      }
      count('lost')
      return failure('network_error')
    },
  }
}
