// The order of the steps of a role change (decision 0014 §13), seen in the statements that reach a real
// database: the effect is worked out and answered without the lock, an agreed change is worked out
// before it, and under it a repeated request is answered before anything else is asked.
import { randomUUID } from 'node:crypto'
import { createKysely, runInProjectScope } from '@qualitek/db/query'
import { withClient } from '@qualitek/db/testing'
import type { Hono } from 'hono'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RoleChange } from '../../../../web/src/api/roles-client.ts'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { call } from '../../test-support/fakes.ts'
import { dataOf, peopledProject, personOf, type Place } from '../../test-support/people-db.ts'
import {
  asking,
  changed,
  codeOf,
  definitionPackages,
  effectOf,
  names,
} from '../../test-support/role-projects.ts'
import { createChangeSlots, type ChangeSlots } from '../change-slots.ts'
import { tamperedPool, whileWaiting } from '../../test-support/waiting.ts'
import type { Page } from '../../test-support/web-page.ts'
import { ROLE_REQUEST_LIMIT, ROLE_REQUESTS_AT_ONCE } from './routes.ts'

let h: DbHarness | undefined
const harness = (): DbHarness => {
  if (h === undefined) throw new Error('harness not ready')
  return h
}
let app: Hono

beforeAll(async () => {
  h = await createDbHarness()
  app = harness().app({ packages: definitionPackages() }).app
})
afterAll(async () => {
  await h?.close()
})

const newPlace = (): Promise<Place> => peopledProject(app)
const RENAME: RoleChange = { kind: 'rename', role: 'clerk', label: names('Desk') }

const LOCK = 'app_definition_lock'
const DOCUMENT = 'select document from definition_version'

/** The page on a connection that writes down what is asked: the lock and the reading of a definition. */
function watched({ user }: Place): {
  readonly page: Page
  readonly asked: () => readonly string[]
} {
  const asked: string[] = []
  const pool = tamperedPool(harness().pool, (text, rows) => {
    asked.push(...[LOCK, DOCUMENT].filter((part) => text.includes(part)))
    return rows
  })
  const kysely = createKysely(pool)
  const made = harness().app({
    packages: definitionPackages(),
    projects: { runScope: (request, fn) => runInProjectScope(kysely, request, fn) },
  })
  return { page: personOf(made.app, user).page, asked: () => asked.splice(0) }
}

describe('the lock', () => {
  it('is not taken for the effect, and not waited for', async () => {
    const place = await newPlace()
    const { projectId } = place
    const { id: patchId } = await changed(place.page, projectId, RENAME)
    const input = await asking(place.page, projectId, { ...RENAME, label: names('Counter') })
    const undo = { id: randomUUID(), patchId, confirmed: null }
    const { page, asked } = watched(place)
    await withClient(harness().db.owner, async (client) => {
      await client.query('begin')
      await client.query('select 1 from project where id = $1 for update', [projectId])
      effectOf(await dataOf(page.changeRole(projectId, input)))
      expect(asked()).not.toContain(LOCK)
      effectOf(await dataOf(page.revertRoleChange(projectId, undo)))
      expect(asked()).not.toContain(LOCK)
      await client.query('rollback')
    })
  })

  it('comes after the change is worked out, once', async () => {
    const place = await newPlace()
    const { projectId } = place
    const { page, asked } = watched(place)
    const input = await asking(place.page, projectId, RENAME)
    const { seen } = effectOf(await dataOf(page.changeRole(projectId, input)))
    // The compiled rights of the version are kept by now: what is read is read for the change.
    asked()
    await dataOf(page.changeRole(projectId, { ...input, confirmed: seen }))
    expect(asked()).toEqual([DOCUMENT, LOCK])

    const undo = { id: randomUUID(), patchId: input.id, confirmed: null }
    const back = effectOf(await dataOf(page.revertRoleChange(projectId, undo)))
    asked()
    await dataOf(page.revertRoleChange(projectId, { ...undo, confirmed: back.seen }))
    expect(asked()).toEqual([DOCUMENT, DOCUMENT, LOCK])
  })
})

/** A server that says when so many changes have asked for a slot: they are under way by then. */
function countingServer(count: number): {
  server: Hono
  allEntered: Promise<void>
  entered: () => number
} {
  const slots = createChangeSlots()
  let entered = 0
  let tell = (): void => undefined
  const allEntered = new Promise<void>((resolve) => {
    tell = resolve
  })
  const changes: ChangeSlots = {
    run: (of, change) => {
      entered += 1
      if (entered === count) tell()
      return slots.run(of, change)
    },
  }
  return {
    server: harness().app({ packages: definitionPackages(), changes }).app,
    allEntered,
    entered: () => entered,
  }
}

describe('requests of one person at the same time', () => {
  it('are three, both routes together; one more is refused at once and costs nothing', async () => {
    const place = await newPlace()
    const { projectId, user } = place
    const input = await asking(place.page, projectId, RENAME)
    const { seen } = effectOf(await dataOf(place.page.changeRole(projectId, input)))
    const { server, allEntered, entered } = countingServer(ROLE_REQUESTS_AT_ONCE)
    const { page } = personOf(server, user)
    const send = (): ReturnType<Page['changeRole']> =>
      page.changeRole(projectId, { ...input, confirmed: seen })
    const late: ReturnType<Page['changeRole']>[] = []
    const undo = { id: randomUUID(), patchId: randomUUID(), confirmed: null }
    const wrong = { ...input, change: { kind: 'remove' } as RoleChange }
    const other = await newPlace()
    const answers = await whileWaiting(
      harness().db,
      projectId,
      () => [send()],
      async () => {
        // The others wait in memory: one change of a person is in the database at a time.
        late.push(...Array.from({ length: ROLE_REQUESTS_AT_ONCE - 1 }, send))
        await allEntered
        // More than the hour has: none of them is counted, and the shape is not looked at.
        for (let i = 0; i < ROLE_REQUEST_LIMIT; i += 1) {
          expect(await codeOf(page.changeRole(projectId, wrong))).toBe('service_busy')
        }
        expect(await codeOf(page.revertRoleChange(projectId, undo))).toBe('service_busy')
        // At once: none of them has asked for a slot and waited there.
        expect(entered()).toBe(ROLE_REQUESTS_AT_ONCE)
        const res = await call(server, `/api/projects/${projectId}/roles/change`, {
          body: wrong,
          cookie: user.cookie,
        })
        expect([res.status, res.headers.get('retry-after')]).toEqual([503, '1'])
        // Reading is not one of them, and nobody else is held up.
        expect(await codeOf(page.projectRoles(projectId))).toBe('ok')
        const theirs = await asking(other.page, other.projectId, RENAME)
        const they = personOf(server, other.user).page
        expect(await codeOf(they.changeRole(other.projectId, theirs))).toBe('ok')
      },
    )
    const all = [...answers, ...(await Promise.all(late))]
    expect(all.map((answer) => answer.ok)).toEqual([true, true, true])
  })

  it('give their place back however they end', async () => {
    const { page, projectId } = await newPlace()
    const input = await asking(page, projectId, RENAME)
    const undo = { id: randomUUID(), patchId: randomUUID(), confirmed: null }
    const wrong = { ...input, change: { kind: 'remove' } as RoleChange }
    for (let i = 0; i <= ROLE_REQUESTS_AT_ONCE; i += 1) {
      expect(await codeOf(page.changeRole(projectId, wrong))).toBe('invalid_change')
      expect(await codeOf(page.revertRoleChange(projectId, undo))).toBe('not_found')
      expect(await codeOf(page.changeRole(randomUUID(), input))).toBe('not_found')
      expect(await codeOf(page.changeRole(projectId, input))).toBe('ok')
    }
  })

  it('and when the work throws', async () => {
    const { page, projectId, user } = await newPlace()
    const input = await asking(page, projectId, RENAME)
    const broken = harness().app({
      packages: definitionPackages(),
      projects: { runScope: () => Promise.reject(new Error('gone')) },
    })
    for (let i = 0; i <= ROLE_REQUESTS_AT_ONCE; i += 1) {
      const answer = personOf(broken.app, user).page.changeRole(projectId, input)
      expect(await codeOf(answer)).toBe('internal_error')
    }
  })
})

describe('under the lock', () => {
  it('a request that is done by now is answered as done, in a project that is archived by now', async () => {
    const place = await newPlace()
    const { page, projectId, user } = place
    const input = await asking(page, projectId, RENAME)
    const { seen } = effectOf(await dataOf(page.changeRole(projectId, input)))
    const impact = {
      action: 'rename',
      change: RENAME,
      role: 'clerk',
      moved: 0,
      cleared: 0,
      revoked: 0,
    }
    const [answer] = await whileWaiting(
      harness().db,
      projectId,
      () => [page.changeRole(projectId, { ...input, confirmed: seen })],
      async (client) => {
        // The other click was faster, and somebody archived the project after it.
        await client.query(
          `with made as (
             insert into definition_version
               (account_id, project_id, version_no, schema_version, document, source, parent_id,
                created_by)
             select account_id, project_id, 2, schema_version, document, 'screen', id, created_by
               from definition_version where id = $2
             returning id, account_id)
           insert into definition_patch
             (id, account_id, project_id, base_version_id, result_version_id, patch, status, impact,
              decided_by, decided_at, created_by)
           select $3, account_id, $1, $2, id, '{"ops": []}', 'applied', $4, $5, now(), $5 from made`,
          [projectId, input.baseVersionId, input.id, impact, user.id],
        )
        await client.query("update project set status = 'archived' where id = $1", [projectId])
      },
    )
    expect(answer).toMatchObject({
      ok: true,
      data: { result: 'applied', change: { id: input.id, action: 'rename', role: 'clerk' } },
    })
  })
})
