// What a route inside a project says about who may call it (decision 0014 §11). Every route says
// it: a route without it does not compile, and checkAccess stops the server from starting when the
// type was forced. The kind also decides the lock of a writing route (locksProject).
import type {
  Access,
  FormDefinition,
  RecordAction,
  RecordGrant,
  ViewDefinition,
} from '@qualitek/engine'
import { RECORD_ACTIONS } from '@qualitek/engine'
import type { ScopeMode } from '@qualitek/db/query'
import { PEOPLE_LEVELS, type PeopleLevel } from '../../people/views.ts'

/** Everyone who may enter the project; only for the summary of the project itself. */
export interface ProjectAccess {
  readonly kind: 'project'
}
/** An owner of the company account: installing packages, a backup. */
export interface OwnerAccess {
  readonly kind: 'account_owner'
}
/** The level app_project_people_level answers; `owner` is enough for `manager`. */
export interface PeopleAccess {
  readonly kind: 'people'
  readonly level: PeopleLevel
}
export interface DefinitionAccess {
  readonly kind: 'definition'
  readonly level: 'view' | 'edit'
}
/** Changing the roles of the project. */
export interface RolesAccess {
  readonly kind: 'roles'
}
/** One action on one record type; `type` finds the type in the validated request. */
export interface RecordAccess<I, P, X extends RecordAction = RecordAction> {
  readonly kind: 'record'
  readonly action: X
  readonly type: (request: { readonly input: I; readonly params: P }) => string
}
/**
 * The record types are not known from the request (undoing an operation, a search over all types):
 * the handler asks its `access` for a grant of each type it touches. Needs a reason in the route
 * table test.
 */
export interface RecordsAccess {
  readonly kind: 'records'
  /**
   * The gate asks for the person's level among the people as well and fills in `access.people`: for the
   * operations, some of which are about people (decision 0019 §1).
   */
  readonly people?: true
}

/**
 * One table of the person's own menu; `view` finds its id in the address. One that is not offered
 * answers like one that does not exist (decision 0021 §4). Its handler can write nothing but the
 * person's own arrangement of it (ViewWork).
 */
export interface ViewAccess<P> {
  readonly kind: 'view'
  readonly view: (request: { readonly params: P }) => string
}

/** The routes whose handler gets the project's transaction. */
export type ScopedAccess =
  ProjectAccess | OwnerAccess | PeopleAccess | DefinitionAccess | RolesAccess

export type RouteAccess<I = never, P = never> =
  ScopedAccess | RecordAccess<I, P> | RecordsAccess | ViewAccess<P>

/** What the gate found out while it asked; the handler gets it and does not ask again. */
export type FoundBy<A extends ScopedAccess> = A extends PeopleAccess
  ? { readonly level: PeopleLevel }
  : A extends DefinitionAccess | RolesAccess
    ? { readonly access: Access }
    : A extends ProjectAccess
      ? /** Null while the project has no definition. */ { readonly access: Access | null }
      : object

/** What the gate found out for a record route. */
export interface FoundForRecords {
  readonly access: Access
}
export interface FoundForRecord<X extends RecordAction> extends FoundForRecords {
  readonly grant: RecordGrant<X>
}

/** What the gate found out for a table: what the person sees of it, and the stamp that goes with it. */
export interface FoundForView extends FoundForRecord<'read'> {
  readonly view: ViewDefinition
  /** The form a record of the table is added in; null: this person adds none here (decision 0023 §3). */
  readonly form: FormDefinition | null
  readonly stamp: string
}

const DEFINITION_LEVELS: readonly unknown[] = ['view', 'edit']

const refuse = (what: string): never => {
  throw new Error(`projectRoute: ${what}`)
}

/** The kinds whose handler gets no transaction. */
export const isRecordKind = (kind: RouteAccess['kind']): boolean =>
  kind === 'record' || kind === 'records'

function checkRecord(access: RecordAccess<never, never>, writes: boolean): void {
  if (!RECORD_ACTIONS.includes(access.action)) refuse('unknown record action')
  if (typeof access.type !== 'function') refuse('a record route says how its type is found')
  // An export may have to write (a long one is a job); every other action is one or the other.
  if (access.action === 'export') return
  if ((access.action === 'read') === writes) {
    refuse('a record route reads with the action read and writes with any other')
  }
}

/**
 * Throws when a declaration is missing, unknown or not possible for a route that writes. Runs when
 * the route is registered, that is while the server starts. Any mode but `read` counts as writing.
 */
export function checkAccess(access: RouteAccess | undefined, mode: ScopeMode): void {
  const writes = mode !== 'read'
  switch (access?.kind) {
    case 'project':
      // No row of the lock table (decision 0011 §4) covers such a write: add one first.
      if (writes) refuse('no writing route may be open to everyone in the project')
      return
    case 'definition':
      if (!DEFINITION_LEVELS.includes(access.level)) refuse('unknown definition level')
      if (writes) refuse('a route that changes the definition is not of the kind definition')
      return
    case 'people':
      if (!PEOPLE_LEVELS.includes(access.level)) refuse('unknown people level')
      return
    case 'record':
      checkRecord(access, writes)
      return
    case 'view':
      if (typeof access.view !== 'function') refuse('a view route says how its view is found')
      return
    case 'account_owner':
    case 'roles':
    case 'records':
      return
    default:
      refuse('a route must say who may call it (access)')
  }
}

/**
 * Whether the scope locks the project row FOR SHARE (decision 0011 §4, the lock table): only for a
 * route that writes records. The functions behind every other writing route lock for themselves, the
 * account row first; a lock taken here as well would deadlock with them.
 */
export const locksProject = (access: RouteAccess, mode: ScopeMode): boolean =>
  isRecordKind(access.kind) && mode !== 'read'

/**
 * Every other writing route: its functions wait for the project in the database, so it may use only
 * the connections set aside for changes (change-slots.ts, decision 0018 §3). Not that of a view: what
 * a person arranges on their own screen waits for nobody.
 */
export const locksForItself = (access: RouteAccess, mode: ScopeMode): boolean =>
  !isRecordKind(access.kind) && access.kind !== 'view' && mode !== 'read'
