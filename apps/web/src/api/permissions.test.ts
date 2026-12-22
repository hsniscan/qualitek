import { describe, expect, it } from 'vitest'
import { PROJECT_1, access, installedAnswer } from '../test/fixtures.ts'
import { fakeApi, ok } from '../test/harness.tsx'
import { createApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import { createProjectsClient, type ProjectView } from './projects-client.ts'

// access.permissions (decision 0014, section 15). Read when it is there: the server leaves it out
// while setup is pending, and a server from before that decision does not know it.

const read = (over: object): Promise<ApiResult<ProjectView>> => {
  const { fetchFn } = fakeApi({
    [`GET /api/projects/${PROJECT_1}`]: ok({
      ...installedAnswer(),
      access: { ...access, ...over },
    }),
  })
  return createProjectsClient(createApiClient({ fetchFn })).get(PROJECT_1)
}

const permissions = {
  definition: 'view',
  manageRoles: false,
  modules: ['sample_area'],
  actions: { sample_type: ['read', 'an_action_of_tomorrow'] },
} as const

describe('access.permissions', () => {
  it('may be missing', async () => {
    const result = await read({})
    expect(result.ok && result.data.access.permissions).toBeUndefined()
    expect(result.ok).toBe(true)
  })

  it('is read as it was sent, an unknown action too', async () => {
    const result = await read({ permissions })
    expect(result.ok ? result.data.access.permissions : result.error).toEqual(permissions)
  })

  it.each([
    ['null', null],
    ['an unknown level', { ...permissions, definition: 'all' }],
    ['no list of modules', { ...permissions, modules: undefined }],
    ['actions that are no lists', { ...permissions, actions: { sample_type: 'read' } }],
  ])('%s is refused', async (_name, value) => {
    const result = await read({ permissions: value })
    expect(result.ok ? null : result.error.code).toBe('unknown_error')
  })
})
