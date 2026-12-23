// GET /api/projects/:projectId/roles (decision 0014 §15): everything the "Roles" page draws with. The
// page works out no right: which role may be touched and why not, what the person cannot give and what
// keeps a role from being removed are all said here. How many people have a role, and who made the last
// change, is for those who may change roles.
import { adminRoleKeys, type JsonObject, type JsonValue } from '@qualitek/definition'
import { entries, get, strings } from '@qualitek/definition/json'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import {
  checkRoleRights,
  GRANT_KEYS,
  isRestrictedRole,
  MAX_DESCRIPTION,
  MAX_LABEL,
  MAX_ROLES,
  roleNeedsParty,
  type Access,
  type AccessPerson,
} from '@qualitek/engine'
import type { Caller } from '../../people/project-people-sql.ts'
import type { BeforeScope } from '../project-route.ts'
import { replyNotFound, replyOk, type ProjectReply } from '../project-reply.ts'
import {
  findWriter,
  isRoleChange,
  readRoleLabel,
  type StoredChange,
  type StoredImpact,
} from './change-sql.ts'
import { countHolders, readNameOfUser, type HolderCount } from './holders.ts'
import { labelOf, type Label } from './labels.ts'
import type { Overviews, VersionView } from './overviews.ts'
import { personOf } from './person.ts'
import { dutiesView, rightsView } from './replies.ts'

const NOBODY: HolderCount = { active: 0, inactive: 0, invitations: 0 }

/** The roles as the page shows them; `counts` null: this person is not told. */
function rolesView(
  { definition, overview, catalog }: VersionView,
  person: AccessPerson,
  counts: ReadonlyMap<string, HolderCount> | null,
  manages: boolean,
): readonly object[] {
  const admins = adminRoleKeys(definition)
  return entries(get(definition, 'roles')).map(([id, role]) => {
    const refusal = overview.refuses(person, id)
    const restricted = isRestrictedRole(role)
    const warnings = overview.warnings[id]
    return {
      id,
      label: labelOf(role),
      description: get(role, 'description') ?? null,
      /** Null: made in the project. */
      package: get(role, 'package') ?? null,
      partyKind: get(role, 'party_kind') ?? 'any',
      needsParty: roleNeedsParty(role),
      restricted,
      admin: admins.includes(id),
      grants: grantsOf(role),
      editableFields: catalog.editableFields.get(id) ?? {},
      refusal:
        refusal === null ? null : refusal.code === 'role_escalation' ? refusal.reason : 'forbidden',
      assignable: manages && (person.accountOwner || !restricted),
      cannotOpen: warnings?.cannot_open ?? {},
      held: dutiesView(definition, warnings?.held ?? []),
      onlyAdmin: warnings?.no_admin_role === true,
      people: counts === null ? null : (counts.get(id) ?? NOBODY),
    }
  })
}

/** What the role gives, in the form `grants` of a change takes. */
const grantsOf = (role: JsonValue): JsonObject =>
  Object.fromEntries(
    GRANT_KEYS.flatMap((key) => {
      const value = get(role, key)
      return value === undefined ? [] : [[key, value]]
    }),
  )

/** The label the role has now, or had before the change that took it away. */
async function labelOfChanged(
  tx: ScopedDb,
  projectId: string,
  definition: JsonObject,
  { baseId }: StoredChange,
  { role }: StoredImpact,
): Promise<Label | null> {
  const now = labelOf(get(get(definition, 'roles'), role))
  if (now !== null || baseId === null) return now
  return readRoleLabel(tx, projectId, baseId, role)
}

interface Asking {
  readonly tx: ScopedDb
  readonly scope: ProjectScope
  readonly caller: Caller
  readonly manages: boolean
  readonly overviews: Overviews
}

/** Who can take the change back now, as far as the roles say it; its people are asked for the effect. */
async function whoUndoes(
  { tx, scope, manages, overviews }: Asking,
  view: VersionView,
  writer: StoredChange,
): Promise<{ readonly canRevert: boolean; readonly ownerOnlyUndo: boolean }> {
  const isClosed = !manages || scope.projectStatus !== 'active' || view.outdated()
  if (isClosed || !isRoleChange(writer)) {
    return { canRevert: false, ownerOnlyUndo: false }
  }
  const person = personOf(scope)
  const way = person.accountOwner
    ? null
    : await overviews.undoTo(tx, scope.projectId, view, writer.baseId)
  const canRevert = way === null || checkRoleRights(way, person) === null
  return { canRevert, ownerOnlyUndo: !canRevert }
}

/** The change that wrote the definition in force; null for an installation. */
async function lastChange(
  asking: Asking,
  view: VersionView,
  writer: StoredChange,
): Promise<object | null> {
  const { tx, scope, caller, manages } = asking
  const { impact, decidedBy } = writer
  if (impact === null) return null
  const isMe = decidedBy === scope.userId
  return {
    id: writer.id,
    action: impact.action,
    role: impact.role,
    label: await labelOfChanged(tx, scope.projectId, view.definition, writer, impact),
    at: writer.at.toISOString(),
    by:
      !manages || decidedBy === null
        ? null
        : { isMe, name: await readNameOfUser(tx, caller, decidedBy) },
    ...(await whoUndoes(asking, view, writer)),
  }
}

/** The page asks with the session, as the people functions do. */
export const passTokenHash: BeforeScope<undefined, { readonly tokenHash: Buffer }> = ({
  tokenHash,
}) => Promise.resolve({ ok: true, value: { tokenHash } })

export const rolesHandler =
  (overviews: Overviews) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    _input: undefined,
    { tokenHash }: { readonly tokenHash: Buffer },
    { access }: { readonly access: Access },
  ): Promise<ProjectReply> => {
    const view = await overviews.read(tx, scope)
    // The gate has read the same version: without one it answered setup_pending.
    if (view === null) return replyNotFound
    const { definition, overview, catalog, versionId } = view
    const { projectId } = scope
    const manages = access.manageRoles
    const person = personOf(scope)
    const writer = await findWriter(tx, projectId, versionId)
    const counts = manages ? await countHolders(tx, projectId) : null
    const asking = { tx, scope, caller: { tokenHash, projectId }, manages, overviews }
    return replyOk({
      versionId,
      projectStatus: scope.projectStatus,
      canManage: manages,
      // Told to those who would change something: no change of these roles goes through.
      outdated: manages && view.outdated(),
      languages: strings(get(get(definition, 'project'), 'languages')),
      limits: { roles: MAX_ROLES, label: MAX_LABEL, description: MAX_DESCRIPTION },
      // The first change of the roles ends that the installation can be taken back, for good.
      endsInstallUndo: writer?.baseId === null,
      lastChange: writer === undefined ? null : await lastChange(asking, view, writer),
      modules: catalog.modules,
      types: catalog.types,
      startsHidden: overview.startsHidden,
      cannotGive: manages ? rightsView(definition, overview.cannotGive(person)) : null,
      roles: rolesView(view, person, counts, manages),
    })
  }
