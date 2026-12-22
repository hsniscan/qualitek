// The last active owner cannot be taken from an account by any statement (decision 0013 §8): the
// triggers of 0011 on account_member, tried as the table owner, who passes every privilege and
// row rule. The functions check the same themselves (membership-owners.test.ts).
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  READ_COMMITTED_REQUIRED,
  addAccountMember,
  newUserWithSession,
} from './helpers/accounts.ts'
import {
  activeOwners,
  addSecondOwner,
  backendPid,
  endAccountMember,
  newFirm,
  untilWaiting,
} from './helpers/membership.ts'
import { PG, attempt, createScratchDatabase, teardown } from '../src/testing/scratch.ts'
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

const END = `update account_member set active = false, ended_at = now(), ended_by = user_id
              where account_id = $1 and user_id = $2`
const DEMOTE = `update account_member set account_role = 'member'
                 where account_id = $1 and user_id = $2`
const REMOVE = 'delete from account_member where account_id = $1 and user_id = $2'
const TOUCH = `update account_member set created_at = now() where account_id = $1 and user_id = $2`

const WAYS: [string, string][] = [
  ['ended', END],
  ['given another role', DEMOTE],
  ['deleted', REMOVE],
]

/** Runs body in an owner transaction at the level given, then rolls back. */
async function inTransaction<T>(body: () => Promise<T>, level = 'read committed'): Promise<T> {
  await owner.query(`begin isolation level ${level}`)
  try {
    return await body()
  } finally {
    await owner.query('rollback')
  }
}

const refused = { ok: false, code: PG.lastOwner }
const oneRow = { ok: true, rowCount: 1 }

describe('one statement', () => {
  it.each(WAYS)('the only owner cannot be %s; one of two can', async (_way, sql) => {
    const { boss, accountId } = await newFirm(app)
    // Neither a member nor a former owner counts as another owner.
    const member = await newUserWithSession(app)
    await addAccountMember(owner, accountId, member.id, 'member')
    const former = await addSecondOwner(app, owner, accountId)
    await endAccountMember(owner, accountId, former.id)
    const next = await newUserWithSession(app)
    await inTransaction(async () => {
      expect(await attempt(owner, sql, [accountId, boss.id])).toMatchObject(refused)
      await addAccountMember(owner, accountId, next.id, 'owner')
      expect(await attempt(owner, sql, [accountId, boss.id])).toMatchObject(oneRow)
    })
    expect(await activeOwners(owner, accountId)).toEqual([boss.id])
  })

  it.each(WAYS)('both owners cannot be %s in one statement', async (_way, sql) => {
    const { accountId } = await newFirm(app)
    await addSecondOwner(app, owner, accountId)
    const both = sql.replace('and user_id = $2', '')
    expect(both).not.toBe(sql)
    await inTransaction(async () => {
      expect(await attempt(owner, both, [accountId])).toMatchObject(refused)
    })
  })

  it('the row of the only owner cannot move to another account', async () => {
    const { boss, accountId } = await newFirm(app)
    const other = await newFirm(app)
    const next = await newUserWithSession(app)
    const move = 'update account_member set account_id = $3 where account_id = $1 and user_id = $2'
    const values = [accountId, boss.id, other.accountId]
    await inTransaction(async () => {
      expect(await attempt(owner, move, values)).toMatchObject(refused)
      await addAccountMember(owner, accountId, next.id, 'owner')
      expect(await attempt(owner, move, values)).toMatchObject(oneRow)
    })
  })

  it('handing the ownership over in one statement passes', async () => {
    const { boss, accountId } = await newFirm(app)
    const next = await newUserWithSession(app)
    await addAccountMember(owner, accountId, next.id, 'member')
    const handOver = `update account_member
                         set account_role = case when user_id = $2 then 'member' else 'owner' end
                       where account_id = $1`
    await inTransaction(async () => {
      expect(await attempt(owner, handOver, [accountId, boss.id])).toMatchObject({
        ok: true,
        rowCount: 2,
      })
      expect(await activeOwners(owner, accountId)).toEqual([next.id])
    })
  })

  it('changes that leave the owner an owner, and changes of other rows, are free', async () => {
    const { boss, accountId } = await newFirm(app)
    const member = await newUserWithSession(app)
    await addAccountMember(owner, accountId, member.id, 'member')
    const former = await addSecondOwner(app, owner, accountId)
    await endAccountMember(owner, accountId, former.id)
    await inTransaction(async () => {
      for (const [sql, user] of [
        [TOUCH, boss],
        [END, member],
        [DEMOTE, former],
        [REMOVE, former],
      ] as const) {
        expect(await attempt(owner, sql, [accountId, user.id]), sql).toMatchObject(oneRow)
      }
    })
  })

  it('TRUNCATE is refused, alone and through account', async () => {
    await inTransaction(async () => {
      expect(await attempt(owner, 'truncate account_member')).toMatchObject(refused)
      // The cascade reaches other guarded tables too; whichever answers first, it is refused.
      expect((await attempt(owner, 'truncate account cascade')).code).toMatch(/^QK0(01|14)$/)
    })
  })

  it('all of it with session_replication_role = replica too', async () => {
    const { boss, accountId } = await newFirm(app)
    await inTransaction(async () => {
      await owner.query('set local session_replication_role = replica')
      for (const [, sql] of WAYS) {
        expect(await attempt(owner, sql, [accountId, boss.id]), sql).toMatchObject(refused)
      }
      expect(await attempt(owner, 'truncate account_member')).toMatchObject(refused)
    })
  })

  it('QK012 outside READ COMMITTED, even with another owner; other rows stay free', async () => {
    const { boss, accountId } = await newFirm(app)
    await addSecondOwner(app, owner, accountId)
    const member = await newUserWithSession(app)
    await addAccountMember(owner, accountId, member.id, 'member')
    for (const level of ['repeatable read', 'serializable']) {
      await inTransaction(async () => {
        for (const [, sql] of WAYS) {
          expect(await attempt(owner, sql, [accountId, boss.id]), level).toMatchObject({
            ok: false,
            code: READ_COMMITTED_REQUIRED,
          })
        }
        expect(await attempt(owner, END, [accountId, member.id]), level).toMatchObject(oneRow)
      }, level)
    }
  })
})

describe('two connections', () => {
  async function withTwo(body: (one: pg.Client, two: pg.Client) => Promise<void>): Promise<void> {
    const [one, two] = await Promise.all([db.owner(), db.owner()])
    try {
      await one.query('begin')
      await two.query('begin')
      await body(one, two)
    } finally {
      await Promise.all([one.end(), two.end()])
    }
  }

  /** 'ok', or the SQLSTATE the statement was refused with. */
  const answer = (result: Promise<unknown>): Promise<string | undefined> =>
    result.then(
      () => 'ok',
      (error: unknown) => (error as { code?: string }).code,
    )

  it.each(WAYS)(
    'the last two owners %s by two transactions at once: the second is refused',
    async (_way, sql) => {
      const { boss, accountId } = await newFirm(app)
      const second = await addSecondOwner(app, owner, accountId)
      await withTwo(async (one, two) => {
        await one.query(sql, [accountId, boss.id])
        const pid = await backendPid(two)
        const waiting = answer(two.query(sql, [accountId, second.id]))
        await untilWaiting(owner, pid)
        await one.query('commit')
        expect(await waiting).toBe(PG.lastOwner)
        await two.query('rollback')
      })
      expect(await activeOwners(owner, accountId)).toEqual([second.id])
    },
  )

  it('the second passes when the first one is rolled back', async () => {
    const { boss, accountId } = await newFirm(app)
    const second = await addSecondOwner(app, owner, accountId)
    await withTwo(async (one, two) => {
      await one.query(END, [accountId, boss.id])
      const pid = await backendPid(two)
      const waiting = answer(two.query(END, [accountId, second.id]))
      await untilWaiting(owner, pid)
      await one.query('rollback')
      expect(await waiting).toBe('ok')
      await two.query('commit')
    })
    expect(await activeOwners(owner, accountId)).toEqual([boss.id])
  })
})
