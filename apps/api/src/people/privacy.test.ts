// The invitation key, its two hashes, the link and every address stay out of the logs and out of
// every failure answer (decision 0013 §5, §12), also when the database's own error quotes them. The
// session token's hash too. The same on a real database, with every table searched, comes with the
// functions (privacy.db.test.ts pattern).
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { call, type Call } from '../test-support/fakes.ts'
import {
  ACCOUNT,
  answering,
  COOKIE,
  INVITATION,
  INVITED,
  inProject,
  OTHER,
  peopleFixture,
  previewRowOf,
  PROJECT,
  send,
  TOKEN,
  USER,
  WRITES,
  type PeopleFixture,
} from '../test-support/people.ts'
import { createPgPeopleStore, type Queryable } from './people-store.ts'

const sha256 = (bytes: Buffer): Buffer => createHash('sha256').update(bytes).digest()
const RAW = Buffer.from(Array.from({ length: 32 }, (_v, i) => 255 - i * 5))
const KEY = RAW.toString('base64url')

/** Every form a value could be written in. */
const forms = (bytes: Buffer): readonly string[] => [
  bytes.toString('base64url'),
  bytes.toString('base64').replace(/=+$/, ''),
  bytes.toString('hex'),
  // A Buffer given to JSON.stringify.
  JSON.stringify([...bytes]).slice(1, -1),
]
const secretsOf = (raw: Buffer): readonly string[] => [
  ...forms(raw),
  ...forms(sha256(raw)),
  ...forms(sha256(sha256(raw))),
]

/** A database error that quotes everything it was given. */
const quoting = (values: readonly unknown[]): Error => {
  const said = values
    .map((v) => (Buffer.isBuffer(v) ? forms(v).join(' ') : JSON.stringify(v)))
    .join(' ')
  return Object.assign(new Error(`boom ${said} ${KEY}`), {
    code: 'XX000',
    detail: said,
    where: said,
    routine: 'exec_stmt',
  })
}

const checkClean = (text: string, secrets: readonly string[], where: string): void => {
  for (const secret of secrets) expect(text, where).not.toContain(secret)
}

const PRIVATE = [INVITED, USER.email, ...forms(sha256(Buffer.from(TOKEN, 'base64url'))), TOKEN]

describe('nothing private reaches the log', () => {
  it('looking at and accepting an invitation, whatever happens', async () => {
    const secrets = [...secretsOf(RAW), ...PRIVATE]
    const rowsFor: readonly (readonly object[] | null)[] = [
      [previewRowOf()],
      [previewRowOf({ masked_email: INVITED })],
      [{ outcome: KEY }],
      [{ outcome: 'throttled', project_id: null, invitation_id: null, retry_after_seconds: 5 }],
      [{ outcome: 'email_mismatch', project_id: null, invitation_id: INVITATION }],
      [{ outcome: 'accepted', project_id: PROJECT, invitation_id: INVITATION }],
      [{ outcome: 'accepted', project_id: KEY, invitation_id: INVITED }],
      null,
    ]
    const seen: number[] = []
    for (const rows of rowsFor) {
      const query = ((_text: string, values: readonly unknown[]) =>
        rows === null
          ? Promise.reject(quoting(values))
          : Promise.resolve({ rows })) as unknown as Queryable['query']
      const f = peopleFixture({ people: createPgPeopleStore({ query }) })
      const requests: readonly (readonly [string, Call])[] = [
        ['preview', { body: { token: KEY } }],
        ['accept', { body: { token: KEY } }],
        ['accept', { body: { token: `${KEY}=` } }],
        ['accept', { body: `{"token":"${KEY}` }],
        ['accept', { body: { token: KEY }, noOrigin: true }],
        ['accept', { body: { token: KEY, pad: KEY.repeat(300) } }],
        [`accept?token=${KEY}`, { body: { token: KEY }, headers: { origin: 'http://e.test' } }],
        [KEY, { body: { token: KEY } }],
      ]
      for (const [path, c] of requests) {
        const res = await call(f.app, `/api/invitations/${path}`, { cookie: COOKIE, ...c })
        seen.push(res.status)
        const headers = [...res.headers.entries()].flat().join('\n')
        checkClean(`${headers}\n${await res.text()}`, secrets, `answer to ${path}`)
      }
      checkClean(f.log(), secrets, 'log')
      expect(f.lines().length).toBeGreaterThan(0)
    }
    for (const status of [200, 201, 400, 403, 404, 413, 429, 500]) expect(seen).toContain(status)
  })

  const keyIn = async (res: Response): Promise<Buffer> => {
    const { data } = (await res.json()) as { data: { link: string } }
    return Buffer.from(data.link.split('#')[1] ?? '', 'base64url')
  }

  it('making an invitation: the link is in the answer alone', async () => {
    const f = peopleFixture({ answers: [answering('app_invitation_create', 'created')] })
    const raw = await keyIn(await send(f, WRITES.invite))
    expect(raw).toHaveLength(32)
    checkClean(f.log(), [...secretsOf(raw), ...PRIVATE, '/invite'], 'log')
    expect(f.log()).toContain('invitation created')
  })

  it('making an invitation that fails: neither the answer nor the log has it', async () => {
    const f = peopleFixture({
      answers: [
        {
          when: /app_invitation_create/,
          get rows(): readonly object[] {
            throw quoting(f.parameters.at(-1) ?? [])
          },
        },
      ],
    })
    const res = await send(f, WRITES.invite)
    expect(res.status).toBe(500)
    const hash = f.parameters[0]?.at(-1) as Buffer
    expect(hash).toHaveLength(32)
    const secrets = [...forms(hash), KEY, ...PRIVATE, '/invite#']
    checkClean(await res.text(), secrets, 'answer')
    checkClean(f.log(), secrets, 'log')
    expect(f.lines().at(-1)).toMatchObject({ sqlstate: 'XX000', routine: 'exec_stmt' })
  })

  it('a refused address is not repeated', async () => {
    const f = peopleFixture()
    const res = await send(f, WRITES.invite, { email: `${INVITED} x` })
    expect(res.status).toBe(400)
    checkClean(await res.text(), [INVITED], 'answer')
    checkClean(f.log(), [INVITED], 'log')
  })

  it('the lists and the other changes log ids only', async () => {
    const answers = [
      answering('app_party_add', 'created'),
      answering('app_party_update', 'updated'),
      answering('app_invitation_revoke', 'revoked'),
      answering('app_project_member_set', 'updated'),
      answering('app_project_member_deactivate', 'deactivated'),
      answering('app_project_join', 'joined'),
    ]
    const query = (() => Promise.resolve({ rows: [{ outcome: 'added' }] })) as unknown
    const f: PeopleFixture = peopleFixture({
      answers,
      people: createPgPeopleStore({ query: query as Queryable['query'] }),
    })
    await call(f.app, inProject('/people'), { cookie: COOKIE })
    for (const route of Object.values(WRITES).filter((write) => write !== WRITES.invite)) {
      expect((await send(f, route)).status).toBeLessThan(300)
    }
    await call(f.app, `/api/accounts/${ACCOUNT}/owners/add`, {
      body: { userId: OTHER },
      cookie: COOKIE,
    })
    expect(f.lines()).toHaveLength(7)
    checkClean(f.log(), [...PRIVATE, USER.displayName, 'Örnek'], 'log')
  })
})
