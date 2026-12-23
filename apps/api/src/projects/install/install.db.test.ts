// Installing packages on a real scratch database, as the application role (decision 0012 §3, §6):
// who may, repeated and simultaneous requests, the race with an undo, all or nothing, the bounded
// wait for the lock and the number of installations. A small made-up catalog is enough here; the
// repository's packages are in acceptance.db.test.ts.
import { randomUUID } from 'node:crypto'
import { createKysely, runInProjectScope } from '@qualitek/db/query'
import { withClient } from '@qualitek/db/testing'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { call, captureLogger } from '../../test-support/fakes.ts'
import {
  failure,
  installed,
  joinAccount,
  joinProject,
  ownedProject,
  postInstall,
  postRevert,
  projectRows,
  reverted,
  viewProject,
} from '../../test-support/installs.ts'
import { testPackagesDeps } from '../../test-support/packages.ts'
import { asOwner, newProject, postProject, registerUser } from '../../test-support/projects.ts'
import type { ScopeRunner } from '../project-route.ts'
import { INSTALL_LIMIT } from './install-sql.ts'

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

const rowsOf = (projectId: string): ReturnType<typeof projectRows> =>
  projectRows(harness().db, projectId)

/** A project nothing was installed in: no version, patch, operation or role. */
const UNTOUCHED = {
  currentDefinitionId: null,
  versions: [],
  patches: [],
  operations: [],
  members: [expect.objectContaining({ role_keys: [] })],
}

describe('who may install', () => {
  it('another account owner gets 404, a member who is no owner 403, no session 401; nothing is written', async () => {
    const { app } = harness().app()
    const { db } = harness()
    const own = await ownedProject(app)
    const stranger = (await ownedProject(app)).user
    const member = await registerUser(app)
    const guest = await registerUser(app)
    await joinAccount(db, own.accountId, member, 'member')
    for (const user of [member, guest]) await joinProject(db, own, user)

    const before = await rowsOf(own.projectId)
    const byStranger = await postInstall(app, stranger, own.projectId, ['base'])
    expect(byStranger.status).toBe(404)
    expect(await byStranger.json()).toEqual(failure('not_found'))
    for (const user of [member, guest]) {
      const refused = await postInstall(app, user, own.projectId, ['base'])
      expect(refused.status).toBe(403)
      expect(await refused.json()).toEqual(failure('forbidden'))
    }
    const anonymous = await call(app, `/api/projects/${own.projectId}/install`, {
      body: { id: randomUUID(), packages: ['base'] },
    })
    expect(anonymous.status).toBe(401)
    expect(await rowsOf(own.projectId)).toEqual(before)

    const installId = await installed(app, own, ['base'])
    const during = await rowsOf(own.projectId)
    expect((await postRevert(app, stranger, own.projectId, installId)).status).toBe(404)
    expect((await postRevert(app, member, own.projectId, installId)).status).toBe(403)
    expect(await rowsOf(own.projectId)).toEqual(during)
    // A member sees the packages and the count, and no undo.
    const view = await viewProject(app, member, own.projectId)
    expect(view.project).toMatchObject({ packages: [{ id: 'base' }], remainingInstalls: 4 })
    expect(view.install).toMatchObject({ id: installId, canRevert: false })
  })

  it('an owner who stops being one after the first check is refused inside the scope', async () => {
    const plain = harness().app().app
    const own = await ownedProject(plain)
    const { db, projectStore } = harness()
    // Another owner stays: the database lets nobody take the last one's ownership (QK014).
    await joinAccount(db, own.accountId, await registerUser(plain), 'owner')
    const { app } = harness().app({
      projects: {
        store: {
          ...projectStore,
          myAccounts: async (hash) => {
            const found = await projectStore.myAccounts(hash)
            await asOwner(db, [
              [
                `update account_member set account_role = 'member'
                  where account_id = $1 and user_id = $2`,
                [own.accountId, own.user.id],
              ],
            ])
            return found
          },
        },
      },
    })
    const res = await postInstall(app, own.user, own.projectId, ['base'])
    expect(res.status).toBe(403)
    expect(await rowsOf(own.projectId)).toEqual(UNTOUCHED)
  })

  it("an installation shows nothing in the account's other projects", async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const other = await newProject(app, own.user, own.accountId, 'Öteki Proje')
    await installed(app, own, ['base'])
    expect(await rowsOf(other)).toEqual(UNTOUCHED)
    expect(await viewProject(app, own.user, other)).toMatchObject({
      project: { setupPending: true, packages: [], remainingInstalls: 5 },
      install: null,
    })
  })

  it("an owner's inactive membership: 201, and the membership is active with the roles", async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    await asOwner(harness().db, [
      ['update project_member set active = false where project_id = $1', [own.projectId]],
    ])
    expect((await rowsOf(own.projectId)).members).toEqual([
      expect.objectContaining({ active: false, role_keys: [] }),
    ])
    const res = await postInstall(app, own.user, own.projectId, ['base'])
    expect(res.status).toBe(201)
    const { members } = await rowsOf(own.projectId)
    expect(members).toEqual([expect.objectContaining({ user_id: own.user.id, active: true })])
    expect(members[0]?.role_keys).not.toEqual([])
  })

  it('an archived project: 409 for installing and undoing', async () => {
    const { app } = harness().app()
    const empty = await ownedProject(app)
    const full = await ownedProject(app)
    const installId = await installed(app, full, ['base'])
    await asOwner(harness().db, [
      [
        "update project set status = 'archived' where id = any($1::uuid[])",
        [[empty.projectId, full.projectId]],
      ],
    ])
    const before = await rowsOf(full.projectId)
    for (const res of [
      await postInstall(app, empty.user, empty.projectId, ['base']),
      await postRevert(app, full.user, full.projectId, installId),
    ]) {
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual(failure('project_archived'))
    }
    expect(await rowsOf(empty.projectId)).toEqual(UNTOUCHED)
    expect(await rowsOf(full.projectId)).toEqual(before)
    const view = await viewProject(app, full.user, full.projectId)
    expect(view.install).toMatchObject({ canRevert: false })
  })
})

// One person has one installation running in a server (install/routes.ts), so the two come to two
// servers: only the database keeps them apart.
describe('the same request again, and two at once', () => {
  it('two different ids at once: one 201, one 409, one version and one patch', async () => {
    const [app, second] = [harness().app().app, harness().app().app]
    for (let i = 0; i < 5; i += 1) {
      const own = await ownedProject(app)
      const answers = await Promise.all([
        postInstall(app, own.user, own.projectId, ['base']),
        postInstall(second, own.user, own.projectId, ['base', 'middle']),
      ])
      expect(answers.map((r) => r.status).toSorted()).toEqual([201, 409])
      const refused = answers.find((r) => r.status === 409)
      expect(await refused?.json()).toEqual(failure('already_installed'))
      const rows = await rowsOf(own.projectId)
      expect([rows.versions, rows.patches, rows.operations].map((r) => r.length)).toEqual([1, 1, 1])
    }
  })

  it('one id twice at once and again later: 201 and 200s with the same answer, one patch', async () => {
    const [app, second] = [harness().app().app, harness().app().app]
    const own = await ownedProject(app)
    const id = randomUUID()
    const send = (packages: readonly string[], to = app): Promise<Response> =>
      postInstall(to, own.user, own.projectId, packages, id)
    const [a, b] = await Promise.all([send(['base', 'middle']), send(['base', 'middle'], second)])
    expect([a.status, b.status].toSorted()).toEqual([200, 201])
    const first: unknown = await a.json()
    expect(await b.json()).toEqual(first)
    const later = await send(['middle', 'base'])
    expect(later.status).toBe(200)
    expect(await later.json()).toEqual(first)
    expect((await rowsOf(own.projectId)).patches).toHaveLength(1)
  })

  it('the same id for another set, by another owner or in another project is 409 conflict', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const id = await installed(app, own, ['base'])
    const colleague = await registerUser(app)
    await joinAccount(harness().db, own.accountId, colleague, 'owner')
    const elsewhere = await ownedProject(app)
    for (const res of [
      await postInstall(app, own.user, own.projectId, ['base', 'middle'], id),
      await postInstall(app, colleague, own.projectId, ['base'], id),
      await postInstall(app, elsewhere.user, elsewhere.projectId, ['base'], id),
    ]) {
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual(failure('conflict'))
    }
    expect(await rowsOf(elsewhere.projectId)).toEqual(UNTOUCHED)
  })

  it("the id of the project's own undo is 409 conflict", async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const revertId = await reverted(app, own, await installed(app, own, ['base']))
    const res = await postInstall(app, own.user, own.projectId, ['base'], revertId)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual(failure('conflict'))
  })

  it('the same id after the installation was undone is 409 install_reverted', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const id = await installed(app, own, ['base'])
    await reverted(app, own, id)
    const res = await postInstall(app, own.user, own.projectId, ['base'], id)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual(failure('install_reverted'))
    // Also while another installation is the current one.
    await installed(app, own, ['base'])
    const again = await postInstall(app, own.user, own.projectId, ['base'], id)
    expect(await again.json()).toEqual(failure('install_reverted'))
  })
})

describe('repeating the request that created the project', () => {
  it('answers whether the project is installed now, not that it never was', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const again = async (): Promise<unknown> => {
      const res = await postProject(app, own.user, own.accountId, {
        id: own.projectId,
        name: 'Kurulum Proje',
        code: null,
        timezone: 'Europe/Istanbul',
      })
      expect(res.status).toBe(200)
      return ((await res.json()) as { data: { project: { setupPending: boolean } } }).data.project
        .setupPending
    }
    expect(await again()).toBe(true)
    const installId = await installed(app, own, ['base'])
    expect(await again()).toBe(false)
    await reverted(app, own, installId)
    expect(await again()).toBe(true)
  })
})

describe('a race with an undo from another tab', () => {
  it.each([true, false])(
    'installed at the first look, undone before the lock; set in the cache: %s',
    async (cached) => {
      const plain = harness().app().app
      const own = await ownedProject(plain)
      const installId = await installed(plain, own, ['base'])
      const packages = testPackagesDeps()
      if (cached) packages.installs.resolve(['base'])
      const { projectStore } = harness()
      const { app } = harness().app({
        packages,
        projects: {
          store: {
            ...projectStore,
            myProjects: async (hash) => {
              const found = await projectStore.myProjects(hash)
              // The other tab's undo commits right after this request saw the project installed.
              await reverted(plain, own, installId)
              return found
            },
          },
        },
      })
      const res = await postInstall(app, own.user, own.projectId, ['base'])
      expect(res.status).toBe(cached ? 201 : 409)
      if (!cached) expect(await res.json()).toEqual(failure('state_changed'))
      expect((await rowsOf(own.projectId)).versions).toHaveLength(cached ? 2 : 1)
    },
  )
})

describe('all or nothing', () => {
  it('an error after the roles were given leaves no trace, and nothing is logged as done', async () => {
    const plain = harness().app().app
    const own = await ownedProject(plain)
    const log = captureLogger()
    let inside: unknown
    const { app } = harness().app({
      logger: log.logger,
      projects: {
        runScope: (request, fn) =>
          harness().runScope(request, async (tx, scope) => {
            inside = await fn(tx, scope)
            throw new Error('after the handler')
          }),
      },
    })
    const res = await postInstall(app, own.user, own.projectId, ['base'])
    expect(res.status).toBe(500)
    // The handler had finished: the roles were given and the answer was ready.
    expect(inside).toMatchObject({ ok: true, status: 201 })
    expect(await rowsOf(own.projectId)).toEqual(UNTOUCHED)

    const installId = await installed(plain, own, ['base'])
    const before = await rowsOf(own.projectId)
    expect((await postRevert(app, own.user, own.projectId, installId)).status).toBe(500)
    expect(inside).toMatchObject({ ok: true, status: 201 })
    expect(await rowsOf(own.projectId)).toEqual(before)
    expect(log.text()).not.toContain('package install')
  })
})

/** Scopes on their own one-connection pool with a short statement timeout. */
const impatient = (statementTimeoutMs: number): ScopeRunner => {
  const kysely = createKysely(harness().extraPool({ max: 1, statementTimeoutMs }))
  return (request, fn) => runInProjectScope(kysely, request, fn)
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

describe('the wait for the lock', () => {
  it('is cut by the statement timeout: 503, nothing written, and a retry goes through', async () => {
    const shown = await harness().pool.query<{ statement_timeout: string }>(
      'show statement_timeout',
    )
    expect(shown.rows[0]?.statement_timeout).toBe('5s')

    const own = await ownedProject(harness().app().app)
    const { app } = harness().app({ projects: { runScope: impatient(300) } })
    const id = randomUUID()
    await withClient(harness().db.owner, async (writer) => {
      // How every path that writes into a project begins (decision 0011 §4).
      await writer.query('begin')
      await writer.query('select 1 from project where id = $1 for share', [own.projectId])
      const start = performance.now()
      const res = await postInstall(app, own.user, own.projectId, ['base'], id)
      expect(performance.now() - start).toBeLessThan(3000)
      expect(res.status).toBe(503)
      expect(res.headers.get('retry-after')).toBe('1')
      expect(await res.json()).toEqual(failure('service_busy'))
      await writer.query('rollback')
    })
    expect(await rowsOf(own.projectId)).toEqual(UNTOUCHED)
    // The one connection is usable again, and the same request goes through.
    expect((await postInstall(app, own.user, own.projectId, ['base'], id)).status).toBe(201)
  })

  it('is counted as a whole: writers taking turns cannot stretch it', async () => {
    const plain = harness().app().app
    const own = await ownedProject(plain)
    const installId = await installed(plain, own, ['base'])
    const before = await rowsOf(own.projectId)
    const { app } = harness().app({ projects: { runScope: impatient(700) } })
    // Two writers hand the row to each other: the next one has its lock before the last one lets go,
    // so the row is never free, however slow the machine is.
    await withClient(harness().db.owner, (one) =>
      withClient(harness().db.owner, async (two) => {
        const take = async (client: pg.ClientBase): Promise<void> => {
          await client.query('begin')
          await client.query('select 1 from project where id = $1 for share', [own.projectId])
        }
        await take(one)
        const state = { writing: true }
        const turns = (async () => {
          let [holder, next] = [one, two]
          while (state.writing) {
            await sleep(100)
            await take(next)
            await holder.query('commit')
            ;[holder, next] = [next, holder]
          }
          await holder.query('commit')
        })()
        try {
          const start = performance.now()
          const res = await postRevert(app, own.user, own.projectId, installId)
          expect(performance.now() - start).toBeLessThan(3000)
          expect(res.status).toBe(503)
          expect(await rowsOf(own.projectId)).toEqual(before)
        } finally {
          state.writing = false
          await turns
        }
      }),
    )
    expect((await postRevert(app, own.user, own.projectId, installId)).status).toBe(201)
  })
})

describe('how often a project can be installed', () => {
  it('five times: the fifth stays, and a sixth is refused even where it could be asked for', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    for (let left = INSTALL_LIMIT - 1; left > 0; left -= 1) {
      const id = await installed(app, own, ['base'])
      const view = await viewProject(app, own.user, own.projectId)
      expect(view.install).toMatchObject({ id, remainingInstalls: left, canRevert: true })
      await reverted(app, own, id)
    }
    const last = await installed(app, own, ['base'])
    const view = await viewProject(app, own.user, own.projectId)
    expect(view.project.remainingInstalls).toBe(0)
    expect(view.install).toMatchObject({ id: last, remainingInstalls: 0, canRevert: false })
    const res = await postRevert(app, own.user, own.projectId, last)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual(failure('revert_limit_reached'))
    expect((await viewProject(app, own.user, own.projectId)).project.setupPending).toBe(false)

    // Only the database owner can empty the project now.
    await asOwner(harness().db, [
      ['update project set current_definition_id = null where id = $1', [own.projectId]],
    ])
    const sixth = await postInstall(app, own.user, own.projectId, ['base'])
    expect(sixth.status).toBe(409)
    expect(await sixth.json()).toEqual(failure('install_limit_reached'))
    expect((await rowsOf(own.projectId)).versions).toHaveLength(INSTALL_LIMIT)
  })
})

describe('a body above 8 KiB', () => {
  it('is 413 and writes nothing', async () => {
    const { app } = harness().app()
    const own = await ownedProject(app)
    const res = await call(app, `/api/projects/${own.projectId}/install`, {
      body: { id: randomUUID(), packages: ['base'], pad: 'x'.repeat(9000) },
      cookie: own.user.cookie,
    })
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual(failure('payload_too_large'))
    expect(await rowsOf(own.projectId)).toEqual(UNTOUCHED)
  })
})
