// app_lock_records (0026, decision 0019 §4): the one way to lock the rows of records. One order for
// every strength, so that no two writers can lock each other out; the strongest of what is asked;
// waiting or not; and never a row of another project. Two connections; what is held is asked with
// `nowait`, never told from time.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { INVALID_ARGUMENT, codeOf } from './helpers/auth.ts'
import { backendPid } from './helpers/membership.ts'
import { LOCK_NOT_AVAILABLE } from './helpers/people-members.ts'
import { enterScope, lockRecords, newRecords } from './helpers/records.ts'
import type { Ask, Strength } from './helpers/records.ts'
import { buildRow, insertRow, seedTenant } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'
import { eventually } from './helpers/turns.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
/** Two writers, and one that only asks what is held. */
let one: pg.Client
let two: pg.Client
let probe: pg.Client
let tenant: Tenant
let sibling: Tenant
/** Four records in the order of their ids. */
let a: string
let b: string
let c: string
let d: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  one = await db.app()
  two = await db.app()
  probe = await db.owner()
  tenant = await seedTenant(owner)
  sibling = await seedTenant(owner, tenant)
  ;[a = '', b = '', c = '', d = ''] = await newRecords(owner, tenant, 4)
})

afterEach(async () => {
  await Promise.all([one, two].map((client) => client.query('rollback')))
})

afterAll(() => teardown([probe, two, one, owner], db))

const begin = async (client: pg.Client, t: Tenant = tenant): Promise<void> => {
  await client.query('begin')
  await enterScope(client, t)
}

const STRENGTHS = ['key share', 'share', 'no key update', 'update'] as const
/** The lock another connection holds on the row, told from the weakest one it refuses. */
async function heldOn(id: string): Promise<string> {
  const held = { 'key share': 'update', share: 'no key update', 'no key update': 'share' }
  for (const strength of STRENGTHS) {
    const sql = `select 1 from record where id = $1 for ${strength} nowait`
    const code = await codeOf(probe, sql, [id])
    if (code === LOCK_NOT_AVAILABLE) return strength === 'update' ? 'key share' : held[strength]
    expect(code).toBe('ok')
  }
  return 'none'
}
const heldOnAll = async (): Promise<readonly string[]> => {
  const all: string[] = []
  for (const id of [a, b, c, d]) all.push(await heldOn(id))
  return all
}

const waits = (pid: number): Promise<true> =>
  eventually('it waits for a lock', async () => {
    const { rows } = await owner.query<{ waiting: boolean }>(
      `select wait_event_type = 'Lock' as waiting from pg_stat_activity where pid = $1`,
      [pid],
    )
    return rows[0]?.waiting === true ? true : null
  })

describe('what it holds', () => {
  it('of each record what was asked, until the transaction ends', async () => {
    await begin(one)
    const asks: Ask[] = [
      [c, 'key share'],
      [a, 'update'],
      [b, 'no key update'],
    ]
    expect(await lockRecords(one, asks)).toBe(3)
    expect(await heldOnAll()).toEqual(['update', 'no key update', 'key share', 'none'])
    await one.query('commit')
    expect(await heldOnAll()).toEqual(['none', 'none', 'none', 'none'])
  })

  it.each([false, true])('the same with p_wait %s', async (wait) => {
    await begin(one)
    const asks: Ask[] = [
      [d, 'update'],
      [a, 'key share'],
      [b, 'no key update'],
    ]
    expect(await lockRecords(one, asks, wait)).toBe(3)
    expect(await heldOnAll()).toEqual(['key share', 'no key update', 'none', 'update'])
  })

  it.each<[Strength, Strength, string]>([
    ['key share', 'update', 'update'],
    ['update', 'key share', 'update'],
    ['no key update', 'key share', 'no key update'],
    ['key share', 'no key update', 'no key update'],
    ['no key update', 'update', 'update'],
  ])('asked for %s and for %s: the stronger, and counted once', async (first, next, held) => {
    await begin(one)
    const asks: Ask[] = [
      [a, first],
      [b, 'key share'],
      [a, next],
    ]
    expect(await lockRecords(one, asks)).toBe(2)
    expect(await heldOnAll()).toEqual([held, 'key share', 'none', 'none'])
  })

  it('a deleted record too: it may be the one that comes back', async () => {
    const [gone = ''] = await newRecords(owner, tenant, 1, {
      deleted_at: new Date(),
      deleted_by: tenant.userId,
    })
    await begin(one)
    expect(await lockRecords(one, [[gone, 'update']])).toBe(1)
    expect(await heldOn(gone)).toBe('update')
  })

  it('nothing asked, nothing locked', async () => {
    await begin(one)
    expect(await lockRecords(one, [])).toBe(0)
  })
})

describe('what two of them do to each other', () => {
  it('a row that is written while it waits for another one is found in its new place', async () => {
    const [e = '', g = ''] = await newRecords(owner, tenant, 2)
    await begin(two)
    await two.query('select 1 from record where id = $1 for update', [e])
    await begin(one)
    const pid = await backendPid(one)
    const both: Ask[] = [
      [e, 'update'],
      [g, 'update'],
    ]
    const locked = lockRecords(one, both, true)
    await waits(pid)
    // committed at once, by somebody who has nothing to do with the first
    await owner.query('update record set version = version + 1 where id = $1', [g])
    await two.query('update record set version = version + 1 where id = $1', [e])
    await two.query('commit')
    expect(await locked).toBe(2)
    expect([await heldOn(e), await heldOn(g)]).toEqual(['update', 'update'])
  })

  it('one that is opened while it waits for another one is locked as well', async () => {
    const [e = ''] = await newRecords(owner, tenant, 1)
    const last = 'ffffffff-ffff-4fff-bfff-ffffffffffff'
    await begin(two)
    await two.query('select 1 from record where id = $1 for update', [e])
    await begin(one)
    const pid = await backendPid(one)
    const both: Ask[] = [
      [e, 'update'],
      [last, 'update'],
    ]
    const locked = lockRecords(one, both, true)
    await waits(pid)
    await insertRow(owner, 'record', { ...(await buildRow(owner, 'record', tenant)), id: last })
    await two.query('commit')
    expect(await locked).toBe(2)
    expect(await heldOn(last)).toBe('update')
  })

  it.each<[Strength, Strength, 'both' | 'one']>([
    ['key share', 'key share', 'both'],
    // the target of a link is being edited
    ['key share', 'no key update', 'both'],
    ['no key update', 'key share', 'both'],
    // the target is being deleted or renamed
    ['key share', 'update', 'one'],
    ['update', 'key share', 'one'],
    ['no key update', 'no key update', 'one'],
    ['update', 'update', 'one'],
  ])('%s and %s: %s', async (first, next, who) => {
    await begin(one)
    await begin(two)
    await lockRecords(one, [[a, first]])
    const second = await lockRecords(two, [[a, next]]).then(
      () => 'both',
      (error: unknown) => (error as { code?: unknown }).code,
    )
    expect(second).toBe(who === 'both' ? 'both' : LOCK_NOT_AVAILABLE)
  })

  it('without waiting it stops at the first row that is held', async () => {
    await begin(one)
    await begin(two)
    await lockRecords(one, [[b, 'update']])
    await two.query('savepoint s')
    await expect(
      lockRecords(two, [
        [c, 'update'],
        [a, 'update'],
        [b, 'update'],
      ]),
    ).rejects.toMatchObject({ code: LOCK_NOT_AVAILABLE })
    // the row before it goes back with the statement; the caller begins again
    await two.query('rollback to savepoint s')
    expect(await heldOnAll()).toEqual(['none', 'update', 'none', 'none'])
  })
})

describe('one order for all', () => {
  /** Whichever way the list goes and whatever is asked of each: b is held by somebody else. */
  it.each<[string, () => readonly Ask[]]>([
    [
      'the list backwards',
      () => [
        [c, 'update'],
        [b, 'update'],
        [a, 'update'],
      ],
    ],
    [
      'the strongest last',
      () => [
        [c, 'update'],
        [a, 'key share'],
        [b, 'no key update'],
      ],
    ],
    [
      'the strongest first',
      () => [
        [c, 'key share'],
        [b, 'key share'],
        [a, 'update'],
      ],
    ],
  ])('%s: waiting for the second, it has the first and not the third', async (_what, asks) => {
    await begin(one)
    await begin(two)
    await lockRecords(one, [[b, 'update']])
    const pid = await backendPid(two)
    const waiting = lockRecords(two, asks(), true)
    await waits(pid)
    const [first, second, third] = await heldOnAll()
    expect(first).not.toBe('none')
    expect([second, third]).toEqual(['update', 'none'])
    await one.query('commit')
    expect(await waiting).toBe(3)
  })

  it('two that ask for the same records in opposite order never lock each other out', async () => {
    const ids = await newRecords(owner, tenant, 60)
    const strengths: readonly Strength[] = ['update', 'no key update', 'key share']
    const asksOf = (order: readonly string[], shift: number): Ask[] =>
      order.map((id, i) => [id, strengths[(i + shift) % 3] ?? 'update'])
    const run = async (client: pg.Client, asks: readonly Ask[]): Promise<number> => {
      await begin(client)
      const n = await lockRecords(client, asks, true)
      await client.query('commit')
      return n
    }
    for (let round = 0; round < 25; round += 1) {
      const both = await Promise.all([
        run(one, asksOf(ids, round)),
        run(two, asksOf(ids.toReversed(), round + 1)),
      ])
      expect(both).toEqual([60, 60])
    }
  })
})

describe('whose records', () => {
  it('those of the project of the scope: another one is neither locked nor counted', async () => {
    const [theirs = ''] = await newRecords(owner, sibling, 1)
    await begin(one)
    const asks: Ask[] = [
      [theirs, 'update'],
      [a, 'update'],
      [randomUUID(), 'update'],
    ]
    expect(await lockRecords(one, asks)).toBe(1)
    expect(await heldOn(theirs)).toBe('none')
    // held by somebody of that project it is not even waited for
    await begin(two, sibling)
    expect(await lockRecords(two, [[theirs, 'update']])).toBe(1)
    expect(await lockRecords(one, [[theirs, 'update']], true)).toBe(0)
  })

  it('without a scope there is none', async () => {
    await one.query('begin')
    expect(await lockRecords(one, [[a, 'update']])).toBe(0)
    expect(await heldOn(a)).toBe('none')
  })

  it('it runs as the caller, whose temporary tables and types change nothing', async () => {
    const { rows } = await owner.query(
      `select prosecdef as definer, provolatile as v from pg_proc where proname = 'app_lock_records'`,
    )
    expect(rows).toEqual([{ definer: false, v: 'v' }])
    const hijacker = await db.app()
    try {
      await hijacker.query(`create temp table record as select '${randomUUID()}'::uuid as id`)
      for (const type of ['text', 'uuid', 'int4', 'bool'])
        await hijacker.query(`create temp table ${type} (x int)`)
      await begin(hijacker)
      expect(await lockRecords(hijacker, [[a, 'update']])).toBe(1)
      expect(await heldOn(a)).toBe('update')
      await hijacker.query('rollback')
    } finally {
      await hijacker.end()
    }
  })
})

it('refuses what it cannot read, and says which argument', async () => {
  const call = (ids: unknown, strengths: unknown, wait: unknown): Promise<unknown> =>
    one
      .query('select app_lock_records($1::uuid[], $2::text[], $3::boolean)', [ids, strengths, wait])
      .then(
        () => 'answered',
        (error: unknown) => {
          const { code, message } = error as { code: string; message: string }
          return code === INVALID_ARGUMENT ? message.replace('app: invalid argument ', '') : code
        },
      )
  for (const [ids, strengths, wait, argument] of [
    [null, [], true, 'p_record_ids'],
    [[a, null], ['update', 'update'], true, 'p_record_ids'],
    [[a], null, true, 'p_strengths'],
    [[a], [], true, 'p_strengths'],
    [[a], ['update', 'update'], true, 'p_strengths'],
    [[a], [null], true, 'p_strengths'],
    [[a], ['share'], true, 'p_strengths'],
    [[a], ['UPDATE'], true, 'p_strengths'],
    [[a], ['update'], null, 'p_wait'],
  ] as const)
    expect(await call(ids, strengths, wait), JSON.stringify([ids, strengths, wait])).toBe(argument)
})
