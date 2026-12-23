// Identity and audit columns cannot be rewritten by the application role (decision 0008): UPDATE
// is granted on an explicit column list per table, never table-wide.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertStatement, newUser, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tenant: Tenant
let otherUser: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tenant = await seedTenant(owner)
  otherUser = await newUser(owner)
})

afterAll(() => teardown([app, owner], db))

const asTenant = <T>(body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: tenant.accountId, projectId: tenant.projectId }, body)

async function insert(table: string, overrides: Row): Promise<string> {
  const row = { ...(await buildRow(app, table, tenant)), ...overrides }
  const outcome = await attempt(app, ...insertStatement(app, table, row))
  expect(outcome, table).toMatchObject({ ok: true, rowCount: 1 })
  return String(row['id'])
}

const refused = { ok: false, code: PG.insufficientPrivilege }

describe('operation', () => {
  it('kind, actor_id, started_at, reverts_operation_id, source_ref, request_id, actor_party_id and definition_version_id cannot be rewritten', async () => {
    await asTenant(async () => {
      const id = tenant.operationId
      for (const [sql, values] of [
        [`update operation set kind = 'revert' where id = $1`, [id]],
        ['update operation set actor_id = $2 where id = $1', [id, otherUser]],
        [`update operation set started_at = now() - interval '1 day' where id = $1`, [id]],
        ['update operation set reverts_operation_id = id where id = $1', [id]],
        [`update operation set source_ref = 'other' where id = $1`, [id]],
        ['update operation set request_id = id where id = $1', [id]],
        ['update operation set actor_party_id = $2 where id = $1', [id, tenant.partyId]],
        ['update operation set actor_party_id = null where id = $1', [id]],
        [
          'update operation set definition_version_id = $2 where id = $1',
          [id, tenant.definitionVersionId],
        ],
        ['update operation set definition_version_id = null where id = $1', [id]],
      ] as const) {
        expect(await attempt(app, sql, values), sql).toMatchObject(refused)
      }
    })
  })

  it('summary and record_count can be updated', async () => {
    await asTenant(async () => {
      const outcome = await attempt(
        app,
        `update operation set summary = 'done', record_count = 3 where id = $1`,
        [tenant.operationId],
      )
      expect(outcome).toMatchObject({ ok: true, rowCount: 1 })
    })
  })
})

describe('record', () => {
  it('created_by, created_at and type cannot be rewritten', async () => {
    await asTenant(async () => {
      for (const [sql, values] of [
        ['update record set created_by = $2 where id = $1', [tenant.recordId, otherUser]],
        [
          `update record set created_at = now() - interval '1 year' where id = $1`,
          [tenant.recordId],
        ],
        [`update record set type = 'other_sample_type' where id = $1`, [tenant.recordId]],
      ] as const) {
        expect(await attempt(app, sql, values), sql).toMatchObject(refused)
      }
    })
  })

  it('the id of a record without children cannot be replaced', async () => {
    await asTenant(async () => {
      const id = await insert('record', { id: randomUUID() })
      expect(
        await attempt(app, 'update record set id = gen_random_uuid() where id = $1', [id]),
      ).toMatchObject(refused)
    })
  })

  it('data, key, version, definition_version_id, updated_* and deleted_* can be updated', async () => {
    await asTenant(async () => {
      const id = await insert('record', { id: randomUUID() })
      const outcome = await attempt(
        app,
        `update record
            set data = '{"sample": 1}', key = key || '_renamed', version = version + 1,
                definition_version_id = definition_version_id, updated_at = now(),
                updated_by = $2, deleted_at = now(), deleted_by = $2
          where id = $1`,
        [id, tenant.userId],
      )
      expect(outcome).toMatchObject({ ok: true, rowCount: 1 })
    })
  })
})

describe('step_instance', () => {
  it('self-approval by switching separation_of_duty off is refused', async () => {
    await asTenant(async () => {
      const id = await insert('step_instance', {
        separation_of_duty: true,
        status: 'submitted',
        submitted_by: tenant.userId,
        // A day ago: the decision below (decided_at = now()) must not predate it.
        submitted_at: new Date(Date.now() - 86_400_000),
      })
      const selfApproval = await attempt(
        app,
        `update step_instance
            set separation_of_duty = false, decided_by = submitted_by, status = 'approved'
          where id = $1`,
        [id],
      )
      expect(selfApproval).toMatchObject(refused)
      for (const [sql, values] of [
        ['update step_instance set submitted_by = $2 where id = $1', [id, otherUser]],
        ['update step_instance set record_id = $2 where id = $1', [id, tenant.otherRecordId]],
        [`update step_instance set workflow = 'other' where id = $1`, [id]],
        [`update step_instance set step = 'other' where id = $1`, [id]],
        // The trigger writes it from the party (0019).
        [`update step_instance set decided_party_kind = 'client' where id = $1`, [id]],
        ['update step_instance set attempt_no = 9 where id = $1', [id]],
      ] as const) {
        expect(await attempt(app, sql, values), sql).toMatchObject(refused)
      }
      // A decision by someone else is the legitimate update.
      const decision = await attempt(
        app,
        `update step_instance
            set decided_by = $2, decided_at = now(), decided_role_keys = '{sample_approver}',
                decided_party_id = null, status = 'approved'
          where id = $1`,
        [id, otherUser],
      )
      expect(decision).toMatchObject({ ok: true, rowCount: 1 })
    })
  })
})

describe('history tables take no UPDATE at all', () => {
  it('record_key_history, state_history and record_change refuse every column', async () => {
    await asTenant(async () => {
      for (const [table, column] of [
        ['record_key_history', 'old_key'],
        ['state_history', 'note'],
        ['state_history', 'step_instance_id'],
        ...['path', 'record_type', 'item', 'link_id', 'by_engine', 'old_value', 'new_value'].map(
          (column) => ['record_change', column] as const,
        ),
      ] as const) {
        const outcome = await attempt(
          app,
          `update ${table} set ${column} = ${column} where id = $1`,
          [tenant.rows[table]],
        )
        expect(outcome, `${table}.${column}`).toMatchObject(refused)
      }
    })
  })
})

describe('rows are not repointed (L3)', () => {
  it('memberships, points, table rows, links and invitations keep what they belong to', async () => {
    await asTenant(async () => {
      const r = tenant.rows
      const statements: readonly (readonly [string, readonly unknown[]])[] = [
        ['update project_member set user_id = $2 where id = $1', [r['project_member'], otherUser]],
        [
          'update step_point set step_instance_id = step_instance_id where id = $1',
          [r['step_point']],
        ],
        ['update step_point set party_id = party_id where id = $1', [r['step_point']]],
        ['update record_row set record_id = $2 where id = $1', [r['record_row'], tenant.recordId]],
        [`update record_row set row_key = 'other' where id = $1`, [r['record_row']]],
        [`update record_row set field = 'other_rows' where id = $1`, [r['record_row']]],
        ['update record_link set from_id = $2 where id = $1', [r['record_link'], tenant.recordId]],
        ['update record_link set to_id = $2 where id = $1', [r['record_link'], tenant.recordId]],
        [`update record_link set field = 'other_link' where id = $1`, [r['record_link']]],
        [
          'update record_assignment set record_id = $2 where id = $1',
          [r['record_assignment'], tenant.otherRecordId],
        ],
        [
          'update record_assignment set party_id = party_id where id = $1',
          [r['record_assignment']],
        ],
        [`update invitation set email = 'other@example.test' where id = $1`, [r['invitation']]],
      ]
      for (const [sql, values] of statements) {
        expect(await attempt(app, sql, values), sql).toMatchObject(refused)
      }
      expect(
        await attempt(app, 'update account_member set user_id = $2 where account_id = $1', [
          tenant.accountId,
          otherUser,
        ]),
      ).toMatchObject(refused)
    })
  })

  it('a link keeps its position and through data updatable', async () => {
    await asTenant(async () => {
      const outcome = await attempt(
        app,
        `update record_link set position = 2, through = '{"sample": 1}' where id = $1`,
        [tenant.rows['record_link']],
      )
      expect(outcome).toMatchObject({ ok: true, rowCount: 1 })
    })
  })

  it('a record cannot be its own parent', async () => {
    await asTenant(async () => {
      const id = randomUUID()
      expect(
        await attempt(
          app,
          ...insertStatement(app, 'record', {
            ...(await buildRow(app, 'record', tenant)),
            id,
            parent_id: id,
          }),
        ),
      ).toMatchObject({ ok: false, code: PG.checkViolation })
      const child = await insert('record', { id: randomUUID() })
      expect(
        await attempt(app, 'update record set parent_id = id where id = $1', [child]),
      ).toMatchObject({ ok: false, code: PG.checkViolation })
      const parent = await insert('record', { id: randomUUID() })
      expect(
        await attempt(app, 'update record set parent_id = $2 where id = $1', [child, parent]),
      ).toMatchObject({ ok: true, rowCount: 1 })
    })
  })
})
