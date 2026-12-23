// One company account per person (decision 0017 §8): app_account_can_create, which tells the page
// whether the person can create an account, against app_account_create, which decides. Both read the
// cap from app_account_cap, the only place it is written. How the cap holds under races is in
// accounts-create.test.ts; a cap of one person (0027) is in accounts-person-limits.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  ACCOUNTS_PER_USER,
  accountCreate,
  accountRow,
  addAccountMember,
  addProjectMember,
  canCreateAccount,
  extraSession,
  newAccount,
  newProject,
  newUserWithSession,
  setAccountStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { INVALID_ARGUMENT, codeOf, key32 } from './helpers/auth.ts'
import { addSecondOwner, endAccountMember } from './helpers/membership.ts'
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

/** Somebody who created an account and was taken out of it by another owner (açık kararlar 29). */
async function takenOut(): Promise<User> {
  const user = await newUserWithSession(app)
  const id = await newAccount(app, user)
  await addSecondOwner(app, owner, id)
  await endAccountMember(owner, id, user.id)
  return user
}

/** Somebody with one account they created, in the given state. */
async function creator(status: 'active' | 'suspended' | 'closed' = 'active'): Promise<User> {
  const user = await newUserWithSession(app)
  await setAccountStatus(owner, await newAccount(app, user), status)
  return user
}

async function creatorOfThree(): Promise<User> {
  const user = await creator()
  for (let i = 0; i < 2; i += 1) await accountRow(owner, user.id)
  return user
}

/** In somebody else's account; `role` null is a member of its project only. */
async function guest(role: 'owner' | 'member' | null): Promise<User> {
  const [boss, user] = [await newUserWithSession(app), await newUserWithSession(app)]
  const id = await newAccount(app, boss)
  if (role === null) await addProjectMember(owner, await newProject(app, boss, id), user.id)
  else await addAccountMember(owner, id, user.id, role)
  return user
}

describe('app_account_can_create', () => {
  it.each<[string, boolean, () => Promise<User>]>([
    ['somebody new', true, () => newUserWithSession(app)],
    ['a member of a project of another account', true, () => guest(null)],
    ['a member of another account', true, () => guest('member')],
    ['an owner of an account somebody else created', true, () => guest('owner')],
    ['who created an account', false, () => creator()],
    ['whose account is suspended', false, () => creator('suspended')],
    ['whose account is closed', false, () => creator('closed')],
    ['who has more accounts than the cap', false, creatorOfThree],
    ['who was taken out of the account they created', false, takenOut],
  ])('%s: %s, and app_account_create agrees', async (_who, answer, make) => {
    const user = await make()
    expect(await canCreateAccount(app, user.token)).toBe(answer)
    // Asking changes nothing, and another session of the same person gets the same answer.
    expect(await canCreateAccount(app, await extraSession(owner, user.id))).toBe(answer)
    const { outcome } = await accountCreate(app, user.token)
    expect(outcome).toBe(answer ? 'created' : 'limit_reached')
    expect(await canCreateAccount(app, user.token)).toBe(false)
  })

  it('no for an invalid session, as for nobody', async () => {
    const user = await newUserWithSession(app)
    for (const token of [
      key32(),
      await extraSession(owner, user.id, { revoked: true }),
      await extraSession(owner, user.id, { expiresIn: '-1 second' }),
      await extraSession(owner, user.id, { lastSeenAgo: '8 days' }),
    ]) {
      expect(await canCreateAccount(app, token)).toBe(false)
    }
    expect(await canCreateAccount(app, user.token)).toBe(true)
  })

  it('QK010 for a token that is not 32 bytes', async () => {
    for (const token of [null, key32().subarray(0, 31), Buffer.concat([key32(), key32()])]) {
      expect(await codeOf(app, 'select app_account_can_create($1)', [token])).toBe(INVALID_ARGUMENT)
    }
  })

  it('waits for nobody and holds nobody up', async () => {
    const user = await newUserWithSession(app)
    await withClient(db.owner, async (creating) => {
      // An account of the person is being created: their row is locked, and nothing is committed.
      await creating.query('begin')
      expect((await accountCreate(creating, user.token)).outcome).toBe('created')
      await withClient(db.app, async (asking) => {
        await asking.query(`set lock_timeout = '500ms'`)
        expect(await canCreateAccount(asking, user.token)).toBe(true)
      })
      await creating.query('commit')
    })
    await withClient(db.app, async (asking) => {
      await asking.query('begin')
      expect(await canCreateAccount(asking, user.token)).toBe(false)
      const rows = `select 1 from app_user where id = $1 for update nowait`
      expect(await codeOf(owner, rows, [user.id])).toBe('ok')
      await asking.query('rollback')
    })
  })

  it('runs in a read-only transaction: it writes nothing', async () => {
    const user = await creator()
    await app.query('begin read only')
    try {
      expect(await canCreateAccount(app, user.token)).toBe(false)
    } finally {
      await app.query('rollback')
    }
  })
})

describe('a request whose answer was lost', () => {
  it('finds the account it made, although the person can create none any more', async () => {
    const user = await newUserWithSession(app)
    const id = randomUUID()
    const first = await accountCreate(app, user.token, 'Örnek', id)
    expect(first.outcome).toBe('created')
    expect(await canCreateAccount(app, user.token)).toBe(false)
    expect(await accountCreate(app, user.token, 'Örnek', id)).toEqual({
      ...first,
      outcome: 'replayed',
    })
    expect((await accountCreate(app, user.token, 'Örnek')).outcome).toBe('limit_reached')
  })
})

describe('the number is in one place', () => {
  it('app_account_cap says it, and both functions ask there', async () => {
    const r = await owner.query<{ cap: number }>('select app_account_cap(null) as cap')
    expect(r.rows).toEqual([{ cap: ACCOUNTS_PER_USER }])
    // Raised for one transaction, the cap moves both.
    const user = await creator()
    await owner.query('begin')
    try {
      await owner.query(
        `create or replace function app_account_cap(p_user uuid) returns int4 language sql stable
           set search_path = '' as 'select 2'`,
      )
      expect(await canCreateAccount(owner, user.token)).toBe(true)
      expect((await accountCreate(owner, user.token)).outcome).toBe('created')
      expect(await canCreateAccount(owner, user.token)).toBe(false)
      expect((await accountCreate(owner, user.token)).outcome).toBe('limit_reached')
    } finally {
      await owner.query('rollback')
    }
  })
})
