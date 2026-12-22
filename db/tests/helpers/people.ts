// Helpers for the tests of parties, invitations and who manages the people of a project (decision
// 0013, İş 3d-2a). Every value is made up (rule 9), role ids included: the functions find a role by
// its fields, never by its id (rule 1). The private helpers of 0014 and 0017 are called as the owner, the
// four functions as the application role.
import { randomBytes, randomUUID } from 'node:crypto'
import type pg from 'pg'
import { newUserWithSession } from './accounts.ts'
import type { User } from './accounts.ts'
import { install } from './install.ts'
import { newFirm } from './membership.ts'
import type { Firm } from './membership.ts'

/** The people functions the application role may run, with their identity arguments. */
export const PEOPLE_FUNCTIONS: Readonly<Record<string, string>> = {
  app_project_people_level: 'p_token_hash bytea, p_project_id uuid',
  app_project_roles: 'p_token_hash bytea, p_project_id uuid',
  app_party_add: 'p_token_hash bytea, p_project_id uuid, p_party_id uuid, p_name text, p_kind text',
  app_party_update:
    'p_token_hash bytea, p_project_id uuid, p_party_id uuid, p_name text, p_kind text',
  app_project_members: 'p_token_hash bytea, p_project_id uuid',
  app_project_member_set:
    'p_token_hash bytea, p_project_id uuid, p_member_id uuid, p_role_keys text[], ' +
    'p_party_id uuid, p_expect_active boolean',
  app_project_member_deactivate: 'p_token_hash bytea, p_project_id uuid, p_member_id uuid',
  app_project_join: 'p_token_hash bytea, p_project_id uuid, p_role_keys text[], p_party_id uuid',
  app_account_people: 'p_token_hash bytea, p_account_id uuid',
  app_account_person_remove: 'p_token_hash bytea, p_account_id uuid, p_user_id uuid',
  app_invitation_create:
    'p_token_hash bytea, p_project_id uuid, p_invitation_id uuid, p_email text, ' +
    'p_role_keys text[], p_party_id uuid, p_invite_token_hash bytea',
  app_invitation_revoke: 'p_token_hash bytea, p_project_id uuid, p_invitation_id uuid',
  app_project_invitations: 'p_token_hash bytea, p_project_id uuid',
  app_invitation_preview: 'p_invite_key bytea, p_ip_key bytea',
  app_invitation_accept: 'p_token_hash bytea, p_invite_key bytea, p_ip_key bytea',
}

/** The private people routines: neither the application nor PUBLIC may run them. */
export const PEOPLE_HELPERS: Readonly<Record<string, string>> = {
  invitation_frozen: '',
  app_definition_roles: 'p_project_id uuid',
  app_role_is_restricted: 'p_role jsonb',
  app_role_needs_party: 'p_role jsonb',
  app_roles_restricted: 'p_project_id uuid, p_role_keys text[]',
  app_people_level: 'p_user uuid, p_project_id uuid',
  app_person_is_removed: 'p_user uuid, p_account uuid',
  app_restricted_invitation_waits: 'p_project_id uuid, p_email text',
  app_member_touchable: 'p_actor uuid, p_level text, p_project_id uuid, p_user uuid',
  app_role_check:
    'p_project_id uuid, p_role_keys text[], p_party_id uuid, p_level text, p_party_required boolean',
  app_people_lock: 'p_token_hash bytea, p_project_id uuid',
  app_people_log:
    'p_project_id uuid, p_actor uuid, p_source_ref text, p_action text, p_before jsonb, ' +
    'p_after jsonb, p_event_id uuid',
  app_invitations_withdraw:
    'p_project_ids uuid[], p_email text, p_sender uuid, p_actor uuid, p_event_id uuid',
  app_party_args: 'p_name text, p_kind text',
  app_member_detail: 'p_role_keys text[], p_party_id uuid, p_active boolean',
  app_account_open_invitations: 'p_account uuid',
  app_member_activate:
    'p_project_id uuid, p_user uuid, p_role_keys text[], p_party_id uuid, p_actor uuid, ' +
    'p_action text',
  app_invitation_state: 'p_invitation_id uuid',
  app_invitation_miss: 'p_ip_key bytea',
}

export type RoleFields = Readonly<Record<string, unknown>>

/** A role without any power over the project, for every kind of party; undefined drops a field. */
export function plainRole(over: RoleFields = {}): RoleFields {
  const fields: RoleFields = {
    label: { tr: 'Örnek rol', en: 'Sample role' },
    definition: 'none',
    ai_spend: false,
    manage_users: false,
    party_kind: 'any',
    party_scope: 'all',
    ...over,
  }
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined))
}

/** The roles most tests use. `boss` is the one an installation gives; `lead` makes a manager. */
export const ROLES = {
  boss: plainRole({ definition: 'edit', ai_spend: true, manage_users: true }),
  lead: plainRole({ manage_users: true }),
  editor: plainRole({ definition: 'edit' }),
  viewer: plainRole({ definition: 'view' }),
  main_qc: plainRole({ party_kind: 'main_contractor' }),
  client_qc: plainRole({ party_kind: 'client' }),
  sub_qc: plainRole({ party_kind: 'subcontractor', party_scope: 'own' }),
} as const

/** A new account with one project in which these roles are the current definition. */
export async function installedFirm(
  app: pg.ClientBase,
  roles: Readonly<Record<string, unknown>> = ROLES,
): Promise<Firm> {
  const at = await newFirm(app)
  const document = { schema_version: 1, roles: { boss: ROLES.boss, ...roles } }
  await install(app, at.boss, at, document)
  return at
}

export interface MemberFields {
  readonly roles?: readonly string[]
  readonly partyId?: string | null
  readonly active?: boolean
}

/** A new user with a membership of the project, written by the owner. */
export async function memberOf(
  app: pg.ClientBase,
  owner: pg.ClientBase,
  at: Firm,
  over: MemberFields = {},
): Promise<User> {
  const user = await newUserWithSession(app)
  await owner.query(
    `insert into project_member (account_id, project_id, user_id, role_keys, party_id, active,
                                 created_by)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      at.accountId,
      at.projectId,
      user.id,
      over.roles ?? [],
      over.partyId ?? null,
      over.active ?? true,
      at.boss.id,
    ],
  )
  return user
}

export type PartyKind = 'main_contractor' | 'subcontractor' | 'client' | 'third_party'

export interface PartyArgs {
  readonly id?: string | null
  readonly name?: string | null
  readonly kind?: string | null
}

async function partyCall(
  client: pg.ClientBase,
  fn: 'app_party_add' | 'app_party_update',
  token: Buffer | null,
  projectId: string | null,
  a: PartyArgs,
): Promise<string> {
  const r = await client.query<{ outcome: string }>(`select * from ${fn}($1, $2, $3, $4, $5)`, [
    token,
    projectId,
    a.id === undefined ? randomUUID() : a.id,
    a.name === undefined ? 'Örnek Taraf' : a.name,
    a.kind === undefined ? 'subcontractor' : a.kind,
  ])
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined || Object.keys(row).length !== 1) {
    throw new Error(`${fn}: not one row with an outcome`)
  }
  return row.outcome
}

export type PartyCall = (
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
  a?: PartyArgs,
) => Promise<string>

export const partyAdd: PartyCall = (client, token, projectId, a = {}) =>
  partyCall(client, 'app_party_add', token, projectId, a)

export const partyUpdate: PartyCall = (client, token, projectId, a = {}) =>
  partyCall(client, 'app_party_update', token, projectId, a)

/** Adds a party through the function and returns its id; fails the test if it is not created. */
export async function newParty(
  app: pg.ClientBase,
  at: Firm,
  kind: PartyKind = 'subcontractor',
): Promise<string> {
  const id = randomUUID()
  const outcome = await partyAdd(app, at.boss.token, at.projectId, {
    id,
    name: `Taraf ${id}`,
    kind,
  })
  if (outcome !== 'created') throw new Error(`party: ${outcome}`)
  return id
}

export async function peopleLevel(
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
): Promise<string | null> {
  const r = await client.query<{ level: string | null }>(
    'select l.level from app_project_people_level($1, $2) as l(level)',
    [token, projectId],
  )
  if (r.rows.length !== 1 || r.rows[0] === undefined) throw new Error('level: not one row')
  return r.rows[0].level
}

export interface ProjectRole {
  readonly role_key: string
  readonly label: unknown
  readonly party_kind: string
  readonly needs_party: boolean
  readonly sees_all: boolean
  readonly restricted: boolean
  readonly assignable: boolean
  readonly admin: boolean
}

export async function projectRoles(
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
): Promise<readonly ProjectRole[]> {
  return (
    await client.query<ProjectRole>('select * from app_project_roles($1, $2)', [token, projectId])
  ).rows
}

export interface InvitationFields {
  readonly email: string
  readonly roles?: readonly string[]
  readonly partyId: string
  readonly by?: string
  /** How long from now it stays usable; negative for an expired one. */
  readonly expiresIn?: string
  /** What the table keeps of the key; random when nobody will use it. */
  readonly tokenHash?: Buffer
}

/** An invitation written by the owner, past the rules of app_invitation_create. */
export async function invite(owner: pg.ClientBase, at: Firm, f: InvitationFields): Promise<string> {
  const id = randomUUID()
  await owner.query(
    `insert into invitation (id, account_id, project_id, email, role_keys, party_id, token_hash,
                             expires_at, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, now() + $8::interval, $9)`,
    [
      id,
      at.accountId,
      at.projectId,
      f.email,
      f.roles ?? ['viewer'],
      f.partyId,
      f.tokenHash ?? randomBytes(32),
      f.expiresIn ?? '7 days',
      f.by ?? at.boss.id,
    ],
  )
  return id
}

export async function emailOf(owner: pg.ClientBase, user: User): Promise<string> {
  const r = await owner.query<{ email: string }>('select email from app_user where id = $1', [
    user.id,
  ])
  const found = r.rows[0]?.email
  if (found === undefined) throw new Error('no such user')
  return found
}

export interface StoredOperation {
  readonly project_id: string
  readonly account_id: string
  readonly actor_id: string
  readonly created_by: string
  readonly source_ref: string
  readonly record_count: number
  readonly detail: Readonly<Record<string, unknown>>
}

/** The membership operations of these projects, in the order of what they are about. */
export async function membershipOperations(
  owner: pg.ClientBase,
  ...projectIds: readonly string[]
): Promise<readonly StoredOperation[]> {
  return (
    await owner.query<StoredOperation>(
      `select project_id, account_id, actor_id, created_by, source_ref, record_count, detail
         from operation where project_id = any($1::uuid[]) and kind = 'membership'
        order by source_ref, id`,
      [projectIds],
    )
  ).rows
}
