import type { RecordRefusal } from './record-refusals.ts'
import type { RoleRefusal } from './role-refusals.ts'

// The HTTP contract shared with apps/api: auth (decision 0010, section 8), company accounts and
// projects (decision 0011, section 6), package installation (decision 0012, section 7), people and
// invitations (decision 0013, section 12), roles (decision 0014, section 15), deleted projects
// and closed company accounts (decision 0026). Lists, not prose: the messages test iterates them so
// every code and every field/rule pair the server can send has a label in tr and en. The shape of
// each answer is next to the client that reads it (*-client.ts).

export const SERVER_ERROR_CODES = [
  'validation_failed',
  'invalid_request',
  'registration_disabled',
  'email_taken',
  'too_many_attempts',
  'invalid_credentials',
  'not_authenticated',
  'origin_rejected',
  'payload_too_large',
  'unsupported_media_type',
  'service_busy',
  'internal_error',
  'not_found',
  'forbidden',
  'conflict',
  'code_taken',
  'limit_reached',
  'rate_limited',
  'install_rejected',
  'already_installed',
  'install_reverted',
  'install_limit_reached',
  'state_changed',
  'member_inactive',
  'project_archived',
  'already_reverted',
  'install_not_current',
  'install_in_use',
  'revert_limit_reached',
  'role_not_allowed',
  'person_removed',
  'person_not_found',
  'party_name_taken',
  'party_in_use',
  'already_member',
  'setup_pending',
  'account_inactive',
  'last_owner',
  'invitation_email_mismatch',
  'invitation_closed',
  'invitation_used',
  'invitation_revoked',
  'invitation_expired',
  'invitation_outdated',
  'invitation_unavailable',
  // Deleting a project and opening it again (decision 0026, section 2).
  'name_mismatch',
  'project_restore_expired',
  'trash_full',
  // Closing a company account and opening it again (section 6).
  'account_projects_left',
  'account_reopen_limit',
  'account_reopen_creator_limit',
  'account_reopen_expired',
  'closed_accounts_full',
  // The demo project (section 5).
  'demo_project',
  'demo_unavailable',
  'demo_cleaning',
  'demo_sample_changed',
  // Company templates (decision 0033).
  'template_name_taken',
  'template_limit_reached',
  'template_total_reached',
  // The upload of a file (decision 0034).
  'run_taken',
  'chunk_taken',
  'chunk_out_of_order',
  'not_resumable',
  'party_changed',
  'already_undone',
  'template_gone',
  'template_rejected',
  // Asking for records (decision 0019, section 1).
  'unknown_field',
  'not_sortable',
  'not_filterable',
  'unknown_filter',
  'invalid_filter',
  'time_zone_unknown',
  // Writing records (the same section); party_not_allowed and field_read_only stand below.
  'version_conflict',
  'doubt_gone',
  'key_taken',
  'id_taken',
  'request_taken',
  'person_changed',
  'type_not_ready',
  'record_deleted',
  'not_deleted',
  'record_linked',
  'target_deleted',
  // Linking a text on many records at once (decision 0034 §4a).
  'target_changed',
  'names_several',
  'too_many_dependents',
  // Undoing an operation (section 6); already_reverted stands above.
  'not_revertible',
  // Putting the rules of a table to the records that stand (decision 0030, section 5).
  'rules_changed',
  'too_many_records',
  // Changing the columns of a table for everybody, and taking that back (decision 0031); what it shares with
  // changing the roles stands below.
  'column_name_taken',
  'table_full',
  'column_in_use',
  'column_not_removable',
  'column_rejected',
  'table_change_limit_reached',
  // Changing the options of a list (decision 0031, 6b-4).
  'option_name_taken',
  'option_not_closable',
  'options_full',
  'option_in_use',
  // Changing the places of a link, and adding to a group (6b-5).
  'places_full',
  'place_not_removable',
  'place_in_use',
  'group_not_open',
  // Changing the roles; party_not_allowed and field_read_only come with writing records as well.
  'invalid_change',
  'role_unknown',
  'party_required',
  'party_mismatch',
  'role_escalation',
  'party_not_allowed',
  'field_read_only',
  'definition_changed',
  'definition_outdated',
  'not_latest',
  'role_in_use',
  'role_has_duty',
  'role_name_taken',
  'role_limit_reached',
  'no_admin_role',
  'no_definition_editor',
  'role_rejected',
  'role_change_limit_reached',
] as const

/** Codes the page produces itself: no response at all, or a response it cannot read. */
export const CLIENT_ERROR_CODES = ['network_error', 'unknown_error'] as const

export type ServerErrorCode = (typeof SERVER_ERROR_CODES)[number]
export type ErrorCode = ServerErrorCode | (typeof CLIENT_ERROR_CODES)[number]

export const AUTH_FORM_FIELDS = ['email', 'displayName', 'password', 'locale'] as const
export const PROJECT_FORM_FIELDS = ['id', 'name', 'code', 'timezone'] as const
export const INSTALL_FORM_FIELDS = ['packages'] as const
/** Starting a project with a template of the company account (decision 0033). */
export const TEMPLATE_FORM_FIELDS = ['templateId'] as const
/** Party and invitation forms; their name and email are the fields above. */
export const PEOPLE_FORM_FIELDS = ['kind', 'roleKeys', 'partyId'] as const
export const FORM_FIELDS = [
  ...AUTH_FORM_FIELDS,
  ...PROJECT_FORM_FIELDS,
  ...INSTALL_FORM_FIELDS,
  ...TEMPLATE_FORM_FIELDS,
  ...PEOPLE_FORM_FIELDS,
] as const
export type FormField = (typeof FORM_FIELDS)[number]

export const AUTH_FIELD_RULES = [
  'required',
  'invalid',
  'too_short',
  'too_long',
  'invalid_characters',
] as const
/** Whether the chosen roles and party go together (decision 0013, section 3). */
export const PEOPLE_FIELD_RULES = [
  'role_unknown',
  'party_required',
  'party_unknown',
  'party_mismatch',
] as const
export const FIELD_RULES = [
  ...AUTH_FIELD_RULES,
  'duplicate',
  'unknown',
  ...PEOPLE_FIELD_RULES,
] as const
export type FieldRule = (typeof FIELD_RULES)[number]

/**
 * The rules each field can come back with. The auth fields keep the full set they had in 3a;
 * the others only the pairs decisions 0011, 0012 and 0013 list. Any other pair is dropped
 * when an answer is read, so it can never reach the screen with a made-up text.
 */
export const FIELD_RULES_OF: Readonly<Record<FormField, readonly FieldRule[]>> = {
  email: AUTH_FIELD_RULES,
  displayName: AUTH_FIELD_RULES,
  password: AUTH_FIELD_RULES,
  locale: AUTH_FIELD_RULES,
  id: ['invalid'],
  name: ['required', 'too_long', 'invalid_characters'],
  code: ['invalid'],
  timezone: ['required', 'invalid'],
  packages: ['required', 'invalid', 'duplicate', 'unknown'],
  templateId: ['required', 'invalid'],
  kind: ['required', 'invalid'],
  roleKeys: ['required', 'invalid', 'role_unknown'],
  partyId: ['required', 'invalid', 'party_required', 'party_unknown', 'party_mismatch'],
}

/** What the person asking may do with the people of a project; null is nothing at all. */
export const PEOPLE_LEVELS = ['owner', 'manager'] as const
export type PeopleLevel = (typeof PEOPLE_LEVELS)[number]

export const PARTY_KINDS = ['main_contractor', 'subcontractor', 'client', 'third_party'] as const
export type PartyKind = (typeof PARTY_KINDS)[number]
/** The party kind a role is for; 'any' goes with every party. */
export const ROLE_PARTY_KINDS = [...PARTY_KINDS, 'any'] as const

/** An invitation as the project's own list shows it. */
export const INVITATION_STATES = ['open', 'accepted', 'revoked', 'expired'] as const
export type InvitationState = (typeof INVITATION_STATES)[number]

/** The preview's answers, besides 'open', to someone holding the link. */
export const CLOSED_PREVIEW_STATES = [
  'expired',
  'revoked',
  'used',
  'unavailable',
  'project_archived',
  'not_found',
] as const
export type ClosedPreviewState = (typeof CLOSED_PREVIEW_STATES)[number]

export const ACCOUNT_EVENT_ACTIONS = [
  'owner_added',
  'owner_removed',
  'person_removed',
  'person_restored',
] as const
export type AccountEventAction = (typeof ACCOUNT_EVENT_ACTIONS)[number]

export interface FieldError {
  readonly field: FormField
  readonly rule: FieldRule
}

/**
 * One reason an installation was refused (decision 0012, section 7). The parameters are catalogue
 * ids; the screen builds the sentence in both languages.
 */
export type InstallProblem =
  | { readonly code: 'requirement_missing'; readonly package: string; readonly requires: string }
  | {
      readonly code: 'major_mismatch'
      readonly package: string
      readonly requires: string
      readonly major: string
      readonly found: string
    }
  | {
      readonly code: 'id_collision'
      readonly section: string
      readonly id: string
      readonly package: string
      readonly installedBy: string
    }
  | {
      readonly code: 'field_collision'
      readonly package: string
      readonly recordType: string
      readonly fields: readonly string[]
    }
  | { readonly code: 'no_admin_role' | 'definition_too_large' | 'invalid_definition' }

/** A table that shows a column of this name, or records that have one no table shows. */
export interface TakenIn {
  readonly kind: 'table' | 'records'
  readonly label: Readonly<Record<string, string>>
}

/** What a column is kept by, in the order of the page: what it is itself, then what uses it. */
export const KEPT_KINDS = [
  'identity',
  'link',
  'required',
  'rule',
  'metric',
  'report',
  'screen',
  // only of an option: the rows of a rule table that are looked up by it
  'rule_rows',
] as const
export interface KeptBy {
  readonly kind: (typeof KEPT_KINDS)[number]
  /** The names on the way to it, from the outside in; none where nothing there has one. */
  readonly labels: readonly Readonly<Record<string, string>>[]
  /** The row a table begins with, the only field of a part of a form, a column that was taken away itself. */
  readonly part?: 'new_row' | 'section' | 'archived' | undefined
  /** With rule_rows: how many. */
  readonly rows?: number | undefined
}

/** Why the options of a list were not changed (decision 0031, 6b-4). */
export type OptionRefusal =
  /** `at`: which of the names that were sent, `names.0` or `added.1`; `like`: the option it is mistaken for. */
  | {
      readonly is: 'taken'
      readonly at: string
      readonly isOpen: boolean
      readonly like: Readonly<Record<string, string>>
    }
  | {
      readonly is: 'kept'
      readonly options: readonly { readonly option: string; readonly keptBy: readonly KeptBy[] }[]
    }
  | { readonly is: 'full'; readonly limit: number }

export interface ApiError {
  readonly code: ErrorCode
  readonly fields: readonly FieldError[]
  readonly retryAfterSeconds: number | null
  /** Only with install_rejected and template_rejected: every reason the page can read. */
  readonly problems?: readonly InstallProblem[]
  /** Only with already_member: the project the person is in, when the server says which. */
  readonly projectId?: string | null
  /** Only with a refusal of a role change that says more than its code. */
  readonly roleRefusal?: RoleRefusal
  /** Only when a record was not written and the answer says more than its code. */
  readonly recordRefusal?: RecordRefusal
  /** Only with column_name_taken: where the name is in use, when the server says it. */
  readonly takenIn?: TakenIn
  /** Only with column_name_taken, of places: which of the names, as `added.0.label`. */
  readonly takenAt?: string
  /** Only with column_not_removable and place_not_removable: everything that keeps it. */
  readonly keptBy?: readonly KeptBy[]
  /** Only with option_name_taken, option_not_closable and options_full. */
  readonly optionRefusal?: OptionRefusal
}

export type ApiResult<T> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: ApiError }

export const isServerErrorCode = (code: string): code is ServerErrorCode =>
  (SERVER_ERROR_CODES as readonly string[]).includes(code)

export const isFormField = (field: string): field is FormField =>
  (FORM_FIELDS as readonly string[]).includes(field)

export const isFieldRule = (rule: string): rule is FieldRule =>
  (FIELD_RULES as readonly string[]).includes(rule)

/** Whether the contract can send this rule for this field. */
export const isKnownFieldError = (field: FormField, rule: FieldRule): boolean =>
  FIELD_RULES_OF[field].includes(rule)
