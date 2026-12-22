// Invitations from the form to the first look at the project, on a real scratch database as the
// application role (decision 0013 §2, §5, §6), with acceptance lines 1 and 2 of İş 3: an invited
// person without an account registers, accepts and sees that project only; a link that is used,
// withdrawn, too old or made for another address gives no membership and says why. Every rule on its
// own is in db/tests/invitations-*.test.ts.
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { withClient } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ApiResult } from '../../../web/src/api/contract.ts'
import {
  createDbHarness,
  randomPeer,
  uniqueEmail,
  type DbHarness,
} from '../test-support/db-harness.ts'
import { call, TEST_ORIGIN } from '../test-support/fakes.ts'
import { installed, joinProject } from '../test-support/installs.ts'
import {
  dataOf,
  inviteTo,
  memberIdOf,
  newMember,
  newParty,
  peoplePackages,
  peopledProject,
  personOf,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { asOwner, listProjects, newProject, registerUser } from '../test-support/projects.ts'
import { pageOf } from '../test-support/web-page.ts'

let h: DbHarness | undefined
let app: Hono
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: peoplePackages() }).app
})
afterAll(async () => {
  await h?.close()
})

const refusal = (code: string, over: object = {}): unknown =>
  expect.objectContaining({
    ok: false,
    error: expect.objectContaining({ code, ...over }) as unknown,
  })
const sha256 = (bytes: Buffer): Buffer => createHash('sha256').update(bytes).digest()
/** The page before anybody signed in. */
const signedOut = (): Person['page'] => pageOf(app, '')

const registered = async (email: string): Promise<Person> =>
  personOf(app, await registerUser(app, 'Davetli Kişi', email))

const place = async (): Promise<{ at: Place; party: string }> => {
  const at = await peopledProject(app)
  return { at, party: await newParty(at, 'subcontractor', 'Örnek Taşeron') }
}

/** Every membership the person has in the project, active or not. */
const memberships = (
  at: Place,
  who: Person,
): Promise<readonly { active: boolean; role_keys: string[]; party_id: string }[]> =>
  query(
    harness().db,
    'select active, role_keys, party_id from project_member where project_id = $1 and user_id = $2',
    [at.projectId, who.user.id],
  )

const stateOf = async (at: Place, id: string): Promise<string | undefined> =>
  (await dataOf(at.page.projectPeople(at.projectId))).invitations.find((i) => i.id === id)?.state

describe('acceptance 1: from the invitation to the project', () => {
  it('somebody without an account registers with the link, accepts, and sees that project only', async () => {
    const { at, party } = await place()
    const other = await newProject(app, at.user, at.accountId, 'Öteki Proje')
    const email = uniqueEmail('Davetli')
    const sent = await inviteTo(at, party, { email, roleKeys: ['sample_worker'] })
    expect(sent.link).toBe(`${TEST_ORIGIN}/invite#${sent.key}`)
    expect(sent.key).toMatch(/^[A-Za-z0-9_-]{43}$/)
    // The table keeps sha256(h1), so whoever reads it holds no key.
    const [stored] = await query<{ token_hash: Buffer; email: string }>(
      harness().db,
      'select token_hash, email from invitation where id = $1',
      [sent.id],
    )
    const h1 = sha256(Buffer.from(sent.key, 'base64url'))
    expect(stored).toEqual({ token_hash: sha256(h1), email })

    // Before signing in: what the invitation is, and the address only masked.
    const shown = await dataOf(signedOut().preview(sent.key))
    expect(shown).toMatchObject({
      state: 'open',
      invitation: {
        accountName: 'Kurulum Firma',
        projectName: 'Kurulum Proje',
        roleLabels: [{ tr: 'Örnek rol', en: 'Sample role' }],
        partyName: 'Örnek Taşeron',
        maskedEmail: 'D•••@e•••',
        timezone: 'Europe/Istanbul',
      },
    })
    expect(JSON.stringify(shown)).not.toContain('example.test')
    expect(await signedOut().accept(sent.key)).toEqual(refusal('not_authenticated'))

    // Registered with the same address in other letters.
    const guest = await registered(email.toLowerCase())
    expect(await listProjects(app, guest.user)).toEqual([])
    expect(await guest.page.project(at.projectId)).toEqual(refusal('not_found'))
    expect(await guest.page.accept(sent.key)).toEqual({ ok: true, data: at.projectId })

    const accounts = await listProjects(app, guest.user)
    expect(accounts.map((a) => [a.id, a.role])).toEqual([[at.accountId, null]])
    expect(accounts[0]?.projects.map((p) => p.id)).toEqual([at.projectId])
    expect(await guest.page.project(at.projectId)).toMatchObject({
      ok: true,
      data: { access: { accountRole: null, isMember: true, roleKeys: ['sample_worker'] } },
    })
    expect(await guest.page.project(other)).toEqual(refusal('not_found'))
    expect(await guest.page.accountPeople(at.accountId)).toEqual(refusal('not_found'))
    // Whoever invited sees who came, and that the link is spent.
    const { members } = await dataOf(at.page.projectPeople(at.projectId))
    expect(members.find((m) => m.userId === guest.user.id)).toMatchObject({
      displayName: 'Davetli Kişi',
      email: email.toLowerCase(),
      roleKeys: ['sample_worker'],
      partyId: party,
      active: true,
    })
    expect(await stateOf(at, sent.id)).toBe('accepted')
  })

  it('the same acceptance again is 200 and the same project', async () => {
    const { at, party } = await place()
    const email = uniqueEmail()
    const { key } = await inviteTo(at, party, { email })
    const guest = await registered(email)
    const post = (): Promise<Response> =>
      call(app, '/api/invitations/accept', { body: { token: key }, cookie: guest.user.cookie })
    const answers = [await post(), await post()]
    expect(answers.map((r) => r.status)).toEqual([201, 200])
    expect(await answers[1]?.json()).toEqual(await answers[0]?.json())
    expect(await memberships(at, guest)).toHaveLength(1)
  })
})

describe('acceptance 2: a link that is no good', () => {
  it('used by somebody else, withdrawn, or too old: says so and gives no membership', async () => {
    const { at, party } = await place()
    const cases = [
      [
        'used',
        async (_id: string, key: string, email: string) =>
          dataOf((await registered(email)).page.accept(key)),
      ],
      ['revoked', async (id: string) => dataOf(at.page.revokeInvitation(at.projectId, id))],
      [
        'expired',
        async (id: string) =>
          asOwner(harness().db, [['update invitation set expires_at = now() where id = $1', [id]]]),
      ],
    ] as const
    for (const [state, end] of cases) {
      const email = uniqueEmail()
      const { id, key } = await inviteTo(at, party, { email })
      await end(id, key, email)
      // For a used one the address is taken; anybody signed in with the link gets the same answer.
      const guest = await registered(state === 'used' ? uniqueEmail() : email)
      expect(await guest.page.preview(key), state).toEqual({
        ok: true,
        data: { state, invitation: null },
      })
      expect(await guest.page.accept(key), state).toEqual(refusal(`invitation_${state}`))
      expect(await memberships(at, guest), state).toEqual([])
      expect(await guest.page.project(at.projectId), state).toEqual(refusal('not_found'))
    }
  })

  it('made for another address: 403, the link stays good for the right person', async () => {
    const { at, party } = await place()
    const email = uniqueEmail()
    const { id, key } = await inviteTo(at, party, { email })
    const finder = await registered(uniqueEmail())
    expect(await finder.page.accept(key)).toEqual(refusal('invitation_email_mismatch'))
    expect(await memberships(at, finder)).toEqual([])
    expect(await finder.page.project(at.projectId)).toEqual(refusal('not_found'))
    expect(await stateOf(at, id)).toBe('open')
    expect(await (await registered(email)).page.accept(key)).toMatchObject({ ok: true })
  })
})

describe('an invitation that cannot be used now', () => {
  it.each([
    ['a suspended account', 'account', 'suspended', 'unavailable', 'invitation_unavailable'],
    ['an archived project', 'project', 'archived', 'project_archived', 'project_archived'],
  ])('%s: the page and the acceptance agree; later the link works again', async (...c) => {
    const [, table, status, state, code] = c
    const { at, party } = await place()
    const email = uniqueEmail()
    const { key } = await inviteTo(at, party, { email })
    const guest = await registered(email)
    const set = (value: string): Promise<void> =>
      asOwner(harness().db, [
        [
          `update ${table} set status = $1 where id = $2`,
          [value, table === 'account' ? at.accountId : at.projectId],
        ],
      ])
    await set(status)
    expect(await dataOf(signedOut().preview(key))).toEqual({ state, invitation: null })
    expect(await guest.page.accept(key)).toEqual(refusal(code))
    expect(await memberships(at, guest)).toEqual([])
    await set('active')
    expect(await guest.page.accept(key)).toEqual({ ok: true, data: at.projectId })
  })

  it('somebody who is in the project already is told which one', async () => {
    const { at, party } = await place()
    const email = uniqueEmail()
    const { key } = await inviteTo(at, party, { email })
    const guest = await registered(email)
    await joinProject(harness().db, at, guest.user, { roleKeys: ['sample_worker'], partyId: party })
    expect(await guest.page.accept(key)).toEqual(
      refusal('already_member', { projectId: at.projectId }),
    )
    expect((await memberships(at, guest))[0]?.role_keys).toEqual(['sample_worker'])
    // Inviting a member says the same, without a project.
    const again = await at.page.invite(at.projectId, {
      ...{ id: randomUUID(), email, roleKeys: ['sample_viewer'], partyId: party },
    })
    expect(again).toEqual(refusal('already_member', { projectId: null }))
  })

  it('an invitation by a manager who is none any more is out of date', async () => {
    const { at, party } = await place()
    const manager = await newMember(app, harness().db, at, {
      roleKeys: ['sample_lead'],
      partyId: party,
    })
    const email = uniqueEmail()
    const { key } = await inviteTo(at, party, { email, page: manager.page })
    await dataOf(
      at.page.updateMember(at.projectId, {
        memberId: await memberIdOf(at, manager.user),
        roleKeys: ['sample_viewer'],
        partyId: party,
        expectActive: true,
      }),
    )
    const guest = await registered(email)
    expect(await guest.page.accept(key)).toEqual(refusal('invitation_outdated'))
    expect(await memberships(at, guest)).toEqual([])
  })
})

describe('opening, repeating, renewing and withdrawing', () => {
  it('the same request again gives no link and spoils nothing; another one with its id is a conflict', async () => {
    const { at, party } = await place()
    const email = uniqueEmail()
    const { id, key } = await inviteTo(at, party, { email })
    const input = { id, email, roleKeys: ['sample_viewer'], partyId: party }
    const again = await call(app, `/api/projects/${at.projectId}/invitations`, {
      body: input,
      cookie: at.user.cookie,
    })
    expect(again.status).toBe(200)
    expect(await again.json()).toMatchObject({ data: { link: null, replaced: false } })
    expect(await at.page.invite(at.projectId, { ...input, email: uniqueEmail() })).toEqual(
      refusal('conflict'),
    )
    expect(await dataOf(signedOut().preview(key))).toMatchObject({ state: 'open' })
  })

  it('a new link ends the old one, also when that has expired', async () => {
    const { at, party } = await place()
    const email = uniqueEmail()
    const first = await inviteTo(at, party, { email })
    expect(first.replaced).toBe(false)
    const second = await inviteTo(at, party, { email: email.toUpperCase() })
    expect(second.replaced).toBe(true)
    expect(await dataOf(signedOut().preview(first.key))).toMatchObject({ state: 'revoked' })
    await asOwner(harness().db, [
      ['update invitation set expires_at = now() where id = $1', [second.id]],
    ])
    expect(await stateOf(at, second.id)).toBe('expired')
    const third = await inviteTo(at, party, { email })
    expect(third.replaced).toBe(true)
    const guest = await registered(email)
    expect(await guest.page.accept(second.key)).toEqual(refusal('invitation_revoked'))
    expect(await guest.page.accept(third.key)).toMatchObject({ ok: true })
  })

  it('withdrawing twice is the same; an accepted one is closed; a manager leaves an owner’s offer', async () => {
    const { at, party } = await place()
    const manager = await newMember(app, harness().db, at, {
      roleKeys: ['sample_lead'],
      partyId: party,
    })
    const plain = await inviteTo(at, party)
    const lead = await inviteTo(at, party, { roleKeys: ['sample_lead'] })
    const revoke = (id: string): Promise<ApiResult<unknown>> =>
      manager.page.revokeInvitation(at.projectId, id)
    for (let i = 0; i < 2; i += 1) expect(await revoke(plain.id)).toEqual({ ok: true, data: null })
    expect(await stateOf(at, plain.id)).toBe('revoked')
    expect(await revoke(lead.id)).toEqual(refusal('role_not_allowed'))
    expect(await stateOf(at, lead.id)).toBe('open')
    // What the list says a manager may change is what they may.
    const { invitations } = await dataOf(manager.page.projectPeople(at.projectId))
    expect(invitations.map((i) => i.canChange)).toEqual([false, false])
    expect(await revoke(randomUUID())).toEqual(refusal('not_found'))

    const email = uniqueEmail()
    const taken = await inviteTo(at, party, { email })
    await dataOf((await registered(email)).page.accept(taken.key))
    expect(await revoke(taken.id)).toEqual(refusal('invitation_closed'))
  })

  it('refuses a bad address by its field, restricted roles from a manager, and whoever has no level', async () => {
    const { at, party } = await place()
    const { db } = harness()
    const manager = await newMember(app, db, at, { roleKeys: ['sample_lead'], partyId: party })
    const worker = await newMember(app, db, at, { roleKeys: ['sample_worker'], partyId: party })
    const stranger = await peopledProject(app)
    const invite = (page: Person['page'], over: object = {}): Promise<ApiResult<unknown>> =>
      page.invite(at.projectId, {
        ...{ id: randomUUID(), email: uniqueEmail(), roleKeys: ['sample_viewer'], partyId: party },
        ...over,
      })
    for (const email of ['davetli', 'şahıs@example.test', 'a b@example.test', 'a@b@example.test']) {
      expect(await invite(at.page, { email }), email).toEqual(
        refusal('validation_failed', { fields: [{ field: 'email', rule: 'invalid' }] }),
      )
    }
    expect(await invite(manager.page, { roleKeys: ['sample_lead'] })).toEqual(
      refusal('role_not_allowed'),
    )
    expect(await invite(worker.page)).toEqual(refusal('forbidden'))
    expect(await invite(stranger.page)).toEqual(refusal('not_found'))
    const rows = await query(db, 'select id from invitation where project_id = $1', [at.projectId])
    expect(rows).toEqual([])
    expect(await invite(manager.page)).toMatchObject({ ok: true, data: { replaced: false } })
  })

  it('an address the database alone refuses comes back under its field too', async () => {
    const { at, party } = await place()
    // The API's rule is the database's, so the difference is made here: one address refused.
    await asOwner(harness().db, [
      ['alter function auth_email_ok(text) rename to auth_email_ok_real', []],
      [
        `create function auth_email_ok(p_email text) returns boolean language sql immutable
           set search_path = '' as $$
             select p_email not like 'refused%' and public.auth_email_ok_real(p_email) $$`,
        [],
      ],
    ])
    try {
      const input = { id: randomUUID(), email: 'refused@example.test', roleKeys: ['sample_viewer'] }
      expect(await at.page.invite(at.projectId, { ...input, partyId: party })).toEqual(
        refusal('validation_failed', { fields: [{ field: 'email', rule: 'invalid' }] }),
      )
    } finally {
      await asOwner(harness().db, [
        ['drop function auth_email_ok(text)', []],
        ['alter function auth_email_ok_real(text) rename to auth_email_ok', []],
      ])
    }
  })
})

describe('keys that open nothing', () => {
  const unknownKey = (): string => randomBytes(32).toString('base64url')

  it('30 in 15 minutes from one address, then 429 with Retry-After; good links go on working', async () => {
    const { at, party } = await place()
    const email = uniqueEmail()
    const { key } = await inviteTo(at, party, { email })
    const guest = await registered(email)
    const peer = randomPeer()
    const ask = (path: 'preview' | 'accept', token: string, from = peer): Promise<Response> =>
      call(app, `/api/invitations/${path}`, {
        body: { token },
        cookie: guest.user.cookie,
        peer: from,
      })
    // Not a key at all: answered without the database, so not counted.
    for (let i = 0; i < 3; i += 1) expect((await ask('preview', 'x')).status).toBe(200)
    // The page and the acceptance count together, and a refusal does not undo the count.
    for (let i = 0; i < 30; i += 1) {
      const res = await ask(i % 2 === 0 ? 'preview' : 'accept', unknownKey())
      expect(res.status, String(i)).toBe(i % 2 === 0 ? 200 : 404)
    }
    for (const path of ['preview', 'accept'] as const) {
      const res = await ask(path, unknownKey())
      expect(res.status).toBe(429)
      const wait = Number(res.headers.get('retry-after'))
      expect(wait).toBeGreaterThan(0)
      expect(wait).toBeLessThanOrEqual(15 * 60)
      expect(await res.json()).toMatchObject({
        error: { code: 'too_many_attempts', details: { retryAfterSeconds: wait } },
      })
    }
    // Another address has a count of its own, and a good link is never held up.
    expect((await ask('preview', unknownKey(), randomPeer())).status).toBe(200)
    expect(await (await ask('preview', key)).json()).toMatchObject({ data: { state: 'open' } })
    expect((await ask('accept', key)).status).toBe(201)
  })
})

/** How many statements in this scratch database wait for a row. */
async function untilWaiting(count: number): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    const [row] = await query<{ n: number }>(
      harness().db,
      `select count(*)::int as n from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`,
    )
    if (row?.n === count) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error(`never ${String(count)} waiting`)
}

/** Lets both requests reach the same locked row, in this order, before it is let go. */
const inOrder = <A, B>(
  table: 'account' | 'project',
  id: string,
  first: () => Promise<A>,
  second: () => Promise<B>,
): Promise<[A, B]> =>
  withClient(harness().db.owner, async (holder) => {
    await holder.query('begin')
    await holder.query(`select 1 from ${table} where id = $1 for update`, [id])
    const a = first()
    await untilWaiting(1)
    const b = second()
    await untilWaiting(2)
    await holder.query('commit')
    return Promise.all([a, b])
  })

/**
 * One server lets the changes of one person, and of one project, into the database one after the
 * other (decision 0018 §3). Two that must meet there come through two servers.
 */
const secondServer = (): Hono => harness().app({ packages: peoplePackages() }).app

describe('at the same moment', () => {
  it('accepting and being taken out of the company account: outside in either order', async () => {
    for (const acceptFirst of [true, false]) {
      const { at, party } = await place()
      // Known to the account through another of its projects.
      const other = {
        ...at,
        projectId: await newProject(app, at.user, at.accountId, 'Öteki Proje'),
      }
      await installed(app, other, ['base'])
      const email = uniqueEmail()
      const { key } = await inviteTo(at, party, { email })
      const guest = await registered(email)
      await joinProject(harness().db, other, guest.user, { roleKeys: ['sample_viewer'] })
      const accept = (): Promise<ApiResult<unknown>> => guest.page.accept(key)
      const remove = (): Promise<ApiResult<unknown>> =>
        at.page.removePerson(at.accountId, guest.user.id)
      if (acceptFirst) {
        const [accepted, removed] = await inOrder('account', at.accountId, accept, remove)
        expect(accepted).toEqual({ ok: true, data: at.projectId })
        expect(removed).toEqual({ ok: true, data: { projects: 2, invitations: 0 } })
      } else {
        const [removed, accepted] = await inOrder('account', at.accountId, remove, accept)
        expect(removed).toEqual({ ok: true, data: { projects: 1, invitations: 1 } })
        expect(accepted).toEqual(refusal('invitation_revoked'))
      }
      expect((await memberships(at, guest)).filter((m) => m.active)).toEqual([])
      expect(await listProjects(app, guest.user)).toEqual([])
    }
  })

  it('accepting and withdrawing: the first one counts, and the second is told so', async () => {
    for (const acceptFirst of [true, false]) {
      const { at, party } = await place()
      const email = uniqueEmail()
      const { id, key } = await inviteTo(at, party, { email })
      const guest = await registered(email)
      const accept = (): Promise<ApiResult<unknown>> => guest.page.accept(key)
      const revoke = (): Promise<ApiResult<unknown>> => at.page.revokeInvitation(at.projectId, id)
      const [first, second] = acceptFirst
        ? await inOrder('project', at.projectId, accept, revoke)
        : await inOrder('project', at.projectId, revoke, accept)
      expect(first).toMatchObject({ ok: true })
      expect(second).toEqual(refusal(acceptFirst ? 'invitation_closed' : 'invitation_revoked'))
      expect(await memberships(at, guest)).toHaveLength(acceptFirst ? 1 : 0)
      expect(await stateOf(at, id)).toBe(acceptFirst ? 'accepted' : 'revoked')
    }
  })

  it('a double click: one membership, both answers the same project', async () => {
    const { at, party } = await place()
    const email = uniqueEmail()
    const { key } = await inviteTo(at, party, { email })
    const guest = await registered(email)
    const accept = (server: Hono) => (): Promise<Response> =>
      call(server, '/api/invitations/accept', { body: { token: key }, cookie: guest.user.cookie })
    const answers = await inOrder('project', at.projectId, accept(app), accept(secondServer()))
    expect(answers.map((r) => r.status)).toEqual([201, 200])
    for (const res of answers)
      expect(await res.json()).toMatchObject({ data: { projectId: at.projectId } })
    expect(await memberships(at, guest)).toHaveLength(1)
  })

  it('two invitations to one address: one link works', async () => {
    const { at, party } = await place()
    const email = uniqueEmail()
    const invite = (server: Hono) => (): ReturnType<typeof inviteTo> =>
      inviteTo(at, party, { email, page: pageOf(server, at.user.cookie) })
    const [first, second] = await inOrder(
      'project',
      at.projectId,
      invite(app),
      invite(secondServer()),
    )
    expect([first.replaced, second.replaced]).toEqual([false, true])
    const states = await Promise.all(
      [first, second].map(async ({ key }) => (await dataOf(signedOut().preview(key))).state),
    )
    expect(states).toEqual(['revoked', 'open'])
  })
})
