// What a role change answers (decision 0014 §13, §15): a refusal with what the page needs to put it
// into words, and the effect. Ids and the labels of the definition alone; only a person the caller
// sees on the people page anyway is named (readNames).
import type { JsonObject } from '@qualitek/definition'
import type { HeldDuty, Right, RoleDuty, RoleEffect, RoleRefusal } from '@qualitek/engine'
import type { ProjectErrorReply } from '../project-reply.ts'
import type { HolderCount, Holders, NamedMember } from './holders.ts'
import { labelsAt, type Label } from './labels.ts'
import { FAILURE_ANSWERS, type RoleFailure } from './outcomes.ts'

type Details = Readonly<Record<string, unknown>>

export function failureReply(
  failure: RoleFailure,
  { details, retryAfterSeconds }: { details?: Details; retryAfterSeconds?: number } = {},
): ProjectErrorReply {
  return {
    ok: false,
    ...FAILURE_ANSWERS[failure],
    ...(details === undefined ? {} : { details }),
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
  }
}

/** A place of the definition with the labels on the way to it. */
type Placed<T> = T & { readonly labels: readonly Label[] }

const placed =
  (definition: JsonObject) =>
  <T extends { readonly at: string }>(place: T): Placed<T> => ({
    ...place,
    labels: labelsAt(definition, place.at),
  })

/** A right; the one of being in a list says what the list is of. */
export type RightView = Right | Placed<Extract<Right, { kind: 'list' }>>

export const rightsView = (
  definition: JsonObject,
  rights: readonly Right[],
): readonly RightView[] =>
  rights.map((right) => (right.kind === 'list' ? placed(definition)(right) : right))

export const dutiesView = <T extends RoleDuty | HeldDuty>(
  definition: JsonObject,
  duties: readonly T[],
): readonly Placed<T>[] => duties.map((duty) => placed(definition)(duty))

/** Problems told of one request: there can be one for every word of it, and nobody reads them all. */
export const MAX_PROBLEMS = 20
/** Stands in an address for the role that is being made; no id is written like this. */
const NEW_ROLE = '<new>'

/**
 * `newRole`: the id made for this request; nobody can use it and the next request has another one,
 * so it is not told.
 */
function refusalDetails(
  refusal: RoleRefusal,
  definition: JsonObject,
  newRole: string | undefined,
): Details | undefined {
  const known = (role: string): string | null => (role === newRole ? null : role)
  const told = (where: string): string =>
    newRole === undefined ? where : where.replaceAll(newRole, NEW_ROLE)
  switch (refusal.code) {
    case 'invalid_change':
      return { problems: refusal.problems.slice(0, MAX_PROBLEMS) }
    case 'role_unknown':
    case 'role_not_allowed':
    case 'role_name_taken':
      return { role: known(refusal.role) }
    case 'role_escalation': {
      const { role, reason, rights } = refusal
      return { role: known(role), reason, rights: rightsView(definition, rights) }
    }
    case 'role_limit_reached':
      return { limit: refusal.limit }
    case 'role_has_duty':
      return { role: known(refusal.role), places: dutiesView(definition, refusal.places) }
    case 'role_rejected':
      return {
        problems: refusal.problems.slice(0, MAX_PROBLEMS).map(({ code, where }) => ({
          code,
          where: told(where),
          labels: labelsAt(definition, where),
        })),
      }
    case 'forbidden':
    case 'no_admin_role':
      return undefined
  }
}

/** What the engine refused; `definition` is the one the change starts from. */
export function refusalReply(
  refusal: RoleRefusal,
  definition: JsonObject,
  newRole?: string,
): ProjectErrorReply {
  const details = refusalDetails(refusal, definition, newRole)
  return failureReply(refusal.code, details === undefined ? {} : { details })
}

const effectView = (
  definition: JsonObject,
  effect: RoleEffect,
  newRole: string | undefined,
): Details => ({
  role: effect.role === newRole ? null : effect.role,
  change: effect.change,
  scope: effect.scope,
  wider: effect.wider,
  gained: rightsView(definition, effect.gained),
  lost: rightsView(definition, effect.lost),
  dropped: rightsView(definition, effect.dropped),
  dutiesLeft: dutiesView(definition, effect.duties_left),
  startsHidden: effect.starts_hidden,
  opensHidden: effect.opens_hidden,
  cannotOpen: effect.cannot_open,
  emptied: dutiesView(definition, effect.emptied),
  filled: dutiesView(definition, effect.filled),
})

const peopleOf = ({ members, invitations }: Holders): HolderCount => {
  const active = members.filter((member) => member.active).length
  return { active, inactive: members.length - active, invitations: invitations.length }
}

export interface Shown {
  readonly definition: JsonObject
  readonly effect: RoleEffect
  readonly newRole: string | undefined
  readonly holders: Holders
  readonly seen: string
  /** Those the problem is about. */
  readonly names: readonly NamedMember[]
  /** Once it is made this person cannot take it back, and the owner of the account can. */
  readonly ownerOnlyUndo: boolean
}

/** 200 without an agreement: what the change would do. Nothing is written. */
export const effectData = ({
  definition,
  effect,
  newRole,
  holders,
  seen,
  names,
  ownerOnlyUndo,
}: Shown): Details => ({
  result: 'effect',
  seen,
  effect: effectView(definition, effect, newRole),
  people: peopleOf(holders),
  ownerOnlyUndo,
  problem:
    holders.problem === null
      ? null
      : { code: FAILURE_ANSWERS[holders.problem.code].code, people: names },
})

/** The change says what is so already: nothing was written and there is nothing to agree to. */
export const UNCHANGED: Details = { result: 'unchanged' }
