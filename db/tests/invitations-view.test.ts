// Withdrawing, listing and looking at invitations (app_invitation_revoke, app_project_invitations,
// app_invitation_preview; decision 0013 §2, §5, §9), and the counter of keys that open nothing.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { setProjectStatus } from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { counter, key32, setCounter } from './helpers/auth.ts'
import type { CounterKey } from './helpers/auth.ts'
import {
  invitationAccept,
  invitationPreview,
  invitationRevoke,
  projectInvitations,
  registered,
  sent,
  setRoles,
  storedInvitations,
} from './helpers/invitations.ts'
import type { ListedInvitation, Preview, Sent } from './helpers/invitations.ts'
import type { Firm } from './helpers/membership.ts'
import {
  ROLES,
  installedFirm,
  memberOf,
  membershipOperations,
  newParty,
  plainRole,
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
const change = (invitation: Sent, set: string): Promise<unknown> =>
  owner.query(`update invitation set ${set} where id = $1`, [invitation.id])
const revoke = (user: User, id: string): Promise<string> =>
  invitationRevoke(app, user.token, at.projectId, id)

const ACCEPTED = 'accepted_at = now(), accepted_by = created_by'
const WITHDRAWN = 'revoked_at = now(), revoked_by = created_by'
const HIDDEN = 'email = null, email_hidden_at = now()'

const stateOf = async (): Promise<readonly unknown[]> => [
  await storedInvitations(owner, at.projectId),
  await membershipOperations(owner, at.projectId),
]

describe('app_invitation_revoke', () => {
  it('closes it with an operation; again: the same answer, nothing written', async () => {
    const invitation = await send({ roles: ['client_qc', 'viewer'] })
    expect(await revoke(manager, invitation.id)).toBe('revoked')
    const [row] = await storedInvitations(owner, at.projectId)
    expect(row).toMatchObject({ revoked_by: manager.id, accepted_at: null })
    expect(row?.revoked_at).not.toBeNull()
    const operations = (await membershipOperations(owner, at.projectId)).filter((o) =>
      o.source_ref.startsWith('invitation:'),
    )
    expect(operations).toEqual([
      expect.objectContaining({
        actor_id: manager.id,
        source_ref: `invitation:${invitation.id}`,
        detail: {
          action: 'invitation_revoked',
          before: { role_keys: ['client_qc', 'viewer'], party_id: client },
          after: null,
        },
      }),
    ])
    const before = await stateOf()
    expect(await revoke(at.boss, invitation.id)).toBe('revoked')
    expect(await stateOf()).toEqual(before)
    const user = await registered(app, invitation.email)
    expect((await invitationAccept(app, user.token, invitation.h1)).outcome).toBe('revoked')
  })

  it('closed for an accepted one and for one with a hidden address', async () => {
    const used = await send()
    await change(used, ACCEPTED)
    const hidden = await send({ expiresIn: '-1 day', roles: ['lead'] })
    await change(hidden, HIDDEN)
    const before = await stateOf()
    for (const user of [at.boss, manager]) {
      for (const { id } of [used, hidden]) expect(await revoke(user, id)).toBe('closed')
    }
    expect(await stateOf()).toEqual(before)
  })

  it('role_not_allowed for a manager and a restricted role, expired or not; an owner may', async () => {
    for (const expiresIn of ['7 days', '-1 day']) {
      const { id } = await send({ roles: ['viewer', 'lead'], expiresIn })
      const before = await stateOf()
      expect(await revoke(manager, id)).toBe('role_not_allowed')
      expect(await stateOf()).toEqual(before)
      expect(await revoke(at.boss, id)).toBe('revoked')
    }
  })

  it('expired ones, and in an archived project: withdrawing only narrows', async () => {
    expect(await revoke(manager, (await send({ expiresIn: '-1 day' })).id)).toBe('revoked')
    const open = await send()
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await revoke(manager, open.id)).toBe('revoked')
  })

  it("not_found: no such invitation, or another project's, which stays", async () => {
    const other = await installedFirm(app)
    const partyId = await newParty(app, other, 'client')
    const foreign = await send({ partyId }, other)
    expect(await revoke(at.boss, randomUUID())).toBe('not_found')
    expect(await revoke(at.boss, foreign.id)).toBe('not_found')
    expect((await storedInvitations(owner, other.projectId))[0]?.revoked_at).toBeNull()
  })
})

describe('app_project_invitations', () => {
  const list = (user: User): Promise<readonly ListedInvitation[]> =>
    projectInvitations(app, user.token, at.projectId)

  /** An invitation opened and closed in the past: the frozen row is written past its trigger. */
  async function aged(
    age: string,
    set: string | null,
    f: Parameters<typeof send>[0] = {},
  ): Promise<Sent> {
    const invitation = await send(f)
    await owner.query('alter table invitation disable trigger invitation_frozen')
    if (set !== null) await change(invitation, set)
    await change(invitation, `created_at = now() - interval '${age}'`)
    await owner.query('alter table invitation enable always trigger invitation_frozen')
    return invitation
  }
  const past = (column: 'accepted' | 'revoked', ago: string): string =>
    `${column}_at = now() - interval '${ago}', ${column}_by = created_by`

  it('open and expired ones however old, closed ones for 30 days, newest first', async () => {
    const roles = ['client_qc', 'viewer']
    const open = await aged('1 day', null, { roles })
    const expired = await aged('307 days', null, { expiresIn: '-300 days' })
    const hidden = await aged('100 days', HIDDEN, { expiresIn: '-93 days' })
    const accepted = await aged('31 days', past('accepted', '29 days'))
    const revoked = await aged('32 days', past('revoked', '29 days 23 hours'), { roles: ['lead'] })
    await aged('33 days', past('accepted', '31 days'))
    await aged('34 days', past('revoked', '30 days 1 hour'))
    const rows = await list(at.boss)
    expect(rows.map((r) => [r.invitation_id, r.state, r.can_change])).toEqual([
      [open.id, 'open', true],
      [accepted.id, 'accepted', false],
      [revoked.id, 'revoked', false],
      [hidden.id, 'expired', false],
      [expired.id, 'expired', true],
    ])
    const [first] = rows
    expect(first).toEqual({
      invitation_id: open.id,
      email: open.email,
      role_keys: roles,
      party_id: client,
      state: 'open',
      created_at: expect.any(Date) as Date,
      expires_at: expect.any(Date) as Date,
      can_change: true,
    })
    expect(Number(first?.expires_at)).toBeGreaterThan(Date.now())
    expect(rows[3]?.email).toBeNull()
  })

  it('no row without a level, and none of another project', async () => {
    await send()
    const other = await installedFirm(app)
    const member = await memberOf(app, owner, at, { roles: ['editor', 'viewer'] })
    const former = await memberOf(app, owner, at, { roles: ['lead'], active: false })
    for (const user of [member, former, other.boss]) expect(await list(user)).toEqual([])
    expect(await projectInvitations(app, key32(), at.projectId)).toEqual([])
    expect(await projectInvitations(app, other.boss.token, other.projectId)).toEqual([])
    expect(await list(manager)).toHaveLength(1)
  })

  it('can_change says what app_invitation_revoke answers', async () => {
    await setRoles(owner, at, { ...ROLES, odd: plainRole({ ai_spend: undefined }) })
    for (const expiresIn of ['7 days', '-1 day']) {
      for (const roles of [['viewer'], ['viewer', 'lead'], ['editor'], ['odd'], ['gone_role']]) {
        await send({ roles, expiresIn })
      }
    }
    await change(await send({ expiresIn: '-1 day' }), HIDDEN)
    for (const user of [manager, at.boss]) {
      const rows = await list(user)
      expect(rows).toHaveLength(11)
      for (const row of rows) {
        await app.query('begin')
        const answer = await revoke(user, row.invitation_id)
        await app.query('rollback')
        const label = `${row.role_keys.join()} ${row.state} ${answer}`
        expect(answer === 'revoked', label).toBe(row.can_change)
      }
      expect(rows.filter((r) => r.can_change)).toHaveLength(user === at.boss ? 10 : 4)
    }
  })
})

const alone = (outcome: string, retry: unknown = null): Record<keyof Preview, unknown> => ({
  outcome,
  account_name: null,
  project_name: null,
  role_labels: null,
  party_name: null,
  masked_email: null,
  expires_at: null,
  timezone: null,
  retry_after_seconds: retry,
})

describe('app_invitation_preview', () => {
  it('open: names, labels in order, the masked address, the last day and the time zone', async () => {
    await owner.query(
      `update project set timezone = 'Asia/Tashkent', name = 'Örnek Şantiye' where id = $1`,
      [at.projectId],
    )
    await owner.query(`update account set name = 'Örnek Yüklenici' where id = $1`, [at.accountId])
    const label = (tr: string): object => ({ tr, en: `${tr} en` })
    await setRoles(owner, at, {
      a_role: plainRole({ label: label('Birinci') }),
      b_role: plainRole({ label: null }),
      c_role: plainRole({ label: label('Üçüncü') }),
      d_role: plainRole({ label: undefined }),
    })
    const invitation = await send({
      email: 'Ornek.Davetli@firma.example.test',
      roles: ['a_role', 'b_role', 'c_role', 'd_role', 'gone_role'],
    })
    const party = await owner.query<{ name: string }>('select name from party where id = $1', [
      client,
    ])
    const seen = await invitationPreview(app, invitation.h1)
    expect(seen).toEqual({
      outcome: 'open',
      account_name: 'Örnek Yüklenici',
      project_name: 'Örnek Şantiye',
      role_labels: [label('Birinci'), label('Üçüncü')],
      party_name: party.rows[0]?.name,
      masked_email: 'O•••@f•••',
      expires_at: (await storedInvitations(owner, at.projectId))[0]?.expires_at,
      timezone: 'Asia/Tashkent',
      retry_after_seconds: null,
    })
    expect(JSON.stringify(seen)).not.toMatch(/ornek\.davetli|firma\.example/i)
  })

  it('the mask is one character, three dots, @, one character, three dots for every address', async () => {
    for (const email of ['a@b', `z@${'y'.repeat(200)}`, `${'q'.repeat(64)}@w.example.test`]) {
      const { masked_email: mask } = await invitationPreview(app, (await send({ email })).h1)
      expect(mask).toBe(`${email.charAt(0)}•••@${email.charAt(email.indexOf('@') + 1)}•••`)
    }
  })

  it('no role left in the definition: an empty list, and still open', async () => {
    const invitation = await send({ roles: ['gone_role'] })
    const seen = await invitationPreview(app, invitation.h1)
    expect(seen).toMatchObject({ outcome: 'open', role_labels: [] })
  })

  it.each([
    ['used', ACCEPTED, '7 days'],
    ['revoked', WITHDRAWN, '7 days'],
    ['expired', null, '-1 second'],
    ['expired', HIDDEN, '-1 second'],
  ])('%s: the state and nothing else', async (outcome, set, expiresIn) => {
    const invitation = await send({ expiresIn })
    if (set !== null) await change(invitation, set)
    expect(await invitationPreview(app, invitation.h1)).toEqual(alone(outcome))
  })

  it('waits for no lock and counts nothing; project_archived: the state alone', async () => {
    const invitation = await send()
    const ip = key32()
    await owner.query('begin')
    try {
      await owner.query('select 1 from account where id = $1 for update', [at.accountId])
      await owner.query('select 1 from project where id = $1 for update', [at.projectId])
      await owner.query('select 1 from invitation where id = $1 for update', [invitation.id])
      await app.query(`set lock_timeout = '500ms'`)
      expect((await invitationPreview(app, invitation.h1, ip)).outcome).toBe('open')
    } finally {
      await app.query('reset lock_timeout')
      await owner.query('rollback')
    }
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await invitationPreview(app, invitation.h1, ip)).toEqual(alone('project_archived'))
    expect(await counter(owner, { purpose: 'invite_miss', key: ip })).toBeUndefined()
  })

  it('what the table keeps is no key', async () => {
    await send()
    const [row] = await storedInvitations(owner, at.projectId)
    expect(row).toBeDefined()
    expect(await invitationPreview(app, row?.token_hash ?? null)).toEqual(alone('not_found'))
  })
})

describe('keys that open nothing (invite_miss)', () => {
  const LIMIT = 30
  const missOf = (key: Buffer): CounterKey => ({ purpose: 'invite_miss', key })
  const attempts = async (ip: Buffer): Promise<number | undefined> =>
    (await counter(owner, missOf(ip)))?.attempts

  interface Answer {
    readonly outcome: string
    readonly retry_after_seconds: number | null
  }
  const CALLS: [string, (ip: Buffer) => Promise<Answer>][] = [
    ['app_invitation_preview', (ip) => invitationPreview(app, key32(), ip)],
    ['app_invitation_accept', (ip) => invitationAccept(app, at.boss.token, key32(), ip)],
  ]

  it.each(CALLS)('%s: each one is counted and kept; the 31st is throttled', async (_name, call) => {
    const ip = key32()
    for (let i = 1; i <= LIMIT; i += 1) {
      expect(await call(ip)).toMatchObject({ outcome: 'not_found', retry_after_seconds: null })
      // Read on another connection: the count was committed with the refusal.
      expect(await attempts(ip)).toBe(i)
    }
    const answer = await call(ip)
    expect(answer.outcome).toBe('throttled')
    expect(answer.retry_after_seconds).toBeGreaterThan(0)
    expect(answer.retry_after_seconds).toBeLessThanOrEqual(900)
    expect(await attempts(ip)).toBe(LIMIT + 1)
    expect((await call(key32())).outcome).toBe('not_found')
    // The window ends after 15 minutes.
    await setCounter(owner, missOf(ip), 500, '14 minutes 30 seconds')
    expect((await call(ip)).retry_after_seconds).toBeLessThanOrEqual(30)
    await setCounter(owner, missOf(ip), 500, '15 minutes 1 second')
    expect((await call(ip)).outcome).toBe('not_found')
    expect(await attempts(ip)).toBe(1)
  })

  it('one counter for both; a throttled answer carries nothing but the wait', async () => {
    const ip = key32()
    for (const [, call] of CALLS) await call(ip)
    expect(await attempts(ip)).toBe(2)
    await setCounter(owner, missOf(ip), LIMIT)
    const wait: unknown = expect.any(Number)
    expect(await invitationPreview(app, key32(), ip)).toEqual(alone('throttled', wait))
    expect(await invitationAccept(app, at.boss.token, key32(), ip)).toEqual({
      outcome: 'throttled',
      project_id: null,
      invitation_id: null,
      retry_after_seconds: wait,
    })
  })

  it('a full counter does not stop an invitation that exists, nor count it', async () => {
    const ip = key32()
    await setCounter(owner, missOf(ip), 500)
    const [open, closed] = [await send(), await send()]
    await change(closed, WITHDRAWN)
    const user = await registered(app, open.email)
    expect((await invitationPreview(app, open.h1, ip)).outcome).toBe('open')
    expect((await invitationPreview(app, closed.h1, ip)).outcome).toBe('revoked')
    const wrong = await invitationAccept(app, at.boss.token, open.h1, ip)
    expect(wrong.outcome).toBe('email_mismatch')
    expect((await invitationAccept(app, user.token, open.h1, ip)).outcome).toBe('accepted')
    expect(await attempts(ip)).toBe(500)
  })

  it('no other counter is read or moved, and an invalid session counts nothing', async () => {
    const ip = key32()
    await setCounter(owner, { purpose: 'login_ip', key: ip }, 100)
    await setCounter(owner, { purpose: 'register', key: ip }, 10)
    expect((await invitationPreview(app, key32(), ip)).outcome).toBe('not_found')
    expect(await counter(owner, { purpose: 'login_ip', key: ip })).toMatchObject({ attempts: 100 })
    expect(await counter(owner, { purpose: 'register', key: ip })).toMatchObject({ attempts: 10 })
    const answer = await invitationAccept(app, key32(), key32(), ip)
    expect(answer.outcome).toBe('not_authenticated')
    expect(await attempts(ip)).toBe(1)
  })
})
