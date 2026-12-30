// Accounts and projects through the HTTP API against a real, migrated scratch database, connected
// as the application role (decision 0011). Every value is made up (rule 9).
import { randomUUID } from 'node:crypto'
import { withClient } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { call, captureLogger } from '../test-support/fakes.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import {
  asOwner,
  listProjects,
  projectList,
  newAccount,
  newProject,
  postAccount,
  postProject,
  registerUser,
  type TestUser,
} from '../test-support/projects.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}

beforeAll(async () => {
  h = await createDbHarness()
})

afterAll(async () => {
  await h?.close()
})

const failure = (code: string, details?: unknown): unknown => ({
  success: false,
  data: null,
  error: details === undefined ? { code } : { code, details },
})

const getProject = (app: Hono, user: TestUser, id: string): Promise<Response> =>
  call(app, `/api/projects/${id}`, { cookie: user.cookie })

/** Headers that must not differ between two 404 answers. */
const headersOf = (res: Response): [string, string][] =>
  [...res.headers.entries()].filter(([name]) => name !== 'date').toSorted()

describe('acceptance (İş 3, first criterion): two users, two accounts, three projects', () => {
  it('each user sees only their own account and projects; a foreign project is a plain 404', async () => {
    const { app } = harness().app()
    const u1 = await registerUser(app)
    const a1 = await newAccount(app, u1, 'Birinci Firma')
    const p1 = await newProject(app, u1, a1, 'Proje Bir', { code: 'p1' })
    const p2 = await newProject(app, u1, a1, 'Proje İki')
    const u2 = await registerUser(app)
    const a2 = await newAccount(app, u2, 'İkinci Firma')
    const p3 = await newProject(app, u2, a2, 'Proje Üç')

    const list1 = await listProjects(app, u1)
    expect(list1.map((a) => [a.id, a.role, a.canCreateProject])).toEqual([[a1, 'owner', true]])
    expect(list1[0]?.projects.map((p) => p.id).toSorted()).toEqual([p1, p2].toSorted())
    const list2 = await listProjects(app, u2)
    expect(list2.map((a) => a.id)).toEqual([a2])
    expect(list2[0]?.projects.map((p) => p.id)).toEqual([p3])

    // Projects ordered by name, as the database orders them.
    expect(list1[0]?.projects.map((p) => p.name)).toEqual(['Proje Bir', 'Proje İki'])
    expect(list1[0]?.projects[0]).toEqual({
      id: p1,
      name: 'Proje Bir',
      code: 'P1',
      timezone: 'Europe/Istanbul',
      status: 'active',
      setupPending: true,
      createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) as string,
      isDemo: false,
      demoReady: false,
    })

    const foreign = await getProject(app, u1, p3)
    const random = await getProject(app, u1, randomUUID())
    const malformed = await getProject(app, u1, 'not-a-uuid')
    expect([foreign.status, random.status, malformed.status]).toEqual([404, 404, 404])
    const bodies = await Promise.all([foreign.text(), random.text(), malformed.text()])
    expect(new Set(bodies).size).toBe(1)
    expect(JSON.parse(bodies[0])).toEqual(failure('not_found'))
    expect(headersOf(foreign)).toEqual(headersOf(random))
    expect(headersOf(foreign)).toEqual(headersOf(malformed))

    const own = await getProject(app, u2, p3.toUpperCase())
    expect(own.status).toBe(200)
    expect(await own.json()).toEqual({
      success: true,
      error: null,
      data: {
        project: {
          id: p3,
          accountId: a2,
          accountName: 'İkinci Firma',
          name: 'Proje Üç',
          code: null,
          timezone: 'Europe/Istanbul',
          status: 'active',
          setupPending: true,
          createdAt: expect.any(String) as string,
          isDemo: false,
          demoReady: false,
          packages: [],
          remainingInstalls: 5,
        },
        access: {
          accountRole: 'owner',
          isMember: true,
          roleKeys: [],
          peopleLevel: 'owner',
        },
        install: null,
      },
    })
  })
})

describe('visibility', () => {
  it('a project member sees that project only; a member of the account may not create; a suspended account disappears', async () => {
    const { app } = harness().app()
    const owner = await registerUser(app)
    const guest = await registerUser(app)
    const member = await registerUser(app)
    const a1 = await newAccount(app, owner, 'Görünürlük Firma')
    const p1 = await newProject(app, owner, a1, 'Görünen Proje')
    await newProject(app, owner, a1, 'Gizli Proje')

    await asOwner(harness().db, [
      [
        `insert into project_member (account_id, project_id, user_id, created_by)
         values ($1, $2, $3, $3)`,
        [a1, p1, guest.id],
      ],
      [
        `insert into account_member (account_id, user_id, account_role, created_by)
         values ($1, $2, 'member', $2)`,
        [a1, member.id],
      ],
    ])

    const guestList = await listProjects(app, guest)
    expect(guestList).toEqual([
      expect.objectContaining({
        id: a1,
        role: null,
        canCreateProject: false,
        projects: [expect.objectContaining({ id: p1 })],
      }),
    ])
    expect(guestList[0]?.projects).toHaveLength(1)
    const guestRead = await getProject(app, guest, p1)
    expect(guestRead.status).toBe(200)
    expect(await guestRead.json()).toMatchObject({
      data: {
        project: { accountName: 'Görünürlük Firma' },
        access: { accountRole: null, isMember: true },
      },
    })

    const body = { id: randomUUID(), name: 'Yeni', code: null, timezone: 'UTC' }
    const byGuest = await postProject(app, guest, a1, body)
    expect(byGuest.status).toBe(404)
    expect(await byGuest.json()).toEqual(failure('not_found'))
    const byMember = await postProject(app, member, a1, body)
    expect(byMember.status).toBe(403)
    expect(await byMember.json()).toEqual(failure('forbidden'))
    // A member of the account without a project membership sees the account, no project.
    expect(await listProjects(app, member)).toEqual([
      expect.objectContaining({ id: a1, role: 'member', canCreateProject: false, projects: [] }),
    ])

    await asOwner(harness().db, [["update account set status = 'suspended' where id = $1", [a1]]])
    expect(await listProjects(app, owner)).toEqual([
      expect.objectContaining({
        id: a1,
        status: 'suspended',
        role: 'owner',
        canCreateProject: false,
        projects: [],
      }),
    ])
    expect(await listProjects(app, guest)).toEqual([])
    expect((await getProject(app, owner, p1)).status).toBe(404)
    expect((await getProject(app, guest, p1)).status).toBe(404)
    const suspended = await postProject(app, owner, a1, body)
    expect(suspended.status).toBe(404)
    expect(await suspended.json()).toEqual(failure('not_found'))

    await asOwner(harness().db, [["update account set status = 'closed' where id = $1", [a1]]])
    // Closed by hand: nobody is told, its owner neither (decision 0026 §6).
    expect(await projectList(app, owner)).toMatchObject({ accounts: [], closedAccounts: [] })
    expect((await getProject(app, owner, p1)).status).toBe(404)
  })
})

describe('creating accounts and projects', () => {
  it('201 then a replay with the stored values, even when the second request differs', async () => {
    const { app } = harness().app()
    const user = await registerUser(app)
    const id = randomUUID()
    const first = await postAccount(app, user, { id: id.toUpperCase(), name: '  İlk Ad  ' })
    expect(first.status).toBe(201)
    const created = (await first.json()) as { data: unknown }
    expect(created.data).toEqual({
      account: {
        id,
        name: 'İlk Ad',
        status: 'active',
        role: 'owner',
        canCreateProject: true,
        canOpenDemo: false,
        projects: [],
      },
    })
    const again = await postAccount(app, user, { id, name: 'Başka Ad' })
    expect(again.status).toBe(200)
    expect(((await again.json()) as { data: unknown }).data).toEqual(created.data)

    const pid = randomUUID()
    const project = { id: pid, name: 'Proje', code: 'fg-01', timezone: 'Europe/Istanbul' }
    const p1 = await postProject(app, user, id, project)
    expect(p1.status).toBe(201)
    const pbody = (await p1.json()) as { data: { project: Record<string, unknown> } }
    expect(pbody.data.project).toMatchObject({ id: pid, accountId: id, code: 'FG-01' })
    const p2 = await postProject(app, user, id, { ...project, name: 'Değişik', timezone: 'UTC' })
    expect(p2.status).toBe(200)
    expect(((await p2.json()) as { data: unknown }).data).toEqual(pbody.data)
  })

  it('conflict for an id another user made; code_taken; limits', async () => {
    const { app } = harness().app()
    const u1 = await registerUser(app)
    const u2 = await registerUser(app)
    const a1 = await newAccount(app, u1, 'Sınır Firma')
    const taken = await postAccount(app, u2, { id: a1, name: 'Benim' })
    expect(taken.status).toBe(409)
    expect(await taken.json()).toEqual(failure('conflict'))

    const p1 = await newProject(app, u1, a1, 'Kodlu', { code: 'K-1' })
    const a2 = await newAccount(app, u2, 'Diğer Firma')
    const foreignId = await postProject(app, u2, a2, {
      id: p1,
      name: 'Kopya',
      code: null,
      timezone: 'UTC',
    })
    expect(foreignId.status).toBe(409)
    expect(await foreignId.json()).toEqual(failure('conflict'))
    const sameCode = await postProject(app, u1, a1, {
      id: randomUUID(),
      name: 'İkinci',
      code: ' k-1 ',
      timezone: 'UTC',
    })
    expect(sameCode.status).toBe(409)
    expect(await sameCode.json()).toEqual(failure('code_taken'))

    // 10 projects in the account (p1 and 9 more, made by the owner); a1 is the one account a
    // person can create.
    await asOwner(harness().db, [
      [
        `insert into project (account_id, name, timezone, created_by)
         select $1, 'Doldurma ' || g, 'UTC', $2 from generate_series(1, 9) g`,
        [a1, u1.id],
      ],
    ])
    const fullAccount = await postProject(app, u1, a1, {
      id: randomUUID(),
      name: 'Fazla',
      code: null,
      timezone: 'UTC',
    })
    expect(fullAccount.status).toBe(409)
    expect(await fullAccount.json()).toEqual(failure('limit_reached'))
    const fullUser = await postAccount(app, u1, { id: randomUUID(), name: 'Fazla Firma' })
    expect(fullUser.status).toBe(409)
    expect(await fullUser.json()).toEqual(failure('limit_reached'))
  })

  it('one account per person: the list says so, and a repeated request still finds it', async () => {
    const { app } = harness().app()
    const user = await registerUser(app)
    expect(await projectList(app, user)).toEqual({
      canCreateAccount: true,
      accounts: [],
      deletedProjects: [],
      closedAccounts: [],
    })

    // Two forms at once: one account is made, and the other form is told why there is no second.
    const bodies = ['Bir', 'İki'].map((name) => ({ id: randomUUID(), name }))
    const answers = await Promise.all(bodies.map((body) => postAccount(app, user, body)))
    expect(answers.map((res) => res.status).toSorted()).toEqual([201, 409])
    const made = bodies[answers.findIndex((res) => res.status === 201)] ?? { id: '', name: '' }
    const refused = answers.find((res) => res.status === 409)
    expect(await refused?.json()).toEqual(failure('limit_reached'))
    expect(await projectList(app, user)).toMatchObject({
      canCreateAccount: false,
      accounts: [{ id: made.id, name: made.name, role: 'owner' }],
    })

    // The answer was lost and the same form is sent again: the same account, not a refusal.
    const again = await postAccount(app, user, made)
    expect(again.status).toBe(200)
    expect(await again.json()).toMatchObject({ data: { account: { id: made.id } } })
    expect((await postAccount(app, user, { id: randomUUID(), name: 'Üç' })).status).toBe(409)
    expect((await projectList(app, user)).accounts).toHaveLength(1)
  })

  it('an account of somebody else, shared or owned, leaves the right to create one', async () => {
    const { app } = harness().app()
    const boss = await registerUser(app)
    const partner = await registerUser(app)
    const accountId = await newAccount(app, boss, 'Ortak Firma')
    await asOwner(harness().db, [
      [
        `insert into account_member (account_id, user_id, account_role, created_by)
         values ($1, $2, 'owner', $3)`,
        [accountId, partner.id, boss.id],
      ],
    ])
    expect(await projectList(app, partner)).toMatchObject({
      canCreateAccount: true,
      accounts: [{ id: accountId, role: 'owner' }],
    })
    await newAccount(app, partner, 'Kendi Firması')
    expect((await projectList(app, partner)).canCreateAccount).toBe(false)
  })

  it('validates every field and rule; the database decides which time zones exist', async () => {
    const { app } = harness().app()
    const user = await registerUser(app)
    const account = await newAccount(app, user, 'Doğrulama Firma')
    const fields = async (res: Response): Promise<unknown> => {
      expect(res.status).toBe(400)
      return ((await res.json()) as { error: { details: { fields: unknown } } }).error.details
        .fields
    }
    const project = (over: Record<string, unknown>): Promise<Response> =>
      postProject(app, user, account, {
        id: randomUUID(),
        name: 'Proje',
        code: null,
        timezone: 'UTC',
        ...over,
      })

    expect(await fields(await postAccount(app, user, { id: 'x', name: 'Ad' }))).toEqual([
      { field: 'id', rule: 'invalid' },
    ])
    for (const [name, rule] of [
      ['   ', 'required'],
      ['a'.repeat(121), 'too_long'],
      ['Firma\u200b', 'invalid_characters'],
      ['Firma\u0000', 'invalid_characters'],
      ['...', 'invalid_characters'],
    ] as const) {
      expect(await fields(await postAccount(app, user, { id: randomUUID(), name })), name).toEqual([
        { field: 'name', rule },
      ])
      expect(await fields(await project({ name })), name).toEqual([{ field: 'name', rule }])
    }
    expect(await fields(await project({ id: 'p' }))).toEqual([{ field: 'id', rule: 'invalid' }])
    expect(await fields(await project({ code: 'FG 01' }))).toEqual([
      { field: 'code', rule: 'invalid' },
    ])
    expect(await fields(await project({ timezone: '' }))).toEqual([
      { field: 'timezone', rule: 'required' },
    ])
    for (const timezone of [
      'localtime',
      'posix/UTC',
      'right/UTC',
      'europe/istanbul',
      'Mars/Base',
    ]) {
      expect(await fields(await project({ timezone })), timezone).toEqual([
        { field: 'timezone', rule: 'invalid' },
      ])
    }

    // Names: the 120th code point is kept, ASCII spaces trimmed; code normalised; empty is null.
    const longest = `${'ş'.repeat(119)}1`
    const ok = await project({ name: `  ${longest}  `, code: 'fg-01', timezone: 'Europe/Istanbul' })
    expect(ok.status).toBe(201)
    expect(await ok.json()).toMatchObject({ data: { project: { name: longest, code: 'FG-01' } } })
    const noCode = await project({ code: '' })
    expect(noCode.status).toBe(201)
    expect(await noCode.json()).toMatchObject({ data: { project: { code: null } } })

    const est = await withClient(harness().db.owner, async (owner) => {
      const r = await owner.query<{ found: boolean }>(
        "select exists (select 1 from pg_timezone_names where name = 'EST') as found",
      )
      return r.rows[0]?.found ?? false
    })
    const estRes = await project({ timezone: 'EST' })
    expect(estRes.status).toBe(est ? 201 : 400)
  })

  it('a legacy time zone a browser reports is stored and returned as its canonical name', async () => {
    const { app } = harness().app()
    const user = await registerUser(app)
    const account = await newAccount(app, user, 'Saat Dilimi Firma')
    for (const [legacy, canonical] of [
      ['Asia/Calcutta', 'Asia/Kolkata'],
      ['Europe/Kiev', 'Europe/Kyiv'],
    ] as const) {
      const id = randomUUID()
      const res = await postProject(app, user, account, { id, name: legacy, timezone: legacy })
      expect(res.status, legacy).toBe(201)
      expect(await res.json()).toMatchObject({ data: { project: { id, timezone: canonical } } })
      const listed = (await listProjects(app, user))[0]?.projects.find((p) => p.id === id)
      expect(listed?.timezone).toBe(canonical)
    }
    const unknown = await postProject(app, user, account, {
      id: randomUUID(),
      name: 'Bilinmeyen',
      timezone: 'Asia/Atlantis',
    })
    expect(unknown.status).toBe(400)
    expect(await unknown.json()).toEqual(
      failure('validation_failed', { fields: [{ field: 'timezone', rule: 'invalid' }] }),
    )
  })

  it('account and project names typed decomposed (NFD) are stored and returned composed (NFC)', async () => {
    const { app } = harness().app()
    const user = await registerUser(app)
    const accountName = 'Örnek Şirket Çağ'
    const projectName = 'Kaynak Hattı Öğe'
    const accountId = randomUUID()
    const accountRes = await postAccount(app, user, {
      id: accountId,
      name: accountName.normalize('NFD'),
    })
    expect(accountRes.status).toBe(201)
    expect(await accountRes.json()).toMatchObject({ data: { account: { name: accountName } } })
    const projectId = randomUUID()
    const projectRes = await postProject(app, user, accountId, {
      id: projectId,
      name: projectName.normalize('NFD'),
      timezone: 'UTC',
    })
    expect(projectRes.status).toBe(201)
    expect(await projectRes.json()).toMatchObject({ data: { project: { name: projectName } } })

    const stored = await withClient(harness().db.owner, async (owner) => {
      const r = await owner.query<{ account: string; project: string }>(
        `select (select name from account where id = $1) as account,
                (select name from project where id = $2) as project`,
        [accountId, projectId],
      )
      return r.rows[0]
    })
    expect(stored).toEqual({ account: accountName, project: projectName })
  })

  it('two identical requests at once: one 201, one 200, one row', async () => {
    const { app } = harness().app()
    const user = await registerUser(app)
    const id = randomUUID()
    const [a, b] = await Promise.all([
      postAccount(app, user, { id, name: 'Çift Tık' }),
      postAccount(app, user, { id, name: 'Çift Tık' }),
    ])
    expect([a.status, b.status].toSorted()).toEqual([200, 201])
    expect(await a.json()).toEqual(await b.json())

    const pid = randomUUID()
    const body = { id: pid, name: 'Çift Proje', code: 'C1', timezone: 'UTC' }
    const [c, d] = await Promise.all([
      postProject(app, user, id, body),
      postProject(app, user, id, body),
    ])
    expect([c.status, d.status].toSorted()).toEqual([200, 201])

    const counts = await withClient(harness().db.owner, async (owner) => {
      const r = await owner.query<{ accounts: number; projects: number; members: number }>(
        `select (select count(*)::int from account where id = $1) as accounts,
                (select count(*)::int from project where id = $2) as projects,
                (select count(*)::int from project_member where project_id = $2) as members`,
        [id, pid],
      )
      return r.rows[0]
    })
    expect(counts).toEqual({ accounts: 1, projects: 1, members: 1 })
  })
})

describe('a session closed between requireSession and the function call', () => {
  it('creation answers 401, a project read 404', async () => {
    const plain = harness().app().app
    const user = await registerUser(plain)
    const account = await newAccount(plain, user, 'Oturum Firma')
    const project = await newProject(plain, user, account, 'Oturum Proje')
    const store = harness().store
    // Resolves the session as requireSession does, then closes it before the route goes on.
    const { app } = harness().app({
      store: {
        ...store,
        sessionUser: async (hash) => {
          const found = await store.sessionUser(hash)
          await store.revokeSession(hash)
          return found
        },
      },
    })
    const created = await postAccount(app, user, { id: randomUUID(), name: 'Geç' })
    expect(created.status).toBe(401)
    expect(await created.json()).toEqual(failure('not_authenticated'))

    const again = await registerUser(plain)
    await asOwner(harness().db, [
      [
        `insert into account_member (account_id, user_id, account_role, created_by)
         values ($1, $2, 'owner', $2)`,
        [account, again.id],
      ],
    ])
    const projectCreate = await postProject(app, again, account, {
      id: randomUUID(),
      name: 'Geç',
      code: null,
      timezone: 'UTC',
    })
    expect(projectCreate.status).toBe(401)

    const third = await registerUser(plain)
    await asOwner(harness().db, [
      [
        `insert into account_member (account_id, user_id, account_role, created_by)
         values ($1, $2, 'owner', $2)`,
        [account, third.id],
      ],
    ])
    const read = await getProject(app, third, project)
    expect(read.status).toBe(404)
    expect(await read.json()).toEqual(failure('not_found'))
  })
})

describe('logs and 404 bodies', () => {
  it('log ids and the user id only: never the token, the cookie or a name', async () => {
    const log = captureLogger()
    const { app } = harness().app({ logger: log.logger })
    const user = await registerUser(app)
    const other = await registerUser(app)
    const secretName = `Gizli Firma ${randomUUID().slice(0, 8)}`
    const foreignAccount = await newAccount(app, other, secretName)
    const foreignProject = await newProject(app, other, foreignAccount, `${secretName} Proje`)

    const name = `Günlük Firma ${randomUUID().slice(0, 8)}`
    const accountId = randomUUID()
    expect((await postAccount(app, user, { id: accountId, name })).status).toBe(201)
    expect((await postAccount(app, user, { id: accountId, name })).status).toBe(200)
    const projectId = randomUUID()
    const body = { id: projectId, name: `${name} Proje`, code: 'LOG', timezone: 'UTC' }
    expect((await postProject(app, user, accountId, body)).status).toBe(201)
    expect((await postProject(app, user, accountId, body)).status).toBe(200)

    const probes = [
      await getProject(app, user, foreignProject),
      await postProject(app, user, foreignAccount, { ...body, id: randomUUID() }),
      await postAccount(app, user, { id: foreignAccount, name: 'x1' }),
    ]
    expect(probes.map((r) => r.status)).toEqual([404, 404, 409])
    const probeText = (await Promise.all(probes.map((r) => r.text()))).join('\n')
    expect(probeText).not.toContain(secretName)

    const lines = log.lines.map((line) => JSON.parse(line) as Record<string, unknown>)
    const events = lines.filter((l) =>
      /^(account|project) (created|replayed)$/.test(String(l['message'])),
    )
    expect(events).toContainEqual(
      expect.objectContaining({ message: 'account created', userId: user.id, accountId }),
    )
    expect(events).toContainEqual(
      expect.objectContaining({ message: 'account replayed', userId: user.id, accountId }),
    )
    expect(events).toContainEqual(
      expect.objectContaining({ message: 'project created', userId: user.id, projectId }),
    )
    expect(events).toContainEqual(
      expect.objectContaining({ message: 'project replayed', userId: user.id, projectId }),
    )
    for (const event of events) {
      expect(Object.keys(event).toSorted()).toEqual(
        event['accountId'] === undefined
          ? ['level', 'message', 'projectId', 'time', 'userId']
          : ['accountId', 'level', 'message', 'time', 'userId'],
      )
    }
    const text = log.text()
    for (const secret of [name, secretName, user.token, other.token, user.cookie, 'Proje']) {
      expect(text, secret).not.toContain(secret)
    }
  })
})

/** Milliseconds of `n` sequential runs of `fn`, after one warm-up run. */
async function timings(n: number, fn: () => Promise<void>): Promise<number[]> {
  await fn()
  const result: number[] = []
  for (let i = 0; i < n; i += 1) {
    const start = performance.now()
    await fn()
    result.push(performance.now() - start)
  }
  return result
}

const median = (values: readonly number[]): number => {
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN
}

// The caps (1 account, 10 projects) bound what one user creates, not what they see: other firms'
// accounts and projects come on top. The second size keeps the old, much larger list measured.
describe.each([
  // What one person can create; then far more, which is what other accounts can share with them.
  { accountCount: 1, projectCount: 10 },
  { accountCount: 20, projectCount: 200 },
])('speed (decision 0011 §7): $accountCount × $projectCount', ({ accountCount, projectCount }) => {
  it('lists the projects and reads one quickly', async () => {
    const { app } = harness().app()
    const user = await registerUser(app)
    await asOwner(harness().db, [
      [
        `with a as (
           insert into account (name, created_by)
           select 'Hız Firma ' || lpad(g::text, 2, '0'), $1 from generate_series(1, $2) g
           returning id
         ), m as (
           insert into account_member (account_id, user_id, account_role, created_by)
           select id, $1, 'owner', $1 from a
         )
         insert into project (account_id, name, code, timezone, created_by)
         select a.id, 'Hız Proje ' || lpad(g::text, 3, '0'), 'H' || g, 'Europe/Istanbul', $1
           from a cross join generate_series(1, $3) g`,
        [user.id, accountCount, projectCount],
      ],
      ['analyze', []],
    ])
    const accounts = await listProjects(app, user)
    expect(accounts).toHaveLength(accountCount)
    expect(accounts.every((a) => a.projects.length === projectCount)).toBe(true)
    const someProject = accounts.at(-1)?.projects.at(-1)?.id ?? ''

    const list = await timings(5, async () => {
      const res = await call(app, '/api/projects', { cookie: user.cookie })
      expect(res.status).toBe(200)
      await res.arrayBuffer()
    })
    const read = await timings(5, async () => {
      const res = await getProject(app, user, someProject)
      expect(res.status).toBe(200)
      await res.arrayBuffer()
    })
    process.stdout.write(
      `GET /api/projects (${String(accountCount)} x ${String(projectCount)}): median ${median(list).toFixed(1)} ms ` +
        `[${list.map((t) => t.toFixed(1)).join(', ')}]\n` +
        `GET /api/projects/:id: median ${median(read).toFixed(1)} ms ` +
        `[${read.map((t) => t.toFixed(1)).join(', ')}]\n`,
    )
    expect(median(list)).toBeLessThan(1000)
    expect(median(read)).toBeLessThan(1000)
  })
})
