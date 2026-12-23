// The project scope against a real database (decision 0011 §4): test-only routes registered with
// projectRoute on a test app (never in production code) show that a handler sees only its own
// project, that a failed handler leaves nothing behind (no write, no scope on the pooled
// connection), that parallel requests on a small pool never see each other's scope, that a killed
// connection does not leak, that read routes cannot write and that scopes do not nest.
import { randomUUID } from 'node:crypto'
import {
  createKysely,
  NestedScopeError,
  runInProjectScope,
  sql,
  type ScopeRequest,
} from '@qualitek/db/query'
import { withClient } from '@qualitek/db/testing'
import { Hono } from 'hono'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AuthEnv } from '../auth/routes.ts'
import { cookieSettings, tokenHashFromCookie } from '../auth/session-token.ts'
import { TEST_ORIGIN, call, testReader } from '../test-support/fakes.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import {
  asOwner,
  newAccount,
  newProject,
  registerUser,
  type TestUser,
} from '../test-support/projects.ts'
import { createChangeSlots } from './change-slots.ts'
import { projectRoute, replyOk, type ProjectRouteSpec, type ScopeRunner } from './project-route.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}

let user: TestUser
let stranger: TestUser
let p1: string
let p2: string
let foreign: string

beforeAll(async () => {
  h = await createDbHarness()
  const { app } = h.app()
  user = await registerUser(app)
  stranger = await registerUser(app)
  const account = await newAccount(app, user, 'Kapsam Firma')
  p1 = await newProject(app, user, account, 'Kapsam Bir')
  p2 = await newProject(app, user, account, 'Kapsam İki')
  const other = await newAccount(app, stranger, 'Yabancı Firma')
  foreign = await newProject(app, stranger, other, 'Yabancı Proje')
  // Two parties in each project, made by the owner (3b has no endpoint for parties).
  await asOwner(h.db, [
    [
      `insert into party (account_id, project_id, key, name, kind, created_by)
       select p.account_id, p.id, k, 'Taraf ' || k, 'subcontractor', $2
         from project p cross join (values ('t1'), ('t2')) as v(k)
        where p.id = any($1::uuid[])`,
      [[p1, p2, foreign], user.id],
    ],
  ])
})

afterAll(async () => {
  await h?.close()
})

const tokenHashOf = (u: TestUser): Buffer => {
  const hash = tokenHashFromCookie(u.token)
  if (hash === null) throw new Error('no token')
  return hash
}

/** The test app with extra routes registered through projectRoute on the given scope runner. */
function appWithRoutes(
  runScope: ScopeRunner,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- specs of different input types
  specs: readonly ProjectRouteSpec<any, any>[],
): Hono {
  const { app } = harness().app({ projects: { runScope } })
  const extra = new Hono<AuthEnv>()
  const cookie = cookieSettings(TEST_ORIGIN)
  const changes = createChangeSlots()
  const deps = { sessions: harness().store, cookie, runScope, changes, reader: testReader() }
  for (const spec of specs) projectRoute(extra, deps, spec)
  app.route('/', extra)
  return app
}

const runnerOn = (pool: pg.Pool): ScopeRunner => {
  const kysely = createKysely(pool)
  return (request, fn) => runInProjectScope(kysely, request, fn)
}

interface Probe {
  readonly projectSetting: string
  readonly accountSetting: string
  readonly readOnly: string
  readonly isolation: string
  readonly projects: string[]
  readonly parties: string[]
  readonly otherProjects: number
  readonly otherParties: number
}

/** Reads project and party without a WHERE, and with another project's id. */
const probe = (other: () => string): ProjectRouteSpec<undefined, undefined> => ({
  method: 'get',
  path: '/test/probe',
  mode: 'read',
  access: { kind: 'project' },
  handler: async (tx, scope) => {
    await sql`select pg_catalog.pg_sleep(0.002)`.execute(tx)
    const settings = await sql<{ p: string; a: string; ro: string; iso: string }>`
      select current_setting('app.project_id') as p, current_setting('app.account_id') as a,
             current_setting('transaction_read_only') as ro,
             current_setting('transaction_isolation') as iso`.execute(tx)
    const projects = await tx.selectFrom('project').select('id').execute()
    const parties = await sql<{ project_id: string }>`select project_id from party`.execute(tx)
    const otherId = other()
    const otherProjects = await tx
      .selectFrom('project')
      .select('id')
      .where('id', '=', otherId)
      .execute()
    const otherParties = await sql<{ n: number }>`
      select count(*)::int as n from party where project_id = ${otherId}::uuid`.execute(tx)
    const s = settings.rows[0]
    return replyOk({
      projectSetting: s?.p,
      accountSetting: s?.a,
      readOnly: s?.ro,
      isolation: s?.iso,
      projects: projects.map((p) => p.id),
      parties: [...new Set(parties.rows.map((r) => r.project_id))],
      otherProjects: otherProjects.length,
      otherParties: otherParties.rows[0]?.n,
      scopeProject: scope.projectId,
    })
  },
})

const writeThenThrow: ProjectRouteSpec<{ name: string }, undefined> = {
  method: 'post',
  path: '/test/write-then-throw',
  mode: 'write',
  access: { kind: 'account_owner' },
  validate: (body) =>
    typeof body['name'] === 'string'
      ? { ok: true, value: { name: body['name'] } }
      : { ok: false, fields: [{ field: 'name', rule: 'required' }] },
  handler: async (tx, scope, input) => {
    const updated = await tx
      .updateTable('project')
      .set({ name: input.name })
      .where('id', '=', scope.projectId)
      .executeTakeFirst()
    if (updated.numUpdatedRows !== 1n) throw new Error('not updated')
    throw new Error('handler failed after writing')
  },
}

const readThatWrites: ProjectRouteSpec<undefined, undefined> = {
  method: 'get',
  path: '/test/read-that-writes',
  mode: 'read',
  access: { kind: 'project' },
  handler: async (tx, scope) => {
    await tx
      .updateTable('project')
      .set({ name: 'Yazılmamalı' })
      .where('id', '=', scope.projectId)
      .execute()
    return replyOk(null)
  },
}

const projectName = async (id: string): Promise<string | undefined> =>
  withClient(harness().db.owner, async (owner) => {
    const r = await owner.query<{ name: string }>('select name from project where id = $1', [id])
    return r.rows[0]?.name
  })

const settingOn = async (pool: pg.Pool): Promise<string> => {
  const r = await pool.query<{ p: string | null; a: string | null }>(
    "select current_setting('app.project_id', true) as p, current_setting('app.account_id', true) as a",
  )
  return `${r.rows[0]?.p ?? ''}${r.rows[0]?.a ?? ''}`
}

const get = (app: Hono, project: string, path: string, u: TestUser = user): Promise<Response> =>
  call(app, `/api/projects/${project}${path}`, { cookie: u.cookie })

describe('the pool', () => {
  it('ends a session idle in a transaction after 10 s', async () => {
    const r = await harness().pool.query<{ idle_in_transaction_session_timeout: string }>(
      'show idle_in_transaction_session_timeout',
    )
    expect(r.rows[0]?.idle_in_transaction_session_timeout).toBe('10s')
  })
})

describe('a handler sees only its own project', () => {
  it('(a, b) reads without a WHERE return its rows only; another project id returns nothing', async () => {
    const app = appWithRoutes(harness().runScope, [probe(() => p2)])
    const res = await get(app, p1, '/test/probe')
    expect(res.status).toBe(200)
    const body = (await res.json()) as { data: Probe }
    expect(body.data).toMatchObject({
      projectSetting: p1,
      readOnly: 'on',
      isolation: 'repeatable read',
      projects: [p1],
      parties: [p1],
      otherProjects: 0,
      otherParties: 0,
    })
    // The stranger cannot enter: nothing runs.
    expect((await get(app, p1, '/test/probe', stranger)).status).toBe(404)
    expect((await get(app, foreign, '/test/probe')).status).toBe(404)
  })

  it('a write route runs READ WRITE and READ COMMITTED: under a lock it sees what was there last', async () => {
    const modes: string[] = []
    const app = appWithRoutes(harness().runScope, [
      {
        method: 'post',
        path: '/test/mode',
        mode: 'write',
        access: { kind: 'account_owner' },
        validate: () => ({ ok: true, value: undefined }),
        handler: async (tx) => {
          const r = await sql<{ ro: string; iso: string }>`
            select current_setting('transaction_read_only') as ro,
                   current_setting('transaction_isolation') as iso`.execute(tx)
          modes.push(`${r.rows[0]?.ro ?? ''} ${r.rows[0]?.iso ?? ''}`)
          return replyOk(null)
        },
      },
    ])
    const res = await call(app, `/api/projects/${p1}/test/mode`, { body: {}, cookie: user.cookie })
    expect(res.status).toBe(200)
    expect(modes).toEqual(['off read committed'])
  })
})

describe('a failed handler leaves nothing behind', () => {
  it('(c) the write is rolled back and the pooled connection carries no scope', async () => {
    const pool = harness().extraPool({ max: 1 })
    const app = appWithRoutes(runnerOn(pool), [writeThenThrow])
    const before = await projectName(p1)
    const res = await call(app, `/api/projects/${p1}/test/write-then-throw`, {
      body: { name: 'Geri alınmalı' },
      cookie: user.cookie,
    })
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({
      success: false,
      data: null,
      error: { code: 'internal_error' },
    })
    expect(await projectName(p1)).toBe(before)
    // One connection only: the next statement runs on the connection the request used.
    expect(await settingOn(pool)).toBe('')
  })

  it('an error reply rolls the write back and still answers with that reply; only success commits', async () => {
    const pool = harness().extraPool({ max: 1 })
    const writeThenReply: ProjectRouteSpec<{ name: string; reply: string }, undefined> = {
      method: 'post',
      path: '/test/write-then-reply',
      mode: 'write',
      access: { kind: 'account_owner' },
      validate: (body) =>
        typeof body['name'] === 'string' && typeof body['reply'] === 'string'
          ? { ok: true, value: { name: body['name'], reply: body['reply'] } }
          : { ok: false, fields: [] },
      handler: async (tx, scope, input) => {
        await tx
          .updateTable('project')
          .set({ name: input.name })
          .where('id', '=', scope.projectId)
          .execute()
        if (input.reply === 'conflict') {
          return { ok: false, status: 409, code: 'conflict', details: { n: 1 } }
        }
        if (input.reply === 'throw') throw new Error('handler failed after writing')
        return replyOk({ name: input.name }, 201)
      },
    }
    const app = appWithRoutes(runnerOn(pool), [writeThenReply])
    const post = (name: string, reply: string): Promise<Response> =>
      call(app, `/api/projects/${p1}/test/write-then-reply`, {
        body: { name, reply },
        cookie: user.cookie,
      })
    const before = await projectName(p1)

    const refused = await post('Hata cevabı', 'conflict')
    expect(refused.status).toBe(409)
    expect(await refused.json()).toEqual({
      success: false,
      data: null,
      error: { code: 'conflict', details: { n: 1 } },
    })
    expect(await projectName(p1)).toBe(before)
    expect(await settingOn(pool)).toBe('')

    const thrown = await post('Atılan hata', 'throw')
    expect(thrown.status).toBe(500)
    expect(await projectName(p1)).toBe(before)

    const done = await post('Onaylanan ad', 'ok')
    expect(done.status).toBe(201)
    expect(await projectName(p1)).toBe('Onaylanan ad')
    expect(await settingOn(pool)).toBe('')

    // Put the name back for the other tests.
    expect((await post(before ?? 'Kapsam Bir', 'ok')).status).toBe(201)
  })

  it('(f) a read route that writes fails (read-only transaction) and writes nothing', async () => {
    const app = appWithRoutes(harness().runScope, [readThatWrites])
    const before = await projectName(p1)
    const res = await get(app, p1, '/test/read-that-writes')
    expect(res.status).toBe(500)
    expect(await projectName(p1)).toBe(before)
  })
})

describe('parallel requests on a small pool', () => {
  it('(d) 50 requests alternating between two projects on 2 connections never cross', async () => {
    const pool = harness().extraPool({ max: 2 })
    let other = p2
    const app = appWithRoutes(runnerOn(pool), [probe(() => other)])
    other = '00000000-0000-4000-8000-000000000000'
    const targets = Array.from({ length: 50 }, (_, i) => (i % 2 === 0 ? p1 : p2))
    const answers = await Promise.all(
      targets.map(async (project) => {
        const res = await get(app, project, '/test/probe')
        expect(res.status).toBe(200)
        return { project, data: ((await res.json()) as { data: Probe }).data }
      }),
    )
    for (const { project, data } of answers) {
      expect(data.projectSetting).toBe(project)
      expect(data.projects).toEqual([project])
      expect(data.parties).toEqual([project])
    }
    for (let i = 0; i < 4; i += 1) expect(await settingOn(pool)).toBe('')
  })
})

describe('a connection killed in the middle of a request', () => {
  it('(e) the request fails without leaking and the pool hands out no scope afterwards', async () => {
    const pool = harness().extraPool({ max: 2 })
    let reportPid: (pid: number) => void = () => undefined
    const pid = new Promise<number>((resolve) => {
      reportPid = resolve
    })
    const app = appWithRoutes(runnerOn(pool), [
      {
        method: 'get',
        path: '/test/slow',
        mode: 'read',
        access: { kind: 'project' },
        handler: async (tx) => {
          const r = await sql<{ pid: number }>`select pg_catalog.pg_backend_pid() as pid`.execute(
            tx,
          )
          reportPid(r.rows[0]?.pid ?? 0)
          await sql`select pg_catalog.pg_sleep(4)`.execute(tx)
          return replyOk('never')
        },
      },
    ])
    const pending = get(app, p1, '/test/slow')
    const backend = await pid
    await withClient(harness().db.owner, (owner) =>
      owner.query('select pg_terminate_backend($1)', [backend]),
    )
    const res = await pending
    expect([500, 503]).toContain(res.status)
    const text = await res.text()
    expect(text).not.toContain(p1)
    expect(text).not.toContain('terminat')
    for (let i = 0; i < 20; i += 1) expect(await settingOn(pool)).toBe('')
  })
})

describe('a connection lost between two statements of a request', () => {
  it('answers 503, writes nothing and the next request works', async () => {
    const pool = harness().extraPool({ max: 1 })
    let kill = true
    const app = appWithRoutes(runnerOn(pool), [
      {
        method: 'post',
        path: '/test/lost',
        mode: 'write',
        access: { kind: 'account_owner' },
        validate: () => ({ ok: true, value: undefined }),
        handler: async (tx, scope) => {
          const rename = tx.updateTable('project').set({ name: 'Yarım' })
          await rename.where('id', '=', scope.projectId).execute()
          if (kill) {
            const r = await sql<{ pid: number }>`select pg_catalog.pg_backend_pid() as pid`.execute(
              tx,
            )
            await withClient(harness().db.owner, (owner) =>
              owner.query('select pg_terminate_backend($1)', [r.rows[0]?.pid]),
            )
            // The connection notices while no statement is running.
            await new Promise((resolve) => setTimeout(resolve, 200))
          }
          await sql`select 1`.execute(tx)
          return { ok: false, status: 409, code: 'conflict' }
        },
      },
    ])
    const send = (): Promise<Response> =>
      call(app, `/api/projects/${p1}/test/lost`, { body: {}, cookie: user.cookie })
    const before = await projectName(p1)
    const lost = await send()
    expect(lost.status).toBe(503)
    expect(await lost.json()).toMatchObject({ error: { code: 'service_busy' } })
    expect(await projectName(p1)).toBe(before)
    kill = false
    expect((await send()).status).toBe(409)
  })
})

describe('scopes do not nest', () => {
  const request = (): ScopeRequest => ({
    tokenHash: tokenHashOf(user),
    userId: user.id,
    projectId: p1,
    mode: 'write',
  })

  it('(g) a scope opened inside a scope throws and the outer one rolls back', async () => {
    const kysely = harness().kysely
    const before = await projectName(p1)
    await expect(
      runInProjectScope(kysely, request(), async (tx, scope) => {
        await tx
          .updateTable('project')
          .set({ name: 'İç içe' })
          .where('id', '=', scope.projectId)
          .execute()
        return runInProjectScope(kysely, request(), () => Promise.resolve(1))
      }),
    ).rejects.toBeInstanceOf(NestedScopeError)
    expect(await projectName(p1)).toBe(before)
    // After the failed attempt a scope opens normally again.
    await expect(
      runInProjectScope(kysely, request(), (_tx, scope) => Promise.resolve(scope.projectId)),
    ).resolves.toEqual({ value: p1 })
  })

  it('(g) through a route: 500, nothing run inside', async () => {
    const runScope = harness().runScope
    const inner: string[] = []
    const app = appWithRoutes(runScope, [
      {
        method: 'get',
        path: '/test/nested',
        mode: 'read',
        access: { kind: 'project' },
        handler: async (_tx, scope) => {
          await runScope(
            {
              tokenHash: tokenHashOf(user),
              userId: user.id,
              projectId: scope.projectId,
              mode: 'read',
            },
            () => {
              inner.push('ran')
              return Promise.resolve(null)
            },
          )
          return replyOk(null)
        },
      },
    ])
    expect((await get(app, p1, '/test/nested')).status).toBe(500)
    expect(inner).toEqual([])
  })

  it('returns null and runs nothing for a session that may not enter', async () => {
    const ran: string[] = []
    const result = await runInProjectScope(
      harness().kysely,
      { tokenHash: tokenHashOf(stranger), userId: stranger.id, projectId: p1, mode: 'read' },
      () => {
        ran.push('x')
        return Promise.resolve(1)
      },
    )
    expect(result).toBeNull()
    expect(ran).toEqual([])
    await expect(
      runInProjectScope(
        harness().kysely,
        { ...request(), projectId: randomUUID().toUpperCase() },
        () => Promise.resolve(1),
      ),
    ).rejects.toThrow('malformed project id')
  })
})
