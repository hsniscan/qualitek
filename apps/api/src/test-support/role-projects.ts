// Projects whose roles are changed (decision 0014 §13), on the made-up definition of the engine's role
// tests: valid, with a role in every kind of list. `root` and `chief` manage the roles; the chief gives
// less than everything. Imported by path, for tests only, as web-page.ts does with the page's clients.
import { randomUUID } from 'node:crypto'
import { adminRoleKeys, installPatch, type JsonObject } from '@qualitek/definition'
import type { ScratchDatabase } from '@qualitek/db/testing'
import type { ApiError, ApiResult } from '../../../web/src/api/contract.ts'
import type {
  RoleAnswer,
  RoleChange,
  RoleChangeInput,
  RoleGrants,
} from '../../../web/src/api/roles-client.ts'
import { grantsOf, names, ROLES_DEFINITION } from '../../../../libs/engine/tests/roles/support.ts'
import type { PackagesDeps } from '../app.ts'
import { createInstallCache } from '../packages/install-cache.ts'
import { PLACEHOLDER_NAME } from '../packages/install-compute.ts'
import { fakeEntry, testPackagesDeps } from './packages.ts'
import { dataOf, query, type Person, type Place } from './people-db.ts'
import type { Page } from './web-page.ts'

export { grantsOf, names, ROLES_DEFINITION }

/** Packages that bring this definition, whichever are chosen. */
export function definitionPackages(definition: JsonObject = ROLES_DEFINITION): PackagesDeps {
  const project = { ...(definition['project'] as JsonObject), name: PLACEHOLDER_NAME }
  const named = { ...definition, project }
  return testPackagesDeps({
    installs: createInstallCache({
      compute: (ids) => ({
        kind: 'ready',
        entry: {
          ...fakeEntry(ids),
          definition: named,
          patch: installPatch(named),
          adminRoles: adminRoleKeys(named),
        },
      }),
    }),
  })
}

/** What the grants of a role are, with changes, as the page would send them. */
export const grantsLike = (role: string, more: object = {}): RoleGrants =>
  grantsOf(role, more) as unknown as RoleGrants

export const grantsChange = (role: string, more: object, editable?: object): RoleChange =>
  ({
    kind: 'grants',
    role,
    grants: grantsLike(role, more),
    ...(editable === undefined ? {} : { editable_fields: editable }),
  }) as RoleChange

export const versionOf = async (page: Page, projectId: string): Promise<string> =>
  (await dataOf(page.projectRoles(projectId))).versionId

/** The request for a change of the roles as they are now, still without an agreement. */
export const asking = async (
  page: Page,
  projectId: string,
  change: RoleChange,
): Promise<RoleChangeInput> => ({
  id: randomUUID(),
  baseVersionId: await versionOf(page, projectId),
  change,
  confirmed: null,
})

export type Effect = Extract<RoleAnswer, { result: 'effect' }>
export type Applied = Extract<RoleAnswer, { result: 'applied' }>['change']

export function effectOf(answer: RoleAnswer): Effect {
  if (answer.result !== 'effect') throw new Error(`not an effect: ${answer.result}`)
  return answer
}
export function appliedOf(answer: RoleAnswer): Applied {
  if (answer.result !== 'applied') throw new Error(`not applied: ${answer.result}`)
  return answer.change
}

/** The two requests of the page: the effect, then the same with the agreement to it. */
export async function agreed(
  page: Page,
  projectId: string,
  change: RoleChange,
): Promise<ApiResult<RoleAnswer>> {
  const input = await asking(page, projectId, change)
  const shown = await page.changeRole(projectId, input)
  if (!shown.ok || shown.data.result !== 'effect') return shown
  return page.changeRole(projectId, { ...input, confirmed: shown.data.seen })
}

/** A change that must go through. */
export const changed = async (
  page: Page,
  projectId: string,
  change: RoleChange,
): Promise<Applied> => appliedOf(await dataOf(agreed(page, projectId, change)))

/** Both requests of taking a change back. */
export async function agreedRevert(
  page: Page,
  projectId: string,
  patchId: string,
): Promise<ApiResult<RoleAnswer>> {
  const input = { id: randomUUID(), patchId, confirmed: null }
  const shown = await page.revertRoleChange(projectId, input)
  if (!shown.ok || shown.data.result !== 'effect') return shown
  return page.revertRoleChange(projectId, { ...input, confirmed: shown.data.seen })
}

export const takenBack = async (page: Page, projectId: string, patchId: string): Promise<Applied> =>
  appliedOf(await dataOf(agreedRevert(page, projectId, patchId)))

/** The refusal; throws when the request went through. */
export async function refusalOf(answer: Promise<ApiResult<unknown>>): Promise<ApiError> {
  const result = await answer
  if (result.ok) throw new Error(`not refused: ${JSON.stringify(result.data).slice(0, 300)}`)
  return result.error
}
export const codeOf = async (answer: Promise<ApiResult<unknown>>): Promise<string> => {
  const result = await answer
  return result.ok ? 'ok' : result.error.code
}

/** The roles of a member as the database has them. */
export async function rolesOf(
  db: ScratchDatabase,
  { projectId }: Place,
  { user }: Person,
): Promise<readonly string[]> {
  const [row] = await query<{ role_keys: readonly string[] }>(
    db,
    'select role_keys from project_member where project_id = $1 and user_id = $2',
    [projectId, user.id],
  )
  return row?.role_keys ?? []
}

/** Everything a role change writes to, as text; the same before and after a refusal. */
export async function writtenRows(db: ScratchDatabase, projectId: string): Promise<string> {
  const tables = ['definition_version', 'definition_patch', 'operation', 'project_member']
  const rows = await Promise.all(
    [...tables, 'invitation'].map((table) =>
      query(
        db,
        `select md5(string_agg(to_jsonb(t)::text, '' order by t.id)) as hash, count(*)::int as n
           from ${table} t where project_id = $1`,
        [projectId],
      ),
    ),
  )
  const project = await query(db, 'select current_definition_id as id from project where id = $1', [
    projectId,
  ])
  return JSON.stringify([...rows, project])
}

export const documentOf = async (db: ScratchDatabase, versionId: string): Promise<JsonObject> => {
  const [row] = await query<{ document: JsonObject }>(
    db,
    'select document from definition_version where id = $1',
    [versionId],
  )
  if (row === undefined) throw new Error('no such version')
  return row.document
}

/** A role made from nothing, in one list of writers and with one field opened that starts hidden. */
export const CREATE: Extract<RoleChange, { kind: 'create' }> = {
  kind: 'create',
  label: names('Night shift'),
  description: names('Looks at night'),
  party_kind: 'any',
  grants: { ...grantsLike('viewer'), hidden_fields: {}, records: { job: ['read', 'update'] } },
  editable_fields: { job: ['fee'] },
  open_fields: { job: ['note'] },
}
