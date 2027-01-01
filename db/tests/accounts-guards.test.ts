// The guarantees of 0008_accounts_projects.sql that do not depend on a flow (decision 0011 §5):
// the CHECK constraints and the narrowed privileges as the application role sees them, the
// tightened project policy, the catalog rules every function follows (allowlist, empty
// search_path, no dynamic SQL, no secret in a result), temporary-object shadowing, the visibility
// predicate against the list function, and the owner guard at the top of the migration.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  ACCOUNT_FUNCTIONS,
  ACCOUNT_HELPERS,
  LABEL_FUNCTION,
  OWNER_CANNOT_BYPASS,
  addAccountMember,
  addProjectMember,
  deletedAgo,
  myAccounts,
  myProjectIds,
  newAccount,
  newProject,
  newUserWithSession,
  projectAccess,
  projectCreate,
  setAccountStatus,
  setProjectMemberActive,
} from './helpers/accounts.ts'
import type { User } from './helpers/accounts.ts'
import { AUTH_FUNCTIONS } from './helpers/auth.ts'
import { INSTALL_FUNCTIONS } from './helpers/install.ts'
import { ROLE_CHANGE_FUNCTIONS } from './helpers/role-change.ts'
import { MEMBERSHIP_FUNCTIONS } from './helpers/membership.ts'
import { PEOPLE_FUNCTIONS } from './helpers/people.ts'
import { RECORD_FUNCTIONS } from './helpers/records.ts'
import {
  OPTION_FUNCTIONS,
  PLACE_FUNCTIONS,
  TABLE_CHANGE_FUNCTIONS,
} from './helpers/table-change.ts'
import { TURN_FUNCTIONS } from './helpers/turns.ts'
import { IMPORT_PARTY_FUNCTIONS } from './helpers/import-parties.ts'
import { PURGE_FUNCTIONS } from './helpers/purge.ts'
import { TEMPLATE_FUNCTIONS } from './helpers/templates.ts'
import { VIEW_FUNCTIONS } from './helpers/view-preference.ts'
import {
  APP_OBJECT_ALLOWLIST,
  appObjectExposureProblems,
  routineProblems,
} from './helpers/exposure.ts'
import { DEFAULT_MIGRATIONS_DIR } from '../src/migrator.ts'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let appUser: string
let u1: User
let u2: User
let a1: string
let a2: string
let p1: string
let p2: string
let p3: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  appUser = db.settings.app.user
  u1 = await newUserWithSession(app)
  u2 = await newUserWithSession(app)
  a1 = await newAccount(app, u1, 'Birinci Firma')
  p1 = await newProject(app, u1, a1, { name: 'Proje Bir', code: 'P1' })
  p2 = await newProject(app, u1, a1, { name: 'Proje İki', code: 'P2' })
  a2 = await newAccount(app, u2, 'İkinci Firma')
  p3 = await newProject(app, u2, a2, { name: 'Proje Üç' })
})

afterAll(() => teardown([app, owner], db))

const signature = (name: string, args: string): string => `${name}(${args})`
const NEW_FUNCTIONS = Object.entries(ACCOUNT_FUNCTIONS).map(([n, a]) => signature(n, a))

describe('constraints and privileges as the application role (group 5)', () => {
  const inAccount = <T>(body: () => Promise<T>): Promise<T> =>
    inSession(app, { accountId: a1, projectId: null }, body)

  it('a bad project name or code is rejected by the CHECK constraints', async () => {
    await inAccount(async () => {
      for (const [sql, value] of [
        ['update project set name = $2 where id = $1', ''],
        ['update project set name = $2 where id = $1', '  Kenarda boşluk'],
        ['update project set name = $2 where id = $1', 'Ad\u202ESoyad'],
        ['update project set name = $2 where id = $1', '-.-'],
        ['update project set name = $2 where id = $1', 'ş'.repeat(121)],
        ['update project set code = $2 where id = $1', 'fg-01'],
        ['update project set code = $2 where id = $1', '-FG'],
        ['update project set code = $2 where id = $1', 'A'.repeat(21)],
      ] as const) {
        expect(await attempt(app, sql, [p1, value]), `${sql} ${value}`).toMatchObject({
          ok: false,
          code: PG.checkViolation,
        })
      }
      // Control: a valid name and code pass through the same path.
      expect(
        await attempt(app, `update project set name = 'Yeni Ad', code = 'NEW-1' where id = $1`, [
          p1,
        ]),
      ).toMatchObject({ ok: true, rowCount: 1 })
      // The code is unique inside the account.
      expect(
        await attempt(app, `update project set code = 'P2' where id = $1`, [p1]),
      ).toMatchObject({ ok: false, code: PG.uniqueViolation })
    })
  })

  it('insert into project, insert into and update of account_member give 42501', async () => {
    await inAccount(async () => {
      const statements: readonly [string, readonly unknown[]][] = [
        [
          'insert into project (account_id, name, created_by) values ($1, $2, $3)',
          [a1, 'Doğrudan', u1.id],
        ],
        [
          `insert into account_member (account_id, user_id, account_role, created_by)
           values ($1, $2, 'owner', $2)`,
          [a1, u2.id],
        ],
        [`update account_member set account_role = 'owner' where account_id = $1`, [a1]],
        [`update account_member set account_role = account_role where account_id = $1`, [a1]],
      ]
      for (const [sql, values] of statements) {
        expect(await attempt(app, sql, values), sql).toMatchObject({
          ok: false,
          code: PG.insufficientPrivilege,
        })
      }
      // Reading stays allowed inside the account.
      expect((await app.query('select account_role from account_member')).rows).toEqual([
        { account_role: 'owner' },
      ])
    })
  })

  it('inside a project scope project_member takes no insert and no update of any column', async () => {
    await inSession(app, { accountId: a1, projectId: p1 }, async () => {
      const statements: readonly [string, readonly unknown[]][] = [
        [
          `insert into project_member (account_id, project_id, user_id, role_keys, created_by)
           values ($1, $2, $3, '{project_admin}', $3)`,
          [a1, p1, u2.id],
        ],
        [`update project_member set role_keys = '{project_admin}' where project_id = $1`, [p1]],
        [`update project_member set active = false where user_id = $1`, [u1.id]],
        // Until 0013 the one column it could still update (decision 0013 §9).
        ['update project_member set party_id = party_id where project_id = $1', [p1]],
      ]
      for (const [sql, values] of statements) {
        expect(await attempt(app, sql, values), sql).toMatchObject({
          ok: false,
          code: PG.insufficientPrivilege,
        })
      }
      // Reading stays as it was.
      expect(
        (await app.query<{ user_id: string }>('select user_id from project_member')).rows,
      ).toEqual([{ user_id: u1.id }])
    })
    // Nothing above reached the functions: u2 still neither sees nor enters p1.
    expect(await myProjectIds(app, u2.token)).toEqual([p3])
    expect(await projectAccess(app, u2.token, p1)).toEqual([])
    expect((await projectAccess(app, u1.token, p1))[0]?.is_member).toBe(true)
  })

  it('the project policy: account only sees both projects; with a project id only that one', async () => {
    const ids = async (): Promise<string[]> =>
      (await app.query<{ id: string }>('select id from project')).rows.map((r) => r.id).toSorted()
    await inSession(app, { accountId: a1, projectId: null }, async () => {
      expect(await ids()).toEqual([p1, p2].toSorted())
    })
    await inSession(app, { accountId: a1, projectId: p1 }, async () => {
      expect(await ids()).toEqual([p1])
      // Updates through the policy reach only the scoped project.
      const other = await attempt(app, `update project set name = name where id = $1`, [p2])
      expect(other).toMatchObject({ ok: true, rowCount: 0 })
    })
    await inSession(app, { accountId: a1, projectId: p3 }, async () => {
      expect(await ids()).toEqual([])
    })
    await inSession(app, { accountId: null, projectId: p1 }, async () => {
      expect(await ids()).toEqual([])
    })
  })
})

describe('catalog (group 7)', () => {
  it('the six functions are allowlisted with their exact identity arguments', async () => {
    for (const name of NEW_FUNCTIONS) expect(APP_OBJECT_ALLOWLIST[name], name).toBeTruthy()
    expect(APP_OBJECT_ALLOWLIST[LABEL_FUNCTION]).toBeTruthy()
    const r = await owner.query<{
      proname: string
      args: string
      definer: boolean
      config: string[]
    }>(
      `select proname, pg_get_function_identity_arguments(oid) as args,
              prosecdef as definer, proconfig as config
         from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1::text[])`,
      [Object.keys(ACCOUNT_FUNCTIONS)],
    )
    expect(Object.fromEntries(r.rows.map((row) => [row.proname, row.args]))).toEqual(
      ACCOUNT_FUNCTIONS,
    )
    for (const row of r.rows) {
      expect(row, row.proname).toMatchObject({ definer: true, config: ['search_path=""'] })
    }
  })

  it('the application can execute exactly the six auth functions, these six, the three of 0009, the one of 0018, the three of 0012, the four of 0014, the three of 0020, the one of 0023, the three of 0026, the two of 0029, the two of 0031, the one of 0038, the one of 0040, the one of 0041, the six of 0042, the two of 0043, the three of 0046, the one of 0047 and the label rule', async () => {
    const r = await owner.query<{ name: string }>(
      `select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as name
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg\\_%'
          and has_function_privilege($1, p.oid, 'EXECUTE')
        order by name`,
      [appUser],
    )
    const expected = [
      ...Object.entries(AUTH_FUNCTIONS).map(([n, a]) => signature(n, a)),
      ...NEW_FUNCTIONS,
      ...Object.entries(INSTALL_FUNCTIONS).map(([n, a]) => signature(n, a)),
      ...Object.entries(ROLE_CHANGE_FUNCTIONS).map(([n, a]) => signature(n, a)),
      ...Object.entries(MEMBERSHIP_FUNCTIONS).map(([n, a]) => signature(n, a)),
      ...Object.entries(PEOPLE_FUNCTIONS).map(([n, a]) => signature(n, a)),
      ...Object.entries(TURN_FUNCTIONS).map(([n, a]) => signature(n, a)),
      ...Object.entries(VIEW_FUNCTIONS).map(([n, a]) => signature(n, a)),
      ...Object.entries(PURGE_FUNCTIONS).map(([n, a]) => signature(n, a)),
      ...Object.entries(RECORD_FUNCTIONS).map(([n, a]) => signature(n, a)),
      ...Object.entries(TABLE_CHANGE_FUNCTIONS).map(([n, a]) => signature(n, a)),
      ...Object.entries(OPTION_FUNCTIONS).map(([n, a]) => signature(n, a)),
      ...Object.entries(PLACE_FUNCTIONS).map(([n, a]) => signature(n, a)),
      ...Object.entries(TEMPLATE_FUNCTIONS).map(([n, a]) => signature(n, a)),
      ...Object.entries(IMPORT_PARTY_FUNCTIONS).map(([n, a]) => signature(n, a)),
      LABEL_FUNCTION,
    ]
    expect(r.rows.map((row) => row.name)).toEqual(expected.toSorted())
    expect(Object.keys(APP_OBJECT_ALLOWLIST).toSorted()).toEqual(expected.toSorted())
    expect(await appObjectExposureProblems(owner, appUser)).toEqual([])
  })

  it('PUBLIC may run none of the six, one that a later migration made again included', async () => {
    const r = await owner.query<{ proname: string; pub: boolean }>(
      `select proname, has_function_privilege('public', oid, 'EXECUTE') as pub from pg_proc
        where pronamespace = 'public'::regnamespace and proname = any($1::text[])
        order by proname`,
      [Object.keys(ACCOUNT_FUNCTIONS)],
    )
    expect(r.rows).toEqual(
      Object.keys(ACCOUNT_FUNCTIONS)
        .toSorted()
        .map((proname) => ({ proname, pub: false })),
    )
  })

  it('the helpers are not SECURITY DEFINER and neither the application nor PUBLIC may run them', async () => {
    const r = await owner.query<{
      proname: string
      args: string
      definer: boolean
      app: boolean
      pub: boolean
      vol: string
    }>(
      `select proname, pg_get_function_identity_arguments(oid) as args, prosecdef as definer,
              has_function_privilege($2, oid, 'EXECUTE') as app,
              has_function_privilege('public', oid, 'EXECUTE') as pub, provolatile as vol
         from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1::text[])
        order by proname`,
      [Object.keys(ACCOUNT_HELPERS), appUser],
    )
    expect(r.rows).toEqual(
      Object.entries(ACCOUNT_HELPERS)
        .toSorted()
        .map(([proname, args]) => ({
          proname,
          args,
          definer: false,
          app: false,
          pub: false,
          // The one takes locks, the other is arithmetic on its argument.
          vol: { app_project_trash_lock: 'v', app_name_as_read: 'i' }[proname] ?? 's',
        })),
    )
    const label = await owner.query<{ definer: boolean; pub: boolean; vol: string }>(
      `select prosecdef as definer, has_function_privilege('public', oid, 'EXECUTE') as pub,
              provolatile as vol
         from pg_proc where oid = 'qualitek_label_ok(text, int4)'::regprocedure`,
    )
    expect(label.rows).toEqual([{ definer: false, pub: false, vol: 'i' }])
  })

  it('every new function and helper passes the routine rules (empty search_path, no dynamic SQL)', async () => {
    expect(await routineProblems(owner, appUser)).toEqual([])
    const r = await owner.query<{ proname: string; config: string[] }>(
      `select proname, proconfig as config from pg_proc
        where pronamespace = 'public'::regnamespace and proname = any($1::text[])`,
      [[...Object.keys(ACCOUNT_FUNCTIONS), ...Object.keys(ACCOUNT_HELPERS), 'qualitek_label_ok']],
    )
    expect(r.rows).toHaveLength(26)
  })

  it('the writers are VOLATILE, the readers STABLE', async () => {
    const r = await owner.query<{ proname: string; v: string }>(
      `select proname, provolatile as v from pg_proc
        where pronamespace = 'public'::regnamespace and proname = any($1::text[])`,
      [Object.keys(ACCOUNT_FUNCTIONS)],
    )
    expect(Object.fromEntries(r.rows.map((row) => [row.proname, row.v]))).toEqual({
      app_account_create: 'v',
      app_project_create: 'v',
      app_my_accounts: 's',
      app_my_projects: 's',
      app_project_access: 's',
      app_account_can_create: 's',
      app_project_delete: 'v',
      app_project_restore: 'v',
      app_my_deleted_projects: 's',
      app_account_close: 'v',
      app_account_reopen: 'v',
      app_my_closed_accounts: 's',
      app_demo_project_open: 'v',
      app_demo_project_ready: 'v',
      app_demo_project_delete: 'v',
    })
  })

  it('declared result columns hold no secret, token hash or e-mail', async () => {
    const r = await owner.query<{ proname: string; outputs: string[] }>(
      `select proname,
              array(select n from unnest(proargnames, proargmodes) as a(n, m)
                     where m in ('o', 't', 'b')) as outputs
         from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1::text[])`,
      [Object.keys(ACCOUNT_FUNCTIONS)],
    )
    expect(Object.fromEntries(r.rows.map((row) => [row.proname, row.outputs]))).toEqual({
      app_account_create: ['outcome', 'account_id', 'name', 'status', 'created_at'],
      app_project_create: [
        'outcome',
        'project_id',
        'name',
        'code',
        'timezone',
        'status',
        'created_at',
        'retry_after_seconds',
      ],
      app_my_accounts: ['account_id', 'name', 'status', 'account_role'],
      app_my_projects: [
        'project_id',
        'account_id',
        'name',
        'code',
        'timezone',
        'status',
        'has_definition',
        'created_at',
        'is_demo',
        'demo_ready',
      ],
      app_project_access: [
        'account_id',
        'account_role',
        'is_member',
        'role_keys',
        'party_id',
        'project_status',
        'has_definition',
        'current_definition_id',
      ],
      app_project_delete: ['outcome', 'restore_until', 'changed'],
      app_project_restore: ['outcome', 'code_dropped', 'changed'],
      app_account_close: ['outcome', 'reopen_until', 'changed'],
      app_account_reopen: ['outcome', 'changed'],
      // Not who closed it.
      app_my_closed_accounts: ['account_id', 'name', 'reopen_until'],
      // Not who deleted it, nor how many people were in it.
      app_my_deleted_projects: [
        'project_id',
        'account_id',
        'account_name',
        'name',
        'code',
        'timezone',
        'restore_until',
        'can_restore',
      ],
      app_demo_project_open: [
        'outcome',
        'project_id',
        'name',
        'code',
        'timezone',
        'status',
        'created_at',
        'demo_ready',
        'replaced',
      ],
      app_demo_project_ready: ['outcome'],
      app_demo_project_delete: ['outcome', 'changed'],
      // One boolean, no columns.
      app_account_can_create: [],
    })
    for (const column of r.rows.flatMap((row) => row.outputs)) {
      expect(column).not.toMatch(/password|mfa|token|hash|email/)
    }
  })

  it("the caller's temporary tables and types change no result", async () => {
    const hijacker = await db.app()
    try {
      const planted = randomUUID()
      const columns = {
        account:
          'id uuid, name text, billing_email text, country text, status text, created_at timestamptz, created_by uuid',
        project:
          'id uuid, account_id uuid, name text, code text, timezone text, current_definition_id uuid, ' +
          'status text, trash_days int, created_at timestamptz, created_by uuid, ' +
          'deleted_at timestamptz, deleted_by uuid, demo_sample text, demo_ready_at timestamptz, ' +
          'purge_started_at timestamptz',
        account_member:
          'id uuid, account_id uuid, user_id uuid, account_role text, created_at timestamptz, created_by uuid',
        project_member:
          'id uuid, account_id uuid, project_id uuid, user_id uuid, role_keys text[], party_id uuid, ' +
          'active boolean, created_at timestamptz, created_by uuid',
        app_session:
          'id uuid, user_id uuid, token_hash bytea, created_at timestamptz, expires_at timestamptz, ' +
          'last_seen_at timestamptz, revoked_at timestamptz',
      }
      for (const [table, cols] of Object.entries(columns)) {
        await hijacker.query(`create temp table ${table} (${cols})`)
      }
      // u2 claims to own a1 and an extra project; a valid-looking session for u2 is planted too.
      await hijacker.query(
        `insert into pg_temp.account (id, name, status, created_by) values ($1, 'Sahte', 'active', $2)`,
        [planted, u2.id],
      )
      await hijacker.query(
        `insert into pg_temp.account_member (id, account_id, user_id, account_role)
         values (gen_random_uuid(), $1, $2, 'owner'), (gen_random_uuid(), $3, $2, 'owner')`,
        [a1, u2.id, planted],
      )
      await hijacker.query(
        `insert into pg_temp.project (id, account_id, name, status, timezone)
         values (gen_random_uuid(), $1, 'Sahte Proje', 'active', 'UTC')`,
        [a1],
      )
      await hijacker.query(
        `insert into pg_temp.project_member (id, account_id, project_id, user_id, active)
         values (gen_random_uuid(), $1, $2, $3, true)`,
        [a1, p2, u2.id],
      )
      await hijacker.query(
        `insert into pg_temp.app_session (id, user_id, token_hash, expires_at, last_seen_at)
         values (gen_random_uuid(), $1, $2, now() + interval '1 day', now())`,
        [u2.id, Buffer.alloc(32, 7)],
      )
      for (const type of ['text', 'uuid', 'bytea', 'int4', 'bool', 'timestamptz', 'interval']) {
        await hijacker.query(`create temp table ${type} (x int)`)
      }

      expect(await myProjectIds(hijacker, u2.token)).toEqual([p3])
      expect((await myAccounts(hijacker, u2.token)).map((a) => a.account_id)).toEqual([a2])
      expect(await projectAccess(hijacker, u2.token, p1)).toEqual([])
      expect(await myProjectIds(hijacker, Buffer.alloc(32, 7))).toEqual([])
      expect((await projectCreate(hijacker, u2.token, a1)).outcome).toBe('not_found')
      expect((await projectCreate(hijacker, u2.token, planted)).outcome).toBe('not_found')
      const created = await projectCreate(hijacker, u2.token, a2, { name: 'Gerçek' })
      expect(created.outcome).toBe('created')
      const temp = await hijacker.query<{ n: number }>(
        'select count(*)::int as n from pg_temp.project',
      )
      expect(temp.rows).toEqual([{ n: 1 }])
    } finally {
      await hijacker.end()
    }
  })

  it('the 0008 guard is the first statement of the migration (owner must bypass RLS)', async () => {
    const text = await readFile(join(DEFAULT_MIGRATIONS_DIR, '0008_accounts_projects.sql'), 'utf8')
    const statements = text
      .split('\n')
      .filter((line) => !line.startsWith('--'))
      .join('\n')
      .trimStart()
    expect(statements).toMatch(/^do \$guard\$/)
    const guard = statements.slice(0, statements.indexOf('$guard$;'))
    expect(guard).toMatch(/rolsuper/)
    expect(guard).toMatch(/rolbypassrls/)
    expect(guard).toContain(`'${OWNER_CANNOT_BYPASS}'`)
    // The owner running these tests passes the guard: it bypasses row level security.
    const r = await owner.query(
      'select rolsuper or rolbypassrls as bypass from pg_roles where rolname = current_user',
    )
    expect(r.rows).toEqual([{ bypass: true }])
  })

  it('the 0008 guard, run as written in the migration, stops the application role and passes the owner', async () => {
    const text = await readFile(join(DEFAULT_MIGRATIONS_DIR, '0008_accounts_projects.sql'), 'utf8')
    const start = text.indexOf('do $guard$')
    const end = text.indexOf('$guard$;', start + 'do $guard$'.length)
    expect(start).toBeGreaterThanOrEqual(0)
    expect(end).toBeGreaterThan(start)
    const block = text.slice(start, end + '$guard$;'.length)
    // The application login role neither is superuser nor has BYPASSRLS.
    const refused = await app.query(block).then(
      () => ({ code: 'ok', message: '' }),
      (error: unknown) => error as { code?: string; message?: string },
    )
    expect(refused.code).toBe(OWNER_CANNOT_BYPASS)
    const [turkish, english] = (refused.message ?? '').split(' / ')
    expect(turkish).toMatch(/göçleri çalıştıran rol/)
    expect(english).toMatch(/the migration owner must be superuser or have BYPASSRLS/)
    // The owner running these tests passes it.
    await owner.query(block)
  })
})

describe('app_my_projects returns exactly the predicate app_can_see_project (no drift)', () => {
  it('on a seeded database, for every user, every project', async () => {
    const users = [u1, u2, ...(await Promise.all([1, 2, 3, 4].map(() => newUserWithSession(app))))]
    const [u3, u4, u5, u6] = users.slice(2) as [User, User, User, User]
    const a3 = await newAccount(app, u3)
    const p4 = await newProject(app, u3, a3)
    const p5 = await newProject(app, u3, a3)
    await addAccountMember(owner, a3, u4.id, 'project_manager')
    await addAccountMember(owner, a3, u5.id, 'owner')
    await addProjectMember(owner, p4, u4.id)
    await addProjectMember(owner, p5, u6.id)
    await setProjectMemberActive(owner, p5, u6.id, false)
    await addProjectMember(owner, p1, u6.id)
    const a4 = await newAccount(app, u6)
    await newProject(app, u6, a4)
    await setAccountStatus(owner, a4, 'suspended')
    await addProjectMember(owner, p3, u1.id)
    // Deleted, with its owners and a member.
    const p6 = await newProject(app, u3, a3)
    await addProjectMember(owner, p6, u6.id)
    await deletedAgo(owner, p6, '1 minute')

    const projects = (await owner.query<{ id: string }>('select id from project')).rows.map(
      (r) => r.id,
    )
    expect(projects.length).toBeGreaterThanOrEqual(7)
    let visiblePairs = 0
    for (const user of users) {
      const predicate = await owner.query<{ id: string }>(
        'select id from project where app_can_see_project($1, id) order by id',
        [user.id],
      )
      const expected = predicate.rows.map((r) => r.id)
      visiblePairs += expected.length
      expect(await myProjectIds(app, user.token), user.id).toEqual(expected)
      for (const project of projects) {
        const access = await projectAccess(app, user.token, project)
        expect(access.length, `${user.id} ${project}`).toBe(expected.includes(project) ? 1 : 0)
      }
    }
    // Not vacuous: some pairs visible, most not.
    expect(visiblePairs).toBeGreaterThan(5)
    expect(visiblePairs).toBeLessThan(users.length * projects.length)
  })

  it('the indexes the list functions read through exist', async () => {
    const indexes = await owner.query<{ indexname: string; indexdef: string }>(
      `select indexname, indexdef from pg_indexes
        where schemaname = 'public' and indexname = any($1::text[]) order by indexname`,
      [
        [
          'account_created_by_idx',
          'account_member_user_idx',
          'project_account_code_key',
          'project_account_idx',
          'project_live_demo_key',
          'project_member_user_idx',
        ],
      ],
    )
    expect(indexes.rows.map((r) => r.indexdef)).toEqual([
      'CREATE INDEX account_created_by_idx ON public.account USING btree (created_by)',
      'CREATE INDEX account_member_user_idx ON public.account_member USING btree (user_id)',
      'CREATE UNIQUE INDEX project_account_code_key ON public.project USING btree (account_id, code) WHERE ((code IS NOT NULL) AND (deleted_at IS NULL))',
      'CREATE INDEX project_account_idx ON public.project USING btree (account_id)',
      'CREATE UNIQUE INDEX project_live_demo_key ON public.project USING btree (account_id) WHERE ((demo_sample IS NOT NULL) AND (deleted_at IS NULL))',
      'CREATE INDEX project_member_user_idx ON public.project_member USING btree (user_id) WHERE active',
    ])
  })
})
