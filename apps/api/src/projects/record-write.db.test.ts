// A route that writes records, against the routes that change who may write and what is installed
// (decision 0011 §4), over HTTP on a real database. No such route exists yet: a trial one, on a test
// app only, is registered as the first real one will be (test-support/trial-app.ts), and its kind
// makes the scope lock. Which of two requests is first is decided by a lock both run into, never by
// time. What the scope itself reads and the locking paths in pairs are in db/tests/scope-lock.test.ts
// and scope-deadlocks.test.ts; many writes and many changes at once are in write-order.db.test.ts.
import type { ProjectWait } from '@qualitek/db/query'
import { withClient } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import type pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call } from '../test-support/fakes.ts'
import { failure, installed, ownedProject, postRevert } from '../test-support/installs.ts'
import {
  memberIdOf,
  newMember,
  newParty,
  peopledProject,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import type { TestUser } from '../test-support/projects.ts'
import { trialApp, writeTo } from '../test-support/trial-app.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}

beforeAll(async () => {
  h = await createDbHarness()
})

afterAll(async () => {
  await h?.close()
})

/** Awaited by the trial route after its work, inside its transaction. */
let whileOpen: () => Promise<void>
/** Whether a write of this test was refused its turn and waits for it in memory. */
let refused: boolean
beforeEach(() => {
  whileOpen = () => Promise.resolve()
  refused = false
})

/**
 * The app with the trial route. A write that is refused its turn waits in memory for as long as it
 * takes and never in the database, so that `untilWaiting` can count everybody who is held up.
 */
const appOn = (pool: pg.Pool = harness().pool, wait: Partial<ProjectWait> = {}): Hono =>
  trialApp(harness(), {
    pool,
    whileOpen: () => whileOpen(),
    wait: {
      limitMs: 60_000,
      queueAfterMs: 60_000,
      onBusy: () => {
        refused = true
      },
      ...wait,
    },
  })

const write = writeTo

const deactivate = (app: Hono, place: Place, memberId: string): Promise<Response> =>
  call(app, `/api/projects/${place.projectId}/members/deactivate`, {
    body: { memberId },
    cookie: place.user.cookie,
  })

const records = async (projectId: string): Promise<number> =>
  (await query(harness().db, 'select 1 as n from record where project_id = $1', [projectId])).length

const isActive = async (projectId: string, user: TestUser): Promise<boolean | undefined> =>
  (
    await query<{ active: boolean }>(
      harness().db,
      'select active from project_member where project_id = $1 and user_id = $2',
      [projectId, user.id],
    )
  )[0]?.active

/** Until this many requests are held up: statements that wait for a lock, and a refused write. */
async function untilWaiting(count: number): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    const [row] = await query<{ n: number }>(
      harness().db,
      `select count(*)::int as n from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`,
    )
    if (row !== undefined && row.n + (refused ? 1 : 0) === count) return
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error(`never ${String(count)} waiting`)
}

/**
 * Runs `during` while the project row is locked, and with `turn` as the paths that change the
 * project lock it. Without it both a write and a change get as far as the row.
 */
const whileLocked = <T>(
  projectId: string,
  during: () => Promise<T>,
  { turn = false } = {},
): Promise<T> =>
  withClient(harness().db.owner, async (holder) => {
    await holder.query('begin')
    if (turn)
      await holder.query('select pg_advisory_xact_lock(app_project_lock_key($1))', [projectId])
    await holder.query('select 1 from project where id = $1 for no key update', [projectId])
    const result = await during()
    await holder.query('commit')
    return result
  })

/** Lets both requests reach the locked project row, in this order, before it is let go. */
async function inOrder(
  projectId: string,
  first: () => Promise<Response>,
  second: () => Promise<Response>,
): Promise<readonly [Response, Response]> {
  const both = await whileLocked(projectId, async () => {
    const one = first()
    await untilWaiting(1)
    const two = second()
    await untilWaiting(2)
    return [one, two] as const
  })
  return Promise.all(both)
}

interface Scene {
  readonly app: Hono
  readonly place: Place
  readonly guest: Person
  readonly party: string
  readonly memberId: string
}

async function scene(): Promise<Scene> {
  const app = appOn()
  const place = await peopledProject(app)
  const party = await newParty(place, 'client')
  const guest = await newMember(app, harness().db, place, {
    roleKeys: ['sample_viewer'],
    partyId: party,
  })
  return { app, place, guest, party, memberId: await memberIdOf(place, guest.user) }
}

describe('a write and taking the writer out', () => {
  const WAYS: readonly (readonly [string, (s: Scene) => Promise<Response>])[] = [
    ['of the project', ({ app, place, memberId }) => deactivate(app, place, memberId)],
    [
      'of the company account',
      ({ app, place, guest }) =>
        call(app, `/api/accounts/${place.accountId}/people/remove`, {
          body: { userId: guest.user.id },
          cookie: place.user.cookie,
        }),
    ],
  ]

  it.each(WAYS)('%s: a write that was first is kept, the next one is 404', async (_name, out) => {
    const s = await scene()
    const { projectId } = s.place
    const send = (): Promise<Response> => write(s.app, projectId, s.guest.user)
    const [written, removed] = await inOrder(projectId, send, () => out(s))
    expect([written.status, removed.status]).toEqual([201, 200])
    expect(await isActive(projectId, s.guest.user)).toBe(false)
    expect(await records(projectId)).toBe(1)
    expect((await send()).status).toBe(404)
    expect(await records(projectId)).toBe(1)
  })

  it.each(WAYS)('%s: a write that waited for it is 404 and writes nothing', async (_name, out) => {
    const s = await scene()
    const { projectId } = s.place
    const send = (): Promise<Response> => write(s.app, projectId, s.guest.user)
    const [removed, refused] = await inOrder(projectId, () => out(s), send)
    expect([removed.status, refused.status]).toEqual([200, 404])
    expect(await refused.json()).toEqual(failure('not_found'))
    expect(await records(projectId)).toBe(0)
  })

  it('a write that waited for a change of roles goes on with the new ones', async () => {
    const s = await scene()
    const { projectId } = s.place
    const change = (): Promise<Response> =>
      call(s.app, `/api/projects/${projectId}/members/update`, {
        body: {
          memberId: s.memberId,
          roleKeys: ['sample_lead'],
          partyId: s.party,
          expectActive: true,
        },
        cookie: s.place.user.cookie,
      })
    const [changed, written] = await inOrder(projectId, change, () =>
      write(s.app, projectId, s.guest.user),
    )
    expect([changed.status, written.status]).toEqual([200, 201])
    expect(await written.json()).toMatchObject({ data: { roleKeys: ['sample_lead'] } })
  })
})

describe('a write and undoing the installation', () => {
  it('the write was first: 409 install_in_use, the record keeps its definition', async () => {
    const app = appOn()
    const own = await ownedProject(app)
    const installId = await installed(app, own, ['base'])
    const [written, undone] = await inOrder(
      own.projectId,
      () => write(app, own.projectId, own.user),
      () => postRevert(app, own.user, own.projectId, installId),
    )
    expect([written.status, undone.status]).toEqual([201, 409])
    expect(await undone.json()).toEqual(failure('install_in_use'))
    expect(await records(own.projectId)).toBe(1)
  })

  it('the undo was first: 409 setup_pending, no record in a project without a definition', async () => {
    const app = appOn()
    const own = await ownedProject(app)
    const installId = await installed(app, own, ['base'])
    const [undone, refused] = await inOrder(
      own.projectId,
      () => postRevert(app, own.user, own.projectId, installId),
      () => write(app, own.projectId, own.user),
    )
    expect([undone.status, refused.status]).toEqual([201, 409])
    expect(await refused.json()).toEqual(failure('setup_pending'))
    expect(await records(own.projectId)).toBe(0)
  })
})

describe('the wait has an end', () => {
  const busy = { status: 503, retryAfter: '1', body: failure('service_busy') }
  const answer = async (res: Response): Promise<unknown> => ({
    status: res.status,
    retryAfter: res.headers.get('retry-after'),
    body: await res.json(),
  })

  it('a write behind a lock that stays: 503 with Retry-After, nothing written; then it works', async () => {
    const { place, guest } = await scene()
    const impatient = appOn(harness().extraPool({ max: 1, statementTimeoutMs: 300 }))
    let ran = 0
    whileOpen = () => {
      ran += 1
      return Promise.resolve()
    }
    await whileLocked(place.projectId, async () => {
      expect(await answer(await write(impatient, place.projectId, guest.user))).toEqual(busy)
    })
    expect([ran, await records(place.projectId)]).toEqual([0, 0])
    // The same connection: nothing of the refused request is left on it.
    expect((await write(impatient, place.projectId, guest.user)).status).toBe(201)
  })

  it('a write behind a change that stays: the same, from memory', async () => {
    const { place, guest } = await scene()
    let ran = 0
    whileOpen = () => {
      ran += 1
      return Promise.resolve()
    }
    const pool = harness().extraPool({ max: 1 })
    const impatient = appOn(pool, { limitMs: 200 })
    await whileLocked(
      place.projectId,
      async () => {
        expect(await answer(await write(impatient, place.projectId, guest.user))).toEqual(busy)
      },
      { turn: true },
    )
    expect([refused, ran, await records(place.projectId)]).toEqual([true, 0, 0])
    expect((await write(impatient, place.projectId, guest.user)).status).toBe(201)
  })

  it('taking out somebody who does not stop writing: 503, they stay; in the first gap they go', async () => {
    const { app, place, guest, memberId } = await scene()
    const { projectId } = place
    const impatient = appOn(harness().extraPool({ statementTimeoutMs: 300 }))
    let letGo: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      letGo = resolve
    })
    const working = new Promise<void>((resolve) => {
      whileOpen = () => {
        resolve()
        return held
      }
    })
    const open = write(app, projectId, guest.user)
    try {
      await working
      expect(await answer(await deactivate(impatient, place, memberId))).toEqual(busy)
      expect(await isActive(projectId, guest.user)).toBe(true)
    } finally {
      letGo()
    }
    expect((await open).status).toBe(201)
    expect((await deactivate(impatient, place, memberId)).status).toBe(200)
    expect((await write(app, projectId, guest.user)).status).toBe(404)
    expect(await records(projectId)).toBe(1)
  })
})
