// Opening invitations (app_invitation_create; decision 0013 §2, §3, §5, §9): what is written, the
// address, the repeated request, renewal, what a manager may not do, the caps, and that no answer
// says whether an address is registered. Races are in invitations-races.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { newProject, newUserWithSession, setProjectStatus } from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { INVALID_ARGUMENT, email } from './helpers/auth.ts'
import { install } from './helpers/install.ts'
import { addSecondOwner, newFirm } from './helpers/membership.ts'
import type { Firm } from './helpers/membership.ts'
import {
  accountEvent,
  invitationAccept,
  invitationCreate,
  newKey,
  registered,
  sent,
  storedInvitations,
  takeOut,
} from './helpers/invitations.ts'
import type { CreateArgs, Created } from './helpers/invitations.ts'
import {
  ROLES,
  emailOf,
  installedFirm,
  invite,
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

const CREATED = { outcome: 'created', replaced: false }
const REPLACED = { outcome: 'created', replaced: true }
const only = (outcome: string): Created => ({ outcome, replaced: null })

const WEEK = 7 * 86_400_000
const PER_DAY = 100
const PEOPLE = 500

/** Everything the function could have written. */
const stateOf = async (projectId: string): Promise<readonly unknown[]> => [
  await storedInvitations(owner, projectId),
  await membershipOperations(owner, projectId),
]

let at: Firm
let manager: User
let client: string

beforeEach(async () => {
  at = await installedFirm(app)
  manager = await memberOf(app, owner, at, { roles: ['lead'] })
  client = await newParty(app, at, 'client')
})

const create = (user: User, a: CreateArgs = {}, place: Firm = at): Promise<Created> =>
  invitationCreate(app, user.token, place.projectId, { partyId: client, ...a })

describe('what is written', () => {
  it('one row, usable for exactly seven days, and one operation without the address', async () => {
    const id = randomUUID()
    const key = newKey()
    const address = email('Yeni.Kisi')
    const a = { id, email: address, roles: ['viewer', 'client_qc'], key: key.stored }
    // The length of a day must not depend on the caller's time zone (clocks change in between).
    await app.query(`set timezone = 'America/New_York'`)
    expect(await create(manager, a)).toEqual(CREATED)
    await app.query('reset timezone')
    const [row, ...more] = await storedInvitations(owner, at.projectId)
    expect(more).toEqual([])
    expect(row).toMatchObject({
      id,
      account_id: at.accountId,
      project_id: at.projectId,
      email: address,
      role_keys: ['client_qc', 'viewer'],
      party_id: client,
      token_hash: key.stored,
      accepted_at: null,
      accepted_by: null,
      revoked_at: null,
      revoked_by: null,
      created_by: manager.id,
    })
    expect(Number(row?.expires_at) - Number(row?.created_at)).toBe(WEEK)
    const operations = (await membershipOperations(owner, at.projectId)).filter((o) =>
      o.source_ref.startsWith('invitation:'),
    )
    expect(operations).toEqual([
      {
        project_id: at.projectId,
        account_id: at.accountId,
        actor_id: manager.id,
        created_by: manager.id,
        source_ref: `invitation:${id}`,
        record_count: 0,
        detail: {
          action: 'invited',
          before: null,
          after: { role_keys: ['client_qc', 'viewer'], party_id: client },
        },
      },
    ])
    expect(JSON.stringify(operations).toLowerCase()).not.toContain(address.toLowerCase())
  })

  it('the lifetime is the same across a clock change of the caller', async () => {
    // now() cannot be moved, so the rule is read from the body: hours, never days.
    const r = await owner.query<{ src: string }>(
      `select prosrc as src from pg_proc where proname = 'app_invitation_create'`,
    )
    expect(r.rows[0]?.src).toContain(`now() + '168 hours'::pg_catalog.interval`)
    expect(r.rows[0]?.src).not.toMatch(/'\d+ days?'/)
  })

  it('neither the row nor its hash opens the invitation; h1 does', async () => {
    const key = newKey()
    const address = email()
    expect(await create(at.boss, { email: address, key: key.stored })).toEqual(CREATED)
    const user = await registered(app, address)
    expect((await invitationAccept(app, user.token, key.stored)).outcome).toBe('not_found')
    expect((await invitationAccept(app, user.token, key.h1)).outcome).toBe('accepted')
  })
})

describe('the address', () => {
  it('is trimmed of spaces and kept in the letters it was written in', async () => {
    expect(await create(at.boss, { email: '  Ilk.Kisi@Example.TEST ' })).toEqual(CREATED)
    expect((await storedInvitations(owner, at.projectId))[0]?.email).toBe('Ilk.Kisi@Example.TEST')
  })

  it.each([
    [null],
    [''],
    ['   '],
    ['adres'],
    ['a@b@c'],
    ['@example.test'],
    ['a@'],
    ['a b@example.test'],
    ['ışık@example.test'],
    ['a@example.test\n'],
    ['\ta@example.test'],
    [`${'x'.repeat(65)}@example.test`],
    [`a@${'x'.repeat(253)}`],
  ])('%j: QK010 for p_email, without the value', async (address) => {
    const error = (await create(at.boss, { email: address }).catch((e: unknown) => e)) as {
      code: string
      message: string
    }
    expect(error.code).toBe(INVALID_ARGUMENT)
    expect(error.message).toBe('app: invalid argument p_email')
    expect(await storedInvitations(owner, at.projectId)).toEqual([])
  })
})

describe('the same request again', () => {
  const request = (): CreateArgs & { readonly email: string } => ({
    id: randomUUID(),
    email: email('Tekrar'),
    roles: ['viewer', 'client_qc'],
  })

  it('replayed: another key, other letters, spaces and another order of roles change nothing', async () => {
    const a = request()
    expect(await create(manager, a)).toEqual(CREATED)
    const before = await stateOf(at.projectId)
    for (const over of [
      {},
      { key: newKey().stored },
      { email: ` ${a.email.toUpperCase()} ` },
      { roles: ['client_qc', 'viewer'] },
    ]) {
      expect(await create(manager, { ...a, ...over })).toEqual(only('replayed'))
    }
    expect(await stateOf(at.projectId)).toEqual(before)
  })

  it('conflict: another value, person or project', async () => {
    const a = request()
    expect(await create(manager, a)).toEqual(CREATED)
    const main = await newParty(app, at, 'main_contractor')
    const sibling = { ...at, projectId: await newProject(app, at.boss, at.accountId) }
    await install(app, at.boss, sibling, { roles: ROLES })
    const other = await installedFirm(app)
    const before = await stateOf(at.projectId)
    for (const [label, answer] of [
      ['another address', await create(manager, { ...a, email: email() })],
      ['fewer roles', await create(manager, { ...a, roles: ['viewer'] })],
      ['a role twice', await create(manager, { ...a, roles: ['viewer', 'viewer', 'client_qc'] })],
      ['no roles', await create(manager, { ...a, roles: null })],
      ['another party', await create(manager, { ...a, partyId: main })],
      ['no party', await create(manager, { ...a, partyId: null })],
      ['another person', await create(at.boss, a)],
      ['another project', await create(at.boss, a, sibling)],
      ["somebody else's project", await create(other.boss, a, other)],
    ] as const) {
      expect(answer, label).toEqual(only('conflict'))
    }
    expect(await stateOf(at.projectId)).toEqual(before)
    for (const place of [sibling, other]) {
      expect(await stateOf(place.projectId)).toEqual([[], []])
    }
  })

  it.each([
    ['withdrawn', 'revoked_at = now(), revoked_by = created_by', '7 days'],
    ['accepted', 'accepted_at = now(), accepted_by = created_by', '7 days'],
    ['expired', null, '-1 second'],
    ['hidden', 'email = null, email_hidden_at = now()', '-1 second'],
  ])('conflict once the invitation is %s', async (_label, set, expiresIn) => {
    const address = email()
    const id = await invite(owner, at, { email: address, partyId: client, expiresIn })
    if (set !== null) await owner.query(`update invitation set ${set} where id = $1`, [id])
    const a = { id, email: address, roles: ['viewer'] }
    expect(await create(at.boss, a)).toEqual(only('conflict'))
  })

  it('is decided before the other rules and the caps', async () => {
    const a = request()
    expect(await create(manager, a)).toEqual(CREATED)
    await fillInvitations(PER_DAY, '1 hour')
    expect(await create(manager, a)).toEqual(only('replayed'))
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await create(manager, a)).toEqual(only('replayed'))
    expect(await create(manager, { ...a, roles: ['no_such_role'] })).toEqual(only('conflict'))
  })

  it('a key that is in the table already: conflict, and the older invitation stays', async () => {
    const key = newKey()
    const address = email()
    expect(await create(at.boss, { email: address, key: key.stored })).toEqual(CREATED)
    const before = await stateOf(at.projectId)
    // Withdrawing the old one and failing on the new one would leave the person with nothing.
    expect(await create(at.boss, { email: address, key: key.stored })).toEqual(only('conflict'))
    expect(await stateOf(at.projectId)).toEqual(before)
  })
})

describe('roles, parties and the project', () => {
  it('the answers of app_role_check; nothing is written', async () => {
    const own = await newParty(app, at, 'subcontractor')
    const other = await installedFirm(app)
    const foreign = await newParty(app, other, 'client')
    const before = await stateOf(at.projectId)
    for (const [who, a, outcome] of [
      [at.boss, { roles: null }, 'role_unknown'],
      [at.boss, { roles: [] }, 'role_unknown'],
      [at.boss, { roles: ['viewer', null] }, 'role_unknown'],
      [at.boss, { roles: ['viewer', 'viewer'] }, 'role_unknown'],
      [at.boss, { roles: ['no_such_role'] }, 'role_unknown'],
      [manager, { roles: ['viewer', 'lead'] }, 'role_not_allowed'],
      [manager, { roles: ['editor'] }, 'role_not_allowed'],
      [at.boss, { partyId: null }, 'party_required'],
      [at.boss, { roles: ['sub_qc'], partyId: null }, 'party_required'],
      [at.boss, { partyId: randomUUID() }, 'party_unknown'],
      [at.boss, { partyId: foreign }, 'party_unknown'],
      [at.boss, { roles: ['client_qc'], partyId: own }, 'party_mismatch'],
      [at.boss, { roles: ['client_qc', 'main_qc'] }, 'party_mismatch'],
    ] as const) {
      expect(await create(who, a), JSON.stringify(a)).toEqual(only(outcome))
    }
    expect(await stateOf(at.projectId)).toEqual(before)
    expect(await create(at.boss, { roles: ['lead', 'client_qc'] })).toEqual(CREATED)
    expect(await create(manager, { roles: ['sub_qc'], partyId: own })).toEqual(CREATED)
  })

  it('a role without its ai_spend or definition is a restricted one', async () => {
    const strange = await installedFirm(app, {
      lead: ROLES.lead,
      no_spend: plainRole({ ai_spend: undefined }),
      no_definition: plainRole({ definition: undefined }),
      narrow: plainRole({ party_scope: 'assigned' }),
    })
    const partyId = await newParty(app, strange, 'client')
    const lead = await memberOf(app, owner, strange, { roles: ['lead'] })
    for (const role of ['no_spend', 'no_definition']) {
      const a = { roles: [role], partyId }
      expect(await create(lead, a, strange), role).toEqual(only('role_not_allowed'))
      expect(await create(strange.boss, a, strange), role).toEqual(CREATED)
    }
    const none = { roles: ['narrow'], partyId: null }
    expect(await create(strange.boss, none, strange)).toEqual(only('party_required'))
  })

  it('setup_pending without a definition, project_archived in an archived project', async () => {
    const empty = await newFirm(app)
    expect(await create(empty.boss, {}, empty)).toEqual(only('setup_pending'))
    expect(await stateOf(empty.projectId)).toEqual([[], []])
    await setProjectStatus(owner, at.projectId, 'archived')
    expect(await create(at.boss)).toEqual(only('project_archived'))
    expect(await storedInvitations(owner, at.projectId)).toEqual([])
  })
})

describe('a second invitation to an address', () => {
  it('withdraws the first one in the same step, whatever letters the address is in', async () => {
    const address = email('Ayni.Kisi')
    const [first, second] = [randomUUID(), randomUUID()]
    expect(await create(manager, { id: first, email: address })).toEqual(CREATED)
    const again = { id: second, email: address.toUpperCase(), roles: ['client_qc'] }
    expect(await create(at.boss, again)).toEqual(REPLACED)
    const rows = await storedInvitations(owner, at.projectId)
    expect(rows).toMatchObject([
      { id: first, revoked_by: at.boss.id },
      { id: second, revoked_at: null, role_keys: ['client_qc'] },
    ])
    expect(rows[0]?.revoked_at).not.toBeNull()
    const logged = (await membershipOperations(owner, at.projectId))
      .filter((o) => o.source_ref.startsWith('invitation:'))
      .map((o) => [o.source_ref, o.detail['action'], o.actor_id])
    expect(logged.toSorted()).toEqual(
      [
        [`invitation:${first}`, 'invited', manager.id],
        [`invitation:${first}`, 'invitation_revoked', at.boss.id],
        [`invitation:${second}`, 'invited', at.boss.id],
      ].toSorted(),
    )
  })

  it('renews an expired one, a closed one is left alone, another project is not touched', async () => {
    const address = email()
    const expired = await sent(owner, at, { email: address, partyId: client, expiresIn: '-1 day' })
    const other = await installedFirm(app)
    const partyId = await newParty(app, other, 'client')
    const elsewhere = await sent(owner, other, { email: address, partyId })
    expect(await create(manager, { email: address })).toEqual(REPLACED)
    const rows = await storedInvitations(owner, at.projectId)
    expect(rows.find((row) => row.id === expired.id)?.revoked_at).not.toBeNull()
    expect(rows.filter((row) => row.revoked_at === null)).toHaveLength(1)
    const [foreign] = await storedInvitations(owner, other.projectId)
    expect(foreign).toMatchObject({ id: elsewhere.id, revoked_at: null })

    const closed = email()
    const id = await invite(owner, at, { email: closed, partyId: client })
    await owner.query('update invitation set revoked_at = now(), revoked_by = $2 where id = $1', [
      id,
      at.boss.id,
    ])
    expect(await create(manager, { email: closed })).toEqual(CREATED)
  })

  it('an expired one with a hidden address stays as it is', async () => {
    const address = email()
    const id = await invite(owner, at, { email: address, partyId: client, expiresIn: '-1 day' })
    await owner.query('update invitation set email = null, email_hidden_at = now() where id = $1', [
      id,
    ])
    expect(await create(at.boss, { email: address })).toEqual(CREATED)
    const rows = await storedInvitations(owner, at.projectId)
    expect(rows.find((row) => row.id === id)).toMatchObject({ email: null, revoked_at: null })
  })
})

describe('the person behind the address', () => {
  it('already_member for an active member, for owner and manager; nothing is written', async () => {
    const member = await memberOf(app, owner, at, { roles: ['viewer'] })
    const address = await emailOf(owner, member)
    const before = await stateOf(at.projectId)
    for (const user of [at.boss, manager]) {
      const a = { email: ` ${address.toUpperCase()}` }
      expect(await create(user, a)).toEqual(only('already_member'))
    }
    // The people with a level themselves, too.
    for (const user of [at.boss, manager]) {
      const a = { email: await emailOf(owner, user) }
      expect(await create(manager, a)).toEqual(only('already_member'))
    }
    expect(await stateOf(at.projectId)).toEqual(before)
  })

  it('a manager: forbidden for a former member they may not touch; an owner may', async () => {
    const lead = await memberOf(app, owner, at, { roles: ['viewer', 'lead'], active: false })
    const colleague = await addSecondOwner(app, owner, at.accountId)
    await owner.query(
      `insert into project_member (account_id, project_id, user_id, role_keys, active, created_by)
       values ($1, $2, $3, '{viewer}', false, $3)`,
      [at.accountId, at.projectId, colleague.id],
    )
    const plain = await memberOf(app, owner, at, { roles: ['viewer'], active: false })
    for (const user of [lead, colleague]) {
      const a = { email: await emailOf(owner, user) }
      expect(await create(manager, a)).toEqual(only('forbidden'))
      expect(await create(at.boss, a)).toEqual(CREATED)
    }
    expect(await create(manager, { email: await emailOf(owner, plain) })).toEqual(CREATED)
  })

  it('a manager: person_removed for a former member of this project taken out of the company', async () => {
    const plain = await memberOf(app, owner, at, { roles: ['viewer'] })
    const lead = await memberOf(app, owner, at, { roles: ['lead'] })
    for (const user of [plain, lead]) {
      await takeOut(owner, at, user)
      const a = { email: await emailOf(owner, user) }
      expect(await create(manager, a)).toEqual(only('person_removed'))
    }
    expect(await storedInvitations(owner, at.projectId)).toEqual([])
    const a = { email: await emailOf(owner, plain) }
    expect(await create(at.boss, a)).toEqual(CREATED)
    // Taken back: the last of the two events decides, and a manager may invite them again.
    await accountEvent(owner, at, plain, 'person_restored')
    expect(await create(manager, a)).toEqual(REPLACED)
  })

  it('no answer tells a registered address from any other', async () => {
    const sibling = { ...at, projectId: await newProject(app, at.boss, at.accountId) }
    await install(app, at.boss, sibling, { roles: ROLES })
    const colleague = await addSecondOwner(app, owner, at.accountId)
    const elsewhere = await memberOf(app, owner, sibling, { roles: ['lead'] })
    const removed = await memberOf(app, owner, sibling, { roles: ['viewer'] })
    await takeOut(owner, at, removed)
    const stranger = await newUserWithSession(app)
    const answers: unknown[] = []
    for (const address of [
      email('kayitsiz'),
      await emailOf(owner, stranger),
      await emailOf(owner, colleague),
      await emailOf(owner, elsewhere),
      await emailOf(owner, removed),
    ]) {
      answers.push([
        await create(manager, { email: address }),
        await create(manager, { email: address, roles: ['lead'] }),
        await create(manager, { email: address, partyId: null }),
        await create(manager, { email: address }),
      ])
    }
    const [unknown] = answers
    expect(unknown).toEqual([CREATED, only('role_not_allowed'), only('party_required'), REPLACED])
    for (const answer of answers) expect(answer).toEqual(unknown)
  })

  it('nor does the time it takes, roughly', async () => {
    const median = (values: readonly number[]): number =>
      values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0
    const sibling = { ...at, projectId: await newProject(app, at.boss, at.accountId) }
    await install(app, at.boss, sibling, { roles: ROLES })
    const times: Record<'registered' | 'unknown', number[]> = { registered: [], unknown: [] }
    for (let i = 0; i < 30; i += 1) {
      const removed = await memberOf(app, owner, sibling, { roles: ['viewer'] })
      await takeOut(owner, at, removed)
      for (const [kind, address] of [
        ['registered', await emailOf(owner, removed)],
        ['unknown', email('kayitsiz')],
      ] as const) {
        const start = performance.now()
        expect(await create(manager, { email: address })).toEqual(CREATED)
        times[kind].push(performance.now() - start)
      }
    }
    // A shared machine is noisy; a second search or a hash on one side only would show.
    expect(Math.abs(median(times.registered) - median(times.unknown))).toBeLessThan(5)
  })
})

describe("a manager and an owner's invitation with a restricted role", () => {
  const offer = (address: string, expiresIn = '7 days'): Promise<string> =>
    invite(owner, at, { email: address, roles: ['viewer', 'lead'], partyId: client, expiresIn })

  it('cannot be replaced while it is usable: registered or not, member before or not', async () => {
    const former = await memberOf(app, owner, at, { roles: ['viewer'], active: false })
    const stranger = await newUserWithSession(app)
    for (const address of [
      email('kayitsiz'),
      await emailOf(owner, stranger),
      await emailOf(owner, former),
    ]) {
      const id = await offer(address)
      const before = await stateOf(at.projectId)
      const a = { email: address.toUpperCase() }
      expect(await create(manager, a)).toEqual(only('role_not_allowed'))
      expect(await stateOf(at.projectId)).toEqual(before)
      // The owner may, and afterwards nothing is in the manager's way.
      expect(await create(at.boss, a)).toEqual(REPLACED)
      expect(await create(manager, a)).toEqual(REPLACED)
      const rows = await storedInvitations(owner, at.projectId)
      expect(rows.find((row) => row.id === id)?.revoked_by).toBe(at.boss.id)
    }
  })

  it('cannot be replaced by writing the address with spaces around it', async () => {
    const address = email('Bosluklu')
    const id = await offer(address)
    const before = await stateOf(at.projectId)
    for (const written of [` ${address}`, `${address}  `, `  ${address.toUpperCase()} `]) {
      const answer = await create(manager, { email: written })
      expect(answer, JSON.stringify(written)).toEqual(only('role_not_allowed'))
    }
    expect(await stateOf(at.projectId)).toEqual(before)
    const user = await registered(app, address)
    await owner.query('update invitation set token_hash = sha256($2) where id = $1', [
      id,
      Buffer.alloc(32, 7),
    ])
    const answer = await invitationAccept(app, user.token, Buffer.alloc(32, 7))
    expect(answer.outcome).toBe('accepted')
  })

  it('may be replaced once it has expired', async () => {
    const address = email()
    await offer(address, '-1 second')
    expect(await create(manager, { email: address })).toEqual(REPLACED)
  })
})

/** Invitations to other addresses, opened this long ago, usable or not, written at once. */
const fillInvitations = (count: number, ago: string, usable = true): Promise<unknown> =>
  owner.query(
    `insert into invitation (account_id, project_id, email, role_keys, party_id, token_hash,
                             created_at, expires_at, created_by)
     select $1, $2, 'dolgu.' || gen_random_uuid() || '@example.test', '{viewer}', $3,
            sha256(uuid_send(gen_random_uuid())), now() - $4::interval,
            now() + case when $5 then interval '1 hour' else interval '-1 second' end, $6
       from generate_series(1, $7::int)`,
    [at.accountId, at.projectId, client, ago, usable, at.boss.id, count],
  )

const fillMembers = (count: number, active: boolean): Promise<unknown> =>
  owner.query(
    `with u as (
       insert into app_user (email, display_name)
       select 'uye.' || gen_random_uuid() || '@example.test', 'Örnek Üye'
         from generate_series(1, $4::int) returning id)
     insert into project_member (account_id, project_id, user_id, active, created_by)
     select $1, $2, u.id, $5, $3 from u`,
    [at.accountId, at.projectId, at.boss.id, count, active],
  )

describe('the caps', () => {
  it('100 invitations of the project in 24 hours, closed and renewed ones too', async () => {
    await fillInvitations(PER_DAY, '24 hours 1 minute')
    await fillInvitations(PER_DAY - 2, '23 hours 59 minutes', false)
    const address = email()
    expect(await create(manager, { email: address })).toEqual(CREATED)
    expect(await create(manager, { email: address })).toEqual(REPLACED)
    const before = await stateOf(at.projectId)
    // Shared by everybody in the project; renewing counts.
    expect(await create(at.boss, { email: address })).toEqual(only('limit_reached'))
    expect(await create(at.boss)).toEqual(only('limit_reached'))
    expect(await stateOf(at.projectId)).toEqual(before)
    const other = await installedFirm(app)
    const partyId = await newParty(app, other, 'client')
    expect(await create(other.boss, { partyId }, other)).toEqual(CREATED)
  })

  it('500 active members and usable invitations; the one replaced does not count', async () => {
    // Two members already: the owner who installed the package, and the manager.
    await fillMembers(300, false)
    await fillMembers(PEOPLE - 2 - 50, true)
    await fillInvitations(49, '2 days')
    await fillInvitations(200, '3 days', false)
    const address = email()
    expect(await create(at.boss, { email: address })).toEqual(CREATED)
    expect(await create(at.boss)).toEqual(only('limit_reached'))
    expect(await create(at.boss, { email: address.toUpperCase() })).toEqual(REPLACED)
    expect(await create(at.boss)).toEqual(only('limit_reached'))
  })
})
