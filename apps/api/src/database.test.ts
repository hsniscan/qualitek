import { createServer, type Server, type Socket } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { createDatabase, DEFAULT_POOL_OPTIONS, type Database } from './database.ts'
import { createLogger, type Logger } from './logger.ts'

const silentLogger: Logger = createLogger({ level: 'error', write: () => undefined })

const FAST_TIMEOUTS = {
  ...DEFAULT_POOL_OPTIONS,
  max: 1,
  connectTimeoutMs: 300,
  queryTimeoutMs: 200,
} as const

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (address === null || typeof address === 'string') reject(new Error('no port'))
      else resolve(address.port)
    })
  })
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => {
      resolve()
    })
  })
}

/** Returns a TCP port that was free a moment ago and has nothing listening on it now. */
async function closedPort(): Promise<number> {
  const server = createServer()
  const port = await listen(server)
  await closeServer(server)
  return port
}

// Minimal PostgreSQL wire protocol frames (protocol 3.0).
const frame = (type: string, body: Buffer): Buffer => {
  const header = Buffer.alloc(5)
  header.write(type, 0, 'latin1')
  header.writeInt32BE(body.length + 4, 1)
  return Buffer.concat([header, body])
}
const authenticationOk = (): Buffer => frame('R', Buffer.from([0, 0, 0, 0]))
const readyForQuery = (): Buffer => frame('Z', Buffer.from('I', 'latin1'))
const commandComplete = (): Buffer => frame('C', Buffer.from('SELECT 1\0', 'latin1'))

interface FakePostgres {
  readonly port: number
  readonly stop: () => Promise<void>
  /** When false, the server completes the login handshake but never answers a query. */
  answerQueries: boolean
}

/** A fake server that accepts the login and then answers (or silently ignores) every query. */
async function fakePostgres(): Promise<FakePostgres> {
  const sockets = new Set<Socket>()
  const state = { answerQueries: false }
  const server = createServer((socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => undefined)
    let loggedIn = false
    socket.on('data', (chunk) => {
      if (!loggedIn) {
        loggedIn = true
        socket.write(Buffer.concat([authenticationOk(), readyForQuery()]))
        return
      }
      if (chunk[0] === 0x51 /* 'Q' */ && state.answerQueries) {
        socket.write(Buffer.concat([commandComplete(), readyForQuery()]))
      }
    })
  })
  const port = await listen(server)
  const stop = async (): Promise<void> => {
    for (const socket of sockets) socket.destroy()
    await closeServer(server)
  }
  return Object.assign(state, { port, stop })
}

const config = (port: number): Parameters<typeof createDatabase>[0] => ({
  host: '127.0.0.1',
  port,
  user: 'nobody',
  password: 'not-a-secret',
  database: 'none',
})

let cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups) await cleanup()
  cleanups = []
})

function track(database: Database, stopServer?: () => Promise<void>): Database {
  cleanups = [
    ...cleanups,
    async () => {
      await database.close()
      if (stopServer) await stopServer()
    },
  ]
  return database
}

describe('createDatabase', () => {
  it('resolves false (does not throw or crash) when no database listens', async () => {
    const lines: string[] = []
    const logger = createLogger({ level: 'debug', write: (line) => lines.push(line) })
    const database = track(createDatabase(config(await closedPort()), logger, FAST_TIMEOUTS))

    await expect(database.probe()).resolves.toBe(false)
    expect(lines.join('')).not.toContain('not-a-secret')
    // Only the error class is logged, never the driver's message.
    expect(lines.join('')).toContain('"sqlstate":"ECONNREFUSED"')
    expect(lines.join('')).not.toContain('connect ECONNREFUSED')
  })

  it('answers true against a server that completes the query', async () => {
    const fake = await fakePostgres()
    fake.answerQueries = true
    const database = track(
      createDatabase(config(fake.port), silentLogger, FAST_TIMEOUTS),
      fake.stop,
    )

    await expect(database.probe()).resolves.toBe(true)
  })

  it('gives up on a query that never gets an answer and recovers on the next probe', async () => {
    const fake = await fakePostgres()
    const database = track(
      createDatabase(config(fake.port), silentLogger, FAST_TIMEOUTS),
      fake.stop,
    )

    const started = Date.now()
    await expect(database.probe()).resolves.toBe(false)
    expect(Date.now() - started).toBeLessThan(2000)

    fake.answerQueries = true
    await expect(database.probe()).resolves.toBe(true)
  })

  it('survives a checked-out connection that drops (pg emits error with no pool listener)', async () => {
    const fake = await fakePostgres()
    fake.answerQueries = true
    const lines: string[] = []
    const logger = createLogger({ level: 'debug', write: (line) => lines.push(line) })
    const database = track(createDatabase(config(fake.port), logger, FAST_TIMEOUTS))
    const client = await database.pool.connect()
    try {
      const ended = new Promise<void>((resolve) =>
        client.once('end', () => {
          resolve()
        }),
      )
      // Without a listener of its own, this 'error' event would end the process.
      expect(client.listenerCount('error')).toBeGreaterThan(0)
      await fake.stop()
      await ended
    } finally {
      client.release(true)
      await fake.stop()
    }
    expect(lines.join('')).toContain('database connection error')
    expect(lines.join('')).toContain('"kind":"pg_connection_lost"')
    expect(lines.filter((line) => line.includes('database'))).toHaveLength(1)
  })

  it('logs one line, not two, when an idle connection drops', async () => {
    const fake = await fakePostgres()
    fake.answerQueries = true
    const lines: string[] = []
    const logger = createLogger({ level: 'debug', write: (line) => lines.push(line) })
    const database = track(createDatabase(config(fake.port), logger, FAST_TIMEOUTS))
    const client = await database.pool.connect()
    const ended = new Promise<void>((resolve) =>
      client.once('end', () => {
        resolve()
      }),
    )
    client.release()
    expect(database.pool.idleCount).toBe(1)
    await fake.stop()
    await ended
    // Both listeners have run by now; let any late emission land before counting.
    await new Promise((resolve) => setImmediate(resolve))
    expect(lines.filter((line) => line.includes('database'))).toHaveLength(1)
    expect(lines.join('')).toContain('"kind":"pg_connection_lost"')
  })
})
