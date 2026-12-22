import { describe, expect, it } from 'vitest'
import { PROJECT_1, accessWithoutLevel, installedAnswer } from '../test/fixtures.ts'
import { fakeApi, ok } from '../test/harness.tsx'
import { createApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import { createProjectsClient, type ProjectView } from './projects-client.ts'

// access.peopleLevel (decision 0013, section 12): the server starts sending it after this page
// can read it, so an answer without it is a normal answer.

const read = (access: unknown): Promise<ApiResult<ProjectView>> => {
  const { fetchFn } = fakeApi({
    [`GET /api/projects/${PROJECT_1}`]: ok({ ...installedAnswer(), access }),
  })
  return createProjectsClient(createApiClient({ fetchFn })).get(PROJECT_1)
}

describe('access.peopleLevel', () => {
  it('is null when the server does not send it, and the rest is read as before', async () => {
    const result = await read(accessWithoutLevel)
    expect(result.ok ? result.data.access : result.error).toEqual({
      ...accessWithoutLevel,
      peopleLevel: null,
    })
  })

  it.each(['owner', 'manager', null] as const)('reads %j', async (peopleLevel) => {
    const result = await read({ ...accessWithoutLevel, peopleLevel })
    expect(result.ok ? result.data.access.peopleLevel : result.error).toBe(peopleLevel)
  })

  it.each(['viewer', '', 1, true])('refuses the unknown value %j', async (peopleLevel) => {
    const result = await read({ ...accessWithoutLevel, peopleLevel })
    expect(result.ok ? null : result.error.code).toBe('unknown_error')
  })
})
