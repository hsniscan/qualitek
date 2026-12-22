// Definition tables (M3; H1 and M1 of the third review). A stored definition_version never
// changes: the application role may only read and add versions, and points the project at another
// one. A definition_patch keeps what was proposed (patch, base_version_id, ai_job_id, reason,
// reverts_patch_id) and takes its decision once: status, decided_by, decided_at and
// result_version_id agree (CHECK constraints), and after decided_at is set the row is frozen, for
// the owner too. A revert is a new patch row, inserted already decided with status 'reverted' and
// pointing at the patch it undoes; the undone patch stays 'applied'.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertStatement, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tenant: Tenant

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tenant = await seedTenant(owner)
})

afterAll(() => teardown([app, owner], db))

const asTenant = <T>(body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: tenant.accountId, projectId: tenant.projectId }, body)

async function tryInsert(table: string, overrides: Row = {}): Promise<Outcome & { id: string }> {
  const row = { ...(await buildRow(app, table, tenant)), ...overrides }
  const outcome = await attempt(app, ...insertStatement(app, table, row))
  return { ...outcome, id: String(row['id']) }
}

async function insert(table: string, overrides: Row = {}): Promise<string> {
  const outcome = await tryInsert(table, overrides)
  expect(outcome, table).toMatchObject({ ok: true, rowCount: 1 })
  return outcome.id
}

const refused = { ok: false, code: PG.insufficientPrivilege }
const frozen = { ok: false, code: PG.frozenRow }
const refusedByCheck = { ok: false, code: PG.checkViolation }
const done = { ok: true, rowCount: 1 }

const patchUpdate = (sql: string, values: readonly unknown[]): Promise<Outcome> =>
  attempt(app, `update definition_patch set ${sql}`, values)

/** A new version on top of the tenant's base version. */
const newVersion = (overrides: Row = {}): Promise<string> =>
  insert('definition_version', { parent_id: tenant.definitionVersionId, ...overrides })

/** A patch applied through the legitimate flow: proposed, then decided in one update. */
async function appliedPatch(): Promise<{ id: string; result: string }> {
  const id = await insert('definition_patch')
  const result = await newVersion()
  expect(
    await patchUpdate(
      `status = 'applied', result_version_id = $2, decided_by = $3, decided_at = now()
       where id = $1`,
      [id, result, tenant.userId],
    ),
  ).toMatchObject(done)
  return { id, result }
}

/** The columns of a revert row: inserted already decided, pointing at the patch it undoes. */
const revertOf = (patchId: string, base: string, result: string): Row => ({
  base_version_id: base,
  result_version_id: result,
  status: 'reverted',
  reverts_patch_id: patchId,
  decided_by: tenant.userId,
  decided_at: new Date(),
})

describe('definition_version is insert-only for the application', () => {
  it('no column of a stored version can be updated', async () => {
    await asTenant(async () => {
      const id = tenant.definitionVersionId
      for (const [sql, values] of [
        [`update definition_version set document = '{"forged": true}' where id = $1`, [id]],
        ['update definition_version set version_no = version_no + 100 where id = $1', [id]],
        [`update definition_version set schema_version = '9' where id = $1`, [id]],
        ['update definition_version set parent_id = id where id = $1', [id]],
        [`update definition_version set source = 'ai' where id = $1`, [id]],
      ] as const) {
        expect(await attempt(app, sql, values), sql).toMatchObject(refused)
      }
    })
  })

  it('a new version can be added, but the project can be pointed at it only by a function', async () => {
    await asTenant(async () => {
      const id = await newVersion()
      const pointAt = 'update project set current_definition_id = $1 where id = $2'
      // Nor emptied, nor written again as it is (0018, decision 0014 §14).
      for (const version of [id, null, tenant.definitionVersionId]) {
        expect(await attempt(app, pointAt, [version, tenant.projectId])).toMatchObject(refused)
      }
      // The other columns of the row stay writable, so the refusal is about this one.
      const rename = 'update project set name = name where id = $1'
      expect(await attempt(app, rename, [tenant.projectId])).toMatchObject(done)
    })
  })

  it("accepts source 'revert' and still refuses an unknown source", async () => {
    await asTenant(async () => {
      expect(await tryInsert('definition_version', { source: 'revert' })).toMatchObject(done)
      expect(await tryInsert('definition_version', { source: 'undo' })).toMatchObject(
        refusedByCheck,
      )
    })
  })
})

describe('definition_patch: what was proposed', () => {
  it('cannot be rewritten: patch, base_version_id, ai_job_id, reason, reverts_patch_id', async () => {
    await asTenant(async () => {
      const id = await insert('definition_patch', { reason: 'sample reason' })
      for (const [sql, values] of [
        [`patch = '{"ops": [1]}' where id = $1`, [id]],
        ['base_version_id = base_version_id where id = $1', [id]],
        ['ai_job_id = $2 where id = $1', [id, randomUUID()]],
        [`reason = 'other' where id = $1`, [id]],
        ['reverts_patch_id = id where id = $1', [id]],
      ] as const) {
        expect(await patchUpdate(sql, values), sql).toMatchObject(refused)
      }
    })
  })
})

describe('definition_patch: reproduced holes are closed (H1)', () => {
  it('a decision without decided_at cannot be written, rewritten, undone and frozen later', async () => {
    await asTenant(async () => {
      const id = await insert('definition_patch')
      const result = await newVersion()
      for (const [sql, values] of [
        [
          `status = 'applied', result_version_id = $2, decided_by = $3 where id = $1`,
          [id, result, tenant.userId],
        ],
        [`status = 'rejected', decided_by = $2 where id = $1`, [id, tenant.userId]],
        // A decided_at on a row still proposed: the later freeze would hold a meaningless row.
        ['decided_at = now() where id = $1', [id]],
        ['decided_at = now(), decided_by = $2 where id = $1', [id, tenant.userId]],
      ] as const) {
        expect(await patchUpdate(sql, values), sql).toMatchObject(refusedByCheck)
      }
    })
  })

  it.each([
    [
      'applied without a decider',
      (r: string): Row => ({ status: 'applied', result_version_id: r }),
    ],
    [
      'applied with a decider but no result version',
      (): Row => ({ status: 'applied', decided_by: tenant.userId, decided_at: new Date() }),
    ],
    [
      'applied whose result is its base version',
      (): Row => ({
        status: 'applied',
        result_version_id: tenant.definitionVersionId,
        decided_by: tenant.userId,
        decided_at: new Date(),
      }),
    ],
    [
      'rejected with a result version',
      (r: string): Row => ({
        status: 'rejected',
        result_version_id: r,
        decided_by: tenant.userId,
        decided_at: new Date(),
      }),
    ],
    ['proposed with a result version', (r: string): Row => ({ result_version_id: r })],
    [
      'proposed with a decision',
      (): Row => ({ decided_by: tenant.userId, decided_at: new Date() }),
    ],
    [
      'reverted without the patch it reverts',
      (r: string): Row => ({
        status: 'reverted',
        result_version_id: r,
        decided_by: tenant.userId,
        decided_at: new Date(),
      }),
    ],
  ])('refuses on insert: %s', async (_label, overrides) => {
    await asTenant(async () => {
      const result = await newVersion()
      expect(await tryInsert('definition_patch', overrides(result))).toMatchObject(refusedByCheck)
    })
  })
})

describe('definition_patch: the legitimate flows', () => {
  it('proposed -> applied (impact first); then the row is frozen', async () => {
    await asTenant(async () => {
      const id = await insert('definition_patch')
      expect(await patchUpdate(`impact = '{"records": 3}' where id = $1`, [id])).toMatchObject(done)
      const result = await newVersion()
      expect(
        await patchUpdate(
          `status = 'applied', result_version_id = $2, decided_by = $3, decided_at = now()
           where id = $1`,
          [id, result, tenant.userId],
        ),
      ).toMatchObject(done)
      for (const sql of [
        `status = 'reverted' where id = $1`,
        `status = 'proposed', decided_by = null, decided_at = null,
         result_version_id = null where id = $1`,
        'impact = null where id = $1',
        'decided_at = null where id = $1',
      ]) {
        expect(await patchUpdate(sql, [id]), sql).toMatchObject(frozen)
      }
    })
  })

  it('proposed -> rejected; then the row is frozen', async () => {
    await asTenant(async () => {
      const id = await insert('definition_patch')
      expect(
        await patchUpdate(
          `status = 'rejected', decided_by = $2, decided_at = now() where id = $1`,
          [id, tenant.userId],
        ),
      ).toMatchObject(done)
      expect(await patchUpdate(`status = 'proposed' where id = $1`, [id])).toMatchObject(frozen)
    })
  })
})

describe('definition_patch: revert (M1)', () => {
  it('a revert row is inserted decided, points at the patch it undoes and leaves it applied', async () => {
    await asTenant(async () => {
      const applied = await appliedPatch()
      const restored = await newVersion({ parent_id: applied.result, source: 'revert' })
      const revert = await tryInsert(
        'definition_patch',
        revertOf(applied.id, applied.result, restored),
      )
      expect(revert).toMatchObject(done)
      const rows = await app.query<{ id: string; status: string; reverts_patch_id: string | null }>(
        `select id, status, reverts_patch_id from definition_patch where id = any($1::uuid[])
          order by status`,
        [[applied.id, revert.id]],
      )
      expect(rows.rows).toEqual([
        { id: applied.id, status: 'applied', reverts_patch_id: null },
        { id: revert.id, status: 'reverted', reverts_patch_id: applied.id },
      ])
      // The revert row is decided at insert, so it is frozen from the start.
      expect(await patchUpdate(`impact = '{}' where id = $1`, [revert.id])).toMatchObject(frozen)
    })
  })

  it('a patch is reverted at most once', async () => {
    await asTenant(async () => {
      const applied = await appliedPatch()
      for (const expected of [done, { ok: false, code: PG.uniqueViolation }]) {
        const restored = await newVersion({ parent_id: applied.result, source: 'revert' })
        expect(
          await tryInsert('definition_patch', revertOf(applied.id, applied.result, restored)),
        ).toMatchObject(expected)
      }
    })
  })

  it('a proposed patch cannot be turned into a revert by an update', async () => {
    await asTenant(async () => {
      const id = await insert('definition_patch')
      const result = await newVersion()
      expect(
        await patchUpdate(
          `status = 'reverted', result_version_id = $2, decided_by = $3, decided_at = now()
           where id = $1`,
          [id, result, tenant.userId],
        ),
      ).toMatchObject(refusedByCheck)
    })
  })

  it('a revert pointer on another status, on itself or on a missing patch is refused', async () => {
    await asTenant(async () => {
      const applied = await appliedPatch()
      const result = await newVersion()
      const id = randomUUID()
      for (const [overrides, expected] of [
        [{ ...revertOf(applied.id, applied.result, result), status: 'applied' }, refusedByCheck],
        [{ reverts_patch_id: applied.id }, refusedByCheck],
        [{ ...revertOf(id, applied.result, result), id }, refusedByCheck],
        [
          revertOf(randomUUID(), applied.result, result),
          { ok: false, code: PG.foreignKeyViolation },
        ],
      ] as const) {
        expect(
          await tryInsert('definition_patch', overrides),
          JSON.stringify(overrides),
        ).toMatchObject(expected)
      }
    })
  })
})

describe('the owner cannot change a decided patch either', () => {
  it('frozen with session_replication_role = replica, with the frozen-row code', async () => {
    await owner.query('begin')
    try {
      const row: Row = {
        ...(await buildRow(owner, 'definition_patch', tenant)),
        status: 'rejected',
        decided_by: tenant.userId,
        decided_at: new Date(),
      }
      await owner.query(...insertStatement(owner, 'definition_patch', row))
      await owner.query('set local session_replication_role = replica')
      const outcome = await attempt(
        owner,
        `update definition_patch set status = 'proposed' where id = $1`,
        [row['id']],
      )
      expect(outcome).toMatchObject(frozen)
      expect(outcome.message).toMatch(/decided/)
    } finally {
      await owner.query('rollback')
    }
  })
})
