// Deleting a project and opening it again through the HTTP API on a real, migrated scratch database,
// read by the page's own client (decision 0026). What each database function answers is in
// db/tests/project-delete.test.ts and project-deleted-paths.test.ts.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadCatalog } from '../packages/catalog.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call, captureLogger } from '../test-support/fakes.ts'
import { installed, ownedProject } from '../test-support/installs.ts'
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
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { ASKING_BODIES, PROJECT_BODIES } from '../test-support/project-bodies.ts'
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

  it('asked again, each answers the same and the log says nothing', async () => {
    const place = await peopledProject(app)
    const { accountId, projectId } = place
    const name = await nameOf(place)
    const until = await remove(place)
    let from = log.lines.length
    const again = await dataOf(place.page.deleteProject(accountId, projectId, name))
    expect(again.restoreUntil).toBe(until)
    expect(log.lines.slice(from)).toEqual([])
    await dataOf(place.page.restoreProject(accountId, projectId))
    from = log.lines.length
    const open = await dataOf(place.page.restoreProject(accountId, projectId))
    expect(open).toEqual({ codeDropped: false })
    expect(log.lines.slice(from)).toEqual([])
  })
})

/** What a route with a `:name` in it is asked with: something that is there in the open project. */
interface Sample {
  /** Who asks. */
  readonly person: string
  readonly weldId: string
  readonly operationId: string
  /** An upload that wrote nothing yet. */
  readonly runId: string
  /** Of the definition in force. */
  readonly versionId: string
}

/** By the route's path after the project. A new one with a `:name` in it is added here. */
const ROUTE_EXAMPLES: Readonly<Record<string, (sample: Sample) => string>> = {
  '/views/:viewId': () => '/views/weld_log_grid',
  '/views/:viewId/arrangement': () => '/views/weld_log_grid/arrangement',
  '/views/:viewId/design': ({ person }) => `/views/weld_log_grid/design?person=${person}`,
  '/views/:viewId/columns': () => '/views/weld_log_grid/columns',
  '/views/:viewId/columns/:field': ({ person, versionId }) =>
    `/views/weld_log_grid/columns/weld_no?person=${person}&baseVersionId=${versionId}`,
  '/views/:viewId/new-columns': ({ person }) => `/views/weld_log_grid/new-columns?person=${person}`,
  '/views/:viewId/columns/many': () => '/views/weld_log_grid/columns/many',
  '/views/:viewId/columns/archive-many': () => '/views/weld_log_grid/columns/archive-many',
  '/views/:viewId/columns/rename': () => '/views/weld_log_grid/columns/rename',
  '/views/:viewId/columns/archive': () => '/views/weld_log_grid/columns/archive',
  '/views/:viewId/archived-columns': ({ person }) =>
    `/views/weld_log_grid/archived-columns?person=${person}`,
  '/views/:viewId/columns/restore': () => '/views/weld_log_grid/columns/restore',
  '/views/:viewId/columns/options': () => '/views/weld_log_grid/columns/options',
  '/views/:viewId/columns/places': () => '/views/weld_log_grid/columns/places',
  '/views/:viewId/groups/:group/fields': () => '/views/weld_log_grid/groups/sides/fields',
  '/views/:viewId/layout': () => '/views/weld_log_grid/layout',
  '/views/:viewId/columns/revert': () => '/views/weld_log_grid/columns/revert',
  '/cards/:type': () => '/cards/weld',
  '/cards/:type/design': ({ person }) => `/cards/weld/design?person=${person}`,
  '/cards/:type/layout': () => '/cards/weld/layout',
  '/cards/:type/layout/revert': () => '/cards/weld/layout/revert',
  '/imports/:runId': ({ runId }) => `/imports/${runId}`,
  '/imports/:runId/parties': ({ runId }) => `/imports/${runId}/parties`,
  '/imports/:runId/stop': ({ runId }) => `/imports/${runId}/stop`,
  '/imports/:runId/chunks/:part': ({ runId }) => `/imports/${runId}/chunks/1`,
  '/imports/:runId/undo/check': ({ runId }) => `/imports/${runId}/undo/check`,
  '/imports/:runId/undo': ({ runId }) => `/imports/${runId}/undo`,
  '/records/:type/texts': () => '/records/weld/texts',
  '/records/:type/texts/bind/check': () => '/records/weld/texts/bind/check',
  '/records/:type/texts/bind': () => '/records/weld/texts/bind',
  '/records/:type/proposals/list': () => '/records/weld/proposals/list',
  '/records/:type/proposals/count': () => '/records/weld/proposals/count',
  '/records/:type/proposals/groups': () => '/records/weld/proposals/groups',
  '/records/:type/proposals/accept': () => '/records/weld/proposals/accept',
  '/records/:type/proposals/reject': () => '/records/weld/proposals/reject',
  '/records/:type/proposals/withdraw': () => '/records/weld/proposals/withdraw',
  '/records/:type/:id': ({ weldId }) => `/records/weld/${weldId}`,
  '/records/:type/:id/linked': ({ weldId }) => `/records/weld/${weldId}/linked`,
  '/records/:type/query': () => '/records/weld/query',
  '/records/:type/import/compare': () => '/records/weld/import/compare',
  '/records/:type/import/opens': () => '/records/weld/import/opens',
  '/records/:type/import/mappings': () => '/records/weld/import/mappings',
  '/records/:type/import/mappings/:mappingId': ({ runId }) =>
    `/records/weld/import/mappings/${runId}`,
  '/records/:type/count': () => '/records/weld/count',
  '/records/:type/export': () => '/records/weld/export',
  '/records/:type/export/rows': () => '/records/weld/export/rows',
  '/records/:type/export/open': () => '/records/weld/export/open',
  '/records/:type/options': () => '/records/weld/options',
  '/records/:type/create': () => '/records/weld/create',
  '/records/:type/batch': () => '/records/weld/batch',
  '/records/:type/:id/update': ({ weldId }) => `/records/weld/${weldId}/update`,
  '/records/:type/:id/doubt': ({ weldId }) => `/records/weld/${weldId}/doubt`,
  '/records/:type/:id/delete': ({ weldId }) => `/records/weld/${weldId}/delete`,
  '/records/:type/:id/restore': ({ weldId }) => `/records/weld/${weldId}/restore`,
  '/records/:type/:id/history': ({ weldId }) => `/records/weld/${weldId}/history`,
  '/operations/:operationId/revert': ({ operationId }) => `/operations/${operationId}/revert`,
  '/fills/:table': () => '/fills/ndt_rule',
  '/fills/:table/apply': () => '/fills/ndt_rule/apply',
}

function exampleOf(path: string, sample: Sample): string {
  if (!path.includes(':')) return path
  const example = ROUTE_EXAMPLES[path]
  if (example === undefined) throw new Error(`no example for ${path}: add it to ROUTE_EXAMPLES`)
  return example(sample)
}

/** A project of the repository's own packages with one weld in it, so that each route has something. */
async function projectWithAWeld(real: Hono): Promise<{ place: Place; sample: Sample }> {
  const own = await ownedProject(real)
  await installed(real, own, ['core', 'welding', 'piping'])
  const [weldId, operationId, runId] = [randomUUID(), randomUUID(), randomUUID()]
  await asOwner(harness().db, [
    [
      `insert into record (id, account_id, project_id, type, key, data,
                           definition_version_id, created_by, updated_by)
       select $1, account_id, id, 'weld', 'W01', '{}', current_definition_id, $3, $3
         from project where id = $2`,
      [weldId, own.projectId, own.user.id],
    ],
    [
      `insert into operation (id, account_id, project_id, kind, actor_id, created_by, definition_version_id)
       select $1, account_id, id, 'edit', $3, $3, current_definition_id from project where id = $2`,
      [operationId, own.projectId, own.user.id],
    ],
    [
      `insert into import_run (id, account_id, project_id, record_type, import_id, file_name,
                               file_hash, file_rows, status, definition_version_id, created_by)
       select $1, account_id, id, 'weld', 'weld_log_import', 'sample.xlsx', repeat('a', 64), 1,
              'writing', current_definition_id, $3 from project where id = $2`,
      [runId, own.projectId, own.user.id],
    ],
  ])
  const [version] = await query<{ id: string }>(
    harness().db,
    'select current_definition_id as id from project where id = $1',
    [own.projectId],
  )
  const sample = { person: own.user.id, weldId, operationId, runId, versionId: version?.id ?? '' }
  return { place: { ...own, page: personOf(real, own.user).page }, sample }
}

describe('every route inside a deleted project', () => {
  it('answers as if the project never was, to its owner too', async () => {
    const real = harness().app({ packages: packagesDeps(loadCatalog()) }).app
    const { place, sample } = await projectWithAWeld(real)
    const routes = real.routes
      .filter(({ path, method }) => path.startsWith(PROJECT_ROUTE_PREFIX) && method !== 'ALL')
      .map(({ method, path }) => ({ method, path: path.slice(PROJECT_ROUTE_PREFIX.length) }))
    const unique = [...new Map(routes.map((r) => [`${r.method} ${r.path}`, r])).values()]
    const writing = unique.filter(({ method }) => method !== 'GET').map(({ path }) => path)
    // These bodies name the person who sends them.
    const opening = { requestId: randomUUID(), person: place.user.id }
    const newRecord = { id: randomUUID(), values: { weld_no: 'W02' } }
    const openingBodies = {
      '/records/:type/create': { ...opening, ...newRecord },
      '/records/:type/batch': { ...opening, items: [{ op: 'create', ...newRecord }] },
      '/records/:type/texts/bind/check': { path: 'wps', text: 'X-09', party: null },
      '/records/:type/texts/bind': {
        ...{ ...opening, path: 'wps', text: 'X-09', party: null },
        ...{ target: { id: randomUUID(), version: 1 }, items: [{ id: randomUUID(), version: 1 }] },
      },
      '/records/:type/proposals/list': {},
      '/records/:type/proposals/accept': {
        ...{ requestId: randomUUID(), person: place.user.id, ids: [randomUUID()] },
      },
      '/records/:type/proposals/reject': { person: place.user.id, ids: [randomUUID()] },
      '/records/:type/proposals/withdraw': { person: place.user.id, ids: [randomUUID()] },
      '/views/:viewId/arrangement': {
        person: place.user.id,
        arrangement: { hidden: [], order: [], open: [], dense: true },
      },
      '/records/:type/:id/update': { ...opening, version: 1, changes: { weld_no: 'W03' } },
      '/records/:type/:id/doubt': {
        ...{ ...opening, version: 1 },
        ...{ rule: '$ahead', path: 'weld_date', approved: true },
      },
      '/records/:type/:id/delete': { ...opening, version: 1 },
      '/records/:type/:id/restore': opening,
      '/operations/:operationId/revert': opening,
      '/fills/:table/apply': { ...opening, seen: 'a'.repeat(64) },
      '/imports/:runId': {
        ...{ person: place.user.id, type: 'weld', importId: 'weld_log_import', mappingId: null },
        ...{ fileName: 'sample.xlsx', fileHash: 'a'.repeat(64), fileRows: 1 },
      },
      '/records/:type/import/mappings/:mappingId': {
        ...{ person: place.user.id, name: 'sample.xlsx', sheetName: null, version: null },
        headerHash: 'a'.repeat(64),
        document: { form: 1, header_rows: 1, columns: [], values: [], answers: [], fixes: [] },
      },
      '/imports/:runId/stop': { person: place.user.id },
      '/imports/:runId/chunks/:part': { person: place.user.id, planned: 0, rows: [], last: true },
      '/imports/:runId/undo/check': { person: place.user.id, before: null },
      '/imports/:runId/undo': { person: place.user.id, part: 0 },
    }
    expect(writing.toSorted()).toEqual(
      Object.keys({ ...PROJECT_BODIES, ...ASKING_BODIES, ...openingBodies }).toSorted(),
    )
    expect(unique.length).toBeGreaterThan(writing.length)
    const paths = unique.map(({ path }) => path)
    expect(Object.keys(ROUTE_EXAMPLES).filter((path) => !paths.includes(path))).toEqual([])

    // The one body that names something of the catalog: the made-up package of the others is not in it.
    const bodies = {
      ...PROJECT_BODIES,
      ...ASKING_BODIES,
      ...openingBodies,
      '/install': { ...PROJECT_BODIES['/install'], packages: ['core'] },
      ...Object.fromEntries(
        [
          ...['columns', 'columns/rename', 'columns/archive', 'columns/restore'],
          ...['columns/many', 'columns/archive-many'],
          ...[
            'columns/options',
            'columns/places',
            'columns/revert',
            'layout',
            'groups/:group/fields',
          ],
        ]
          .map((end) => `/views/:viewId/${end}`)
          .concat('/cards/:type/layout', '/cards/:type/layout/revert')
          .concat('/imports/:runId/parties')
          .map((path) => [path, { ...PROJECT_BODIES[path], person: place.user.id }]),
      ),
    }
    const ask = async (route: (typeof unique)[number], id: string): Promise<unknown> => {
      const body = bodies[route.path as keyof typeof bodies]
      const res = await call(real, `/api/projects/${id}${exampleOf(route.path, sample)}`, {
        method: route.method,
        cookie: place.user.cookie,
        ...(route.method === 'GET' ? {} : { body }),
      })
      return [res.status, await res.json()]
    }
    const missing = randomUUID()
    // Open, not one of them is a 404: the bodies get as far as the project.
    const reading = unique.filter(({ method, path }) => method === 'GET' || path in ASKING_BODIES)
    for (const route of reading) {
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

// Opened by the database function here: the route that opens one is part S-4b.
describe('a demo project', () => {
  it('is not deleted with its name, takes no invitation and is not opened again', async () => {
    const own = await peopledProject(app)
    const demo = randomUUID()
    const name = 'Deneme Projesi'
    await asOwner(harness().db, [
      [
        `insert into project (id, account_id, name, timezone, created_by, demo_sample)
         values ($1, $2, $3, 'Europe/Istanbul', $4, 'sample_log.1')`,
        [demo, own.accountId, name, own.user.id],
      ],
    ])
    const { page, accountId } = own
    const refused = { ok: false, error: { code: 'demo_project' } }
    expect(await page.deleteProject(accountId, demo, name)).toMatchObject(refused)
    const invitation = {
      id: randomUUID(),
      email: 'davetli@example.com',
      roleKeys: ['sample_viewer'],
      partyId: randomUUID(),
    }
    expect(await page.invite(demo, invitation)).toMatchObject(refused)
    expect((await listed(own)).open.toSorted()).toEqual([own.projectId, demo].toSorted())

    await asOwner(harness().db, [
      ['update project set deleted_at = now(), deleted_by = created_by where id = $1', [demo]],
    ])
    expect(await page.deleteProject(accountId, demo, name)).toMatchObject(refused)
    expect(await page.restoreProject(accountId, demo)).toMatchObject({
      ok: false,
      error: { code: 'project_restore_expired' },
    })
    expect(await listed(own)).toEqual({ open: [own.projectId], deleted: [] })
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
