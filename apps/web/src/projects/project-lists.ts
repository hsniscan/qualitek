import type { Account, ProjectSummary } from '../api/projects-client.ts'

// How the projects of the accounts are put in order on the pages that list them.

export interface AccountGroups {
  /** The person owns the company account. */
  readonly own: readonly Account[]
  /** Somebody else's: the person was invited to its projects. */
  readonly shared: readonly Account[]
}

export const groupAccounts = (accounts: readonly Account[]): AccountGroups => ({
  own: accounts.filter(({ role }) => role === 'owner'),
  shared: accounts.filter(({ role }) => role !== 'owner'),
})

/** The projects an account shows: none unless it is active. */
export const shownProjects = ({ status, projects }: Account): readonly ProjectSummary[] =>
  status === 'active' ? projects : []

export interface ProjectLists<T> {
  readonly current: readonly T[]
  readonly archived: readonly T[]
}

/** Archived projects go under a heading of their own at the end of the card. */
export const splitArchived = <T>(
  list: readonly T[],
  projectOf: (item: T) => ProjectSummary,
): ProjectLists<T> => ({
  current: list.filter((item) => projectOf(item).status !== 'archived'),
  archived: list.filter((item) => projectOf(item).status === 'archived'),
})
