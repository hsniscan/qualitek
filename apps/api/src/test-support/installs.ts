// HTTP and SQL helpers for the package installation database tests (decision 0012). Every value is
// made up (rule 9); what no endpoint offers yet is done as the database owner.
import { randomUUID } from 'node:crypto'
import { withClient, type ScratchDatabase } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import type pg from 'pg'
import { call } from './fakes.ts'
import { asOwner, newAccount, newProject, registerUser, type TestUser } from './projects.ts'

export const postInstall = (
  app: Hono,
  user: TestUser,
  projectId: string,
  packages: readonly string[],
  id: string = randomUUID(),
): Promise<Response> =>
  call(app, `/api/projects/${projectId}/install`, { body: { id, packages }, cookie: user.cookie })

export const postRevert = (
  app: Hono,
  user: TestUser,
  projectId: string,
  installId: string,
  id: string = randomUUID(),
): Promise<Response> =>
  call(app, `/api/projects/${projectId}/install/revert`, {
    body: { id, installId },
    cookie: user.cookie,
  })

export interface ProjectAnswer {
  readonly project: {
    readonly id: string
    readonly setupPending: boolean
    readonly packages: readonly { readonly id: string; readonly version: string }[]
    readonly remainingInstalls: number
  }
  readonly access: { readonly roleKeys: readonly string[] }
  readonly install: {
    readonly id: string
    readonly createdAt: string
    readonly remainingInstalls: number
    readonly canRevert: boolean
    readonly fromTemplate?: true
  } | null
}

/** GET /api/projects/:projectId; throws unless 200. */
export async function viewProject(
  app: Hono,
  user: TestUser,
  projectId: string,
): Promise<ProjectAnswer> {
  const res = await call(app, `/api/projects/${projectId}`, { cookie: user.cookie })
  if (res.status !== 200) throw new Error(`project: ${String(res.status)}`)
  return ((await res.json()) as { data: ProjectAnswer }).data
}

export interface OwnedProject {
  readonly user: TestUser
  readonly accountId: string
  readonly projectId: string
}

/** A new user with a company account and one project without a definition. */
export async function ownedProject(app: Hono, name = 'Kurulum Proje'): Promise<OwnedProject> {
  const user = await registerUser(app)
  const accountId = await newAccount(app, user, 'Kurulum Firma')
  return { user, accountId, projectId: await newProject(app, user, accountId, name) }
}

/** Installs and returns the installation's id; throws unless 201. */
export async function installed(
  app: Hono,
  { user, projectId }: OwnedProject,
  packages: readonly string[],
): Promise<string> {
  const id = randomUUID()
  const res = await postInstall(app, user, projectId, packages, id)
  if (res.status !== 201) throw new Error(`install: ${String(res.status)} ${await res.text()}`)
  return id
}

/** Makes room in the account: every project but this one is long deleted, as the database owner writes it. */
export const retire = (db: ScratchDatabase, keep: OwnedProject): Promise<void> =>
  asOwner(db, [
    [
      `update project set deleted_at = now() - interval '900 hours', deleted_by = created_by
        where account_id = $1 and id <> $2 and deleted_at is null`,
      [keep.accountId, keep.projectId],
    ],
  ])

/** Undoes an installation and returns the undo's id; throws unless 201. */
export async function reverted(
  app: Hono,
  { user, projectId }: OwnedProject,
  installId: string,
): Promise<string> {
  const id = randomUUID()
  const res = await postRevert(app, user, projectId, installId, id)
  if (res.status !== 201) throw new Error(`revert: ${String(res.status)} ${await res.text()}`)
  return id
}

/** Adds an existing user to the company account, as 3d will. */
export const joinAccount = (
  db: ScratchDatabase,
  accountId: string,
  user: TestUser,
  role: 'owner' | 'member',
): Promise<void> =>
  asOwner(db, [
    [
      `insert into account_member (account_id, user_id, account_role, created_by)
       values ($1, $2, $3, $2)`,
      [accountId, user.id, role],
    ],
  ])

/** Adds an existing user to the project, as 3d will. */
export const joinProject = (
  db: ScratchDatabase,
  { accountId, projectId }: OwnedProject,
  user: TestUser,
  options: {
    readonly active?: boolean
    readonly roleKeys?: readonly string[]
    readonly partyId?: string | null
  } = {},
): Promise<void> =>
  asOwner(db, [
    [
      `insert into project_member (account_id, project_id, user_id, role_keys, active, party_id,
                                   created_by)
       values ($1, $2, $3, $4, $5, $6, $3)`,
      [
        accountId,
        projectId,
        user.id,
        options.roleKeys ?? [],
        options.active ?? true,
        options.partyId ?? null,
      ],
    ],
  ])

export interface ProjectRows {
  readonly currentDefinitionId: string | null
  readonly versions: readonly {
    readonly id: string
    readonly version_no: number
    readonly source: string
    readonly parent_id: string | null
    readonly schema_version: string
    readonly document: unknown
  }[]
  readonly patches: readonly {
    readonly id: string
    readonly status: string
    readonly base_version_id: string | null
    readonly result_version_id: string | null
    readonly reverts_patch_id: string | null
    readonly patch: unknown
    readonly impact: Readonly<Record<string, unknown>> | null
    readonly decided_by: string | null
  }[]
  readonly operations: readonly {
    readonly id: string
    readonly kind: string
    readonly source_ref: string | null
    readonly reverts_operation_id: string | null
    readonly actor_id: string
  }[]
  readonly members: readonly {
    readonly user_id: string
    readonly role_keys: readonly string[]
    readonly active: boolean
  }[]
}

const QUERIES = {
  versions: `select id, version_no, source, parent_id, schema_version, document
               from definition_version where project_id = $1 order by version_no`,
  patches: `select id, status, base_version_id, result_version_id, reverts_patch_id, patch, impact,
                   decided_by
              from definition_patch where project_id = $1 order by created_at, id`,
  operations: `select id, kind, source_ref, reverts_operation_id, actor_id
                 from operation where project_id = $1 order by created_at, id`,
  members: `select user_id, role_keys, active
              from project_member where project_id = $1 order by created_at, id`,
} as const

/** Everything an installation touches in a project, read by the database owner. */
export const projectRows = (db: ScratchDatabase, projectId: string): Promise<ProjectRows> =>
  withClient(db.owner, async (owner: pg.Client) => {
    const rows = async (text: string): Promise<never[]> =>
      (await owner.query<never>(text, [projectId])).rows
    const current = await owner.query<{ id: string | null }>(
      'select current_definition_id as id from project where id = $1',
      [projectId],
    )
    return {
      currentDefinitionId: current.rows[0]?.id ?? null,
      versions: await rows(QUERIES.versions),
      patches: await rows(QUERIES.patches),
      operations: await rows(QUERIES.operations),
      members: await rows(QUERIES.members),
    }
  })

export const failure = (code: string, details?: unknown): unknown => ({
  success: false,
  data: null,
  error: details === undefined ? { code } : { code, details },
})
