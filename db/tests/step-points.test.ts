// A party's point (decision 0014 §16, 0019_step_decisions.sql): who attended is written once, who
// closed it is written with the roles they had, and a closed point never changes. Statements run
// as the application role unless said otherwise.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertStatement, newUser, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'
import {
  ACTING_ROLES,
  approveStep,
  closePoint,
  decide,
  freshStep,
  invitedPoint,
  newSides,
  revoke,
  submittedStep,
} from './helpers/steps.ts'
import type { Sides } from './helpers/steps.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let t: Tenant
let sides: Sides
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
const frozen = { ok: false, code: PG.frozenRow }
const refusedBy = (constraint: string): object => ({
  ok: false,
  code: PG.checkViolation,
  message: expect.stringContaining(constraint) as string,
})

const ATTEND = `status = 'attended', attended_by = $2, attended_at = now()`

const update = (assignments: string, values: readonly unknown[]): Promise<Outcome> =>
  attempt(app, `update step_point set ${assignments} where id = $1`, values)

const openPoint = async (): Promise<unknown> => (await invitedPoint(app, t, sides.client))['id']

async function insertPoint(over: Row): Promise<Outcome> {
  const row = { ...(await buildRow(app, 'step_point', t)), ...over }
  return attempt(app, ...insertStatement(app, 'step_point', row))
}

const closed = (status: string, over: Row = {}): Row => ({
  status,
  acted_by: y,
  acted_at: new Date(),
  acted_role_keys: ACTING_ROLES,
  ...over,
})

describe('closing a point', () => {
  it.each(['approved', 'waived'] as const)('%s: no column changes any more', async (status) => {
    await asTenant(async () => {
      const id = await openPoint()
      expect(await update(closePoint(status), [id, y])).toMatchObject(done)
      for (const [sql, values] of [
        [`status = 'invited', acted_by = null, acted_at = null, acted_role_keys = null`, [id]],
        [`status = case status when 'approved' then 'waived' else 'approved' end`, [id]],
        ['acted_by = $2', [id, z]],
        [`acted_role_keys = '{other_role}'`, [id]],
        ['attended_by = $2, attended_at = now()', [id, z]],
        [`note = 'later'`, [id]],
        [`point_type = 'review'`, [id]],
      ] as const) {
        expect(await update(sql, values), sql).toMatchObject(frozen)
      }
    })
  })

  it('the owner cannot change a closed point, even with session_replication_role = replica', async () => {
    await owner.query('begin')
    try {
      const row = { ...(await buildRow(owner, 'step_point', t)), ...closed('approved') }
      await owner.query(...insertStatement(owner, 'step_point', row))
      await owner.query('set local session_replication_role = replica')
      const outcome = await attempt(owner, 'update step_point set party_id = $2 where id = $1', [
        row['id'],
        sides.contractor,
      ])
      expect(outcome).toMatchObject(frozen)
    } finally {
      await owner.query('rollback')
    }
  })

  it('the application cannot give an open point to another party', async () => {
    await asTenant(async () => {
      expect(await update('party_id = $2', [await openPoint(), sides.contractor])).toMatchObject({
        ok: false,
        code: PG.insufficientPrivilege,
      })
    })
  })

  it.each<[string, () => Row]>([
    ['approved without a person, a time and roles', () => ({ status: 'approved' })],
    ['waived without a person, a time and roles', () => ({ status: 'waived' })],
    ['approved without roles', () => closed('approved', { acted_role_keys: null })],
    ['approved without a person', () => closed('approved', { acted_by: null })],
    ['approved without a time', () => closed('approved', { acted_at: null })],
    ['a closing person on an invited point', () => closed('invited')],
    [
      'a closing person on an attended point',
      () => closed('attended', { attended_by: y, attended_at: new Date() }),
    ],
    ['only roles on an invited point', () => ({ acted_role_keys: ACTING_ROLES })],
  ])('refuses %s', async (_label, over) => {
    await asTenant(async () => {
      expect(await insertPoint(over())).toMatchObject(refusedBy('step_point_closed_as'))
    })
  })

  it.each([[[]], [['']], [[null]]])('refuses the role list %j', async (roles) => {
    await asTenant(async () => {
      expect(await insertPoint(closed('approved', { acted_role_keys: roles }))).toMatchObject(
        refusedBy('step_point_acted_role_keys_check'),
      )
    })
  })
})

describe('the attempt of the point (QK016)', () => {
  const closedAttempt = { ok: false, code: PG.closedAttempt }

  /** An attempt that was decided, and what its points hang on. */
  const rejectedAttempt = async (): Promise<Row> => {
    const at = await submittedStep(app, t)
    const sql = `update step_instance set ${decide('rejected')} where id = $1`
    expect(await attempt(app, sql, [at['id'], z, null])).toMatchObject(done)
    return at
  }
  const revokedAttempt = async (): Promise<Row> => {
    const approved = await approveStep(app, t, { by: z, party: null })
    expect(await revoke(app, t, approved.row, z)).toMatchObject(done)
    return approved.row
  }

  it.each([
    ['rejected', rejectedAttempt],
    ['revoked', revokedAttempt],
  ])(
    'of a %s attempt no point is approved, updated or inserted; waiving is free',
    async (_l, make) => {
      await asTenant(async () => {
        const at = await make()
        const id = (await invitedPoint(app, t, sides.client, { attempt: at }))['id']
        expect(await update(closePoint('approved'), [id, y])).toMatchObject(closedAttempt)
        const inserted = closed('approved', { step_instance_id: at['id'] })
        expect(await insertPoint(inserted)).toMatchObject(closedAttempt)
        expect(await update(closePoint('waived'), [id, y])).toMatchObject(done)
      })
    },
  )

  it('the decision may stand on another row of the attempt, the revoke row included', async () => {
    await asTenant(async () => {
      const at = await submittedStep(app, t)
      const twin = await submittedStep(app, t, { step: at['step'] })
      const sql = `update step_instance set ${decide('approved')} where id = $1`
      expect(await attempt(app, sql, [twin['id'], z, null])).toMatchObject(done)
      const revoked = await revoke(app, t, twin, z)
      expect(revoked).toMatchObject(done)
      for (const row of [at, revoked.row]) {
        const id = (await invitedPoint(app, t, sides.client, { attempt: row }))['id']
        expect(await update(closePoint('approved'), [id, y])).toMatchObject(closedAttempt)
      }
    })
  })

  it('an approved attempt still takes them, and so does the attempt after a closed one', async () => {
    await asTenant(async () => {
      const step = freshStep()
      const first = await approveStep(app, t, { by: z, party: null, step })
      const early = (await invitedPoint(app, t, sides.client, { attempt: first.row }))['id']
      expect(await update(closePoint('approved'), [early, y])).toMatchObject(done)
      expect(await revoke(app, t, first.row, z)).toMatchObject(done)
      const next = await submittedStep(app, t, { step, attempt_no: 2 })
      const later = (await invitedPoint(app, t, sides.client, { attempt: next }))['id']
      expect(await update(closePoint('approved'), [later, y])).toMatchObject(done)
      // What was approved in time stays as it was.
      expect(await update(`note = 'later'`, [early])).toMatchObject(frozen)
    })
  })

  it('the owner cannot either, even with session_replication_role = replica', async () => {
    await owner.query('begin')
    try {
      const approved = await approveStep(owner, t, { by: z, party: null })
      expect(await revoke(owner, t, approved.row, z)).toMatchObject(done)
      const point = await invitedPoint(owner, t, sides.client, { attempt: approved.row })
      await owner.query('set local session_replication_role = replica')
      const sql = `update step_point set ${closePoint('approved')} where id = $1`
      expect(await attempt(owner, sql, [point['id'], y])).toMatchObject(closedAttempt)
    } finally {
      await owner.query('rollback')
    }
  })
})

describe('attending a witness point', () => {
  it('attended, then approved: both people stay on the row', async () => {
    await asTenant(async () => {
      const id = await openPoint()
      expect(await update(ATTEND, [id, z])).toMatchObject(done)
      expect(await update(`note = 'seen on site'`, [id])).toMatchObject(done)
      expect(await update(closePoint('approved'), [id, y])).toMatchObject(done)
      const r = await app.query(
        'select status, attended_by, acted_by from step_point where id = $1',
        [id],
      )
      expect(r.rows).toEqual([{ status: 'approved', attended_by: z, acted_by: y }])
    })
  })

  it('who attended and when are written once', async () => {
    await asTenant(async () => {
      const id = await openPoint()
      expect(await update(ATTEND, [id, z])).toMatchObject(done)
      for (const [sql, values] of [
        ['attended_by = $2', [id, y]],
        [`attended_at = attended_at - interval '1 day'`, [id]],
        [`status = 'invited', attended_by = null, attended_at = null`, [id]],
        [`${closePoint('approved')}, attended_by = $2`, [id, y]],
      ] as const) {
        expect(await update(sql, values), sql).toMatchObject({ ok: false, code: PG.writeOnce })
      }
    })
  })

  it.each<[string, () => Row]>([
    ['attended without a person and a time', () => ({ status: 'attended' })],
    ['attended without a time', () => ({ status: 'attended', attended_by: y })],
    ['attended without a person', () => ({ status: 'attended', attended_at: new Date() })],
    ['approved with half an attendance', () => closed('approved', { attended_by: y })],
    ['invited with an attendance', () => ({ attended_by: y, attended_at: new Date() })],
  ])('refuses %s', async (_label, over) => {
    await asTenant(async () => {
      expect(await insertPoint(over())).toMatchObject(refusedBy('step_point_attendance'))
    })
  })
})
