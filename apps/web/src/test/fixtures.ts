// Made-up accounts and projects for the project pages' tests (rule 9: no real data).

export const ACCOUNT_A = '11111111-1111-4111-8111-111111111111'
export const ACCOUNT_B = '22222222-2222-4222-8222-222222222222'
export const PROJECT_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
export const PROJECT_2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'
export const INSTALL_1 = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1'
export const INSTALL_2 = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2'
export const UNKNOWN_ID = '99999999-9999-4999-8999-999999999999'

export interface ProjectFixture {
  readonly id: string
  readonly name: string
  readonly code: string | null
  readonly timezone: string
  readonly status: 'active' | 'archived'
  readonly setupPending: boolean
  readonly createdAt: string
  readonly isDemo: boolean
  readonly demoReady: boolean
}

export interface AccountFixture {
  readonly id: string
  readonly name: string
  readonly status: 'active' | 'suspended' | 'closed'
  readonly role: 'owner' | 'project_manager' | 'member' | null
  readonly canCreateProject: boolean
  readonly canOpenDemo: boolean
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
  isDemo: false,
  demoReady: false,
  ...overrides,
})

export const account = (overrides: Partial<AccountFixture> = {}): AccountFixture => ({
  id: ACCOUNT_A,
  name: 'Örnek Yapı',
  status: 'active',
  role: 'owner',
  canCreateProject: true,
  canOpenDemo: false,
  projects: [],
  ...overrides,
})

export interface DeletedProjectFixture {
  readonly id: string
  readonly accountId: string
  readonly accountName: string
  readonly name: string
  readonly code: string | null
  readonly timezone: string
  readonly restoreUntil: string
  readonly canRestore: boolean
}

export const deletedProject = (
  overrides: Partial<DeletedProjectFixture> = {},
): DeletedProjectFixture => ({
  id: PROJECT_2,
  accountId: ACCOUNT_A,
  accountName: 'Örnek Yapı',
  name: 'Silinen Saha',
  code: 'SS-01',
  timezone: 'Europe/Istanbul',
  restoreUntil: '2027-01-22T11:05:00.000Z',
  canRestore: true,
  ...overrides,
})

export interface ClosedAccountFixture {
  readonly id: string
  readonly name: string
  readonly reopenUntil: string
}

export const closedAccount = (
  overrides: Partial<ClosedAccountFixture> = {},
): ClosedAccountFixture => ({
  id: ACCOUNT_A,
  name: 'Örnek Yapı',
  reopenUntil: '2027-01-29T11:20:00.000Z',
  ...overrides,
})

export interface InstalledPackageFixture {
  readonly id: string
  readonly version: string
  readonly label: Readonly<Record<string, string>>
}

export interface ProjectDetailFixture extends ProjectFixture {
  readonly accountId: string
  readonly accountName: string
  readonly packages: readonly InstalledPackageFixture[]
  readonly remainingInstalls: number
}

export const projectDetail = (
  overrides: Partial<ProjectDetailFixture> = {},
): ProjectDetailFixture => ({
  ...projectSummary(),
  accountId: ACCOUNT_A,
  accountName: 'Örnek Yapı',
  packages: [],
  remainingInstalls: 5,
  ...overrides,
})

/** What an account owner may do in a project with packages. */
export const permissions = {
  definition: 'edit',
  manageRoles: true,
  modules: ['sample_area'],
  actions: { sample_type: ['read'] },
} as const
export const noPermissions = { definition: 'none', manageRoles: false, modules: [], actions: {} }

/** Not a whole answer: for the test that peopleLevel has to be there. */
export const accessWithoutLevel = {
  accountRole: 'owner',
  isMember: true,
  roleKeys: [],
  permissions,
} as const
export const access = { ...accessWithoutLevel, peopleLevel: 'owner' } as const
export const memberAccess = {
  accountRole: 'member',
  isMember: true,
  roleKeys: [],
  peopleLevel: null,
  permissions: noPermissions,
} as const

/**
 * A made-up catalogue in catalogue order. "roof" names only "walls": "base" is needed through it,
 * so the screens must follow requirements step by step.
 */
export const CATALOG = [
  {
    id: 'base',
    version: '1.0.0',
    kind: 'shared',
    label: { tr: 'Zemin', en: 'Ground' },
    requires: [],
  },
  {
    id: 'walls',
    version: '1.2.0',
    kind: 'shared',
    label: { tr: 'Duvar', en: 'Walls' },
    requires: ['base'],
  },
  {
    id: 'roof',
    version: '2.0.1',
    kind: 'discipline',
    label: { tr: 'Çatı', en: 'Roof' },
    requires: ['walls'],
  },
]

export interface InstallStateFixture {
  readonly id: string
  readonly createdAt: string
  readonly remainingInstalls: number
  readonly canRevert: boolean
  readonly fromTemplate?: boolean
}

export const installState = (
  overrides: Partial<InstallStateFixture> = {},
): InstallStateFixture => ({
  id: INSTALL_1,
  createdAt: '2026-12-02T08:00:00.000Z',
  remainingInstalls: 4,
  canRevert: true,
  ...overrides,
})

export const pendingProject = (
  overrides: Partial<ProjectDetailFixture> = {},
): ProjectDetailFixture => projectDetail({ setupPending: true, ...overrides })

export const installedProject = (
  overrides: Partial<ProjectDetailFixture> = {},
): ProjectDetailFixture =>
  projectDetail({
    remainingInstalls: 4,
    packages: CATALOG.map(({ id, version, label }) => ({ id, version, label })),
    ...overrides,
  })

export interface MenuViewFixture {
  readonly id: string
  readonly type: string
  readonly label: Readonly<Record<string, string>>
  readonly description: Readonly<Record<string, string>> | null
}

export interface MenuModuleFixture {
  readonly id: string
  readonly discipline: string | null
  readonly label: Readonly<Record<string, string>>
  readonly views: readonly MenuViewFixture[]
}

export interface MenuFixture {
  readonly disciplines: readonly {
    readonly id: string
    readonly label: Readonly<Record<string, string>>
  }[]
  readonly modules: readonly MenuModuleFixture[]
}

/** A made-up name in both languages: "Kule" is "Kule (en)" in English. */
export const named = (tr: string): Readonly<Record<string, string>> => ({ tr, en: `${tr} (en)` })

type ViewOf = Omit<MenuViewFixture, 'description'> & Partial<MenuViewFixture>

/**
 * A made-up module; with one list by its own name unless told otherwise, and no word what it is for. The
 * list is of a type without a screen, so that what is around a module can be looked at by itself.
 */
export const menuModule = (
  id: string,
  name: string,
  discipline: string | null,
  views: readonly ViewOf[] = [{ id: `${id}_list`, type: 'queue', label: named(name) }],
): MenuModuleFixture => ({
  ...{ id, discipline, label: named(name) },
  views: views.map((view) => ({ description: null, ...view })),
})

/** What the packages of CATALOG bring: one line of work with two modules, and a shared one. */
export const MENU: MenuFixture = {
  disciplines: [{ id: 'roof', label: named('Çatı') }],
  modules: [
    menuModule('tiles', 'Kiremitler', 'roof', [
      { id: 'tile_list', type: 'queue', label: named('Kiremit listesi') },
      { id: 'tile_board', type: 'dashboard', label: named('Kiremit özeti') },
    ]),
    menuModule('gutters', 'Oluklar', 'roof'),
    menuModule('visitors', 'Ziyaretçiler', null),
  ],
}

export interface ProjectAnswer {
  readonly project: ProjectDetailFixture
  readonly access: typeof access | typeof memberAccess
  readonly install: InstallStateFixture | null
  readonly menu?: MenuFixture
}

/** GET /api/projects/:id while setup is pending. */
export const pendingAnswer = (overrides: Partial<ProjectDetailFixture> = {}): ProjectAnswer => ({
  project: pendingProject(overrides),
  access,
  install: null,
})

/** GET /api/projects/:id once packages are installed. */
export const installedAnswer = (
  install: Partial<InstallStateFixture> = {},
  project: Partial<ProjectDetailFixture> = {},
): ProjectAnswer => ({
  project: installedProject(project),
  access,
  install: installState(install),
  menu: MENU,
})
