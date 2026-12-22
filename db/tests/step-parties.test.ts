// One person does not approve one record for two parties (decision 0014 §16,
// 0019_step_decisions.sql). A state that needs an approval is a step_instance row like a step, with
// the state's id in `step`; a party's point is a step_point row. All three count together.
// Statements run as the application role unless said otherwise.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertRow, insertStatement, newUser, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'
import {
  ACTING_ROLES,
  SUBMITTED_AT,
  approvePoint,
  approveStep,
  closePoint,
  decide,
  freshStep,
  invitedPoint,
  newRecord,
  newSides,
  revoke,
  submittedStep,
} from './helpers/steps.ts'
import type { Approval, Sides, Written } from './helpers/steps.ts'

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
const twoParties = { ok: false, code: PG.twoParties }

type Approve = (a: Approval & { readonly party: string }) => Promise<Written>

/** A state's approval followed by the transition it caused, as the engine writes them. */
const approveState: Approve = async (a) => {
  const approval = await approveStep(app, t, { ...a, step: `state_${freshStep()}` })
  if (approval.ok) {
    await insertRow(app, 'state_history', {
      ...(await buildRow(app, 'state_history', t)),
      record_id: approval.row['record_id'],
      to_state: approval.row['step'],
      step_instance_id: approval.row['id'],
    })
  }
  return approval
}

const APPROVALS = {
  step: (a) => approveStep(app, t, a),
  state: approveState,
  point: (a) => approvePoint(app, t, a),
} as const satisfies Record<string, Approve>
type Kind = keyof typeof APPROVALS
const KINDS: readonly Kind[] = ['step', 'state', 'point']
const PAIRS = KINDS.flatMap((first) => KINDS.map((second): [Kind, Kind] => [first, second]))

/** An insert of a row that is approved from the start. */
async function insertApproved(over: Row): Promise<Outcome> {
  const row = {
    ...(await buildRow(app, 'step_instance', t)),
    step: freshStep(),
    status: 'approved',
    submitted_at: SUBMITTED_AT,
    decided_by: y,
    decided_at: new Date(),
    decided_role_keys: ACTING_ROLES,
    ...over,
  }
  return attempt(app, ...insertStatement(app, 'step_instance', row))
}

describe('one person approves a record for one party (QK015)', () => {
  it.each(PAIRS)('a %s for one party, then a %s for another', async (first, second) => {
    await asTenant(async () => {
      expect(await APPROVALS[first]({ by: y, party: sides.contractor })).toMatchObject(done)
      expect(await APPROVALS[second]({ by: y, party: sides.client })).toMatchObject(twoParties)
      // The same person for the same party, and another person for the other party.
      expect(await APPROVALS[second]({ by: y, party: sides.contractor })).toMatchObject(done)
      expect(await APPROVALS[second]({ by: z, party: sides.client })).toMatchObject(done)
    })
  })

  it.each<[string, keyof Sides | null, keyof Sides | null, boolean]>([
    ['no party, then a client', null, 'client', false],
    ['a client, then no party', 'client', null, false],
    ['no party, then the main contractor', null, 'contractor', true],
    ['the main contractor, then no party', 'contractor', null, true],
    ['no party twice', null, null, true],
    ['two parties of the same kind', 'client', 'otherClient', false],
    ['the main contractor, then a subcontractor', 'contractor', 'subcontractor', false],
  ])('%s', async (_label, first, second, allowed) => {
    const party = (side: keyof Sides | null): string | null => (side === null ? null : sides[side])
    await asTenant(async () => {
      expect(await approveStep(app, t, { by: y, party: party(first) })).toMatchObject(done)
      expect(await approveStep(app, t, { by: y, party: party(second) })).toMatchObject(
        allowed ? done : twoParties,
      )
    })
  })

  it('a point and an owner without a party', async () => {
    await asTenant(async () => {
      expect(await approvePoint(app, t, { by: y, party: sides.client })).toMatchObject(done)
      expect(await approveStep(app, t, { by: y, party: null })).toMatchObject(twoParties)
      expect(await approveStep(app, t, { by: z, party: null })).toMatchObject(done)
      expect(await approvePoint(app, t, { by: z, party: sides.client })).toMatchObject(twoParties)
      expect(await approvePoint(app, t, { by: z, party: sides.contractor })).toMatchObject(done)
    })
  })

  it('points of two parties of the same kind', async () => {
    await asTenant(async () => {
      expect(await approvePoint(app, t, { by: y, party: sides.client })).toMatchObject(done)
      expect(await approvePoint(app, t, { by: y, party: sides.otherClient })).toMatchObject(
        twoParties,
      )
    })
  })

  it('another record is another question', async () => {
    await asTenant(async () => {
      const record = await newRecord(app, t)
      expect(await approveStep(app, t, { by: y, party: sides.contractor })).toMatchObject(done)
      expect(await approvePoint(app, t, { by: y, party: sides.contractor })).toMatchObject(done)
      expect(await approveStep(app, t, { by: y, party: sides.client, record })).toMatchObject(done)
      expect(await approvePoint(app, t, { by: y, party: sides.client, record })).toMatchObject(done)
    })
  })

  it('a row inserted already approved is asked too, a step and a point', async () => {
    await asTenant(async () => {
      expect(await approveStep(app, t, { by: y, party: null })).toMatchObject(done)
      expect(await insertApproved({ decided_party_id: sides.client })).toMatchObject(twoParties)
      const point = {
        ...(await buildRow(app, 'step_point', t)),
        party_id: sides.client,
        status: 'approved',
        acted_by: y,
        acted_at: new Date(),
        acted_role_keys: ACTING_ROLES,
      }
      expect(await attempt(app, ...insertStatement(app, 'step_point', point))).toMatchObject(
        twoParties,
      )
    })
  })

  it('two approvals in one statement see each other', async () => {
    await asTenant(async () => {
      const a = (await submittedStep(app, t))['id']
      const b = (await submittedStep(app, t))['id']
      const point = (await invitedPoint(app, t, sides.client))['id']
      expect(
        await attempt(
          app,
          `update step_instance
              set status = 'approved', decided_by = $2, decided_at = now(),
                  decided_role_keys = '{sample_approver}',
                  decided_party_id = case when id = $1 then $3::uuid end
            where id in ($1, $4)`,
          [a, y, sides.client, b],
        ),
      ).toMatchObject(twoParties)
      expect(
        await attempt(
          app,
          `with step as (update step_instance set ${decide('approved')} where id = $1 returning id)
           update step_point set ${closePoint('approved')} from step where step_point.id = $4`,
          [a, y, sides.contractor, point],
        ),
      ).toMatchObject(twoParties)
    })
  })

  it('an id the client chose to equal an earlier approval hides nothing', async () => {
    await asTenant(async () => {
      const point = await approvePoint(app, t, { by: y, party: sides.client })
      expect(await insertApproved({ id: point.row['id'] })).toMatchObject(twoParties)
    })
  })
})

describe('what does not count as an approval', () => {
  it.each<Kind>(['step', 'state'])('a revoked %s', async (kind) => {
    await asTenant(async () => {
      const first = await APPROVALS[kind]({ by: y, party: sides.contractor })
      expect(first).toMatchObject(done)
      expect(await approveStep(app, t, { by: y, party: sides.client })).toMatchObject(twoParties)
      expect(await revoke(app, t, first.row, y)).toMatchObject(done)
      expect(await approveStep(app, t, { by: y, party: sides.client })).toMatchObject(done)
    })
  })

  it('a point of a rejected attempt; until then it counts', async () => {
    await asTenant(async () => {
      const at = await submittedStep(app, t)
      const point = await approvePoint(app, t, { by: y, party: sides.client, attempt: at })
      expect(point).toMatchObject(done)
      expect(await approveStep(app, t, { by: y, party: null })).toMatchObject(twoParties)
      const rejected = await attempt(
        app,
        `update step_instance set ${decide('rejected')} where id = $1`,
        [at['id'], z, null],
      )
      expect(rejected).toMatchObject(done)
      expect(await approveStep(app, t, { by: y, party: null })).toMatchObject(done)
    })
  })

  it('a point of a revoked attempt; while the attempt is approved it counts', async () => {
    await asTenant(async () => {
      const at = await submittedStep(app, t)
      const point = await approvePoint(app, t, { by: y, party: sides.client, attempt: at })
      expect(point).toMatchObject(done)
      const approved = await attempt(
        app,
        `update step_instance set ${decide('approved')} where id = $1`,
        [at['id'], z, null],
      )
      expect(approved).toMatchObject(done)
      expect(await approveStep(app, t, { by: y, party: null })).toMatchObject(twoParties)
      expect(await revoke(app, t, at, z)).toMatchObject(done)
      expect(await approveStep(app, t, { by: y, party: null })).toMatchObject(done)
    })
  })

  it('only that attempt: a revoked one frees nothing of the next', async () => {
    await asTenant(async () => {
      const step = freshStep()
      const first = await approveStep(app, t, { by: z, party: null, step })
      expect(await revoke(app, t, first.row, z)).toMatchObject(done)
      const next = await submittedStep(app, t, { step, attempt_no: 2 })
      const point = await approvePoint(app, t, { by: y, party: sides.client, attempt: next })
      expect(point).toMatchObject(done)
      expect(await approveStep(app, t, { by: y, party: null })).toMatchObject(twoParties)
    })
  })

  const pointUpdate = async (party: string, assignments: string): Promise<Outcome> => {
    const id = (await invitedPoint(app, t, party))['id']
    return attempt(app, `update step_point set ${assignments} where id = $1`, [id, y])
  }
  it.each<[string, (party: string) => Promise<Outcome>]>([
    ['a rejection', (party) => insertApproved({ status: 'rejected', decided_party_id: party })],
    [
      'a revocation',
      async (party) => {
        const theirs = await approveStep(app, t, { by: z, party: null })
        return revoke(app, t, theirs.row, y, party)
      },
    ],
    ['a waived point', (party) => pointUpdate(party, closePoint('waived'))],
    [
      'an attended point',
      (party) => pointUpdate(party, `status = 'attended', attended_by = $2, attended_at = now()`),
    ],
  ])('%s: neither counted nor asked', async (_label, act) => {
    await asTenant(async () => {
      expect(await act(sides.client)).toMatchObject(done)
      // Not counted: the person still approves for the main contractor.
      expect(await approveStep(app, t, { by: y, party: null })).toMatchObject(done)
      // Not asked: and still does this for the client afterwards.
      expect(await act(sides.client)).toMatchObject(done)
    })
  })
})

describe('the rule holds past the application', () => {
  it('for the owner, with session_replication_role = replica', async () => {
    await owner.query('begin')
    try {
      expect(await approveStep(owner, t, { by: y, party: sides.contractor })).toMatchObject(done)
      await owner.query('set local session_replication_role = replica')
      expect(await approveStep(owner, t, { by: y, party: sides.client })).toMatchObject(twoParties)
      expect(await approvePoint(owner, t, { by: y, party: sides.client })).toMatchObject(twoParties)
    } finally {
      await owner.query('rollback')
    }
  })

  it('the refusal names the row and the record, not the person', async () => {
    await asTenant(async () => {
      await approveStep(app, t, { by: y, party: null })
      const refused = await approveStep(app, t, { by: y, party: sides.client })
      expect(refused.message).toContain(String(refused.row['id']))
      expect(refused.message).toContain(t.recordId)
      expect(refused.message).not.toContain(y)
    })
  })
})
