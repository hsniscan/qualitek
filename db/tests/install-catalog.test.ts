// The guarantees of 0009_package_install.sql that do not depend on a flow (decision 0012 §5, §6):
// the four functions (one of 0018) and two private routines in the catalog, shadowing by temporary
// objects, the trigger's settings, and the table classes behind "may this installation be undone"
// with the foreign keys and indexes they rest on. Each class check is proven by breaking the schema
// inside a transaction that is rolled back.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { newAccount, newProject, newUserWithSession } from './helpers/accounts.ts'
import {
  APP_OBJECT_ALLOWLIST,
  appObjectExposureProblems,
  routineProblems,
} from './helpers/exposure.ts'
import {
  INSTALL_FUNCTIONS,
  INSTALL_HELPERS,
  install,
  installLock,
  members,
  revert,
  role,
} from './helpers/install.ts'
import { INSTALL_CLASSES, installClassProblems } from './helpers/install-classes.ts'
import { createScratchDatabase, inSession, teardown, withClient } from '../src/testing/scratch.ts'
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

async function routines(names: readonly string[]): Promise<readonly RoutineFacts[]> {
  const r = await owner.query<RoutineFacts>(
    `select proname as name, pg_get_function_identity_arguments(oid) as args,
            prosecdef as definer, proconfig as config, provolatile as volatility,
            array(select n from unnest(proargnames, proargmodes) as a(n, m)
                   where m in ('o', 't', 'b')) as outputs,
            has_function_privilege($2, oid, 'EXECUTE') as app,
            has_function_privilege('public', oid, 'EXECUTE') as pub
       from pg_proc where pronamespace = 'public'::regnamespace and proname = any($1::text[])
      order by proname`,
    [names, appUser],
  )
  return r.rows
}

const shared = { config: ['search_path=""'], volatility: 'v', pub: false }

describe('the routines of 0009 and 0018 in the catalog', () => {
  it('the four functions: SECURITY DEFINER, VOLATILE, allowlisted, documented results', async () => {
    const outputs: Readonly<Record<string, readonly string[]>> = {
      app_install_set_definition: ['outcome'],
      app_project_install_lock: ['outcome', 'name', 'status', 'current_definition_id'],
      app_project_install_roles: ['outcome', 'role_keys'],
      app_project_uninstall_roles: ['outcome', 'roles_cleared'],
    }
    expect(await routines(Object.keys(INSTALL_FUNCTIONS))).toEqual(
      Object.entries(INSTALL_FUNCTIONS).map(([name, args]) => ({
        ...shared,
        name,
        args,
        definer: true,
        app: true,
        outputs: outputs[name],
      })),
    )
    for (const [name, args] of Object.entries(INSTALL_FUNCTIONS)) {
      expect(APP_OBJECT_ALLOWLIST[`${name}(${args})`], name).toBeTruthy()
      // No user id and no role id: the user comes from the session, the roles from the document.
      expect(args).not.toMatch(/user|role/)
    }
    expect(await appObjectExposureProblems(owner, appUser)).toEqual([])
  })

  it('the helper and the trigger function: not SECURITY DEFINER, closed to the application', async () => {
    const facts = await routines(Object.keys(INSTALL_HELPERS))
    expect(facts).toMatchObject(
      Object.entries(INSTALL_HELPERS).map(([name, args]) => ({
        ...shared,
        name,
        args,
        definer: false,
        app: false,
      })),
    )
    expect(await routineProblems(owner, appUser)).toEqual([])
  })

  it('the trigger: BEFORE INSERT, row by row, ENABLE ALWAYS', async () => {
    const r = await owner.query<{ def: string; enabled: string }>(
      `select pg_get_triggerdef(oid) as def, tgenabled as enabled from pg_trigger
        where tgrelid = 'definition_patch'::regclass and tgname = 'definition_patch_install_rules'`,
    )
    expect(r.rows).toEqual([
      {
        def:
          'CREATE TRIGGER definition_patch_install_rules BEFORE INSERT ON public.definition_patch ' +
          'FOR EACH ROW EXECUTE FUNCTION definition_patch_install_rules()',
        enabled: 'A',
      },
    ])
  })

  it("the caller's temporary tables and types change no result", async () => {
    const user = await newUserWithSession(app)
    const stranger = await newUserWithSession(app)
    const accountId = await newAccount(app, user)
    const at = { accountId, projectId: await newProject(app, user, accountId) }
    await withClient(db.app, async (hijacker) => {
      // Planted: the stranger owns the account, a session for nobody, and types of the same names.
      await hijacker.query(
        `create temp table account (id uuid, status text);
         create temp table account_member (account_id uuid, user_id uuid, account_role text);
         create temp table app_session (user_id uuid, token_hash bytea, revoked_at timestamptz,
                                        expires_at timestamptz, last_seen_at timestamptz)`,
      )
      await hijacker.query('insert into pg_temp.account values ($1, $2)', [accountId, 'closed'])
      await hijacker.query('insert into pg_temp.account_member values ($1, $2, $3)', [
        accountId,
        stranger.id,
        'owner',
      ])
      const planted = Buffer.alloc(32, 7)
      await hijacker.query(
        `insert into pg_temp.app_session values ($1, $2, null, now() + interval '1 day', now())`,
        [user.id, planted],
      )
      for (const type of ['text', 'uuid', 'bytea', 'bool', 'int4', 'jsonb', 'timestamptz']) {
        await hijacker.query(`create temp table ${type} (x int)`)
      }
      const ask = async (token: Buffer): Promise<string> =>
        (await installLock(hijacker, token, at.projectId)).outcome
      expect(await ask(stranger.token)).toBe('not_found')
      expect(await ask(planted)).toBe('not_authenticated')
      expect(await ask(user.token)).toBe('locked')
      // The whole flow, trigger included, with those objects in place.
      const rows = await install(hijacker, user, at, { roles: { boss: role() } })
      expect(rows.roleKeys).toEqual(['boss'])
      expect(await revert(hijacker, user, at, rows)).toMatchObject({ outcome: 'cleared' })
      expect((await members(owner, at.projectId)).map((m) => m.role_keys)).toEqual([[]])
    })
  })
})

describe('table classes of the revert guard, against the catalog (decision 0012 §5)', () => {
  /** Changes the schema in a transaction, collects the problems, rolls back. */
  async function problemsAfter(ddl: string): Promise<readonly string[]> {
    await owner.query('begin')
    try {
      await owner.query(ddl)
      return await installClassProblems(owner)
    } finally {
      await owner.query('rollback')
    }
  }

  it('every project table is in exactly one class, bound to its parent or indexed', async () => {
    expect(await installClassProblems(owner)).toEqual([])
  })

  it.each([
    [
      'a new project table without a class',
      'create table probe_new (account_id uuid not null, project_id uuid not null)',
      ['probe_new'],
    ],
    ['a class without a table', 'drop table step_point', ['step_point']],
    [
      'a dependent table whose parent column became nullable',
      'alter table record_row alter column record_id drop not null',
      ['record_row'],
    ],
    [
      'a dependent table whose foreign key is gone',
      'alter table state_history drop constraint state_history_record_id_project_id_fkey',
      ['state_history'],
    ],
    [
      'a dependent table whose foreign key lost the project',
      `alter table step_point drop constraint step_point_step_instance_id_project_id_fkey;
       alter table step_point add foreign key (step_instance_id) references step_instance (id)`,
      ['step_point'],
    ],
    [
      'a dependent table whose foreign key is not enforced',
      `alter table record_change drop constraint record_change_record_id_project_id_fkey;
       alter table record_change add foreign key (record_id, project_id)
         references record (id, project_id) not enforced`,
      ['record_change'],
    ],
    ['invitation without its index', 'drop index invitation_project_idx', ['invitation']],
    ['operation without its index', 'drop index operation_project_idx', ['operation']],
    [
      'definition_patch with a partial index only',
      `drop index definition_patch_project_idx;
       create index on definition_patch (project_id) where status = 'applied'`,
      ['definition_patch'],
    ],
  ])('catches %s', async (_label, ddl, tables) => {
    const problems = await problemsAfter(ddl)
    expect(problems.map((p) => p.split(':')[0])).toEqual(tables)
  })

  it('catches a dependent table whose chain does not end in a root', async () => {
    const loop = await installClassProblems(owner, {
      ...INSTALL_CLASSES,
      record: { kind: 'written' },
    })
    // Every table under record, at any depth; the parts of an upload stand under the upload.
    expect(loop.map((p) => p.split(':')[0]).toSorted()).toEqual(
      Object.entries(INSTALL_CLASSES)
        .filter(([, c]) => c.kind === 'dependent' && c.parent !== 'import_run')
        .map(([table]) => table)
        .toSorted(),
    )
  })

  it('the query on each root and written table can use an index, as the application role', async () => {
    const user = await newUserWithSession(app)
    const accountId = await newAccount(app, user)
    const projectId = await newProject(app, user, accountId)
    const queried = Object.entries(INSTALL_CLASSES).filter(([, { kind }]) =>
      ['root', 'written'].includes(kind),
    )
    expect(queried).toHaveLength(10)
    await inSession(app, { accountId, projectId }, async () => {
      // With sequential scans discouraged the planner takes one only when no index fits. Real
      // sizes and the planner's own choice are measured in the API tests (3c-3).
      await app.query('set local enable_seqscan = off')
      for (const [table] of queried) {
        const plan = await app.query<{ 'QUERY PLAN': string }>(
          `explain select exists (select 1 from ${table} where project_id = '${projectId}')`,
        )
        const text = plan.rows.map((r) => r['QUERY PLAN']).join('\n')
        expect(text, table).not.toMatch(/Seq Scan/)
        expect(text, table).toMatch(/Index Cond: \(?\(?project_id = /)
      }
    })
  })
})
