import { z } from 'zod/mini'
import type { ApiClient } from './api-client.ts'
import { PEOPLE_LEVELS, type ApiResult } from './contract.ts'
import {
  createInstallClient,
  installedPackageSchema,
  installStateSchema,
  labelSchema,
  type InstallClient,
} from './install-client.ts'
import { pick } from './pick.ts'
import { createOperationsClient, type OperationsClient } from './operations-client.ts'
import { createTemplatesClient, type TemplatesClient } from './templates-client.ts'

// Company accounts and projects (decision 0011, section 6). Every answer is checked against
// these shapes; anything else becomes unknown_error in the API client.

export const ACCOUNT_STATUSES = ['active', 'suspended', 'closed'] as const
export const ACCOUNT_ROLES = ['owner', 'project_manager', 'member'] as const
export const PROJECT_STATUSES = ['active', 'archived'] as const

const projectFields = {
  id: z.string(),
  name: z.string(),
  code: z.nullable(z.string()),
  timezone: z.string(),
  status: z.enum(PROJECT_STATUSES),
  setupPending: z.boolean(),
  createdAt: z.string(),
}

/** Decision 0026, section 5: a demo project is let into only once it is full. */
const demoFields = { isDemo: z.boolean(), demoReady: z.boolean() }

const projectSummarySchema = z.object({ ...projectFields, ...demoFields })
const accountSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(ACCOUNT_STATUSES),
  role: z.nullable(z.enum(ACCOUNT_ROLES)),
  canCreateProject: z.boolean(),
  canOpenDemo: z.boolean(),
  projects: z.array(projectSummarySchema),
})
const createdProjectSchema = z.object({ ...projectFields, accountId: z.string() })
const projectDetailSchema = z.object({
  ...projectFields,
  ...demoFields,
  accountId: z.string(),
  accountName: z.string(),
  /** Installed packages in the server's order; empty while setup is pending. */
  packages: z.array(installedPackageSchema),
  /** Installations left, whether or not something is installed now. */
  remainingInstalls: z.number(),
})
/** Whether the person may see or change the project's definition. */
export const DEFINITION_LEVELS = ['none', 'view', 'edit'] as const

/** Decision 0014, section 15. An action this page does not know is let be. */
const permissionsSchema = z.object({
  definition: z.enum(DEFINITION_LEVELS),
  manageRoles: z.boolean(),
  modules: z.array(z.string()),
  /** What may be done, for each record type that is open to the person. */
  actions: z.record(z.string(), z.array(z.string())),
})

const accessSchema = z.object({
  accountRole: z.nullable(z.enum(ACCOUNT_ROLES)),
  isMember: z.boolean(),
  roleKeys: z.array(z.string()),
  /** Decision 0013: what the person may do with the people of the project; null is nothing. */
  peopleLevel: z.nullable(z.enum(PEOPLE_LEVELS)),
  /** Missing only while setup is pending: without a definition there is nothing to be allowed. */
  permissions: z.optional(permissionsSchema),
})

/** Decision 0017, section 6: what is open to the person, in the order in which it is shown. */
const menuSchema = z.object({
  disciplines: z.array(z.object({ id: z.string(), label: labelSchema })),
  modules: z.array(
    z.object({
      id: z.string(),
      /** The line of work it belongs to; null for a module they all share. */
      discipline: z.nullable(z.string()),
      label: labelSchema,
      /** A type this page does not know is let be: it has no screen here yet. */
      views: z.array(
        z.object({
          id: z.string(),
          type: z.string(),
          label: labelSchema,
          /** What the section is for; null in a project whose packages do not say it yet. */
          description: z.nullable(labelSchema),
        }),
      ),
    }),
  ),
})

/** Decision 0026, section 3: who is told about a deleted project, while it can still be opened. */
const deletedProjectSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  /** The account itself is not in the list for whoever was in this project only. */
  accountName: z.string(),
  name: z.string(),
  code: z.nullable(z.string()),
  timezone: z.string(),
  restoreUntil: z.string(),
  canRestore: z.boolean(),
})

/** Decision 0026, section 6: told to its owners only, while it can still be opened again. */
const closedAccountSchema = z.object({
  id: z.string(),
  name: z.string(),
  reopenUntil: z.string(),
})

const listSchema = z.object({
  accounts: z.array(accountSchema),
  canCreateAccount: z.boolean(),
  /** The one that goes first comes first. */
  deletedProjects: z.array(deletedProjectSchema),
  /** In the same order. */
  closedAccounts: z.array(closedAccountSchema),
})
const deletedSchema = z.object({ restoreUntil: z.string() })
const closedSchema = z.object({ reopenUntil: z.string() })
const reopenedSchema = z.object({})
const restoredSchema = z.object({ codeDropped: z.boolean() })
const demoDataSchema = z.object({
  project: z.object({ ...projectFields, ...demoFields, accountId: z.string() }),
})
const deletedDemoSchema = z.object({})
const accountDataSchema = z.object({ account: accountSchema })
const createdProjectDataSchema = z.object({ project: createdProjectSchema })
const projectDataSchema = z
  .object({
    project: projectDetailSchema,
    access: accessSchema,
    install: z.nullable(installStateSchema),
    /** Missing only while setup is pending. */
    menu: z.optional(menuSchema),
  })
  // Taken for "nothing is allowed", a missing answer would only make buttons disappear.
  .check(
    z.refine(
      ({ project, access, menu }) =>
        project.setupPending || (access.permissions !== undefined && menu !== undefined),
    ),
  )

export type ProjectSummary = z.infer<typeof projectSummarySchema>
export type Account = z.infer<typeof accountSchema>
export type DeletedProject = z.infer<typeof deletedProjectSchema>
export type ClosedAccount = z.infer<typeof closedAccountSchema>
/** Until when the company account can be opened again. */
export type Closing = z.infer<typeof closedSchema>
/** Until when it can be opened again. */
export type Deletion = z.infer<typeof deletedSchema>
/** Whether it came back without its code, which another project has by now. */
export type Restoration = z.infer<typeof restoredSchema>
/** The accounts, and whether the person could create one more now; the server decides again. */
export interface AccountList {
  readonly accounts: readonly Account[]
  readonly canCreateAccount: boolean
  readonly deletedProjects: readonly DeletedProject[]
  readonly closedAccounts: readonly ClosedAccount[]
}
export type AccountRole = z.infer<typeof accountSchema>['role']
export type CreatedProject = z.infer<typeof createdProjectSchema>
export type OpenedDemo = z.infer<typeof demoDataSchema>['project']
export type ProjectView = z.infer<typeof projectDataSchema>

type Label = Readonly<Record<string, string>>
export interface MenuView {
  readonly id: string
  readonly type: string
  readonly label: Label
  readonly description: Label | null
}
export interface MenuModule {
  readonly id: string
  readonly discipline: string | null
  readonly label: Label
  readonly views: readonly MenuView[]
}
export interface ProjectMenu {
  readonly disciplines: readonly { readonly id: string; readonly label: Label }[]
  readonly modules: readonly MenuModule[]
}

export interface CreateAccountInput {
  readonly id: string
  readonly name: string
}

export interface CreateProjectInput {
  readonly id: string
  readonly name: string
  readonly code: string | null
  readonly timezone: string
}

export interface DemoOpenInput {
  readonly id: string
  readonly timezone: string
  /** The language its name is written in. */
  readonly locale: 'tr' | 'en'
  /** The demo project whose place it takes. */
  readonly replaces?: string
}

/** The records are written within the request. */
export const DEMO_TIMEOUT_MS = 60_000

export interface ProjectsClient extends InstallClient, TemplatesClient, OperationsClient {
  list(): Promise<ApiResult<AccountList>>
  createAccount(input: CreateAccountInput): Promise<ApiResult<Account>>
  /** `name`: what the person wrote; the server compares it with the name of the account. */
  closeAccount(accountId: string, name: string): Promise<ApiResult<Closing>>
  reopenAccount(accountId: string): Promise<ApiResult<unknown>>
  createProject(accountId: string, input: CreateProjectInput): Promise<ApiResult<CreatedProject>>
  /** `name`: what the person wrote; the server compares it with the name of the project. */
  deleteProject(accountId: string, projectId: string, name: string): Promise<ApiResult<Deletion>>
  restoreProject(accountId: string, projectId: string): Promise<ApiResult<Restoration>>
  /** The demo project, full; the one that is there already, full or not. A lost answer is asked for once more. */
  openDemo(accountId: string, input: DemoOpenInput): Promise<ApiResult<OpenedDemo>>
  deleteDemo(accountId: string, projectId: string): Promise<ApiResult<unknown>>
  get(projectId: string): Promise<ApiResult<ProjectView>>
  /**
   * Tells of every request inside the project that was refused in a way that may mean that the
   * person's access, or the project, has changed; not of get() itself. Returns an unsubscribe.
   */
  onRefused(projectId: string, listener: () => void): () => void
}

const segment = encodeURIComponent

export function createProjectsClient(api: ApiClient): ProjectsClient {
  const inAccount = (accountId: string, projectId: string): string =>
    `/api/accounts/${segment(accountId)}/projects/${segment(projectId)}`
  return {
    ...createInstallClient(api),
    ...createTemplatesClient(api),
    ...createOperationsClient(api),
    list: () => api.request('GET', '/api/projects', listSchema),
    createAccount: async (input) =>
      pick(await api.request('POST', '/api/accounts', accountDataSchema, input), 'account'),
    closeAccount: (accountId, name) =>
      api.request('POST', `/api/accounts/${segment(accountId)}/close`, closedSchema, { name }),
    reopenAccount: (accountId) =>
      api.request('POST', `/api/accounts/${segment(accountId)}/reopen`, reopenedSchema, {}),
    createProject: async (accountId, input) =>
      pick(
        await api.request(
          'POST',
          `/api/accounts/${segment(accountId)}/projects`,
          createdProjectDataSchema,
          input,
        ),
        'project',
      ),
    deleteProject: (accountId, projectId, name) =>
      api.request('POST', `${inAccount(accountId, projectId)}/delete`, deletedSchema, { name }),
    restoreProject: (accountId, projectId) =>
      api.request('POST', `${inAccount(accountId, projectId)}/restore`, restoredSchema, {}),
    openDemo: async (accountId, input) => {
      const ask = (): Promise<ApiResult<z.infer<typeof demoDataSchema>>> =>
        api.request('POST', `/api/accounts/${segment(accountId)}/demo`, demoDataSchema, input, {
          timeoutMs: DEMO_TIMEOUT_MS,
        })
      const first = await ask()
      return pick(
        !first.ok && first.error.code === 'network_error' ? await ask() : first,
        'project',
      )
    },
    deleteDemo: (accountId, projectId) =>
      api.request(
        'POST',
        `/api/accounts/${segment(accountId)}/demo/${segment(projectId)}/delete`,
        deletedDemoSchema,
        {},
      ),
    get: (projectId) =>
      api.request('GET', `/api/projects/${segment(projectId)}`, projectDataSchema),
    onRefused: (projectId, listener) =>
      api.onRefused((path) => {
        if (path.startsWith(`/api/projects/${segment(projectId)}/`)) listener()
      }),
  }
}
