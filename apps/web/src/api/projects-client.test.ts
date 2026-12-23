import { describe, expect, it } from 'vitest'
import { ACCOUNT_A, PROJECT_1, account, installedAnswer, projectSummary } from '../test/fixtures.ts'
import { fail, fakeApi, ok, type FakeApi } from '../test/harness.tsx'
import { createApiClient } from './api-client.ts'
import { createProjectsClient, type ProjectsClient } from './projects-client.ts'

const clientFor = (
  routes: Parameters<typeof fakeApi>[0],
): { api: FakeApi; client: ProjectsClient } => {
  const api = fakeApi(routes)
  return { api, client: createProjectsClient(createApiClient({ fetchFn: api.fetchFn })) }
}

const list = (accounts: readonly unknown[]): object => ({ canCreateAccount: true, accounts })

describe('projects client', () => {
  it('reads the account list', async () => {
    const accounts = [account({ projects: [projectSummary()] })]
    const data = { accounts, canCreateAccount: true }
    const { client } = clientFor({ 'GET /api/projects': ok(data) })

    expect(await client.list()).toEqual({ ok: true, data })
  })

  it.each([true, false])('reads whether an account can be created: %s', async (answer) => {
    const { client } = clientFor({
      'GET /api/projects': ok({ canCreateAccount: answer, accounts: [] }),
    })

    expect(await client.list()).toEqual({
      ok: true,
      data: { accounts: [], canCreateAccount: answer },
    })
  })

  it.each([
    ['an unknown account status', list([account({ status: 'deleted' as 'active' })])],
    ['an unknown role', list([account({ role: 'admin' as 'owner' })])],
    ['a missing project field', list([account({ projects: [{ id: PROJECT_1 } as never] })])],
    ['no accounts key', { items: [], canCreateAccount: true }],
    ['nothing about creating an account', { accounts: [] }],
    ['an answer about creating that is no boolean', { accounts: [], canCreateAccount: 'no' }],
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
    const project = { ...projectSummary(), accountId: ACCOUNT_A }
    const key = `POST /api/accounts/${ACCOUNT_A}/projects`
    const { api, client } = clientFor({ [key]: ok({ project }) })
    const input = { id: PROJECT_1, name: 'Kuzey', code: null, timezone: 'UTC' }

    expect(await client.createProject(ACCOUNT_A, input)).toEqual({ ok: true, data: project })
    expect(api.calledWith(key)[0]?.body).toEqual(input)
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
