// The two routes of a demo project without a database (decision 0026 §5): what is asked before anything is opened, the
// answer to every refusal, and the one place where demo projects are filled.
import type { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { createChangeSlots, type ChangeSlots } from '../projects/change-slots.ts'
import {
  DEMO_OPEN_FAILURES,
  TRASH_FAILURES,
  type DemoOpenArgs,
  type DemoOpenResult,
  type MyProject,
  type ProjectStore,
} from '../projects/project-store.ts'
import {
  call,
  scriptedProjectStore,
  scriptedStore,
  someUser,
  testApp,
} from '../test-support/fakes.ts'
import { DEMO_PLACE } from './routes.ts'
import type { Sample } from './sample.ts'

const COOKIE = `qk_session=${Buffer.alloc(32, 7).toString('base64url')}`
const [ACCOUNT, OTHER, ID, OLD] = ['a1', 'a2', 'b1', 'b2'].map(
  (end) => `0190a000-0000-7000-8000-0000000000${end}`,
) as [string, string, string, string]
const PATH = `/api/accounts/${ACCOUNT}/demo`
const BODY = { id: ID, timezone: 'Europe/Istanbul', locale: 'tr' }

const sample: Sample = {
  mark: 'made_up.3',
  name: { tr: 'Örnek Proje', en: 'Sample Project' },
  packages: ['base'],
  parties: [],
  records: [],
}

interface Asked {
  readonly app: Hono
  readonly opened: DemoOpenArgs[]
}

function appWith(
  store: Partial<ProjectStore> = {},
  {
    place = createChangeSlots(DEMO_PLACE),
    of = sample,
  }: { readonly place?: ChangeSlots; readonly of?: Sample | null } = {},
): Asked {
  const opened: DemoOpenArgs[] = []
  const { openDemo = () => Promise.resolve<DemoOpenResult>({ outcome: 'conflict' }) } = store
  const scripted = scriptedProjectStore({
    ...store,
    openDemo: (args) => {
      opened.push(args)
      return openDemo(args)
    },
  })
  const app = testApp({
    store: scriptedStore({ sessionUser: () => Promise.resolve(someUser()) }),
    projects: { store: scripted, sample: of, demoPlace: place },
  })
  return { app, opened }
}

const send = async (app: Hono, path: string, body: object): Promise<readonly [number, unknown]> => {
  const res = await call(app, path, { body, cookie: COOKIE })
  const { error } = (await res.json()) as { error: { code: string } | null }
  return [res.status, error?.code ?? null]
}

const REFUSED: Readonly<Record<string, number>> = {
  not_authenticated: 401,
  forbidden: 403,
  not_found: 404,
}

describe('opening', () => {
  it('gives the database the name of the sample in the language, its mark and the old project', async () => {
    const { app, opened } = appWith()
    await send(app, PATH, BODY)
    await send(app, PATH, { ...BODY, locale: 'en', replaces: OLD.toUpperCase() })
    expect(opened).toMatchObject([
      { id: ID, accountId: ACCOUNT, name: 'Örnek Proje', replaces: null, sample: 'made_up.3' },
      { name: 'Sample Project', timezone: 'Europe/Istanbul', replaces: OLD },
    ])
  })

  it.each([
    ['id', { id: 'x' }],
    ['timezone', { timezone: 'Mars/Olympus' }],
    ['locale', { locale: 'de' }],
    ['replaces', { replaces: 'x' }],
  ])('refuses a %s that is none before the database is asked', async (field, wrong) => {
    const { app, opened } = appWith()
    const res = await call(app, PATH, { body: { ...BODY, ...wrong }, cookie: COOKIE })
    expect([res.status, await res.json()]).toMatchObject([
      400,
      { error: { code: 'validation_failed', details: { fields: [{ field, rule: 'invalid' }] } } },
    ])
    expect(opened).toEqual([])
  })

  it.each(DEMO_OPEN_FAILURES)('answers %s', async (outcome) => {
    const { app } = appWith({ openDemo: () => Promise.resolve({ outcome }) })
    expect(await send(app, PATH, BODY)).toEqual([REFUSED[outcome] ?? 409, outcome])
  })

  it.each(['owner', 'project_manager', 'member', null] as const)(
    'is offered in the list to an owner only: %s',
    async (role) => {
      const { app } = appWith({
        canCreateAccount: () => Promise.resolve(true),
        myAccounts: () => Promise.resolve([{ id: ACCOUNT, name: 'Firma', status: 'active', role }]),
        myProjects: () => Promise.resolve([]),
        myDeletedProjects: () => Promise.resolve([]),
        myClosedAccounts: () => Promise.resolve([]),
      })
      const res = await call(app, '/api/projects', { cookie: COOKIE })
      expect(await res.json()).toMatchObject({
        data: { accounts: [{ role, canOpenDemo: role === 'owner' }] },
      })
    },
  )

  it('says so when the server has no sample, and the list offers nothing', async () => {
    const lists: Partial<ProjectStore> = {
      canCreateAccount: () => Promise.resolve(true),
      myAccounts: () =>
        Promise.resolve([{ id: ACCOUNT, name: 'Firma', status: 'active', role: 'owner' }]),
      myProjects: () => Promise.resolve([]),
      myDeletedProjects: () => Promise.resolve([]),
      myClosedAccounts: () => Promise.resolve([]),
    }
    const offered = async (app: Hono): Promise<unknown> => {
      const res = await call(app, '/api/projects', { cookie: COOKIE })
      const { data } = (await res.json()) as { data: { accounts: { canOpenDemo: boolean }[] } }
      return data.accounts[0]?.canOpenDemo
    }
    const without = appWith(lists, { of: null })
    expect(await send(without.app, PATH, BODY)).toEqual([409, 'demo_unavailable'])
    expect(without.opened).toEqual([])
    expect(await offered(without.app)).toBe(false)
    expect(await offered(appWith(lists).app)).toBe(true)
  })

  it('answers the one that is open, ready or not, and writes nothing into it', async () => {
    const createdAt = new Date('2026-12-30T10:00:00Z')
    const project = {
      ...{ id: OLD, accountId: ACCOUNT, name: 'Örnek Proje', code: 'DENEME' },
      ...({ timezone: 'UTC', status: 'active', createdAt } as const),
    }
    const mine: MyProject = { ...project, hasDefinition: true, isDemo: true, demoReady: false }
    const { app } = appWith({
      openDemo: () =>
        Promise.resolve({ outcome: 'demo_exists', project, demoReady: false, replaced: false }),
      myProjects: () => Promise.resolve([mine]),
    })
    // no scope opens: the one of testApp throws
    const res = await call(app, PATH, { body: BODY, cookie: COOKIE })
    expect([res.status, await res.json()]).toMatchObject([
      200,
      { data: { project: { id: OLD, accountId: ACCOUNT, isDemo: true, demoReady: false } } },
    ])
  })
})

describe('the place where a demo project is filled', () => {
  it('is one: the next waits without asking the database, and gives up in time', async () => {
    let release: (result: DemoOpenResult) => void = () => undefined
    const held = new Promise<DemoOpenResult>((resolve) => {
      release = resolve
    })
    const place = createChangeSlots({ ...DEMO_PLACE, waitMs: 60 })
    const { app, opened } = appWith({ openDemo: () => held }, { place })
    const first = send(app, PATH, BODY)
    const second = await send(app, `/api/accounts/${OTHER}/demo`, { ...BODY, id: OLD })
    expect(second).toEqual([503, 'service_busy'])
    expect(opened).toHaveLength(1)
    release({ outcome: 'conflict' })
    expect(await first).toEqual([409, 'conflict'])
    // and the place is free again
    expect(await send(app, PATH, BODY)).toEqual([409, 'conflict'])
  })

  it('is waited for up to twenty seconds, one project at a time', () => {
    expect(DEMO_PLACE).toMatchObject({ slots: 1, waitMs: 20_000 })
  })
})

describe('deleting', () => {
  it.each(TRASH_FAILURES)('answers %s', async (outcome) => {
    const { app } = appWith({ deleteDemo: () => Promise.resolve({ outcome }) })
    expect(await send(app, `${PATH}/${ID}/delete`, {})).toEqual([REFUSED[outcome] ?? 409, outcome])
  })

  it('names the account and the project, and asks for no name', async () => {
    const asked: object[] = []
    const { app } = appWith({
      deleteDemo: (args) => {
        asked.push(args)
        return Promise.resolve({ outcome: 'deleted', changed: true })
      },
    })
    expect(await send(app, `${PATH}/${ID}/delete`, {})).toEqual([200, null])
    expect(asked).toMatchObject([{ accountId: ACCOUNT, projectId: ID }])
    expect(await send(app, `${PATH}/x/delete`, {})).toEqual([404, 'not_found'])
  })
})
