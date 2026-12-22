// Where an invitation's secrets are after everything that can happen to it, on a real database
// (decision 0013 §5; the pattern of auth/privacy.db.test.ts). The key is in the link, the link in
// the one answer that made it. h1 is nowhere. The table's hash is in the table alone. The address of
// somebody who never registered is in the invitation's own row and in nothing else.
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it } from 'vitest'
import {
  createDbHarness,
  randomPeer,
  uniqueEmail,
  type DbHarness,
} from '../test-support/db-harness.ts'
import { call, captureLogger, type Call } from '../test-support/fakes.ts'
import { newParty, peoplePackages, peopledProject, query } from '../test-support/people-db.ts'
import { asOwner, registerUser, type TestUser } from '../test-support/projects.ts'
import type { PeopleStore } from './people-store.ts'

let h: DbHarness | undefined
beforeAll(async () => {
  h = await createDbHarness()
})
afterAll(async () => {
  await h?.close()
})

const sha256 = (bytes: Buffer): Buffer => createHash('sha256').update(bytes).digest()
/** Every form bytes could be written in; hex is how a bytea column reads. */
const forms = (bytes: Buffer): readonly string[] => [
  bytes.toString('base64url'),
  bytes.toString('base64').replace(/=+$/, ''),
  bytes.toString('hex'),
  JSON.stringify([...bytes]).slice(1, -1),
]
const addressForms = (email: string): readonly string[] => [
  email,
  encodeURIComponent(email),
  Buffer.from(email).toString('hex'),
  Buffer.from(email).toString('base64').replace(/=+$/, ''),
]

/** Every row of every table, as text, by table. */
async function tables(harness: DbHarness): Promise<ReadonlyMap<string, string>> {
  const names = await query<{ name: string }>(
    harness.db,
    `select format('%I.%I', n.nspname, c.relname) as name
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p') and n.nspname not in ('pg_catalog', 'information_schema')
        and n.nspname not like 'pg_toast%'`,
  )
  const found = new Map<string, string>()
  for (const { name } of names) {
    const rows = await query<{ row: string }>(
      harness.db,
      `select row_to_json(t)::text as row from ${name} t`,
    )
    found.set(name, rows.map((r) => r.row).join('\n'))
  }
  return found
}

interface Sent {
  readonly key: string
  readonly email: string
  readonly id: string
}

it('the key, its hashes, the link and the address are only where they belong', async () => {
  if (h === undefined) throw new Error('harness not ready')
  const harness = h
  const log = captureLogger()
  const packages = peoplePackages()
  const { app } = harness.app({ packages, logger: log.logger })
  const place = await peopledProject(app)
  const party = await newParty(place)

  /** A database error that quotes everything it was given, the way a driver's can. */
  const quoting = (...args: readonly unknown[]): Promise<never> => {
    const said = args
      .flatMap((a) => (Buffer.isBuffer(a) ? [a] : (Object.values(a as object) as unknown[])))
      .map((v) => (Buffer.isBuffer(v) ? forms(v).join(' ') : String(v)))
      .join(' ')
    return Promise.reject(
      Object.assign(new Error(`boom ${said}`), { code: 'XX000', detail: said, where: said }),
    )
  }
  const people: Partial<PeopleStore> = {
    previewInvitation: quoting,
    acceptInvitation: quoting,
  }
  const failing = harness.app({ packages, logger: log.logger, people }).app

  /** Everything any answer said, but for the answers that made an invitation. */
  const answers: string[] = []
  /** What was refused, or shown to somebody without a session. */
  const outside: string[] = []
  const send = async (target: Hono, path: string, c: Call): Promise<Response> => {
    const res = await call(target, path, { peer: randomPeer(), ...c })
    const text = [...res.headers.entries()].flat().join('\n') + (await res.clone().text())
    if (res.status !== 201 || !path.endsWith('/invitations')) answers.push(text)
    if (!res.ok || c.cookie === undefined) outside.push(text)
    return res
  }
  const invitations = `/api/projects/${place.projectId}/invitations`
  const owner = place.user.cookie
  const sent: Sent[] = []
  const invite = async (email: string): Promise<Sent> => {
    const body = { id: randomUUID(), email, roleKeys: ['sample_viewer'], partyId: party }
    const res = await send(app, invitations, { body, cookie: owner })
    expect(res.status).toBe(201)
    const { data } = (await res.json()) as { data: { link: string } }
    const made = { id: body.id, email, key: data.link.split('#')[1] ?? '' }
    // The same request again answers without the link.
    expect((await send(app, invitations, { body, cookie: owner })).status).toBe(200)
    sent.push(made)
    return made
  }
  const look = (token: string, over: Call = {}, target = app): Promise<Response> =>
    send(target, '/api/invitations/preview', { body: { token }, ...over })
  const accept = (
    user: TestUser,
    token: string,
    over: Call = {},
    target = app,
  ): Promise<Response> =>
    send(target, '/api/invitations/accept', { body: { token }, cookie: user.cookie, ...over })

  const finder = await registerUser(app)
  const guestEmail = uniqueEmail('gelen')
  const guest = await registerUser(app, 'Gelen Kişi', guestEmail)

  // Accepted; asked again; used by somebody else.
  const taken = await invite(guestEmail)
  // Never answered by anybody: withdrawn, renewed, expired.
  const withdrawn = await invite(uniqueEmail('gelmeyen'))
  const renewed = await invite(uniqueEmail('gelmeyen'))
  await invite(renewed.email)
  const expired = await invite(uniqueEmail('gelmeyen'))
  const statuses = [
    await look(taken.key),
    await accept(finder, taken.key),
    await accept(guest, taken.key),
    await accept(guest, taken.key),
    await accept(finder, taken.key),
    await send(app, `${invitations}/revoke`, {
      body: { invitationId: withdrawn.id },
      cookie: owner,
    }),
    await accept(finder, withdrawn.key),
    await look(renewed.key),
  ].map((res) => res.status)
  await asOwner(harness.db, [
    ['update invitation set expires_at = now() where id = $1', [expired.id]],
  ])
  const busy = randomPeer()
  for (let i = 0; i < 30; i += 1) {
    await look(randomBytes(32).toString('base64url'), { peer: busy })
  }
  const unknown = randomBytes(32).toString('base64url')
  statuses.push(
    ...[
      await accept(finder, expired.key),
      // Throttled; no session; a body cut off; too long; not from the site; in the address.
      await look(unknown, { peer: busy }),
      await send(app, '/api/invitations/accept', { body: { token: taken.key } }),
      await look('', { body: `{"token":"${taken.key}` }),
      await look('', { body: { token: taken.key, pad: taken.key.repeat(300) } }),
      await look(taken.key, { headers: { origin: 'http://evil.example.test' } }),
      await send(app, `/api/invitations/${taken.key}?k=${taken.key}`, { body: {} }),
      // A database error that quotes the key's hash and the session's.
      await look(expired.key, {}, failing),
      await accept(finder, expired.key, {}, failing),
      // An address the form's own check refuses, and one that is a member by now.
      await send(app, invitations, {
        body: { id: randomUUID(), email: `x ${renewed.email}`, roleKeys: ['a'], partyId: party },
        cookie: owner,
      }),
      await send(app, invitations, {
        body: { id: randomUUID(), email: guestEmail, roleKeys: ['sample_viewer'], partyId: party },
        cookie: owner,
      }),
    ].map((res) => res.status),
  )
  expect(statuses).toEqual([
    ...[200, 403, 201, 200, 409, 200, 409, 200],
    ...[409, 429, 401, 400, 413, 403, 404, 500, 500, 400, 409],
  ])

  const logText = log.text()
  const answerText = answers.join('\n')
  const outsideText = outside.join('\n')
  const stored = await tables(harness)
  expect(stored.size).toBeGreaterThan(10)
  /** The tables that hold the text in any of its forms. */
  const holding = (values: readonly string[]): readonly string[] =>
    [...stored].filter(([, rows]) => values.some((v) => rows.includes(v))).map(([name]) => name)

  const secrets = [...sent.map((s) => s.key), unknown]
  expect(secrets).toHaveLength(6)
  for (const key of secrets) {
    const raw = Buffer.from(key, 'base64url')
    const h1 = sha256(raw)
    const tokenHash = sha256(h1)
    for (const value of [...forms(raw), ...forms(h1), ...forms(tokenHash)]) {
      expect(logText).not.toContain(value)
      expect(answerText).not.toContain(value)
    }
    expect(holding([...forms(raw), ...forms(h1)])).toEqual([])
    expect(holding(forms(tokenHash))).toEqual(key === unknown ? [] : ['public.invitation'])
  }
  for (const text of [logText, answerText, ...stored.values()])
    expect(text).not.toContain('/invite#')

  for (const { email } of sent) {
    for (const value of addressForms(email)) {
      expect(logText).not.toContain(value)
      expect(outsideText).not.toContain(value)
    }
    const own =
      email === guestEmail ? ['public.app_user', 'public.invitation'] : ['public.invitation']
    expect(holding(addressForms(email)).toSorted()).toEqual(own)
  }
  // The client addresses that were counted are not readable either.
  expect(holding([busy])).toEqual([])

  // It was all logged, by id.
  for (const line of ['invitation created', 'invitation accepted', 'invitation refused']) {
    expect(logText).toContain(line)
  }
  expect(logText).toContain(taken.id)
  expect(logText).toContain('"outcome":"email_mismatch"')
  expect(logText).toContain('invitation throttled')
  expect(logText).toContain('"sqlstate":"XX000"')
})
