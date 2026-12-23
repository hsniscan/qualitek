// Deleting a project and opening it again through the HTTP API on a real, migrated scratch database,
// read by the page's own client (decision 0026). What each database function answers is in
// db/tests/project-delete.test.ts and project-deleted-paths.test.ts.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, captureLogger } from '../test-support/fakes.ts'
import {
  dataOf,
  emailOf,
  inviteTo,
  memberIdOf,
  newMember,
  newParty,
  peopledProject,
  peoplePackages,
  personOf,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { PROJECT_BODIES } from '../test-support/project-bodies.ts'
import { asOwner, newProject, postProject, registerUser } from '../test-support/projects.ts'
import { PROJECT_ROUTE_PREFIX } from './project-route.ts'

let h: DbHarness | undefined
let app: Hono
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
const log = captureLogger()

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: peoplePackages(), logger: log.logger }).app
})

afterAll(async () => {
  await h?.close()
})

const nameOf = async (place: Place): Promise<string> =>
  (await dataOf(place.page.project(place.projectId))).project.name

async function remove(place: Place): Promise<string> {
  const { accountId, projectId } = place
  const name = await nameOf(place)
  return (await dataOf(place.page.deleteProject(accountId, projectId, name))).restoreUntil
}

/** The ids of the projects a person can open, and of the deleted ones they are told about. */
async function listed({ page }: Pick<Person, 'page'>): Promise<{
  readonly open: readonly string[]
  readonly deleted: readonly string[]
}> {
  const { accounts, deletedProjects } = await dataOf(page.list())
  return {
    open: accounts.flatMap(({ projects }) => projects.map(({ id }) => id)),
    deleted: deletedProjects.map(({ id }) => id),
  }
}

describe('a project is deleted and opened again', () => {
  it('for its owner, a subcontractor in it and somebody who had left', async () => {
    const place = await peopledProject(app)
    const { accountId, projectId } = place
    const partyId = await newParty(place)
    const { db } = harness()
    const worker = await newMember(app, db, place, { partyId })
    const left = await newMember(app, db, place, { partyId })
    await dataOf(place.page.deactivateMember(projectId, await memberIdOf(place, left.user)))
    const before = await dataOf(worker.page.project(projectId))

    const until = await remove(place)
    expect(await listed(place)).toEqual({ open: [], deleted: [projectId] })
    expect(await listed(worker)).toEqual({ open: [], deleted: [projectId] })
    expect(await listed(left)).toEqual({ open: [], deleted: [] })
    // The only project they had: no account is left in their list, and the note names it.
    const theirs = await dataOf(worker.page.list())
    expect(theirs.accounts).toEqual([])
    expect(theirs.deletedProjects).toEqual([
      {
        id: projectId,
        accountId,
        accountName: before.project.accountName,
        name: before.project.name,
        code: before.project.code,
        timezone: before.project.timezone,
        restoreUntil: until,
        canRestore: false,
      },
    ])
    const own = await dataOf(place.page.list())
    expect(own.deletedProjects).toMatchObject([{ canRestore: true, restoreUntil: until }])

    const refused = await worker.page.restoreProject(accountId, projectId)
    expect(refused).toMatchObject({ ok: false, error: { code: 'not_found' } })
    expect(await dataOf(place.page.restoreProject(accountId, projectId))).toEqual({
      codeDropped: false,
    })
    expect(await listed(worker)).toEqual({ open: [projectId], deleted: [] })
    expect(await dataOf(worker.page.project(projectId))).toEqual(before)
  })

  it('not with another name, and not by somebody who is no owner', async () => {
    const place = await peopledProject(app)
    const { accountId, projectId } = place
    const worker = await newMember(app, harness().db, place, { partyId: await newParty(place) })
    const name = await nameOf(place)
    const wrong = await place.page.deleteProject(accountId, projectId, `${name} 2`)
    expect(wrong).toMatchObject({ ok: false, error: { code: 'name_mismatch' } })
    const theirs = await worker.page.deleteProject(accountId, projectId, name)
    expect(theirs).toMatchObject({ ok: false, error: { code: 'not_found' } })
    expect(await listed(worker)).toEqual({ open: [projectId], deleted: [] })
  })

  it('the log says who did both, by ids only', async () => {
    const place = await peopledProject(app)
    const { accountId, projectId, user } = place
    const name = await nameOf(place)
    const from = log.lines.length
    await remove(place)
    await dataOf(place.page.restoreProject(accountId, projectId))
    const lines = log.lines.slice(from)
    const ids = { userId: user.id, accountId, projectId }
    expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
      expect.objectContaining({ message: 'project deleted', ...ids }),
      expect.objectContaining({ message: 'project restored', ...ids }),
    ])
    expect(lines.join()).not.toContain(name)
  })
})

describe('every route inside a deleted project', () => {
  it('answers as if the project never was, to its owner too', async () => {
    const place = await peopledProject(app)
    const routes = app.routes
      .filter(({ path, method }) => path.startsWith(PROJECT_ROUTE_PREFIX) && method !== 'ALL')
      .map(({ method, path }) => ({ method, path: path.slice(PROJECT_ROUTE_PREFIX.length) }))
    const unique = [...new Map(routes.map((r) => [`${r.method} ${r.path}`, r])).values()]
    const writing = unique.filter(({ method }) => method !== 'GET').map(({ path }) => path)
    expect(writing.toSorted()).toEqual(Object.keys(PROJECT_BODIES).toSorted())
    expect(unique.length).toBeGreaterThan(writing.length)

    const ask = async (route: (typeof unique)[number], id: string): Promise<unknown> => {
      const body = PROJECT_BODIES[route.path]
      const res = await call(app, `/api/projects/${id}${route.path}`, {
        method: route.method,
        cookie: place.user.cookie,
        ...(route.method === 'GET' ? {} : { body }),
      })
      return [res.status, await res.json()]
    }
    const missing = randomUUID()
    // Open, not one of them is a 404: the bodies get as far as the project.
    for (const route of unique.filter(({ method }) => method === 'GET')) {
      expect(await ask(route, place.projectId), route.path).toMatchObject([200, { success: true }])
    }
    await remove(place)
    for (const route of unique) {
      const answer = await ask(route, place.projectId)
      expect(answer, route.path).toMatchObject([404, { error: { code: 'not_found' } }])
      expect(answer, route.path).toEqual(await ask(route, missing))
    }
  })
})

describe('around a deleted project', () => {
  it('its invitation waits, and works once it is open again', async () => {
    const place = await peopledProject(app)
    const guest = await registerUser(app)
    const email = await emailOf(harness().db, guest)
    const { key } = await inviteTo(place, await newParty(place), { email })
    await remove(place)
    const { page } = personOf(app, guest)
    expect(await dataOf(page.preview(key))).toMatchObject({ state: 'unavailable' })
    const refused = await page.accept(key)
    expect(refused).toMatchObject({ ok: false, error: { code: 'invitation_unavailable' } })
    await dataOf(place.page.restoreProject(place.accountId, place.projectId))
    expect((await page.accept(key)).ok).toBe(true)
  })

  it('the owner sees it, marked, with the people of the account', async () => {
    const place = await peopledProject(app)
    const { user: worker } = await newMember(app, harness().db, place, {
      partyId: await newParty(place),
    })
    await remove(place)
    const { people } = await dataOf(place.page.accountPeople(place.accountId))
    expect(people.find(({ userId }) => userId === worker.id)).toMatchObject({
      active: false,
      projects: [{ id: place.projectId, active: true, deleted: true }],
    })
    const removed = await dataOf(place.page.removePerson(place.accountId, worker.id))
    expect(removed.projects).toBe(1)
  })

  it('too many deleted lately: the page is told after how long there is room', async () => {
    const { db } = harness()
    const place = await peopledProject(app)
    const { accountId, user } = place
    await asOwner(db, [
      [
        `insert into project (account_id, name, created_by, deleted_at, deleted_by)
         select $1, 'Eski Proje', $2, now() - interval '700 hours', $2
           from generate_series(1, 20)`,
        [accountId, user.id],
      ],
    ])
    const body = { id: randomUUID(), name: 'Yeni Proje', code: null, timezone: 'UTC' }
    const res = await postProject(app, user, accountId, body)
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({
      error: { code: 'trash_full', details: { retryAfterSeconds: expect.any(Number) as number } },
    })
    expect(Number(res.headers.get('retry-after'))).toBeLessThanOrEqual(20 * 3600)
    // One of them opened again makes room.
    const [first] = (await dataOf(place.page.list())).deletedProjects
    await dataOf(place.page.restoreProject(accountId, first?.id ?? ''))
    await newProject(app, user, accountId, 'Yeni Proje')
  })
})
