// Acceptance 1: "Yalıtım testi şemadaki tabloları kendisi listeler ve her biri için sınar: iki hesap,
// iki proje; B oturumu A'nın satırını okuyamaz, yazamaz, sayamaz. Kuralı olmayan bir tablo testi
// düşürür." Three tenants: A and B in different accounts, C a second project in A's account.
import { randomBytes } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  EXEMPT_TABLES,
  ISOLATION_PREDICATE,
  exemptExposureProblems,
  expectedIsolationExpression,
  isolationProblems,
  listProjectTables,
  listTables,
} from './helpers/catalog.ts'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'
import { FACTORIES, buildRow, insertStatement, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let a: Tenant
let b: Tenant
let c: Tenant
let projectTables: readonly string[]

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  a = await seedTenant(owner)
  b = await seedTenant(owner)
  c = await seedTenant(owner, a)
  projectTables = await listProjectTables(owner)
})

afterAll(() => teardown([app, owner], db))

const sessionOf = (t: Tenant): { accountId: string; projectId: string } => ({
  accountId: t.accountId,
  projectId: t.projectId,
})

async function ownerCount(table: string, projectId: string): Promise<number> {
  const result = await owner.query<{ n: number }>(
    `select count(*)::int as n from ${owner.escapeIdentifier(table)} where project_id = $1`,
    [projectId],
  )
  return result.rows[0]?.n ?? -1
}

describe('catalog check (A1: the test lists the tables itself)', () => {
  it('finds the project-scoped tables in the catalog, not in a hand-written list', async () => {
    const all = await listTables(owner)
    expect(projectTables.length).toBeGreaterThanOrEqual(15)
    expect(all.length).toBe(projectTables.length + Object.keys(EXEMPT_TABLES).length)
    expect(all).not.toContain('schema_migration')
  })

  it('every table is exempt by name or carries ids, forced RLS and a USING + WITH CHECK policy', async () => {
    expect(await isolationProblems(owner)).toEqual([])
  })

  it('the policies are compared as deparsed text with the predicate written in the test', async () => {
    const expected = await expectedIsolationExpression(owner)
    expect(expected).toMatch(/project_id = /)
    expect(expected).toMatch(/account_id = /)
  })

  it('every exempt table has RLS or grants the application role nothing', async () => {
    expect(await exemptExposureProblems(owner, db.settings.app.user)).toEqual([])
  })

  it('every project-scoped table has a row factory (a new table must be added to the test)', () => {
    expect(projectTables.filter((t) => !(t in FACTORIES))).toEqual([])
  })

  describe('a table without a rule fails the check', () => {
    // Created inside a transaction that is rolled back: the guard is proven, nothing remains.
    async function problemsWith(ddl: string, exempt = EXEMPT_TABLES): Promise<readonly string[]> {
      await owner.query('begin')
      try {
        await owner.query(ddl)
        return await isolationProblems(owner, exempt)
      } finally {
        await owner.query('rollback')
      }
    }

    it('project_id and account_id but no row level security and no policy', async () => {
      const problems = await problemsWith(
        'create table guard_probe (id uuid primary key, account_id uuid not null, project_id uuid not null)',
      )
      expect(problems).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^guard_probe: .*RLS not enabled/),
          expect.stringMatching(/^guard_probe: .*RLS not forced/),
          expect.stringMatching(/^guard_probe: .*no isolation policy/),
        ]),
      )
    })

    it('RLS enabled and forced but the policy has no WITH CHECK', async () => {
      const problems = await problemsWith(`
        create table guard_probe (id uuid primary key, account_id uuid not null, project_id uuid not null);
        alter table guard_probe enable row level security;
        alter table guard_probe force row level security;
        create policy read_only on guard_probe for select
          using (project_id = nullif(current_setting('app.project_id', true), '')::uuid
             and account_id = nullif(current_setting('app.account_id', true), '')::uuid);`)
      expect(problems).toEqual([expect.stringMatching(/^guard_probe: .*no isolation policy/)])
    })

    const columns = 'id uuid primary key, account_id uuid not null, project_id uuid not null'
    const forced = (table: string): string =>
      `alter table ${table} enable row level security; alter table ${table} force row level security;`

    it('a policy that checks the account but ignores the project (reviewer mutation)', async () => {
      const problems = await problemsWith(`
        create table guard_probe (${columns}); ${forced('guard_probe')}
        create policy project_isolation on guard_probe
          using (nullif(current_setting('app.project_id', true), '') is not null
             and account_id = nullif(current_setting('app.account_id', true), '')::uuid)
          with check (nullif(current_setting('app.project_id', true), '') is not null
             and account_id = nullif(current_setting('app.account_id', true), '')::uuid);`)
      expect(problems).toEqual([expect.stringMatching(/^guard_probe: .*no isolation policy/)])
    })

    it('the right policy plus a second permissive one', async () => {
      const problems = await problemsWith(`
        create table guard_probe (${columns}); ${forced('guard_probe')}
        create policy project_isolation on guard_probe
          using (${ISOLATION_PREDICATE}) with check (${ISOLATION_PREDICATE});
        create policy everything on guard_probe using (true) with check (true);`)
      expect(problems).toEqual([expect.stringMatching(/^guard_probe: .*extra policies/)])
    })

    it('the exact policy written TO a specific role, not to all roles (L2)', async () => {
      const role = `guard_role_${randomBytes(5).toString('hex')}`
      // Created in the probe transaction: the rollback removes the role with the table.
      const problems = await problemsWith(`
        create role ${role} nologin;
        create table guard_probe (${columns}); ${forced('guard_probe')}
        create policy project_isolation on guard_probe to ${role}
          using (${ISOLATION_PREDICATE}) with check (${ISOLATION_PREDICATE});`)
      expect(problems).toEqual([expect.stringMatching(/^guard_probe: .*no isolation policy/)])
      const left = await owner.query('select 1 from pg_roles where rolname = $1', [role])
      expect(left.rowCount).toBe(0)
    })

    it('the exact policy, spelled differently, passes', async () => {
      const problems = await problemsWith(`
        create table guard_probe (${columns}); ${forced('guard_probe')}
        create policy project_isolation on guard_probe
          using ((project_id = (NULLIF(current_setting('app.project_id'::text, true), ''::text))::uuid)
                 AND (account_id = (NULLIF(current_setting('app.account_id'::text, true), ''::text))::uuid))
          with check (${ISOLATION_PREDICATE});`)
      expect(problems).toEqual([])
    })

    it('a table in a schema other than public is listed and checked', async () => {
      const problems = await problemsWith(
        `create schema guard_schema; create table guard_schema.guard_probe (id uuid primary key);`,
      )
      expect(problems).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^guard_schema\.guard_probe: .*no project_id NOT NULL/),
          expect.stringMatching(/^guard_schema\.guard_probe: .*RLS not enabled/),
        ]),
      )
    })

    it('an exempt table without RLS that grants the application role something', async () => {
      await owner.query('begin')
      try {
        await owner.query(
          'create table guard_probe (id uuid); grant select (id) on guard_probe to qualitek_app_access',
        )
        const problems = await exemptExposureProblems(owner, db.settings.app.user, {
          ...EXEMPT_TABLES,
          guard_probe: 'test',
        })
        expect(problems).toEqual([expect.stringMatching(/^guard_probe: .*grants the application/)])
      } finally {
        await owner.query('rollback')
      }
    })

    it('a table with no project_id that is not on the exemption list', async () => {
      const problems = await problemsWith('create table guard_probe (id uuid primary key)')
      expect(problems).toEqual(
        expect.arrayContaining([expect.stringMatching(/^guard_probe: .*no project_id NOT NULL/)]),
      )
    })

    it('an exempt table that has a project_id column', async () => {
      const problems = await problemsWith('create table guard_probe (id uuid, project_id uuid)', {
        ...EXEMPT_TABLES,
        guard_probe: 'test',
      })
      expect(problems).toEqual([
        expect.stringMatching(/^guard_probe: .*exempt table has project_id/),
      ])
    })

    it('an exemption that names a table that does not exist', async () => {
      const problems = await isolationProblems(owner, { ...EXEMPT_TABLES, no_such_table: 'test' })
      expect(problems).toEqual([expect.stringMatching(/^no_such_table: .*does not exist/)])
    })
  })
})

interface Attacker {
  readonly label: string
  readonly tenant: () => Tenant
}

// B is in another account; C is a second project inside A's own account. C proves the policies
// test project_id itself: a policy that only checked the account would let C see A.
const ATTACKERS: readonly Attacker[] = [
  { label: 'B (other account)', tenant: () => b },
  { label: 'C (same account, other project)', tenant: () => c },
]

/** First column the application role may update, or undefined for an append-only table. */
async function mutableColumn(table: string): Promise<string | undefined> {
  const r = await owner.query<{ attname: string }>(
    `select a.attname from pg_attribute a
      where a.attrelid = $1::regclass and a.attnum > 0 and not a.attisdropped
        and has_column_privilege($2, a.attrelid, a.attname, 'UPDATE')
      order by a.attnum limit 1`,
    [table, db.settings.app.user],
  )
  return r.rows[0]?.attname
}

describe('behaviour, every project-scoped table (A1: B and C cannot read, write or count A)', () => {
  it('A, B and C have seeded rows in every table (so 0 below means isolation)', async () => {
    expect(c.accountId).toBe(a.accountId)
    expect(c.projectId).not.toBe(a.projectId)
    const empty: string[] = []
    for (const table of projectTables) {
      for (const [label, t] of [
        ['A', a],
        ['B', b],
        ['C', c],
      ] as const) {
        if ((await ownerCount(table, t.projectId)) < 1) empty.push(`${table} (${label})`)
      }
    }
    expect(empty).toEqual([])
  })

  describe.each(ATTACKERS)('$label', ({ tenant }) => {
    it("cannot select A's row by id and counts only its own rows", async () => {
      const t = tenant()
      const failures: string[] = []
      for (const table of projectTables) {
        const id = a.rows[table]
        const expected = await ownerCount(table, t.projectId)
        await inSession(app, sessionOf(t), async () => {
          const byId = await app.query(
            `select * from ${app.escapeIdentifier(table)} where id = $1`,
            [id],
          )
          if (byId.rowCount !== 0) failures.push(`${table}: A's row visible`)
          const count = await app.query<{ n: number }>(
            `select count(*)::int as n from ${app.escapeIdentifier(table)}`,
          )
          if (count.rows[0]?.n !== expected) {
            failures.push(
              `${table}: counts ${String(count.rows[0]?.n)}, expected ${String(expected)}`,
            )
          }
        })
      }
      expect(failures).toEqual([])
    })

    it("cannot update A's row (a column it may update on its own rows)", async () => {
      const t = tenant()
      const failures: string[] = []
      for (const table of projectTables) {
        const column = await mutableColumn(table)
        await inSession(app, sessionOf(t), async () => {
          if (column === undefined) {
            // Append-only table: no UPDATE privilege at all.
            const outcome = await attempt(
              app,
              `update ${app.escapeIdentifier(table)} set created_at = created_at where id = $1`,
              [a.rows[table]],
            )
            if (outcome.code !== PG.insufficientPrivilege) {
              failures.push(`${table}: ${JSON.stringify(outcome)}`)
            }
            return
          }
          const col = app.escapeIdentifier(column)
          const sql = `update ${app.escapeIdentifier(table)} set ${col} = ${col} where id = $1`
          const foreign = await attempt(app, sql, [a.rows[table]])
          if (!foreign.ok || foreign.rowCount !== 0) {
            failures.push(`${table}.${column} on A's row: ${JSON.stringify(foreign)}`)
          }
          // Control: the same statement does update the session's own row.
          const own = await attempt(app, sql, [t.rows[table]])
          if (!own.ok || own.rowCount !== 1) {
            failures.push(`${table}.${column} on own row: ${JSON.stringify(own)}`)
          }
        })
      }
      expect(failures).toEqual([])
    })

    it("cannot insert a row carrying A's project and account", async () => {
      const t = tenant()
      const failures: string[] = []
      for (const table of projectTables) {
        await inSession(app, sessionOf(t), async () => {
          const row: Row = await buildRow(app, table, a)
          const outcome = await attempt(app, ...insertStatement(app, table, row))
          if (outcome.ok || outcome.code !== PG.insufficientPrivilege) {
            failures.push(`${table}: ${JSON.stringify(outcome)}`)
          }
        })
      }
      expect(failures).toEqual([])
    })

    it("cannot insert a row carrying its own account but A's project", async () => {
      const t = tenant()
      const failures: string[] = []
      for (const table of projectTables) {
        await inSession(app, sessionOf(t), async () => {
          const row: Row = { ...(await buildRow(app, table, t)), project_id: a.projectId }
          const outcome = await attempt(app, ...insertStatement(app, table, row))
          if (outcome.ok || outcome.code !== PG.insufficientPrivilege) {
            failures.push(`${table}: ${JSON.stringify(outcome)}`)
          }
        })
      }
      expect(failures).toEqual([])
    })

    it('can insert its own rows in every table', async () => {
      const t = tenant()
      const failures: string[] = []
      for (const table of projectTables) {
        await inSession(app, sessionOf(t), async () => {
          const row = await buildRow(app, table, t)
          const outcome = await attempt(app, ...insertStatement(app, table, row))
          if (!outcome.ok || outcome.rowCount !== 1) {
            failures.push(`${table}: ${JSON.stringify(outcome)}`)
          }
        })
      }
      expect(failures).toEqual([])
    })
  })

  // Only meaningful across accounts: for C, A's account is its own.
  it("B's session cannot insert a row with B's project but A's account", async () => {
    const failures: string[] = []
    for (const table of projectTables) {
      await inSession(app, sessionOf(b), async () => {
        const row: Row = { ...(await buildRow(app, table, b)), account_id: a.accountId }
        const outcome = await attempt(app, ...insertStatement(app, table, row))
        if (outcome.ok || outcome.code !== PG.insufficientPrivilege) {
          failures.push(`${table}: ${JSON.stringify(outcome)}`)
        }
      })
    }
    expect(failures).toEqual([])
  })
})

describe('account-level tables: project, account_member, package', () => {
  it('both accounts have seeded rows (A holds two projects: A and C)', async () => {
    for (const [t, projects] of [
      [a, 2],
      [b, 1],
    ] as const) {
      const r = await owner.query<{ p: number; m: number; k: number }>(
        `select (select count(*)::int from project where account_id = $1) as p,
                (select count(*)::int from account_member where account_id = $1) as m,
                (select count(*)::int from package where account_id = $1) as k`,
        [t.accountId],
      )
      expect(r.rows[0]).toEqual({ p: projects, m: 1, k: 1 })
    }
  })

  it("B's account session sees neither A's project nor A's membership, and cannot update them", async () => {
    await inSession(app, { accountId: b.accountId, projectId: null }, async () => {
      expect(
        (await app.query('select id from project where id = $1', [a.projectId])).rowCount,
      ).toBe(0)
      expect((await app.query('select id from project')).rows).toEqual([{ id: b.projectId }])
      expect(
        (await app.query('select 1 from account_member where account_id = $1', [a.accountId]))
          .rowCount,
      ).toBe(0)
      expect((await app.query('select count(*)::int as n from account_member')).rows[0]).toEqual({
        n: 1,
      })
      const update = await attempt(app, 'update project set name = name where id = $1', [
        a.projectId,
      ])
      expect(update).toMatchObject({ ok: true, rowCount: 0 })
    })
  })

  it("C's account session sees both projects of its own account (account-level scope)", async () => {
    await inSession(app, { accountId: c.accountId, projectId: null }, async () => {
      const r = await app.query<{ id: string }>('select id from project order by id')
      expect(r.rows.map((row) => row.id)).toEqual([a.projectId, c.projectId].toSorted())
    })
  })

  it("B's account session cannot create a project or a membership in A's account", async () => {
    await inSession(app, { accountId: b.accountId, projectId: null }, async () => {
      const project = await attempt(
        app,
        'insert into project (account_id, name, created_by) values ($1, $2, $3)',
        [a.accountId, 'Other', b.userId],
      )
      expect(project.code).toBe(PG.insufficientPrivilege)
      const member = await attempt(
        app,
        `insert into account_member (account_id, user_id, account_role, created_by)
         values ($1, $2, 'member', $2)`,
        [a.accountId, b.userId],
      )
      expect(member.code).toBe(PG.insufficientPrivilege)
      const own = await attempt(
        app,
        'insert into project (account_id, name, created_by) values ($1, $2, $3)',
        [b.accountId, 'Own', b.userId],
      )
      expect(own).toMatchObject({ ok: true, rowCount: 1 })
    })
  })

  it('packages: public ones visible to all, private ones only to their account; only own writes', async () => {
    await owner.query(
      `insert into package (account_id, key, version, kind, title, document)
       values (null, 'public_sample', '1.0.0', 'shared', '{}', '{}')`,
    )
    await inSession(app, { accountId: b.accountId, projectId: null }, async () => {
      const visible = await app.query<{ id: string; account_id: string | null }>(
        'select id, account_id from package order by account_id nulls first',
      )
      expect(visible.rows.map((r) => r.account_id)).toEqual([null, b.accountId])
      expect((await app.query('select 1 from package where id = $1', [a.packageId])).rowCount).toBe(
        0,
      )

      const publicInsert = await attempt(
        app,
        `insert into package (account_id, key, version, kind, title, document)
         values (null, 'sneaky', '1.0.0', 'shared', '{}', '{}')`,
      )
      expect(publicInsert.code).toBe(PG.insufficientPrivilege)
      const foreignInsert = await attempt(
        app,
        `insert into package (account_id, key, version, kind, title, document)
         values ($1, 'sneaky', '1.0.0', 'shared', '{}', '{}')`,
        [a.accountId],
      )
      expect(foreignInsert.code).toBe(PG.insufficientPrivilege)
      const publicUpdate = await attempt(
        app,
        `update package set kind = kind where account_id is null`,
      )
      expect(publicUpdate).toMatchObject({ ok: true, rowCount: 0 })
      const ownInsert = await attempt(
        app,
        `insert into package (account_id, key, version, kind, title, document)
         values ($1, 'own', '1.0.0', 'shared', '{}', '{}')`,
        [b.accountId],
      )
      expect(ownInsert).toMatchObject({ ok: true, rowCount: 1 })
    })
  })
})
