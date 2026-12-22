// Invitations on two real connections (decision 0013 §9, §10): the lock order, who waits and who
// does not, and what is asked again after the wait. The functions run as the application role; what
// no function does (suspending an account, archiving a project, a change made past the functions) is
// done by the owner under the lock such a change takes.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { newUserWithSession } from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { codeOf, email } from './helpers/auth.ts'
import { beginScope, install, installLock, uninstallRoles, writeRevert } from './helpers/install.ts'
import {
  accountEvent,
  invitationAccept,
  invitationCreate,
  invitationRevoke,
  membership,
  registered,
  sent,
  storedInvitations,
} from './helpers/invitations.ts'
import type { Sent } from './helpers/invitations.ts'
import {
  addSecondOwner,
  backendPid,
  newFirm,
  ownerRemove,
  storedEvents,
  untilWaiting,
} from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import { memberDeactivate, memberId, personRemove, removed } from './helpers/people-members.ts'
import {
  ROLES,
  emailOf,
  installedFirm,
  memberOf,
  membershipOperations,
  newParty,
} from './helpers/people.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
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

let at: Firm
let manager: User
let client: string

beforeEach(async () => {
  at = await installedFirm(app)
  manager = await memberOf(app, owner, at, { roles: ['lead'] })
  client = await newParty(app, at, 'client')
})

const send = (f: Partial<Parameters<typeof sent>[2]> = {}, place = at): Promise<Sent> =>
  sent(owner, place, { partyId: client, ...f })

/** Two connections, closed together: one may still wait for a lock the other holds. */
async function withPair(
  first: () => Promise<pg.Client>,
  body: (one: pg.Client, two: pg.Client) => Promise<void>,
): Promise<void> {
  const [one, two] = await Promise.all([first(), db.app()])
  try {
    await body(one, two)
  } finally {
    await Promise.all([one.end(), two.end()])
  }
}

/**
 * Starts `waiter` while `holder` keeps what its step locked, commits the step once the waiter
 * waits, and returns the waiter's answer.
 */
async function after<T>(
  first: () => Promise<pg.Client>,
  step: (holder: pg.Client) => Promise<void>,
  waiter: (client: pg.Client) => Promise<T>,
): Promise<T> {
  const answers: T[] = []
  await withPair(first, async (holder, client) => {
    await holder.query('begin')
    await step(holder)
    const pid = await backendPid(client)
    const waiting = waiter(client)
    await untilWaiting(owner, pid)
    await holder.query('commit')
    answers.push(await waiting)
  })
  const [answer] = answers
  if (answer === undefined) throw new Error('no answer')
  return answer
}

const invitationOperations = async (): Promise<readonly unknown[]> =>
  (await membershipOperations(owner, at.projectId))
    .filter((o) => o.source_ref.startsWith('invitation:'))
    .map((o) => o.detail['action'])

const lockAccount = (holder: pg.Client): Promise<unknown> =>
  holder.query('select 1 from account where id = $1 for no key update', [at.accountId])
const lockProject = (holder: pg.Client): Promise<unknown> =>
  holder.query('select 1 from project where id = $1 for no key update', [at.projectId])

describe('accepting', () => {
  it('the same invitation twice: accepted and replayed, one member, one operation', async () => {
    const invitation = await send()
    const user = await registered(app, invitation.email)
    const answer = await after(
      db.app,
      async (first) => {
        const { outcome } = await invitationAccept(first, user.token, invitation.h1)
        expect(outcome).toBe('accepted')
      },
      (second) => invitationAccept(second, user.token, invitation.h1),
    )
    expect(answer).toMatchObject({ outcome: 'replayed', project_id: at.projectId })
    expect(await membership(owner, at, user)).toMatchObject({ active: true })
    expect(await invitationOperations()).toEqual(['invitation_accepted'])
  })

  it('a double click: the first one commits at any moment of the second, which is replayed', async () => {
    await withPair(db.app, async (one, two) => {
      for (let i = 0; i < 30; i += 1) {
        const invitation = await send()
        const user = await registered(app, invitation.email)
        await one.query('begin')
        const first = await invitationAccept(one, user.token, invitation.h1)
        expect(first.outcome).toBe('accepted')
        const second = invitationAccept(two, user.token, invitation.h1)
        await new Promise((resolve) => setTimeout(resolve, i / 2))
        await one.query('commit')
        expect((await second).outcome, `after ${String(i / 2)} ms`).toBe('replayed')
      }
    })
  })

  it('a double click: the state is read before the row, so the second one is never used', async () => {
    // The first request commits after the second one began to ask for the state and before it got
    // the answer. The row read afterwards then says who accepted it; a row read before would not,
    // and the answer would be 'used'. For this test, in this scratch database, the helper waits at
    // an advisory lock and then answers with the real one, so no timing is involved.
    const GATE = 20131
    await owner.query(
      `alter function app_invitation_state(uuid) rename to app_invitation_state_real;
       create function app_invitation_state(p_invitation_id uuid) returns text
       language plpgsql volatile set search_path = '' as $$
       begin
         perform pg_catalog.pg_advisory_xact_lock_shared(${String(GATE)});
         return public.app_invitation_state_real(p_invitation_id);
       end $$`,
    )
    try {
      const invitation = await send()
      const user = await registered(app, invitation.email)
      await withPair(db.app, async (first, second) => {
        // The holder of the gate passes it itself.
        await first.query('select pg_advisory_lock($1)', [GATE])
        await first.query('begin')
        const { outcome } = await invitationAccept(first, user.token, invitation.h1)
        expect(outcome).toBe('accepted')
        const pid = await backendPid(second)
        const waiting = invitationAccept(second, user.token, invitation.h1)
        await untilWaiting(owner, pid)
        const lock = await owner.query(
          'select locktype from pg_locks where pid = $1 and not granted',
          [pid],
        )
        expect(lock.rows).toEqual([{ locktype: 'advisory' }])
        await first.query('commit')
        await first.query('select pg_advisory_unlock($1)', [GATE])
        expect(await waiting).toMatchObject({ outcome: 'replayed', project_id: at.projectId })
      })
    } finally {
      await owner.query(
        `drop function app_invitation_state(uuid);
         alter function app_invitation_state_real(uuid) rename to app_invitation_state`,
      )
    }
  })

  it('both clicks at the same time: one accepted, one replayed', async () => {
    const invitation = await send()
    const user = await registered(app, invitation.email)
    await withPair(db.app, async (one, two) => {
      const answers = await Promise.all(
        [one, two].map((c) => invitationAccept(c, user.token, invitation.h1)),
      )
      expect(answers.map((a) => a.outcome).toSorted()).toEqual(['accepted', 'replayed'])
    })
  })

  it('withdrawn while it waits: revoked, nobody joins', async () => {
    const invitation = await send()
    const user = await registered(app, invitation.email)
    const answer = await after(
      db.app,
      async (first) => {
        const { boss, projectId } = at
        expect(await invitationRevoke(first, boss.token, projectId, invitation.id)).toBe('revoked')
      },
      (second) => invitationAccept(second, user.token, invitation.h1),
    )
    expect(answer).toMatchObject({ outcome: 'revoked', project_id: null })
    expect(await membership(owner, at, user)).toBeUndefined()
  })

  it('its row changes under the row lock alone: the state is read after that lock too', async () => {
    const invitation = await send()
    const user = await registered(app, invitation.email)
    const answer = await after(
      db.owner,
      async (holder) => {
        await holder.query(
          'update invitation set revoked_at = now(), revoked_by = created_by where id = $1',
          [invitation.id],
        )
      },
      (c) => invitationAccept(c, user.token, invitation.h1),
    )
    expect(answer.outcome).toBe('revoked')
    expect(await membership(owner, at, user)).toBeUndefined()
  })

  it('withdrawing while it is being accepted: closed, the member stays', async () => {
    const invitation = await send()
    const user = await registered(app, invitation.email)
    const answer = await after(
      db.app,
      async (first) => {
        const { outcome } = await invitationAccept(first, user.token, invitation.h1)
        expect(outcome).toBe('accepted')
      },
      (second) => invitationRevoke(second, at.boss.token, at.projectId, invitation.id),
    )
    expect(answer).toBe('closed')
    expect((await membership(owner, at, user))?.active).toBe(true)
    expect((await storedInvitations(owner, at.projectId))[0]?.revoked_at).toBeNull()
  })

  it('replaced by a new invitation while it waits: revoked; the new one works', async () => {
    const old = await send()
    const user = await registered(app, old.email)
    const answer = await after(
      db.app,
      async (first) => {
        const a = { email: old.email, partyId: client }
        const created = await invitationCreate(first, at.boss.token, at.projectId, a)
        expect(created).toEqual({ outcome: 'created', replaced: true })
      },
      (second) => invitationAccept(second, user.token, old.h1),
    )
    expect(answer.outcome).toBe('revoked')
  })

  describe('against the functions that end a membership or an ownership, both ways', () => {
    /** The person accepts first; the other call waits, and its answer is returned. */
    const acceptedBefore = <T>(
      user: User,
      invitation: Sent,
      other: (c: pg.Client) => Promise<T>,
    ): Promise<T> =>
      after(
        db.app,
        async (first) => {
          const { outcome } = await invitationAccept(first, user.token, invitation.h1)
          expect(outcome).toBe('accepted')
        },
        other,
      )
    /** The other call comes first and answers `expected`; what the waiting acceptance answers. */
    const acceptedAfter = async (
      user: User,
      invitation: Sent,
      other: (c: pg.Client) => Promise<unknown>,
      expected: unknown,
    ): Promise<string> => {
      const answer = await after(
        db.app,
        async (first) => {
          expect(await other(first)).toEqual(expected)
        },
        (c) => invitationAccept(c, user.token, invitation.h1),
      )
      return answer.outcome
    }

    it('taken out of the company first: revoked, and they stay out', async () => {
      const user = await memberOf(app, owner, at, { roles: ['viewer'], active: false })
      const invitation = await send({ email: await emailOf(owner, user) })
      const removal = (c: pg.Client): Promise<unknown> =>
        personRemove(c, at.boss.token, at.accountId, user.id)
      expect(await acceptedAfter(user, invitation, removal, removed(0, 1))).toBe('revoked')
      expect((await membership(owner, at, user))?.active).toBe(false)
      expect((await storedEvents(owner, at.accountId)).map((e) => e.action)).toEqual([
        'person_removed',
      ])
    })

    it('taken out while it waits, had the invitation been left alone: outdated', async () => {
      const user = await memberOf(app, owner, at, { roles: ['viewer'], active: false })
      const invitation = await send({ by: manager.id, email: await emailOf(owner, user) })
      const answer = await after(
        db.owner,
        async (holder) => {
          await lockAccount(holder)
          await accountEvent(holder, at, user, 'person_removed')
        },
        (c) => invitationAccept(c, user.token, invitation.h1),
      )
      expect(answer.outcome).toBe('outdated')
      expect((await membership(owner, at, user))?.active).toBe(false)
    })

    it('taken out of the company after: the removal sees the new member and ends it', async () => {
      const user = await memberOf(app, owner, at, { roles: ['viewer'], active: false })
      const invitation = await send({ email: await emailOf(owner, user) })
      const answer = await acceptedBefore(user, invitation, (c) =>
        personRemove(c, at.boss.token, at.accountId, user.id),
      )
      expect(answer).toEqual(removed(1, 0))
      expect((await membership(owner, at, user))?.active).toBe(false)
    })

    it('taken out of the project first: revoked; after: the membership ends', async () => {
      const user = await memberOf(app, owner, at, { roles: ['viewer'], active: false })
      const id = await memberId(owner, at.projectId, user)
      const address = await emailOf(owner, user)
      const ending = (c: pg.Client): Promise<string> =>
        memberDeactivate(c, manager.token, at.projectId, id)
      const early = await send({ email: address })
      expect(await acceptedAfter(user, early, ending, 'deactivated')).toBe('revoked')
      expect((await membership(owner, at, user))?.active).toBe(false)
      const late = await send({ email: address })
      expect(await acceptedBefore(user, late, ending)).toBe('deactivated')
      expect((await membership(owner, at, user))?.active).toBe(false)
    })

    it('the sender stops being an owner first: outdated; after: the member stays', async () => {
      const second = await addSecondOwner(app, owner, at.accountId)
      const third = await addSecondOwner(app, owner, at.accountId)
      const ending =
        (sender: User) =>
        (c: pg.Client): Promise<unknown> =>
          ownerRemove(c, at.boss.token, at.accountId, sender.id)
      const early = await send({ by: second.id })
      const refused = await registered(app, early.email)
      const outcome = await acceptedAfter(refused, early, ending(second), { outcome: 'removed' })
      expect(outcome).toBe('outdated')
      expect(await membership(owner, at, refused)).toBeUndefined()
      const late = await send({ by: third.id })
      const user = await registered(app, late.email)
      expect(await acceptedBefore(user, late, ending(third))).toEqual({ outcome: 'removed' })
      expect((await membership(owner, at, user))?.active).toBe(true)
    })

    it('the sender is taken out of the company first: revoked', async () => {
      const invitation = await send({ by: manager.id })
      const user = await registered(app, invitation.email)
      const removal = (c: pg.Client): Promise<unknown> =>
        personRemove(c, at.boss.token, at.accountId, manager.id)
      expect(await acceptedAfter(user, invitation, removal, removed(1, 1))).toBe('revoked')
      expect(await membership(owner, at, user)).toBeUndefined()
    })
  })

  it.each<[string, string, string]>([
    ['the account is suspended', `update account set status = 'suspended'`, 'unavailable'],
    ['the project is archived', `update project set status = 'archived'`, 'project_archived'],
  ])('%s while it waits', async (_label, sql, outcome) => {
    const invitation = await send()
    const user = await registered(app, invitation.email)
    const id = sql.includes('account') ? at.accountId : at.projectId
    const answer = await after(
      db.owner,
      async (holder) => {
        await holder.query(`${sql} where id = $1`, [id])
      },
      (c) => invitationAccept(c, user.token, invitation.h1),
    )
    expect(answer.outcome).toBe(outcome)
    expect(await membership(owner, at, user)).toBeUndefined()
  })

  it.each<[string, string]>([
    ['loses the role', `update project_member set role_keys = '{viewer}' where user_id = $1`],
    ['leaves the project', `update project_member set active = false where user_id = $1`],
  ])('the sender %s while it waits: outdated', async (_label, sql) => {
    const invitation = await send({ by: manager.id })
    const user = await registered(app, invitation.email)
    const answer = await after(
      db.owner,
      async (holder) => {
        await lockProject(holder)
        expect((await holder.query(sql, [manager.id])).rowCount).toBe(1)
      },
      (c) => invitationAccept(c, user.token, invitation.h1),
    )
    expect(answer.outcome).toBe('outdated')
    expect(await membership(owner, at, user)).toBeUndefined()
  })

  it('an owner makes the person active again while it waits: already_member, their roles stay', async () => {
    const user = await memberOf(app, owner, at, { roles: ['client_qc'], active: false })
    const invitation = await send({ email: await emailOf(owner, user) })
    const answer = await after(
      db.owner,
      async (holder) => {
        await lockProject(holder)
        await holder.query('update project_member set active = true where user_id = $1', [user.id])
      },
      (c) => invitationAccept(c, user.token, invitation.h1),
    )
    expect(answer.outcome).toBe('already_member')
    expect((await membership(owner, at, user))?.role_keys).toEqual(['client_qc'])
  })

  it("two owners' invitations into two projects take somebody back once", async () => {
    const other = { ...at, projectId: randomUUID() }
    await app.query(
      `select * from app_project_create($1, $2, $3, 'İkinci', null, 'Europe/Istanbul')`,
      [at.boss.token, other.projectId, at.accountId],
    )
    await install(app, at.boss, other, { roles: ROLES })
    const user = await newUserWithSession(app)
    await accountEvent(owner, at, user, 'person_removed')
    const address = await emailOf(owner, user)
    const [first, second] = [
      await send({ email: address }),
      await send({ email: address, partyId: await newParty(app, other, 'client') }, other),
    ]
    await withPair(db.app, async (one, two) => {
      const answers = await Promise.all([
        invitationAccept(one, user.token, first.h1),
        invitationAccept(two, user.token, second.h1),
      ])
      expect(answers.map((a) => a.outcome)).toEqual(['accepted', 'accepted'])
    })
    // Both hold the account FOR SHARE only, so both may see the removal; the last event decides
    // and it is the same.
    const actions = (await storedEvents(owner, at.accountId)).map((e) => e.action)
    expect(actions[0]).toBe('person_removed')
    expect(new Set(actions.slice(1))).toEqual(new Set(['person_restored']))
  })

  it('the account FOR SHARE, then the project FOR NO KEY UPDATE, then the invitation', async () => {
    const invitation = await send()
    const user = await registered(app, invitation.email)
    await withPair(db.owner, async (holder, c) => {
      const can = (table: string, id: string, strength: string): Promise<string> =>
        codeOf(holder, `select 1 from ${table} where id = $1 for ${strength} nowait`, [id])
      await holder.query('begin')
      await lockAccount(holder)
      await c.query('begin')
      const pid = await backendPid(c)
      const waiting = invitationAccept(c, user.token, invitation.h1)
      await untilWaiting(owner, pid)
      // While it waits for the account it holds neither of the others.
      expect(await can('project', at.projectId, 'update')).toBe('ok')
      expect(await can('invitation', invitation.id, 'update')).toBe('ok')
      await holder.query('commit')
      expect((await waiting).outcome).toBe('accepted')
      expect([
        await can('account', at.accountId, 'share'),
        await can('account', at.accountId, 'no key update'),
        await can('project', at.projectId, 'key share'),
        await can('project', at.projectId, 'share'),
      ]).toEqual(['ok', LOCK_NOT_AVAILABLE, 'ok', LOCK_NOT_AVAILABLE])
      await c.query('commit')
    })
  })

  it('somebody who is refused at once waits for no lock and keeps none', async () => {
    const open = await send()
    const user = await registered(app, open.email)
    const stranger = await newUserWithSession(app)
    const closed = await send()
    await owner.query(
      'update invitation set revoked_at = now(), revoked_by = created_by where id = $1',
      [closed.id],
    )
    await withPair(db.owner, async (holder, c) => {
      const lockAll = async (strength: string): Promise<void> => {
        for (const [table, id] of [
          ['account', at.accountId],
          ['project', at.projectId],
          ['invitation', open.id],
          ['invitation', closed.id],
        ] as const) {
          await holder.query(`select 1 from ${table} where id = $1 for ${strength}`, [id])
        }
      }
      await holder.query('begin')
      await lockAll('update')
      await c.query(`set lock_timeout = '500ms'`)
      expect((await invitationAccept(c, stranger.token, open.h1)).outcome).toBe('email_mismatch')
      expect((await invitationAccept(c, user.token, closed.h1)).outcome).toBe('revoked')
      // Control: the invited person does wait.
      const waited = await invitationAccept(c, user.token, open.h1).catch((e: unknown) => e)
      expect(waited).toMatchObject({ code: LOCK_NOT_AVAILABLE })
      await holder.query('rollback')

      await c.query('begin')
      expect((await invitationAccept(c, stranger.token, open.h1)).outcome).toBe('email_mismatch')
      await holder.query('begin')
      await lockAll('update nowait')
      await holder.query('rollback')
      await c.query('rollback')
    })
  })
})

describe('opening', () => {
  const create = (
    c: pg.Client,
    a: Parameters<typeof invitationCreate>[3],
    place = at,
  ): ReturnType<typeof invitationCreate> =>
    invitationCreate(c, place.boss.token, place.projectId, { partyId: client, ...a })

  it('two invitations to one address at once: both are opened, one stays', async () => {
    const address = email()
    const [first, second] = [randomUUID(), randomUUID()]
    const answer = await after(
      db.app,
      async (one) => {
        const created = await create(one, { id: first, email: address })
        expect(created).toEqual({ outcome: 'created', replaced: false })
      },
      (two) => create(two, { id: second, email: address.toUpperCase() }),
    )
    expect(answer).toEqual({ outcome: 'created', replaced: true })
    const open = (await storedInvitations(owner, at.projectId)).filter((i) => i.revoked_at === null)
    expect(open.map((i) => i.id)).toEqual([second])
  })

  it('the same request twice at once: created and replayed, one row', async () => {
    const a = { id: randomUUID(), email: email() }
    await withPair(db.app, async (one, two) => {
      const answers = await Promise.all([create(one, a), create(two, a)])
      expect(answers.map((r) => r.outcome).toSorted()).toEqual(['created', 'replayed'])
    })
    expect(await storedInvitations(owner, at.projectId)).toHaveLength(1)
    expect(await invitationOperations()).toEqual(['invited'])
  })

  it('the same id in two projects at once: conflict, and there the old invitation stays', async () => {
    const other = await installedFirm(app)
    const partyId = await newParty(app, other, 'client')
    const old = await send({ partyId }, other)
    const before = await membershipOperations(owner, other.projectId)
    const id = randomUUID()
    const answer = await after(
      db.app,
      async (one) => {
        expect((await create(one, { id })).outcome).toBe('created')
      },
      (two) => create(two, { id, email: old.email, partyId }, other),
    )
    expect(answer).toEqual({ outcome: 'conflict', replaced: null })
    const rows = await storedInvitations(owner, other.projectId)
    expect(rows).toMatchObject([{ id: old.id, revoked_at: null }])
    expect(await membershipOperations(owner, other.projectId)).toEqual(before)
  })

  it('two at once with one place left today: the second one counts the first', async () => {
    await owner.query(
      `insert into invitation (account_id, project_id, email, role_keys, party_id, token_hash,
                               expires_at, created_by)
       select $1, $2, 'dolgu.' || g || '@example.test', '{viewer}', $3,
              sha256(uuid_send(gen_random_uuid())), now(), $4 from generate_series(1, 99) g`,
      [at.accountId, at.projectId, client, at.boss.id],
    )
    const answer = await after(
      db.app,
      async (one) => {
        expect((await create(one, {})).outcome).toBe('created')
      },
      (two) => create(two, {}),
    )
    expect(answer).toEqual({ outcome: 'limit_reached', replaced: null })
  })

  it('the sender loses the role while it waits: forbidden', async () => {
    const answer = await after(
      db.owner,
      async (holder) => {
        await lockProject(holder)
        await holder.query(
          `update project_member set role_keys = '{viewer}' where project_id = $1 and user_id = $2`,
          [at.projectId, manager.id],
        )
      },
      (c) => invitationCreate(c, manager.token, at.projectId, { partyId: client }),
    )
    expect(answer).toEqual({ outcome: 'forbidden', replaced: null })
  })

  describe('against the undoing of an installation', () => {
    async function firmToUndo(): Promise<{
      readonly place: Firm
      readonly rows: Awaited<ReturnType<typeof install>>
      readonly partyId: string
    }> {
      const place = await newFirm(app)
      const rows = await install(app, place.boss, place, { roles: ROLES })
      return { place, rows, partyId: await newParty(app, place, 'client') }
    }

    it('the undo waits for an invitation being opened and then sees it', async () => {
      const { place, rows, partyId } = await firmToUndo()
      await withPair(db.app, async (opener, reverter) => {
        await opener.query('begin')
        expect((await create(opener, { partyId }, place)).outcome).toBe('created')
        await beginScope(reverter, place)
        const pid = await backendPid(reverter)
        const lock = installLock(reverter, place.boss.token, place.projectId)
        await untilWaiting(owner, pid)
        await opener.query('commit')
        expect(await lock).toMatchObject({
          outcome: 'locked',
          current_definition_id: rows.versionId,
        })
        const seen = await reverter.query('select 1 from invitation where project_id = $1', [
          place.projectId,
        ])
        expect(seen.rowCount).toBe(1)
      })
    })

    it('an invitation waits for a running undo and is then refused: setup_pending', async () => {
      const { place, rows, partyId } = await firmToUndo()
      await withPair(db.app, async (reverter, opener) => {
        await beginScope(reverter, place)
        const { outcome } = await installLock(reverter, place.boss.token, place.projectId)
        expect(outcome).toBe('locked')
        const pid = await backendPid(opener)
        const waiting = create(opener, { partyId }, place)
        await untilWaiting(owner, pid)
        const revertId = await writeRevert(reverter, place.boss, place, rows)
        await uninstallRoles(reverter, place.boss.token, place.projectId, revertId)
        await reverter.query('commit')
        expect(await waiting).toEqual({ outcome: 'setup_pending', replaced: null })
      })
      expect(await storedInvitations(owner, place.projectId)).toEqual([])
    })
  })
})
