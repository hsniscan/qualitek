import { z } from 'zod/mini'
import type { ApiClient } from './api-client.ts'
import { ACCOUNT_EVENT_ACTIONS, type ApiResult } from './contract.ts'
import { labelSchema } from './install-client.ts'
import { partySchema } from './project-people-client.ts'

// The people of a company account: its owners, everyone in its projects and what the owners did
// (decision 0013, section 12). Only an account owner gets an answer.

const accountPersonProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Whether this person's membership in the project is active. */
  active: z.boolean(),
  /** A deleted project: who leaves the company account leaves it too, but it opens nowhere. */
  deleted: z.boolean(),
  party: z.nullable(partySchema),
  /** Labels come with the roles: every project has a definition of its own. */
  roles: z.array(z.object({ key: z.string(), label: labelSchema })),
  /** The only active member of the project who may manage it; never in a deleted one. */
  soleManager: z.boolean(),
})

const accountPersonSchema = z.object({
  userId: z.string(),
  displayName: z.string(),
  email: z.string(),
  isOwner: z.boolean(),
  /** An owner, or an active member of at least one project that is not deleted. */
  active: z.boolean(),
  personRemoved: z.boolean(),
  /** Invitations made to or by this person that removing them would withdraw. */
  openInvitations: z.number(),
  projects: z.array(accountPersonProjectSchema),
})

const accountEventSchema = z.object({
  id: z.string(),
  action: z.enum(ACCOUNT_EVENT_ACTIONS),
  createdAt: z.string(),
  /** Who did it. */
  actorName: z.string(),
  /** Whom it was about. */
  personName: z.string(),
})

const accountPeopleSchema = z.object({
  people: z.array(accountPersonSchema),
  /** Newest first. */
  events: z.array(accountEventSchema),
})

/** How many memberships were closed and invitations withdrawn. */
const removedPersonSchema = z.object({ projects: z.number(), invitations: z.number() })

export type AccountPersonProject = z.infer<typeof accountPersonProjectSchema>
export type AccountPerson = z.infer<typeof accountPersonSchema>
export type AccountEvent = z.infer<typeof accountEventSchema>
export type AccountPeople = z.infer<typeof accountPeopleSchema>
export type RemovedPerson = z.infer<typeof removedPersonSchema>

export interface AccountPeopleClient {
  accountPeople(accountId: string): Promise<ApiResult<AccountPeople>>
  addOwner(accountId: string, userId: string): Promise<ApiResult<unknown>>
  removeOwner(accountId: string, userId: string): Promise<ApiResult<unknown>>
  /** Out of the company account and every one of its projects. */
  removePerson(accountId: string, userId: string): Promise<ApiResult<RemovedPerson>>
}

export function createAccountPeopleClient(api: ApiClient): AccountPeopleClient {
  const base = (accountId: string): string => `/api/accounts/${encodeURIComponent(accountId)}`
  return {
    accountPeople: (accountId) =>
      api.request('GET', `${base(accountId)}/people`, accountPeopleSchema),
    addOwner: (accountId, userId) =>
      api.request('POST', `${base(accountId)}/owners/add`, z.unknown(), { userId }),
    removeOwner: (accountId, userId) =>
      api.request('POST', `${base(accountId)}/owners/remove`, z.unknown(), { userId }),
    removePerson: (accountId, userId) =>
      api.request('POST', `${base(accountId)}/people/remove`, removedPersonSchema, { userId }),
  }
}
