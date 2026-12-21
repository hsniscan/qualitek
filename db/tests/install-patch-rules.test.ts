// What 0009 loosened on definition_patch and how the trigger definition_patch_install_rules
// narrows it again (decision 0012 §5): a patch without a base version is an applied installation
// and nothing else; a revert without a result version undoes an installation and nothing else.
// Everything runs as the application role inside a project scope unless a test says otherwise.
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
let other: Tenant

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tenant = await seedTenant(owner)
  other = await seedTenant(owner, tenant)
})

afterAll(() => teardown([app, owner], db))

const asTenant = <T>(body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: tenant.accountId, projectId: tenant.projectId }, body)

const done = { ok: true, rowCount: 1 }
const byRule = { ok: false, code: PG.installRule }
const byCheck = { ok: false, code: PG.checkViolation }

type Tried = Outcome & { readonly id: string }

async function tryInsert(
  table: string,
  overrides: Row,
  client: pg.ClientBase = app,
  t: Tenant = tenant,
): Promise<Tried> {
  const row = { ...(await buildRow(client, table, t)), ...overrides }
  const outcome = await attempt(client, ...insertStatement(client, table, row))
  return { ...outcome, id: String(row['id']) }
}

async function insert(
  table: string,
  overrides: Row,
  client: pg.ClientBase = app,
  t: Tenant = tenant,
): Promise<string> {
  const outcome = await tryInsert(table, overrides, client, t)
  expect(outcome, table).toMatchObject(done)
  return outcome.id
}

/** The input 'now' reads as now(), the start of the running transaction, not the wall clock. */
const decided = (): Row => ({ decided_by: tenant.userId, decided_at: 'now' })

const packageVersion = (client?: pg.ClientBase, t?: Tenant): Promise<string> =>
  insert('definition_version', { source: 'package_install' }, client, t)

/** The columns of an installation patch: no base, applied, decided. */
const installRow = (result: string | null): Row => ({
  base_version_id: null,
  result_version_id: result,
  status: 'applied',
  patch: { ops: [{ op: 'add', path: '/roles/x', value: {} }] },
  ...decided(),
})

/** The columns of the row that undoes an installation: no result, an empty patch. */
const undoRow = (patchId: string, base: string | null): Row => ({
  base_version_id: base,
  result_version_id: null,
  status: 'reverted',
  reverts_patch_id: patchId,
  patch: { ops: [] },
  ...decided(),
})

async function installed(client?: pg.ClientBase, t?: Tenant): Promise<{ id: string; v: string }> {
  const v = await packageVersion(client, t)
  return { v, id: await insert('definition_patch', installRow(v), client, t) }
}

/** An ordinary patch (it has a base version), applied. */
async function ordinary(source = 'screen'): Promise<{ id: string; v: string }> {
  const v = await insert('definition_version', { source })
  const id = await insert('definition_patch', {
    result_version_id: v,
    status: 'applied',
    ...decided(),
  })
  return { id, v }
}

describe('a patch without a base version is an applied installation (decision 0012 §5)', () => {
  it('accepts it when the result is a parentless package_install version of the project', async () => {
    await asTenant(async () => {
      await installed()
    })
  })

  it('refuses every other status by the CHECK constraint (the trigger lets these pass)', async () => {
    await asTenant(async () => {
      const v = await packageVersion()
      const applied = await installed()
      for (const [label, row] of [
        ['rejected', { ...installRow(v), status: 'rejected' }],
        ['applied but pointing at a patch', { ...installRow(v), reverts_patch_id: applied.id }],
      ] as const) {
        expect(await tryInsert('definition_patch', row), label).toMatchObject(byCheck)
      }
      // A reverted row breaks no other constraint: only the new one stands in its way.
      const reverted = await tryInsert('definition_patch', {
        ...installRow(v),
        status: 'reverted',
        reverts_patch_id: applied.id,
      })
      expect(reverted).toMatchObject(byCheck)
      expect(reverted.message).toContain('definition_patch_install_base')
    })
  })

  it('refuses a result that is missing, unknown, of another source, or has a parent', async () => {
    await asTenant(async () => {
      const first = await packageVersion()
      const results: [string, string | null][] = [
        ['no result', null],
        ['unknown version', randomUUID()],
        [
          'package_install with a parent',
          await insert('definition_version', { source: 'package_install', parent_id: first }),
        ],
      ]
      for (const source of ['screen', 'ai', 'schema_upgrade', 'revert']) {
        results.push([source, await insert('definition_version', { source })])
      }
      for (const [label, result] of results) {
        const outcome = await tryInsert('definition_patch', installRow(result))
        expect(outcome, label).toMatchObject(byRule)
        expect(outcome.message, label).toMatch(/package_install/)
      }
      // A proposed row without a base, with a good result or none: the trigger sees it first.
      for (const result of [first, null]) {
        const row = { base_version_id: null, result_version_id: result }
        expect(await tryInsert('definition_patch', row)).toMatchObject(byRule)
      }
    })
  })

  it('an applied patch with a base version still needs a result; the others still take none', async () => {
    await asTenant(async () => {
      const v = await insert('definition_version', { source: 'screen' })
      for (const row of [
        { status: 'applied', ...decided() },
        { status: 'rejected', result_version_id: v, ...decided() },
        { status: 'proposed', result_version_id: v },
      ]) {
        const outcome = await tryInsert('definition_patch', row)
        expect(outcome, row.status).toMatchObject(byCheck)
        expect(outcome.message, row.status).toContain('definition_patch_result_status')
      }
    })
  })
})

describe('a revert without a result version undoes an installation (decision 0012 §5)', () => {
  it('accepts it exactly in that shape, and only once per installation', async () => {
    await asTenant(async () => {
      const { id, v } = await installed()
      expect(await tryInsert('definition_patch', undoRow(id, v))).toMatchObject(done)
      expect(await tryInsert('definition_patch', undoRow(id, v))).toMatchObject({
        ok: false,
        code: PG.uniqueViolation,
      })
    })
  })

  it('refuses one that points at a patch with a base version', async () => {
    await asTenant(async () => {
      // Also when that patch wrote a package_install version: the empty base is what counts.
      for (const source of ['screen', 'package_install']) {
        const { id, v } = await ordinary(source)
        expect(await tryInsert('definition_patch', undoRow(id, v)), source).toMatchObject(byRule)
      }
    })
  })

  it('refuses one that points at a revert row, at a proposed patch or at nothing', async () => {
    await asTenant(async () => {
      const { id, v } = await installed()
      const undone = await insert('definition_patch', undoRow(id, v))
      const proposed = await insert('definition_patch', {})
      for (const row of [
        undoRow(undone, v),
        undoRow(proposed, tenant.definitionVersionId),
        undoRow(randomUUID(), v),
        { ...undoRow(id, v), reverts_patch_id: null },
      ]) {
        expect(await tryInsert('definition_patch', row)).toMatchObject(byRule)
      }
    })
  })

  it("refuses a base that is not the installation's result version", async () => {
    await asTenant(async () => {
      const first = await installed()
      const second = await installed()
      for (const base of [second.v, tenant.definitionVersionId, null]) {
        const outcome = await tryInsert('definition_patch', undoRow(first.id, base))
        expect(outcome, String(base)).toMatchObject(byRule)
      }
    })
  })

  it('refuses any patch other than {"ops": []}', async () => {
    await asTenant(async () => {
      const { id, v } = await installed()
      for (const patch of [
        '{}',
        '[]',
        'null',
        '{"ops": null}',
        '{"ops": [{"op": "remove", "path": "/roles/x"}]}',
        '{"ops": [], "note": "x"}',
      ]) {
        const outcome = await tryInsert('definition_patch', { ...undoRow(id, v), patch })
        expect(outcome, patch).toMatchObject(byRule)
      }
    })
  })

  it('a revert that writes a new version works as before, with any patch', async () => {
    await asTenant(async () => {
      const { id, v } = await ordinary()
      const restored = await insert('definition_version', { source: 'revert', parent_id: v })
      expect(
        await tryInsert('definition_patch', {
          ...undoRow(id, v),
          result_version_id: restored,
          patch: { ops: [{ op: 'remove', path: '/roles/x' }] },
        }),
      ).toMatchObject(done)
    })
  })
})

describe('both shapes are decided in the transaction that writes them (decided_at = now())', () => {
  const TIMES = ['now() - 1 us', 'now() + 1 us', 'yesterday', 'infinity'] as const
  const at = async (time: (typeof TIMES)[number]): Promise<string> => {
    const offset = /([+-]) 1 us/.exec(time)?.[1]
    if (offset === undefined) return time
    const r = await app.query<{ t: string }>(
      `select (now() ${offset} interval '1 microsecond')::text as t`,
    )
    return r.rows[0]?.t ?? ''
  }

  it('refuses an installation and an undo with any other decided_at', async () => {
    await asTenant(async () => {
      const { id, v } = await installed()
      const fresh = await packageVersion()
      for (const time of TIMES) {
        const decided_at = await at(time)
        for (const row of [installRow(fresh), undoRow(id, v)]) {
          const outcome = await tryInsert('definition_patch', { ...row, decided_at })
          expect(outcome, time).toMatchObject(byRule)
          expect(outcome.message, time).toMatch(/decided_at/)
        }
      }
      // Control: the same two rows with the transaction's own time.
      expect(await tryInsert('definition_patch', installRow(fresh))).toMatchObject(done)
      expect(await tryInsert('definition_patch', undoRow(id, v))).toMatchObject(done)
    })
  })

  it('asks nothing of the decided_at of an ordinary patch or of a revert with a version', async () => {
    await asTenant(async () => {
      const v = await insert('definition_version', { source: 'screen' })
      const restored = await insert('definition_version', { source: 'revert', parent_id: v })
      const past = { ...decided(), decided_at: 'yesterday' }
      const id = await insert('definition_patch', {
        result_version_id: v,
        status: 'applied',
        ...past,
      })
      await insert('definition_patch', { ...undoRow(id, v), result_version_id: restored, ...past })
    })
  })
})

describe('the trigger does not rely on row level security or on the session role', () => {
  /** Runs as the owner, who bypasses row level security, and rolls back. */
  const asOwner = (body: () => Promise<void>): Promise<void> =>
    inSession(owner, { accountId: null, projectId: null }, body)

  it("a row pointing at another project's version or installation is refused with QK013", async () => {
    await asOwner(async () => {
      const theirs = await installed(owner, other)
      const theirVersion = await packageVersion(owner, other)
      // Control: the owner sees those rows, and the same shapes inside one project pass.
      const seen = await owner.query('select 1 from definition_patch where id = $1', [theirs.id])
      expect(seen.rowCount).toBe(1)
      const own = await installed(owner)
      expect(await tryInsert('definition_patch', undoRow(own.id, own.v), owner)).toMatchObject(done)

      for (const row of [installRow(theirVersion), undoRow(theirs.id, theirs.v)]) {
        expect(await tryInsert('definition_patch', row, owner)).toMatchObject(byRule)
      }
    })
  })

  it('it also fires with session_replication_role = replica', async () => {
    await asOwner(async () => {
      await owner.query('set local session_replication_role = replica')
      expect(await tryInsert('definition_patch', installRow(null), owner)).toMatchObject(byRule)
    })
  })
})

describe('neither shape can be reached by an update', () => {
  it('the application cannot update base_version_id, patch or reverts_patch_id', async () => {
    const r = await owner.query<{ allowed: boolean }>(
      `select has_column_privilege($1, 'definition_patch', c, 'UPDATE') as allowed
         from unnest(array['base_version_id', 'patch', 'reverts_patch_id']) as c`,
      [db.settings.app.user],
    )
    expect(r.rows.map((row) => row.allowed)).toEqual([false, false, false])
  })

  it('a proposed patch becomes neither an installation nor an undo; both are frozen', async () => {
    await asTenant(async () => {
      const { id: installation, v } = await installed()
      const proposed = await insert('definition_patch', {})
      const undone = await insert('definition_patch', undoRow(installation, v))
      const decision = `decided_by = '${tenant.userId}', decided_at = now()`
      for (const [id, set, code] of [
        [proposed, 'base_version_id = null', PG.insufficientPrivilege],
        [proposed, `reverts_patch_id = '${installation}'`, PG.insufficientPrivilege],
        [proposed, `status = 'reverted', ${decision}`, PG.checkViolation],
        [proposed, `status = 'applied', ${decision}`, PG.checkViolation],
        [installation, 'result_version_id = null', PG.frozenRow],
        [undone, `status = 'applied'`, PG.frozenRow],
      ] as const) {
        const outcome = await attempt(app, `update definition_patch set ${set} where id = $1`, [id])
        expect(outcome, set).toMatchObject({ ok: false, code })
      }
    })
  })
})
