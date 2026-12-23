import type { HeldDuty, RecordAction } from '../api/role-parts.ts'
import type { ProjectRoles, RoleDetails } from '../api/roles-client.ts'
import type { Giveable, Power } from './giveable.ts'
import {
  actionsOf,
  hasModule,
  sees,
  writes,
  type FieldPart,
  type RecordType,
  type Rights,
} from './grants.ts'

// Which boxes stay closed (decision 0014, section 12). The server says it all: that the role is locked,
// what the person cannot give, that it is the only role of its kind. A box that is on can always be
// turned off by them, and on again: what the role has already is not given.

export interface Closing {
  /** The id of the sentence that says why nothing of the role can be changed; null: it can. */
  readonly all: string | null
  readonly power: (power: Power) => boolean
  readonly module: (module: string) => boolean
  readonly action: (type: RecordType, action: RecordAction, rights: Rights) => boolean
  readonly writing: (type: string, field: FieldPart) => boolean
  readonly seeing: (type: string, field: FieldPart) => boolean
  /** The role is the only one in the field's own list of writers: it cannot leave it. */
  readonly lastWriter: (type: string, path: string) => boolean
  /** It is the only role that changes the roles: that, and seeing everything, stays. */
  readonly onlyAdmin: boolean
}

/** The field whose own list of writers a duty is about: /record_types/<type>/fields/<field>/… */
function writtenField({ kind, at }: HeldDuty): string | null {
  if (kind !== 'edit') return null
  const [, type, field, part] = at
    .split('/')
    .filter((name) => name !== '')
    .filter((_name, index) => index === 0 || index % 2 === 1)
  return [type, part === undefined ? field : `${field ?? ''}.${part}`].join(' ')
}

/** `start`: what the role has now, before anything was changed here. */
export function closingOf(
  role: RoleDetails | null,
  start: Rights,
  giveable: Giveable,
  locked: string | null,
): Closing {
  const last = new Set((role?.held ?? []).map(writtenField))
  const { grants } = start
  const has: Readonly<Record<Power, boolean>> = {
    definition_view: grants.definition !== 'none',
    definition_edit: grants.definition === 'edit',
    manage_users: grants.manage_users === true,
    ai_spend: grants.ai_spend,
  }
  return {
    all: locked,
    power: (power) => !giveable.power(power) && !has[power],
    module: (module) => !giveable.module(module) && !hasModule(start, module),
    action: ({ id, module }, action, rights) => {
      const isOpen = hasModule(rights, module)
      const had = actionsOf(start, id).includes(action) && (!isOpen || hasModule(start, module))
      // What is on, by a module that was opened here, can be turned off all the same.
      return !giveable.action(id, action, isOpen) && !had && !actionsOf(rights, id).includes(action)
    },
    writing: (type, field) => !giveable.writing(type, field.path) && !writes(start, type, field),
    seeing: (type, field) => !giveable.seeing(type, field.path) && !sees(start, type, field),
    lastWriter: (type, path) => last.has(`${type} ${path}`),
    onlyAdmin: role?.onlyAdmin === true,
  }
}

/** Actions that can be set for every table at once. */
export const BULK_ACTIONS = ['create', 'update', 'delete', 'export', 'import'] as const

export type Share = 'none' | 'some' | 'all'
export const shareOf = (on: number, all: number): Share =>
  on === 0 ? 'none' : on === all ? 'all' : 'some'

/** The tables the role sees and where the action can be turned on. */
export const bulkTypes = (
  rights: Rights,
  { types }: ProjectRoles,
  action: RecordAction,
  closing: Closing,
): readonly RecordType[] =>
  types.filter(
    (type) =>
      type.actions.includes(action) &&
      hasModule(rights, type.module) &&
      actionsOf(rights, type.id).includes('read') &&
      !closing.action(type, action, rights),
  )
