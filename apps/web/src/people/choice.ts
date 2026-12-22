import type { FieldError, PartyKind } from '../api/contract.ts'
import type {
  Member,
  Party,
  ProjectPeople,
  ProjectRole,
  RoleChoice,
} from '../api/project-people-client.ts'

// Choosing a party and roles for someone. Whether a role may be given at all, needs a party, shows
// every party's records or carries management permission is the server's word (assignable,
// needsParty, seesAll, restricted); here it is only put next to what the person chose.

export const NO_CHOICE: RoleChoice = { roleKeys: [], partyId: null }

/** Roles come after the party: only those for its kind can go with it (decision 0013, §13). */
export const suits = (role: ProjectRole, party: Party | null): boolean =>
  party === null || role.partyKind === 'any' || role.partyKind === party.kind

export const partyOf = (parties: readonly Party[], id: string | null): Party | null =>
  parties.find((party) => party.id === id) ?? null

/** Why a role cannot be chosen now; null when it can. */
export type Blocked = 'restricted' | 'party_kind' | 'needs_party'

export function blockedBy(role: ProjectRole, party: Party | null): Blocked | null {
  if (!role.assignable) return 'restricted'
  if (!suits(role, party)) return 'party_kind'
  return party === null && role.needsParty ? 'needs_party' : null
}

/** The choice without what is gone from the project, or cannot go with the party. */
export function possible(people: ProjectPeople, choice: RoleChoice): RoleChoice {
  const party = partyOf(people.parties, choice.partyId)
  return {
    partyId: party?.id ?? null,
    roleKeys: people.roles
      .filter((role) => choice.roleKeys.includes(role.key) && blockedBy(role, party) === null)
      .map((role) => role.key),
  }
}

const keysOf = (
  people: ProjectPeople,
  roleKeys: readonly string[],
  which: (role: ProjectRole) => boolean,
): readonly string[] =>
  people.roles.filter((role) => roleKeys.includes(role.key) && which(role)).map((role) => role.key)

/**
 * The roles of a choice that `possible` leaves out only because of the party: it is missing, or of
 * another kind. A membership from before decision 45 can be like that.
 */
export function heldByParty(people: ProjectPeople, choice: RoleChoice): readonly string[] {
  const party = partyOf(people.parties, choice.partyId)
  return keysOf(people, choice.roleKeys, (role) => {
    const reason = blockedBy(role, party)
    return reason === 'party_kind' || reason === 'needs_party'
  })
}

/** The roles that give this member nothing, because they have no party (app_role_needs_party). */
export const idleRoles = (people: ProjectPeople, member: Member): readonly string[] =>
  member.active && member.partyId === null
    ? keysOf(people, member.roleKeys, (role) => role.needsParty)
    : []

export const toggled = (choice: RoleChoice, key: string): RoleChoice => ({
  ...choice,
  roleKeys: choice.roleKeys.includes(key)
    ? choice.roleKeys.filter((other) => other !== key)
    : [...choice.roleKeys, key],
})

/** Parties that see everything anyway; a role that does the same is no surprise there. */
const SEE_ALL_KINDS: ReadonlySet<PartyKind> = new Set(['main_contractor', 'client'])

/** Someone from another kind of party would see every party's records: asks for a tick (§3). */
export function asksAboutSeeingAll(people: ProjectPeople, choice: RoleChoice): boolean {
  const party = partyOf(people.parties, choice.partyId)
  if (party === null || SEE_ALL_KINDS.has(party.kind)) return false
  return people.roles.some((role) => role.seesAll && choice.roleKeys.includes(role.key))
}

/** Instant feedback only. The roles are on screen once there is a party, so one thing at a time. */
export function checkChoice(choice: RoleChoice, partyOptional: boolean): readonly FieldError[] {
  if (choice.partyId === null && !partyOptional) return [{ field: 'partyId', rule: 'required' }]
  return choice.roleKeys.length === 0 ? [{ field: 'roleKeys', rule: 'required' }] : []
}

/** Whether somebody with these roles may change the roles; one that waits for a party gives nothing. */
const manages = (people: ProjectPeople, { roleKeys, partyId }: RoleChoice): boolean =>
  people.roles.some(
    (role) => role.admin && roleKeys.includes(role.key) && !(role.needsParty && partyId === null),
  )

/**
 * Whether this member is the last active one who may change the roles (decision 0014, section 13)
 * and no longer could. `stays` is what they have afterwards; nothing when they leave.
 */
export function leavesNoManager(
  people: ProjectPeople,
  member: Member,
  stays: RoleChoice = NO_CHOICE,
): boolean {
  if (!member.active || !manages(people, member) || manages(people, stays)) return false
  return !people.members.some(
    (other) => other.id !== member.id && other.active && manages(people, other),
  )
}

const sorted = (keys: readonly string[]): string => [...keys].sort().join(' ')

/** The member already has exactly this. */
export const hasChoice = (member: Member, choice: RoleChoice): boolean =>
  member.active &&
  member.partyId === choice.partyId &&
  sorted(member.roleKeys) === sorted(choice.roleKeys)

const DAY_MS = 24 * 60 * 60 * 1000

/** Whole days an open invitation has left; the last day counts as one. */
export function daysLeft(expiresAt: string, now: number): number {
  const days = Math.ceil((new Date(expiresAt).getTime() - now) / DAY_MS)
  return days > 1 ? days : 1
}
