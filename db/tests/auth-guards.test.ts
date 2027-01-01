// The login functions' guarantees that do not depend on a flow (decision 0010): every function
// (SECURITY DEFINER or helper) pins an empty search_path and uses no dynamic SQL, apart from the
// named legacy functions of migrations 0001–0006; a caller's temporary tables and
// types cannot redirect them; the application role reaches app_user, account, app_session and
// auth_throttle only through the six functions; no result exposes a password hash, a token hash
// or mfa_secret; the signatures leave lifetimes and limits to the database.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  AUTH_FUNCTIONS,
  asciiStoredKey,
  key32,
  loginFinish,
  loginStart,
  makePhc,
  register,
  registerStart,
  sessionUser,
  setCounter,
} from './helpers/auth.ts'
import { ACCOUNT_FUNCTIONS, LABEL_FUNCTION } from './helpers/accounts.ts'
import { EXEMPT_TABLES } from './helpers/catalog.ts'
import { LEGACY_ROUTINES, appObjectExposureProblems, routineProblems } from './helpers/exposure.ts'
import { INSTALL_FUNCTIONS } from './helpers/install.ts'
import { ROLE_CHANGE_FUNCTIONS } from './helpers/role-change.ts'
import { MEMBERSHIP_FUNCTIONS } from './helpers/membership.ts'
import { PEOPLE_FUNCTIONS } from './helpers/people.ts'
import { RECORD_FUNCTIONS } from './helpers/records.ts'
import { TURN_FUNCTIONS } from './helpers/turns.ts'
import {
  OPTION_FUNCTIONS,
  PLACE_FUNCTIONS,
  TABLE_CHANGE_FUNCTIONS,
} from './helpers/table-change.ts'
import { IMPORT_PARTY_FUNCTIONS } from './helpers/import-parties.ts'
import { PURGE_FUNCTIONS } from './helpers/purge.ts'
import { TEMPLATE_FUNCTIONS } from './helpers/templates.ts'
import { VIEW_FUNCTIONS } from './helpers/view-preference.ts'
import { PG, attempt, createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let appUser: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  appUser = db.settings.app.user
})

afterAll(() => teardown([app, owner], db))

const NEW_TABLES = ['app_session', 'auth_throttle']
const FORBIDDEN_OUTPUTS = ['password_hash', 'token_hash', 'key_hash', 'mfa_secret']

/** Runs ddl as the owner in a transaction, returns check(), rolls everything back. */
async function withProbe<T>(ddl: string, check: () => Promise<T>): Promise<T> {
  await owner.query('begin')
  try {
    await owner.query(ddl)
    return await check()
  } finally {
    await owner.query('rollback')
  }
}

describe('every function pins an empty search_path (group 1)', () => {
  const problems = (legacy = LEGACY_ROUTINES): Promise<readonly string[]> =>
    routineProblems(owner, appUser, legacy)

  it('the six functions are SECURITY DEFINER; every non-legacy function has search_path ""', async () => {
    const r = await owner.query<{ proname: string; prosecdef: boolean; proconfig: string[] }>(
      `select proname, prosecdef, proconfig from pg_proc
        where pronamespace = 'public'::regnamespace and proname = any($1::text[])
        order by proname`,
      [Object.keys(AUTH_FUNCTIONS)],
    )
    expect(r.rows.map((row) => row.proname)).toEqual(Object.keys(AUTH_FUNCTIONS).toSorted())
    for (const row of r.rows) {
      expect(row, row.proname).toMatchObject({ prosecdef: true, proconfig: ['search_path=""'] })
    }
    expect(await problems()).toEqual([])
  })

  it('catches a SECURITY DEFINER function with another search_path', async () => {
    const found = await withProbe(
      `create function guard_path() returns int language sql security definer
         set search_path = public as $$ select 1 $$`,
      () => problems(),
    )
    expect(found).toEqual([expect.stringMatching(/^guard_path\(\): .*search_path/)])
  })

  it('catches a SECURITY DEFINER function without any search_path setting', async () => {
    const found = await withProbe(
      `create function guard_nopath() returns int language sql security definer
         as $$ select 1 $$`,
      () => problems(),
    )
    expect(found).toEqual([expect.stringMatching(/^guard_nopath\(\): .*search_path/)])
  })

  it('catches a function with dynamic SQL', async () => {
    const found = await withProbe(
      `create function guard_dynamic() returns void language plpgsql
         set search_path = '' as $$ begin EXECUTE 'select 1'; end $$`,
      () => problems(),
    )
    expect(found).toEqual([expect.stringMatching(/^guard_dynamic\(\): .*dynamic SQL/)])
  })

  it('catches a helper that is not SECURITY DEFINER but has a sloppy search_path', async () => {
    // Called from a SECURITY DEFINER function, such a helper runs with the owner's rights and
    // resolves app_user through public and the caller's temporary schema.
    const found = await withProbe(
      `create function guard_helper(p text) returns bool language sql stable
         set search_path = public, pg_temp
         as $$ select exists (select 1 from app_user where email = p) $$;
       create procedure guard_procedure() language sql as $$ select 1 $$`,
      () => problems(),
    )
    expect(found).toEqual([
      expect.stringMatching(/^guard_helper\(p text\): .*search_path/),
      expect.stringMatching(/^guard_procedure\(\): .*search_path/),
    ])
  })

  it('the legacy list: each name exists, none is SECURITY DEFINER or executable', async () => {
    expect(Object.keys(LEGACY_ROUTINES)).toHaveLength(5)
    const missing = await problems({
      ...LEGACY_ROUTINES,
      'gone_function()': { config: null, reason: 'test' },
    })
    expect(missing).toEqual([expect.stringMatching(/^gone_function\(\): .*missing/)])
    const definer = await withProbe(`alter function qualitek_write_once() security definer`, () =>
      problems(),
    )
    expect(definer).toEqual([expect.stringMatching(/^qualitek_write_once\(\): .*SECURITY DEFINER/)])
    const runnable = await withProbe(
      `grant execute on function record_change_append_only() to public`,
      () => problems(),
    )
    expect(runnable).toEqual([expect.stringMatching(/^record_change_append_only\(\): .*PUBLIC/)])
    const granted = await withProbe(
      `grant execute on function qualitek_frozen_once_set() to qualitek_app_access`,
      () => problems(),
    )
    expect(granted).toEqual([expect.stringMatching(/^qualitek_frozen_once_set\(\): .*PUBLIC/)])
    const reconfigured = await withProbe(
      `alter function qualitek_write_once() set search_path = public, pg_temp`,
      () => problems(),
    )
    expect(reconfigured).toEqual([
      expect.stringMatching(/^qualitek_write_once\(\): .*proconfig changed/),
    ])
  })
})

describe("the caller's temporary objects cannot redirect the functions (group 2)", () => {
  it('temporary app_user, app_session, auth_throttle and type-named tables change nothing', async () => {
    const victim = await register(app)
    expect(victim.result.outcome).toBe('created')
    const victimId = victim.result.user_id
    const planted = makePhc()
    const plantedToken = key32()
    const ip = key32()
    const ghost = `ghost.${String(Date.now())}@example.test`
    // Registration lock: the real counter of `lockedIp` is full, the one of `ip` is empty; the
    // temporary table below says the opposite.
    const lockedIp = key32()
    await setCounter(owner, { purpose: 'register', key: lockedIp }, 10)

    const hijacker = await db.app()
    try {
      // Same names and columns as the real tables, holding rows that would change every answer.
      await hijacker.query(
        `create temp table app_user (id uuid, email text, display_name text, locale text,
           password_hash text, mfa_secret text, last_login_at timestamptz,
           created_at timestamptz, created_by uuid)`,
      )
      await hijacker.query(
        `insert into pg_temp.app_user (id, email, display_name, locale, password_hash)
         values ($1, $2, 'Planted', 'tr', $3), (gen_random_uuid(), $4, 'Ghost', 'tr', $3)`,
        [victimId, victim.email, planted.phc, ghost],
      )
      await hijacker.query(
        `create temp table app_session (id uuid, user_id uuid, token_hash bytea,
           created_at timestamptz, expires_at timestamptz, last_seen_at timestamptz,
           revoked_at timestamptz)`,
      )
      await hijacker.query(
        `insert into pg_temp.app_session (id, user_id, token_hash, created_at, expires_at,
           last_seen_at) values (gen_random_uuid(), $1, $2, now(), now() + interval '1 day', now())`,
        [victimId, plantedToken],
      )
      await hijacker.query(
        `create temp table auth_throttle (key_hash bytea, window_started_at timestamptz,
           attempts integer)`,
      )
      await hijacker.query(
        `insert into pg_temp.auth_throttle (key_hash, window_started_at, attempts)
         values ($1, now(), 50)`,
        [asciiStoredKey({ purpose: 'register', key: ip })],
      )
      // Temporary tables also create types; with an empty search_path an unqualified type name
      // in a function body would resolve to them.
      for (const type of ['text', 'uuid', 'bytea', 'int4', 'interval', 'timestamptz', 'bool']) {
        await hijacker.query(`create temp table ${type} (x int)`)
      }

      expect(await registerStart(hijacker, ip)).toBe(0)
      expect(await registerStart(hijacker, lockedIp)).toBeGreaterThan(0)

      const start = await loginStart(hijacker, victim.email, ip)
      expect(start.phc_prefix).toBe(victim.password.prefix)

      const wrong = await loginFinish(hijacker, {
        email: victim.email,
        segment: planted.segment,
        ip,
      })
      expect(wrong.outcome).toBe('invalid')

      expect(await sessionUser(hijacker, plantedToken)).toEqual([])

      const ghostRegistration = await register(hijacker, { email: ghost })
      expect(ghostRegistration.result.outcome).toBe('created')
      const taken = await register(hijacker, { email: victim.email })
      expect(taken.result.outcome).toBe('email_taken')

      const right = await loginFinish(hijacker, {
        email: victim.email,
        segment: victim.password.segment,
        ip,
      })
      expect(right).toMatchObject({ outcome: 'ok', user_id: victimId })

      // The temporary tables are untouched; the real ones were written.
      const temp = await hijacker.query<{ users: number; sessions: number; counters: number }>(
        `select (select count(*)::int from pg_temp.app_user) as users,
                (select count(*)::int from pg_temp.app_session) as sessions,
                (select count(*)::int from pg_temp.auth_throttle) as counters`,
      )
      expect(temp.rows).toEqual([{ users: 2, sessions: 1, counters: 1 }])
      const real = await owner.query<{ ghost: number; sessions: number }>(
        `select (select count(*)::int from app_user where email = $1) as ghost,
                (select count(*)::int from app_session where user_id = $2) as sessions`,
        [ghost, victimId],
      )
      expect(real.rows).toEqual([{ ghost: 1, sessions: 2 }])
    } finally {
      await hijacker.end()
    }
  })
})

describe('the application role reaches the tables only through the functions (group 3)', () => {
  it('select, insert, update and delete on the four tables are refused (42501)', async () => {
    const statements = [
      'select * from app_session',
      'select * from auth_throttle',
      'select id from app_user',
      'select id from account',
      `insert into app_session (user_id, token_hash, expires_at)
         values (gen_random_uuid(), '\\x00', now())`,
      `insert into auth_throttle (key_hash, window_started_at, attempts) values ('\\x00', now(), 0)`,
      `insert into app_user (email, display_name) values ('x@example.test', 'X')`,
      `insert into account (name) values ('X')`,
      'update app_session set revoked_at = null',
      'update auth_throttle set attempts = 0',
      `update app_user set password_hash = 'x'`,
      `update account set name = 'x'`,
      'delete from app_session',
      'delete from auth_throttle',
      'delete from app_user',
      'delete from account',
    ]
    await app.query('begin')
    try {
      for (const sql of statements) {
        expect(await attempt(app, sql), sql).toMatchObject({
          ok: false,
          code: PG.insufficientPrivilege,
        })
      }
    } finally {
      await app.query('rollback')
    }
  })

  it('both new tables are exempt by name and grant nothing to anyone but the owner', async () => {
    for (const table of NEW_TABLES) expect(EXEMPT_TABLES[table], table).toBeTruthy()
    const r = await owner.query<{ relname: string; acl: string | null; granted: boolean }>(
      `select c.relname, c.relacl::text as acl,
              has_table_privilege($2, c.oid,
                'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN')
                or has_any_column_privilege($2, c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
                as granted
         from pg_class c where c.relnamespace = 'public'::regnamespace
          and c.relname = any($1::text[]) order by c.relname`,
      [NEW_TABLES, appUser],
    )
    expect(r.rows).toEqual(NEW_TABLES.map((relname) => ({ relname, acl: null, granted: false })))
  })

  // From 0008 (İş 3b) also the five account and project functions and the pure label rule
  // (accounts-guards.test.ts), from 0009 (İş 3c) and 0018 the four installation functions
  // (install-catalog.test.ts), from 0011 (İş 3d) the three ownership functions
  // (membership-catalog.test.ts), from 0020 (İş 4-5b) the three of a role change
  // (role-change-catalog.test.ts), from 0023 (İş 4-4c) the key of a project's turn
  // (project-turn.test.ts), from 0026 (İş 5-1a) the three of the records (record-locks.test.ts,
  // person-names.test.ts, record-keys.test.ts), from 0029 (İş 6-2) the two of a person's arrangement
  // of a table (view-preference.test.ts), from 0031 (İş 6b-1) the two of a column that is added
  // (table-design.test.ts); nothing else.
  it('the application role can run exactly the six functions, plus those of 0008, 0009, 0012, 0014, 0018, 0020, 0023, 0025, 0026, 0029, 0031, 0038, 0040, 0041, 0042, 0043, 0046 and 0047', async () => {
    const r = await owner.query<{ name: string }>(
      `select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as name
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname not in ('pg_catalog', 'information_schema')
          and n.nspname not like 'pg\\_%'
          and has_function_privilege($1, p.oid, 'EXECUTE')
        order by name`,
      [appUser],
    )
    expect(r.rows.map((row) => row.name)).toEqual(
      [
        AUTH_FUNCTIONS,
        ACCOUNT_FUNCTIONS,
        INSTALL_FUNCTIONS,
        MEMBERSHIP_FUNCTIONS,
        PEOPLE_FUNCTIONS,
        ROLE_CHANGE_FUNCTIONS,
        TURN_FUNCTIONS,
        RECORD_FUNCTIONS,
        VIEW_FUNCTIONS,
        PURGE_FUNCTIONS,
        TABLE_CHANGE_FUNCTIONS,
        OPTION_FUNCTIONS,
        PLACE_FUNCTIONS,
        TEMPLATE_FUNCTIONS,
        IMPORT_PARTY_FUNCTIONS,
      ]
        .flatMap((functions) => Object.entries(functions))
        .map(([name, args]) => `${name}(${args})`)
        .concat(LABEL_FUNCTION)
        .toSorted(),
    )
    expect(await appObjectExposureProblems(owner, appUser)).toEqual([])
    const pub = await owner.query<{ n: number }>(
      `select count(*)::int as n from pg_proc
        where pronamespace = 'public'::regnamespace
          and has_function_privilege('public', oid, 'EXECUTE')`,
    )
    expect(pub.rows[0]?.n).toBe(0)
  })
})

describe('no result exposes a secret (group 4)', () => {
  it('declared result columns are exactly the documented ones', async () => {
    const r = await owner.query<{ proname: string; outputs: string[] }>(
      `select proname,
              array(select n from unnest(proargnames, proargmodes) as a(n, m)
                     where m in ('o', 't', 'b')) as outputs
         from pg_proc where pronamespace = 'public'::regnamespace
          and proname = any($1::text[]) order by proname`,
      [Object.keys(AUTH_FUNCTIONS)],
    )
    const outputs = Object.fromEntries(r.rows.map((row) => [row.proname, row.outputs]))
    expect(outputs).toEqual({
      auth_login_finish: ['outcome', 'user_id', 'retry_after_seconds'],
      auth_login_start: ['phc_prefix', 'retry_after_seconds'],
      auth_register: ['outcome', 'user_id', 'retry_after_seconds'],
      auth_register_start: ['retry_after_seconds'],
      auth_session_revoke: [],
      auth_session_user: ['user_id', 'email', 'display_name', 'locale', 'expires_at'],
    })
    for (const name of Object.values(outputs).flat()) {
      expect(FORBIDDEN_OUTPUTS).not.toContain(name)
    }
    const revokeResult = await owner.query<{ t: string }>(
      `select pg_get_function_result('auth_session_revoke(bytea)'::regprocedure) as t`,
    )
    expect(revokeResult.rows[0]?.t).toBe('void')
  })

  it('returned values hold no hash segment, token hash or secret', async () => {
    const user = await register(app)
    await owner.query(`update app_user set mfa_secret = 'MADE-UP-SECRET' where id = $1`, [
      user.result.user_id,
    ])
    const start = await loginStart(app, user.email, key32())
    expect(start.phc_prefix).toBe(user.password.prefix)
    expect(start.phc_prefix?.endsWith('$')).toBe(true)
    expect(start.phc_prefix).not.toContain(user.password.segment)
    const token = key32()
    const finish = await loginFinish(app, {
      email: user.email,
      segment: user.password.segment,
      ip: key32(),
      token,
    })
    const session = await sessionUser(app, token)
    const everything = JSON.stringify([user.result, start, finish, session])
    expect(everything).not.toContain(user.password.segment)
    expect(everything).not.toContain('MADE-UP-SECRET')
    expect(everything).not.toContain(token.toString('hex'))
    expect(everything).not.toContain(token.toString('base64'))
    expect(Object.keys(session[0] ?? {})).toEqual([
      'user_id',
      'email',
      'display_name',
      'locale',
      'expires_at',
    ])
  })
})

describe('signatures leave lifetimes and limits to the database (group 8)', () => {
  it('each function has exactly the documented arguments', async () => {
    const r = await owner.query<{ proname: string; args: string }>(
      `select proname, pg_get_function_identity_arguments(oid) as args from pg_proc
        where pronamespace = 'public'::regnamespace and proname = any($1::text[])`,
      [Object.keys(AUTH_FUNCTIONS)],
    )
    expect(Object.fromEntries(r.rows.map((row) => [row.proname, row.args]))).toEqual(AUTH_FUNCTIONS)
    for (const row of r.rows) {
      expect(row.args).not.toMatch(/expire|lifetime|limit|window|interval|timestamptz/)
      // Counter keys tied to the address are derived inside; the caller cannot choose them.
      expect(row.args).not.toMatch(/pair|email_key|throttle/)
    }
  })

  it('auth_login_start and auth_register_start are STABLE (they cannot write); the others are VOLATILE', async () => {
    const r = await owner.query<{ proname: string; provolatile: string }>(
      `select proname, provolatile from pg_proc
        where pronamespace = 'public'::regnamespace and proname = any($1::text[])
        order by proname`,
      [Object.keys(AUTH_FUNCTIONS)],
    )
    expect(Object.fromEntries(r.rows.map((row) => [row.proname, row.provolatile]))).toEqual({
      auth_login_finish: 'v',
      auth_login_start: 's',
      auth_register: 'v',
      auth_register_start: 's',
      auth_session_revoke: 'v',
      auth_session_user: 'v',
    })
  })
})

describe('rule 4 on the new tables (group 9)', () => {
  it('no function of the schema deletes or truncates, and mfa_secret is never read', async () => {
    const r = await owner.query<{ proname: string }>(
      `select proname from pg_proc
        where pronamespace = 'public'::regnamespace
          and (prosrc ~* '\\m(delete|truncate)\\M' or prosrc ~* 'mfa_secret')
          and proname like 'auth\\_%'`,
    )
    expect(r.rows).toEqual([])
  })

  it('the owner-run functions never remove a row: counts only grow across a full flow', async () => {
    const before = await owner.query<{ s: number; t: number }>(
      'select (select count(*)::int from app_session) as s, (select count(*)::int from auth_throttle) as t',
    )
    const user = await register(app)
    await app.query('select auth_session_revoke($1)', [user.token])
    await loginFinish(app, { email: user.email, segment: 'x', ip: key32() })
    const after = await owner.query<{ s: number; t: number }>(
      'select (select count(*)::int from app_session) as s, (select count(*)::int from auth_throttle) as t',
    )
    expect(after.rows[0]?.s).toBe((before.rows[0]?.s ?? 0) + 1)
    // Counters: register, login_pair, login_email, login_ip.
    expect(after.rows[0]?.t).toBe((before.rows[0]?.t ?? 0) + 4)
  })
})
