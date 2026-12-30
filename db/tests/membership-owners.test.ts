// Adding and removing account owners (decision 0013 §8, §10): who may, whom, what stays, the
// events it leaves and the races on two real connections. The functions run as the application
// role; the owner only prepares and reads. The event list is in membership-events.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  READ_COMMITTED_REQUIRED,
  addAccountMember,
  addProjectMember,
  extraSession,
  myAccounts,
  myProjectIds,
  newProject,
  newUserWithSession,
  projectAccess,
  setAccountStatus,
  setProjectMemberActive,
  setProjectStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { INVALID_ARGUMENT, codeOf, key32 } from './helpers/auth.ts'
import {
  accountMembers,
  activeOwners,
  addSecondOwner,
  backendPid,
  endAccountMember,
  newFirm,
  ownerAdd,
  ownerRemove,
  storedEvents,
  untilWaiting,
} from './helpers/membership.ts'
import type { AccountMemberRow, Firm, OwnerCall } from './helpers/membership.ts'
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

/** NOWAIT or lock_timeout found the row locked. */
const LOCK_NOT_AVAILABLE = '55P03'

const WRITERS: [string, OwnerCall][] = [
  ['app_account_owner_add', ownerAdd],
  ['app_account_owner_remove', ownerRemove],
]

/** A new user who is an active member of the firm's project and nothing else. */
async function worker(at: Firm): Promise<User> {
  const user = await newUserWithSession(app)
  await addProjectMember(owner, at.projectId, user.id, ['sample_role'])
  return user
}

const firm = (): Promise<Firm> => newFirm(app)
const add = async (caller: User, at: Firm, user: User): Promise<string> =>
  (await ownerAdd(app, caller.token, at.accountId, user.id)).outcome
const remove = async (caller: User, at: Firm, user: User): Promise<string> =>
  (await ownerRemove(app, caller.token, at.accountId, user.id)).outcome

const memberRow = async (at: Firm, user: User): Promise<AccountMemberRow | undefined> =>
  (await accountMembers(owner, at.accountId)).find((m) => m.user_id === user.id)

const projectRowsOf = async (at: Firm): Promise<readonly unknown[]> =>
  (
    await owner.query<object>(
      `select project_id, user_id, role_keys, active, activated_at from project_member
        where account_id = $1 order by project_id, user_id`,
      [at.accountId],
    )
  ).rows

/** Everything the functions could have written about the account. */
const stateOf = async (at: Firm): Promise<readonly unknown[]> => [
  await accountMembers(owner, at.accountId),
  await storedEvents(owner, at.accountId),
  await projectRowsOf(at),
]

/** Whether another connection can lock the account row at once with the strongest lock. */
const accountLock = (at: Firm): Promise<string> =>
  withClient(db.owner, async (client) => {
    const sql = 'select 1 from account where id = $1 for update nowait'
    const code = await codeOf(client, sql, [at.accountId])
    if (code !== 'ok' && code !== LOCK_NOT_AVAILABLE) throw new Error(`probe: ${code}`)
    return code === 'ok' ? 'free' : 'locked'
  })

describe('app_account_owner_add', () => {
  it('makes an active project member an owner: one row, one event, every project visible', async () => {
    const at = await firm()
    const second = await newProject(app, at.boss, at.accountId)
    const person = await worker(at)
    expect(await myProjectIds(app, person.token)).toEqual([at.projectId])

    expect(await add(at.boss, at, person)).toBe('added')
    expect(await memberRow(at, person)).toEqual({
      user_id: person.id,
      account_role: 'owner',
      active: true,
      ended: false,
      ended_by: null,
      created_by: at.boss.id,
    })
    expect(await storedEvents(owner, at.accountId)).toEqual([
      { user_id: person.id, action: 'owner_added', created_by: at.boss.id },
    ])
    expect(await myProjectIds(app, person.token)).toEqual([at.projectId, second].toSorted())
    // Ownership gives no project role and changes none.
    expect(await projectAccess(app, person.token, at.projectId)).toMatchObject([
      { account_role: 'owner', is_member: true, role_keys: ['sample_role'] },
    ])
  })

  it('repeated: added again, nothing written, also after the person left the project', async () => {
    const at = await firm()
    const person = await worker(at)
    await add(at.boss, at, person)
    await setProjectMemberActive(owner, at.projectId, person.id, false)
    const before = await stateOf(at)
    expect(await add(at.boss, at, person)).toBe('added')
    expect(await add(at.boss, at, at.boss)).toBe('added')
    expect(await stateOf(at)).toEqual(before)
  })

  it.each([
    ['an active row with the role member', 'member', true],
    ['an active row with the role project_manager', 'project_manager', true],
    ['an ended row with the role member', 'member', false],
    ['an ended ownership', 'owner', false],
  ] as const)('%s becomes an active ownership in the same row', async (_label, role, active) => {
    const at = await firm()
    const person = await worker(at)
    await addAccountMember(owner, at.accountId, person.id, role)
    if (!active) await endAccountMember(owner, at.accountId, person.id)
    const rowId = async (): Promise<readonly unknown[]> =>
      (
        await owner.query<object>(
          'select id, created_by from account_member where account_id = $1 and user_id = $2',
          [at.accountId, person.id],
        )
      ).rows
    const before = await rowId()

    expect(await add(at.boss, at, person)).toBe('added')
    expect(await rowId()).toEqual(before)
    expect(await memberRow(at, person)).toMatchObject({
      account_role: 'owner',
      active: true,
      ended: false,
      ended_by: null,
    })
    expect(await storedEvents(owner, at.accountId)).toHaveLength(1)
    // An owner in every sense: they can remove the one who added them.
    expect(await remove(person, at, at.boss)).toBe('removed')
    expect(await activeOwners(owner, at.accountId)).toEqual([person.id])
  })

  it('person_not_found alike for everybody who is not an active member of a project here', async () => {
    const at = await firm()
    const elsewhere = await firm()
    const left = await worker(at)
    await setProjectMemberActive(owner, at.projectId, left.id, false)
    const accountOnly = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, accountOnly.id, 'member')
    const cases: readonly [string, string][] = [
      ['no such user', randomUUID()],
      ['a registered stranger', (await newUserWithSession(app)).id],
      ["another account's owner", elsewhere.boss.id],
      ["another account's project member", (await worker(elsewhere)).id],
      ['a person who left the project', left.id],
      ['a member of the account in no project', accountOnly.id],
    ]
    const before = [await stateOf(at), await stateOf(elsewhere)]
    for (const [label, id] of cases) {
      expect(await ownerAdd(app, at.boss.token, at.accountId, id), label).toEqual({
        outcome: 'person_not_found',
      })
    }
    expect([await stateOf(at), await stateOf(elsewhere)]).toEqual(before)
  })

  it('account_inactive while the account is suspended or closed, only for its owner', async () => {
    const at = await firm()
    const person = await worker(at)
    const before = await stateOf(at)
    for (const status of ['suspended', 'closed'] as const) {
      await setAccountStatus(owner, at.accountId, status)
      expect(await add(at.boss, at, person), status).toBe('account_inactive')
      expect(await add(person, at, person), status).toBe('not_found')
    }
    expect(await stateOf(at)).toEqual(before)
  })

  it('an archived project counts: its member can become an owner', async () => {
    const at = await firm()
    const person = await worker(at)
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await add(at.boss, at, person)).toBe('added')
  })
})

describe('app_account_owner_remove', () => {
  it('ends the ownership and keeps the project memberships; the person sees only those', async () => {
    const at = await firm()
    const hidden = await newProject(app, at.boss, at.accountId)
    const person = await worker(at)
    await add(at.boss, at, person)
    const projects = await projectRowsOf(at)

    expect(await remove(at.boss, at, person)).toBe('removed')
    expect(await memberRow(at, person)).toEqual({
      user_id: person.id,
      account_role: 'owner',
      active: false,
      ended: true,
      ended_by: at.boss.id,
      created_by: at.boss.id,
    })
    expect(await projectRowsOf(at)).toEqual(projects)
    expect(await myProjectIds(app, person.token)).toEqual([at.projectId])
    expect(await projectAccess(app, person.token, hidden)).toEqual([])
    expect(await projectAccess(app, person.token, at.projectId)).toMatchObject([
      { account_role: null, is_member: true, role_keys: ['sample_role'] },
    ])
    expect(await myAccounts(app, person.token)).toMatchObject([
      { account_id: at.accountId, account_role: null },
    ])
  })

  it('ends the ownership in this account only', async () => {
    const at = await firm()
    const elsewhere = await firm()
    const person = await addSecondOwner(app, owner, at.accountId)
    await addAccountMember(owner, elsewhere.accountId, person.id, 'owner')
    const before = await stateOf(elsewhere)
    expect(await remove(at.boss, at, person)).toBe('removed')
    expect(await stateOf(elsewhere)).toEqual(before)
  })

  it('last_owner for the only active owner, whoever else is in the account', async () => {
    const at = await firm()
    const member = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, member.id, 'member')
    const former = await addSecondOwner(app, owner, at.accountId)
    await endAccountMember(owner, at.accountId, former.id)
    const elsewhere = await firm()
    await addSecondOwner(app, owner, elsewhere.accountId)
    const before = await stateOf(at)
    expect(await remove(at.boss, at, at.boss)).toBe('last_owner')
    expect(await stateOf(at)).toEqual(before)
  })

  it('an owner may leave, and may remove the person who opened the account', async () => {
    const at = await firm()
    const second = await addSecondOwner(app, owner, at.accountId)
    const third = await addSecondOwner(app, owner, at.accountId)
    expect(await remove(second, at, at.boss)).toBe('removed')
    expect(await remove(second, at, second)).toBe('removed')
    expect(await activeOwners(owner, at.accountId)).toEqual([third.id])
    expect(await remove(third, at, third)).toBe('last_owner')
    expect(await storedEvents(owner, at.accountId)).toEqual([
      { user_id: at.boss.id, action: 'owner_removed', created_by: second.id },
      { user_id: second.id, action: 'owner_removed', created_by: second.id },
    ])
  })

  it('person_not_found for anybody who is not an active owner here, also when repeated', async () => {
    const at = await firm()
    const second = await addSecondOwner(app, owner, at.accountId)
    const member = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, member.id, 'member')
    const person = await worker(at)
    const elsewhere = await firm()
    await addSecondOwner(app, owner, elsewhere.accountId)
    expect(await remove(at.boss, at, second)).toBe('removed')
    const before = [await stateOf(at), await stateOf(elsewhere)]
    for (const [label, id] of [
      ['removed already', second.id],
      ['a member who is no owner', member.id],
      ['a project member', person.id],
      ["another account's owner", elsewhere.boss.id],
      ['no such user', randomUUID()],
    ] as const) {
      expect(await ownerRemove(app, at.boss.token, at.accountId, id), label).toEqual({
        outcome: 'person_not_found',
      })
    }
    expect([await stateOf(at), await stateOf(elsewhere)]).toEqual(before)
  })

  it('works while the account is suspended; the last owner stays there too', async () => {
    const at = await firm()
    const second = await addSecondOwner(app, owner, at.accountId)
    await setAccountStatus(owner, at.accountId, 'suspended')
    expect(await remove(at.boss, at, second)).toBe('removed')
    expect(await remove(at.boss, at, at.boss)).toBe('last_owner')
  })

  it('account_inactive in a closed account, only for its owner; nothing changes (0039)', async () => {
    const at = await firm()
    const second = await addSecondOwner(app, owner, at.accountId)
    await setAccountStatus(owner, at.accountId, 'closed')
    const before = await stateOf(at)
    for (const person of [second, at.boss]) {
      expect(await remove(at.boss, at, person)).toBe('account_inactive')
    }
    expect(await remove(await newUserWithSession(app), at, second)).toBe('not_found')
    expect(await stateOf(at)).toEqual(before)
  })

  it('handing over: add the new owner, then leave', async () => {
    const at = await firm()
    const next = await worker(at)
    expect(await add(at.boss, at, next)).toBe('added')
    expect(await remove(at.boss, at, at.boss)).toBe('removed')
    expect(await activeOwners(owner, at.accountId)).toEqual([next.id])
    expect(await add(at.boss, at, at.boss)).toBe('not_found')
    // The person who left is still a member of the project they opened, so they can come back.
    expect(await add(next, at, at.boss)).toBe('added')
    expect(await activeOwners(owner, at.accountId)).toEqual([at.boss.id, next.id].toSorted())
  })
})

describe('who may call the two functions', () => {
  it.each(WRITERS)('%s: every refusal, with nothing locked or changed', async (_name, call) => {
    const at = await firm()
    const stranger = await firm()
    const second = await addSecondOwner(app, owner, at.accountId)
    const target = await worker(at)
    const manager = await newUserWithSession(app)
    const member = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, manager.id, 'project_manager')
    await addAccountMember(owner, at.accountId, member.id, 'member')
    const former = await worker(at)
    const formerMember = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, former.id, 'owner')
    await addAccountMember(owner, at.accountId, formerMember.id, 'member')
    for (const { id } of [former, formerMember]) await endAccountMember(owner, at.accountId, id)
    const expired = await extraSession(owner, at.boss.id, { expiresIn: '-1 second' })
    const revoked = await extraSession(owner, at.boss.id, { revoked: true })
    const before = await stateOf(at)
    // Somebody an owner could act on: the refusal must come from who is calling.
    const person = call === ownerAdd ? target.id : second.id
    await withClient(db.app, async (client) => {
      for (const [label, token, accountId, outcome] of [
        ['no session', key32(), at.accountId, 'not_authenticated'],
        ['expired session', expired, at.accountId, 'not_authenticated'],
        ['revoked session', revoked, at.accountId, 'not_authenticated'],
        ['no such account', at.boss.token, randomUUID(), 'not_found'],
        ["another account's owner", stranger.boss.token, at.accountId, 'not_found'],
        ['only a project member', target.token, at.accountId, 'not_found'],
        ['a former owner still in the project', former.token, at.accountId, 'not_found'],
        ['a former member', formerMember.token, at.accountId, 'not_found'],
        ['account role project_manager', manager.token, at.accountId, 'forbidden'],
        ['account role member', member.token, at.accountId, 'forbidden'],
      ] as const) {
        await client.query('begin')
        expect(await call(client, token, accountId, person), label).toEqual({ outcome })
        // Asked while the caller's transaction is still open.
        expect(await accountLock(at), label).toBe('free')
        await client.query('rollback')
      }
      // Control: the owner's call does hold the row until its transaction ends.
      await client.query('begin')
      const { outcome } = await call(client, at.boss.token, at.accountId, person)
      expect(outcome).toMatch(/^(added|removed)$/)
      expect(await accountLock(at)).toBe('locked')
      await client.query('rollback')
    })
    expect(await stateOf(at)).toEqual(before)
  })

  it.each(WRITERS)('%s: a refused caller does not wait for the account row', async (_n, call) => {
    const at = await firm()
    const member = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, member.id, 'member')
    const stranger = await newUserWithSession(app)
    await withClient(db.owner, async (holder) => {
      await holder.query('begin')
      await holder.query('select 1 from account where id = $1 for update', [at.accountId])
      await withClient(db.app, async (client) => {
        await client.query(`set lock_timeout = '500ms'`)
        const ask = (user: User): Promise<string | undefined> =>
          call(client, user.token, at.accountId, user.id).then(
            (r) => r.outcome,
            (error: unknown) => (error as { code?: string }).code,
          )
        expect(await ask(member)).toBe('forbidden')
        expect(await ask(stranger)).toBe('not_found')
        expect(await ask(at.boss)).toBe(LOCK_NOT_AVAILABLE)
      })
    })
  })

  it.each(WRITERS)('%s: QK010 names the argument, never its value', async (_name, call) => {
    const { boss, accountId } = await firm()
    for (const [token, account, person, argument] of [
      [null, accountId, boss.id, 'p_token_hash'],
      [Buffer.from('kisa'), accountId, boss.id, 'p_token_hash'],
      [boss.token, null, boss.id, 'p_account_id'],
      [boss.token, accountId, null, 'p_user_id'],
    ] as const) {
      const message = new RegExp(`^(app|auth): invalid argument ${argument}$`)
      await expect(call(app, token, account, person), argument).rejects.toMatchObject({
        code: INVALID_ARGUMENT,
        message: expect.stringMatching(message) as string,
      })
    }
  })

  it.each(WRITERS)('%s: QK012 outside READ COMMITTED, nothing written', async (_name, call) => {
    const at = await firm()
    const second = await addSecondOwner(app, owner, at.accountId)
    const before = await stateOf(at)
    await withClient(db.app, async (client) => {
      for (const level of ['repeatable read', 'serializable']) {
        await client.query(`begin isolation level ${level}`)
        const asked = call(client, at.boss.token, at.accountId, second.id)
        await expect(asked, level).rejects.toMatchObject({
          code: READ_COMMITTED_REQUIRED,
          message: expect.stringMatching(/read committed/) as string,
        })
        await client.query('rollback')
      }
    })
    expect(await stateOf(at)).toEqual(before)
  })
})

describe('two owners at the same moment (two connections)', () => {
  interface Move {
    readonly call: OwnerCall
    readonly by: User
    readonly whom: User
  }

  /** `first` runs and stays open; `second` waits for the account row; then `first` commits. */
  async function race(at: Firm, first: Move, second: Move): Promise<readonly string[]> {
    const run = (client: pg.Client, m: Move): Promise<string> =>
      m.call(client, m.by.token, at.accountId, m.whom.id).then((r) => r.outcome)
    const [one, two] = await Promise.all([db.app(), db.app()])
    try {
      await one.query('begin')
      const before = await run(one, first)
      const pid = await backendPid(two)
      const waiting = run(two, second)
      await untilWaiting(owner, pid)
      await one.query('commit')
      return [before, await waiting]
    } finally {
      await Promise.all([one.end(), two.end()])
    }
  }

  const removing = (by: User, whom: User): Move => ({ call: ownerRemove, by, whom })
  const adding = (by: User, whom: User): Move => ({ call: ownerAdd, by, whom })

  it('each removes the other: the second is no owner any more and gets not_found', async () => {
    const at = await firm()
    const second = await addSecondOwner(app, owner, at.accountId)
    expect(await race(at, removing(at.boss, second), removing(second, at.boss))).toEqual([
      'removed',
      'not_found',
    ])
    expect(await activeOwners(owner, at.accountId)).toEqual([at.boss.id])
    expect(await storedEvents(owner, at.accountId)).toHaveLength(1)
  })

  it('each removes themselves: the second is the last owner', async () => {
    const at = await firm()
    const second = await addSecondOwner(app, owner, at.accountId)
    expect(await race(at, removing(at.boss, at.boss), removing(second, second))).toEqual([
      'removed',
      'last_owner',
    ])
    expect(await activeOwners(owner, at.accountId)).toEqual([second.id])
  })

  it('an owner removed while adding somebody adds nobody', async () => {
    const at = await firm()
    const second = await addSecondOwner(app, owner, at.accountId)
    const friend = await worker(at)
    expect(await race(at, removing(at.boss, second), adding(second, friend))).toEqual([
      'removed',
      'not_found',
    ])
    expect(await activeOwners(owner, at.accountId)).toEqual([at.boss.id])
  })

  it('an owner removed while removing a third one removes nobody', async () => {
    const at = await firm()
    const second = await addSecondOwner(app, owner, at.accountId)
    const third = await addSecondOwner(app, owner, at.accountId)
    expect(await race(at, removing(at.boss, second), removing(second, third))).toEqual([
      'removed',
      'not_found',
    ])
    expect(await activeOwners(owner, at.accountId)).toEqual([at.boss.id, third.id].toSorted())
  })

  it('the same person added twice: one row, one event', async () => {
    const at = await firm()
    const person = await worker(at)
    expect(await race(at, adding(at.boss, person), adding(at.boss, person))).toEqual([
      'added',
      'added',
    ])
    expect(await storedEvents(owner, at.accountId)).toHaveLength(1)
    expect(await accountMembers(owner, at.accountId)).toHaveLength(2)
  })

  it('the account suspended while the call waits: account_inactive', async () => {
    const at = await firm()
    const person = await worker(at)
    await withClient(db.owner, async (holder) => {
      await holder.query('begin')
      await setAccountStatus(holder, at.accountId, 'suspended')
      await withClient(db.app, async (client) => {
        const pid = await backendPid(client)
        const waiting = ownerAdd(client, at.boss.token, at.accountId, person.id)
        await untilWaiting(owner, pid)
        await holder.query('commit')
        expect((await waiting).outcome).toBe('account_inactive')
      })
    })
  })
})
