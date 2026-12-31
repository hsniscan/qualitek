// What a request that writes records may cost before anybody knows that it may (decision 0019 §1, 0018
// §3): a body that is not read for a stranger, one that is measured while it comes, and how many
// requests run at the same time. The scope is a fake that lasts as long as the test wants it to.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { tokenHashFromCookie } from '../auth/session-token.ts'
import {
  RECORD_BATCH_BODY_LIMIT_BYTES,
  RECORD_BODY_LIMIT_BYTES,
  RECORD_OPTIONS_BODY_LIMIT_BYTES,
} from '../guards.ts'
import { ChangesBusyError, createChangeSlots } from '../projects/change-slots.ts'
import type { ScopeRunner } from '../projects/project-route.ts'
import {
  call,
  scriptedStore,
  someUser,
  TEST_HOST,
  TEST_ORIGIN,
  testApp,
} from '../test-support/fakes.ts'
import { failure } from '../test-support/installs.ts'
import { COUNT_SLOTS } from './fill-routes.ts'
import { BATCH_SLOTS, BATCHES_AT_ONCE, WRITES_AT_ONCE } from './write-routes.ts'

const PROJECT = `/api/projects/${randomUUID()}`
const [BATCH, CREATE] = [`${PROJECT}/records/thing/batch`, `${PROJECT}/records/thing/create`]

interface Somebody {
  readonly id: string
  readonly cookie: string
}
const PEOPLE: readonly Somebody[] = Array.from({ length: 6 }, (_v, i) => ({
  id: randomUUID(),
  cookie: `qk_session=${String.fromCodePoint(65 + i)}${'A'.repeat(42)}`,
}))
const [ANN, BEN] = PEOPLE as [Somebody, Somebody]
const tokenOf = ({ cookie }: Somebody): string =>
  tokenHashFromCookie(cookie.replace('qk_session=', ''))?.toString('hex') ?? ''

/** Whoever comes into a scope stays there until somebody lets them out; then the project is not found. */
function limitsApp(): { app: Hono; inside: () => number; letOut: () => void } {
  let waiting: readonly (() => void)[] = []
  const runScope: ScopeRunner = () =>
    new Promise((resolve) => {
      waiting = [
        ...waiting,
        () => {
          resolve(null)
        },
      ]
    })
  const sessionUser = (hash: Buffer): Promise<ReturnType<typeof someUser> | null> => {
    const who = PEOPLE.find((one) => tokenOf(one) === hash.toString('hex'))
    return Promise.resolve(who === undefined ? null : someUser({ userId: who.id }))
  }
  return {
    app: testApp({ store: scriptedStore({ sessionUser }), projects: { runScope } }),
    inside: () => waiting.length,
    letOut: () => {
      const [first, ...others] = waiting
      waiting = others
      first?.()
    },
  }
}

const bodyOf = ({ id: person }: Somebody, path: string): string => {
  const [requestId, record] = [randomUUID(), { id: randomUUID(), values: {} }]
  return JSON.stringify(
    path === BATCH
      ? { requestId, person, items: [{ op: 'create', ...record }] }
      : { requestId, person, ...record },
  )
}
const send = (app: Hono, who: Somebody, path = BATCH): Promise<Response> =>
  call(app, path, { body: bodyOf(who, path), cookie: who.cookie })

/** Until what was sent has gone as far as it can. */
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20))

interface Told {
  readonly status: number
  readonly body: unknown
}
const told = async (res: Response | Promise<Response>): Promise<Told> => {
  const answer = await res
  return { status: answer.status, body: await answer.json() }
}
const BUSY: Told = { status: 503, body: failure('service_busy') }

/** A body that says no length, in pieces that are made when somebody reads them. */
function pieces(...all: readonly (string | null)[]): {
  body: ReadableStream<Uint8Array>
  read: () => number
} {
  let read = 0
  let next = 0
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const piece = all[Math.min(next, all.length - 1)]
        if (next >= all.length && piece !== null) {
          controller.close()
          return undefined
        }
        next += 1
        // null: nothing comes any more, and the end does not come either
        if (piece === null || piece === undefined) return new Promise<void>(() => undefined)
        const bytes = new TextEncoder().encode(piece)
        read += bytes.length
        controller.enqueue(bytes)
        return undefined
      },
    },
    { highWaterMark: 0 },
  )
  return { body, read: () => read }
}
const stream = (
  app: Hono,
  body: ReadableStream<Uint8Array>,
  { cookie, ...headers }: Readonly<Record<string, string>> = {},
  path = BATCH,
  method = 'POST',
): Promise<Response> =>
  Promise.resolve(
    app.request(path, {
      ...{ method, body, duplex: 'half' },
      headers: {
        ...{ 'content-type': 'application/json', origin: TEST_ORIGIN, host: TEST_HOST },
        ...(cookie === undefined ? {} : { cookie }),
        ...headers,
      },
    }),
  )
const MIB = 'x'.repeat(1024 * 1024)

describe('the body of a part of an upload', () => {
  const part = `${PROJECT}/imports/${randomUUID()}/chunks/1`
  it('is not read for whoever is not signed in, nor for a person who sends one already', async () => {
    const { app, inside, letOut } = limitsApp()
    const stranger = pieces(MIB, MIB)
    expect((await stream(app, stranger.body, {}, part)).status).toBe(401)
    const body = JSON.stringify({ person: ANN.id, planned: 0, rows: [], last: true })
    const first = call(app, part, { body, cookie: ANN.cookie })
    await settled()
    expect(inside()).toBe(1)
    const second = pieces(MIB, MIB)
    expect(await told(stream(app, second.body, { cookie: ANN.cookie }, part))).toEqual(BUSY)
    expect([stranger.read(), second.read()]).toEqual([0, 0])
    letOut()
    expect((await first).status).toBe(404)
  })
})

it('the body of a mapping that is kept is not read for whoever is not signed in', async () => {
  const { body, read } = pieces(MIB)
  const path = `${PROJECT}/records/thing/import/mappings/${randomUUID()}`
  expect((await stream(limitsApp().app, body, {}, path, 'PUT')).status).toBe(401)
  expect(read()).toBe(0)
})

describe('the body of a request that writes many', () => {
  it('is not read for whoever is not signed in', async () => {
    const { app, inside } = limitsApp()
    const { body, read } = pieces(MIB, MIB, MIB, MIB)
    expect((await stream(app, body)).status).toBe(401)
    expect([read(), inside()]).toEqual([0, 0])
  })

  it('nor for a person who has one under way', async () => {
    const { app, inside, letOut } = limitsApp()
    const first = send(app, ANN)
    await settled()
    expect(inside()).toBe(1)
    const { body, read } = pieces(MIB, MIB, MIB, MIB)
    expect(await told(stream(app, body, { cookie: ANN.cookie }))).toEqual(BUSY)
    expect(read()).toBe(0)
    letOut()
    expect((await first).status).toBe(404)
  })

  it('is measured while it comes, and what is past the limit is not read', async () => {
    const { app, inside } = limitsApp()
    const { body, read } = pieces(...Array.from({ length: 8 }, () => MIB))
    expect(await told(stream(app, body, { cookie: ANN.cookie }))).toEqual({
      ...{ status: 413, body: failure('payload_too_large') },
    })
    expect(read()).toBe(RECORD_BATCH_BODY_LIMIT_BYTES + MIB.length)
    expect(inside()).toBe(0)
    // and the place is free again
    const next = send(app, ANN)
    await settled()
    expect(inside()).toBe(1)
    void next
  })

  it('that says it is too long is refused without a look at it', async () => {
    const { app } = limitsApp()
    const { body, read } = pieces(MIB)
    const long = { 'content-length': String(RECORD_BATCH_BODY_LIMIT_BYTES + 1) }
    expect((await stream(app, body, { cookie: ANN.cookie, ...long })).status).toBe(413)
    expect(read()).toBe(0)
  })

  it('in pieces and small enough is taken as any other', async () => {
    const { app, inside } = limitsApp()
    const whole = bodyOf(ANN, BATCH)
    void stream(app, pieces(whole.slice(0, 30), whole.slice(30)).body, { cookie: ANN.cookie })
    await settled()
    expect(inside()).toBe(1)
  })
})

describe('the body of a request that turns texts into records', () => {
  const OPTIONS = `${PROJECT}/records/thing/options`
  const ask = (app: Hono, body: object, cookie?: string): Promise<Response> =>
    call(app, OPTIONS, { body, ...(cookie === undefined ? {} : { cookie }) })
  const asked = (count: number, text = 'SP01'): object => ({
    ...{ field: 'part', for: 'write' },
    resolve: Array.from({ length: count }, () => ({ text, with: { plan: randomUUID() } })),
  })

  it('has room for a thousand of them, and an end', async () => {
    const { app, inside } = limitsApp()
    void ask(app, asked(1000), ANN.cookie)
    await settled()
    expect(inside()).toBe(1)
    const long = asked(1000, 'x'.repeat(RECORD_OPTIONS_BODY_LIMIT_BYTES / 1000))
    expect(await told(ask(app, long, ANN.cookie))).toEqual({
      ...{ status: 413, body: failure('payload_too_large') },
    })
    expect(inside()).toBe(1)
  })
})

// what the person types is in them: neither is in the address
describe.each([
  ['texts into records', `${PROJECT}/records/thing/options`, RECORD_OPTIONS_BODY_LIMIT_BYTES],
  ['a number looked up', `${PROJECT}/record-search`, RECORD_BODY_LIMIT_BYTES],
])('the body of a request about what was typed: %s', (_name, path, limit) => {
  const KIB = 'x'.repeat(1024)
  const long = Array.from({ length: limit / 1024 + 8 }, () => KIB)

  it('is not read for whoever is not signed in', async () => {
    const { app, inside } = limitsApp()
    const { body, read } = pieces(...long)
    expect((await stream(app, body, {}, path)).status).toBe(401)
    expect([read(), inside()]).toEqual([0, 0])
  })

  it('is measured while it comes, and what is past the limit is not read', async () => {
    const { app, inside } = limitsApp()
    const { body, read } = pieces(...long)
    expect(await told(stream(app, body, { cookie: ANN.cookie }, path))).toEqual({
      ...{ status: 413, body: failure('payload_too_large') },
    })
    expect([read(), inside()]).toEqual([limit + KIB.length, 0])
  })
})

describe('requests at the same time', () => {
  const [batchers, late] = [PEOPLE.slice(0, BATCH_SLOTS.slots), PEOPLE[BATCH_SLOTS.slots] ?? ANN]
  afterEach(() => {
    vi.useRealTimers()
  })

  it('of one person: some that write one record, and one that writes many', async () => {
    expect([WRITES_AT_ONCE, BATCHES_AT_ONCE, BATCH_SLOTS.slots]).toEqual([3, 1, 4])
    const { app, inside } = limitsApp()
    for (const path of [CREATE, CREATE, CREATE, BATCH]) void send(app, ANN, path)
    await settled()
    expect(inside()).toBe(4)
    expect(await told(send(app, ANN, CREATE))).toEqual(BUSY)
    expect(await told(send(app, ANN, BATCH))).toEqual(BUSY)
    // they are counted for each person
    for (const path of [CREATE, BATCH]) void send(app, BEN, path)
    await settled()
    expect(inside()).toBe(6)
  })

  it('four that write many, whoever sends them; one more waits outside, until one is over', async () => {
    const { app, inside, letOut } = limitsApp()
    const open = batchers.map((who) => send(app, who))
    await settled()
    expect(inside()).toBe(4)
    const fifth = send(app, late)
    await settled()
    // no scope, and so no connection
    expect(inside()).toBe(4)
    // one record is not many
    void send(app, late, CREATE)
    await settled()
    expect(inside()).toBe(5)
    letOut()
    expect((await open[0])?.status).toBe(404)
    await settled()
    expect(inside()).toBe(5)
    for (let i = 0; i < 5; i += 1) letOut()
    expect((await fifth).status).toBe(404)
  })

  it('a person may have two waiting, their request and a part of their demo project; not a third', async () => {
    const places = createChangeSlots(BATCH_SLOTS)
    const gate = Promise.withResolvers<undefined>()
    const others = batchers.map(({ id }) => places.run({ key: id, person: id }, () => gate.promise))
    const mine = (): Promise<string> =>
      places.run({ key: late.id, person: late.id }, () => Promise.resolve('in'))
    const two = [mine(), mine()]
    await expect(mine()).rejects.toBeInstanceOf(ChangesBusyError)
    gate.resolve(undefined)
    await Promise.all(others)
    expect(await Promise.all(two)).toEqual(['in', 'in'])
  })

  it('one that waits too long is told so, and has written nothing', async () => {
    vi.useFakeTimers()
    const { app, inside } = limitsApp()
    for (const who of batchers) void send(app, who)
    await vi.advanceTimersByTimeAsync(1)
    const fifth = told(send(app, late))
    await vi.advanceTimersByTimeAsync(BATCH_SLOTS.waitMs)
    expect(await fifth).toEqual(BUSY)
    expect(inside()).toBe(4)
  })

  it('putting the rules to the records that stand takes a place of those that write many', async () => {
    const { app, inside } = limitsApp()
    const apply = (who: Somebody): Promise<Response> => {
      const body = { requestId: randomUUID(), person: who.id, seen: 'a'.repeat(64) }
      return call(app, `${PROJECT}/fills/thing/apply`, { body, cookie: who.cookie })
    }
    void apply(ANN)
    await settled()
    expect(await told(send(app, ANN))).toEqual(BUSY)
    for (const who of PEOPLE.slice(1, BATCH_SLOTS.slots)) void send(app, who)
    await settled()
    void apply(late)
    await settled()
    expect(inside()).toBe(BATCH_SLOTS.slots)
  })

  const count = (app: Hono, { cookie }: Somebody): Promise<Response> =>
    call(app, `${PROJECT}/fills/thing`, { cookie })

  it('counting those the rules would change: one of all people, and nobody who writes waits', async () => {
    expect(COUNT_SLOTS.slots).toBe(1)
    const { app, inside, letOut } = limitsApp()
    const first = count(app, ANN)
    await settled()
    // the same person again and somebody else wait outside, and so without a connection
    const others = [count(app, ANN), count(app, BEN)]
    await settled()
    expect(inside()).toBe(1)
    // one more of a person who has one waiting is too many
    expect(await told(count(app, ANN))).toEqual(BUSY)
    void send(app, ANN)
    await settled()
    expect(inside()).toBe(2)
    letOut()
    expect((await first).status).toBe(404)
    // the one that writes, and the next one that counts
    await settled()
    expect(inside()).toBe(2)
    for (let i = 0; i < 2; i += 1) letOut()
    await settled()
    letOut()
    expect((await Promise.all(others)).map(({ status }) => status)).toEqual([404, 404])
  })

  it('a count that waits too long is told so', async () => {
    vi.useFakeTimers()
    const { app, inside } = limitsApp()
    void count(app, ANN)
    await vi.advanceTimersByTimeAsync(1)
    let isOver = false
    const second = told(count(app, ANN)).finally(() => {
      isOver = true
    })
    await vi.advanceTimersByTimeAsync(COUNT_SLOTS.waitMs - 100)
    expect(isOver).toBe(false)
    await vi.advanceTimersByTimeAsync(200)
    expect(await second).toEqual(BUSY)
    expect(inside()).toBe(1)
  })

  it('whose body does not come take the place of nobody else', async () => {
    const { app, inside } = limitsApp()
    for (const { cookie } of batchers) void stream(app, pieces('{"items":[', null).body, { cookie })
    await settled()
    void send(app, late)
    await settled()
    expect(inside()).toBe(1)
  })
})
