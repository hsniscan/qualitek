import type { AccountTemplate, ProjectTemplate } from '../api/templates-client.ts'
import { ACCOUNT_A, CATALOG, PROJECT_1 } from '../test/fixtures.ts'

// Made-up templates of a company account, and the addresses they are asked at.

export const TEMPLATE_1 = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'
export const TEMPLATE_2 = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'

export const OF_PROJECT = `GET /api/projects/${PROJECT_1}/templates`
export const SAVE = `POST /api/projects/${PROJECT_1}/templates`
export const APPLY = `POST /api/projects/${PROJECT_1}/install/template`
export const OF_ACCOUNT = `GET /api/accounts/${ACCOUNT_A}/templates`
export const RENAME = `POST /api/accounts/${ACCOUNT_A}/templates/${TEMPLATE_1}/rename`
export const REMOVE = `POST /api/accounts/${ACCOUNT_A}/templates/${TEMPLATE_1}/remove`

export const projectTemplate = (
  overrides: Partial<Pick<ProjectTemplate, 'createdBy' | 'name'>> = {},
): ProjectTemplate => ({
  id: TEMPLATE_1,
  name: 'Uydurma boru düzeni',
  createdAt: '2026-12-31T09:00:00.000Z',
  createdBy: 'Senaryo Deneyen',
  ...overrides,
})

export const accountTemplate = (
  overrides: Parameters<typeof projectTemplate>[0] = {},
): AccountTemplate => ({
  ...projectTemplate(overrides),
  sourceProjectName: 'Uydurma Tesis',
  packages: CATALOG.slice(0, 2).map(({ id, version, label }) => ({ id, version, label })),
})

export const secondTemplate: AccountTemplate = {
  ...accountTemplate({ name: 'Küçük iş düzeni', createdBy: null }),
  id: TEMPLATE_2,
  createdAt: '2026-12-12T09:00:00.000Z',
}
