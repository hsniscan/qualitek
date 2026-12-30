// The timer of the server against a real database, through the pool and the role the server has: a
// deleted demo project is gone, on two servers at once, and its neighbour is not touched.
import { randomBytes, randomUUID } from 'node:crypto'
import { withClient } from '@qualitek/db/testing'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createLogger } from '../logger.ts'
import { createDbHarness } from '../test-support/db-harness.ts'
import type { DbHarness } from '../test-support/db-harness.ts'
import { createPgPurgeStep, startDemoPurge } from './purge.ts'

let harness: DbHarness

beforeAll(async () => {
  harness = await createDbHarness()
})
afterAll(() => harness.close())

const DEMO = 'sample_log.1'
const OPERATIONS = 12_000

it('a deleted demo project is removed and the others stay', async () => {
  const [account, user] = [randomUUID(), randomUUID()]
  const projects = {
    gone: [randomUUID(), DEMO, 'now()'],
    'deleted ordinary': [randomUUID(), null, 'now()'],
    'live demo': [randomUUID(), DEMO, 'null'],
  } as const
  await withClient(harness.db.owner, async (owner) => {
    await owner.query(`insert into app_user (id, email, display_name) values ($1, $2, 'Uydurma')`, [
      user,
      `kisi-${randomBytes(6).toString('hex')}@example.test`,
    ])
    await owner.query(`insert into account (id, name, created_by) values ($1, 'Uydurma', $2)`, [
      account,
      user,
    ])
    for (const [id, sample, deleted] of Object.values(projects)) {
      await owner.query(
        `insert into project (id, account_id, name, created_by, demo_sample, deleted_at, deleted_by)
         values ($1, $2, 'Uydurma', $3, $4, ${deleted}, ${deleted === 'null' ? 'null' : '$3'})`,
        [id, account, user, sample],
      )
      await owner.query(
        `insert into operation (account_id, project_id, kind, actor_id, created_by)
         select $1, $2, 'membership', $3, $3 from generate_series(1, ${String(OPERATIONS)})`,
        [account, id, user],
      )
    }

    const lines: { message: string; projectId?: string }[] = []
    const logger = createLogger({
      level: 'debug',
      write: (line) => lines.push(JSON.parse(line) as { message: string }),
    })
    const options = { everyMs: 100, pauseMs: 5, maxFailures: 10 }
    const stops = [1, 2].map(() => startDemoPurge(createPgPurgeStep(harness.pool), logger, options))
    const count = async (table: string, column: string, id: string): Promise<number> => {
      const sql = `select count(*)::int as n from ${table} where ${column} = $1`
      return (await owner.query<{ n: number }>(sql, [id])).rows[0]?.n ?? -1
    }
    try {
      await expect.poll(() => count('project', 'id', projects.gone[0]), { timeout: 30_000 }).toBe(0)
    } finally {
      for (const stop of stops) stop()
    }
    expect(await count('operation', 'project_id', projects.gone[0])).toBe(0)
    for (const kept of [projects['deleted ordinary'], projects['live demo']]) {
      expect(await count('project', 'id', kept[0])).toBe(1)
      expect(await count('operation', 'project_id', kept[0])).toBe(OPERATIONS)
    }
    await expect
      .poll(() => lines.map((line) => [line.message, line.projectId]))
      .toEqual([['demo project purged', projects.gone[0]]])
  })
})
