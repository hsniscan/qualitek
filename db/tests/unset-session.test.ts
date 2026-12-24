// Acceptance 2: "Proje kimliği ayarlanmamış oturumda sorgu veri döndürmez."
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { listProjectTables } from './helpers/catalog.ts'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { Session, ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertStatement, seedTenant } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tenant: Tenant
let sibling: Tenant
let projectTables: readonly string[]
/** The rest refuses the application role whatever the session (isolation.test.ts). */
let readableTables: readonly string[]

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tenant = await seedTenant(owner)
  // A second project in the same account: an account-only session must see neither.
  sibling = await seedTenant(owner, tenant)
  projectTables = await listProjectTables(owner)
  const readable = await owner.query<{ name: string }>(
    `select name from unnest($1::text[]) as name where has_table_privilege($2, name, 'SELECT')`,
    [projectTables, db.settings.app.user],
  )
  readableTables = readable.rows.map(({ name }) => name)
  expect(readableTables.length).toBeGreaterThanOrEqual(15)
})

afterAll(() => teardown([app, owner], db))

const UNSET_SESSIONS: readonly (readonly [string, Session])[] = [
  ['settings never set', { accountId: null, projectId: null }],
  ['settings set to empty strings', { accountId: '', projectId: '' }],
]

describe('session without a project (A2)', () => {
  it('the owner sees seeded rows in every project-scoped table (so 0 below means isolation)', async () => {
    expect(projectTables.length).toBeGreaterThanOrEqual(15)
    for (const table of projectTables) {
      const r = await owner.query<{ n: number }>(
        `select count(*)::int as n from ${owner.escapeIdentifier(table)}`,
      )
      expect(r.rows[0]?.n, table).toBeGreaterThan(0)
    }
  })

  it.each(UNSET_SESSIONS)(
    '%s: every project-scoped table returns no rows',
    async (_label, session) => {
      const failures: string[] = []
      for (const table of readableTables) {
        await inSession(app, session, async () => {
          const r = await app.query(`select * from ${app.escapeIdentifier(table)}`)
          if (r.rowCount !== 0) failures.push(`${table}: ${String(r.rowCount)} rows`)
        })
      }
      expect(failures).toEqual([])
    },
  )

  it('with only the account set, project-scoped tables still return no rows', async () => {
    const failures: string[] = []
    for (const table of readableTables) {
      for (const t of [tenant, sibling]) {
        const seeded = await owner.query<{ n: number }>(
          `select count(*)::int as n from ${owner.escapeIdentifier(table)} where project_id = $1`,
          [t.projectId],
        )
        if ((seeded.rows[0]?.n ?? 0) < 1) failures.push(`${table}: project not seeded`)
      }
      await inSession(app, { accountId: tenant.accountId, projectId: null }, async () => {
        const r = await app.query(`select * from ${app.escapeIdentifier(table)}`)
        if (r.rowCount !== 0) failures.push(`${table}: ${String(r.rowCount)} rows`)
      })
    }
    expect(failures).toEqual([])
  })

  it.each(UNSET_SESSIONS)(
    '%s: an insert into any project-scoped table is rejected',
    async (_label, session) => {
      const failures: string[] = []
      for (const table of projectTables) {
        await inSession(app, session, async () => {
          const row = await buildRow(app, table, tenant)
          const outcome = await attempt(app, ...insertStatement(app, table, row))
          if (outcome.ok || outcome.code !== PG.insufficientPrivilege) {
            failures.push(`${table}: ${JSON.stringify(outcome)}`)
          }
        })
      }
      expect(failures).toEqual([])
    },
  )

  it('account-level tables return no rows and private packages stay hidden without an account', async () => {
    await inSession(app, { accountId: null, projectId: null }, async () => {
      expect((await app.query('select 1 from project')).rowCount).toBe(0)
      expect((await app.query('select 1 from account_member')).rowCount).toBe(0)
      expect((await app.query('select 1 from package where account_id is not null')).rowCount).toBe(
        0,
      )
    })
  })
})
