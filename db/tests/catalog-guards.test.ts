// Catalog guards beyond tables (M4, L2). The isolation check only reads ordinary tables; these two
// checks close the other doors: no view, materialized view, foreign table, sequence or function
// the application role can use unless it is allowlisted with a reason (a view or a SECURITY
// DEFINER function owned by the owner would bypass row level security), and every foreign key
// between scoped tables carries the project (or account) on both sides. Each guard is proven by
// creating the offending object inside a transaction that is rolled back.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  APP_OBJECT_ALLOWLIST,
  FOREIGN_KEY_EXCEPTIONS,
  appObjectExposureProblems,
  foreignKeyScopeProblems,
} from './helpers/exposure.ts'
import { ACCOUNT_FUNCTIONS, LABEL_FUNCTION } from './helpers/accounts.ts'
import { AUTH_FUNCTIONS } from './helpers/auth.ts'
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
import { VIEW_FUNCTIONS } from './helpers/view-preference.ts'
import { TEMPLATE_FUNCTIONS } from './helpers/templates.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let appUser: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  appUser = db.settings.app.user
})

afterAll(() => teardown([owner], db))

/** Runs ddl in a transaction, returns check(owner), rolls everything back. */
async function withProbe<T>(ddl: string, check: () => Promise<T>): Promise<T> {
  await owner.query('begin')
  try {
    await owner.query(ddl)
    return await check()
  } finally {
    await owner.query('rollback')
  }
}

const exposure = (): Promise<readonly string[]> => appObjectExposureProblems(owner, appUser)

describe('objects other than tables the application role could use (M4)', () => {
  it('the allowlist holds the six login functions, the five of 0008, the three of 0009, the one of 0018, the three of 0012, the four of 0014, the three of 0020, the one of 0023, the one of 0025, the three of 0026, the two of 0029, the two of 0031, the one of 0038, the one of 0040, the one of 0041, the six of 0042, the two of 0043, the three of 0046, the one of 0047 and the label rule; nothing else is exposed', async () => {
    expect(Object.keys(APP_OBJECT_ALLOWLIST).toSorted()).toEqual(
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
    expect(await exposure()).toEqual([])
  })

  it('no other function created by the migrations is executable by the application or PUBLIC', async () => {
    const r = await owner.query<{ proname: string; acl: string | null }>(
      `select p.proname, p.proacl::text as acl from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
          and not (p.proname = any($1::text[]))
        order by p.proname`,
      [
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
          .flatMap((functions) => Object.keys(functions))
          .concat('qualitek_label_ok'),
      ],
    )
    expect(r.rows.length).toBeGreaterThanOrEqual(4)
    for (const row of r.rows) {
      const executable = await owner.query<{ app: boolean; pub: boolean }>(
        `select has_function_privilege($1, p.oid, 'EXECUTE') as app,
                has_function_privilege('public', p.oid, 'EXECUTE') as pub
           from pg_proc p where p.proname = $2 and p.pronamespace = 'public'::regnamespace`,
        [appUser, row.proname],
      )
      expect(executable.rows, row.proname).toEqual([{ app: false, pub: false }])
    }
  })

  it('a function the owner creates later gets no PUBLIC execute (default privileges)', async () => {
    const acl = await withProbe(
      'create function guard_later() returns int language sql as $$ select 1 $$',
      async () => {
        const r = await owner.query<{ pub: boolean; app: boolean }>(
          `select has_function_privilege('public', 'guard_later()'::regprocedure, 'EXECUTE') as pub,
                  has_function_privilege($1, 'guard_later()'::regprocedure, 'EXECUTE') as app`,
          [appUser],
        )
        return r.rows[0]
      },
    )
    expect(acl).toEqual({ pub: false, app: false })
  })

  it('catches a view over a project table granted to the group', async () => {
    const problems = await withProbe(
      `create view guard_view as select id, data from record;
       grant select on guard_view to qualitek_app_access`,
      exposure,
    )
    expect(problems).toEqual([expect.stringMatching(/^guard_view: .*view/)])
  })

  it('catches a view over app_user granted to PUBLIC, in another schema', async () => {
    const problems = await withProbe(
      `create schema guard_schema;
       create view guard_schema.guard_users as select id, password_hash from app_user;
       grant select on guard_schema.guard_users to public`,
      exposure,
    )
    expect(problems).toEqual([expect.stringMatching(/^guard_schema\.guard_users: /)])
  })

  it('catches a materialized view and a column-level grant on a view', async () => {
    const problems = await withProbe(
      `create materialized view guard_matview as select id from record;
       grant select on guard_matview to qualitek_app_access;
       create view guard_view as select id from party;
       grant select (id) on guard_view to qualitek_app_access`,
      exposure,
    )
    expect(problems).toEqual([
      expect.stringMatching(/^guard_matview: .*materialized view/),
      expect.stringMatching(/^guard_view: .*view/),
    ])
  })

  it('catches a SECURITY DEFINER function executable through PUBLIC', async () => {
    const problems = await withProbe(
      `create function guard_definer() returns bigint language sql security definer
         as $$ select count(*) from record $$;
       grant execute on function guard_definer() to public`,
      exposure,
    )
    expect(problems).toEqual([expect.stringMatching(/^guard_definer\(\): .*function/)])
  })

  it('catches a procedure executable by the group', async () => {
    const problems = await withProbe(
      `create procedure guard_proc() language sql as $$ select 1 $$;
       grant execute on procedure guard_proc() to qualitek_app_access`,
      exposure,
    )
    expect(problems).toEqual([expect.stringMatching(/^guard_proc\(\): /)])
  })

  it('catches a sequence the application role can use', async () => {
    const problems = await withProbe(
      `create sequence guard_seq; grant usage on sequence guard_seq to qualitek_app_access`,
      exposure,
    )
    expect(problems).toEqual([expect.stringMatching(/^guard_seq: .*sequence/)])
  })

  it('catches a foreign table (FDW without handler; needs a superuser owner)', async () => {
    const problems = await withProbe(
      `create foreign data wrapper guard_fdw;
       create server guard_server foreign data wrapper guard_fdw;
       create foreign table guard_foreign (id int) server guard_server;
       grant select on guard_foreign to qualitek_app_access`,
      exposure,
    )
    expect(problems).toEqual([expect.stringMatching(/^guard_foreign: .*foreign table/)])
  })

  it('an allowlisted object with a reason passes', async () => {
    const problems = await withProbe(
      `create view guard_view as select 1 as one;
       grant select on guard_view to qualitek_app_access`,
      () =>
        appObjectExposureProblems(owner, appUser, {
          ...APP_OBJECT_ALLOWLIST,
          guard_view: 'test: a constant',
        }),
    )
    expect(problems).toEqual([])
  })
})

describe('foreign keys between scoped tables carry the scope (L2)', () => {
  it('every foreign key of the migrated schema passes; exceptions are named with reasons', async () => {
    expect(Object.keys(FOREIGN_KEY_EXCEPTIONS)).toEqual(['app_user'])
    expect(await foreignKeyScopeProblems(owner)).toEqual([])
  })

  it('catches plain foreign keys that leave project_id out', async () => {
    const problems = await withProbe(
      `alter table step_point add constraint guard_plain_step
         foreign key (step_instance_id) references step_instance (id);
       alter table record add constraint guard_plain_party
         foreign key (party_id) references party (id)`,
      () => foreignKeyScopeProblems(owner),
    )
    expect(problems).toEqual([
      expect.stringMatching(/^record\.guard_plain_party: .*project_id/),
      expect.stringMatching(/^step_point\.guard_plain_step: .*project_id/),
    ])
  })

  it('catches a foreign key to project that leaves account_id out', async () => {
    const problems = await withProbe(
      `alter table party add constraint guard_plain_project
         foreign key (project_id) references project (id)`,
      () => foreignKeyScopeProblems(owner),
    )
    expect(problems).toEqual([expect.stringMatching(/^party\.guard_plain_project: .*account_id/)])
  })

  it('catches a foreign key whose project columns are crossed with another column', async () => {
    const problems = await withProbe(
      `alter table record_row add constraint guard_crossed
         foreign key (record_id, account_id) references record (id, project_id)`,
      () => foreignKeyScopeProblems(owner),
    )
    expect(problems).toEqual([expect.stringMatching(/^record_row\.guard_crossed: .*project_id/)])
  })
})
