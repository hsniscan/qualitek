import { z } from 'zod/mini'
import { labelSchema } from './install-client.ts'
import {
  blockedPersonSchema,
  heldSchema,
  rightSchema,
  type BlockedPerson,
  type HeldDuty,
  type RoleRight,
} from './role-parts.ts'

// details of the refusals of a role change (decision 0014, section 15). Each part is read on its own:
// one the page cannot read is left out, and the message of the code is shown without it.

/** Why a manager may not touch a role, or what he has not himself. */
export const ESCALATION_REASONS = ['restricted_role', 'own_role', 'missing_rights'] as const
export type EscalationReason = (typeof ESCALATION_REASONS)[number]

/** 422 role_rejected: what the validator found, and where, with the labels on the way there. */
const rejectionSchema = z.object({
  code: z.string(),
  where: z.string(),
  labels: z.array(labelSchema),
})
/** 400 invalid_change: which part of the request is wrong. */
const wrongPartSchema = z.object({ at: z.string(), rule: z.string() })

export type RoleRejection = z.infer<typeof rejectionSchema>
export type WrongPart = z.infer<typeof wrongPartSchema>

export interface RoleRefusal {
  /** The role it is about; null: the one that is being made. */
  readonly role?: string | null
  readonly reason?: EscalationReason
  /** role_escalation, reason missing_rights. */
  readonly rights?: readonly RoleRight[]
  /** role_has_duty. */
  readonly places?: readonly HeldDuty[]
  /** role_in_use and the other refusals about members. There may be others in the way for another reason. */
  readonly people?: readonly BlockedPerson[]
  /** role_limit_reached. */
  readonly limit?: number
  readonly rejections?: readonly RoleRejection[]
  readonly wrongParts?: readonly WrongPart[]
}

const PARTS = {
  role: ['role', z.nullable(z.string())],
  reason: ['reason', z.enum(ESCALATION_REASONS)],
  rights: ['rights', z.array(rightSchema)],
  places: ['places', z.array(heldSchema)],
  people: ['people', z.array(blockedPersonSchema)],
  limit: ['limit', z.number()],
  rejections: ['problems', z.array(rejectionSchema)],
  wrongParts: ['problems', z.array(wrongPartSchema)],
} as const satisfies Record<keyof RoleRefusal, readonly [string, z.ZodMiniType]>

const ROLE_CODES: ReadonlySet<string> = new Set([
  'forbidden',
  'invalid_change',
  'no_definition_editor',
  'party_mismatch',
  'party_required',
  'person_removed',
  'role_escalation',
  'role_has_duty',
  'role_in_use',
  'role_limit_reached',
  'role_name_taken',
  'role_not_allowed',
  'role_rejected',
  'role_unknown',
])

/** What the refusal says beside its code, or undefined when it says nothing the page can read. */
export function roleRefusal(code: string, details: unknown): RoleRefusal | undefined {
  if (!ROLE_CODES.has(code) || typeof details !== 'object' || details === null) return undefined
  const sent = details as Readonly<Record<string, unknown>>
  const found = Object.entries(PARTS).flatMap(([part, [name, schema]]) => {
    if (!Object.hasOwn(sent, name)) return []
    const parsed = schema.safeParse(sent[name])
    return parsed.success ? [[part, parsed.data] as const] : []
  })
  return found.length === 0 ? undefined : Object.fromEntries(found)
}
