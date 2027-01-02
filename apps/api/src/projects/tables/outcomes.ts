// Every way a change of a table can fail and its HTTP answer, in one table (decision 0031, "Adım 3"; the
// pattern of roles/outcomes.ts): what the database functions may answer, what the engine refuses and
// what the handler finds itself. FAILURE_ANSWERS must have a line for each and no other: a missing or a
// spare one does not compile.
import type {
  ArrangeCardEffect,
  ArrangeEffect,
  ColumnEffect,
  GroupFieldEffect,
  NotClosable,
  NotRemovable,
  OptionsEffect,
  PlaceNotRemovable,
  PlacesEffect,
  RenameEffect,
  StandingEffect,
  TableRefusal,
  TableRefusalCode,
} from '@qualitek/engine'
import type { ProjectErrorReply } from '../project-reply.ts'
import type { Label } from '../roles/labels.ts'
import type { FailureOf } from '../roles/outcomes.ts'
import type { KeptBy } from './removal.ts'

/** What app_definition_activate_table answers besides what the lock has answered already. */
export const ACTIVATE_FAILURES = [
  'not_authenticated',
  'not_found',
  'forbidden',
  'column_in_use',
  'option_in_use',
  'place_in_use',
  // A fault of this server or of the database, never of the person who asks.
  'invalid_patch',
] as const

/** What only the handler knows. */
type OwnFailure =
  /** The id is used by another request. */
  | 'conflict'
  | 'project_archived'
  /** The definition is not the one the person worked on any more. */
  | 'definition_changed'
  /** Only the change that wrote the definition in force can be taken back. */
  | 'not_latest'
  | 'table_change_limit_reached'
  /** Of several columns at once: which of them cannot be added, and why; none is. */
  | 'columns_refused'

export type TableFailure =
  | (typeof ACTIVATE_FAILURES)[number]
  | FailureOf<'app_definition_lock'>
  | TableRefusalCode
  | NotRemovable['code']
  | NotClosable['code']
  | PlaceNotRemovable['code']
  | OwnFailure

type Answer = Pick<ProjectErrorReply, 'status' | 'code'>
const answer = (status: Answer['status'], code: string): Answer => ({ status, code })

export const FAILURE_ANSWERS: Readonly<Record<TableFailure, Answer>> = {
  validation_failed: answer(400, 'validation_failed'),
  not_authenticated: answer(401, 'not_authenticated'),
  forbidden: answer(403, 'forbidden'),
  not_found: answer(404, 'not_found'),
  conflict: answer(409, 'conflict'),
  project_archived: answer(409, 'project_archived'),
  definition_changed: answer(409, 'definition_changed'),
  definition_outdated: answer(409, 'definition_outdated'),
  not_latest: answer(409, 'not_latest'),
  column_name_taken: answer(409, 'column_name_taken'),
  columns_refused: answer(409, 'columns_refused'),
  table_full: answer(409, 'table_full'),
  column_not_removable: answer(409, 'column_not_removable'),
  column_in_use: answer(409, 'column_in_use'),
  option_in_use: answer(409, 'option_in_use'),
  option_name_taken: answer(409, 'option_name_taken'),
  option_not_closable: answer(409, 'option_not_closable'),
  options_full: answer(409, 'options_full'),
  places_full: answer(409, 'places_full'),
  place_in_use: answer(409, 'place_in_use'),
  place_not_removable: answer(409, 'place_not_removable'),
  group_not_open: answer(409, 'group_not_open'),
  column_rejected: answer(422, 'column_rejected'),
  table_change_limit_reached: answer(429, 'table_change_limit_reached'),
  // Told apart in the log alone.
  invalid_patch: answer(500, 'internal_error'),
}

export const failureReply = (
  failure: TableFailure,
  more: Pick<ProjectErrorReply, 'details' | 'retryAfterSeconds'> = {},
): ProjectErrorReply => ({ ok: false, ...FAILURE_ANSWERS[failure], ...more })

/** What the engine refused. Why the validator did is for the log: nothing the person typed is wrong. */
export function refusalReply(refusal: TableRefusal): ProjectErrorReply {
  switch (refusal.code) {
    case 'validation_failed': {
      const fields = refusal.problems.map(({ at, rule }) => ({ field: at, rule }))
      return failureReply('validation_failed', { details: { fields } })
    }
    case 'column_name_taken':
      return failureReply('column_name_taken', {
        details: {
          takenIn: refusal.takenIn,
          ...(refusal.at === undefined ? {} : { at: refusal.at }),
        },
      })
    case 'table_full':
    case 'options_full':
    case 'places_full':
      return failureReply(refusal.code, { details: { limit: refusal.limit } })
    case 'option_name_taken': {
      const { at, isOpen, like } = refusal
      return failureReply('option_name_taken', { details: { at, isOpen, like } })
    }
    default:
      return failureReply(refusal.code)
  }
}

/** Of the options of a list (options.ts): the engine's, with the numbers of the records and the names of the places. */
export interface OptionsTold extends Pick<
  OptionsEffect,
  'kind' | 'added' | 'onlyNames' | 'tables' | 'ruleTables'
> {
  readonly renamed: readonly {
    readonly was: Label
    readonly label: Label
    readonly filled: number
    readonly usedIn: readonly KeptBy[]
    readonly losesShort?: Label
  }[]
  readonly closed: readonly { readonly label: Label; readonly filled: number }[]
  readonly opened: readonly Label[]
}

/** Of the places of a link (places.ts): the engine's, with the numbers of the records in the place of its own. */
export interface PlacesTold extends Omit<PlacesEffect, 'renamed' | 'added' | 'removed'> {
  readonly renamed: readonly {
    readonly was: Label
    readonly name: Label
    readonly filled: number
    readonly imports: readonly string[]
  }[]
  readonly added: readonly { readonly name: Label; readonly after: Label | null }[]
  readonly removed: { readonly name: Label; readonly imports: readonly string[] } | null
}

/** What a change would do, as the engine says it. */
export type TableEffect =
  | ColumnEffect
  | GroupFieldEffect
  | RenameEffect
  | StandingEffect
  | ArrangeEffect
  | ArrangeCardEffect
  | OptionsTold
  | PlacesTold
/** 200 without an agreement. Nothing is written. */
export const effectData = (effect: TableEffect, endsInstallUndo: boolean): object => ({
  result: 'effect',
  effect: { ...effect, endsInstallUndo },
})

export interface Applied {
  readonly id: string
  readonly versionId: string
  /**
   * The column that was added, renamed, taken away, brought back, whose options or places were changed, or of the change that was
   * taken back; undefined, and not in the answer: the change is of the whole table or of a card.
   */
  readonly field: string | undefined
  readonly at: Date
}
export const appliedData = ({ id, versionId, field, at }: Applied): object => ({
  result: 'applied',
  change: { id, versionId, field, at: at.toISOString() },
})
