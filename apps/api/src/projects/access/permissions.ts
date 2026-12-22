// What the person may do in the project, for the page (decision 0014 §15). The page hides by it and
// decides nothing (rule 6): the gate and the record functions ask again. It names only modules and
// record types that are open to the person.
import {
  RECORD_ACTIONS,
  type Access,
  type DefinitionLevel,
  type RecordAction,
} from '@qualitek/engine'

export interface Permissions {
  readonly definition: DefinitionLevel
  readonly manageRoles: boolean
  readonly modules: readonly string[]
  /** For each record type with at least one permitted action, those actions. */
  readonly actions: Readonly<Record<string, readonly RecordAction[]>>
}

export function permissionsOf(access: Access): Permissions {
  const actions = [...access.compiled.types.keys()]
    .toSorted()
    .map((type) => [type, RECORD_ACTIONS.filter((a) => access.record(type, a) !== null)] as const)
    .filter(([, permitted]) => permitted.length > 0)
  return {
    definition: access.definition,
    manageRoles: access.manageRoles,
    modules: [...access.modules].toSorted(),
    actions: Object.fromEntries(actions),
  }
}
