// Closing a company account and opening it again at the same moment as something else (decision 0026
// §6, S-2a), on two real connections and in both orders. After every race: no project that is open in
// a closed account, no cap passed, and an active owner left. That no two of the paths lock each other
// out is in scope-deadlocks.test.ts too.
import type pg from 'pg'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  accountClose,
  accountCreate,
  accountReopen,
  accountRow,
  closedAgo,
  demoOpen,
  newUserWithSession,
  projectCreate,
  projectDelete,
  projectRestore,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { email } from './helpers/auth.ts'
import { invitationAccept, registered, sent } from './helpers/invitations.ts'
import { openLane } from './helpers/lock-paths.ts'
import type { Lane } from './helpers/lock-paths.ts'
import { addSecondOwner, newFirm, ownerRemove, untilWaiting } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { installedFirm, newParty } from './helpers/people.ts'
import { call, raceOn } from './helpers/races.ts'
import type { Act } from './helpers/races.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let lanes: readonly [Lane, Lane]

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  lanes = [await openLane(db), await openLane(db)]
})
afterAll(async () => {
  for (const lane of lanes) await lane.end()
  await teardown([app, owner], db)
})

/** What may never be true, whatever ran: asked over the whole database after every race. */
afterEach(async () => {
  const r = await owner.query<{ open: number; over: number; ownerless: number }>(
    `select (select count(*)::int from project as p join account as a on a.id = p.account_id
              where a.status = 'closed' and p.deleted_at is null) as open,
            (select count(*)::int from (select 1 from account where status <> 'closed'
                                         group by created_by having count(*) > 1) as o) as over,
            (select count(*)::int from account as a
              where not exists (select 1 from account_member as m
                                 where m.account_id = a.id and m.account_role = 'owner'
                                   and m.active)) as ownerless`,
  )
  expect(r.rows).toEqual([{ open: 0, over: 0, ownerless: 0 }])
})

const race = (first: Act, second: Act): Promise<readonly [unknown, unknown]> =>
  raceOn(owner, lanes, first, second)
const closing = (at: Firm, by: User = at.boss): Act =>
  call((c) => accountClose(c, by.token, at.accountId).then((r) => r.outcome))
const reopening = (id: string, by: User): Act =>
  call((c) => accountReopen(c, by.token, id).then((r) => [r.outcome, r.changed]))

/** An account whose only project is deleted. */
async function emptied(): Promise<Firm> {
  const at = await newFirm(app)
  await projectDelete(app, at.boss.token, at.accountId, at.projectId)
  return at
}

describe('closing, and', () => {
  const WAYS: Readonly<Record<string, readonly [(at: Firm) => Act, string, string]>> = {
    'a project is opened': [
      (at) => call((c) => projectCreate(c, at.boss.token, at.accountId).then((r) => r.outcome)),
      'created',
      'not_found',
    ],
    'a deleted project is opened again': [
      (at) =>
        call((c) =>
          projectRestore(c, at.boss.token, at.accountId, at.projectId).then((r) => r.outcome),
        ),
      'restored',
      'account_inactive',
    ],
    'the demo project is opened': [
      (at) => call((c) => demoOpen(c, at.boss.token, at.accountId).then((r) => r.outcome)),
      'created',
      'account_inactive',
    ],
  }
  it.each(Object.entries(WAYS))('%s, before and after', async (_what, [act, done, refused]) => {
    const [one, two] = [await emptied(), await emptied()]
    expect(await race(act(one), closing(one))).toEqual([done, 'projects_left'])
    expect(await race(closing(two), act(two))).toEqual(['closed', refused])
  })

  it('the last project is deleted: waited for, and then it closes', async () => {
    const [one, two] = [await newFirm(app), await newFirm(app)]
    const deleting = (at: Firm): Act =>
      call((c) =>
        projectDelete(c, at.boss.token, at.accountId, at.projectId).then((r) => r.outcome),
      )
    expect(await race(deleting(one), closing(one))).toEqual(['deleted', 'closed'])
    expect(await race(closing(two), deleting(two))).toEqual(['projects_left', 'deleted'])
  })

  it('the owner who closes is taken out, before and after', async () => {
    for (const order of ['removed first', 'closed first']) {
      const at = await emptied()
      const second = await addSecondOwner(app, owner, at.accountId)
      const removing = call((c) =>
        ownerRemove(c, at.boss.token, at.accountId, second.id).then((r) => r.outcome),
      )
      const isFirst = order === 'removed first'
      expect(
        await (isFirst ? race(removing, closing(at, second)) : race(closing(at, second), removing)),
      ).toEqual(isFirst ? ['removed', 'not_found'] : ['closed', 'account_inactive'])
    }
  })

  it('an invitation to the last project is accepted, before and after', async () => {
    for (const order of ['accepted first', 'closed first']) {
      const at = await installedFirm(app)
      const partyId = await newParty(app, at, 'client')
      const address = email('davetli')
      const guest = await registered(app, address)
      const { h1 } = await sent(owner, at, { email: address, roles: ['viewer'], partyId })
      const accepting = call((c) => invitationAccept(c, guest.token, h1).then((r) => r.outcome))
      // Deleting and closing in one go, so that the invitation meets the closing itself.
      const both = call(async (c) => {
        await projectDelete(c, at.boss.token, at.accountId, at.projectId)
        return (await accountClose(c, at.boss.token, at.accountId)).outcome
      })
      const isFirst = order === 'accepted first'
      expect(await (isFirst ? race(accepting, both) : race(both, accepting))).toEqual(
        isFirst ? ['accepted', 'closed'] : ['closed', 'unavailable'],
      )
      const { rowCount } = await owner.query(
        'select 1 from project_member where project_id = $1 and user_id = $2',
        [at.projectId, guest.id],
      )
      expect(rowCount).toBe(isFirst ? 1 : 0)
    }
  })

  it('it is closed twice: once, and both have the same answer', async () => {
    const at = await emptied()
    const second = await addSecondOwner(app, owner, at.accountId)
    const full = (by: User): Act =>
      call((c) => accountClose(c, by.token, at.accountId).then((r) => ({ ...r })))
    const [first, next] = await race(full(at.boss), full(second))
    expect(first).toMatchObject({ outcome: 'closed', changed: true })
    expect(next).toEqual({ ...(first as object), changed: false })
  })

  it('it is opened again, before and after', async () => {
    const [one, two] = [await emptied(), await emptied()]
    await accountClose(app, one.boss.token, one.accountId)
    expect(await race(reopening(one.accountId, one.boss), closing(one))).toEqual([
      ['reopened', true],
      'closed',
    ])
    expect(await race(closing(two), reopening(two.accountId, two.boss))).toEqual([
      'closed',
      ['reopened', true],
    ])
  })
})

describe('opening again, and', () => {
  /** Two owners; the account is closed, and `boss` created it. */
  async function closed(): Promise<{ boss: User; second: User; id: string }> {
    const boss = await newUserWithSession(app)
    const id = await accountRow(owner, boss.id)
    const second = await addSecondOwner(app, owner, id)
    await closedAgo(owner, id, '1 hour')
    return { boss, second, id }
  }

  it.each(['the creator', 'another owner'])(
    'the creator opens a new account while %s asks: one of the two',
    async (who) => {
      for (const order of ['reopened first', 'created first']) {
        const { boss, second, id } = await closed()
        const creating = call((c) => accountCreate(c, boss.token).then((r) => r.outcome))
        const again = reopening(id, who === 'the creator' ? boss : second)
        const refused = who === 'the creator' ? 'limit_reached' : 'creator_limit_reached'
        expect(
          await (order === 'reopened first' ? race(again, creating) : race(creating, again)),
        ).toEqual(
          order === 'reopened first'
            ? [['reopened', true], 'limit_reached']
            : ['created', [refused, null]],
        )
      }
    },
  )

  it('another closed account of the same creator is opened by somebody else: one of the two', async () => {
    const { boss, second, id } = await closed()
    const other = await accountRow(owner, boss.id)
    await closedAgo(owner, other, '2 hours')
    expect(await race(reopening(id, second), reopening(other, boss))).toEqual([
      ['reopened', true],
      ['limit_reached', null],
    ])
  })

  it('it is opened twice: once, and both are told so', async () => {
    const { boss, second, id } = await closed()
    expect(await race(reopening(id, boss), reopening(id, second))).toEqual([
      ['reopened', true],
      ['reopened', false],
    ])
  })

  it('whoever asks is taken out meanwhile: asked again under the lock', async () => {
    const { boss, second, id } = await closed()
    const [, waiter] = lanes
    const holder = await db.owner()
    await holder.query('begin')
    await holder.query('select 1 from app_user where id = $1 for no key update', [boss.id])
    const asked = accountReopen(waiter.client, second.token, id)
    try {
      await untilWaiting(owner, waiter.pid)
      await owner.query(
        `update account_member set active = false, ended_at = now(), ended_by = $3
          where account_id = $1 and user_id = $2`,
        [id, second.id, boss.id],
      )
    } finally {
      await holder.query('rollback')
      await holder.end()
    }
    expect((await asked).outcome).toBe('not_found')
  })

  it('who does not own it holds up nobody: neither the creator nor the account', async () => {
    const { boss, id } = await closed()
    const stranger = await newUserWithSession(app)
    const [holder] = lanes
    await holder.client.query('begin')
    try {
      expect((await accountReopen(holder.client, stranger.token, id)).outcome).toBe('not_found')
      const locks = await owner.query(
        `select 1 from pg_locks where pid = $1 and relation in ('account'::regclass, 'app_user'::regclass)
            and mode = 'RowShareLock'`,
        [holder.pid],
      )
      expect(locks.rowCount).toBe(0)
      await app.query(`set lock_timeout = '1s'`)
      expect((await accountReopen(app, boss.token, id)).outcome).toBe('reopened')
    } finally {
      await app.query('reset lock_timeout')
      await holder.client.query('rollback')
    }
  })
})
