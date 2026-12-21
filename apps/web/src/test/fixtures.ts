// Made-up accounts and projects for the project pages' tests (rule 9: no real data).

export const ACCOUNT_A = '11111111-1111-4111-8111-111111111111'
export const ACCOUNT_B = '22222222-2222-4222-8222-222222222222'
export const PROJECT_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
export const PROJECT_2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'
export const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999'

export interface ProjectFixture {
  readonly id: string
  readonly name: string
  readonly code: string | null
  readonly timezone: string
  readonly status: 'active' | 'archived'
  readonly setupPending: boolean
  readonly createdAt: string
}

export interface AccountFixture {
  readonly id: string
  readonly name: string
  readonly status: 'active' | 'suspended' | 'closed'
  readonly role: 'owner' | 'project_manager' | 'member' | null
  readonly canCreateProject: boolean
  readonly projects: readonly ProjectFixture[]
}

export const projectSummary = (overrides: Partial<ProjectFixture> = {}): ProjectFixture => ({
  id: PROJECT_1,
  name: 'Deneme Sahası',
  code: 'DS-01',
  timezone: 'Europe/Istanbul',
  status: 'active',
  setupPending: false,
  createdAt: '2026-12-01T08:00:00.000Z',
  ...overrides,
})

export const account = (overrides: Partial<AccountFixture> = {}): AccountFixture => ({
  id: ACCOUNT_A,
  name: 'Örnek Yapı',
  status: 'active',
  role: 'owner',
  canCreateProject: true,
  projects: [],
  ...overrides,
})

export const projectDetail = (
  overrides: Partial<ProjectFixture & { accountId: string; accountName: string }> = {},
): ProjectFixture & { readonly accountId: string; readonly accountName: string } => ({
  ...projectSummary(),
  accountId: ACCOUNT_A,
  accountName: 'Örnek Yapı',
  ...overrides,
})

export const access = { accountRole: 'owner', isMember: true, roleKeys: [] } as const
