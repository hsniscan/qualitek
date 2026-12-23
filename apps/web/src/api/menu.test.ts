import { describe, expect, it } from 'vitest'
import { PROJECT_1, access, installedAnswer, pendingAnswer } from '../test/fixtures.ts'
import { fakeApi, ok } from '../test/harness.tsx'
import { createApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import { createProjectsClient, type ProjectView } from './projects-client.ts'

// The menu of the project page (decision 0017, section 6).

const read = (menu: unknown, answer = installedAnswer()): Promise<ApiResult<ProjectView>> => {
  const { fetchFn } = fakeApi({
    [`GET /api/projects/${PROJECT_1}`]: ok({ ...answer, access, menu }),
  })
  return createProjectsClient(createApiClient({ fetchFn })).get(PROJECT_1)
}

const label = { tr: 'Örnek', en: 'Sample' }
const view = { id: 'sample_view', type: 'grid', label, description: label }
const module = { id: 'sample_area', discipline: 'sample_line', label, views: [view] }
const menu = { disciplines: [{ id: 'sample_line', label }], modules: [module] }

describe('the menu', () => {
  it('may be missing only while the project waits for its packages', async () => {
    const waiting = await read(undefined, pendingAnswer())
    expect(waiting.ok ? waiting.data.menu : waiting.error).toBeUndefined()
    // Taken for "nothing is open", a missing answer would tell people to ask for rights they have.
    const missing = await read(undefined, installedAnswer())
    expect(missing.ok ? null : missing.error.code).toBe('unknown_error')
  })

  it.each([
    ['whole', menu],
    ['with a shared module', { ...menu, modules: [{ ...module, discipline: null }] }],
    [
      'with a kind of view of tomorrow',
      { ...menu, modules: [{ ...module, views: [{ ...view, type: 'chart' }] }] },
    ],
    [
      'with a view that does not say what it is for',
      { ...menu, modules: [{ ...module, views: [{ ...view, description: null }] }] },
    ],
    ['empty', { disciplines: [], modules: [] }],
  ])('is read as it was sent: %s', async (_name, sent) => {
    const result = await read(sent)
    expect(result.ok ? result.data.menu : result.error).toEqual(sent)
  })

  it.each([
    ['null', null],
    ['no modules', { disciplines: [] }],
    [
      'a module without its line of work',
      { ...menu, modules: [{ ...module, discipline: undefined }] },
    ],
    [
      'a view that leaves out whether it says what it is for',
      { ...menu, modules: [{ ...module, views: [{ ...view, description: undefined }] }] },
    ],
    [
      'a view without a name',
      { ...menu, modules: [{ ...module, views: [{ ...view, label: null }] }] },
    ],
  ])('%s is refused', async (_name, sent) => {
    const result = await read(sent)
    expect(result.ok ? null : result.error.code).toBe('unknown_error')
  })
})
