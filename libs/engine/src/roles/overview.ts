/**
 * What the roles of a definition look like to one person before anything is asked for (decision 0014 §12, §15): which
 * roles he may touch and why not, what he cannot give, what a role warns of. A screen draws by it and works out nothing
 * itself (rule 6); the change is asked everything again.
 */
import { get, has, keys } from '@qualitek/definition/json'
import type { JsonObject } from '@qualitek/definition'
import { RECORD_ACTIONS } from '../access/types.ts'
import type { AccessPerson, RecordAction } from '../access/index.ts'
import type { FieldsByType } from './change.ts'
import { accessDiff } from './diff.ts'
import type { RoleComparison } from './diff.ts'
import { addToList, setRole } from './edit.ts'
import { giveableRights, refuseTarget } from './permission.ts'
import type { RoleRefusal } from './refusal.ts'
import { inShort, rightsWithout, roleVersion } from './rights.ts'
import type { Right, Rights, RoleVersion } from './rights.ts'
import { startingHidden } from './starting-hidden.ts'
import { roleWarnings } from './warnings.ts'
import type { RoleWarnings } from './warnings.ts'

/** Everything here holds for one version of the definition; keep it as long as the version is of interest. */
export interface RoleOverview {
  /** The actions a role can have on each record type: `assign` only where a record can be assigned. */
  readonly actions: Readonly<Record<string, readonly RecordAction[]>>
  /** The fields hidden from a role made from nothing unless they are opened (open_fields). */
  readonly startsHidden: FieldsByType
  readonly warnings: Readonly<Record<string, RoleWarnings>>
  /** Why the person may not change, rename or remove the role; null: he may. */
  readonly refuses: (person: AccessPerson, role: string) => RoleRefusal | null
  /** What a role can have and this person cannot give, in short; nothing for the account owner. */
  readonly cannotGive: (person: AccessPerson) => readonly Right[]
  /** Going back to the definition the last change was made from, for checkRoleRights: who may take the change back. */
  readonly undoTo: (previous: JsonObject) => RoleComparison
}

/** No role has this id: it is none. */
const EVERYTHING = '*'

const recordTypes = (definition: JsonObject): readonly string[] =>
  keys(get(definition, 'record_types'))

const actionsOf = (definition: JsonObject, type: string): readonly RecordAction[] => {
  const access = get(get(get(definition, 'record_types'), type), 'party_access')
  return RECORD_ACTIONS.filter((action) => action !== 'assign' || has(access, 'assignable'))
}

/** The rights of a role that has all of them, in every list a change of roles writes to. */
function everyRight({ definition, places }: RoleVersion, actions: RoleOverview['actions']): Rights {
  const role: JsonObject = {
    party_scope: 'all',
    modules: keys(get(definition, 'modules')),
    records: actions,
    definition: 'edit',
    ai_spend: true,
    manage_users: true,
  }
  const full = places
    .filter(({ kind }) => ['edit', 'replace', 'person'].includes(kind))
    .reduce((d, place) => addToList(d, place, EVERYTHING), setRole(definition, EVERYTHING, role))
  return roleVersion(full).rightsOf(EVERYTHING).rights
}

export function roleOverview(definition: JsonObject): RoleOverview {
  const version = roleVersion(definition)
  const actions = Object.fromEntries(
    recordTypes(definition).map((type) => [type, actionsOf(definition, type)]),
  )
  let every: Rights | undefined
  return {
    actions,
    startsHidden: startingHidden(definition),
    warnings: roleWarnings(definition),
    refuses: (person, role) => refuseTarget(version, person, role),
    // compared on versions of their own: the rights of every role would stay in this one as long as it is kept
    undoTo: (previous) => ({
      before: version,
      after: roleVersion(previous),
      diffs: accessDiff(definition, previous),
    }),
    cannotGive: (person) => {
      const giveable = giveableRights(version, person)
      if (giveable === null) return []
      every ??= everyRight(version, actions)
      return inShort(rightsWithout(every, giveable))
    },
  }
}
