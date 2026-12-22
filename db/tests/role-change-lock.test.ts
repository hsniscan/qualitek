// Who may change roles and which rows that locks (decision 0014 §11, §14): app_definition_lock and
// app_definition_activate share one check, decided first without a lock, then again under the
// account row (FOR SHARE) and the project row (FOR NO KEY UPDATE), which app_people_lock takes.
// Every race runs on two real connections and is ordered by locks, never by time.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addAccountMember,
  extraSession,
  newUserWithSession,
  setAccountStatus,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { codeOf, key32 } from './helpers/auth.ts'
import { beginScope, pointAt } from './helpers/install.ts'
import {
  addSecondOwner,
  backendPid,
  endAccountMember,
  newFirm,
  untilWaiting,
} from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import {
  ROLES,
  installedFirm,
  invite,
  memberOf,
  newParty,
  peopleLevel,
  plainRole,
} from './helpers/people.ts'
import { LOCK_NOT_AVAILABLE, snapshot } from './helpers/people-members.ts'
import {
  activate,
  activated,
  currentDefinition,
  definitionLock,
  refusedChange,
  without,
  writeChange,
} from './helpers/role-change.ts'
import { createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})

afterAll(() => teardown([app, owner], db))

const DEPUTY = plainRole({ definition: 'edit', manage_users: true })
const START = { ...ROLES, deputy: DEPUTY }
const RENAMED = { ...START, viewer: plainRole({ label: { tr: 'Yeni ad', en: 'New name' } }) }

type Call = (
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string,
) => Promise<{ readonly outcome: string }>

const CALLS: [string, Call][] = [
  ['app_definition_lock', definitionLock],
  ['app_definition_activate', (c, t, p) => activate(c, t, p, randomUUID())],
]

/** The rows of these tables another connection could not lock at once with this strength. */
const held = (strength: string, at: Firm): Promise<readonly string[]> =>
  withClient(db.owner, async (client) => {
    const found: string[] = []
    for (const [table, id] of [
      ['account', at.accountId],
      ['project', at.projectId],
    ] as const) {
      const sql = `select 1 from ${table} where id = $1 for ${strength} nowait`
      const code = await codeOf(client, sql, [id])
      if (code !== 'ok' && code !== LOCK_NOT_AVAILABLE) throw new Error(`probe: ${code}`)
      if (code !== 'ok') found.push(table)
    }
    return found
  })

describe('who may call (both functions alike)', () => {
  it.each(CALLS)('%s: every refusal, with nothing locked, told or changed', async (_name, call) => {
    const at = await installedFirm(app, START)
    const elsewhere = await installedFirm(app)
    const clerk = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, clerk.id, 'project_manager')
    const former = await addSecondOwner(app, owner, at.accountId)
    await endAccountMember(owner, at.accountId, former.id)
    const { projectId } = at
    const member = async (roles: string[], active = true): Promise<Buffer> =>
      (await memberOf(app, owner, at, { roles, active })).token
    const cases: readonly (readonly [string, Buffer, string, string])[] = [
      ['no session', key32(), projectId, 'not_authenticated'],
      [
        'an ended session',
        await extraSession(owner, at.boss.id, { revoked: true }),
        projectId,
        'not_authenticated',
      ],
      ['no such project', at.boss.token, randomUUID(), 'not_found'],
      ["another account's owner", elsewhere.boss.token, projectId, 'not_found'],
      ['somebody of the account without ownership', clerk.token, projectId, 'not_found'],
      ['a former owner', former.token, projectId, 'not_found'],
      ['a former administrator', await member(['deputy'], false), projectId, 'not_found'],
      // Manages the people of the project, but its roles are not theirs to change.
      ['who manages people only', await member(['lead']), projectId, 'forbidden'],
      ['who edits only', await member(['editor']), projectId, 'forbidden'],
      ['any member', await member(['viewer']), projectId, 'forbidden'],
    ]
    const before = await snapshot(owner, at.accountId)
    await withClient(db.app, async (client) => {
      for (const [label, token, project, outcome] of cases) {
        await client.query('begin')
        const { outcome: answer, ...rest } = await call(client, token, project)
        expect(answer, label).toBe(outcome)
        expect(
          Object.values(rest).filter((value) => value !== null),
          label,
        ).toEqual([])
        // Asked while the caller's transaction is still open.
        expect(await held('update', at), label).toEqual([])
        await client.query('rollback')
      }
      // Nor do they wait for somebody else's lock.
      await withClient(db.owner, async (holder) => {
        await holder.query('begin')
        await holder.query('select 1 from account where id = $1 for update', [at.accountId])
        await holder.query('select 1 from project where id = $1 for update', [projectId])
        await client.query(`set lock_timeout = '500ms'`)
        for (const [label, token, project, outcome] of cases) {
          expect((await call(client, token, project)).outcome, label).toBe(outcome)
        }
        // Control: who may does wait for them.
        const waited = await call(client, at.boss.token, projectId).catch((e: unknown) => e)
        expect(waited).toMatchObject({ code: LOCK_NOT_AVAILABLE })
        await holder.query('rollback')
      })
    })
    expect(await snapshot(owner, at.accountId)).toEqual(before)
  })

  it.each(CALLS)('%s: not_found in an account that is not active', async (_name, call) => {
    const at = await installedFirm(app, START)
    const deputy = await memberOf(app, owner, at, { roles: ['deputy'] })
    for (const status of ['suspended', 'closed'] as const) {
      await setAccountStatus(owner, at.accountId, status)
      for (const user of [at.boss, deputy]) {
        expect((await call(app, user.token, at.projectId)).outcome, status).toBe('not_found')
      }
    }
  })
})

describe('app_definition_lock', () => {
  it('returns the level, the status and the current definition; writes nothing', async () => {
    const at = await installedFirm(app, START)
    const deputy = await memberOf(app, owner, at, { roles: ['deputy'] })
    const current_definition_id = await currentDefinition(owner, at.projectId)
    const before = await snapshot(owner, at.accountId)
    const facts = { outcome: 'locked', status: 'active', current_definition_id }
    expect(await definitionLock(app, at.boss.token, at.projectId)).toEqual({
      ...facts,
      level: 'owner',
    })
    expect(await definitionLock(app, deputy.token, at.projectId)).toEqual({
      ...facts,
      level: 'manager',
    })
    // What the project's state forbids is the caller's to say.
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await definitionLock(app, at.boss.token, at.projectId)).toMatchObject({
      outcome: 'locked',
      status: 'archived',
    })
    const empty = await newFirm(app)
    expect(await definitionLock(app, empty.boss.token, empty.projectId)).toEqual({
      outcome: 'locked',
      level: 'owner',
      status: 'active',
      current_definition_id: null,
    })
    expect(await snapshot(owner, at.accountId)).toEqual(before)
  })

  it.each(CALLS)(
    '%s holds the account FOR SHARE, the project FOR NO KEY UPDATE',
    async (_n, call) => {
      const at = await installedFirm(app, START)
      await withClient(db.app, async (client) => {
        await client.query('begin')
        await call(client, at.boss.token, at.projectId)
        expect(await held('key share', at)).toEqual([])
        expect(await held('share', at)).toEqual(['project'])
        expect(await held('no key update', at)).toEqual(['account', 'project'])
        await client.query('commit')
        expect(await held('update', at)).toEqual([])
      })
    },
  )

  it.each(CALLS)('%s: waiting for the account it does not hold the project', async (_n, call) => {
    const at = await installedFirm(app, START)
    const [holder, client] = await Promise.all([db.owner(), db.app()])
    try {
      await holder.query('begin')
      await holder.query('select 1 from account where id = $1 for no key update', [at.accountId])
      const pid = await backendPid(client)
      const waiting = call(client, at.boss.token, at.projectId)
      await untilWaiting(owner, pid)
      await holder.query('select 1 from project where id = $1 for no key update nowait', [
        at.projectId,
      ])
      await holder.query('commit')
      await waiting
    } finally {
      await Promise.all([holder.end(), client.end()])
    }
  })
})

describe('what changed while the call waited', () => {
  /** `change` is committed by the owner while the call waits for the project's row. */
  async function meanwhile(
    at: Firm,
    by: User,
    change: string,
    call: Call,
  ): Promise<{ readonly outcome: string }> {
    const [holder, client] = await Promise.all([db.owner(), db.app()])
    try {
      await holder.query('begin')
      await holder.query('select 1 from project where id = $1 for no key update', [at.projectId])
      await beginScope(client, at)
      const pid = await backendPid(client)
      const waiting = call(client, by.token, at.projectId)
      await untilWaiting(owner, pid)
      expect((await holder.query(change, [at.projectId, by.id])).rowCount).toBe(1)
      await holder.query('commit')
      const answer = await waiting
      // Kept, so what a refusal left behind would be seen.
      await client.query('commit')
      return answer
    } finally {
      await Promise.all([holder.end(), client.end()])
    }
  }
  const MINE = 'where project_id = $1 and user_id = $2'

  it.each(CALLS)('%s: the manager lost the role: forbidden', async (_name, call) => {
    // The first one leaves the person no level; the second only takes the roles out of their hands.
    for (const roles of ['viewer', 'lead']) {
      const at = await installedFirm(app, START)
      const deputy = await memberOf(app, owner, at, { roles: ['deputy'] })
      const change = `update project_member set role_keys = '{${roles}}' ${MINE}`
      expect((await meanwhile(at, deputy, change, call)).outcome, roles).toBe('forbidden')
    }
  })

  it.each(CALLS)('%s: the manager was taken out of the project: not_found', async (_name, call) => {
    const at = await installedFirm(app, START)
    const deputy = await memberOf(app, owner, at, { roles: ['deputy'] })
    const change = `update project_member set active = false ${MINE}`
    expect((await meanwhile(at, deputy, change, call)).outcome).toBe('not_found')
  })

  /** Writes the change before any lock is taken, as no handler does: only the activation waits. */
  const late: (at: Firm, by: User) => Call = (at, by) => async (client) => {
    const { patchId } = await writeChange(client, by, at, RENAMED)
    return activate(client, by.token, at.projectId, patchId)
  }

  it('the project was archived, or got another definition: invalid_patch, read under the lock', async () => {
    const at = await installedFirm(app, START)
    const first = await currentDefinition(owner, at.projectId)
    const none = refusedChange('invalid_patch')
    const archive = `update project set status = 'archived'
                      where id = $1 and $2::uuid is not null`
    expect(await meanwhile(at, at.boss, archive, late(at, at.boss))).toEqual(none)
    await setProjectStatus(owner, at.projectId, 'active')
    await beginScope(owner, at)
    const { versionId } = await writeChange(owner, at.boss, at, RENAMED)
    await owner.query('commit')
    const move = `update project set current_definition_id = '${versionId}'
                   where id = $1 and $2::uuid is not null`
    expect(await meanwhile(at, at.boss, move, late(at, at.boss))).toEqual(none)
    await pointAt(owner, at, first)
    const nothing = `update project set status = status where id = $1 and $2::uuid is not null`
    expect(await meanwhile(at, at.boss, nothing, late(at, at.boss))).toEqual(activated())
  })

  // The person was found from the session before the wait; the lists of members and invitations ask
  // for the session again and are empty once it has ended. An empty list has nothing in the way.
  it.each(['boss', null, 'no_such_role'])(
    'the session ended: a role is not taken away unchecked (to %s)',
    async (moveTo) => {
      const at = await installedFirm(app, START)
      const partyId = await newParty(app, at, 'client')
      const deputy = await memberOf(app, owner, at, { roles: ['deputy'] })
      const colleague = await memberOf(app, owner, at, { roles: ['viewer'], partyId })
      await memberOf(app, owner, at, { roles: ['lead', 'viewer'], partyId })
      await memberOf(app, owner, at, { roles: ['viewer'], partyId, active: false })
      // An owner's offer, which no manager withdraws.
      await invite(owner, at, { email: 'x@example.test', roles: ['lead', 'viewer'], partyId })
      const before = (await snapshot(owner, at.accountId)).slice(0, 4)
      const definition = await currentDefinition(owner, at.projectId)
      const removing: Call = async (client) => {
        const { patchId } = await writeChange(client, deputy, at, without(START, 'viewer'))
        return activate(client, deputy.token, at.projectId, patchId, moveTo)
      }
      const logout = `update app_session set revoked_at = now()
                       where user_id = $2 and $1::uuid is not null`
      expect(await meanwhile(at, deputy, logout, removing)).toEqual(
        refusedChange('not_authenticated'),
      )
      expect((await snapshot(owner, at.accountId)).slice(0, 4)).toEqual(before)
      expect(await currentDefinition(owner, at.projectId)).toBe(definition)
      expect(await peopleLevel(app, colleague.token, at.projectId)).toBeNull()
    },
  )

  it('the manager got another role of their own: it may not change any more', async () => {
    const at = await installedFirm(app, START)
    const deputy = await memberOf(app, owner, at, { roles: ['deputy'] })
    const change = `update project_member set role_keys = '{deputy,viewer}' ${MINE}`
    expect(await meanwhile(at, deputy, change, late(at, deputy))).toEqual(
      refusedChange('forbidden'),
    )
  })
})
