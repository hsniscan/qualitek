// How long the people pages take with 500 members and 200 parties (decision 0013 §14, 0009): the
// median of five requests stays under 200 ms. A write reads one row back through the same list, so
// it is measured too. Inviting and accepting stay under a second; they are measured first, because a
// project of 500 members and open invitations takes no more of them.
import { randomUUID } from 'node:crypto'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDbHarness, uniqueEmail, type DbHarness } from '../test-support/db-harness.ts'
import { call } from '../test-support/fakes.ts'
import {
  dataOf,
  newParty,
  peoplePackages,
  peopledProject,
  type Place,
} from '../test-support/people-db.ts'
import { asOwner, registerUser } from '../test-support/projects.ts'

const LIMIT_MS = 200
const INVITE_LIMIT_MS = 1000

let h: DbHarness | undefined
let app: Hono
let place: Place

beforeAll(async () => {
  h = await createDbHarness()
  app = h.app({ packages: peoplePackages() }).app
  place = await peopledProject(app)
  await newParty(place)
  const at = [place.accountId, place.projectId, place.user.id]
  await asOwner(h.db, [
    [
      `insert into party (account_id, project_id, key, name, kind, created_by)
       select $1, $2, 'p' || g, 'Örnek Taraf ' || g, 'subcontractor', $3
         from generate_series(1, 199) g`,
      at,
    ],
    [
      `insert into invitation (account_id, project_id, email, role_keys, party_id, token_hash,
                               created_at, expires_at, created_by)
       select $1, $2, 'davet' || g || '@example.test', array['sample_worker'],
              (select id from party where project_id = $2 order by id limit 1),
              sha256(convert_to('davet' || g, 'UTF8')), now() - interval '2 days', now() + interval '5 days', $3
         from generate_series(1, 100) g`,
      at,
    ],
  ])
  await addMembers(350)
})

/** Members until the project has this many, spread over its parties; then fresh statistics. */
async function addMembers(total: number): Promise<void> {
  if (h === undefined) throw new Error('harness not ready')
  await asOwner(h.db, [
    [
      `with there as (
         select count(*)::int as n from project_member where project_id = $2 and active
       ), u as (
         insert into app_user (email, display_name, password_hash, locale)
         select 'uye' || g || '@example.test', 'Örnek Üye ' || g, o.password_hash, 'tr'
           from there cross join generate_series(there.n + 1, $4) g
                cross join app_user o where o.id = $3
         returning id
       ), numbered as (select id, row_number() over () as n from u),
       parties as (select id, row_number() over () as n from party where project_id = $2)
       insert into project_member (account_id, project_id, user_id, role_keys, party_id, created_by)
       select $1, $2, u.id, array['sample_worker'], p.id, $3
         from numbered u join parties p on p.n = u.n % 200 + 1`,
      [place.accountId, place.projectId, place.user.id, total],
    ],
    ['analyze', []],
  ])
}

afterAll(async () => {
  await h?.close()
})

/** The middle of five, after one that warms connections and plans up; printed with all five. */
async function medianOfFive(
  what: string,
  ask: () => Promise<Response>,
  status = 200,
): Promise<number> {
  const times: number[] = []
  for (let i = 0; i < 6; i += 1) {
    const start = performance.now()
    const res = await ask()
    await res.clone().arrayBuffer()
    times.push(performance.now() - start)
    expect(res.status).toBe(status)
  }
  const five = times.slice(1)
  const median = five.toSorted((a, b) => a - b)[2] ?? Number.NaN
  const shown = five.map((t) => t.toFixed(1)).join(', ')
  process.stdout.write(`${what}: median of 5 ${median.toFixed(1)} ms [${shown}]\n`)
  return median
}

describe('inviting and accepting in a project of 350 members, 200 parties, 100 invitations', () => {
  it('each under a second', async () => {
    const [partyId] = (await dataOf(place.page.projectPeople(place.projectId))).parties.map(
      (p) => p.id,
    )
    const guests = await Promise.all(
      Array.from({ length: 6 }, async () => {
        const email = uniqueEmail()
        return { email, user: await registerUser(app, 'Hızlı Kişi', email) }
      }),
    )
    let turn = 0
    const keys: string[] = []
    const inviting = await medianOfFive(
      'POST .../invitations',
      async () => {
        const email = guests[turn]?.email
        turn += 1
        const res = await call(app, `/api/projects/${place.projectId}/invitations`, {
          body: { id: randomUUID(), email, roleKeys: ['sample_worker'], partyId },
          cookie: place.user.cookie,
        })
        const { data } = (await res.clone().json()) as { data: { link: string } }
        keys.push(data.link.split('#')[1] ?? '')
        return res
      },
      201,
    )
    turn = 0
    const accepting = await medianOfFive(
      'POST /api/invitations/accept',
      () => {
        const i = turn
        turn += 1
        const cookie = guests[i]?.user.cookie ?? ''
        return call(app, '/api/invitations/accept', { body: { token: keys[i] }, cookie })
      },
      201,
    )
    expect(inviting).toBeLessThan(INVITE_LIMIT_MS)
    expect(accepting).toBeLessThan(INVITE_LIMIT_MS)
  })
})

describe('500 members, 200 parties, over 100 invitations', () => {
  beforeAll(() => addMembers(500))

  it('the people of the project', async () => {
    const people = await dataOf(place.page.projectPeople(place.projectId))
    const { members, parties, invitations } = people
    expect([members.length, parties.length, invitations.length]).toEqual([500, 200, 106])
    const path = `/api/projects/${place.projectId}/people`
    const ms = await medianOfFive('GET .../people', () =>
      call(app, path, { cookie: place.user.cookie }),
    )
    expect(ms).toBeLessThan(LIMIT_MS)
  })

  it('the people of the account', async () => {
    const { people } = await dataOf(place.page.accountPeople(place.accountId))
    expect(people).toHaveLength(500)
    const ms = await medianOfFive('GET /api/accounts/:id/people', () =>
      call(app, `/api/accounts/${place.accountId}/people`, { cookie: place.user.cookie }),
    )
    expect(ms).toBeLessThan(LIMIT_MS)
  })

  it('a change of one member', async () => {
    const { members } = await dataOf(place.page.projectPeople(place.projectId))
    const member = members.find((m) => m.userId !== place.user.id)
    if (member === undefined) throw new Error('no member')
    let turn = 0
    const ms = await medianOfFive('POST .../members/update', () => {
      turn += 1
      const roleKeys = turn % 2 === 0 ? ['sample_worker'] : ['sample_viewer']
      return call(app, `/api/projects/${place.projectId}/members/update`, {
        body: { memberId: member.id, roleKeys, partyId: member.partyId, expectActive: true },
        cookie: place.user.cookie,
      })
    })
    expect(ms).toBeLessThan(LIMIT_MS)
  })
})
