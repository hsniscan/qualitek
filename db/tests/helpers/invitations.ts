// Helpers for the invitation function tests (decision 0013, İş 3d-2c). Every value is made up
// (rule 9). The five functions run as the application role; what no function offers (an expired
// invitation) or a test wants without its other effects (takeOut) is written by the owner.
import { createHash, randomUUID } from 'node:crypto'
import type pg from 'pg'
import type { User } from './accounts.ts'
import { email, key32, register } from './auth.ts'
import type { Firm } from './membership.ts'
import { invite } from './people.ts'
import type { InvitationFields } from './people.ts'

/** The key of a link as the server sees it: h1, and sha256(h1), which the table keeps. */
export interface InviteKey {
  readonly h1: Buffer
  readonly stored: Buffer
}

export function newKey(): InviteKey {
  const h1 = key32()
  return { h1, stored: createHash('sha256').update(h1).digest() }
}

/** The one row a function answers with; anything else fails the test. */
async function oneRow<T extends pg.QueryResultRow>(
  client: pg.ClientBase,
  sql: string,
  values: readonly unknown[],
): Promise<T> {
  const r = await client.query<T>(sql, [...values])
  const row = r.rows[0]
  if (r.rows.length !== 1 || row === undefined) throw new Error(`not one row: ${sql}`)
  return row
}

export interface CreateArgs {
  readonly id?: string | null
  readonly email?: string | null
  readonly roles?: readonly (string | null)[] | null
  readonly partyId?: string | null
  readonly key?: Buffer | null
}

export interface Created {
  readonly outcome: string
  readonly replaced: boolean | null
}

/** Opens an invitation; the role is `viewer` and the address a new one unless given. */
export const invitationCreate = (
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
  a: CreateArgs = {},
): Promise<Created> =>
  oneRow(client, 'select * from app_invitation_create($1, $2, $3, $4, $5, $6, $7)', [
    token,
    projectId,
    a.id === undefined ? randomUUID() : a.id,
    a.email === undefined ? email('davetli') : a.email,
    a.roles === undefined ? ['viewer'] : a.roles,
    a.partyId ?? null,
    a.key === undefined ? newKey().stored : a.key,
  ])

export const invitationRevoke = async (
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
  id: string | null = randomUUID(),
): Promise<string> =>
  (
    await oneRow<{ outcome: string }>(client, 'select * from app_invitation_revoke($1, $2, $3)', [
      token,
      projectId,
      id,
    ])
  ).outcome

export interface ListedInvitation {
  readonly invitation_id: string
  readonly email: string | null
  readonly role_keys: string[]
  readonly party_id: string
  readonly state: string
  readonly created_at: Date
  readonly expires_at: Date
  readonly can_change: boolean
}

export const projectInvitations = async (
  client: pg.ClientBase,
  token: Buffer | null,
  projectId: string | null,
): Promise<readonly ListedInvitation[]> =>
  (
    await client.query<ListedInvitation>('select * from app_project_invitations($1, $2)', [
      token,
      projectId,
    ])
  ).rows

export interface Preview {
  readonly outcome: string
  readonly account_name: string | null
  readonly project_name: string | null
  readonly role_labels: unknown
  readonly party_name: string | null
  readonly masked_email: string | null
  readonly expires_at: Date | null
  readonly timezone: string | null
  readonly retry_after_seconds: number | null
}

export const invitationPreview = (
  client: pg.ClientBase,
  key: Buffer | null,
  ip: Buffer | null = key32(),
): Promise<Preview> => oneRow(client, 'select * from app_invitation_preview($1, $2)', [key, ip])

export interface Accepted {
  readonly outcome: string
  readonly project_id: string | null
  readonly invitation_id: string | null
  readonly retry_after_seconds: number | null
}

export const invitationAccept = (
  client: pg.ClientBase,
  token: Buffer | null,
  key: Buffer | null,
  ip: Buffer | null = key32(),
): Promise<Accepted> =>
  oneRow(client, 'select * from app_invitation_accept($1, $2, $3)', [token, key, ip])

/** Somebody who registered with this address. */
export async function registered(app: pg.ClientBase, address: string): Promise<User> {
  const r = await register(app, { email: address })
  if (r.result.user_id === null) throw new Error(`auth_register: ${r.result.outcome}`)
  return { id: r.result.user_id, token: r.token }
}

export interface Sent {
  readonly id: string
  readonly h1: Buffer
  readonly email: string
}

/** An invitation written by the owner whose key the test knows. */
export async function sent(
  owner: pg.ClientBase,
  at: Firm,
  f: Omit<InvitationFields, 'email' | 'tokenHash'> & { readonly email?: string },
): Promise<Sent> {
  const key = newKey()
  const address = f.email ?? email('davetli')
  const id = await invite(owner, at, { ...f, email: address, tokenHash: key.stored })
  return { id, h1: key.h1, email: address }
}

export interface StoredInvitation {
  readonly id: string
  readonly account_id: string
  readonly project_id: string
  readonly email: string | null
  readonly role_keys: string[]
  readonly party_id: string
  readonly token_hash: Buffer
  readonly expires_at: Date
  readonly accepted_at: Date | null
  readonly accepted_by: string | null
  readonly revoked_at: Date | null
  readonly revoked_by: string | null
  readonly created_at: Date
  readonly created_by: string
}

/** Every stored invitation of the project, read by the owner, oldest first. */
export const storedInvitations = async (
  owner: pg.ClientBase,
  projectId: string,
): Promise<readonly StoredInvitation[]> =>
  (
    await owner.query<StoredInvitation>(
      'select * from invitation where project_id = $1 order by created_at, id',
      [projectId],
    )
  ).rows

export interface StoredMember {
  readonly id: string
  readonly account_id: string
  readonly role_keys: string[]
  readonly party_id: string | null
  readonly active: boolean
  readonly created_by: string
  readonly created_at: Date
  readonly activated_at: Date
}

/** The person's membership of the project, or undefined. */
export const membership = async (
  owner: pg.ClientBase,
  at: Firm,
  user: User,
): Promise<StoredMember | undefined> =>
  (
    await owner.query<StoredMember>(
      `select id, account_id, role_keys, party_id, active, created_by, created_at, activated_at
         from project_member where project_id = $1 and user_id = $2`,
      [at.projectId, user.id],
    )
  ).rows[0]

/** Makes these the roles of the project's current definition, in a new version. */
export const setRoles = (
  owner: pg.ClientBase,
  at: Firm,
  roles: Readonly<Record<string, unknown>>,
): Promise<unknown> =>
  owner.query(
    `with v as (
       insert into definition_version (account_id, project_id, version_no, schema_version,
                                       document, source, created_by)
       select $2, $1, max(version_no) + 1, '1', jsonb_build_object('roles', $3::jsonb), 'screen', $4
         from definition_version where project_id = $1 returning id)
     update project set current_definition_id = v.id from v where project.id = $1`,
    [at.projectId, at.accountId, JSON.stringify(roles), at.boss.id],
  )

/**
 * What taking somebody out of the company does to rows (decision 0013 §1), written by the owner:
 * every membership in the account's projects ends and the event is kept.
 */
export async function takeOut(owner: pg.ClientBase, at: Firm, user: User): Promise<void> {
  await owner.query(
    'update project_member set active = false where account_id = $1 and user_id = $2',
    [at.accountId, user.id],
  )
  await accountEvent(owner, at, user, 'person_removed')
}

export const accountEvent = (
  owner: pg.ClientBase,
  at: Firm,
  user: User,
  action: 'person_removed' | 'person_restored',
): Promise<unknown> =>
  owner.query(
    `insert into account_member_event (account_id, user_id, action, created_by)
     values ($1, $2, $3, $4)`,
    [at.accountId, user.id, action, at.boss.id],
  )
