// A decision carries the roles and the party it was made with (decision 0014 §16,
// 0019_step_decisions.sql): written with the decision or not at all, and the kind of the party is
// written by the trigger. Statements run as the application role unless said otherwise.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertStatement, newUser, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'
import {
  ACTING_ROLES,
  SUBMITTED_AT,
  approveStep,
  freshStep,
  newRecord,
  newSides,
  revoke,
  revokeRow,
} from './helpers/steps.ts'
import type { Sides, Written } from './helpers/steps.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let t: Tenant
let sides: Sides
/** Two people who decide; the tenant's user submits. */
let y: string
let z: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  t = await seedTenant(owner)
  sides = await newSides(owner, t)
  y = await newUser(owner)
  z = await newUser(owner)
})

afterAll(() => teardown([app, owner], db))

const asTenant = <T>(body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: t.accountId, projectId: t.projectId }, body)

const done = { ok: true, rowCount: 1 }
const refusedBy = (constraint: string): object => ({
  ok: false,
  code: PG.checkViolation,
  message: expect.stringContaining(constraint) as string,
})
const incomplete = refusedBy('step_instance_decided_as')

async function insertStep(over: Row): Promise<Written> {
  const row = { ...(await buildRow(app, 'step_instance', t)), step: freshStep(), ...over }
  return { ...(await attempt(app, ...insertStatement(app, 'step_instance', row))), row }
}

const decided = (status: string, over: Row = {}): Row => ({
  status,
  submitted_at: SUBMITTED_AT,
  decided_by: y,
  decided_at: new Date(),
  decided_role_keys: ACTING_ROLES,
  ...over,
})

async function decidedAs(id: unknown): Promise<Row | undefined> {
  const r = await app.query<Row>(
    `select decided_role_keys as roles, decided_party_id as party, decided_party_kind as kind
       from step_instance where id = $1`,
    [id],
  )
  return r.rows[0]
}

it("an approval keeps the roles and the party; the trigger writes the party's kind", async () => {
  await asTenant(async () => {
    for (const [party, kind] of [
      [sides.client, 'client'],
      [sides.subcontractor, 'subcontractor'],
      [sides.contractor, 'main_contractor'],
      // An account owner without a party acts for the main contractor.
      [null, 'main_contractor'],
    ] as const) {
      const approved = await approveStep(app, t, { by: y, party, record: await newRecord(app, t) })
      expect(approved, kind).toMatchObject(done)
      expect(await decidedAs(approved.row['id'])).toEqual({ roles: ACTING_ROLES, party, kind })
    }
  })
})

it('a rejection carries them too, and so does a revocation, with a role of its own list', async () => {
  await asTenant(async () => {
    const rejected = await insertStep(decided('rejected', { decided_party_id: sides.client }))
    expect(rejected).toMatchObject(done)
    expect(await decidedAs(rejected.row['id'])).toEqual({
      roles: ACTING_ROLES,
      party: sides.client,
      kind: 'client',
    })
    // The person who revokes need not be in the approval list (a role of the revoke list only).
    const approved = await approveStep(app, t, { by: y, party: null })
    const revoked = await revoke(app, t, approved.row, z)
    expect(revoked).toMatchObject(done)
    expect(await decidedAs(revoked.row['id'])).toEqual({
      roles: ['sample_revoker'],
      party: null,
      kind: 'main_contractor',
    })
  })
})

it('the application cannot choose the kind: overwritten on insert, no privilege on update', async () => {
  await asTenant(async () => {
    const given = await insertStep(
      decided('approved', {
        decided_party_id: sides.client,
        decided_party_kind: 'main_contractor',
      }),
    )
    expect(given).toMatchObject(done)
    expect(await decidedAs(given.row['id'])).toMatchObject({ kind: 'client' })
    const draft = await insertStep({ decided_party_kind: 'client' })
    expect(draft).toMatchObject(done)
    expect(await decidedAs(draft.row['id'])).toEqual({ roles: null, party: null, kind: null })
    const direct = await attempt(
      app,
      `update step_instance set decided_party_kind = 'client' where id = $1`,
      [draft.row['id']],
    )
    expect(direct).toMatchObject({ ok: false, code: PG.insufficientPrivilege })
  })
})

describe('the decision and what it was made as go together', () => {
  it.each<[string, () => Row]>([
    ['an approval without roles', () => decided('approved', { decided_role_keys: null })],
    ['a rejection without roles', () => decided('rejected', { decided_role_keys: null })],
    ['roles on an undecided row', () => ({ decided_role_keys: ACTING_ROLES })],
    ['a party on an undecided row', () => ({ decided_party_id: sides.client })],
    ['a party that does not exist', () => decided('approved', { decided_party_id: randomUUID() })],
  ])('refuses %s', async (_label, over) => {
    await asTenant(async () => {
      expect(await insertStep(over())).toMatchObject(incomplete)
    })
  })

  it('refuses a revocation without roles', async () => {
    await asTenant(async () => {
      const approved = await approveStep(app, t, { by: y, party: null })
      const over = { ...revokeRow(approved.row, y), decided_role_keys: null }
      expect(await insertStep(over)).toMatchObject(incomplete)
    })
  })

  it.each([[[]], [['']], [[null]], [['sample_approver', null]]])(
    'refuses the role list %j',
    async (roles) => {
      await asTenant(async () => {
        expect(await insertStep(decided('approved', { decided_role_keys: roles }))).toMatchObject(
          refusedBy('step_instance_decided_role_keys_check'),
        )
      })
    },
  )

  it("refuses another project's party, past row level security too", async () => {
    const other = await seedTenant(owner)
    const over = decided('approved', { decided_party_id: other.partyId })
    await asTenant(async () => {
      expect(await insertStep(over)).toMatchObject(incomplete)
    })
    await owner.query('begin')
    try {
      const row = { ...(await buildRow(owner, 'step_instance', t)), ...over }
      const statement = insertStatement(owner, 'step_instance', row)
      // The trigger reads the kind inside the row's own project even for the owner.
      expect(await attempt(owner, ...statement)).toMatchObject(incomplete)
      // And without that check the foreign key refuses it.
      await owner.query('alter table step_instance drop constraint step_instance_decided_as')
      expect(await attempt(owner, ...statement)).toMatchObject({
        ok: false,
        code: PG.foreignKeyViolation,
      })
    } finally {
      await owner.query('rollback')
    }
  })
})
