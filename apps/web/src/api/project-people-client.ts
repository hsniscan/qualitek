import { z } from 'zod/mini'
import type { ApiClient } from './api-client.ts'
import {
  INVITATION_STATES,
  PARTY_KINDS,
  PEOPLE_LEVELS,
  ROLE_PARTY_KINDS,
  type ApiResult,
  type PartyKind,
} from './contract.ts'
import { labelSchema } from './install-client.ts'
import { pick } from './pick.ts'

// The people of one project: members, invitations and parties (decision 0013, section 12).

export const partySchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(PARTY_KINDS),
})

/** What the server says about a role; the page never works any of it out itself (rule 6). */
const projectRoleSchema = z.object({
  key: z.string(),
  label: labelSchema,
  partyKind: z.enum(ROLE_PARTY_KINDS),
  needsParty: z.boolean(),
  /** Holds the records of every party, not only its own: the page warns. */
  seesAll: z.boolean(),
  /** Carries management permission: only the account owner gives or takes it. */
  restricted: z.boolean(),
  /** Whether the person asking may give this role. */
  assignable: z.boolean(),
  /** Whoever has it may change the roles; missing in the answer of an older server. */
  admin: z.optional(z.boolean()),
})

const memberSchema = z.object({
  id: z.string(),
  userId: z.string(),
  displayName: z.string(),
  email: z.string(),
  /** May name a role the definition no longer has (an inactive member). */
  roleKeys: z.array(z.string()),
  /** Null only for an account owner. */
  partyId: z.nullable(z.string()),
  active: z.boolean(),
  isAccountOwner: z.boolean(),
  /** Removed from the company account: only the account owner can bring this person back. */
  personRemoved: z.boolean(),
  activatedAt: z.string(),
  /** Whether the person asking may change this member. */
  canChange: z.boolean(),
})

const invitationSchema = z.object({
  id: z.string(),
  /** Null once hidden (decision 0013, section 2). */
  email: z.nullable(z.string()),
  roleKeys: z.array(z.string()),
  partyId: z.string(),
  state: z.enum(INVITATION_STATES),
  createdAt: z.string(),
  expiresAt: z.string(),
  /** Whether the person asking may withdraw or renew it; false once accepted or withdrawn. */
  canChange: z.boolean(),
})

const projectPeopleSchema = z.object({
  level: z.enum(PEOPLE_LEVELS),
  members: z.array(memberSchema),
  invitations: z.array(invitationSchema),
  parties: z.array(partySchema),
  roles: z.array(projectRoleSchema),
})

const createdInvitationSchema = z.object({
  invitation: invitationSchema,
  /** Only in the first answer; a repeat of the same request cannot show it again. */
  link: z.nullable(z.string()),
  /** An earlier invitation to the same address was withdrawn. */
  replaced: z.boolean(),
})

const partyDataSchema = z.object({ party: partySchema })
const memberDataSchema = z.object({ member: memberSchema })

export type Party = z.infer<typeof partySchema>
export type ProjectRole = z.infer<typeof projectRoleSchema>
export type Member = z.infer<typeof memberSchema>
export type Invitation = z.infer<typeof invitationSchema>
export type ProjectPeople = z.infer<typeof projectPeopleSchema>
export type CreatedInvitation = z.infer<typeof createdInvitationSchema>

export interface PartyInput {
  /** Made here; a repeat with the same id and values is the same party. */
  readonly id: string
  readonly name: string
  readonly kind: PartyKind
}

export interface PartyChange {
  readonly partyId: string
  readonly name: string
  readonly kind: PartyKind
}

export interface RoleChoice {
  readonly roleKeys: readonly string[]
  /** Null is accepted only for an active account owner. */
  readonly partyId: string | null
}

export interface InvitationInput {
  /** Made here; a new one whenever a field of the form changes. */
  readonly id: string
  readonly email: string
  readonly roleKeys: readonly string[]
  readonly partyId: string
}

export interface MemberChange extends RoleChoice {
  readonly memberId: string
  /**
   * Whether the member was active when the form was opened. The server refuses with state_changed
   * when that is no longer so: changing the role of someone who has been removed in the meantime
   * would let them in again.
   */
  readonly expectActive: boolean
}

export interface ProjectPeopleClient {
  projectPeople(projectId: string): Promise<ApiResult<ProjectPeople>>
  addParty(projectId: string, input: PartyInput): Promise<ApiResult<Party>>
  updateParty(projectId: string, input: PartyChange): Promise<ApiResult<Party>>
  invite(projectId: string, input: InvitationInput): Promise<ApiResult<CreatedInvitation>>
  revokeInvitation(projectId: string, invitationId: string): Promise<ApiResult<unknown>>
  /** Role and party; on an inactive member the same call makes the member active again. */
  updateMember(projectId: string, input: MemberChange): Promise<ApiResult<Member>>
  deactivateMember(projectId: string, memberId: string): Promise<ApiResult<unknown>>
  /** The account owner takes a role for themselves. */
  joinProject(projectId: string, input: RoleChoice): Promise<ApiResult<Member>>
}

export function createProjectPeopleClient(api: ApiClient): ProjectPeopleClient {
  const base = (projectId: string): string => `/api/projects/${encodeURIComponent(projectId)}`
  return {
    projectPeople: (projectId) =>
      api.request('GET', `${base(projectId)}/people`, projectPeopleSchema),
    addParty: async (projectId, input) =>
      pick(
        await api.request('POST', `${base(projectId)}/parties`, partyDataSchema, input),
        'party',
      ),
    updateParty: async (projectId, input) =>
      pick(
        await api.request('POST', `${base(projectId)}/parties/update`, partyDataSchema, input),
        'party',
      ),
    invite: (projectId, input) =>
      api.request('POST', `${base(projectId)}/invitations`, createdInvitationSchema, input),
    revokeInvitation: (projectId, invitationId) =>
      api.request('POST', `${base(projectId)}/invitations/revoke`, z.unknown(), { invitationId }),
    updateMember: async (projectId, input) =>
      pick(
        await api.request('POST', `${base(projectId)}/members/update`, memberDataSchema, input),
        'member',
      ),
    deactivateMember: (projectId, memberId) =>
      api.request('POST', `${base(projectId)}/members/deactivate`, z.unknown(), { memberId }),
    joinProject: async (projectId, input) =>
      pick(
        await api.request('POST', `${base(projectId)}/members/join`, memberDataSchema, input),
        'member',
      ),
  }
}
