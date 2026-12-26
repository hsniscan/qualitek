/**
 * Undoing one cell as the page asks for it (decision 0029 §7 and §9: half a second, one at most): alone, and while four
 * people write many records each without a pause, who have all the places there are for that (`BATCH_SLOTS`). Beside it
 * how long another cell of the same person takes, which has a place of its own. Over HTTP, told to wait it asks again
 * when the server has said, as the queue of the page does.
 */
import { randomUUID } from 'node:crypto'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { ScratchDatabase } from '../../db/src/testing/scratch.ts'
import { withClient } from '../../db/src/testing/scratch.ts'
import { createLogger } from '../../apps/api/src/logger.ts'
import { DEFAULT_SERVER_LIMITS, startServer } from '../../apps/api/src/server.ts'
import { createDbHarness } from '../../apps/api/src/test-support/db-harness.ts'
import { TEST_HOST, TEST_ORIGIN } from '../../apps/api/src/test-support/fakes.ts'
import { registerUser } from '../../apps/api/src/test-support/projects.ts'
import type { TestUser } from '../../apps/api/src/test-support/projects.ts'
import { columnsFor } from './lists.ts'
import { accessOf, PARTY, WHO } from './world.ts'
import type { World } from './world.ts'

const LIMIT = { undo: 500, busy: 1000, write: 500 }
/** Records in one request of those that write many. */
const MANY = 1000
const WRITERS = 4

export interface Result {
  readonly name: string
  readonly ms: number
  readonly worst: number
  readonly limit: number
}
export interface Answer {
  readonly status: number
  readonly data: {
    readonly operationId?: string | null
    readonly record?: { readonly version: number } | null
    readonly skipped?: readonly unknown[]
  }
  readonly retryAfter: number
}

/** One request on a connection of its own; without a body it reads. */
export function ask({ port }: AddressInfo, { cookie }: TestUser, path: string, body?: object): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const sent = request(
      {
        ...{ host: '127.0.0.1', port, path, agent: false, method: body === undefined ? 'GET' : 'POST' },
        headers: { host: TEST_HOST, origin: TEST_ORIGIN, cookie, 'content-type': 'application/json' },
      },
      (res) => {
        const parts: Buffer[] = []
        res.on('data', (part: Buffer) => parts.push(part))
        res.on('end', () => {
          const read = JSON.parse(Buffer.concat(parts).toString()) as { data?: Answer['data'] }
          resolve({
            ...{ status: res.statusCode ?? 0, data: read.data ?? {} },
            retryAfter: Number(res.headers['retry-after'] ?? 1),
          })
        })
      },
    )
    sent.on('error', reject)
    sent.end(body === undefined ? undefined : JSON.stringify(body))
  })
}

export const middle = (times: readonly number[]): Pick<Result, 'ms' | 'worst'> => {
  const sorted = times.toSorted((a, b) => a - b)
  return { ms: sorted[Math.floor(sorted.length / 2)] ?? 0, worst: sorted.at(-1) ?? 0 }
}

export async function undoOverHttp(db: ScratchDatabase, at: World, runs: number): Promise<readonly Result[]> {
  const harness = await createDbHarness(db)
  const logger = createLogger({ level: 'error', write: (line) => process.stderr.write(line) })
  const { app } = harness.app({ logger })
  const people: TestUser[] = []
  for (let i = 0; i <= WRITERS; i += 1) people.push(await registerUser(app))
  const welds = await withClient(db.owner, async (client) => {
    await client.query(
      `update project set current_definition_id = (select id from definition_version where project_id = $1) where id = $1`,
      [at.projectId],
    )
    for (const { id } of people)
      await client.query(
        `insert into project_member (account_id, project_id, user_id, party_id, role_keys, created_by)
         values ($1, $2, $3, $4, $5, $3)`,
        [at.accountId, at.projectId, id, WHO.sub.partyId, WHO.sub.roleKeys],
      )
    const { rows } = await client.query<{ id: string; version: number }>(
      `select id, version from record where project_id = $1 and type = 'weld' and party_id = $2 and deleted_at is null
        order by md5(key) limit $3`,
      [at.projectId, PARTY.sub1, WRITERS * MANY + 2],
    )
    return rows
  })
  const [me, ...writers] = people as [TestUser, ...TestUser[]]
  const [mine, other, ...rest] = welds as [(typeof welds)[number], (typeof welds)[number], ...typeof welds]
  const { address, close } = await startServer(app, { hostname: '127.0.0.1', port: 0, limits: DEFAULT_SERVER_LIMITS })
  const project = `/api/projects/${at.projectId}`
  const columns = columnsFor(accessOf(WHO.sub)).slice(0, 200)
  const frame = ({ id }: TestUser): object => ({ requestId: randomUUID(), person: id })
  const versions = new Map(welds.map(({ id, version }) => [id, version]))
  let value = 0

  /** Asks until it is done: told to wait, it waits. */
  const until = async (path: string, body: object): Promise<Answer> => {
    for (;;) {
      const answer = await ask(address, me, path, body)
      if (answer.status === 200) return answer
      if (answer.status !== 503) throw new Error(`${path}: ${String(answer.status)}`)
      waits += 1
      await new Promise((resolve) => setTimeout(resolve, Math.max(1, answer.retryAfter) * 1000))
    }
  }
  let waits = 0
  const write = async (id: string): Promise<Answer> => {
    value = (value % 40) + 1
    const changes = { size_inch: value }
    const body = { ...frame(me), version: versions.get(id), columns, changes }
    const answer = await until(`${project}/records/weld/${id}/update`, body)
    versions.set(id, answer.data.record?.version ?? 0)
    return answer
  }
  const measured = async (): Promise<{ undo: number[]; beside: number[] }> => {
    const [undo, beside]: [number[], number[]] = [[], []]
    for (let i = 0; i < runs; i += 1) {
      const { data } = await write(mine.id)
      if (data.operationId == null) continue
      const start = performance.now()
      const record = { type: 'weld', id: mine.id, columns }
      const undoing = until(`${project}/operations/${data.operationId}/revert`, { ...frame(me), record }).then(
        (answer) => {
          undo.push(performance.now() - start)
          if (answer.data.skipped?.length !== 0) throw new Error('it was not undone')
          versions.set(mine.id, answer.data.record?.version ?? 0)
        },
      )
      await write(other.id)
      beside.push(performance.now() - start)
      await undoing
    }
    return { undo, beside }
  }
  try {
    const one = { type: 'weld', id: mine.id, columns }
    const warm = await write(mine.id)
    const again = await until(`${project}/operations/${warm.data.operationId ?? ''}/revert`, { ...frame(me), record: one })
    versions.set(mine.id, again.data.record?.version ?? 0)
    const alone = await measured()

    let isOver = false
    let batches = 0
    const writing = Promise.all(
      writers.map(async (who, n) => {
        const own = rest.slice(n * MANY, (n + 1) * MANY)
        for (let i = 1; !isOver; i += 1) {
          const items = own.map(({ id }) => ({
            ...{ op: 'update', id, version: versions.get(id), changes: { size_inch: i } },
          }))
          const { status, data } = await ask(address, who, `${project}/records/weld/batch`, {
            ...frame(who),
            ...{ items, columns: [] },
          })
          if (status !== 200 && status !== 503) throw new Error(`batch: ${String(status)}`)
          if (status === 200) batches += 1
          const { written = [] } = data as { written?: readonly { id: string; version: number }[] }
          for (const { id, version } of written) versions.set(id, version)
        }
      }),
    )
    writing.catch(() => (isOver = true))
    await new Promise((resolve) => setTimeout(resolve, 500))
    waits = 0
    const busy = await measured()
    isOver = true
    await writing
    const told = `${String(batches)} toplu iş bitti, ${String(waits)} kez 503`
    return [
      { name: 'Geri alma. Tek hücre, boşken', ...middle(alone.undo), limit: LIMIT.undo },
      { name: `Geri alma. Dört kişi ${String(MANY)}'er kayıt yazarken (${told})`, ...middle(busy.undo), limit: LIMIT.busy },
      { name: 'Geri alma. O sırada başka satıra yazılan hücre', ...middle(busy.beside), limit: LIMIT.write },
    ]
  } finally {
    await close()
    await harness.pool.end()
  }
}
