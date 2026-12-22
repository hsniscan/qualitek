// A decision or a point's approval at the same time as app_party_update gives the party another
// kind (decision 0014 §16, §11). The triggers take the project row `for share` before they read
// the kind, so it is right even when the writer forgot that lock, and a writer that has it does not
// wait for itself. Real connections; the tests wait for the lock itself, never for a time.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { attempt, createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { extraSession } from './helpers/accounts.ts'
import { backendPid, untilWaiting } from './helpers/membership.ts'
import { partyAdd, partyUpdate } from './helpers/people.ts'
import { buildRow, insertStatement, newUser, seedTenant } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'
import {
  ACTING_ROLES,
  closePoint,
  decide,
  freshStep,
  invitedPoint,
  newRecord,
  submittedStep,
} from './helpers/steps.ts'

let db: ScratchDatabase
let owner: pg.Client
let one: pg.Client
let two: pg.Client
let t: Tenant
let token: Buffer
let y: string
/** The backends, read before they are busy. */
let pids: Readonly<{ one: number; two: number }>

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  one = await db.app()
  two = await db.app()
  t = await seedTenant(owner)
  token = await extraSession(owner, t.userId)
  y = await newUser(owner)
  pids = { one: await backendPid(one), two: await backendPid(two) }
})

afterAll(() => teardown([one, two, owner], db))

const done = { ok: true, rowCount: 1 }

async function begin(client: pg.Client, level = 'read committed'): Promise<void> {
  await client.query(`begin isolation level ${level}`)
  await client.query(
    `select set_config('app.account_id', $1, true), set_config('app.project_id', $2, true)`,
    [t.accountId, t.projectId],
  )
}

/** Both connections in a transaction inside the project; both end without one. */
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

interface Party {
  readonly id: string
  readonly name: string
}

/** A party nothing uses yet, so its kind may still change. */
async function unusedClient(): Promise<Party> {
  const id = randomUUID()
  const party = { id, name: `Taraf ${id}` }
  expect(await partyAdd(owner, token, t.projectId, { ...party, kind: 'client' })).toBe('created')
  return party
}
const toSubcontractor = (client: pg.Client, party: Party): Promise<string> =>
  partyUpdate(client, token, t.projectId, { ...party, kind: 'subcontractor' })

type Decision = (client: pg.Client) => Promise<Outcome>
async function openDecision(status: 'approved' | 'rejected', party: string): Promise<Decision> {
  const row = await submittedStep(owner, t, { record_id: await newRecord(owner, t) })
  return (client) =>
    attempt(client, `update step_instance set ${decide(status)} where id = $1`, [
      row['id'],
      y,
      party,
    ])
}

async function openPoint(party: string): Promise<Decision> {
  const row = await invitedPoint(owner, t, party, { record: await newRecord(owner, t) })
  return (client) =>
    attempt(client, `update step_point set ${closePoint('approved')} where id = $1`, [row['id'], y])
}

/** What decisions say about the party and what the party is. */
async function kinds(party: string): Promise<unknown> {
  const r = await owner.query(
    `select p.kind as party, s.decided_party_kind as decided
       from party as p left join step_instance as s on s.decided_party_id = p.id where p.id = $1`,
    [party],
  )
  return r.rows
}

const lockProject = (client: pg.Client): Promise<unknown> =>
  client.query('select 1 from project where id = $1 for share', [t.projectId])

describe('the writer did not lock the project', () => {
  it.each(['approved', 'rejected'] as const)(
    '%s first: the other waits and answers party_in_use',
    async (status) => {
      const party = await unusedClient()
      const decision = await openDecision(status, party.id)
      await race(async () => {
        expect(await decision(one)).toMatchObject(done)
        const waiting = toSubcontractor(two, party)
        await untilWaiting(owner, pids.two)
        await one.query('commit')
        expect(await waiting).toBe('party_in_use')
      })
      expect(await kinds(party.id)).toEqual([{ party: 'client', decided: 'client' }])
    },
  )

  it.each(['approved', 'rejected'] as const)(
    'the other kind first: %s waits and writes the new one',
    async (status) => {
      const party = await unusedClient()
      const decision = await openDecision(status, party.id)
      await race(async () => {
        expect(await toSubcontractor(two, party)).toBe('updated')
        const waiting = decision(one)
        await untilWaiting(owner, pids.one)
        await two.query('commit')
        expect(await waiting).toMatchObject(done)
        await one.query('commit')
      })
      expect(await kinds(party.id)).toEqual([{ party: 'subcontractor', decided: 'subcontractor' }])
    },
  )

  it('a point opened and approved in one statement: the other waits', async () => {
    const party = await unusedClient()
    const point = {
      ...(await buildRow(owner, 'step_point', t)),
      party_id: party.id,
      status: 'approved',
      acted_by: y,
      acted_at: new Date(),
      acted_role_keys: ACTING_ROLES,
    }
    await race(async () => {
      expect(await attempt(one, ...insertStatement(one, 'step_point', point))).toMatchObject(done)
      const waiting = toSubcontractor(two, party)
      await untilWaiting(owner, pids.two)
      await one.query('commit')
      expect(await waiting).toBe('party_in_use')
    })
  })
})

describe('the writer locked the project first, as every writer must (decision 0014 §11)', () => {
  it('goes through although a party change is already waiting for the project', async () => {
    const party = await unusedClient()
    const decision = await openDecision('approved', party.id)
    await race(async () => {
      await lockProject(one)
      const waiting = toSubcontractor(two, party)
      await untilWaiting(owner, pids.two)
      // The trigger asks for the lock this transaction has; waiting behind the other one would be
      // a deadlock (40P01), or 55P03 here.
      await one.query(`set local lock_timeout = '10s'`)
      expect(await decision(one)).toMatchObject(done)
      await one.query('commit')
      expect(await waiting).toBe('party_in_use')
    })
  })

  it.each<[string, (party: string) => Promise<Decision>]>([
    ['decisions', (party) => openDecision('approved', party)],
    ['approvals of points', openPoint],
  ])('two writers do not wait for each other: %s', async (_label, open) => {
    const first = await open((await unusedClient()).id)
    const second = await open((await unusedClient()).id)
    await race(async () => {
      await lockProject(one)
      expect(await first(one)).toMatchObject(done)
      await two.query(`set local lock_timeout = '10s'`)
      expect(await second(two)).toMatchObject(done)
    })
  })
})

it('writers with and without the lock and party changes, all at once: no deadlock', async () => {
  const ROUNDS = 15
  const parties = [await unusedClient(), await unusedClient(), await unusedClient()]
  const party = (i: number): Party => parties[i % parties.length] ?? { id: '', name: '' }
  const records = [await newRecord(owner, t), await newRecord(owner, t)]
  const outcomes = new Set<string>()
  const lockRecords = `select id from record where id = any($1::uuid[]) order by id
                         for no key update`

  /** Approves a step of each record; a person of its own, so only the locks are in question. */
  const writer = (locks: boolean, people: readonly string[]): Promise<void> =>
    withClient(db.app, async (client) => {
      for (const [i, by] of people.entries()) {
        await begin(client)
        if (locks) {
          await lockProject(client)
          await client.query(lockRecords, [records])
        }
        // Without the locks: one record per transaction, the only case in which that is safe.
        for (const record of locks ? [...records].reverse() : records.slice(i % 2, (i % 2) + 1)) {
          const row = await submittedStep(client, t, { record_id: record, step: freshStep() })
          const outcome = await attempt(
            client,
            `update step_instance set ${decide('approved')} where id = $1`,
            [row['id'], by, party(i).id],
          )
          outcomes.add(outcome.code ?? 'approved')
        }
        await client.query('commit')
      }
    })
  const changer = (): Promise<void> =>
    withClient(db.app, async (client) => {
      for (let i = 0; i < ROUNDS; i += 1) {
        outcomes.add(await toSubcontractor(client, party(i)))
      }
    })
  const runs: (() => Promise<void>)[] = [changer, changer]
  for (const locks of [true, true, false, false]) {
    const people: string[] = []
    for (let i = 0; i < ROUNDS; i += 1) people.push(await newUser(owner))
    runs.push(() => writer(locks, people))
  }
  await Promise.all(runs.map((run) => run()))

  expect([...outcomes].filter((o) => !['approved', 'updated', 'party_in_use'].includes(o))).toEqual(
    [],
  )
  expect(outcomes).toContain('approved')
  const stale = await owner.query(
    `select 1 from step_instance as s join party as p on p.id = s.decided_party_id
      where s.decided_party_kind <> p.kind`,
  )
  expect(stale.rowCount).toBe(0)
})
