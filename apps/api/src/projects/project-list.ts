// The list of company accounts and projects as GET /api/projects answers it (decision 0011 §6).
import type { AccountRole } from '@qualitek/db/query'
import { isAccountOwner } from './account-owner.ts'
import type {
  AccountStatus,
  MyAccount,
  MyClosedAccount,
  MyDeletedProject,
  MyProject,
} from './project-store.ts'

/** For the page only: the database functions decide again. */
export const canCreateProject = (role: AccountRole | null, status: AccountStatus): boolean =>
  isAccountOwner(role) && status === 'active'

export const projectListItem = (p: MyProject): object => ({
  id: p.id,
  name: p.name,
  code: p.code,
  timezone: p.timezone,
  status: p.status,
  setupPending: !p.hasDefinition,
  createdAt: p.createdAt.toISOString(),
  isDemo: p.isDemo,
  demoReady: p.demoReady,
})

const deletedItem = (p: MyDeletedProject): object => ({
  id: p.id,
  accountId: p.accountId,
  accountName: p.accountName,
  name: p.name,
  code: p.code,
  timezone: p.timezone,
  restoreUntil: p.restoreUntil.toISOString(),
  canRestore: p.canRestore,
})

/** Accounts in the database's order, each with its projects in the database's order. */
export function projectList(
  accounts: readonly MyAccount[],
  projects: readonly MyProject[],
  deleted: readonly MyDeletedProject[],
  closed: readonly MyClosedAccount[],
  {
    canCreateAccount,
    hasSample,
  }: { readonly canCreateAccount: boolean; readonly hasSample: boolean },
): object {
  // One closed between the two calls is a closed one.
  const shut = new Set(closed.map(({ id }) => id))
  const open = accounts.filter(({ id }) => !shut.has(id))
  const byAccount = new Map<string, MyProject[]>(open.map((a) => [a.id, []]))
  // A project whose account is missing from the first answer (a change between the two calls)
  // is left out rather than shown without its account.
  // One deleted between the two calls is a deleted one.
  const gone = new Set(deleted.map(({ id }) => id))
  for (const project of projects) {
    if (!gone.has(project.id)) byAccount.get(project.accountId)?.push(project)
  }
  return {
    canCreateAccount,
    accounts: open.map((a) => {
      const own = byAccount.get(a.id) ?? []
      const mayCreate = canCreateProject(a.role, a.status)
      return {
        id: a.id,
        name: a.name,
        status: a.status,
        role: a.role,
        canCreateProject: mayCreate,
        // an owner sees every project of the account
        canOpenDemo: mayCreate && hasSample && !own.some(({ isDemo }) => isDemo),
        projects: own.map(projectListItem),
      }
    }),
    deletedProjects: deleted.map(deletedItem),
    closedAccounts: closed.map(({ id, name, reopenUntil }) => ({
      id,
      name,
      reopenUntil: reopenUntil.toISOString(),
    })),
  }
}
