// What the invitation functions promise whatever the flow (decision 0013 §9, §14): invalid
// arguments, the isolation level, who is refused without a trace, that temporary objects of the
// caller change no result, and how long they take. The catalog itself is in people-catalog.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  READ_COMMITTED_REQUIRED,
  addAccountMember,
  extraSession,
  newUserWithSession,
  setAccountStatus,
} from './helpers/accounts.ts'
import { INVALID_ARGUMENT, codeOf, email, key32 } from './helpers/auth.ts'
import {
  invitationAccept,
  invitationCreate,
  invitationPreview,
  invitationRevoke,
  projectInvitations,
  registered,
  sent,
  storedInvitations,
} from './helpers/invitations.ts'
import type { Firm } from './helpers/membership.ts'
import {
  ROLES,
  installedFirm,
  memberOf,
  membershipOperations,
  newParty,
  plainRole,
} from './helpers/people.ts'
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

const stateOf = async (projectId: string): Promise<readonly unknown[]> => [
  await storedInvitations(owner, projectId),
  await membershipOperations(owner, projectId),
]

describe('arguments and isolation level', () => {
  it('QK010 names the argument, never its value', async () => {
    const { boss, projectId } = await installedFirm(app)
    const bad = Buffer.from('kisa')
    const { token } = boss
    const good = key32()
    const cases: readonly [() => Promise<unknown>, string][] = [
      ...[null, bad].flatMap((value): [() => Promise<unknown>, string][] => [
        [() => invitationCreate(app, value, projectId), 'p_token_hash'],
        [() => invitationCreate(app, token, projectId, { key: value }), 'p_invite_token_hash'],
        [() => invitationRevoke(app, value, projectId), 'p_token_hash'],
        [() => projectInvitations(app, value, projectId), 'p_token_hash'],
        [() => invitationPreview(app, value), 'p_invite_key'],
        [() => invitationPreview(app, good, value), 'p_ip_key'],
        [() => invitationAccept(app, value, good), 'p_token_hash'],
        [() => invitationAccept(app, token, value), 'p_invite_key'],
        [() => invitationAccept(app, token, good, value), 'p_ip_key'],
      ]),
      [() => invitationCreate(app, token, null), 'p_project_id'],
      [() => invitationCreate(app, token, projectId, { id: null }), 'p_invitation_id'],
      [() => invitationCreate(app, token, projectId, { email: 'gizli adres' }), 'p_email'],
      [() => invitationRevoke(app, token, null), 'p_project_id'],
      [() => invitationRevoke(app, token, projectId, null), 'p_invitation_id'],
      [() => projectInvitations(app, token, null), 'p_project_id'],
    ]
    for (const [call, argument] of cases) {
      const error = (await call().then(
        () => ({ code: 'ok', message: '' }),
        (e: unknown) => e,
      )) as { code: string; message: string }
      expect(error.code, argument).toBe(INVALID_ARGUMENT)
      expect(error.message).toMatch(new RegExp(`^(app|auth): invalid argument ${argument}$`))
    }
  })

  it('the four that may write: QK012 outside READ COMMITTED; the list works in a READ ONLY one', async () => {
    const at = await installedFirm(app)
    const { boss, projectId } = at
    const partyId = await newParty(app, at, 'client')
    const invitation = await sent(owner, at, { partyId })
    await withClient(db.app, async (client) => {
      for (const level of ['repeatable read', 'serializable']) {
        for (const call of [
          () => invitationCreate(client, boss.token, projectId, { partyId }),
          () => invitationRevoke(client, boss.token, projectId, invitation.id),
          () => invitationPreview(client, invitation.h1),
          () => invitationAccept(client, boss.token, invitation.h1),
        ]) {
          await client.query(`begin isolation level ${level}`)
          const error = (await call().catch((e: unknown) => e)) as { code: string }
          expect(error.code, level).toBe(READ_COMMITTED_REQUIRED)
          await client.query('rollback')
        }
      }
      await client.query('begin read only')
      expect(await projectInvitations(client, boss.token, projectId)).toHaveLength(1)
      await client.query('commit')
    })
  })
})

describe('who may open, withdraw and list', () => {
  it('every refusal: the answer, nothing changed, nothing locked, no row in the list', async () => {
    const at = await installedFirm(app)
    const other = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const { id } = await sent(owner, at, { partyId })
    const member = await memberOf(app, owner, at, { roles: ['editor', 'viewer'] })
    const former = await memberOf(app, owner, at, { roles: ['lead'], active: false })
    const elsewhere = await memberOf(app, owner, other, { roles: ['lead'] })
    const clerk = await newUserWithSession(app)
    await addAccountMember(owner, at.accountId, clerk.id, 'project_manager')
    const revoked = await extraSession(owner, at.boss.id, { revoked: true })
    const before = await stateOf(at.projectId)
    const free = async (): Promise<void> => {
      for (const [table, row] of [
        ['account', at.accountId],
        ['project', at.projectId],
        ['invitation', id],
      ] as const) {
        const sql = `select 1 from ${table} where id = $1 for update nowait`
        expect(await withClient(db.owner, (c) => codeOf(c, sql, [row])), table).toBe('ok')
      }
    }
    await withClient(db.app, async (client) => {
      for (const [label, token, projectId, outcome] of [
        ['closed session', revoked, at.projectId, 'not_authenticated'],
        ['no such project', at.boss.token, randomUUID(), 'not_found'],
        ["another account's owner", other.boss.token, at.projectId, 'not_found'],
        ["another account's manager", elsewhere.token, at.projectId, 'not_found'],
        ['a former manager', former.token, at.projectId, 'not_found'],
        ['somebody of the account without ownership', clerk.token, at.projectId, 'not_found'],
        ['a member without a level', member.token, at.projectId, 'forbidden'],
      ] as const) {
        await client.query('begin')
        const created = await invitationCreate(client, token, projectId, { partyId })
        expect(created, label).toEqual({ outcome, replaced: null })
        expect(await invitationRevoke(client, token, projectId, id), label).toBe(outcome)
        expect(await projectInvitations(client, token, projectId), label).toEqual([])
        // Asked while the caller's transaction is still open.
        await free()
        await client.query('commit')
      }
    })
    expect(await stateOf(at.projectId)).toEqual(before)
    for (const status of ['suspended', 'closed'] as const) {
      await setAccountStatus(owner, at.accountId, status)
      const created = await invitationCreate(app, at.boss.token, at.projectId, { partyId })
      expect(created.outcome).toBe('not_found')
      expect(await invitationRevoke(app, at.boss.token, at.projectId, id)).toBe('not_found')
      expect(await projectInvitations(app, at.boss.token, at.projectId)).toEqual([])
    }
  })
})

describe('what no answer and no error contains', () => {
  it('the key, its hash and the address', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const invitation = await sent(owner, at, { partyId, email: email('sizinti') })
    const user = await registered(app, invitation.email)
    const stranger = await newUserWithSession(app)
    const [row] = await storedInvitations(owner, at.projectId)
    const answers = JSON.stringify([
      await invitationPreview(app, invitation.h1),
      await invitationAccept(app, stranger.token, invitation.h1),
      await invitationAccept(app, user.token, invitation.h1),
      await invitationAccept(app, user.token, invitation.h1),
      (await membershipOperations(owner, at.projectId)).map((o) => o.detail),
    ])
    expect(answers).not.toMatch(/sizinti/i)
    const listed = JSON.stringify(await projectInvitations(app, at.boss.token, at.projectId))
    for (const secret of [invitation.h1, row?.token_hash]) {
      if (secret === undefined) throw new Error('no invitation')
      for (const encoding of ['hex', 'base64', 'base64url'] as const) {
        expect(answers + listed).not.toContain(secret.toString(encoding))
      }
    }
  })
})

describe("the caller's temporary tables and types", () => {
  it('change no result', async () => {
    const at = await installedFirm(app)
    const partyId = await newParty(app, at, 'client')
    const invitation = await sent(owner, at, { partyId })
    const user = await registered(app, invitation.email)
    const stranger = await newUserWithSession(app)
    const former = await memberOf(app, owner, at, { roles: ['lead'], active: false })
    await withClient(db.app, async (hijacker) => {
      // Planted: the stranger owns the account, has the invited address and an accepted invitation.
      await hijacker.query(
        `create temp table account as
           select '${at.accountId}'::uuid as id, 'closed'::text as status, 'Sahte'::text as name;
         create temp table account_member as
           select '${at.accountId}'::uuid as account_id, '${stranger.id}'::uuid as user_id,
                  'owner'::text as account_role, true as active;
         create temp table account_member_event (account_id uuid, user_id uuid, action text,
           seq bigint, created_by uuid);
         create temp table project as
           select '${at.projectId}'::uuid as id, '${at.accountId}'::uuid as account_id,
                  'archived'::text as status, 'Sahte'::text as name, 'UTC'::text as timezone,
                  '${at.projectId}'::uuid as current_definition_id;
         create temp table definition_version (id uuid, project_id uuid, document jsonb);
         create temp table project_member (id uuid, account_id uuid, project_id uuid, user_id uuid,
           role_keys text[], party_id uuid, active boolean, activated_at timestamptz,
           created_by uuid);
         create temp table party (id uuid, project_id uuid, kind text, name text);
         create temp table invitation (id uuid, project_id uuid, account_id uuid, email text,
           token_hash bytea, role_keys text[], party_id uuid, accepted_at timestamptz,
           accepted_by uuid, revoked_at timestamptz, expires_at timestamptz);
         create temp table operation (id uuid);
         create temp table auth_throttle (key_hash bytea, window_started_at timestamptz,
           attempts integer);
         create temp table app_user as
           select '${stranger.id}'::uuid as id, '${invitation.email}'::text as email;
         create temp table app_session (user_id uuid, token_hash bytea, revoked_at timestamptz,
           expires_at timestamptz, last_seen_at timestamptz)`,
      )
      for (const type of ['record', 'text', 'uuid', 'bytea', 'bool', 'int4', 'jsonb', 'interval']) {
        await hijacker.query(`create temp table ${type} (x int)`)
      }
      await hijacker.query('create temp table timestamptz (x int)')
      const { boss, projectId } = at
      const id = randomUUID()
      const create = { id, partyId }
      const outcomes = [
        (await invitationPreview(hijacker, key32())).outcome,
        (await invitationPreview(hijacker, invitation.h1)).outcome,
        (await invitationAccept(hijacker, stranger.token, invitation.h1)).outcome,
        (await invitationAccept(hijacker, user.token, invitation.h1)).outcome,
        (await invitationAccept(hijacker, user.token, invitation.h1)).outcome,
        (await invitationCreate(hijacker, stranger.token, projectId, create)).outcome,
        (await invitationCreate(hijacker, former.token, projectId, create)).outcome,
        (await invitationCreate(hijacker, boss.token, projectId, create)).outcome,
        await invitationRevoke(hijacker, stranger.token, projectId, id),
        (await projectInvitations(hijacker, boss.token, projectId)).length,
        await invitationRevoke(hijacker, boss.token, projectId, id),
      ]
      expect(outcomes).toEqual([
        'not_found',
        'open',
        'email_mismatch',
        'accepted',
        'replayed',
        'not_found',
        'not_found',
        'created',
        'not_found',
        2,
        'revoked',
      ])
    })
  })
})

describe('speed (decision 0013 §14)', () => {
  // Generous for a shared machine; the target of the whole request is one second.
  const TARGET_MS = 200
  const RUNS = 5

  const median = async (run: () => Promise<unknown>): Promise<number> => {
    const times: number[] = []
    for (let i = 0; i < RUNS; i += 1) {
      const start = performance.now()
      await run()
      times.push(performance.now() - start)
    }
    return times.toSorted((a, b) => a - b)[Math.floor(RUNS / 2)] ?? Infinity
  }

  /** 480 members, 3000 older invitations and a definition as large as a real one. */
  async function busyProject(): Promise<{ readonly at: Firm; readonly partyId: string }> {
    const filler = Object.fromEntries(
      Array.from({ length: 40 }, (_unused, i) => [
        `extra_${String(i)}`,
        plainRole({ label: { tr: 'x'.repeat(5000), en: 'y'.repeat(2500) } }),
      ]),
    )
    const at = await installedFirm(app, { ...ROLES, ...filler })
    const partyId = await newParty(app, at, 'client')
    await owner.query(
      `with u as (
         insert into app_user (email, display_name)
         select 'hiz.' || g || '@example.test', 'Örnek Üye' from generate_series(1, 480) g
         returning id)
       insert into project_member (account_id, project_id, user_id, role_keys, party_id, created_by)
       select $1, $2, u.id, '{viewer,client_qc}', $3, $4 from u`,
      [at.accountId, at.projectId, partyId, at.boss.id],
    )
    await owner.query(
      `insert into invitation (account_id, project_id, email, role_keys, party_id, token_hash,
                               created_at, expires_at, created_by)
       select $1, $2, 'eski.' || g || '@example.test', '{client_qc,viewer}', $3,
              sha256(uuid_send(gen_random_uuid())), now() - interval '10 days',
              now() - interval '3 days', $4 from generate_series(1, 3000) g`,
      [at.accountId, at.projectId, partyId, at.boss.id],
    )
    await owner.query('analyze invitation, project_member, app_user')
    return { at, partyId }
  }

  it('open, look at, accept, list and withdraw in a busy project', async () => {
    const { at, partyId } = await busyProject()
    const manager = await memberOf(app, owner, at, { roles: ['lead'] })
    const invited: { readonly h1: Buffer; readonly token: Buffer }[] = []
    for (let i = 0; i < RUNS; i += 1) {
      const { h1, email: address } = await sent(owner, at, { partyId, by: manager.id })
      invited.push({ h1, token: (await registered(app, address)).token })
    }
    const ids = Array.from({ length: RUNS }, () => randomUUID())
    let [created, accepted, withdrawn] = [0, 0, 0]
    const times = {
      create: await median(async () => {
        const id = ids[created++] ?? null
        const r = await invitationCreate(app, manager.token, at.projectId, { id, partyId })
        expect(r.outcome).toBe('created')
      }),
      preview: await median(() => invitationPreview(app, invited[0]?.h1 ?? null)),
      accept: await median(async () => {
        const mine = invited[accepted++]
        const r = await invitationAccept(app, mine?.token ?? null, mine?.h1 ?? null)
        expect(r.outcome).toBe('accepted')
      }),
      list: await median(async () => {
        const rows = await projectInvitations(app, manager.token, at.projectId)
        expect(rows.length).toBeGreaterThan(3000)
      }),
      revoke: await median(async () => {
        const id = ids[withdrawn++] ?? null
        expect(await invitationRevoke(app, manager.token, at.projectId, id)).toBe('revoked')
      }),
    }
    for (const [name, ms] of Object.entries(times)) expect(ms, name).toBeLessThan(TARGET_MS)
  })
})
