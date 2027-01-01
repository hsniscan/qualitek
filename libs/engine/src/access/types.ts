/** The words of the access layer (decision 0014 §1, §2, §6). Types only, apart from the list of actions. */
import type { AccessStep, Holds, JsonObject } from '@qualitek/definition'
import type { CompiledCard } from '../cards/types.ts'
import type { Label } from './column-names.ts'
import type { CompiledForm } from './form-compile.ts'
import type { CompiledOpening } from './opening.ts'
import type { RecordGrant, ReferenceGrant, SeeAction } from './grant.ts'
import type { CompiledMenu, MenuProblem } from './menu-compile.ts'
import type { PastNames } from './past-fields.ts'
import type { CompiledDescribe, CompiledTable } from './view-compile.ts'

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

export type DefinitionLevel = 'none' | 'view' | 'edit'
/** The answer of the database function app_project_people_level; never worked out here. */
export type PeopleLevel = 'owner' | 'manager' | null

/** Where a person stands in a project; every value comes from the project scope of the request. */
export interface AccessPerson {
  readonly accountOwner: boolean
  /** Whether the membership is active; the roles of an ended one do not count. */
  readonly isMember: boolean
  readonly roleKeys: readonly string[]
  readonly partyId: string | null
  readonly people: PeopleLevel
}

// ----------------------------------------------------------------------------- which records
/** One step from a record to a linked one. Reverse: `field` belongs to the record type the step arrives at. */
export interface LinkStep {
  readonly from: string
  readonly field: string
  readonly reverse: boolean
  readonly to: string
}

/**
 * Whose the reached record must be: the party of its first (`owner`) or second party field, or the party it is
 * assigned to.
 */
export type Holder = 'owner' | 'second' | 'assigned'

/** Fields that cannot be split: seen only when every record reached by `link` is the holder's, and there is one. */
export interface Whole {
  readonly fields: readonly string[]
  /** `fields` with their parts and everything worked out from them: what closes when the condition fails. */
  readonly closes: ReadonlySet<string>
  readonly link: readonly LinkStep[]
  readonly holder: Holder
}

/**
 * A way a record is open to a narrow role. The row filter turns each into SQL; `partyId` of the permit is the party.
 *   owner     party_field is the party                 (record.party_id)
 *   second    party_access.field is the party          (record.second_party_id)
 *   creator   the party opened it                      (record.created_party_id)
 *   assigned  the record is assigned to the party
 *   shared    the owner is a party of one of the kinds
 *   via       a linked record is the party's or assigned to it
 */
export type Way =
  | { readonly kind: 'owner' | 'second' | 'creator' | 'assigned' }
  | { readonly kind: 'shared'; readonly ownerKinds: readonly string[] }
  | {
      readonly kind: 'via'
      readonly link: readonly LinkStep[]
      readonly holder: Holder
      readonly whole?: Whole
    }

/** Every record, or those one of the ways opens (never empty). */
export type Reach = 'all' | readonly Way[]

// ----------------------------------------------------------------------------- what a role gives on a record type
/** What one role gives for one action on one record type. Permits are never merged: each keeps its own fields. */
export interface Permit {
  /** Null: the rights of the account owner, which no role gives. */
  readonly role: string | null
  readonly reach: Reach
  /** Set whenever `reach` is a list. */
  readonly partyId: string | null
  /** Paths as in a role's field list; a container is in it when any of its parts is. */
  readonly visible: ReadonlySet<string>
  /**
   * Empty unless the action writes fields (create, update, import). A group or table is in it only when every part of
   * it is.
   */
  readonly writable: ReadonlySet<string>
  /**
   * Values gathered from other records that this role may upload (`importable`, decision 0034 §5). Only an upload writes
   * them and only undoing takes them back; to every other write they are closed like any other of their kind.
   */
  readonly loadable: ReadonlySet<string>
  /**
   * Of the same values those the role sees but may not upload by itself (decision 0034 §7): what it brings there waits
   * for the yes of whoever may. It writes nothing by this.
   */
  readonly proposable: ReadonlySet<string>
}

/** Who asks to write: `loads`: an upload, or whoever undoes a change. */
export interface HowWritten {
  readonly loads: boolean
  /**
   * Of a new record of an upload: fields whose number the file brings although the program gives it. No role writes them;
   * the rights to open a record and to import, in one role, are enough (importingAccess).
   */
  readonly gives?: ReadonlySet<string> | undefined
}

// ----------------------------------------------------------------------------- the answer for one person
/** A role of the person that gave nothing; the caller logs it as a warning. */
export interface IgnoredRole {
  readonly role: string
  readonly reason: 'unknown' | 'broken' | 'party_missing'
}

export interface Access {
  readonly definition: DefinitionLevel
  /** One role has definition "edit", manage_users and party_scope "all" together, or the person owns the account. */
  readonly manageRoles: boolean
  readonly people: PeopleLevel
  readonly modules: ReadonlySet<string>
  /** Null when not permitted, also for a record type that does not exist. Asked again, the same object. */
  readonly record: <A extends RecordAction>(type: string, action: A) => RecordGrant<A> | null
  /**
   * What an upload may write (decision 0034, contract §2, rule 1): `record` of only the roles that may import the type
   * as well, each as wide as it is alone. Asked by importingAccess, and by nobody else.
   */
  readonly importing: (
    type: string,
    action: 'create' | 'update',
  ) => RecordGrant<'create' | 'update'> | null
  /**
   * For the yes or no to a value that waits for one (decide.ts; decision 0034 §7): `update` of only the roles the field
   * names for it, each as wide as it is alone. `path` as in a role's field list. Null: none of them, or nothing there
   * can wait for a yes. Asked again, the same object.
   */
  readonly deciding: (type: string, path: string) => RecordGrant<'update'> | null
  /**
   * For a step, a state or a party point of the workflow of a record type (decision 0020 §7): one permit for every role
   * that reads the type, on the records that are its own work, whether or not it has `update`. The ownership of the
   * account gives none. Null when no role reads the type or none of them has work in it.
   */
  readonly step: (type: string) => RecordGrant<'step'> | null
  /** For the links of a record that is read, or of one that is exported. */
  readonly reference: {
    (type: string): ReferenceGrant<'read'> | null
    <A extends SeeAction>(type: string, action: A): ReferenceGrant<A> | null
  }
  readonly ignoredRoles: readonly IgnoredRole[]
  /** The roles of the person that count. */
  readonly roles: ReadonlySet<string>
  /** For the other parts of the layer. */
  readonly compiled: CompiledAccess
}

// ----------------------------------------------------------------------------- a definition version, compiled
/** Something in the definition that gives less than it says; the caller logs it as an error. */
export type AccessProblem =
  | { readonly kind: 'role_broken'; readonly role: string; readonly reason: string }
  /** The role names a module or record type that does not exist ('modules.x', 'records.x'); the rest of it works. */
  | { readonly kind: 'role_unknown_name'; readonly role: string; readonly path: string }
  | { readonly kind: 'path_unresolved'; readonly type: string; readonly path: string }
  | { readonly kind: 'dependency_unresolved'; readonly type: string; readonly path: string }
  /** A module or a tab that is hidden from everyone, or a part that opens nothing. */
  | MenuProblem

/**
 * Where a field added later is open to the role by itself: null for the record type, a path for the parts of that group,
 * table or link. Of a link without extra fields the link itself says it.
 */
export interface LaterFields {
  readonly seen: ReadonlySet<string | null>
  readonly written: ReadonlySet<string | null>
}

/** What a role gives on one record type, before the party of a person is known. */
export interface RoleRecord {
  readonly actions: ReadonlySet<RecordAction>
  readonly hasModule: boolean
  readonly visible: ReadonlySet<string>
  readonly writable: ReadonlySet<string>
  readonly loadable: ReadonlySet<string>
  readonly proposable: ReadonlySet<string>
  readonly later: LaterFields
  readonly reach: (action: RecordAction) => Reach
}

export interface CompiledRole {
  readonly needsParty: boolean
  readonly definition: DefinitionLevel
  readonly managesRoles: boolean
  readonly modules: ReadonlySet<string>
  readonly records: ReadonlyMap<string, RoleRecord>
}

export interface CompiledType {
  /** What one of its records is called. */
  readonly label: Label
  readonly key: readonly string[]
  readonly partyField: string | undefined
  readonly secondField: string | undefined
  /** The kinds of party a record can be assigned to; empty: it cannot be. */
  readonly assignable: readonly string[]
  /** With an owner of one of these kinds others see the record too; empty: with none. */
  readonly sharedKinds: readonly string[]
  readonly fields: ReadonlyMap<string, CompiledField>
  readonly allPaths: ReadonlySet<string>
}

export interface CompiledField {
  readonly path: string
  readonly kind: 'value' | 'group' | 'link' | 'table'
  /** Of a link: it is worked out (a rollup) and not stored as links. */
  readonly engineWritten: boolean
  /** Set where the value may also be uploaded (AccessField.loaded). */
  readonly loaded: JsonObject | undefined
  readonly to: string | undefined
  /** Of a link: its places are numbered, and an empty one stays empty. */
  readonly slots: boolean
  /**
   * The value is the id of a person or of a party: nobody is given it as it stands (decision 0019 §7). 'unresolved':
   * it may be one, and is not given at all.
   */
  readonly holds: Holds | undefined
  readonly items: ReadonlySet<string>
  readonly inner: ReadonlyMap<string, CompiledField>
}

/** A definition version as the access layer reads it. Shared by every request: never changed after compileAccess. */
export interface CompiledAccess {
  readonly modules: ReadonlySet<string>
  /** Null: the role exists but is broken. */
  readonly roles: ReadonlyMap<string, CompiledRole | null>
  readonly types: ReadonlyMap<string, CompiledType>
  readonly steps: (type: string, path: string) => readonly AccessStep[] | undefined
  /** What the definition calls the value at the end of a path (path-type.ts). */
  readonly typeAt: (type: string, path: string) => string | undefined
  readonly menu: CompiledMenu
  /** The tables of records of the menu, by the id of their view (view-definition.ts). */
  readonly tables: ReadonlyMap<string, CompiledTable>
  /** What tells two records of a type apart where one is chosen, by the type (describe.ts). */
  readonly described: ReadonlyMap<string, CompiledDescribe>
  /** What the card of a record is made of, by its type (cards/card.ts). */
  readonly cards: ReadonlyMap<string, CompiledCard>
  /** The forms records are added in, by their type (form-definition.ts). */
  readonly forms: ReadonlyMap<string, CompiledForm>
  /** What is asked for a record that is opened from the cell of a link, by its type (opening.ts). */
  readonly openings: ReadonlyMap<string, CompiledOpening>
  /** What the places the history of a record speaks of are called (past-fields.ts). */
  readonly past: PastNames
  /** Record type -> path -> the roles that may replace what stands there (replace.ts). */
  readonly replaceBy: ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>
  /** Record type -> field -> the fields whose values wait for a yes together, itself among them (replace.ts). */
  readonly decidedTogether: ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>
  readonly problems: readonly AccessProblem[]
}
