// The gate of a project route (decision 0014 §11): asked inside the scope, before the handler. A
// refusal is an error reply, so the handler does not run and the transaction rolls back. What it
// decides on was read in the scope: for a route that writes records, under the project lock.
import {
  askRecord,
  formDefinition,
  viewDefinition,
  type Access,
  type RecordAction,
} from '@qualitek/engine'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import { readLevel } from '../../people/project-people-sql.ts'
import { isAccountOwner } from '../account-owner.ts'
import { replyForbidden, replyNotFound, type ProjectErrorReply } from '../project-reply.ts'
import type { AccessReader } from './access-reader.ts'
import type {
  DefinitionAccess,
  FoundBy,
  FoundForRecord,
  FoundForRecords,
  FoundForView,
  PeopleAccess,
  RecordAccess,
  RecordsAccess,
  RolesAccess,
  RouteAccess,
  ScopedAccess,
  ViewAccess,
} from './route-access.ts'
import { readStamp } from './view-stamp.ts'

export type Asked<T> =
  | { readonly ok: true; readonly found: T }
  | { readonly ok: false; readonly reply: ProjectErrorReply }

/** One request inside its scope. */
export interface GateRequest<I, P> {
  readonly tx: ScopedDb
  readonly scope: ProjectScope
  /** For app_project_people_level, which finds the user from it. */
  readonly tokenHash: Buffer
  readonly input: I
  readonly params: P
  /** Whether the route writes. */
  readonly writes: boolean
  readonly reader: AccessReader
}

type Found = FoundBy<ScopedAccess> | FoundForRecords | FoundForRecord<RecordAction> | FoundForView

const conflict = (code: 'setup_pending' | 'project_archived'): ProjectErrorReply => ({
  ok: false,
  status: 409,
  code,
})

const passed = <T>(found: T): Asked<T> => ({ ok: true, found })
const refused = (reply: ProjectErrorReply): Asked<never> => ({ ok: false, reply })
const passedIf = <T>(allowed: boolean, found: T): Asked<T> =>
  allowed ? passed(found) : refused(replyForbidden)

async function askPeople<I, P>(
  { level: needed }: PeopleAccess,
  { tx, scope, tokenHash }: GateRequest<I, P>,
): Promise<Asked<{ readonly level: 'owner' | 'manager' }>> {
  const level = await readLevel(tx, { tokenHash, projectId: scope.projectId })
  if (level === null || (needed === 'owner' && level !== 'owner')) return refused(replyForbidden)
  return passed({ level })
}

/** For the kinds whose answer is in the definition: without one nobody can be asked. */
async function readAccess<I, P>({
  tx,
  scope,
  reader,
}: GateRequest<I, P>): Promise<Asked<{ readonly access: Access }>> {
  const access = await reader.read(tx, scope)
  return access === null ? refused(conflict('setup_pending')) : passed({ access })
}

async function askDefinition<I, P>(
  declared: DefinitionAccess | RolesAccess,
  request: GateRequest<I, P>,
): Promise<Asked<{ readonly access: Access }>> {
  const asked = await readAccess(request)
  if (!asked.ok) return asked
  const { definition, manageRoles } = asked.found.access
  if (declared.kind === 'roles') return passedIf(manageRoles, asked.found)
  const allowed = definition === 'edit' || (declared.level === 'view' && definition === 'view')
  return passedIf(allowed, asked.found)
}

/** The state of the project first: it is the same answer whatever the type and the person. */
async function askRecords<I, P>(
  declared: RecordAccess<I, P> | RecordsAccess,
  request: GateRequest<I, P>,
): Promise<Asked<FoundForRecords | FoundForRecord<RecordAction>>> {
  const { scope, writes, input, params } = request
  if (writes) {
    // The project row must stay as it was read until the write is committed (decision 0011 §4).
    if (scope.locked === undefined)
      throw new Error('a record route writes without the project lock')
    if (scope.projectStatus !== 'active') return refused(conflict('project_archived'))
  }
  const asked = await readAccess(request)
  if (!asked.ok) return asked
  const { access } = asked.found
  if (declared.kind === 'records') {
    if (declared.people !== true) return asked
    const { tx, tokenHash } = request
    const people = await readLevel(tx, { tokenHash, projectId: scope.projectId })
    return passed({ access: { ...access, people } })
  }
  const grant = askRecord(access, declared.type({ input, params }), declared.action)
  if ('code' in grant) {
    return refused(grant.code === 'not_found' ? replyNotFound : replyForbidden)
  }
  return passed({ access, grant })
}

/** The definition and the stamp come from one scope, so the page can tell that they belong together. */
async function askView<I, P>(
  declared: ViewAccess<P>,
  request: GateRequest<I, P>,
): Promise<Asked<FoundForView>> {
  const asked = await readAccess(request)
  if (!asked.ok) return asked
  const { access } = asked.found
  const models = request.reader.models(access)
  // nothing is written in an archived project, so no cell of it says that it can be typed into
  const isActive = request.scope.projectStatus === 'active'
  const viewId = declared.view({ params: request.params })
  const offered = viewDefinition(access, viewId, {
    ...(isActive ? { models } : {}),
    applied: models.appliedTables,
    doubts: models.doubts,
  })
  if (offered === null) return refused(replyNotFound)
  const { recordType, edit } = offered.view
  // a table that is only read has no way to add to it
  const form = isActive && edit !== 'none' ? formDefinition(access, models, recordType) : null
  const stamp = await readStamp(request.tx, request.scope)
  return passed({ access, ...offered, form, stamp })
}

export async function askGate<I, P>(
  declared: RouteAccess<I, P>,
  request: GateRequest<I, P>,
): Promise<Asked<Found>> {
  switch (declared.kind) {
    case 'project':
      return passed({ access: await request.reader.read(request.tx, request.scope) })
    case 'account_owner':
      return passedIf(isAccountOwner(request.scope.accountRole), {})
    case 'people':
      return askPeople(declared, request)
    case 'definition':
    case 'roles':
      return askDefinition(declared, request)
    case 'record':
    case 'records':
      return askRecords(declared, request)
    case 'view':
      return askView(declared, request)
  }
}
