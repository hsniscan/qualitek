// The application role: not an owner, not a superuser, no BYPASSRLS, no DELETE/TRUNCATE anywhere
// (rule 4), no DDL, no access to the runner's table (rule 3), no access at all to account and
// app_user (decision 0008), and UPDATE only on an explicit list of columns per table.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { APP_ACCESS_ROLE } from '../src/app-role.ts'
import { listTables } from './helpers/catalog.ts'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertStatement, seedTenant } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tenant: Tenant
let tables: readonly string[]

/** Columns no table lets the application role update. */
const COMMON_IMMUTABLE = ['id', 'account_id', 'project_id', 'created_at', 'created_by']
/** Tables the application role cannot touch at all; it reaches them only through functions. */
const NO_ACCESS = [
  ...['account', 'app_user', 'app_session', 'auth_throttle', 'account_member_event'],
  ...['view_preference', 'account_template'],
]
/**
 * Tables whose rows only the SECURITY DEFINER functions create (decision 0011 §1, §5; from 0013 on
 * parties and invitations too, decision 0013 §9): no INSERT for the application role.
 */
const NO_INSERT = ['project', 'account_member', 'project_member', 'party', 'invitation']
/** Tables the application role may read but never update (0008: account_member; 0013: the rest). */
const NO_UPDATE = ['account_member', 'project_member', 'party', 'invitation']
/**
 * Tables that take an INSERT of the columns named in the grant only (0026): the order of the history
 * is given by the database. Which columns those are is in record-history.test.ts.
 */
const INSERT_BY_COLUMN = ['record_change']
/** History tables and stored definition versions: SELECT and INSERT only. */
const APPEND_ONLY = ['record_change', 'record_key_history', 'state_history', 'definition_version']
/**
 * Exactly the columns the application role may update, per table (decision 0008, section 6).
 * A table missing here, or a column added to a table without a deliberate grant, fails the test.
 */
const UPDATABLE: Readonly<Record<string, readonly string[]>> = {
  account: [],
  app_user: [],
  app_session: [],
  auth_throttle: [],
  account_member: [],
  account_member_event: [],
  // current_definition_id is written by app_install_set_definition only (0018).
  project: ['name', 'code', 'timezone', 'status', 'trash_days'],
  party: [],
  project_member: [],
  invitation: [],
  definition_version: [],
  definition_patch: ['result_version_id', 'status', 'impact', 'decided_by', 'decided_at'],
  package: ['key', 'version', 'kind', 'title', 'document'],
  // request_id, actor_party_id and definition_version_id are missing on purpose: given once, with the row (0026).
  operation: ['summary', 'record_count'],
  record: [
    'key',
    'party_id',
    'parent_id',
    'data',
    'derived',
    'state',
    'version',
    'definition_version_id',
    'updated_at',
    'updated_by',
    'deleted_at',
    'deleted_by',
    // created_party_id is missing on purpose: it is given once, with the row (0022). key_match is
    // worked out by the database (0026).
    'second_party_id',
  ],
  record_link: ['position', 'through', 'deleted_at', 'deleted_by'],
  // record_id and party_id are missing on purpose: another party is another assignment (0024).
  record_assignment: ['deleted_at', 'deleted_by'],
  // field and row_key are missing on purpose: the history names the row and reads them there (0026).
  record_row: ['position', 'data', 'within_tolerance', 'deleted_at', 'deleted_by'],
  record_key_history: [],
  sequence_counter: ['sequence_key', 'next_value'],
  // whose it is and of which type are given once (0044)
  import_mapping: [
    ...['name', 'sheet_name', 'header_hash', 'document', 'version', 'used_at'],
    ...['deleted_at', 'deleted_by'],
  ],
  // who uploads what, and by which version, is missing on purpose: another file is another upload (0044)
  import_run: [
    ...['operation_id', 'planned', 'opened', 'changed', 'refused', 'texts', 'last_part'],
    ...['status', 'chunk_at', 'finished_at'],
  ],
  // what was written stays; only its undoing is added (0044)
  import_chunk: ['undone_at', 'undone_by', 'undo_reply'],
  // what is wanted, where and by whom is given once; only the answer is written later (0050)
  value_proposal: [
    ...['status', 'operation_id', 'decided_by', 'decided_party_id', 'decided_at', 'decision_note'],
  ],
  step_instance: [
    'status',
    'form_data',
    'submitted_at',
    'decided_by',
    'decided_at',
    'reject_cause',
    'reject_note',
    'due_at',
    'operation_id',
    // decided_party_kind is missing on purpose: the trigger writes it (0019).
    'decided_role_keys',
    'decided_party_id',
  ],
  step_point: [
    'point_type',
    'status',
    'acted_by',
    'acted_at',
    'note',
    'acted_role_keys',
    'attended_by',
    'attended_at',
  ],
  state_history: [],
  record_change: [],
  view_preference: [],
  account_template: [],
}

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tenant = await seedTenant(owner)
  tables = await listTables(owner)
})

afterAll(() => teardown([app, owner], db))

describe('application role', () => {
  it('is a login role without superuser, BYPASSRLS, CREATEDB or CREATEROLE', async () => {
    const r = await owner.query(
      `select rolcanlogin, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
         from pg_roles where rolname = $1`,
      [db.settings.app.user],
    )
    expect(r.rows).toEqual([
      {
        rolcanlogin: true,
        rolsuper: false,
        rolbypassrls: false,
        rolcreatedb: false,
        rolcreaterole: false,
      },
    ])
    const group = await owner.query(
      `select rolcanlogin, rolsuper, rolbypassrls from pg_roles where rolname = $1`,
      [APP_ACCESS_ROLE],
    )
    expect(group.rows).toEqual([{ rolcanlogin: false, rolsuper: false, rolbypassrls: false }])
  })

  it('owns no table, and the session user is really the application role', async () => {
    const owned = await owner.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and pg_get_userbyid(c.relowner) in ($1, $2)`,
      [db.settings.app.user, APP_ACCESS_ROLE],
    )
    expect(owned.rows).toEqual([])
    // Not even through a role membership: no relation or schema whose owner it can act as.
    const actsAsOwner = await owner.query(
      `select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg\\_%'
          and pg_has_role($1, c.relowner, 'USAGE')
       union all
       select n.nspname, null from pg_namespace n where pg_has_role($1, n.nspowner, 'USAGE')`,
      [db.settings.app.user],
    )
    expect(actsAsOwner.rows).toEqual([])
    const relations = await owner.query<{ n: number }>(
      `select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'`,
    )
    expect(relations.rows[0]?.n).toBeGreaterThan(20)
    const who = await app.query<{ u: string }>('select current_user as u')
    expect(who.rows[0]?.u).toBe(db.settings.app.user)
    expect(db.settings.app.user).not.toBe(db.settings.owner.user)
  })

  it('has no DELETE and no TRUNCATE privilege on any table (catalog)', async () => {
    expect(tables.length).toBeGreaterThanOrEqual(20)
    const r = await owner.query<{ relname: string }>(
      `select relname from unnest($1::text[]) as relname
        where has_table_privilege($2, relname, 'DELETE')
           or has_table_privilege($2, relname, 'TRUNCATE')`,
      [tables, db.settings.app.user],
    )
    expect(r.rows).toEqual([])
  })

  it('a DELETE on any table is refused, even on its own project rows', async () => {
    const failures: string[] = []
    await inSession(app, { accountId: tenant.accountId, projectId: tenant.projectId }, async () => {
      for (const table of tables) {
        const outcome = await attempt(app, `delete from ${app.escapeIdentifier(table)}`)
        if (outcome.code !== PG.insufficientPrivilege)
          failures.push(`${table}: ${JSON.stringify(outcome)}`)
      }
    })
    expect(failures).toEqual([])
  })

  it('account and app_user grant nothing; the tables of NO_INSERT take no INSERT; history tables take SELECT and INSERT, record_change by column; no table-wide UPDATE', async () => {
    const r = await owner.query<{
      relname: string
      any_table: boolean
      any_column: boolean
      s: boolean
      i: boolean
      i_column: boolean
      u_table: boolean
      u_column: boolean
    }>(
      `select relname,
              has_table_privilege($2, relname,
                'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN') as any_table,
              has_any_column_privilege($2, relname, 'SELECT, INSERT, UPDATE, REFERENCES') as any_column,
              has_table_privilege($2, relname, 'SELECT') as s,
              has_table_privilege($2, relname, 'INSERT') as i,
              has_any_column_privilege($2, relname, 'INSERT') as i_column,
              has_table_privilege($2, relname, 'UPDATE') as u_table,
              has_any_column_privilege($2, relname, 'UPDATE') as u_column
         from unnest($1::text[]) as relname`,
      [tables, db.settings.app.user],
    )
    const failures: string[] = []
    for (const row of r.rows) {
      const expected = NO_ACCESS.includes(row.relname)
        ? {
            any_table: false,
            any_column: false,
            s: false,
            i: false,
            i_column: false,
            u_table: false,
            u_column: false,
          }
        : {
            any_table: true,
            any_column: true,
            s: true,
            i: !NO_INSERT.includes(row.relname) && !INSERT_BY_COLUMN.includes(row.relname),
            i_column: !NO_INSERT.includes(row.relname),
            u_table: false,
            u_column: !APPEND_ONLY.includes(row.relname) && !NO_UPDATE.includes(row.relname),
          }
      if (JSON.stringify({ ...row, relname: undefined }) !== JSON.stringify({ ...expected })) {
        failures.push(`${row.relname}: ${JSON.stringify(row)}`)
      }
    }
    expect(failures).toEqual([])
  })

  it('cannot update id, account_id, project_id, created_at or created_by on any table', async () => {
    const r = await owner.query<{ relname: string; attname: string; u: boolean }>(
      `select c.relname, a.attname, has_column_privilege($3, c.oid, a.attname, 'UPDATE') as u
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
         join pg_attribute a on a.attrelid = c.oid and not a.attisdropped
        where c.relname = any($1::text[]) and a.attname = any($2::text[])`,
      [tables, COMMON_IMMUTABLE, db.settings.app.user],
    )
    // Every table has at least id and created_at, so the check is not vacuous.
    expect(r.rows.length).toBeGreaterThanOrEqual(tables.length * 2)
    expect(r.rows.filter((row) => row.u).map((row) => `${row.relname}.${row.attname}`)).toEqual([])
  })

  it('can update exactly the listed columns of each table, and nothing else', async () => {
    const r = await owner.query<{ relname: string; columns: string[] }>(
      `select c.relname,
              coalesce(array_agg(a.attname::text order by a.attnum)
                         filter (where has_column_privilege($2, c.oid, a.attname, 'UPDATE')),
                       '{}') as columns
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
         join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
        where c.relname = any($1::text[])
        group by c.relname
        order by c.relname`,
      [tables, db.settings.app.user],
    )
    const actual = Object.fromEntries(r.rows.map((row) => [row.relname, row.columns]))
    expect(Object.keys(actual).toSorted()).toEqual(Object.keys(UPDATABLE).toSorted())
    expect(actual).toEqual(UPDATABLE)
  })

  it('select, insert and update on account and app_user are refused', async () => {
    await inSession(app, { accountId: tenant.accountId, projectId: tenant.projectId }, async () => {
      const statements: readonly (readonly [string, readonly unknown[]])[] = [
        ['select password_hash, mfa_secret from app_user', []],
        ['select id from app_user where id = $1', [tenant.userId]],
        [
          `insert into app_user (email, display_name) values ('intruder@example.test', 'Intruder')`,
          [],
        ],
        [`update app_user set password_hash = 'x' where id = $1`, [tenant.userId]],
        ['select id from account', []],
        [`insert into account (name) values ('Intruder')`, []],
        [`update account set status = 'closed' where id = $1`, [tenant.accountId]],
      ]
      for (const [sql, values] of statements) {
        expect(await attempt(app, sql, values), sql).toMatchObject({
          ok: false,
          code: PG.insufficientPrivilege,
        })
      }
    })
  })

  it('can still insert rows whose foreign keys point at app_user (and through project, account)', async () => {
    await inSession(app, { accountId: tenant.accountId, projectId: tenant.projectId }, async () => {
      // operation.created_by points at app_user, and the operation at its project (and so its
      // account).
      const row = await buildRow(app, 'operation', tenant)
      expect(await attempt(app, ...insertStatement(app, 'operation', row))).toMatchObject({
        ok: true,
        rowCount: 1,
      })
      const missing = await buildRow(app, 'operation', tenant)
      expect(
        await attempt(
          app,
          ...insertStatement(app, 'operation', { ...missing, created_by: randomUUID() }),
        ),
      ).toMatchObject({ ok: false, code: PG.foreignKeyViolation })
      // From 0008 (İş 3b) account and project memberships are created only by the functions.
      const member = await attempt(
        app,
        `insert into account_member (account_id, user_id, account_role, created_by)
         values ($1, $2, 'member', $3)`,
        [tenant.accountId, tenant.spareUserIds[0], tenant.userId],
      )
      expect(member).toMatchObject({ ok: false, code: PG.insufficientPrivilege })
      // From 0013 (3d-2a) parties and invitations too.
      for (const table of ['project_member', 'party', 'invitation']) {
        const closed = await buildRow(app, table, tenant)
        expect(await attempt(app, ...insertStatement(app, table, closed)), table).toMatchObject({
          ok: false,
          code: PG.insufficientPrivilege,
        })
      }
    })
  })

  it('cannot read the runner table schema_migration', async () => {
    await app.query('begin')
    try {
      const outcome = await attempt(app, 'select * from schema_migration')
      expect(outcome.code).toBe(PG.insufficientPrivilege)
    } finally {
      await app.query('rollback')
    }
  })

  it('cannot run DDL', async () => {
    await app.query('begin')
    try {
      expect((await attempt(app, 'create table intruder (id int)')).code).toBe(
        PG.insufficientPrivilege,
      )
      expect((await attempt(app, 'alter table record disable row level security')).code).toBe(
        PG.insufficientPrivilege,
      )
      expect((await attempt(app, 'drop policy project_isolation on record')).code).toBe(
        PG.insufficientPrivilege,
      )
    } finally {
      await app.query('rollback')
    }
  })
})
