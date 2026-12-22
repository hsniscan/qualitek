// Who has a role, and what would happen to them (decision 0014 §13). The database says it: the
// application cannot read the address that ties an invitation to a member, and what stands in the way
// of moving somebody is decided there, by the same function that decides it when the change is made.
import { sql, type ScopedDb } from '@qualitek/db/query'
import { z } from 'zod'
import { count, onlyRow, readRow, readRows, uuid } from '../../people/rows.ts'
import type { Caller } from '../../people/project-people-sql.ts'
import { readOutcome, REMOVAL_PROBLEMS, type FailureOf, type RemovalProblem } from './outcomes.ts'

export interface HolderMember {
  readonly id: string
  readonly active: boolean
}

export interface Holders {
  readonly members: readonly HolderMember[]
  /** Not accepted, not withdrawn, the address not hidden: those of the role, expired ones included. */
  readonly invitations: readonly string[]
  /** What the change does to them: how many members are moved or only lose the role, and so on. */
  readonly moved: number
  readonly cleared: number
  readonly revoked: number
  readonly problem: {
    readonly code: RemovalProblem
    /** The memberships it is about; none when it is about the role itself. */
    readonly members: readonly string[]
  } | null
}

/** A role nobody can have yet. */
export const NOBODY: Holders = {
  members: [],
  invitations: [],
  moved: 0,
  cleared: 0,
  revoked: 0,
  problem: null,
}

const members = z.array(z.object({ id: uuid, active: z.boolean() }))
const removalRow = z.object({
  problem: z.enum(REMOVAL_PROBLEMS).nullable(),
  blocked_members: z.array(uuid),
  moved: count,
  cleared: count,
  revoked: count,
  members,
  invitations: z.array(uuid),
})

export type RemovalResult =
  | { readonly ok: true; readonly holders: Holders }
  | { readonly ok: false; readonly outcome: FailureOf<'app_role_removal'> }

/** What taking the role away and moving its active members to `moveTo` would do. */
export async function readRemoval(
  tx: ScopedDb,
  { tokenHash, projectId }: Caller,
  role: string,
  moveTo: string | null,
): Promise<RemovalResult> {
  const fn = 'app_role_removal'
  const { rows } = await sql`
    select outcome, problem, blocked_members, moved, cleared, revoked, members, invitations
      from public.app_role_removal(${tokenHash}, ${projectId}::uuid, ${role}, ${moveTo})`.execute(
    tx,
  )
  const row = onlyRow(fn, rows)
  const result = readOutcome(fn, row)
  if (!result.ok) return result
  const { problem, blocked_members, ...holders } = readRow(fn, removalRow, row)
  return {
    ok: true,
    holders: {
      ...holders,
      problem: problem === null ? null : { code: problem, members: blocked_members },
    },
  }
}

/** Invitations of a scoped project that can still be accepted or renewed, by the row alone. */
const UNCLOSED = sql`i.accepted_at is null and i.revoked_at is null and i.email_hidden_at is null`

/** Who has a role that stays: nobody is moved, and nothing is withdrawn. */
export async function readHolders(tx: ScopedDb, projectId: string, role: string): Promise<Holders> {
  const { rows } = await sql`
    select coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'active', m.active)
                                      order by m.id)
                       from project_member m
                      where m.project_id = ${projectId}::uuid
                        and ${role}::text = any (m.role_keys)), '[]') as members,
           array(select i.id from invitation i
                  where i.project_id = ${projectId}::uuid
                    and ${role}::text = any (i.role_keys) and ${UNCLOSED}
                  order by i.id) as invitations`.execute(tx)
  const read = z.object({ members, invitations: z.array(uuid) })
  return { ...NOBODY, ...readRow('project_member', read, onlyRow('project_member', rows)) }
}

export interface HolderCount {
  readonly active: number
  readonly inactive: number
  readonly invitations: number
}

/** For every role somebody has or is invited to; also for one the definition does not have. */
export async function countHolders(
  tx: ScopedDb,
  projectId: string,
): Promise<ReadonlyMap<string, HolderCount>> {
  const { rows } = await sql`
    select u.role, count(*) filter (where u.what = 'active')::int as active,
           count(*) filter (where u.what = 'inactive')::int as inactive,
           count(*) filter (where u.what = 'invited')::int as invitations
      from (select unnest(m.role_keys) as role,
                   case when m.active then 'active' else 'inactive' end as what
              from project_member m where m.project_id = ${projectId}::uuid
            union all
            select unnest(i.role_keys), 'invited'
              from invitation i where i.project_id = ${projectId}::uuid and ${UNCLOSED}) u
     group by u.role`.execute(tx)
  const row = z.object({ role: z.string(), active: count, inactive: count, invitations: count })
  return new Map(
    readRows('project_member', row, rows).map(({ role, ...counts }) => [role, counts] as const),
  )
}

const nameRow = z.object({ id: uuid, name: z.string() })
export type NamedMember = z.output<typeof nameRow>

/** Their names, as the people page shows them to this person; nobody else is named. */
export async function readNames(
  tx: ScopedDb,
  { tokenHash, projectId }: Caller,
  ids: readonly string[],
): Promise<readonly NamedMember[]> {
  if (ids.length === 0) return []
  const { rows } = await sql`
    select member_id as id, display_name as name
      from public.app_project_members(${tokenHash}, ${projectId}::uuid)
     where member_id = any (${[...ids]}::uuid[])
     order by display_name, member_id`.execute(tx)
  return readRows('app_project_members', nameRow, rows)
}

/** The name of a person of the project, or null when the people page does not show them. */
export async function readNameOfUser(
  tx: ScopedDb,
  { tokenHash, projectId }: Caller,
  userId: string,
): Promise<string | null> {
  const { rows } = await sql`
    select member_id as id, display_name as name
      from public.app_project_members(${tokenHash}, ${projectId}::uuid)
     where user_id = ${userId}::uuid`.execute(tx)
  return readRows('app_project_members', nameRow, rows)[0]?.name ?? null
}
