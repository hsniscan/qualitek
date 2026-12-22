// The gate (decision 0014 §11) on a real database: it decides about people as the database functions
// do at every level, it works from the roles and the definition of one moment, a write is decided on
// what is true once the project is locked, and a changed role counts from the next request.
import { randomUUID } from 'node:crypto'
import {
  createKysely,
  runInProjectScope,
  sql,
  type ScopedDb,
  type ScopeRequest,
} from '@qualitek/db/query'
import { withClient } from '@qualitek/db/testing'
import type { JsonObject } from '@qualitek/definition'
import { Hono } from 'hono'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AuthEnv } from '../../auth/routes.ts'
import { cookieSettings, tokenHashFromCookie } from '../../auth/session-token.ts'
import {
  addParty,
  createInvitation,
  deactivateMember,
  joinProject as joinAsOwner,
  revokeInvitation,
  setMember,
  updateParty,
  type Caller,
} from '../../people/project-people-sql.ts'
import { createDbHarness, uniqueEmail, type DbHarness } from '../../test-support/db-harness.ts'
import { TEST_ORIGIN, call, testReader } from '../../test-support/fakes.ts'
import { failure, joinAccount, joinProject } from '../../test-support/installs.ts'
import {
  dataOf,
  newMember,
  newParty,
  peopledProject,
  peoplePackages,
  personOf,
  query,
  setRoles,
  type Person,
  type Place,
} from '../../test-support/people-db.ts'
import { registerUser } from '../../test-support/projects.ts'
import {
  ROLES_WITH_EDITOR,
  SAMPLE_AREA,
  SAMPLE_ROLES,
  SAMPLE_TYPE,
  sampleRole,
} from '../../test-support/sample-definition.ts'
import { trialRecords } from '../../test-support/trial-records.ts'
import { createChangeSlots } from '../change-slots.ts'
import { projectRoute, replyOk, type ScopeRunner } from '../project-route.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}

/** The application with two trial record routes; its project scopes run on `pool`. */
function appOn(pool: pg.Pool = harness().pool, roles?: JsonObject): Hono {
  const kysely = createKysely(pool)
  const runScope: ScopeRunner = (request, fn) => runInProjectScope(kysely, request, fn)
  const { app } = harness().app({ packages: peoplePackages(roles), projects: { runScope } })
  const extra = new Hono<AuthEnv>()
  const cookie = cookieSettings(TEST_ORIGIN)
  const reader = testReader()
  const changes = createChangeSlots()
  const sessions = harness().store
  const deps = { sessions, cookie, runScope, changes, reader, records: trialRecords }
  projectRoute(extra, deps, {
    method: 'get',
    path: '/test/records',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: () => SAMPLE_TYPE },
    handler: async ({ records, grant }) => replyOk({ count: await records.count(grant) }),
  })
  projectRoute(extra, deps, {
    method: 'post',
    path: '/test/records',
    mode: 'write',
    access: { kind: 'record', action: 'create', type: () => SAMPLE_TYPE },
    validate: () => ({ ok: true, value: undefined }),
    handler: async ({ records, grant }) => replyOk({ id: await records.insert(grant) }, 201),
  })
  app.route('/', extra)
  return app
}

const readRecords = (app: Hono, { projectId }: Place, { user }: Person): Promise<Response> =>
  call(app, `/api/projects/${projectId}/test/records`, { cookie: user.cookie })
const writeRecord = (app: Hono, { projectId }: Place, { user }: Person): Promise<Response> =>
  call(app, `/api/projects/${projectId}/test/records`, { body: {}, cookie: user.cookie })

const recordCount = async ({ projectId }: Place): Promise<number> =>
  (await query(harness().db, 'select 1 as n from record where project_id = $1', [projectId])).length

const asDbOwner = <T>(work: (client: pg.Client) => Promise<T>): Promise<T> =>
  withClient(harness().db.owner, work)

const READS_ONLY = { records: { [SAMPLE_TYPE]: ['read'] } }

beforeAll(async () => {
  h = await createDbHarness()
})

afterAll(async () => {
  await h?.close()
})

describe('the gate and the database agree about people', () => {
  /** Each people function called past the gate, on rows that are not there. */
  const DIRECT: Readonly<
    Record<string, (tx: ScopedDb, c: Caller) => Promise<{ readonly outcome: string }>>
  > = {
    '/parties': (tx, c) =>
      addParty(tx, c, { id: randomUUID(), name: 'Örnek Yeni Taraf', kind: 'subcontractor' }),
    '/parties/update': (tx, c) =>
      updateParty(tx, c, { partyId: randomUUID(), name: 'Örnek', kind: 'subcontractor' }),
    '/invitations': (tx, c) => createInvitation(tx, c, invitation(), Buffer.alloc(32, 7)),
    '/invitations/revoke': (tx, c) => revokeInvitation(tx, c, randomUUID()),
    '/members/update': (tx, c) => setMember(tx, c, { memberId: randomUUID(), ...change }),
    '/members/deactivate': (tx, c) => deactivateMember(tx, c, randomUUID()),
    '/members/join': (tx, c) => joinAsOwner(tx, c, choice),
  }
  const choice = { roleKeys: ['sample_viewer'], partyId: randomUUID() }
  const change = { ...choice, expectActive: true }
  const invitation = (): { id: string; email: string } & typeof choice => ({
    id: randomUUID(),
    email: uniqueEmail(),
    ...choice,
  })
  const BODIES: Readonly<Record<string, () => object>> = {
    '/parties': () => ({ id: randomUUID(), name: 'Örnek Taraf', kind: 'subcontractor' }),
    '/parties/update': () => ({ partyId: randomUUID(), name: 'Örnek', kind: 'subcontractor' }),
    '/invitations': invitation,
    '/invitations/revoke': () => ({ invitationId: randomUUID() }),
    '/members/update': () => ({ memberId: randomUUID(), ...change }),
    '/members/deactivate': () => ({ memberId: randomUUID() }),
    '/members/join': () => choice,
  }

  /** Every way to stand towards the people of a project, and the level it gives. */
  const ROLES: JsonObject = {
    ...ROLES_WITH_EDITOR,
    side_lead: sampleRole({ manage_users: true, party_kind: 'client' }),
    narrow_lead: sampleRole({
      manage_users: true,
      party_kind: 'subcontractor',
      party_scope: 'own',
    }),
    // Broken for the access layer, a manager for the database: the known limit of decision 0014 §2.
    broken_lead: sampleRole({ manage_users: true, hidden_fields: { [SAMPLE_TYPE]: ['nothing'] } }),
  }
  const STANDINGS: readonly (readonly [
    string,
    readonly string[],
    'party' | null,
    string | null,
  ])[] = [
    ['no role', [], null, null],
    ['a narrow role', ['sample_worker'], 'party', null],
    ['a role that sees the definition', ['sample_viewer'], null, null],
    ['a role that changes the definition', ['sample_editor'], null, null],
    ['a role that manages people', ['sample_lead'], null, 'manager'],
    ['the role that manages everything', ['sample_admin'], null, 'manager'],
    ['a managing role of another side, with its party', ['side_lead'], 'party', 'manager'],
    ['a managing role of another side, without a party', ['side_lead'], null, null],
    ['a managing role with a narrow scope', ['narrow_lead'], 'party', null],
    ['a broken managing role', ['broken_lead'], null, 'manager'],
    ['a role that is gone', ['gone_role'], null, null],
  ]

  let app: Hono
  let place: Place
  let party: string
  beforeAll(async () => {
    app = appOn(undefined, ROLES)
    place = await peopledProject(app)
    party = await newParty(place, 'client')
  })

  /** What the gate and each function say to one person: whether it is `forbidden`. */
  async function compare({ user, page }: Person, level: string | null): Promise<void> {
    const { projectId } = place
    const tokenHash = tokenHashFromCookie(user.token)
    if (tokenHash === null) throw new Error('no token')
    const request: ScopeRequest = { tokenHash, userId: user.id, projectId, mode: 'write' }
    const answers: Record<string, readonly [gate: boolean, database: boolean]> = {}
    for (const [path, direct] of Object.entries(DIRECT)) {
      const res = await call(app, `/api/projects/${projectId}${path}`, {
        body: BODIES[path]?.(),
        cookie: user.cookie,
      })
      const inScope = await harness().runScope(request, (tx) =>
        direct(tx, { tokenHash, projectId }),
      )
      answers[path] = [res.status === 403, inScope?.value.outcome === 'forbidden']
    }
    const refused = (path: string): boolean =>
      path === '/members/join' ? level !== 'owner' : level === null
    expect(answers).toEqual(
      Object.fromEntries(Object.keys(DIRECT).map((p) => [p, [refused(p), refused(p)]])),
    )
    const people = await page.projectPeople(projectId)
    expect(people.ok ? people.data.level : people.error.code).toBe(level ?? 'forbidden')
    // The project page says the same word (decision 0014 §1).
    const { access } = await dataOf(page.project(projectId))
    expect(access.peopleLevel).toBe(level)
    // Who may change roles: the access layer and the function that locks for it (decision 0014 §12).
    const lock = await harness().runScope(request, (tx) =>
      sql<{
        outcome: string
      }>`select outcome from public.app_definition_lock(${tokenHash}, ${projectId}::uuid)`.execute(
        tx,
      ),
    )
    expect(lock?.value.rows).toEqual([
      { outcome: access.permissions?.manageRoles === true ? 'locked' : 'forbidden' },
    ])
  }

  it.each(STANDINGS)('%s', async (_name, roleKeys, side, level) => {
    const partyId = side === 'party' ? party : null
    await compare(await newMember(app, harness().db, place, { roleKeys, partyId }), level)
  })

  it('an owner, in the project or not, and another role of the account', async () => {
    await compare(personOf(app, place.user), 'owner')
    const outside = await registerUser(app)
    await joinAccount(harness().db, place.accountId, outside, 'owner')
    await compare(personOf(app, outside), 'owner')
    const other = await registerUser(app)
    await joinAccount(harness().db, place.accountId, other, 'member')
    await joinProject(harness().db, place, other)
    await compare(personOf(app, other), null)
  })
})

describe('the permissions on the project page', () => {
  it('are those of the person', async () => {
    const app = appOn()
    const place = await peopledProject(app)
    const party = await newParty(place)
    const of = async (roleKeys: readonly string[]): Promise<unknown> => {
      const person = await newMember(app, harness().db, place, { roleKeys, partyId: party })
      return (await dataOf(person.page.project(place.projectId))).access.permissions
    }
    const area = { modules: [SAMPLE_AREA], actions: { [SAMPLE_TYPE]: ['read', 'create'] } }
    expect(await of([])).toEqual({
      definition: 'none',
      manageRoles: false,
      modules: [],
      actions: {},
    })
    expect(await of(['sample_worker'])).toEqual({ definition: 'none', manageRoles: false, ...area })
    expect(await of(['sample_admin'])).toEqual({ definition: 'edit', manageRoles: true, ...area })
    const mine = await dataOf(place.page.project(place.projectId))
    // The owner installed the packages and so has the admin role: what it gives and what owning does.
    expect(mine.access.permissions?.actions).toEqual({
      [SAMPLE_TYPE]: ['read', 'create', 'export'],
    })
  })
})

describe('a changed role', () => {
  it('counts from the next request on: what is kept of the old version is not used', async () => {
    const app = appOn()
    const place = await peopledProject(app)
    const viewer = await newMember(app, harness().db, place, { roleKeys: ['sample_viewer'] })
    expect((await writeRecord(app, place, viewer)).status).toBe(201)
    await asDbOwner((c) =>
      setRoles(c, place, { ...SAMPLE_ROLES, sample_viewer: sampleRole(READS_ONLY) }),
    )
    const refused = await writeRecord(app, place, viewer)
    expect([refused.status, await refused.json()]).toEqual([403, failure('forbidden')])
    expect((await readRecords(app, place, viewer)).status).toBe(200)
    await asDbOwner((c) => setRoles(c, place, { ...SAMPLE_ROLES, sample_viewer: {} }))
    expect((await readRecords(app, place, viewer)).status).toBe(404)
    expect(await recordCount(place)).toBe(1)
  })

  it('and the same roles in another project are another matter', async () => {
    const app = appOn()
    const [one, two] = [await peopledProject(app), await peopledProject(app)]
    const viewer = await newMember(app, harness().db, one, { roleKeys: ['sample_viewer'] })
    await joinProject(harness().db, two, viewer.user, { roleKeys: ['sample_viewer'] })
    await asDbOwner((c) => setRoles(c, two, { ...SAMPLE_ROLES, sample_viewer: {} }))
    expect((await writeRecord(app, one, viewer)).status).toBe(201)
    expect((await writeRecord(app, two, viewer)).status).toBe(404)
  })
})

/** One connection of the application; `between` runs once, after the scope was told who is asking. */
function interruptedPool(between: () => Promise<void>): pg.Pool {
  const pool = harness().extraPool({ max: 1 })
  let done = false
  const connect = async (): Promise<unknown> => {
    const client = await pool.connect()
    return {
      query: async (text: string, values?: unknown[]) => {
        const result = await client.query(text, values)
        if (!done && text.includes('app_project_access')) {
          done = true
          await between()
        }
        return result
      },
      release: () => {
        client.release()
      },
    }
  }
  return { connect } as unknown as pg.Pool
}

describe('roles and definition of one moment', () => {
  it('a role taken away and widened while a request reads gives its old rights, not both', async () => {
    const app = appOn()
    // Sees no records today.
    const before = { ...SAMPLE_ROLES, sample_viewer: sampleRole({ records: {} }) }
    const place = await peopledProject(app)
    await asDbOwner((c) => setRoles(c, place, before))
    const viewer = await newMember(app, harness().db, place, { roleKeys: ['sample_viewer'] })
    let changed = 0
    const reading = appOn(
      interruptedPool(async () => {
        await asDbOwner(async (c) => {
          await c.query('begin')
          await c.query(`update project_member set role_keys = '{}' where user_id = $1`, [
            viewer.user.id,
          ])
          await setRoles(c, place, SAMPLE_ROLES)
          await c.query('commit')
        })
        changed += 1
      }),
    )
    // With the new definition and the old role it would be let in.
    expect((await readRecords(reading, place, viewer)).status).toBe(404)
    expect(changed).toBe(1)
    expect((await readRecords(app, place, viewer)).status).toBe(404)
  })
})

describe('a write that waited is decided on what is true under the lock', () => {
  const untilWaiting = async (): Promise<void> => {
    for (let i = 0; i < 200; i += 1) {
      const [row] = await query<{ n: number }>(
        harness().db,
        `select count(*)::int as n from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'`,
      )
      if (row?.n === 1) return
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    throw new Error('the write never waited')
  }

  const CHANGES: readonly (readonly [
    string,
    (c: pg.Client, place: Place, person: Person) => Promise<unknown>,
    number,
    string,
  ])[] = [
    [
      'the role may not write any more',
      (c, place) => setRoles(c, place, { ...SAMPLE_ROLES, sample_viewer: sampleRole(READS_ONLY) }),
      403,
      'forbidden',
    ],
    [
      'the role is gone from the definition',
      (c, place) => {
        const rest = Object.entries(SAMPLE_ROLES).filter(([id]) => id !== 'sample_viewer')
        return setRoles(c, place, Object.fromEntries(rest))
      },
      404,
      'not_found',
    ],
    [
      'the person has another role',
      (c, _place, { user }) =>
        c.query(`update project_member set role_keys = '{}' where user_id = $1`, [user.id]),
      404,
      'not_found',
    ],
    [
      'the project is archived',
      (c, { projectId }) =>
        c.query(`update project set status = 'archived' where id = $1`, [projectId]),
      409,
      'project_archived',
    ],
    [
      'the project has no definition',
      (c, { projectId }) =>
        c.query('update project set current_definition_id = null where id = $1', [projectId]),
      409,
      'setup_pending',
    ],
  ]

  it.each(CHANGES)('%s: refused, nothing is written', async (_name, change, status, code) => {
    const app = appOn()
    const place = await peopledProject(app)
    const viewer = await newMember(app, harness().db, place, { roleKeys: ['sample_viewer'] })
    // The rights of before are known, and were enough.
    expect((await writeRecord(app, place, viewer)).status).toBe(201)
    const res = await asDbOwner(async (c) => {
      await c.query('begin')
      await c.query('select 1 from project where id = $1 for no key update', [place.projectId])
      await change(c, place, viewer)
      const waiting = writeRecord(app, place, viewer)
      await untilWaiting()
      await c.query('commit')
      return waiting
    })
    expect([res.status, await res.json()]).toEqual([status, failure(code)])
    expect(await recordCount(place)).toBe(1)
  })

  it('reading goes on in an archived project', async () => {
    const app = appOn()
    const place = await peopledProject(app)
    const viewer = await newMember(app, harness().db, place, { roleKeys: ['sample_viewer'] })
    await query(harness().db, `update project set status = 'archived' where id = $1`, [
      place.projectId,
    ])
    expect((await readRecords(app, place, viewer)).status).toBe(200)
  })
})
