// HTTP server limits (L1): a client that sends its headers or its body too slowly is cut off,
// and connections past the limit are refused. Run on a real socket with short limits; the
// defaults are checked by value.
import { randomUUID } from 'node:crypto'
import { connect, type Socket } from 'node:net'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_SERVER_LIMITS,
  serverOptions,
  startServer,
  type ServerLimits,
  type StartedServer,
} from './server.ts'
import { scriptedStore, someUser, TEST_HOST, TEST_ORIGIN, testApp } from './test-support/fakes.ts'

let started: StartedServer | undefined

afterEach(async () => {
  await started?.close()
  started = undefined
})

const SHORT: ServerLimits = {
  headersTimeoutMs: 300,
  requestTimeoutMs: 700,
  keepAliveTimeoutMs: 200,
  connectionsCheckingIntervalMs: 50,
  maxConnections: 1000,
}

async function start(limits: ServerLimits, app = testApp()): Promise<number> {
  started = await startServer(app, { hostname: '127.0.0.1', port: 0, limits })
  return (started.server.address() as AddressInfo).port
}

interface Outcome {
  readonly reply: string
  readonly closedAfterMs: number
}

/** Opens a socket, writes `chunks` (one each `gapMs`), and resolves when the server closes it. */
function slowClient(port: number, chunks: readonly string[], gapMs: number): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    let reply = ''
    const socket: Socket = connect(port, '127.0.0.1')
    const timers: NodeJS.Timeout[] = []
    socket.setEncoding('utf8')
    socket.on('data', (data: string) => {
      reply += data
    })
    socket.on('error', () => undefined)
    socket.on('close', () => {
      for (const t of timers) clearTimeout(t)
      resolve({ reply, closedAfterMs: Date.now() - started })
    })
    chunks.forEach((chunk, i) => {
      timers.push(
        setTimeout(() => {
          if (!socket.destroyed) socket.write(chunk)
        }, i * gapMs),
      )
    })
    timers.push(
      setTimeout(() => {
        socket.destroy()
        reject(new Error('the server never closed the connection'))
      }, 5000),
    )
  })
}

describe('server limits', () => {
  it('defaults: headers 10 s, whole request 30 s, keep-alive 5 s, 1000 connections', () => {
    expect(DEFAULT_SERVER_LIMITS).toEqual({
      headersTimeoutMs: 10_000,
      requestTimeoutMs: 30_000,
      keepAliveTimeoutMs: 5_000,
      connectionsCheckingIntervalMs: 1_000,
      maxConnections: 1000,
    })
    expect(serverOptions(DEFAULT_SERVER_LIMITS)).toEqual({
      headersTimeout: 10_000,
      requestTimeout: 30_000,
      keepAliveTimeout: 5_000,
      connectionsCheckingInterval: 1_000,
    })
  })

  it('cuts off a client that never finishes its headers', async () => {
    const port = await start(SHORT)
    const outcome = await slowClient(
      port,
      ['GET /api/health HTTP/1.1\r\n', 'Host: 127.0.0.1:4700\r\n', 'X-Slow: 1\r\n'],
      100,
    )
    expect(outcome.reply).toMatch(/^HTTP\/1\.1 408 /)
    expect(outcome.closedAfterMs).toBeLessThan(1500)
  })

  it('cuts off a client that sends its body too slowly', async () => {
    const port = await start(SHORT)
    const head =
      'POST /api/auth/login HTTP/1.1\r\nHost: 127.0.0.1:4700\r\n' +
      'Content-Type: application/json\r\nOrigin: http://127.0.0.1:4700\r\n' +
      'Content-Length: 100\r\n\r\n'
    // Headers arrive at once; then one byte every 150 ms, never reaching 100 bytes in time.
    const outcome = await slowClient(port, [head, ...Array.from({ length: 30 }, () => ' ')], 150)
    expect(outcome.closedAfterMs).toBeGreaterThanOrEqual(SHORT.requestTimeoutMs - 50)
    expect(outcome.closedAfterMs).toBeLessThan(2500)
  })

  describe('a large body that says no length', () => {
    const LONG: ServerLimits = { ...SHORT, requestTimeoutMs: 4000 }
    const headOf = (more: readonly string[] = []): string =>
      [
        `POST /api/projects/${randomUUID()}/records/thing/batch HTTP/1.1`,
        ...[`Host: ${TEST_HOST}`, `Origin: ${TEST_ORIGIN}`, 'Content-Type: application/json'],
        ...['Transfer-Encoding: chunked', ...more, '', ''],
      ].join('\r\n')
    const mib = 1024 * 1024
    const PIECE = `${mib.toString(16)}\r\n${'x'.repeat(mib)}\r\n`

    it('of a stranger is answered before any of it came', async () => {
      const { reply, closedAfterMs } = await slowClient(await start(LONG), [headOf()], 0)
      expect(reply).toMatch(/^HTTP\/1\.1 401 /)
      expect(closedAfterMs).toBeLessThan(2000)
    })

    it('that goes past the limit is answered although it never ends', async () => {
      const store = scriptedStore({ sessionUser: () => Promise.resolve(someUser()) })
      const port = await start(LONG, testApp({ store }))
      const cookie = `Cookie: qk_session=${'A'.repeat(43)}`
      const sent = [headOf([cookie]), PIECE, PIECE, PIECE]
      const { reply, closedAfterMs } = await slowClient(port, sent, 5)
      expect(reply).toMatch(/^HTTP\/1\.1 413 /)
      expect(reply).toContain('payload_too_large')
      expect(closedAfterMs).toBeLessThan(3000)
    })
  })

  it('refuses connections beyond maxConnections', async () => {
    const port = await start({
      ...SHORT,
      headersTimeoutMs: 3000,
      requestTimeoutMs: 3000,
      maxConnections: 2,
    })
    const held = [connect(port, '127.0.0.1'), connect(port, '127.0.0.1')]
    await Promise.all(held.map((s) => new Promise((resolve) => s.once('connect', resolve))))
    await new Promise((resolve) => setTimeout(resolve, 100))
    const third = await slowClient(
      port,
      ['GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:4700\r\n\r\n'],
      0,
    )
    expect(third.reply).toBe('')
    expect(third.closedAfterMs).toBeLessThan(1000)
    for (const s of held) s.destroy()
  })
})
