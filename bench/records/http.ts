/**
 * The page of the weld log as the server answers it (decision 0009: 1 s; decision 0019 §8): the application of
 * apps/api with its own pool on the loaded database, asked over HTTP by people who are signed in. And what it does to
 * the others: while four people read three pages each, somebody of another account asks for something small.
 */
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { ScratchDatabase } from '../../db/src/testing/scratch.ts'
import { withClient } from '../../db/src/testing/scratch.ts'
import { createLogger } from '../../apps/api/src/logger.ts'
import { DEFAULT_SERVER_LIMITS, startServer } from '../../apps/api/src/server.ts'
import { createDbHarness } from '../../apps/api/src/test-support/db-harness.ts'
import { TEST_HOST, TEST_ORIGIN } from '../../apps/api/src/test-support/fakes.ts'
import { newAccount, newProject, registerUser } from '../../apps/api/src/test-support/projects.ts'
import type { TestUser } from '../../apps/api/src/test-support/projects.ts'
import { columnsFor, OWN_ORDER, SCATTERED } from './lists.ts'
import { accessOf, WHO } from './world.ts'
import type { World } from './world.ts'

const LIMIT = { page: 1000, small: 200 }
const LIMIT_HISTORY = 300

interface Result {
  readonly name: string
  readonly ms: number
  readonly worst: number
  readonly limit: number
}

function ask(
  { port }: AddressInfo,
  { cookie }: TestUser,
  path: string,
  body?: object,
): Promise<{ readonly status: number; readonly bytes: number; readonly ms: number }> {
  const start = performance.now()
  return new Promise((resolve, reject) => {
    const sent = request(
      {
        ...{ host: '127.0.0.1', port, path, agent: false, method: body === undefined ? 'GET' : 'POST' },
        headers: { host: TEST_HOST, origin: TEST_ORIGIN, cookie, 'content-type': 'application/json' },
      },
      (res) => {
        let bytes = 0
        res.on('data', (part: Buffer) => (bytes += part.length))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, bytes, ms: performance.now() - start }))
      },
    )
    sent.on('error', reject)
    sent.end(body === undefined ? undefined : JSON.stringify(body))
  })
}

const middle = (times: readonly number[]): Pick<Result, 'ms' | 'worst'> => {
  const sorted = times.toSorted((a, b) => a - b)
  return { ms: sorted[Math.floor(sorted.length / 2)] ?? 0, worst: sorted.at(-1) ?? 0 }
}

/** Leaves the database with four people more. */
export async function httpLines(db: ScratchDatabase, at: World, runs: number): Promise<readonly Result[]> {
  const harness = await createDbHarness(db)
  // an answer that is an error stops the bench: why is in the log alone
  const logger = createLogger({ level: 'error', write: (line) => process.stderr.write(line) })
  const { app } = harness.app({ logger })
  const people = new Map<keyof typeof WHO, TestUser>()
  for (const key of Object.keys(WHO) as (keyof typeof WHO)[]) people.set(key, await registerUser(app))
  await withClient(db.owner, async (client) => {
    await client.query(
      `update project set current_definition_id = (select id from definition_version where project_id = $1) where id = $1`,
      [at.projectId],
    )
    for (const [key, { id }] of people)
      await client.query(
        `insert into project_member (account_id, project_id, user_id, party_id, role_keys, created_by)
         values ($1, $2, $3, $4, $5, $3)`,
        [at.accountId, at.projectId, id, WHO[key].partyId, WHO[key].roleKeys],
      )
  })
  const stranger = await registerUser(app)
  const theirs = await newProject(app, stranger, await newAccount(app, stranger, 'Başka Firma'), 'Başka Proje')
  const { address, close } = await startServer(app, { hostname: '127.0.0.1', port: 0, limits: DEFAULT_SERVER_LIMITS })
  try {
    const list = async (key: keyof typeof WHO, sort: object): Promise<{ readonly status: number; readonly ms: number; readonly bytes: number }> => {
      const body = { columns: columnsFor(accessOf(WHO[key])), sort, limit: 200 }
      const user = people.get(key)
      if (user === undefined) throw new Error('nobody')
      const answer = await ask(address, user, `/api/projects/${at.projectId}/records/weld/query`, body)
      if (answer.status !== 200 && answer.status !== 503) throw new Error(`${key}: ${String(answer.status)}`)
      return answer
    }
    const names = { sub: 'Taşeron', lab: 'NDT firması', both: 'İki izin', wide: 'Bütün kayıtları gören' }
    const results: Result[] = []
    for (const key of Object.keys(names) as (keyof typeof names)[])
      for (const [order, sort] of [['Weld log sırası', OWN_ORDER], ['dağılmış', SCATTERED]] as const) {
        const first = await list(key, sort)
        const times: number[] = []
        for (let i = 0; i < runs; i += 1) times.push((await list(key, sort)).ms)
        const size = `${(first.bytes / 1024).toFixed(0)} KB`
        results.push({ name: `HTTP. ${names[key]}: 200 satır, ${order} (${size})`, ...middle(times), limit: LIMIT.page })
      }
    let isOver = false
    let [given, busy, refused] = [0, 0, 0]
    const readers = [...people.keys()].flatMap((key) =>
      [1, 2, 3].map(async () => {
        while (!isOver) (await list(key, OWN_ORDER)).status === 200 ? (given += 1) : (busy += 1)
      }),
    )
    const reading = Promise.all(readers)
    // told when it is awaited: thrown before that it would end the program, and the database would stay
    reading.catch(() => (isOver = true))
    const small: number[] = []
    for (let i = 0; i < 40; i += 1) {
      const { status, ms } = await ask(address, stranger, `/api/projects/${theirs}`)
      if (status !== 200) refused += 1
      small.push(ms)
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    isOver = true
    await reading
    const beside = `${String(given)} sayfa verildi, ${String(busy)} kez 503; küçük isteğe ${String(refused)} ret`
    results.push({ name: `HTTP. Dört kişi üçer sayfa okurken başka firmanın küçük isteği (${beside})`, ...middle(small), limit: LIMIT.small })
    return results
  } finally {
    await close()
    for (const pool of [harness.pool]) await pool.end()
  }
}

/** The first page of the history of a record, as the panel asks for it (decision 0029 §9: 1 s with the network). */
export async function historyOverHttp(db: ScratchDatabase, at: World, weld: string, runs: number): Promise<Result> {
  const harness = await createDbHarness(db)
  const logger = createLogger({ level: 'error', write: (line) => process.stderr.write(line) })
  const { app } = harness.app({ logger })
  const user = await registerUser(app)
  await withClient(db.owner, async (client) => {
    await client.query(
      `update project set current_definition_id = (select id from definition_version where project_id = $1) where id = $1`,
      [at.projectId],
    )
    await client.query(
      `insert into project_member (account_id, project_id, user_id, party_id, role_keys, created_by)
       values ($1, $2, $3, $4, $5, $3)`,
      [at.accountId, at.projectId, user.id, WHO.sub.partyId, WHO.sub.roleKeys],
    )
  })
  const { address, close } = await startServer(app, { hostname: '127.0.0.1', port: 0, limits: DEFAULT_SERVER_LIMITS })
  try {
    const times: number[] = []
    let size = 0
    // the first one also reads the definition, which the server keeps
    for (let i = 0; i <= runs; i += 1) {
      const { status, ms, bytes } = await ask(address, user, `/api/projects/${at.projectId}/records/weld/${weld}/history`)
      if (status !== 200) throw new Error(`history: ${String(status)}`)
      if (i > 0) times.push(ms)
      size = bytes
    }
    const name = `Geçmiş. HTTP, taşeron: ilk 50 değişiklik (${(size / 1024).toFixed(0)} KB)`
    return { name, ...middle(times), limit: LIMIT_HISTORY }
  } finally {
    await close()
    await harness.pool.end()
  }
}
