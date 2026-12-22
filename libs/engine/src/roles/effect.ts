/**
 * What a role change does, for the window that asks for a confirmation (decision 0014 §13): the part that follows from
 * the definition. How many members and invitations it reaches only the database knows.
 */
import { get } from '@qualitek/definition/json'
import type { FieldsByType } from './change.ts'
import type { RoleComparison, RoleDiff } from './diff.ts'
import { dutyOf } from './edit.ts'
import { opensHidden } from './opens-hidden.ts'
import type { RoleDuty } from './refusal.ts'
import { inShort } from './rights.ts'
import type { Right, RoleVersion } from './rights.ts'
import { cannotOpen } from './warnings.ts'

export interface RoleEffect {
  /** Null: the change makes no difference to any role. */
  readonly role: string | null
  readonly change: RoleDiff['change']
  readonly scope: RoleDiff['scope']
  readonly wider: boolean
  /** In short (inShort): the fields of an action are named only when the action itself stays. */
  readonly gained: readonly Right[]
  readonly lost: readonly Right[]
  /** Copy: what the source gives and this person cannot. */
  readonly dropped: readonly Right[]
  /** Copy: where the source has a duty the copy does not get. */
  readonly duties_left: readonly RoleDuty[]
  /** Create: the fields that start hidden because another role does not see them. */
  readonly starts_hidden: FieldsByType
  /**
   * Fields that would start hidden in a new role and that this change opens, or stops hiding on a type the role does not
   * read yet. With a wider scope all of them the role sees: it did not on those records. It is not refused; the person
   * should know.
   */
  readonly opens_hidden: FieldsByType
  /** Record types the role may open records of but cannot, with the fields that keep it from that; after the change. */
  readonly cannot_open: FieldsByType
  /** Lists of who is told that nobody is in any more. */
  readonly emptied: readonly RoleDuty[]
  /**
   * Lists where nobody could write that have the role now: it cannot go out again while it is alone there. Not those of
   * who is told, which it can leave.
   */
  readonly filled: readonly RoleDuty[]
}

type Extra = Partial<Pick<RoleEffect, 'dropped' | 'duties_left' | 'starts_hidden'>>

/** Lists that had somebody in `before` and have nobody in `after`. */
function emptied(before: RoleVersion, after: RoleVersion): readonly RoleDuty[] {
  const filled = new Set(before.places.filter((p) => p.roles.length > 0).map(({ at }) => at))
  return after.places.filter((p) => p.roles.length === 0 && filled.has(p.at)).map(dutyOf)
}

export function roleEffect(
  { before, after, diffs }: RoleComparison,
  role: string | null,
  extra: Extra = {},
): RoleEffect {
  const { change, scope, wider, gained, lost } = diffs.find((d) => d.role === role) ?? {
    change: 'changed' as const,
    scope: sameScope(after, role ?? ''),
    wider: false,
    gained: [],
    lost: [],
  }
  return {
    role,
    change,
    scope,
    wider,
    gained: inShort(gained),
    lost: inShort(lost),
    dropped: inShort(extra.dropped ?? []),
    duties_left: extra.duties_left ?? [],
    starts_hidden: extra.starts_hidden ?? {},
    opens_hidden: role === null ? {} : opensHidden(before, after, { role, wider }),
    cannot_open: role === null ? {} : cannotOpen(after, role),
    emptied: emptied(before, after),
    filled: emptied(after, before).filter(({ kind }) => kind !== 'notify'),
  }
}

function sameScope({ definition }: RoleVersion, role: string): RoleDiff['scope'] {
  const written = get(get(get(definition, 'roles'), role), 'party_scope') ?? null
  const scope = written as RoleDiff['scope']['after']
  return { before: scope, after: scope }
}
