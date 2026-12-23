// The answers of the people and invitation routes (decision 0013 §12) and the database columns
// they are read from (§9). Each schema reads one row and gives the object the page expects: every
// field of the table is there, null where the table says it may be empty.
import { z } from 'zod'
import { count, label, time, uuid } from './rows.ts'

export const PEOPLE_LEVELS = ['owner', 'manager'] as const
export type PeopleLevel = (typeof PEOPLE_LEVELS)[number]

export const PARTY_KINDS = ['main_contractor', 'subcontractor', 'client', 'third_party'] as const
export type PartyKind = (typeof PARTY_KINDS)[number]

const ROLE_PARTY_KINDS = [...PARTY_KINDS, 'any'] as const
const INVITATION_STATES = ['open', 'accepted', 'revoked', 'expired'] as const
const EVENT_ACTIONS = ['owner_added', 'owner_removed', 'person_removed', 'person_restored'] as const

/** null: nothing at all. */
export const levelRow = z.object({ level: z.enum(PEOPLE_LEVELS).nullable() })

export const partyRow = z.object({ id: uuid, name: z.string(), kind: z.enum(PARTY_KINDS) })
export type Party = z.output<typeof partyRow>

export const memberRow = z
  .object({
    member_id: uuid,
    user_id: uuid,
    display_name: z.string(),
    email: z.string(),
    role_keys: z.array(z.string()),
    party_id: uuid.nullable(),
    active: z.boolean(),
    is_account_owner: z.boolean(),
    person_removed: z.boolean(),
    activated_at: time,
    can_change: z.boolean(),
  })
  .transform((row) => ({
    id: row.member_id,
    userId: row.user_id,
    displayName: row.display_name,
    email: row.email,
    roleKeys: row.role_keys,
    partyId: row.party_id,
    active: row.active,
    isAccountOwner: row.is_account_owner,
    personRemoved: row.person_removed,
    activatedAt: row.activated_at,
    canChange: row.can_change,
  }))
export type Member = z.output<typeof memberRow>

export const invitationRow = z
  .object({
    invitation_id: uuid,
    /** Empty once hidden (§2). */
    email: z.string().nullable(),
    role_keys: z.array(z.string()),
    party_id: uuid,
    state: z.enum(INVITATION_STATES),
    created_at: time,
    expires_at: time,
    can_change: z.boolean(),
  })
  .transform((row) => ({
    id: row.invitation_id,
    email: row.email,
    roleKeys: row.role_keys,
    partyId: row.party_id,
    state: row.state,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    canChange: row.can_change,
  }))
export type Invitation = z.output<typeof invitationRow>

export const roleRow = z
  .object({
    role_key: z.string(),
    label,
    party_kind: z.enum(ROLE_PARTY_KINDS),
    needs_party: z.boolean(),
    sees_all: z.boolean(),
    restricted: z.boolean(),
    assignable: z.boolean(),
    /** Whoever has it may change the roles (app_role_is_admin, decision 0014 §13). */
    admin: z.boolean(),
  })
  .transform((row) => ({
    key: row.role_key,
    label: row.label,
    partyKind: row.party_kind,
    needsParty: row.needs_party,
    seesAll: row.sees_all,
    restricted: row.restricted,
    assignable: row.assignable,
    admin: row.admin,
  }))
export type ProjectRole = z.output<typeof roleRow>

/**
 * A role a person holds in one of the account's projects. Its label is null when the project's
 * definition no longer has the role; the page shows the key of a role whose label has no text.
 */
const heldRole = z
  .object({ key: z.string(), label: label.nullable() })
  .transform((role) => ({ key: role.key, label: role.label ?? {} }))

/** One element of the `projects` jsonb column of app_account_people. */
const personProject = z
  .object({
    id: uuid,
    name: z.string(),
    active: z.boolean(),
    /** In the trash (decision 0026): taking the person out ends their membership there too. */
    deleted: z.boolean(),
    party: partyRow.nullable(),
    roles: z.array(heldRole),
    sole_manager: z.boolean(),
  })
  .transform((project) => ({
    id: project.id,
    name: project.name,
    active: project.active,
    deleted: project.deleted,
    party: project.party,
    roles: project.roles,
    soleManager: project.sole_manager,
  }))

export const personRow = z
  .object({
    user_id: uuid,
    display_name: z.string(),
    email: z.string(),
    is_owner: z.boolean(),
    active: z.boolean(),
    person_removed: z.boolean(),
    open_invitations: count,
    projects: z.array(personProject),
  })
  .transform((row) => ({
    userId: row.user_id,
    displayName: row.display_name,
    email: row.email,
    isOwner: row.is_owner,
    active: row.active,
    personRemoved: row.person_removed,
    openInvitations: row.open_invitations,
    projects: row.projects,
  }))
export type AccountPerson = z.output<typeof personRow>

export const eventRow = z
  .object({
    event_id: uuid,
    action: z.enum(EVENT_ACTIONS),
    created_at: time,
    user_name: z.string(),
    actor_name: z.string(),
  })
  .transform((row) => ({
    id: row.event_id,
    action: row.action,
    createdAt: row.created_at,
    actorName: row.actor_name,
    personName: row.user_name,
  }))
export type AccountEvent = z.output<typeof eventRow>

/** How many memberships were closed and invitations withdrawn. */
export const removedPersonRow = z.object({ projects: count, invitations: count })
export type RemovedPerson = z.output<typeof removedPersonRow>

/**
 * The mask of decision 0013 §5 (`a•••@o•••`), made by the database. Checked because this is the
 * one answer anyone holding the link can read: a full address must not leave the server here.
 */
const MASKED_EMAIL = /^[!-~]•••@[!-~]•••$/

/**
 * A role the project's definition no longer has comes without a label and is left out: the person
 * still sees the invitation, and accepting it says that it is out of date (§6).
 */
const roleLabels = z
  .array(label.nullable())
  .transform((labels) => labels.filter((found) => found !== null))

export const previewRow = z
  .object({
    account_name: z.string(),
    project_name: z.string(),
    role_labels: roleLabels,
    party_name: z.string(),
    masked_email: z.string().regex(MASKED_EMAIL),
    expires_at: time,
    timezone: z.string(),
  })
  .transform((row) => ({
    accountName: row.account_name,
    projectName: row.project_name,
    roleLabels: row.role_labels,
    partyName: row.party_name,
    maskedEmail: row.masked_email,
    expiresAt: row.expires_at,
    timezone: row.timezone,
  }))
export type InvitationDetails = z.output<typeof previewRow>
