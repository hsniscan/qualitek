import { z } from 'zod/mini'
import { labelSchema } from './install-client.ts'

// The words the role endpoints speak in (decision 0014, sections 12 and 15). The server says what is
// open, closed or in the way; the page shows it and works out no right itself (rule 6).

export const RECORD_ACTIONS = [
  'read',
  'create',
  'update',
  'delete',
  'export',
  'import',
  'assign',
] as const
export type RecordAction = (typeof RECORD_ACTIONS)[number]

export const PARTY_SCOPES = ['own', 'assigned', 'all'] as const
export type PartyScope = (typeof PARTY_SCOPES)[number]

/** What a list of roles outside the roles is for. */
export const ROLE_LIST_KINDS = [
  'edit',
  'replace',
  'person',
  'submit',
  'approve',
  'revoke',
  'move',
  'point',
  'import',
  'notify',
] as const
export type RoleListKind = (typeof ROLE_LIST_KINDS)[number]

const action = z.enum(RECORD_ACTIONS)
const listKind = z.enum(ROLE_LIST_KINDS)
/** Labels of the parts on the way to a place, from the outside in: the workflow, then its step. */
const labels = z.array(labelSchema)

/** Record type -> fields, as the lists of a role name them. */
export const fieldsByTypeSchema = z.record(z.string(), z.array(z.string()))
export type FieldsByType = z.infer<typeof fieldsByTypeSchema>

/** One thing a role lets somebody do; ids are looked up in the lists of the role page. */
export const rightSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('definition'), level: z.enum(['view', 'edit']) }),
  z.object({ kind: z.literal('manage_users') }),
  z.object({ kind: z.literal('ai_spend') }),
  z.object({ kind: z.literal('module'), module: z.string() }),
  /** `module` false: the role has not the module of the type, so the action only stands there. */
  z.object({ kind: z.literal('record'), type: z.string(), action, module: z.boolean() }),
  z.object({ kind: z.literal('field'), type: z.string(), action, path: z.string() }),
  /** Fields added later: of the type, or of the group, link or table `within`. */
  z.object({
    kind: z.literal('later_fields'),
    type: z.string(),
    action,
    within: z.nullable(z.string()),
  }),
  z.object({ kind: z.literal('list'), list: listKind, at: z.string(), labels }),
])
export type RoleRight = z.infer<typeof rightSchema>

export const dutySchema = z.object({ kind: listKind, at: z.string(), labels })
export type RoleDuty = z.infer<typeof dutySchema>

/** `last_role`: nobody else is in the list, so the role cannot leave it. */
export const HELD_REASONS = ['last_role', 'inspection_point'] as const
export const heldSchema = z.object({
  kind: listKind,
  at: z.string(),
  labels,
  reason: z.enum(HELD_REASONS),
})
export type HeldDuty = z.infer<typeof heldSchema>

/** Somebody in the way, by the name the people page shows. */
export const blockedPersonSchema = z.object({ id: z.string(), name: z.string() })
export type BlockedPerson = z.infer<typeof blockedPersonSchema>
