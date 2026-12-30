import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod/mini'
import {
  ACCOUNT_A,
  PROJECT_1,
  UNKNOWN_ID,
  account,
  installedAnswer,
  projectSummary,
} from '../test/fixtures.ts'
import { fail, fakeApi, networkDown, ok, type FakeApi } from '../test/harness.tsx'
import { createApiClient } from './api-client.ts'
import { createProjectsClient, type ProjectsClient } from './projects-client.ts'

const clientFor = (
  routes: Parameters<typeof fakeApi>[0],
): { api: FakeApi; client: ProjectsClient } => {
  const api = fakeApi(routes)
  return { api, client: createProjectsClient(createApiClient({ fetchFn: api.fetchFn })) }
}

const list = (accounts: readonly unknown[]): object => ({
  canCreateAccount: true,
  closedAccounts: [],
  deletedProjects: [],
  accounts,
})

describe('projects client', () => {
  it('reads the account list', async () => {
    const accounts = [account({ projects: [projectSummary()] })]
    const data = { accounts, canCreateAccount: true, closedAccounts: [], deletedProjects: [] }
    const { client } = clientFor({ 'GET /api/projects': ok(data) })

    expect(await client.list()).toEqual({ ok: true, data })
  })

  it.each([true, false])('reads whether an account can be created: %s', async (answer) => {
    const { client } = clientFor({
      'GET /api/projects': ok({
        canCreateAccount: answer,
        closedAccounts: [],
        deletedProjects: [],
        accounts: [],
      }),
    })

    expect(await client.list()).toEqual({
      ok: true,
      data: { accounts: [], canCreateAccount: answer, closedAccounts: [], deletedProjects: [] },
    })
  })

  it.each([
    ['an unknown account status', list([account({ status: 'deleted' as 'active' })])],
    ['an unknown role', list([account({ role: 'admin' as 'owner' })])],
    ['a missing project field', list([account({ projects: [{ id: PROJECT_1 } as never] })])],
    [
      'no accounts key',
      { items: [], canCreateAccount: true, closedAccounts: [], deletedProjects: [] },
    ],
    [
      'nothing about creating an account',
      { accounts: [], closedAccounts: [], deletedProjects: [] },
    ],
    [
      'an answer about creating that is no boolean',
      { accounts: [], closedAccounts: [], deletedProjects: [], canCreateAccount: 'no' },
    ],
    // Taken for "none", nobody would be told that their project was deleted.
    [
      'nothing about deleted projects',
      { accounts: [], closedAccounts: [], canCreateAccount: true },
    ],
    [
      'nothing about closed accounts',
      { accounts: [], deletedProjects: [], canCreateAccount: true },
    ],
  ])('turns %s into unknown_error', async (_name, data) => {
    const { client } = clientFor({ 'GET /api/projects': ok(data) })

    const result = await client.list()
    expect(result.ok ? null : result.error.code).toBe('unknown_error')
  })

  it('posts a new account with its id and name', async () => {
    const created = account()
    const { api, client } = clientFor({ 'POST /api/accounts': ok({ account: created }, 201) })

    const result = await client.createAccount({ id: ACCOUNT_A, name: 'Örnek Yapı' })

    expect(result).toEqual({ ok: true, data: created })
    expect(api.calledWith('POST /api/accounts')[0]?.body).toEqual({
      id: ACCOUNT_A,
      name: 'Örnek Yapı',
    })
  })

  it('posts a new project under its account', async () => {
    // The answer does not say whether it is a demo project: this way opens none.
    const { id, name, code, timezone, status, setupPending, createdAt } = projectSummary()
    const facts = { id, name, code, timezone, status, setupPending, createdAt }
    const project = { ...facts, accountId: ACCOUNT_A }
    const key = `POST /api/accounts/${ACCOUNT_A}/projects`
    const { api, client } = clientFor({ [key]: ok({ project }) })
    const input = { id: PROJECT_1, name: 'Kuzey', code: null, timezone: 'UTC' }

    expect(await client.createProject(ACCOUNT_A, input)).toEqual({ ok: true, data: project })
    expect(api.calledWith(key)[0]?.body).toEqual(input)
  })

  it('waits for the demo project longer than for anything else, and asks twice at most', async () => {
    const key = `POST /api/accounts/${ACCOUNT_A}/demo`
    const project = { ...projectSummary({ isDemo: true, demoReady: true }), accountId: ACCOUNT_A }
    const slow = fakeApi({
      [key]: async (body) => {
        await new Promise((resolve) => setTimeout(resolve, 60))
        return ok({ project })(body)
      },
    })
    const input = { id: PROJECT_1, timezone: 'UTC', locale: 'tr' } as const
    const patient = createProjectsClient(createApiClient({ fetchFn: slow.fetchFn, timeoutMs: 10 }))
    expect(await patient.openDemo(ACCOUNT_A, input)).toEqual({ ok: true, data: project })
    expect(slow.calledWith(key)).toHaveLength(1)

    const { api, client } = clientFor({ [key]: networkDown })
    expect(await client.openDemo(ACCOUNT_A, input)).toMatchObject({
      error: { code: 'network_error' },
    })
    expect(api.calledWith(key).map(({ body }) => body)).toEqual([input, input])
  })

  it('reads one project with its access', async () => {
    const { client } = clientFor({
      [`GET /api/projects/${PROJECT_1}`]: ok(installedAnswer()),
    })

    expect(await client.get(PROJECT_1)).toEqual({
      ok: true,
      data: installedAnswer(),
    })
  })

  // Decision 0017, section 6: after these the record of the project is read again.
  it.each([
    ['403 inside the project', `/${PROJECT_1}/people`, 403, 'forbidden', 1],
    ['404 inside the project', `/${PROJECT_1}/people`, 404, 'not_found', 1],
    ['an archived project', `/${PROJECT_1}/people`, 409, 'project_archived', 1],
    ['a project without packages', `/${PROJECT_1}/people`, 409, 'setup_pending', 1],
    ['another conflict', `/${PROJECT_1}/people`, 409, 'already_member', 0],
    ['a busy server', `/${PROJECT_1}/people`, 503, 'service_busy', 0],
    // The record itself says it to whoever asked for it.
    ['the project itself', `/${PROJECT_1}`, 404, 'not_found', 0],
    ['another project', `/${UNKNOWN_ID}/people`, 403, 'forbidden', 0],
  ] as const)(
    'tells of a refusal inside one project: %s',
    async (_name, path, status, code, told) => {
      const { fetchFn } = fakeApi({ [`GET /api/projects${path}`]: fail(status, code) })
      const transport = createApiClient({ fetchFn })
      const client = createProjectsClient(transport)
      const listener = vi.fn()
      const stop = client.onRefused(PROJECT_1, listener)
      await transport.request('GET', `/api/projects${path}`, z.unknown())
      expect(listener).toHaveBeenCalledTimes(told)
      stop()
      await transport.request('GET', `/api/projects${path}`, z.unknown())
      expect(listener).toHaveBeenCalledTimes(told)
    },
  )

  it('passes the new error codes and field errors through', async () => {
    const { client } = clientFor({
      'POST /api/accounts': fail(400, 'validation_failed', {
        fields: [
          { field: 'name', rule: 'too_long' },
          { field: 'id', rule: 'invalid' },
          // Not a pair the contract produces: dropped rather than shown with a wrong text.
          { field: 'name', rule: 'too_short' },
        ],
      }),
      [`POST /api/accounts/${ACCOUNT_A}/projects`]: fail(409, 'code_taken'),
    })

    const account = await client.createAccount({ id: ACCOUNT_A, name: 'x' })
    expect(account.ok ? null : account.error.fields).toEqual([
      { field: 'name', rule: 'too_long' },
      { field: 'id', rule: 'invalid' },
    ])
    const project = await client.createProject(ACCOUNT_A, {
      id: PROJECT_1,
      name: 'x',
      code: 'A',
      timezone: 'UTC',
    })
    expect(project.ok ? null : project.error.code).toBe('code_taken')
  })
})
