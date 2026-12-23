import { z } from 'zod/mini'
import type { ApiClient } from './api-client.ts'
import { ROLE_PARTY_KINDS, SERVER_ERROR_CODES, type ApiResult } from './contract.ts'
import { labelSchema } from './install-client.ts'
import { DEFINITION_LEVELS, PROJECT_STATUSES } from './projects-client.ts'
import {
  blockedPersonSchema,
  dutySchema,
  fieldsByTypeSchema,
  heldSchema,
  PARTY_SCOPES,
  RECORD_ACTIONS,
  rightSchema,
  type FieldsByType,
} from './role-parts.ts'

// The roles of a project (decision 0014, sections 13 and 15). A change goes out twice: first with
// `confirmed: null`, answered by its effect; then the same request again with the effect's `seen`,
// once the person agreed. The id stays the same, so a repeat of a lost answer changes nothing twice.

const action = z.enum(RECORD_ACTIONS)
const nullableLabel = z.nullable(labelSchema)

/** Everything a role gives, as the definition writes it; sent back whole in a change of the grants. */
export const grantsSchema = z.object({
  party_scope: z.enum(PARTY_SCOPES),
  modules: z.array(z.string()),
  records: z.record(z.string(), z.array(action)),
  hidden_fields: z.optional(fieldsByTypeSchema),
  readonly_fields: z.optional(fieldsByTypeSchema),
  /** Record type -> the only fields the role sees; a type that is not named: all but the hidden ones. */
  visible_fields: z.optional(fieldsByTypeSchema),
  definition: z.enum(DEFINITION_LEVELS),
  ai_spend: z.boolean(),
  manage_users: z.optional(z.boolean()),
})
export type RoleGrants = z.infer<typeof grantsSchema>

/** Fields the platform adds to a record; `label` is then that of their workflow or step. */
export const BUILT_IN_FIELDS = [
  'created_at',
  'created_by',
  'updated_at',
  'updated_by',
  'parent',
  'state',
  'holder',
  'submitted_by',
  'submitted_at',
  'approved_by',
  'approved_at',
] as const

const fieldPart = {
  /** As the field lists of a role name it. */
  path: z.string(),
  label: nullableLabel,
  builtIn: z.nullable(z.enum(BUILT_IN_FIELDS)),
  kind: z.enum(['value', 'group', 'link', 'table']),
  /**
   * Record type a link points to; null for every other field. A role without `read` on it has no
   * record to choose there, so it writes no link; the module of the type is not needed.
   */
  to: z.nullable(z.string()),
  /**
   * platform: nobody writes it. listed: only the roles in its own list do; the box writes to
   * editable_fields. role: every role that may change the record.
   */
  writers: z.enum(['platform', 'listed', 'role']),
  /** Cannot be hidden. */
  alwaysSeen: z.boolean(),
}
const fieldSchema = z.object({
  ...fieldPart,
  parts: z.array(z.object({ ...fieldPart, parts: z.array(z.unknown()) })),
})
const typeSchema = z.object({
  id: z.string(),
  label: nullableLabel,
  module: z.nullable(z.string()),
  /** What a role can be allowed to do; `assign` only where a record can be assigned. */
  actions: z.array(action),
  fields: z.array(fieldSchema),
})
const countsSchema = z.object({
  active: z.number(),
  inactive: z.number(),
  invitations: z.number(),
})

export const TOUCH_REFUSALS = [
  'forbidden',
  'restricted_role',
  'own_role',
  'missing_rights',
] as const

const roleSchema = z.object({
  id: z.string(),
  label: nullableLabel,
  description: nullableLabel,
  /** Null: made in the project. */
  package: z.nullable(z.string()),
  partyKind: z.enum(ROLE_PARTY_KINDS),
  needsParty: z.boolean(),
  restricted: z.boolean(),
  admin: z.boolean(),
  grants: grantsSchema,
  editableFields: fieldsByTypeSchema,
  /** Why the person asking may not change, rename or remove it; null: he may. */
  refusal: z.nullable(z.enum(TOUCH_REFUSALS)),
  /** Whether members can be moved to it by the person asking. */
  assignable: z.boolean(),
  /** Records it may open but cannot, with the fields that keep it from that. */
  cannotOpen: fieldsByTypeSchema,
  /** Lists it cannot leave: it cannot be removed. */
  held: z.array(heldSchema),
  /** The only role that manages the roles: it cannot be removed either. */
  onlyAdmin: z.boolean(),
  /** Null for somebody who only reads the roles. */
  people: z.nullable(countsSchema),
})

export const CHANGE_ACTIONS = ['create', 'copy', 'rename', 'grants', 'remove', 'revert'] as const
const changeAction = z.enum(CHANGE_ACTIONS)

const rolesSchema = z.object({
  /** Sent back as baseVersionId. */
  versionId: z.string(),
  projectStatus: z.enum(PROJECT_STATUSES),
  canManage: z.boolean(),
  /** The definition is older than today's rules: no change of the roles goes through. */
  outdated: z.boolean(),
  /** Every label is written in each of them. */
  languages: z.array(z.string()),
  limits: z.object({ roles: z.number(), label: z.number(), description: z.number() }),
  /** After the first change of the roles the package installation can never be undone again. */
  endsInstallUndo: z.boolean(),
  lastChange: z.nullable(
    z.object({
      /** Sent as patchId to take it back. */
      id: z.string(),
      action: changeAction,
      role: z.string(),
      label: nullableLabel,
      at: z.string(),
      /** `name` null: not somebody the people page shows. */
      by: z.nullable(z.object({ isMe: z.boolean(), name: z.nullable(z.string()) })),
      /** By the person asking. */
      canRevert: z.boolean(),
      /** Not by the person asking, who manages the roles, but by the owner of the account. */
      ownerOnlyUndo: z.boolean(),
    }),
  ),
  modules: z.array(z.object({ id: z.string(), label: nullableLabel })),
  types: z.array(typeSchema),
  /** Hidden from a role made from nothing unless named in open_fields. */
  startsHidden: fieldsByTypeSchema,
  /** What the person asking cannot give; null for somebody who only reads. */
  cannotGive: z.nullable(z.array(rightSchema)),
  roles: z.array(roleSchema),
})
export type ProjectRoles = z.infer<typeof rolesSchema>
export type RoleDetails = z.infer<typeof roleSchema>

const scope = z.nullable(z.enum(PARTY_SCOPES))
const effectSchema = z.object({
  /** Null: a role that is being made. */
  role: z.nullable(z.string()),
  change: z.enum(['added', 'removed', 'changed']),
  scope: z.object({ before: scope, after: scope }),
  /** It reaches records it did not: everything it may do is new on them. */
  wider: z.boolean(),
  gained: z.array(rightSchema),
  lost: z.array(rightSchema),
  /** A copy: what the person cannot give and it does not get. */
  dropped: z.array(rightSchema),
  /** A copy: duties of the source it does not get. */
  dutiesLeft: z.array(dutySchema),
  startsHidden: fieldsByTypeSchema,
  opensHidden: fieldsByTypeSchema,
  cannotOpen: fieldsByTypeSchema,
  /** Lists of who is told that nobody is in any more. */
  emptied: z.array(dutySchema),
  /** Lists where nobody could write: the role cannot leave them again while it is alone there. */
  filled: z.array(dutySchema),
})

const answerSchema = z.discriminatedUnion('result', [
  z.object({
    result: z.literal('effect'),
    /** Sent back as `confirmed`. */
    seen: z.string(),
    effect: effectSchema,
    /** Who has the role; when it goes away: who is moved, who only loses it, what is withdrawn. */
    people: countsSchema,
    /** Once it is made the person asking cannot take it back; only the owner of the account can. */
    ownerOnlyUndo: z.boolean(),
    /** What would be answered if the person agreed now. */
    problem: z.nullable(
      z.object({ code: z.enum(SERVER_ERROR_CODES), people: z.array(blockedPersonSchema) }),
    ),
  }),
  /** It is so already: nothing was written. */
  z.object({ result: z.literal('unchanged') }),
  z.object({
    result: z.literal('applied'),
    change: z.object({
      id: z.string(),
      action: changeAction,
      role: z.string(),
      versionId: z.string(),
      at: z.string(),
      moved: z.number(),
      cleared: z.number(),
      revoked: z.number(),
    }),
  }),
])
export type RoleAnswer = z.infer<typeof answerSchema>

type Label = Readonly<Record<string, string>>
interface Named {
  readonly label: Label
  /** Empty in every language: none. */
  readonly description?: Label
}

/** What is asked for; a new role has no id, the server makes it. */
export type RoleChange =
  | (Named & {
      readonly kind: 'create'
      /** For good: it is not changed afterwards. */
      readonly party_kind: (typeof ROLE_PARTY_KINDS)[number]
      readonly grants: RoleGrants
      readonly editable_fields?: FieldsByType
      readonly open_fields?: FieldsByType
    })
  | (Named & { readonly kind: 'copy'; readonly from: string })
  | (Named & { readonly kind: 'rename'; readonly role: string })
  | {
      readonly kind: 'grants'
      readonly role: string
      /** All of them, as they shall be: what is left out goes. */
      readonly grants: RoleGrants
      /** All fields in whose list the role shall be; left out: as they are. */
      readonly editable_fields?: FieldsByType
    }
  | { readonly kind: 'remove'; readonly role: string; readonly move_to?: string }

interface Asked {
  /** Made here; the same for the effect, the agreement and a repeat, new when the change is another. */
  readonly id: string
  /** `seen` of the effect; null asks for the effect. */
  readonly confirmed: string | null
}
export interface RoleChangeInput extends Asked {
  readonly baseVersionId: string
  readonly change: RoleChange
}
export interface RoleRevertInput extends Asked {
  readonly patchId: string
}

export interface RolesClient {
  projectRoles(projectId: string): Promise<ApiResult<ProjectRoles>>
  changeRole(projectId: string, input: RoleChangeInput): Promise<ApiResult<RoleAnswer>>
  revertRoleChange(projectId: string, input: RoleRevertInput): Promise<ApiResult<RoleAnswer>>
}

export function createRolesClient(api: ApiClient): RolesClient {
  const base = (projectId: string): string => `/api/projects/${encodeURIComponent(projectId)}/roles`
  return {
    projectRoles: (projectId) => api.request('GET', base(projectId), rolesSchema),
    changeRole: (projectId, input) =>
      api.request('POST', `${base(projectId)}/change`, answerSchema, input),
    revertRoleChange: (projectId, input) =>
      api.request('POST', `${base(projectId)}/revert`, answerSchema, input),
  }
}
