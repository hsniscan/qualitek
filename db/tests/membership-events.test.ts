// The history of account memberships (decision 0013 §8, §9): the table takes only inserts and is
// closed to the application, and app_account_events shows it to active owners only, in the order
// the events were written.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addAccountMember,
  addProjectMember,
  newUserWithSession,
  setAccountStatus,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { INVALID_ARGUMENT, key32 } from './helpers/auth.ts'
import {
  accountEvents,
  addSecondOwner,
  newFirm,
  ownerAdd,
  ownerRemove,
  storedEvents,
} from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { PG, attempt, createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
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

async function worker(at: Firm): Promise<User> {
  const user = await newUserWithSession(app)
  await addProjectMember(owner, at.projectId, user.id)
  return user
}

const rename = (user: User, name: string): Promise<unknown> =>
  owner.query('update app_user set display_name = $2 where id = $1', [user.id, name])

describe('app_account_events', () => {
  it('who, whom, when and what, newest first, only of this account', async () => {
    const [at, elsewhere] = [await newFirm(app), await newFirm(app)]
    const person = await worker(at)
    await rename(at.boss, 'Uydurma Sahip')
    await rename(person, 'Uydurma Kişi')
    const { boss } = elsewhere
    await ownerAdd(app, boss.token, elsewhere.accountId, (await worker(elsewhere)).id)
    await ownerAdd(app, at.boss.token, at.accountId, person.id)
    await ownerRemove(app, person.token, at.accountId, at.boss.id)

    const written = {
      event_id: expect.any(String) as string,
      created_at: expect.any(Date) as Date,
    }
    expect(await accountEvents(app, person.token, at.accountId)).toEqual([
      {
        ...written,
        action: 'owner_removed',
        user_id: at.boss.id,
        user_name: 'Uydurma Sahip',
        actor_id: person.id,
        actor_name: 'Uydurma Kişi',
      },
      {
        ...written,
        action: 'owner_added',
        user_id: person.id,
        user_name: 'Uydurma Kişi',
        actor_id: at.boss.id,
        actor_name: 'Uydurma Sahip',
      },
    ])
  })

  it('no row for anyone but an active owner', async () => {
    const at = await newFirm(app)
    const stranger = await newFirm(app)
    const removed = await addSecondOwner(app, owner, at.accountId)
    const person = await worker(at)
    const [member, manager] = [await newUserWithSession(app), await newUserWithSession(app)]
    await addAccountMember(owner, at.accountId, member.id, 'member')
    await addAccountMember(owner, at.accountId, manager.id, 'project_manager')
    await ownerRemove(app, at.boss.token, at.accountId, removed.id)
    expect(await accountEvents(app, at.boss.token, at.accountId)).toHaveLength(1)
    for (const [label, token, accountId] of [
      ['the removed owner', removed.token, at.accountId],
      ['a project member', person.token, at.accountId],
      ['account role member', member.token, at.accountId],
      ['account role project_manager', manager.token, at.accountId],
      ["another account's owner", stranger.boss.token, at.accountId],
      ['an invalid session', key32(), at.accountId],
      ['no such account', at.boss.token, randomUUID()],
    ] as const) {
      expect(await accountEvents(app, token, accountId), label).toEqual([])
    }
  })

  it('stays readable for the owner of an account that is not active', async () => {
    const at = await newFirm(app)
    await ownerAdd(app, at.boss.token, at.accountId, (await worker(at)).id)
    for (const status of ['suspended', 'closed'] as const) {
      await setAccountStatus(owner, at.accountId, status)
      expect(await accountEvents(app, at.boss.token, at.accountId), status).toHaveLength(1)
    }
  })

  it('at most the last 50', async () => {
    const at = await newFirm(app)
    await owner.query(
      `insert into account_member_event (account_id, user_id, action, created_by, created_at)
       select $1, $2, 'owner_added', $2, timestamptz '2026-01-01 00:00Z' + make_interval(mins => i)
         from generate_series(1, 53) i order by i`,
      [at.accountId, at.boss.id],
    )
    const events = await accountEvents(app, at.boss.token, at.accountId)
    expect(events).toHaveLength(50)
    expect(events[0]?.created_at).toEqual(new Date('2026-01-01T00:53:00Z'))
    expect(events.at(-1)?.created_at).toEqual(new Date('2026-01-01T00:04:00Z'))
  })

  it('the order is the order of the writes, also when the later call began first', async () => {
    const at = await newFirm(app)
    const person = await worker(at)
    await ownerAdd(app, at.boss.token, at.accountId, person.id)
    await withClient(db.app, async (early) => {
      // This transaction, and with it now(), starts before the removal below.
      await early.query('begin')
      // A Date has whole milliseconds: without the wait both times can fall into the same one.
      await early.query('select now(), pg_sleep(0.02)')
      const { outcome } = await ownerRemove(app, at.boss.token, at.accountId, person.id)
      expect(outcome).toBe('removed')
      const again = await ownerAdd(early, at.boss.token, at.accountId, person.id)
      expect(again.outcome).toBe('added')
      await early.query('commit')
    })
    const events = await accountEvents(app, at.boss.token, at.accountId)
    expect(events.map((e) => e.action)).toEqual(['owner_added', 'owner_removed', 'owner_added'])
    // Not vacuous: ordered by created_at the removal would come out last.
    const [last, removal] = events
    expect(last?.created_at.getTime()).toBeLessThan(removal?.created_at.getTime() ?? 0)
  })

  it('QK010 names the argument', async () => {
    const at = await newFirm(app)
    for (const [token, accountId, argument] of [
      [null, at.accountId, 'p_token_hash'],
      [key32().subarray(0, 31), at.accountId, 'p_token_hash'],
      [at.boss.token, null, 'p_account_id'],
    ] as const) {
      await expect(accountEvents(app, token, accountId), argument).rejects.toMatchObject({
        code: INVALID_ARGUMENT,
        message: expect.stringMatching(new RegExp(`invalid argument ${argument}$`)) as string,
      })
    }
  })
})

describe('account_member_event is append-only and closed to the application', () => {
  let at: Firm

  beforeAll(async () => {
    at = await newFirm(app)
    await ownerAdd(app, at.boss.token, at.accountId, (await worker(at)).id)
  })

  const STATEMENTS = [
    `update account_member_event set action = 'person_removed' where account_id = $1`,
    'delete from account_member_event where account_id = $1',
  ]
  const appendOnly = {
    ok: false,
    code: PG.appendOnly,
    message: expect.stringMatching(/append-only/) as string,
  }

  it('the owner cannot update, delete or truncate, with replica triggers too', async () => {
    for (const role of ['origin', 'replica']) {
      await owner.query('begin')
      try {
        await owner.query(`set local session_replication_role = ${role}`)
        for (const sql of STATEMENTS) {
          expect(await attempt(owner, sql, [at.accountId]), `${role}: ${sql}`).toMatchObject(
            appendOnly,
          )
        }
        expect(await attempt(owner, 'truncate account_member_event'), role).toMatchObject(
          appendOnly,
        )
      } finally {
        await owner.query('rollback')
      }
    }
    expect(await storedEvents(owner, at.accountId)).toHaveLength(1)
  })

  it('the application can do nothing with the table or its sequence', async () => {
    await app.query('begin')
    try {
      // The account scope opens nothing: the privilege is missing, not the row rule.
      await app.query(`select set_config('app.account_id', $1, true)`, [at.accountId])
      for (const [sql, values] of [
        ['select seq from account_member_event', []],
        [
          `insert into account_member_event (account_id, user_id, action, created_by)
           values ($1, $2, 'person_restored', $2)`,
          [at.accountId, at.boss.id],
        ],
        ...STATEMENTS.map((sql) => [sql, [at.accountId]] as const),
        ['truncate account_member_event', []],
        ['select * from account_member_event_seq_seq', []],
        [`select nextval('account_member_event_seq_seq')`, []],
      ] as const) {
        expect(await attempt(app, sql, values), sql).toMatchObject({
          ok: false,
          code: PG.insufficientPrivilege,
        })
      }
    } finally {
      await app.query('rollback')
    }
  })

  it('seq is given by the database only, and an unknown action is refused', async () => {
    await owner.query('begin')
    try {
      const given = await attempt(
        owner,
        `insert into account_member_event (seq, account_id, user_id, action, created_by)
         values (1, $1, $2, 'owner_added', $2)`,
        [at.accountId, at.boss.id],
      )
      // generated_always: cannot insert a non-DEFAULT value into an identity column.
      expect(given).toMatchObject({ ok: false, code: '428C9' })
      const unknown = await attempt(
        owner,
        `insert into account_member_event (account_id, user_id, action, created_by)
         values ($1, $2, 'owner_changed', $2)`,
        [at.accountId, at.boss.id],
      )
      expect(unknown).toMatchObject({ ok: false, code: PG.checkViolation })
    } finally {
      await owner.query('rollback')
    }
  })
})
