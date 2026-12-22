// The scope says which definition is current in the row that says the roles (decision 0014 §11):
// rights are worked out from the two together, so they must be of one moment. The change is made
// between two statements of the scope, on another connection, and is committed there.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newUserWithSession, projectAccess } from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { setRoles } from './helpers/invitations.ts'
import { openLane } from './helpers/lock-paths.ts'
import type { Lane } from './helpers/lock-paths.ts'
import { newFirm, untilWaiting } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { ROLES, installedFirm, memberOf } from './helpers/people.ts'
import { createKysely } from '../src/kysely.ts'
import { runInProjectScope } from '../src/scope.ts'
import type { ProjectScope, ScopeRequest } from '../src/scope.ts'
import { createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let lane: Lane

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  lane = await openLane(db)
})

afterAll(async () => {
  await lane.end()
  await teardown([app, owner], db)
})

const request = (at: Firm, by: User, over: Partial<ScopeRequest> = {}): ScopeRequest => ({
  tokenHash: by.token,
  userId: by.id,
  projectId: at.projectId,
  mode: 'read',
  ...over,
})

const scopeOf = async (asked: ScopeRequest, kysely = lane.kysely): Promise<ProjectScope | null> =>
  (await runInProjectScope(kysely, asked, (_tx, scope) => Promise.resolve(scope)))?.value ?? null

const currentVersion = async (at: Firm): Promise<string | null | undefined> =>
  (
    await owner.query<{ id: string | null }>(
      'select current_definition_id as id from project where id = $1',
      [at.projectId],
    )
  ).rows[0]?.id

/** The role is widened in a new version, and nobody has it any more: both or neither is right. */
async function takeAndWiden(client: pg.ClientBase, at: Firm, user: User): Promise<void> {
  await client.query(
    'update project_member set role_keys = $3 where project_id = $1 and user_id = $2',
    [at.projectId, user.id, []],
  )
  await setRoles(client, at, { ...ROLES, viewer: ROLES.boss })
}

/** The lane's connection, but `between` runs after each answer to a statement `after` matches. */
function interrupted(after: RegExp, between: () => Promise<void>): Lane['kysely'] {
  const query = async (text: string, values?: unknown[]): Promise<unknown> => {
    const result = await lane.client.query(text, values)
    if (after.test(text)) await between()
    return result
  }
  const client = { query, release: () => undefined }
  return createKysely({ connect: () => Promise.resolve(client) } as unknown as pg.Pool)
}

describe('app_project_access and the scope say the current version', () => {
  it('null before an installation, then the version that is current, the same for everyone', async () => {
    const empty = await newFirm(app)
    expect(await projectAccess(app, empty.boss.token, empty.projectId)).toMatchObject([
      { has_definition: false, current_definition_id: null },
    ])
    expect(await scopeOf(request(empty, empty.boss))).toMatchObject({
      hasDefinition: false,
      definitionVersionId: null,
    })

    const at = await installedFirm(app)
    const member = await memberOf(app, owner, at, { roles: ['viewer'] })
    const first = await currentVersion(at)
    expect(first).toEqual(expect.any(String))
    for (const by of [at.boss, member]) {
      expect(await projectAccess(app, by.token, at.projectId)).toMatchObject([
        { has_definition: true, current_definition_id: first },
      ])
      expect(await scopeOf(request(at, by))).toMatchObject({ definitionVersionId: first })
    }
    await setRoles(owner, at, ROLES)
    const second = await currentVersion(at)
    expect(second).not.toBe(first)
    expect(await scopeOf(request(at, member))).toMatchObject({ definitionVersionId: second })
  })

  it('says nothing about a project the session may not enter', async () => {
    const at = await installedFirm(app)
    const stranger = await newUserWithSession(app)
    expect(await projectAccess(app, stranger.token, at.projectId)).toEqual([])
  })
})

describe('roles and version are of one moment', () => {
  it('a change after the answer changes neither, in a scope that does not lock', async () => {
    const at = await installedFirm(app)
    const user = await memberOf(app, owner, at, { roles: ['viewer'] })
    const before = await currentVersion(at)
    let changes = 0
    const kysely = interrupted(/app_project_access/, async () => {
      changes += 1
      await takeAndWiden(owner, at, user)
    })
    expect(await scopeOf(request(at, user), kysely)).toMatchObject({
      roleKeys: ['viewer'],
      definitionVersionId: before,
    })
    // Asked once: a second question would have found the other half of the change.
    expect(changes).toBe(1)
    expect(await scopeOf(request(at, user))).toMatchObject({
      roleKeys: [],
      definitionVersionId: await currentVersion(at),
    })
  })

  it('a change that ends while the scope waits for its lock changes both', async () => {
    const at = await installedFirm(app)
    const user = await memberOf(app, owner, at, { roles: ['viewer'] })
    const before = await currentVersion(at)
    const scope = await withClient(db.owner, async (changer) => {
      await changer.query('begin')
      await changer.query('select 1 from project where id = $1 for no key update', [at.projectId])
      await takeAndWiden(changer, at, user)
      const waiting = scopeOf(request(at, user, { mode: 'write', projectLock: 'share' }))
      await untilWaiting(owner, lane.pid)
      await changer.query('commit')
      return waiting
    })
    const now = await currentVersion(at)
    expect(now).not.toBe(before)
    expect(scope).toMatchObject({
      roleKeys: [],
      definitionVersionId: now,
      locked: { definitionVersionId: now },
    })
  })
})

describe('an answer that breaks the contract', () => {
  const good = {
    account_id: '0190a000-0000-7000-8000-0000000000a1',
    account_role: null,
    is_member: true,
    role_keys: [],
    party_id: null,
    project_status: 'active',
    has_definition: true,
    current_definition_id: '0190a000-0000-7000-8000-0000000000d1',
  }
  const answering = (row: object): Lane['kysely'] => {
    const query = (text: string): Promise<unknown> =>
      Promise.resolve({ rows: text.includes('app_project_access') ? [row] : [], rowCount: 1 })
    const client = { query, release: () => undefined }
    return createKysely({ connect: () => Promise.resolve(client) } as unknown as pg.Pool)
  }
  const asked: ScopeRequest = {
    tokenHash: Buffer.alloc(32),
    userId: good.account_id,
    projectId: good.account_id,
    mode: 'read',
  }

  it.each([
    [
      'no version column (a database from before the migration)',
      { current_definition_id: undefined },
    ],
    ['a version that is no id', { current_definition_id: 'x' }],
    ['a definition without a version', { current_definition_id: null }],
    ['a version without a definition', { has_definition: false }],
  ])('%s: refused, nothing runs', async (_name, over) => {
    let ran = 0
    const run = (row: object): Promise<unknown> =>
      runInProjectScope(answering(row), asked, () => {
        ran += 1
        return Promise.resolve(null)
      })
    await expect(run({ ...good, ...over })).rejects.toThrow('app_project_access returned')
    expect(ran).toBe(0)
    // Control: the row without the fault is let in.
    await run(good)
    expect(ran).toBe(1)
  })
})
