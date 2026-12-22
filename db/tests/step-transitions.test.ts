// A state transition names the approval that caused it (decision 0014 §16; N2 of its fourth
// review; 0019_step_decisions.sql): an approved row of the same record, workflow and state, once.
// A transition that needs no approval leaves the column empty. As the application role.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertStatement, newUser, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'
import { approveStep, decide, revoke, submittedStep } from './helpers/steps.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let t: Tenant
let y: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  t = await seedTenant(owner)
  y = await newUser(owner)
})

afterAll(() => teardown([app, owner], db))

const asTenant = <T>(body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: t.accountId, projectId: t.projectId }, body)

const done = { ok: true, rowCount: 1 }
const noSuchApproval = {
  ok: false,
  code: PG.foreignKeyViolation,
  message: expect.stringContaining('state_history_names_approval') as string,
}

async function transition(client: pg.Client, over: Row): Promise<Outcome> {
  const row = { ...(await buildRow(client, 'state_history', t)), ...over }
  return attempt(client, ...insertStatement(client, 'state_history', row))
}

/** The transition an approval row causes. */
const causedBy = (approval: Row): Row => ({
  record_id: approval['record_id'],
  workflow: approval['workflow'],
  to_state: approval['step'],
  step_instance_id: approval['id'],
})

it('an approval causes one transition; without an approval the column is empty', async () => {
  await asTenant(async () => {
    const approval = (await approveStep(app, t, { by: y, party: null })).row
    expect(await transition(app, causedBy(approval))).toMatchObject(done)
    expect(await transition(app, causedBy(approval))).toMatchObject({
      ok: false,
      code: PG.uniqueViolation,
    })
    for (let i = 0; i < 2; i += 1) {
      expect(await transition(app, { to_state: approval['step'] })).toMatchObject(done)
    }
  })
})

it('refuses an approval of another record, workflow or state, and a missing one', async () => {
  await asTenant(async () => {
    const approval = (await approveStep(app, t, { by: y, party: null })).row
    for (const change of [
      { record_id: t.otherRecordId },
      { workflow: 'other_workflow' },
      { to_state: 'other_state' },
      { step_instance_id: randomUUID() },
    ]) {
      expect(
        await transition(app, { ...causedBy(approval), ...change }),
        JSON.stringify(change),
      ).toMatchObject(noSuchApproval)
    }
  })
})

it('refuses a draft, a submitted, a rejected and a revoke row', async () => {
  await asTenant(async () => {
    const draft = await submittedStep(app, t, { status: 'draft', submitted_at: null })
    const pending = await submittedStep(app, t)
    const rejected = await submittedStep(app, t)
    expect(
      await attempt(app, `update step_instance set ${decide('rejected')} where id = $1`, [
        rejected['id'],
        y,
        null,
      ]),
    ).toMatchObject(done)
    const approved = await approveStep(app, t, { by: y, party: null })
    const revoked = await revoke(app, t, approved.row, y)
    expect(revoked).toMatchObject(done)
    for (const [label, row] of [
      ['draft', draft],
      ['submitted', pending],
      ['rejected', rejected],
      ['revoked', revoked.row],
    ] as const) {
      expect(await transition(app, causedBy(row)), label).toMatchObject(noSuchApproval)
    }
  })
})

// The engine writes an approval and its transition in one transaction (0019, section 3).
it('written with its approval, a revoked approval causes no other transition', async () => {
  await asTenant(async () => {
    const approval = (await approveStep(app, t, { by: y, party: null })).row
    expect(await transition(app, causedBy(approval))).toMatchObject(done)
    expect(await revoke(app, t, approval, y)).toMatchObject(done)
    expect(await transition(app, causedBy(approval))).toMatchObject({
      ok: false,
      code: PG.uniqueViolation,
    })
  })
})

it('written later, the database would take it for a revoked approval: the engine must not', async () => {
  // A known limit, pinned so that a change of it is noticed (decision 0014 §16).
  await asTenant(async () => {
    const approval = (await approveStep(app, t, { by: y, party: null })).row
    expect(await revoke(app, t, approval, y)).toMatchObject(done)
    expect(await transition(app, causedBy(approval))).toMatchObject(done)
  })
})

it("refuses another project's approval, for the owner too", async () => {
  const other = await seedTenant(owner)
  await inSession(owner, { accountId: other.accountId, projectId: other.projectId }, async () => {
    const theirs = await approveStep(owner, other, { by: y, party: null })
    expect(theirs).toMatchObject(done)
    expect(
      await transition(owner, { ...causedBy(theirs.row), record_id: t.recordId }),
    ).toMatchObject(noSuchApproval)
  })
})
