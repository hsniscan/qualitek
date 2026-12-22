// What 0011_account_membership.sql promises whatever the flow (decision 0013 §8, §9): the routines
// and triggers in the catalog, the new columns and their checks, the values rows that existed
// before the migration get, and that temporary objects of the caller change no result.
import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addProjectMember, newUserWithSession } from './helpers/accounts.ts'
import {
  APP_OBJECT_ALLOWLIST,
  appObjectExposureProblems,
  routineProblems,
} from './helpers/exposure.ts'
import {
  MEMBERSHIP_FUNCTIONS,
  MEMBERSHIP_HELPERS,
  accountEvents,
  addSecondOwner,
  newFirm,
  ownerAdd,
  ownerRemove,
  storedEvents,
} from './helpers/membership.ts'
import { DEFAULT_MIGRATIONS_DIR } from '../src/migrator.ts'
import { migrate } from './helpers/shared-roles.ts'
import {
  PG,
  attempt,
  createEmptyScratchDatabase,
  createScratchDatabase,
  teardown,
  withClient,
} from '../src/testing/scratch.ts'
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

interface RoutineFacts {
  readonly name: string
  readonly args: string
  readonly definer: boolean
  readonly config: string[]
  readonly volatility: string
  readonly outputs: string[]
  readonly app: boolean
  readonly pub: boolean
}

async function routines(
  names: readonly string[],
): Promise<Readonly<Record<string, Omit<RoutineFacts, 'name'>>>> {
  const r = await owner.query<RoutineFacts>(
    `select proname as name, pg_get_function_identity_arguments(oid) as args,
            prosecdef as definer, proconfig as config, provolatile as volatility,
            array(select n from unnest(proargnames, proargmodes) as a(n, m)
                   where m in ('o', 't', 'b')) as outputs,
            has_function_privilege($2, oid, 'EXECUTE') as app,
            has_function_privilege('public', oid, 'EXECUTE') as pub
       from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1::text[])`,
    [names, appUser],
  )
  return Object.fromEntries(r.rows.map(({ name, ...facts }) => [name, facts]))
}

describe('the routines of 0011 in the catalog', () => {
  const shared = { config: ['search_path=""'], pub: false }

  it('the three functions: SECURITY DEFINER, allowlisted, documented results, no e-mail', async () => {
    const own = { ...shared, definer: true, app: true }
    const outputs = [
      'event_id',
      'action',
      'created_at',
      'user_id',
      'user_name',
      'actor_id',
      'actor_name',
    ]
    const args = MEMBERSHIP_FUNCTIONS
    expect(await routines(Object.keys(args))).toEqual({
      app_account_owner_add: {
        ...own,
        args: args['app_account_owner_add'],
        volatility: 'v',
        outputs: ['outcome'],
      },
      app_account_owner_remove: {
        ...own,
        args: args['app_account_owner_remove'],
        volatility: 'v',
        outputs: ['outcome'],
      },
      app_account_events: {
        ...own,
        args: args['app_account_events'],
        volatility: 's',
        outputs,
      },
    })
    for (const [name, a] of Object.entries(args)) {
      expect(APP_OBJECT_ALLOWLIST[`${name}(${a})`], name).toBeTruthy()
    }
    expect(await appObjectExposureProblems(owner, appUser)).toEqual([])
  })

  it('the helpers and trigger functions: not SECURITY DEFINER, closed to the application', async () => {
    const volatility: Readonly<Record<string, string>> = { app_is_account_owner: 's' }
    expect(await routines(Object.keys(MEMBERSHIP_HELPERS))).toMatchObject(
      Object.fromEntries(
        Object.entries(MEMBERSHIP_HELPERS).map(([name, args]) => [
          name,
          { ...shared, args, definer: false, app: false, volatility: volatility[name] ?? 'v' },
        ]),
      ),
    )
    expect(await routineProblems(owner, appUser)).toEqual([])
  })

  it('the four triggers, all ENABLE ALWAYS', async () => {
    const r = await owner.query<{ def: string; enabled: string }>(
      `select pg_get_triggerdef(oid) as def, tgenabled as enabled from pg_trigger
        where tgrelid in ('account_member'::regclass, 'account_member_event'::regclass)
          and not tgisinternal order by tgname`,
    )
    const append = 'EXECUTE FUNCTION account_member_event_append_only()'
    const lastOwner = 'EXECUTE FUNCTION account_member_last_owner()'
    expect(r.rows).toEqual(
      [
        `CREATE TRIGGER account_member_event_no_truncate BEFORE TRUNCATE ON public.account_member_event FOR EACH STATEMENT ${append}`,
        `CREATE TRIGGER account_member_event_no_update_delete BEFORE DELETE OR UPDATE ON public.account_member_event FOR EACH ROW ${append}`,
        `CREATE TRIGGER account_member_last_owner AFTER DELETE OR UPDATE ON public.account_member FOR EACH ROW ${lastOwner}`,
        `CREATE TRIGGER account_member_no_truncate BEFORE TRUNCATE ON public.account_member FOR EACH STATEMENT ${lastOwner}`,
      ].map((def) => ({ def, enabled: 'A' })),
    )
  })

  it("the caller's temporary tables and types change no result", async () => {
    const at = await newFirm(app)
    const second = await addSecondOwner(app, owner, at.accountId)
    const person = await newUserWithSession(app)
    await addProjectMember(owner, at.projectId, person.id)
    const stranger = await newUserWithSession(app)
    await withClient(db.app, async (hijacker) => {
      // Planted: the account is closed, the stranger owns it, works in it and has an event, and
      // a session for the owner under a known token.
      await hijacker.query(
        `create temp table account (id uuid, status text);
         create temp table account_member (id uuid, account_id uuid, user_id uuid, account_role text,
           active boolean default true, ended_at timestamptz, ended_by uuid, created_by uuid,
           unique (account_id, user_id));
         create temp table project_member (account_id uuid, project_id uuid, user_id uuid,
           active boolean);
         create temp table account_member_event (id uuid, seq bigint, account_id uuid, user_id uuid,
           action text, created_at timestamptz default now(), created_by uuid);
         create temp table app_user (id uuid, display_name text);
         create temp table app_session (user_id uuid, token_hash bytea, revoked_at timestamptz,
           expires_at timestamptz, last_seen_at timestamptz)`,
      )
      const planted = Buffer.alloc(32, 7)
      const values = [at.accountId, stranger.id]
      await hijacker.query(`insert into pg_temp.account values ($1, 'closed')`, [at.accountId])
      await hijacker.query(
        `insert into pg_temp.account_member (account_id, user_id, account_role)
         values ($1, $2, 'owner')`,
        values,
      )
      await hijacker.query('insert into pg_temp.project_member values ($1, $1, $2, true)', values)
      await hijacker.query(
        `insert into pg_temp.account_member_event (account_id, user_id, action, created_by)
         values ($1, $2, 'owner_added', $2)`,
        values,
      )
      await hijacker.query(
        `insert into pg_temp.app_session values ($1, $2, null, now() + interval '1 day', now())`,
        [at.boss.id, planted],
      )
      for (const type of ['text', 'uuid', 'bytea', 'bool', 'int4', 'timestamptz', 'interval']) {
        await hijacker.query(`create temp table ${type} (x int)`)
      }

      const { accountId } = at
      expect((await ownerAdd(hijacker, stranger.token, accountId, stranger.id)).outcome).toBe(
        'not_found',
      )
      expect((await ownerRemove(hijacker, planted, accountId, second.id)).outcome).toBe(
        'not_authenticated',
      )
      expect(await accountEvents(hijacker, stranger.token, accountId)).toEqual([])
      // The owner's calls work on the real tables, the last-owner trigger included.
      const boss = at.boss.token
      expect((await ownerAdd(hijacker, boss, accountId, stranger.id)).outcome).toBe(
        'person_not_found',
      )
      expect((await ownerAdd(hijacker, boss, accountId, person.id)).outcome).toBe('added')
      expect((await ownerRemove(hijacker, boss, accountId, second.id)).outcome).toBe('removed')
      expect((await ownerRemove(hijacker, boss, accountId, person.id)).outcome).toBe('removed')
      expect((await ownerRemove(hijacker, boss, accountId, at.boss.id)).outcome).toBe('last_owner')
      expect(await accountEvents(hijacker, boss, accountId)).toHaveLength(3)
    })
    expect(await storedEvents(owner, at.accountId)).toHaveLength(3)
  })
})

describe('the new columns', () => {
  it('active, ended_at and ended_by only fit together', async () => {
    const at = await newFirm(app)
    const second = await addSecondOwner(app, owner, at.accountId)
    await owner.query('begin')
    try {
      for (const set of [
        'active = false',
        'active = false, ended_at = now()',
        `active = false, ended_by = user_id`,
        'ended_at = now(), ended_by = user_id',
        'ended_by = user_id',
      ]) {
        const sql = `update account_member set ${set} where account_id = $1 and user_id = $2`
        expect(await attempt(owner, sql, [at.accountId, second.id]), set).toMatchObject({
          ok: false,
          code: PG.checkViolation,
        })
      }
    } finally {
      await owner.query('rollback')
    }
  })

  it('a new project member is active from the moment the row is written', async () => {
    const at = await newFirm(app)
    const r = await owner.query(
      `select activated_at = created_at as same from project_member where project_id = $1`,
      [at.projectId],
    )
    expect(r.rows).toEqual([{ same: true }])
  })

  it('rows from before the migration: accounts keep active members, projects their dates', async () => {
    const NAME = '0011_account_membership.sql'
    const dir = await mkdtemp(join(tmpdir(), 'qualitek-migrations-'))
    const old = await createEmptyScratchDatabase()
    try {
      const names = (await readdir(DEFAULT_MIGRATIONS_DIR)).filter((n) => /^\d{4}_.*\.sql$/.test(n))
      expect(names).toContain(NAME)
      for (const name of names.filter((n) => n < NAME)) {
        await copyFile(join(DEFAULT_MIGRATIONS_DIR, name), join(dir, name))
      }
      const run = (): ReturnType<typeof migrate> =>
        migrate({ owner: old.ownerConfig, app: old.settings.app, migrationsDir: dir })
      await run()
      await withClient(old.owner, async (o) => {
        const at = await withClient(old.app, newFirm)
        await o.query(
          `update project_member set created_at = timestamptz '2026-01-02 03:04Z',
                                     active = false where project_id = $1`,
          [at.projectId],
        )
        await copyFile(join(DEFAULT_MIGRATIONS_DIR, NAME), join(dir, NAME))
        await run()
        const members = await o.query(
          'select user_id, account_role, active, ended_at, ended_by from account_member',
        )
        expect(members.rows).toEqual([
          {
            user_id: at.boss.id,
            account_role: 'owner',
            active: true,
            ended_at: null,
            ended_by: null,
          },
        ])
        const inProject = await o.query('select active, activated_at from project_member')
        expect(inProject.rows).toEqual([
          { active: false, activated_at: new Date('2026-01-02T03:04:00Z') },
        ])
      })
    } finally {
      await old.drop()
      await rm(dir, { recursive: true, force: true })
    }
  })
})
