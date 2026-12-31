// The account and project functions (0008_accounts_projects.sql, app_account_can_create of 0025, the
// deletion of 0028, the demo project of 0037, closing an account of 0039) that run outside a project scope, called with
// parameterised queries only. Each call is its own autocommit statement on the shared pool, never part of a wider transaction: the writing functions refuse to run outside
// READ COMMITTED (QK012) and must not join a caller's transaction. A row that breaks a function's
// contract throws (the request then answers 500), never guessed into a result.
import {
  ACCOUNT_ROLES,
  type AccountRole,
  type ProjectStatus,
  PROJECT_STATUSES,
} from '@qualitek/db/query'
import type pg from 'pg'
import { createPgTemplateStore, type TemplateStore } from './templates/store.ts'

export const ACCOUNT_STATUSES = ['active', 'suspended', 'closed'] as const
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number]

export interface StoredAccount {
  readonly id: string
  readonly name: string
  readonly status: AccountStatus
  readonly createdAt: Date
}

export interface StoredProject {
  readonly id: string
  readonly accountId: string
  readonly name: string
  readonly code: string | null
  readonly timezone: string
  readonly status: ProjectStatus
  readonly createdAt: Date
}

export type AccountCreateResult =
  | { readonly outcome: 'created' | 'replayed'; readonly account: StoredAccount }
  /** closed_full: too many accounts of this person were closed lately. */
  | { readonly outcome: (typeof ACCOUNT_FAILURES)[number] }

export type ProjectCreateResult =
  | { readonly outcome: 'created' | 'replayed'; readonly project: StoredProject }
  | {
      readonly outcome:
        | 'conflict'
        | 'code_taken'
        | 'limit_reached'
        | 'forbidden'
        | 'not_found'
        | 'not_authenticated'
    }
  /** Too many projects were deleted lately; there is room again after this time. */
  | { readonly outcome: 'trash_full'; readonly retryAfterSeconds: number }

/** Answered by both functions of 0028; nothing was written. */
export const TRASH_FAILURES = [
  'not_authenticated',
  'not_found',
  'forbidden',
  'account_inactive',
] as const
/** demo_project: a demo project is deleted by its own way, for good (0037). */
export const DELETE_FAILURES = [...TRASH_FAILURES, 'name_mismatch', 'demo_project'] as const
export const RESTORE_FAILURES = [...TRASH_FAILURES, 'expired', 'limit_reached'] as const

export type ProjectDeleteResult =
  | { readonly outcome: 'deleted'; readonly restoreUntil: Date; readonly changed: boolean }
  | { readonly outcome: (typeof DELETE_FAILURES)[number] }

export type ProjectRestoreResult =
  /** `changed`: false when it was open already. `codeDropped`: its code belongs to another project by now, so it is open without one. */
  | { readonly outcome: 'restored'; readonly codeDropped: boolean; readonly changed: boolean }
  | { readonly outcome: (typeof RESTORE_FAILURES)[number] }

/** Of closing a company account and opening it again (0039); nothing was written. */
export const CLOSE_FAILURES = [...TRASH_FAILURES, 'projects_left', 'name_mismatch'] as const
/** limit_reached: of the caller, who created it; creator_limit_reached: of somebody else, who did. */
export const REOPEN_FAILURES = [
  ...TRASH_FAILURES,
  'expired',
  'limit_reached',
  'creator_limit_reached',
] as const

export type AccountCloseResult =
  | { readonly outcome: 'closed'; readonly reopenUntil: Date; readonly changed: boolean }
  | { readonly outcome: (typeof CLOSE_FAILURES)[number] }

export type AccountReopenResult =
  /** `changed`: false when it was open already. */
  | { readonly outcome: 'reopened'; readonly changed: boolean }
  | { readonly outcome: (typeof REOPEN_FAILURES)[number] }

/** Of the demo project (0037); nothing was written. */
export const DEMO_OPEN_FAILURES = [...TRASH_FAILURES, 'conflict', 'demo_cleaning'] as const
export const DEMO_READY_OUTCOMES = [...TRASH_FAILURES, 'setup_pending', 'ready'] as const

export type DemoOpenResult =
  | {
      /** demo_exists: another one is open in the account, and it is the project given here. */
      readonly outcome: 'created' | 'replayed' | 'demo_exists'
      readonly project: StoredProject
      readonly demoReady: boolean
      /** Whether this call deleted the one before. */
      readonly replaced: boolean
    }
  | { readonly outcome: (typeof DEMO_OPEN_FAILURES)[number] }

export type DemoDeleteResult =
  | { readonly outcome: 'deleted'; readonly changed: boolean }
  | { readonly outcome: (typeof TRASH_FAILURES)[number] }

export interface MyAccount {
  readonly id: string
  readonly name: string
  readonly status: AccountStatus
  /** Null for an account seen only through a project membership. */
  readonly role: AccountRole | null
}

export interface MyProject {
  readonly id: string
  readonly accountId: string
  readonly name: string
  readonly code: string | null
  readonly timezone: string
  readonly status: ProjectStatus
  readonly hasDefinition: boolean
  readonly createdAt: Date
  readonly isDemo: boolean
  /** False while it is being filled; of an ordinary project always. */
  readonly demoReady: boolean
}

/** A deleted project the person is told about while it can still be opened again. */
export interface MyDeletedProject {
  readonly id: string
  readonly accountId: string
  /** The account is not in myAccounts for whoever saw it through this project only. */
  readonly accountName: string
  readonly name: string
  readonly code: string | null
  readonly timezone: string
  readonly restoreUntil: Date
  readonly canRestore: boolean
}

/** A closed account its owner can still open again. */
export interface MyClosedAccount {
  readonly id: string
  readonly name: string
  readonly reopenUntil: Date
}

export interface AccountArgs {
  readonly tokenHash: Buffer
  readonly accountId: string
}

export interface AccountCloseArgs extends AccountArgs {
  /** The name of the account as the person wrote it; the database compares. */
  readonly name: string
}

export interface AccountCreateArgs {
  readonly tokenHash: Buffer
  readonly id: string
  readonly name: string
}

export interface ProjectCreateArgs {
  readonly tokenHash: Buffer
  readonly id: string
  readonly accountId: string
  readonly name: string
  readonly code: string | null
  readonly timezone: string
}

export interface DemoOpenArgs extends Omit<ProjectCreateArgs, 'code'> {
  /** The demo project this one takes the place of. */
  readonly replaces: string | null
  /** Which sample and which version of it. */
  readonly sample: string
}

export interface ProjectTrashArgs {
  readonly tokenHash: Buffer
  readonly accountId: string
  readonly projectId: string
}

export interface ProjectDeleteArgs extends ProjectTrashArgs {
  /** The name of the project as the person wrote it; the database compares. */
  readonly name: string
}

export interface ProjectStore extends TemplateStore {
  readonly createAccount: (args: AccountCreateArgs) => Promise<AccountCreateResult>
  readonly closeAccount: (args: AccountCloseArgs) => Promise<AccountCloseResult>
  readonly reopenAccount: (args: AccountArgs) => Promise<AccountReopenResult>
  readonly createProject: (args: ProjectCreateArgs) => Promise<ProjectCreateResult>
  readonly deleteProject: (args: ProjectDeleteArgs) => Promise<ProjectDeleteResult>
  readonly restoreProject: (args: ProjectTrashArgs) => Promise<ProjectRestoreResult>
  /** Deletes the one before and opens the new one, both or neither. */
  readonly openDemo: (args: DemoOpenArgs) => Promise<DemoOpenResult>
  /** Never inside a project scope: it locks the account first. */
  readonly markDemoReady: (args: ProjectTrashArgs) => Promise<(typeof DEMO_READY_OUTCOMES)[number]>
  readonly deleteDemo: (args: ProjectTrashArgs) => Promise<DemoDeleteResult>
  /** Without the closed ones. Ordered by name, then id, as the database orders them. Empty for an invalid session. */
  readonly myAccounts: (tokenHash: Buffer) => Promise<readonly MyAccount[]>
  /** Ordered by name, then id, as the database orders them. Empty for an invalid session. */
  readonly myProjects: (tokenHash: Buffer) => Promise<readonly MyProject[]>
  /** The one that goes first comes first. Empty for an invalid session. */
  readonly myDeletedProjects: (tokenHash: Buffer) => Promise<readonly MyDeletedProject[]>
  /** The one that goes first comes first. Empty for an invalid session. */
  readonly myClosedAccounts: (tokenHash: Buffer) => Promise<readonly MyClosedAccount[]>
  /** For the page only: createAccount decides again. False for an invalid session. */
  readonly canCreateAccount: (tokenHash: Buffer) => Promise<boolean>
}

/** The pool's query method: enough for autocommit calls, and easy to fake. */
export type Queryable = Pick<pg.Pool, 'query'>

type Row = Readonly<Record<string, unknown>>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

interface Reader {
  readonly text: (column: string) => string
  readonly nullableText: (column: string) => string | null
  readonly id: (column: string) => string
  readonly flag: (column: string) => boolean
  readonly time: (column: string) => Date
  /** A whole number of seconds, at least 1. */
  readonly seconds: (column: string) => number
  readonly oneOf: <T extends string>(column: string, values: readonly T[]) => T
}

/** Reads typed columns of one row; the first broken column throws, naming the function only. */
function reader(fn: string, row: Row): Reader {
  const broken = (column: string): Error => new Error(`${fn} returned a malformed ${column}`)
  const text = (column: string): string => {
    const value = row[column]
    if (typeof value !== 'string') throw broken(column)
    return value
  }
  return {
    text,
    nullableText: (column: string): string | null => (row[column] === null ? null : text(column)),
    id: (column: string): string => {
      const value = text(column)
      if (!UUID.test(value)) throw broken(column)
      return value
    },
    flag: (column: string): boolean => {
      const value = row[column]
      if (typeof value !== 'boolean') throw broken(column)
      return value
    },
    time: (column: string): Date => {
      const value = row[column]
      if (!(value instanceof Date) || Number.isNaN(value.getTime())) throw broken(column)
      return value
    },
    seconds: (column: string): number => {
      const value = row[column]
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) throw broken(column)
      return value
    },
    oneOf: <T extends string>(column: string, values: readonly T[]): T => {
      const found = values.find((v) => v === row[column])
      if (found === undefined) throw broken(column)
      return found
    },
  }
}

/** The one row a writing function always returns; anything else is a broken contract. */
function single(rows: readonly Row[], fn: string): Row {
  const row = rows[0]
  if (rows.length !== 1 || row === undefined) throw new Error(`${fn} did not return one row`)
  return row
}

/** The stored row's id must be the id the client sent. */
function sameId(id: string, expected: string, fn: string): string {
  if (id !== expected) throw new Error(`${fn} returned another id`)
  return id
}

const ACCOUNT_FAILURES = ['conflict', 'limit_reached', 'closed_full', 'not_authenticated'] as const
const PROJECT_FAILURES = [
  'conflict',
  'code_taken',
  'limit_reached',
  'forbidden',
  'not_found',
  'not_authenticated',
] as const
const STORED = ['created', 'replayed'] as const

function accountCreateResult(row: Row, args: AccountCreateArgs): AccountCreateResult {
  const fn = 'app_account_create'
  const r = reader(fn, row)
  const failure = ACCOUNT_FAILURES.find((outcome) => outcome === row['outcome'])
  if (failure !== undefined) return { outcome: failure }
  const outcome = r.oneOf('outcome', STORED)
  return {
    outcome,
    account: {
      id: sameId(r.id('account_id'), args.id, fn),
      name: r.text('name'),
      status: r.oneOf('status', ACCOUNT_STATUSES),
      createdAt: r.time('created_at'),
    },
  }
}

function projectCreateResult(row: Row, args: ProjectCreateArgs): ProjectCreateResult {
  const fn = 'app_project_create'
  const r = reader(fn, row)
  const failure = PROJECT_FAILURES.find((outcome) => outcome === row['outcome'])
  if (failure !== undefined) return { outcome: failure }
  if (row['outcome'] === 'trash_full') {
    return { outcome: 'trash_full', retryAfterSeconds: r.seconds('retry_after_seconds') }
  }
  const outcome = r.oneOf('outcome', STORED)
  return {
    outcome,
    project: {
      id: sameId(r.id('project_id'), args.id, fn),
      // Replayed only when the stored project is in this account (0008).
      accountId: args.accountId,
      name: r.text('name'),
      code: r.nullableText('code'),
      timezone: r.text('timezone'),
      status: r.oneOf('status', PROJECT_STATUSES),
      createdAt: r.time('created_at'),
    },
  }
}

function projectDeleteResult(row: Row): ProjectDeleteResult {
  const r = reader('app_project_delete', row)
  const failure = DELETE_FAILURES.find((outcome) => outcome === row['outcome'])
  if (failure !== undefined) return { outcome: failure }
  return {
    outcome: r.oneOf('outcome', ['deleted']),
    restoreUntil: r.time('restore_until'),
    changed: r.flag('changed'),
  }
}

function accountCloseResult(row: Row): AccountCloseResult {
  const r = reader('app_account_close', row)
  const failure = CLOSE_FAILURES.find((outcome) => outcome === row['outcome'])
  if (failure !== undefined) return { outcome: failure }
  return {
    outcome: r.oneOf('outcome', ['closed']),
    reopenUntil: r.time('reopen_until'),
    changed: r.flag('changed'),
  }
}

function accountReopenResult(row: Row): AccountReopenResult {
  const r = reader('app_account_reopen', row)
  const failure = REOPEN_FAILURES.find((outcome) => outcome === row['outcome'])
  if (failure !== undefined) return { outcome: failure }
  return { outcome: r.oneOf('outcome', ['reopened']), changed: r.flag('changed') }
}

function myClosedAccount(row: Row): MyClosedAccount {
  const r = reader('app_my_closed_accounts', row)
  return { id: r.id('account_id'), name: r.text('name'), reopenUntil: r.time('reopen_until') }
}

function demoOpenResult(row: Row, args: DemoOpenArgs): DemoOpenResult {
  const fn = 'app_demo_project_open'
  const r = reader(fn, row)
  const failure = DEMO_OPEN_FAILURES.find((outcome) => outcome === row['outcome'])
  if (failure !== undefined) return { outcome: failure }
  const outcome = r.oneOf('outcome', [...STORED, 'demo_exists'])
  const id = r.id('project_id')
  return {
    outcome,
    project: {
      id: outcome === 'demo_exists' ? id : sameId(id, args.id, fn),
      accountId: args.accountId,
      name: r.text('name'),
      code: r.nullableText('code'),
      timezone: r.text('timezone'),
      status: r.oneOf('status', PROJECT_STATUSES),
      createdAt: r.time('created_at'),
    },
    demoReady: r.flag('demo_ready'),
    replaced: r.flag('replaced'),
  }
}

function demoDeleteResult(row: Row): DemoDeleteResult {
  const r = reader('app_demo_project_delete', row)
  const failure = TRASH_FAILURES.find((outcome) => outcome === row['outcome'])
  if (failure !== undefined) return { outcome: failure }
  return { outcome: r.oneOf('outcome', ['deleted']), changed: r.flag('changed') }
}

function projectRestoreResult(row: Row): ProjectRestoreResult {
  const r = reader('app_project_restore', row)
  const failure = RESTORE_FAILURES.find((outcome) => outcome === row['outcome'])
  if (failure !== undefined) return { outcome: failure }
  return {
    outcome: r.oneOf('outcome', ['restored']),
    codeDropped: r.flag('code_dropped'),
    changed: r.flag('changed'),
  }
}

function myDeletedProject(row: Row): MyDeletedProject {
  const r = reader('app_my_deleted_projects', row)
  return {
    id: r.id('project_id'),
    accountId: r.id('account_id'),
    accountName: r.text('account_name'),
    name: r.text('name'),
    code: r.nullableText('code'),
    timezone: r.text('timezone'),
    restoreUntil: r.time('restore_until'),
    canRestore: r.flag('can_restore'),
  }
}

function myAccount(row: Row): MyAccount {
  const r = reader('app_my_accounts', row)
  return {
    id: r.id('account_id'),
    name: r.text('name'),
    status: r.oneOf('status', ACCOUNT_STATUSES),
    role: row['account_role'] === null ? null : r.oneOf('account_role', ACCOUNT_ROLES),
  }
}

function myProject(row: Row): MyProject {
  const r = reader('app_my_projects', row)
  return {
    id: r.id('project_id'),
    accountId: r.id('account_id'),
    name: r.text('name'),
    code: r.nullableText('code'),
    timezone: r.text('timezone'),
    status: r.oneOf('status', PROJECT_STATUSES),
    hasDefinition: r.flag('has_definition'),
    createdAt: r.time('created_at'),
    isDemo: r.flag('is_demo'),
    demoReady: r.flag('demo_ready'),
  }
}

export function createPgProjectStore(db: Queryable): ProjectStore {
  return {
    ...createPgTemplateStore(db),

    createAccount: async (args) => {
      const { rows } = await db.query<Row>(
        'select outcome, account_id, name, status, created_at from public.app_account_create($1, $2, $3)',
        [args.tokenHash, args.id, args.name],
      )
      return accountCreateResult(single(rows, 'app_account_create'), args)
    },

    closeAccount: async ({ tokenHash, accountId, name }) => {
      const { rows } = await db.query<Row>(
        'select outcome, reopen_until, changed from public.app_account_close($1, $2, $3)',
        [tokenHash, accountId, name],
      )
      return accountCloseResult(single(rows, 'app_account_close'))
    },

    reopenAccount: async ({ tokenHash, accountId }) => {
      const { rows } = await db.query<Row>(
        'select outcome, changed from public.app_account_reopen($1, $2)',
        [tokenHash, accountId],
      )
      return accountReopenResult(single(rows, 'app_account_reopen'))
    },

    createProject: async (args) => {
      const { rows } = await db.query<Row>(
        'select outcome, project_id, name, code, timezone, status, created_at, retry_after_seconds ' +
          'from public.app_project_create($1, $2, $3, $4, $5, $6)',
        [args.tokenHash, args.id, args.accountId, args.name, args.code, args.timezone],
      )
      return projectCreateResult(single(rows, 'app_project_create'), args)
    },

    deleteProject: async (args) => {
      const { rows } = await db.query<Row>(
        'select outcome, restore_until, changed from public.app_project_delete($1, $2, $3, $4)',
        [args.tokenHash, args.accountId, args.projectId, args.name],
      )
      return projectDeleteResult(single(rows, 'app_project_delete'))
    },

    restoreProject: async (args) => {
      const { rows } = await db.query<Row>(
        'select outcome, code_dropped, changed from public.app_project_restore($1, $2, $3)',
        [args.tokenHash, args.accountId, args.projectId],
      )
      return projectRestoreResult(single(rows, 'app_project_restore'))
    },

    openDemo: async (args) => {
      const { tokenHash, accountId, id, replaces, name, timezone, sample } = args
      const { rows } = await db.query<Row>(
        'select outcome, project_id, name, code, timezone, status, created_at, demo_ready, ' +
          'replaced from public.app_demo_project_open($1, $2, $3, $4, $5, $6, $7)',
        [tokenHash, accountId, id, replaces, name, timezone, sample],
      )
      return demoOpenResult(single(rows, 'app_demo_project_open'), args)
    },

    markDemoReady: async ({ tokenHash, accountId, projectId }) => {
      const fn = 'app_demo_project_ready'
      const { rows } = await db.query<Row>(
        'select outcome from public.app_demo_project_ready($1, $2, $3)',
        [tokenHash, accountId, projectId],
      )
      return reader(fn, single(rows, fn)).oneOf('outcome', DEMO_READY_OUTCOMES)
    },

    deleteDemo: async ({ tokenHash, accountId, projectId }) => {
      const { rows } = await db.query<Row>(
        'select outcome, changed from public.app_demo_project_delete($1, $2, $3)',
        [tokenHash, accountId, projectId],
      )
      return demoDeleteResult(single(rows, 'app_demo_project_delete'))
    },

    myAccounts: async (tokenHash) => {
      const { rows } = await db.query<Row>(
        'select account_id, name, status, account_role from public.app_my_accounts($1)',
        [tokenHash],
      )
      return rows.map(myAccount)
    },

    myProjects: async (tokenHash) => {
      const { rows } = await db.query<Row>(
        'select project_id, account_id, name, code, timezone, status, has_definition, ' +
          'created_at, is_demo, demo_ready from public.app_my_projects($1)',
        [tokenHash],
      )
      return rows.map(myProject)
    },

    myDeletedProjects: async (tokenHash) => {
      const { rows } = await db.query<Row>(
        'select project_id, account_id, account_name, name, code, timezone, restore_until, ' +
          'can_restore from public.app_my_deleted_projects($1)',
        [tokenHash],
      )
      return rows.map(myDeletedProject)
    },

    myClosedAccounts: async (tokenHash) => {
      const { rows } = await db.query<Row>(
        'select account_id, name, reopen_until from public.app_my_closed_accounts($1)',
        [tokenHash],
      )
      return rows.map(myClosedAccount)
    },

    canCreateAccount: async (tokenHash) => {
      const { rows } = await db.query<Row>(
        'select public.app_account_can_create($1) as can_create',
        [tokenHash],
      )
      const fn = 'app_account_can_create'
      return reader(fn, single(rows, fn)).flag('can_create')
    },
  }
}
