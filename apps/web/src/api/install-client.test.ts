import { describe, expect, it } from 'vitest'
import {
  CATALOG,
  INSTALL_1,
  PROJECT_1,
  access,
  installedProject,
  installState,
  MENU,
  pendingProject,
} from '../test/fixtures.ts'
import { fail, fakeApi, ok, type FakeApi } from '../test/harness.tsx'
import { createApiClient } from './api-client.ts'
import { createProjectsClient, type ProjectsClient } from './projects-client.ts'

const INSTALL = `POST /api/projects/${PROJECT_1}/install`
const REVERT = `POST /api/projects/${PROJECT_1}/install/revert`
const REVERT_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'

const clientFor = (
  routes: Parameters<typeof fakeApi>[0],
): { api: FakeApi; client: ProjectsClient } => {
  const api = fakeApi(routes)
  return { api, client: createProjectsClient(createApiClient({ fetchFn: api.fetchFn })) }
}

describe('package catalogue', () => {
  it('reads the packages in the order the server sends them', async () => {
    const { client } = clientFor({ 'GET /api/packages': ok({ packages: CATALOG }) })
    expect(await client.packages()).toEqual({ ok: true, data: CATALOG })
  })

  it.each([
    ['no requires', { packages: [{ ...CATALOG[0], requires: undefined }] }],
    ['a label that is plain text', { packages: [{ ...CATALOG[0], label: 'Zemin' }] }],
    ['no packages key', { items: CATALOG }],
  ])('turns %s into unknown_error', async (_name, data) => {
    const { client } = clientFor({ 'GET /api/packages': ok(data) })
    const result = await client.packages()
    expect(result.ok ? null : result.error.code).toBe('unknown_error')
  })
})

describe('install and revert', () => {
  const input = { id: INSTALL_1, packages: ['base', 'walls'] }

  it.each([201, 200])('posts the id and the packages and accepts %i', async (status) => {
    const answer = {
      install: {
        id: INSTALL_1,
        createdAt: '2026-12-02T08:00:00.000Z',
        packages: [{ id: 'base', version: '1.0.0' }],
      },
      project: installedProject(),
    }
    const { api, client } = clientFor({ [INSTALL]: ok(answer, status) })

    expect((await client.install(PROJECT_1, input)).ok).toBe(true)
    expect(api.calledWith(INSTALL)[0]?.body).toEqual(input)
  })

  it('posts the revert with its own id and the install it undoes', async () => {
    const { api, client } = clientFor({ [REVERT]: ok({ project: pendingProject() }, 201) })

    const result = await client.revertInstall(PROJECT_1, { id: REVERT_ID, installId: INSTALL_1 })
    expect(result.ok).toBe(true)
    expect(api.calledWith(REVERT)[0]?.body).toEqual({ id: REVERT_ID, installId: INSTALL_1 })
  })

  it('reads every kind of rejection problem and drops what it does not know', async () => {
    const problems = [
      { code: 'requirement_missing', package: 'walls', requires: 'base' },
      { code: 'major_mismatch', package: 'walls', requires: 'base', major: '1', found: '2.0.0' },
      { code: 'id_collision', section: 'modules', id: 'x', package: 'walls', installedBy: 'base' },
      { code: 'field_collision', package: 'walls', recordType: 'task', fields: ['a', 'b'] },
      { code: 'no_admin_role' },
      { code: 'definition_too_large' },
      { code: 'invalid_definition' },
    ]
    const { client } = clientFor({
      [INSTALL]: fail(422, 'install_rejected', {
        problems: [...problems, { code: 'something_new' }, { code: 'requirement_missing' }],
      }),
    })

    const result = await client.install(PROJECT_1, input)
    expect(result.ok ? null : result.error.code).toBe('install_rejected')
    expect(result.ok ? null : result.error.problems).toEqual(problems)
  })

  it.each([undefined, {}, { problems: 'x' }])(
    'survives a rejection with details %j',
    async (details) => {
      const { client } = clientFor({ [INSTALL]: fail(422, 'install_rejected', details) })
      const result = await client.install(PROJECT_1, input)
      expect(result.ok ? null : result.error.code).toBe('install_rejected')
      expect(result.ok ? null : result.error.problems).toEqual([])
    },
  )

  it.each(['required', 'invalid', 'duplicate', 'unknown'] as const)(
    'passes the field rule packages/%s through',
    async (rule) => {
      const fields = [{ field: 'packages', rule }]
      const { client } = clientFor({ [INSTALL]: fail(400, 'validation_failed', { fields }) })
      const result = await client.install(PROJECT_1, input)
      expect(result.ok ? null : result.error.fields).toEqual(fields)
    },
  )
})

describe('project answer with its installation', () => {
  const read = async (data: unknown): Promise<string | null> => {
    const { client } = clientFor({ [`GET /api/projects/${PROJECT_1}`]: ok(data) })
    const result = await client.get(PROJECT_1)
    return result.ok ? null : result.error.code
  }

  it('accepts a pending and an installed project', async () => {
    expect(await read({ project: pendingProject(), access, install: null })).toBeNull()
    expect(
      await read({ project: installedProject(), access, install: installState(), menu: MENU }),
    ).toBeNull()
  })

  it('refuses an answer that leaves out how many installations are left', async () => {
    const pending = { ...pendingProject(), remainingInstalls: undefined }
    expect(await read({ project: pending, access, install: null })).toBe('unknown_error')
    const installed = { ...installedProject(), remainingInstalls: undefined }
    expect(await read({ project: installed, access, install: installState(), menu: MENU })).toBe(
      'unknown_error',
    )
  })

  it('refuses an answer without the installation', async () => {
    expect(await read({ project: installedProject(), access })).toBe('unknown_error')
  })
})
