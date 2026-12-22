// Two approvals at the same time on two real connections (decision 0014 §16): the trigger locks
// the record before it looks, so the second approval waits and then sees the first. The tests wait
// for the lock itself (pg_stat_activity), never for a time. And the isolation levels in which
// waiting would not help: refused, for approvals and for every decision that names a party.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { backendPid, untilWaiting } from './helpers/membership.ts'
import { newUser, seedTenant } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'
import {
  closePoint,
  decide,
  invitedPoint,
  newRecord,
  newSides,
  submittedStep,
} from './helpers/steps.ts'
import type { Sides } from './helpers/steps.ts'

let db: ScratchDatabase
let owner: pg.Client
let one: pg.Client
let two: pg.Client
let t: Tenant
let sides: Sides
let y: string
/** The backend of the second connection, read before it is busy. */
let pidOfTwo: number

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  one = await db.app()
  two = await db.app()
  t = await seedTenant(owner)
  sides = await newSides(owner, t)
  y = await newUser(owner)
  pidOfTwo = await backendPid(two)
})

afterAll(() => teardown([one, two, owner], db))

const done = { ok: true, rowCount: 1 }

type Kind = 'step' | 'point'
type Run = (client: pg.Client) => Promise<Outcome>

/** Commits an open step or point; what is returned approves it as y. */
async function open(kind: Kind, party: string, record: string): Promise<Run> {
  if (kind === 'step') {
    const row = await submittedStep(owner, t, { record_id: record })
    const sql = `update step_instance set ${decide('approved')} where id = $1`
    return (client) => attempt(client, sql, [row['id'], y, party])
  }
  const row = await invitedPoint(owner, t, party, { record })
  const sql = `update step_point set ${closePoint('approved')} where id = $1`
  return (client) => attempt(client, sql, [row['id'], y])
}

async function begin(client: pg.Client, level = 'read committed'): Promise<void> {
  await client.query(`begin isolation level ${level}`)
  await client.query(
    `select set_config('app.account_id', $1, true), set_config('app.project_id', $2, true)`,
    [t.accountId, t.projectId],
  )
}

/** Both connections inside the project; whatever happens both end without a transaction. */
async function race(body: () => Promise<void>): Promise<void> {
  await begin(one)
  await begin(two)
  try {
    await body()
  } finally {
    await one.query('rollback')
    await two.query('rollback')
  }
}

describe('two approvals of one person at the same time', () => {
  it.each<[Kind, Kind]>([
    ['step', 'step'],
    ['step', 'point'],
    ['point', 'step'],
    ['point', 'point'],
  ])('a %s and a %s for two parties: the second waits and is refused', async (a, b) => {
    const record = await newRecord(owner, t)
    const first = await open(a, sides.contractor, record)
    const second = await open(b, sides.client, record)
    await race(async () => {
      expect(await first(one)).toMatchObject(done)
      const waiting = second(two)
      await untilWaiting(owner, pidOfTwo)
      await one.query('commit')
      expect(await waiting).toMatchObject({ ok: false, code: PG.twoParties })
    })
  })

  it('when the first is rolled back the second goes through', async () => {
    const record = await newRecord(owner, t)
    const first = await open('step', sides.contractor, record)
    const second = await open('point', sides.client, record)
    await race(async () => {
      expect(await first(one)).toMatchObject(done)
      const waiting = second(two)
      await untilWaiting(owner, pidOfTwo)
      await one.query('rollback')
      expect(await waiting).toMatchObject(done)
    })
  })

  it('approvals of two records do not wait for each other', async () => {
    const first = await open('step', sides.contractor, await newRecord(owner, t))
    const second = await open('step', sides.client, await newRecord(owner, t))
    await race(async () => {
      expect(await first(one)).toMatchObject(done)
      // A wait would end here with 55P03 instead of hanging.
      await two.query(`set local lock_timeout = '10s'`)
      expect(await second(two)).toMatchObject(done)
    })
  })

  it('bulk approvals in opposite orders do not deadlock when the records are locked first', async () => {
    const records = [await newRecord(owner, t), await newRecord(owner, t)]
    const [a, b] = [records[0] ?? '', records[1] ?? '']
    const inOrder = [await open('step', sides.client, a), await open('step', sides.client, b)]
    const reversed = [await open('point', sides.client, b), await open('point', sides.client, a)]
    // Decision 0014 §11: every writer locks its records first, in the order of their ids.
    const lock = `select id from record where id = any($1::uuid[]) order by id for no key update`
    await race(async () => {
      await one.query(lock, [records])
      const waiting = two.query(lock, [records])
      await untilWaiting(owner, pidOfTwo)
      for (const approve of inOrder) expect(await approve(one)).toMatchObject(done)
      await one.query('commit')
      await waiting
      for (const approve of reversed) expect(await approve(two)).toMatchObject(done)
    })
  })
})

describe('isolation level', () => {
  it.each(['repeatable read', 'serializable'])(
    '%s: an approval and a decision for a party are refused (QK012), everything else goes on',
    async (level) => {
      const record = await newRecord(owner, t)
      const step = await open('step', sides.client, record)
      const point = await open('point', sides.client, record)
      const rejected = await submittedStep(owner, t, { record_id: record })
      const waived = await invitedPoint(owner, t, sides.client, { record })
      await begin(one, level)
      try {
        const refused = { ok: false, code: PG.readCommittedRequired }
        expect(await step(one)).toMatchObject(refused)
        expect(await point(one)).toMatchObject(refused)
        // The kind of the party would be read from a snapshot older than the lock.
        expect(
          await attempt(one, `update step_instance set ${decide('rejected')} where id = $1`, [
            rejected['id'],
            y,
            sides.client,
          ]),
        ).toMatchObject(refused)
        const draft = await submittedStep(one, t, { status: 'draft', submitted_at: null })
        for (const [sql, values] of [
          [
            `update step_instance set status = 'submitted', submitted_at = now() where id = $1`,
            [draft['id']],
          ],
          [
            `update step_instance set ${decide('rejected')} where id = $1`,
            [rejected['id'], y, null],
          ],
          [`update step_point set ${closePoint('waived')} where id = $1`, [waived['id'], y]],
        ] as const) {
          expect(await attempt(one, sql, values), sql).toMatchObject(done)
        }
      } finally {
        await one.query('rollback')
      }
    },
  )
})
