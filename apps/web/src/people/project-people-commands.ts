import type { ApiResult, PartyKind } from '../api/contract.ts'
import type {
  CreatedInvitation,
  Member,
  Party,
  ProjectPeopleClient,
  RoleChoice,
} from '../api/project-people-client.ts'
import { hasChoice } from './choice.ts'
import { settle } from './settle.ts'
import type { RefreshProjectPeople } from './use-project-people.ts'

export interface PartyValues {
  readonly name: string
  readonly kind: PartyKind
}

export interface InvitationValues {
  readonly email: string
  readonly roleKeys: readonly string[]
  readonly partyId: string
}

/** What can be done to the people of a project; each ends with the list read again. */
export interface ProjectPeopleCommands {
  readonly invite: (id: string, values: InvitationValues) => Promise<ApiResult<CreatedInvitation>>
  readonly revoke: (invitationId: string) => Promise<ApiResult<unknown>>
  readonly addParty: (id: string, values: PartyValues) => Promise<ApiResult<Party>>
  readonly changeParty: (partyId: string, values: PartyValues) => Promise<ApiResult<Party>>
  /**
   * On an inactive member this makes the member active again. `member` is the one the form was
   * opened for: the server refuses when they have left, or come back, since then.
   */
  readonly changeMember: (member: Member, choice: RoleChoice) => Promise<ApiResult<Member>>
  readonly deactivate: (memberId: string) => Promise<ApiResult<unknown>>
  readonly join: (userId: string, choice: RoleChoice) => Promise<ApiResult<Member>>
}

export function projectPeopleCommands(
  client: ProjectPeopleClient,
  projectId: string,
  refresh: RefreshProjectPeople,
): ProjectPeopleCommands {
  return {
    invite: async (id, values) => {
      const sent = await client.invite(projectId, { id, ...values })
      if (sent.ok) {
        // The link is only in this answer: it is shown at once, whatever reading the list gives.
        void refresh({ keep: true })
        return sent
      }
      return settle(sent, refresh, ({ people }) => {
        const invitation = people.invitations.find((item) => item.id === id)
        return invitation?.state === 'open' ? { invitation, link: null, replaced: false } : null
      })
    },

    revoke: async (invitationId) =>
      settle<unknown, { people: { invitations: readonly { id: string; state: string }[] } }>(
        await client.revokeInvitation(projectId, invitationId),
        refresh,
        ({ people }) =>
          people.invitations.find(({ id, state }) => id === invitationId && state === 'revoked') ??
          null,
      ),

    addParty: async (id, values) =>
      settle(
        await client.addParty(projectId, { id, ...values }),
        refresh,
        ({ people }) => people.parties.find((party) => party.id === id) ?? null,
      ),

    changeParty: async (partyId, values) =>
      settle(
        await client.updateParty(projectId, { partyId, ...values }),
        refresh,
        ({ people }) =>
          people.parties.find(
            ({ id, name, kind }) =>
              id === partyId && name === values.name.trim() && kind === values.kind,
          ) ?? null,
      ),

    changeMember: async ({ id, active }, choice) =>
      settle(
        await client.updateMember(projectId, { memberId: id, expectActive: active, ...choice }),
        refresh,
        ({ people }) =>
          people.members.find((member) => member.id === id && hasChoice(member, choice)) ?? null,
      ),

    deactivate: async (memberId) =>
      settle<unknown, { people: { members: readonly { id: string; active: boolean }[] } }>(
        await client.deactivateMember(projectId, memberId),
        refresh,
        ({ people }) =>
          people.members.some(({ id, active }) => id === memberId && active) ? null : true,
      ),

    // Being a member is what was asked for, also when another window was faster.
    join: async (userId, choice) =>
      settle(
        await client.joinProject(projectId, choice),
        refresh,
        ({ people }) =>
          people.members.find((member) => member.userId === userId && member.active) ?? null,
      ),
  }
}
