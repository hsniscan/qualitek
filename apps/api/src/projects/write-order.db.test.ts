// Many writes and many changes at once, over HTTP on a real database with the server's pool of ten
// connections (decision 0018; the acceptance lines of 4-4c in docs/05, İş 4). No answer here depends
// on how fast the machine is: a request is let go when others have come as far as the test needs,
// and the one time that is measured has far more room than it takes.
import { setTimeout as sleep } from 'node:timers/promises'
import { runInProjectScope } from '@qualitek/db/query'
import { withClient } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { tokenHashFromCookie } from '../auth/session-token.ts'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call } from '../test-support/fakes.ts'
import { failure } from '../test-support/installs.ts'
import {
  memberIdOf,
  newMember,
  newParty,
  peopledProject,
  query,
  type Person,
  type Place,
} from '../test-support/people-db.ts'
import { registerUser } from '../test-support/projects.ts'
import { trialApp, writeTo } from '../test-support/trial-app.ts'
import { CHANGE_SLOTS, createChangeSlots, NestedSlotError } from './change-slots.ts'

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

const records = async (projectId: string): Promise<number> =>
  (await query(harness().db, 'select 1 as n from record where project_id = $1', [projectId])).length

/** Runs `during` while the project is locked as a change locks it: the turn alone, then the row. */
const whileChanging = <T>(projectId: string, during: () => Promise<T>): Promise<T> =>
  withClient(harness().db.owner, async (holder) => {
    await holder.query('begin')
    await holder.query('select pg_advisory_xact_lock(app_project_lock_key($1))', [projectId])
    await holder.query('select 1 from project where id = $1 for no key update', [projectId])
    const result = await during()
    await holder.query('commit')
    return result
  })

/** Far longer than anything takes: only what will never happen is given up. */
const GIVE_UP_MS = 20_000

async function until(what: string, is: () => boolean): Promise<void> {
  const end = performance.now() + GIVE_UP_MS
  while (!is()) {
    if (performance.now() > end) throw new Error(`never: ${what}`)
    await sleep(2)
  }
}

const rename = (
  app: Hono,
  { projectId, user }: Pick<Place, 'projectId' | 'user'>,
  partyId: string,
): Promise<Response> =>
  call(app, `/api/projects/${projectId}/parties/update`, {
    body: { partyId, name: `Taraf ${String(Math.random())}`, kind: 'subcontractor' },
    cookie: user.cookie,
  })

const counted = (statuses: readonly number[]): Readonly<Record<string, number>> =>
  Object.fromEntries([...new Set(statuses)].map((s) => [s, statuses.filter((x) => x === s).length]))

/** What the people of another company do meanwhile: twenty readings at once, all answered. */
async function othersRead(app: Hono, other: Place): Promise<void> {
  const answers = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      call(app, `/api/projects/${other.projectId}${i % 2 === 0 ? '' : '/people'}`, {
        cookie: other.user.cookie,
      }),
    ),
  )
  expect(counted(answers.map((res) => res.status))).toEqual({ 200: 20 })
}

describe('four people write without a pause, 200 ms each', () => {
  it('one of them is taken out in at most 3 tries and 15 seconds, and writes no more', async () => {
    let open = 0
    const app = trialApp(harness(), {
      whileOpen: async () => {
        open += 1
        await sleep(200)
        open -= 1
      },
    })
    const place = await peopledProject(app)
    const partyId = await newParty(place)
    const people: Person[] = []
    for (let i = 0; i < 4; i += 1) {
      const roleKeys = ['sample_viewer']
      people.push(await newMember(app, harness().db, place, { roleKeys, partyId }))
    }
    const [leaving] = people
    if (leaving === undefined) throw new Error('nobody')
    const memberId = await memberIdOf(place, leaving.user)
    let on = true
    const writing = people.map(async ({ user }): Promise<readonly number[]> => {
      let statuses: readonly number[] = []
      while (on && statuses.at(-1) !== 404) {
        statuses = [...statuses, (await writeTo(app, place.projectId, user)).status]
      }
      return statuses
    })
    try {
      await until('four writes under way', () => open === 4)
      const start = performance.now()
      let tries: readonly number[] = []
      while (tries.length < 3 && tries.at(-1) !== 200) {
        const res = await call(app, `/api/projects/${place.projectId}/members/deactivate`, {
          body: { memberId },
          cookie: place.user.cookie,
        })
        tries = [...tries, res.status]
      }
      expect(tries.at(-1)).toBe(200)
      expect(performance.now() - start).toBeLessThan(15_000)
      // Their own next write ends their loop.
      expect((await writing[0])?.at(-1)).toBe(404)
      // The others go on.
      await until('writes afterwards', () => open === 3)
    } finally {
      on = false
    }
    const [mine, ...others] = await Promise.all(writing)
    expect(Object.keys(counted(others.flat()))).toEqual(['201'])
    expect(counted(mine ?? [])[404]).toBe(1)
  })
})

describe('thirty requests for one locked project', () => {
  it('writes: another company reads as always, and when it is over all thirty are written', async () => {
    let refused = 0
    const app = trialApp(harness(), {
      wait: { limitMs: 60_000, onBusy: () => (refused += 1) },
    })
    const [place, other] = [await peopledProject(app), await peopledProject(app)]
    const writes = await whileChanging(place.projectId, async () => {
      const sent = Array.from({ length: 30 }, () => writeTo(app, place.projectId, place.user))
      // As many refusals as writes: by now they wait, and not one of them on a connection of its own.
      await until('thirty refusals', () => refused >= 30)
      await othersRead(app, other)
      return sent
    })
    const answers = await Promise.all(writes)
    expect(counted(answers.map((res) => res.status))).toEqual({ 201: 30 })
    expect(await records(place.projectId)).toBe(30)
  })

  it('changes of one person: another company reads and changes as always, and a colleague comes before the rest', async () => {
    // The first change waits in the database, for as long as the test needs.
    const pool = harness().extraPool({ statementTimeoutMs: 60_000, queryTimeoutMs: 61_000 })
    const app = trialApp(harness(), { pool, changes: createChangeSlots({ waitMs: 60_000 }) })
    const [place, other] = [await peopledProject(app), await peopledProject(app)]
    const [partyId, otherParty] = [await newParty(place), await newParty(other)]
    const room = 1 + CHANGE_SLOTS.queuePerPerson
    const lead = { roleKeys: ['sample_lead'], partyId }
    const colleague = await newMember(app, harness().db, place, lead)
    const done: string[] = []
    const changes = await whileChanging(place.projectId, async () => {
      let turnedAway = 0
      const sent = Array.from({ length: 30 }, async () => {
        const res = await rename(app, place, partyId)
        if (res.status === 503) turnedAway += 1
        else done.push('one of the thirty')
        return res
      })
      await until('the queue is full', () => turnedAway === 30 - room)
      await othersRead(app, other)
      // Not behind the thirty: their project is still locked when this answers.
      expect((await rename(app, other, otherParty)).status).toBe(200)
      // About the same project, by somebody else: the full queue is not theirs.
      const theirs = rename(app, { ...place, user: colleague.user }, partyId).then((res) => {
        done.push('the colleague')
        return res.status
      })
      return { sent, theirs }
    })
    expect(await changes.theirs).toBe(200)
    const answers = await Promise.all(changes.sent)
    // Everybody else goes before a change that waits at most once. The turn of the person with the
    // thirty was before the other company's, so theirs is longer ago than the colleague's coming:
    // the change that was under way, one more, then the colleague, before nineteen that came earlier.
    expect(done.indexOf('the colleague')).toBe(2)
    expect(counted(answers.map((res) => res.status))).toEqual({ 200: room, 503: 30 - room })
    const away = answers.find((res) => res.status === 503)
    expect(away?.headers.get('retry-after')).toBe('1')
    expect(await away?.json()).toEqual(failure('service_busy'))
  })
})

describe('somebody who does not want to be taken out', () => {
  /** More at once than one person may have waiting. */
  const AT_ONCE = 25

  it.each([
    ['a member', 'project', 403],
    ['a member', 'account', 404],
    ['a stranger', 'project', 404],
  ] as const)(
    '%s asks without a pause, about the %s: refused each time, and the owner gets through at once',
    async (who, from, told) => {
      // Only the slots are asked about: a slow machine must not run out of connections or time.
      const pool = harness().extraPool({ connectTimeoutMs: 60_000 })
      const app = trialApp(harness(), { pool, changes: createChangeSlots({ waitMs: 60_000 }) })
      const place = await peopledProject(app)
      const membership = { roleKeys: ['sample_viewer'], partyId: await newParty(place) }
      const { user } = await newMember(app, harness().db, place, membership)
      const memberId = await memberIdOf(place, user)
      /** The one request that takes the member out; everybody here sends the same. */
      const takeOut = async (cookie: string): Promise<number> => {
        const [path, body] =
          from === 'project'
            ? [`/api/projects/${place.projectId}/members/deactivate`, { memberId }]
            : [`/api/accounts/${place.accountId}/people/remove`, { userId: user.id }]
        return (await call(app, path, { body, cookie })).status
      }
      const { cookie } = who === 'a member' ? user : await registerUser(app)
      const statuses: number[] = []
      let on = true
      const asking = Array.from({ length: AT_ONCE }, async () => {
        while (on) statuses.push(await takeOut(cookie))
      })
      try {
        // Requests of their own are turned away already: the queue is as full as it gets.
        await until('a full queue', () => counted(statuses)[503] !== undefined)
        expect(await takeOut(place.user.cookie)).toBe(200)
      } finally {
        on = false
        await Promise.all(asking)
      }
      const seen = counted(statuses)
      expect(seen[told]).toBeGreaterThan(0)
      // Once they are out they are told 404, like a stranger.
      expect(Object.keys(seen).filter((s) => !['403', '404', '503'].includes(s))).toEqual([])
      const [row] = await query<{ active: boolean }>(
        harness().db,
        'select active from project_member where id = $1',
        [memberId],
      )
      expect(row?.active).toBe(false)
    },
  )
})

describe('two colleagues who change one project without a pause, one change at a time', () => {
  it('the owner sends three at once, the last takes somebody out: all three are made', async () => {
    // Not made within this time: they were passed by again and again.
    const changes = createChangeSlots({ waitMs: 30_000 })
    const pool = harness().extraPool({ connectTimeoutMs: 60_000 })
    const app = trialApp(harness(), { pool, changes })
    const place = await peopledProject(app)
    const partyId = await newParty(place)
    const join = (role: string): Promise<Person> =>
      newMember(app, harness().db, place, { roleKeys: [role], partyId })
    const leads = [await join('sample_lead'), await join('sample_lead')]
    const memberId = await memberIdOf(place, (await join('sample_viewer')).user)
    const statuses: number[] = []
    let on = true
    const going = leads.map(async ({ user }) => {
      while (on) statuses.push((await rename(app, { ...place, user }, partyId)).status)
    })
    try {
      await until('both under way', () => statuses.length >= 4)
      const answers = await Promise.all([
        rename(app, place, partyId),
        rename(app, place, partyId),
        call(app, `/api/projects/${place.projectId}/members/deactivate`, {
          body: { memberId },
          cookie: place.user.cookie,
        }),
      ])
      expect(answers.map((res) => res.status)).toEqual([200, 200, 200])
    } finally {
      on = false
      await Promise.all(going)
    }
    expect(Object.keys(counted(statuses))).toEqual(['200'])
  })
})

describe('changes and writes without a pause', () => {
  it('three who change one project and four who write in it: both go on', async () => {
    const app = trialApp(harness())
    const place = await peopledProject(app)
    const partyId = await newParty(place)
    const statuses = { changes: [] as number[], writes: [] as number[] }
    let on = true
    const loop = async (into: number[], send: () => Promise<Response>): Promise<void> => {
      while (on) into.push((await send()).status)
    }
    const all = [
      ...[1, 2, 3].map(() => loop(statuses.changes, () => rename(app, place, partyId))),
      ...[1, 2, 3, 4].map(() =>
        loop(statuses.writes, () => writeTo(app, place.projectId, place.user)),
      ),
    ]
    try {
      await until(
        'twenty of each',
        () => statuses.changes.length >= 20 && statuses.writes.length >= 20,
      )
    } finally {
      on = false
      await Promise.all(all)
    }
    expect(Object.keys(counted(statuses.changes))).toEqual(['200'])
    expect(Object.keys(counted(statuses.writes))).toEqual(['201'])
  })

  it('a slot is not to be had inside a project scope, which may hold a lock and a connection', async () => {
    const app = trialApp(harness())
    const { projectId, user } = await peopledProject(app)
    const tokenHash = tokenHashFromCookie(user.token)
    if (tokenHash === null) throw new Error('no token')
    const slots = createChangeSlots()
    const asked = runInProjectScope(
      harness().kysely,
      { tokenHash, userId: user.id, projectId, mode: 'read' },
      () => slots.run({ key: projectId, person: user.id }, () => Promise.resolve('never')),
    )
    await expect(asked).rejects.toBeInstanceOf(NestedSlotError)
  })
})
