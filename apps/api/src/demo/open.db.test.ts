// Opening a demo project over HTTP and filling it (decision 0026 §5, S-4b), with the ready packages on a real database.
import { randomUUID } from 'node:crypto'
import { withClient } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tokenHashFromCookie } from '../auth/session-token.ts'
import { packagesDeps } from '../packages/setup.ts'
import { createAccessReader } from '../projects/access/access-reader.ts'
import { ChangesBusyError, createChangeSlots, type ChangeSlots } from '../projects/change-slots.ts'
import type { StoredProject } from '../projects/project-store.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import {
  catalog,
  countsOf,
  newOwner,
  postDemo,
  smallSample,
  watched,
  wholeSample,
  type Counts,
  type Owner,
  type Watched,
} from '../test-support/demo-projects.ts'
import { call, captureLogger, silentLogger } from '../test-support/fakes.ts'
import { BATCH_SLOTS } from '../records/write-routes.ts'
import { installed, joinAccount } from '../test-support/installs.ts'
import type { PartyKind } from '../people/views.ts'
import { dataOf, personOf, query } from '../test-support/people-db.ts'
import { asOwner, listProjects, newProject, registerUser } from '../test-support/projects.ts'
import { designer } from '../test-support/table-projects.ts'
import { untilWaiting } from '../test-support/waiting.ts'
import { fillSteps, runStep, type FillDeps } from './fill.ts'
import { idInProject, sampleRecords, type Sample } from './sample.ts'

const PACKAGES = ['core', 'welding', 'piping'] as const
const small = smallSample()
/** open, install, parties, three parts of records, ready */
const STEPS = 7

let h: DbHarness
let app: Hono
const packages = packagesDeps(catalog)
const allBatches = createChangeSlots(BATCH_SLOTS)

/** Another server on the same database. */
const server = (
  { store, runScope }: Partial<Watched> = {},
  sample: Sample = small,
  logger = silentLogger,
  batchPlaces: ChangeSlots = createChangeSlots(BATCH_SLOTS),
): Hono =>
  h.app({
    packages,
    logger,
    projects: {
      store: store ?? h.projectStore,
      runScope: runScope ?? h.runScope,
      sample,
      batchPlaces,
    },
  }).app

beforeAll(async () => {
  h = await createDbHarness()
  app = server()
})
afterAll(async () => {
  await h.close()
})

const own = (): Watched => ({ store: h.projectStore, runScope: h.runScope })

const markOf = async (id: string): Promise<{ ready: boolean; deleted: boolean } | undefined> =>
  (
    await query<{ ready: boolean; deleted: boolean }>(
      h.db,
      'select demo_ready_at is not null as ready, deleted_at is not null as deleted from project where id = $1',
      [id],
    )
  )[0]

/** Opens one that is cut off once that transaction has committed. */
async function cutAfter(owner: Owner, step: number): Promise<string> {
  const id = randomUUID()
  const cut = watched(own(), {
    after: (at) => (at === step ? Promise.reject(new Error('cut')) : Promise.resolve()),
  })
  expect(await postDemo(server(cut), owner, id)).toMatchObject({ status: 500 })
  return id
}

const listed = async (owner: Owner): Promise<object | undefined> =>
  (await listProjects(app, owner.user)).find(({ id }) => id === owner.accountId)

describe('nothing is written into an ordinary project', () => {
  /** Without packages and with them: what a step cannot do in the first it could do in the second. */
  async function ordinary(): Promise<readonly { owner: Owner; project: StoredProject }[]> {
    const owner = await newOwner(app)
    const bare = await newProject(app, owner.user, owner.accountId, 'Olağan Bir')
    const full = await newProject(app, owner.user, owner.accountId, 'Olağan İki')
    await installed(app, { ...owner, projectId: full }, PACKAGES)
    const { accountId } = owner
    const rest = { accountId, name: 'Olağan', code: null, status: 'active' } as const
    return [bare, full].map((id) => ({
      owner,
      project: { id, ...rest, timezone: 'Europe/Istanbul', createdAt: new Date() },
    }))
  }

  it('by any step, whoever calls it', async () => {
    const { logger, text } = captureLogger()
    const reader = createAccessReader({ logger })
    const deps: FillDeps = { ...own(), reader, packages, logger, allBatches }
    for (const { owner, project } of await ordinary()) {
      const { id: userId, cookie } = owner.user
      const tokenHash = tokenHashFromCookie(cookie.split('=')[1])
      if (tokenHash === null) throw new Error('no session')
      const filling = { tokenHash, userId, sample: small, project }
      const before = await countsOf(h.db, project.id)
      const steps = fillSteps(deps, filling)
      expect(steps.map(({ name }) => name)).toEqual([
        ...['install', 'parties', 'records 0', 'records 1', 'records 2'],
      ])
      for (const step of steps) {
        await expect(runStep(deps, filling, step)).rejects.toThrow('stopped')
        expect(await countsOf(h.db, project.id), step.name).toEqual(before)
      }
    }
    // the reason is the mark, for every one of them, and not something the step ran into
    expect(text().match(/not_a_demo_project/g)).toHaveLength(2 * 5)
  })

  it('when the database function says "replayed" of it by mistake', async () => {
    for (const { owner, project } of await ordinary()) {
      const broken = {
        ...h.projectStore,
        openDemo: () =>
          Promise.resolve({
            ...({ outcome: 'replayed', demoReady: false, replaced: false } as const),
            project,
          }),
      }
      const before = await countsOf(h.db, project.id)
      const answer = await postDemo(server({ store: broken }), owner, project.id)
      expect(answer).toMatchObject({ status: 500, code: 'internal_error' })
      expect(await countsOf(h.db, project.id)).toEqual(before)
      expect(await markOf(project.id)).toEqual({ ready: false, deleted: false })
    }
  })

  it('when its id is sent as the new or the old one', async () => {
    const [first] = await ordinary()
    if (first === undefined) throw new Error('no project')
    const { owner, project } = first
    const before = await countsOf(h.db, project.id)
    expect(await postDemo(app, owner, project.id)).toMatchObject({ status: 409, code: 'conflict' })
    const asOld = await postDemo(app, owner, randomUUID(), project.id)
    expect(asOld).toMatchObject({ status: 404, code: 'not_found' })
    const path = `/api/accounts/${project.accountId}/demo/${project.id}/delete`
    const res = await call(app, path, { body: {}, cookie: owner.user.cookie })
    expect(res.status).toBe(404)
    expect(await countsOf(h.db, project.id)).toEqual(before)
    expect(await markOf(project.id)).toEqual({ ready: false, deleted: false })
  })
})

describe('a filling that is cut off', () => {
  let whole: Counts
  beforeAll(async () => {
    const owner = await newOwner(app)
    const opened = await postDemo(app, owner)
    expect(opened).toMatchObject({ status: 201, project: { isDemo: true, demoReady: true } })
    whole = await countsOf(h.db, opened.project.id)
    expect(whole).toMatchObject({ record: 1000, party: 4, definition_version: 1 })
    expect(whole['record_link']).toBeGreaterThan(1000)
  })

  /** Whether the project is ready when the filling is cut off there. */
  const cuts = Array.from({ length: STEPS }, (_, at) => at + 1)

  it.each([
    ...cuts.map((step) => ['after', step] as const),
    // the first and the last are no scopes: their functions commit or do not
    ...cuts.slice(1, -1).map((step) => ['inside', step] as const),
  ])('%s transaction %i is finished by the same request', async (where, step) => {
    const owner = await newOwner(app)
    const id = randomUUID()
    const cut = (at: number): void => {
      if (at === step) throw new Error('cut')
    }
    const wrapped = watched(own(), {
      ...(where === 'inside' ? { inside: cut } : {}),
      after: (at) => {
        if (where === 'after') cut(at)
        return Promise.resolve()
      },
    })
    expect(await postDemo(server(wrapped), owner, id)).toMatchObject({ status: 500 })
    const [ready, last] = [where === 'after' && step === STEPS, await countsOf(h.db, id)]
    expect(await markOf(id)).toEqual({ ready, deleted: false })
    expect(await listed(owner)).toMatchObject({
      ...{ canOpenDemo: false, canCreateProject: true },
      projects: [{ id, isDemo: true, demoReady: ready }],
    })
    if (step < STEPS - 1) expect(last).not.toEqual(whole)

    expect(await postDemo(server(), owner, id)).toMatchObject({
      ...{ status: 200, project: { id, demoReady: true, setupPending: false } },
    })
    expect(await countsOf(h.db, id)).toEqual(whole)
  })

  it('is written once when the request comes twice at the same time', async () => {
    const id = randomUUID()
    const owner = await newOwner(app)
    // two servers: in one of them the second waits for the first
    const answers = await Promise.all([
      ...[postDemo(server(), owner, id), postDemo(server(), owner, id)],
      ...[postDemo(app, owner, id), postDemo(app, owner, id)],
    ])
    expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 200, 200, 201])
    expect(answers.every(({ project }) => project.id === id && project.demoReady)).toBe(true)
    expect(await countsOf(h.db, id)).toEqual(whole)
  })
})

describe('what does not become a ready project', () => {
  it('one whose sample has a record the project refuses, however often it is asked for', async () => {
    const owner = await newOwner(app)
    const id = randomUUID()
    const { logger, text } = captureLogger()
    const records = small.records.map((record, at) =>
      at === 900 ? { ...record, values: { ...record.values, no_such_field: 1 } } : record,
    )
    const broken = server({}, { ...small, records }, logger)
    for (let time = 0; time < 2; time += 1) {
      expect(await postDemo(broken, owner, id)).toMatchObject({ status: 500 })
      expect(await markOf(id)).toEqual({ ready: false, deleted: false })
      // the two parts before it stay, and nothing of its own part
      expect(await countsOf(h.db, id)).toMatchObject({ record: 800 })
    }
    expect(text()).toContain('records_refused')
  })

  it('one of which a part was written with other records under the same request', async () => {
    const owner = await newOwner(app)
    const id = randomUUID()
    const cut = watched(own(), {
      after: (step) => (step === 4 ? Promise.reject(new Error('cut')) : Promise.resolve()),
    })
    await postDemo(server(cut), owner, id)
    const { logger, text } = captureLogger()
    // the same version by its mark; the last record of the first part has another name, and nothing points to it
    const records = small.records.map((record, at) =>
      at === 399 ? { ...record, name: 'made up' } : record,
    )
    const other = server({}, { ...small, records: records.slice(0, 400) }, logger)
    expect(await postDemo(other, owner, id)).toMatchObject({ status: 500 })
    expect(text()).toContain('records_missing')
    expect(await markOf(id)).toEqual({ ready: false, deleted: false })
  })

  it('one that was begun with another version of the sample: nothing more is written', async () => {
    const owner = await newOwner(app)
    const id = randomUUID()
    const cut = watched(own(), {
      after: (step) => (step === 4 ? Promise.reject(new Error('cut')) : Promise.resolve()),
    })
    await postDemo(server(cut), owner, id)
    const before = await countsOf(h.db, id)
    const next = server({}, { ...small, mark: 'weld_log.2' })
    const again = await postDemo(next, owner, id)
    expect(again).toMatchObject({ status: 409, code: 'demo_sample_changed' })
    expect(await countsOf(h.db, id)).toEqual(before)
    expect(await markOf(id)).toEqual({ ready: false, deleted: false })
    // starting again is the way out
    const restarted = await postDemo(next, owner, randomUUID(), id)
    expect(restarted).toMatchObject({ status: 201, project: { demoReady: true } })
    expect(await markOf(id)).toEqual({ ready: false, deleted: true })
  })

  it('one that another owner starts again while it is filled', async () => {
    const owner = await newOwner(app)
    const second = await registerUser(app)
    await joinAccount(h.db, owner.accountId, second, 'owner')
    const [id, next] = [randomUUID(), randomUUID()]
    const { logger, text } = captureLogger()
    const [reached, goOn] = [Promise.withResolvers<undefined>(), Promise.withResolvers<undefined>()]
    const wrapped = watched(own(), {
      after: async (step) => {
        if (step !== 4) return
        reached.resolve(undefined)
        await goOn.promise
      },
    })
    const first = postDemo(server(wrapped, small, logger), owner, id)
    await reached.promise
    const restarted = await postDemo(server(), { ...owner, user: second }, next, id)
    expect(restarted).toMatchObject({ status: 201, project: { id: next, demoReady: true } })
    goOn.resolve(undefined)
    expect(await first).toMatchObject({ status: 409, code: 'conflict' })
    expect(text()).not.toContain('"error"')
    expect(await markOf(id)).toEqual({ ready: false, deleted: true })
    expect(await countsOf(h.db, id)).toMatchObject({ record: 400 })
  })
})

describe('what a step answers is heard', () => {
  it.each([
    ['setup_pending', 500, 'internal_error'],
    ['account_inactive', 409, 'account_inactive'],
  ] as const)('the last one, that it is not ready: %s', async (outcome, status, code) => {
    const owner = await newOwner(app)
    const id = randomUUID()
    const store = { ...h.projectStore, markDemoReady: () => Promise.resolve(outcome) }
    expect(await postDemo(server({ store }), owner, id)).toMatchObject({ status, code })
    expect(await markOf(id)).toEqual({ ready: false, deleted: false })
  })

  it('the installation, when somebody installed the packages by hand', async () => {
    const owner = await newOwner(app)
    const id = await cutAfter(owner, 1)
    await installed(app, { ...owner, projectId: id }, PACKAGES)
    const { logger, text } = captureLogger()
    const again = await postDemo(server({}, small, logger), owner, id)
    expect(again).toMatchObject({ status: 500, code: 'internal_error' })
    expect(text()).toContain('already_installed')
    expect(await countsOf(h.db, id)).toMatchObject({ party: 0, record: 0 })
    expect(await markOf(id)).toEqual({ ready: false, deleted: false })
  })

  it.each(['changed', 'added'] as const)(
    'the parties, when somebody %s one by hand: starting again is the way out',
    async (what) => {
      const owner = await newOwner(app)
      const [party] = small.parties
      if (party === undefined) throw new Error('no party')
      const { page } = personOf(app, owner.user)
      const id = await cutAfter(owner, what === 'changed' ? 3 : 2)
      if (what === 'changed') {
        const partyId = idInProject(id, `$party ${party.name}`)
        await dataOf(page.updateParty(id, { partyId, name: 'Yeni Ad', kind: party.kind }))
      } else await dataOf(page.addParty(id, { id: randomUUID(), ...party }))
      const { logger, text } = captureLogger()
      const before = await countsOf(h.db, id)
      const again = await postDemo(server({}, small, logger), owner, id)
      expect(again).toMatchObject({ status: 409, code: 'demo_sample_changed' })
      expect(text()).not.toContain('"error"')
      expect(await countsOf(h.db, id)).toEqual(before)
      expect(await markOf(id)).toEqual({ ready: false, deleted: false })
      const restarted = await postDemo(app, owner, randomUUID(), id)
      expect(restarted).toMatchObject({ status: 201, project: { demoReady: true } })
    },
  )

  it('a scope nobody gets into: the session ended, or the account was suspended', async () => {
    const ends: readonly (readonly [
      string,
      (owner: Owner) => readonly [string, unknown[]],
      object,
    ])[] = [
      [
        'session',
        ({ user }) => ['update app_session set revoked_at = now() where user_id = $1', [user.id]],
        { status: 401, code: 'not_authenticated' },
      ],
      [
        'account',
        ({ accountId }) => ["update account set status = 'suspended' where id = $1", [accountId]],
        { status: 409, code: 'account_inactive' },
      ],
    ]
    for (const [what, statement, answer] of ends) {
      const owner = await newOwner(app)
      const id = randomUUID()
      const wrapped = watched(own(), {
        after: async (step) => {
          if (step === 4) await asOwner(h.db, [statement(owner)])
        },
      })
      expect(await postDemo(server(wrapped), owner, id), what).toMatchObject(answer)
      expect(await countsOf(h.db, id), what).toMatchObject({ record: 400 })
      expect(await markOf(id), what).toEqual({ ready: false, deleted: false })
    }
  })
})

it('days are counted from the opening, however late the request is repeated', async () => {
  const owner = await newOwner(app)
  const id = await cutAfter(owner, 3)
  const openedAt = new Date(Date.now() - 40 * 86_400_000)
  await asOwner(h.db, [['update project set created_at = $2 where id = $1', [id, openedAt]]])
  expect(await postDemo(app, owner, id)).toMatchObject({
    status: 200,
    project: { demoReady: true },
  })
  const parties = new Map(
    small.parties.map(({ name }) => [name, idInProject(id, `$party ${name}`)]),
  )
  const at = { id, openedAt, timeZone: 'Europe/Istanbul', parties }
  const days = new Map(
    sampleRecords(small, at).flatMap(({ id: record, values }) =>
      Object.entries(values)
        .filter(([, value]) => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value))
        .map(([field, value]) => [`${record} ${field}`, value] as const),
    ),
  )
  const rows = await query<{ id: string; data: Record<string, unknown> }>(
    h.db,
    'select id, data from record where project_id = $1',
    [id],
  )
  const stored = new Map(
    rows.flatMap(({ id: record, data }) =>
      Object.entries(data).map(([field, value]) => [`${record} ${field}`, value] as const),
    ),
  )
  expect(days.size).toBeGreaterThan(100)
  expect(new Map([...days.keys()].map((key) => [key, stored.get(key)]))).toEqual(days)
})

describe('the places of whatever writes many records', () => {
  /** Lets `free` changes in, one after the other, and refuses the next. */
  function counted(free: number): { places: ChangeSlots; log: string[]; holder: () => boolean } {
    const slots = createChangeSlots(BATCH_SLOTS)
    const log: string[] = []
    let held = false
    const run: ChangeSlots['run'] = (of, change) => {
      if (log.length === free) return Promise.reject(new ChangesBusyError('refused by the test'))
      log.push(of.person)
      return slots.run(of, async () => {
        held = true
        try {
          return await change()
        } finally {
          held = false
        }
      })
    }
    return { places: { run }, log, holder: () => held }
  }

  it('a part of the records has one while it is written, and nothing else has', async () => {
    const owner = await newOwner(app)
    const { places, log, holder } = counted(100)
    const during: boolean[] = []
    const wrapped = watched(own(), { inside: () => during.push(holder()) })
    const opened = await postDemo(server(wrapped, small, silentLogger, places), owner)
    expect(opened).toMatchObject({ status: 201, project: { demoReady: true } })
    // install and parties, then the three parts
    expect(during).toEqual([false, false, true, true, true])
    expect(log).toEqual([owner.user.id, owner.user.id, owner.user.id])
  })

  it('none comes: 503, what was written stays, and the same request writes the rest', async () => {
    const owner = await newOwner(app)
    const id = randomUUID()
    const { places } = counted(1)
    const busy = server({}, small, silentLogger, places)
    expect(await postDemo(busy, owner, id)).toMatchObject({ status: 503, code: 'service_busy' })
    expect(await countsOf(h.db, id)).toMatchObject({ record: 400 })
    expect(await markOf(id)).toEqual({ ready: false, deleted: false })
    // they are the very places of the requests that write many
    const body = { requestId: randomUUID(), person: owner.user.id }
    const items = [{ op: 'create', id: randomUUID(), values: {} }]
    const path = `/api/projects/${id}/records/weld/batch`
    const batch = await call(busy, path, { body: { ...body, items }, cookie: owner.user.cookie })
    expect(batch.status).toBe(503)
    expect(await postDemo(server(), owner, id)).toMatchObject({
      ...{ status: 200, project: { demoReady: true } },
    })
    expect(await countsOf(h.db, id)).toMatchObject({ record: 1000 })
  })
})

describe('a demo project that is ready', () => {
  it('is answered as it is when the request comes late', async () => {
    const owner = await newOwner(app)
    const id = randomUUID()
    const opened = await postDemo(app, owner, id)
    expect(opened).toMatchObject({ status: 201, project: { code: 'DENEME' } })
    const [party] = await query<{ id: string; name: string; kind: PartyKind }>(
      h.db,
      'select id, name, kind from party where project_id = $1 order by name',
      [id],
    )
    if (party === undefined) throw new Error('no party')
    const change = { partyId: party.id, name: 'Adı Değişen Taraf', kind: party.kind }
    await dataOf(personOf(app, owner.user).page.updateParty(id, change))
    await designer(app, { projectId: id }, owner).add()
    const before = await countsOf(h.db, id)

    const late = await postDemo(server(), owner, id)
    expect(late).toMatchObject({ status: 200, project: { id, demoReady: true } })
    // begun before it was ready: the project says so to every step itself
    const stale = {
      ...h.projectStore,
      openDemo: async (args: Parameters<typeof h.projectStore.openDemo>[0]) => {
        const said = await h.projectStore.openDemo(args)
        return 'project' in said ? { ...said, demoReady: false } : said
      },
    }
    const behind = await postDemo(server({ store: stale }), owner, id)
    expect(behind).toMatchObject({ status: 200, project: { id, demoReady: true } })
    expect(await countsOf(h.db, id)).toEqual(before)
    // another tab goes to the one that is there
    const other = await postDemo(app, owner)
    expect(other).toMatchObject({ status: 200, project: { id, demoReady: true } })
  })

  it('is seen as ready by a step that waited while another server finished it', async () => {
    const owner = await newOwner(app)
    const id = randomUUID()
    const cut = watched(own(), {
      after: (step) => (step === 6 ? Promise.reject(new Error('cut')) : Promise.resolve()),
    })
    await postDemo(server(cut), owner, id)
    const [row] = await query<{ created_at: Date }>(
      h.db,
      'select created_at from project where id = $1',
      [id],
    )
    const project = {
      ...{ id, accountId: owner.accountId, timezone: 'Europe/Istanbul' },
      createdAt: row?.created_at ?? new Date(),
    }
    const tokenHash = tokenHashFromCookie(owner.user.cookie.split('=')[1])
    if (tokenHash === null) throw new Error('no session')
    const reader = createAccessReader({ logger: silentLogger })
    const deps: FillDeps = { ...own(), reader, packages, logger: silentLogger, allBatches }
    const filling = { tokenHash, userId: owner.user.id, sample: small, project }
    const parties = fillSteps(deps, filling).find(({ name }) => name === 'parties')
    if (parties === undefined) throw new Error('no step')
    const state = await withClient(h.db.owner, async (other) => {
      await other.query('begin')
      await other.query('select 1 from account where id = $1 for update', [owner.accountId])
      const waiting = runStep(deps, filling, parties)
      await untilWaiting(h.db)
      await other.query('update project set demo_ready_at = now() where id = $1', [id])
      await other.query(`update party set name = 'Yeni ' || name where project_id = $1`, [id])
      await other.query('commit')
      return waiting
    })
    expect(state).toBe('ready')
  })

  it('is started again by any owner and deleted without its name', async () => {
    const owner = await newOwner(app)
    const second = await registerUser(app)
    await joinAccount(h.db, owner.accountId, second, 'owner')
    expect(await listed(owner)).toMatchObject({ canOpenDemo: true })
    const { project } = await postDemo(app, owner)
    const next = await postDemo(app, { ...owner, user: second }, randomUUID(), project.id)
    expect(next).toMatchObject({ status: 201, project: { demoReady: true } })
    expect(await markOf(project.id)).toEqual({ ready: true, deleted: true })
    const path = `/api/accounts/${owner.accountId}/demo/${next.project.id}/delete`
    const deleted = await call(app, path, { body: {}, cookie: owner.user.cookie })
    expect(deleted.status).toBe(200)
    expect(await listed(owner)).toMatchObject({ canOpenDemo: true, projects: [] })
  })
})

it('fills the whole sample while the small readings of another company go through', async () => {
  const [owner, other] = [await newOwner(app), await newOwner(app)]
  const filling = { goesOn: true }
  const slowest: number[] = []
  const reading = (async () => {
    while (filling.goesOn) {
      const from = performance.now()
      await listProjects(app, other.user)
      slowest.push(performance.now() - from)
      await new Promise((next) => setImmediate(next))
    }
  })()
  const { status, project } = await postDemo(server({}, wholeSample()), owner)
  filling.goesOn = false
  await reading
  expect({ status, demoReady: project.demoReady }).toEqual({ status: 201, demoReady: true })
  expect(await countsOf(h.db, project.id)).toMatchObject({ record: wholeSample().records.length })
  expect(slowest.length).toBeGreaterThan(10)
})
