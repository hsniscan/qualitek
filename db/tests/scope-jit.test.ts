// Every scope of a project turns the compilation of statements off (decision 0019 §1): the large ones
// that read records would be compiled for much longer than they run. For this transaction only.
import { randomUUID } from 'node:crypto'
import { sql } from 'kysely'
import pg from 'pg'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { installedFirm } from './helpers/people.ts'
import type { Firm } from './helpers/membership.ts'
import { createKysely } from '../src/kysely.ts'
import { runInProjectScope } from '../src/scope.ts'
import type { ScopeRequest } from '../src/scope.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let app: pg.Client
let pool: pg.Pool
let at: Firm

beforeAll(async () => {
  db = await createScratchDatabase()
  app = await db.app()
  at = await installedFirm(app)
  // one connection, so that what a scope leaves behind would be found; on, whatever the server says
  pool = new pg.Pool({ ...db.appConfig, max: 1, options: '-c jit=on' })
})
afterAll(async () => {
  await pool.end()
  await teardown([app], db)
})

const jit = async (): Promise<string | undefined> =>
  (await pool.query<{ jit: string }>('show jit')).rows[0]?.jit

const inScope = (more: Pick<ScopeRequest, 'mode' | 'projectLock'>): Promise<unknown> =>
  runInProjectScope(
    createKysely(pool),
    { tokenHash: at.boss.token, userId: at.boss.id, projectId: at.projectId, ...more },
    async (tx) => (await sql<{ jit: string }>`show jit`.execute(tx)).rows[0]?.jit,
  )

it.each([
  ['one that reads', { mode: 'read' }],
  ['one that writes', { mode: 'write' }],
  ['one that writes records and waits for its turn', { mode: 'write', projectLock: 'share' }],
] as const)('%s', async (_name, more) => {
  expect(await jit()).toBe('on')
  expect(await inScope(more)).toEqual({ value: 'off' })
  expect(await jit()).toBe('on')
})

it('a project nobody lets the person into changes nothing', async () => {
  const request = { tokenHash: at.boss.token, userId: at.boss.id, projectId: randomUUID() }
  const run = runInProjectScope(createKysely(pool), { ...request, mode: 'read' }, () =>
    Promise.resolve(1),
  )
  expect(await run).toBeNull()
  expect(await jit()).toBe('on')
})
