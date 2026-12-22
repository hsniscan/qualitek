// The bodies of changing the roles and of taking a change back (decision 0014 §13, §15). Every id is
// one the page sends by itself, as is `confirmed`, so a problem is reported under `id`, the one field
// of this kind the page knows (people/input.ts does the same). The change itself is checked by the
// engine, which says where it is wrong: 400 invalid_change.
import type { JsonValue } from '@qualitek/definition'
import { parseId } from '../ids.ts'
import type { Validated } from '../project-route.ts'
import { isSeen } from './seen.ts'

interface Asked {
  /** Made by the page; becomes the patch's id. A repeated request has the same one. */
  readonly id: string
  /** What the page showed before the person agreed (seen.ts); null: only say what would happen. */
  readonly confirmed: string | null
}

export interface ChangeInput extends Asked {
  /** The version the page showed. */
  readonly baseVersionId: string
  /** Not checked yet (parseRoleChange). */
  readonly change: JsonValue
}

export interface RevertInput extends Asked {
  /** The change that is taken back. */
  readonly patchId: string
}

const INVALID = { ok: false, fields: [{ field: 'id', rule: 'invalid' }] } as const

function asked(body: Record<string, unknown>): Asked | null {
  const id = parseId(body['id'])
  const confirmed = body['confirmed'] ?? null
  return id !== null && (confirmed === null || isSeen(confirmed)) ? { id, confirmed } : null
}

export function validateChange(body: Record<string, unknown>): Validated<ChangeInput> {
  const common = asked(body)
  const baseVersionId = parseId(body['baseVersionId'])
  if (common === null || baseVersionId === null) return INVALID
  // A JSON body holds JSON values.
  const change = (body['change'] ?? null) as JsonValue
  return { ok: true, value: { ...common, baseVersionId, change } }
}

export function validateRoleRevert(body: Record<string, unknown>): Validated<RevertInput> {
  const common = asked(body)
  const patchId = parseId(body['patchId'])
  if (common === null || patchId === null) return INVALID
  return { ok: true, value: { ...common, patchId } }
}
