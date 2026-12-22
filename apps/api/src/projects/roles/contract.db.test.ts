// The answers of the role routes against the page's own schemas (apps/web/src/api), on a real database:
// the page reads every field that is sent and no other is sent; and what is written to the log of
// everything that can happen to a role change: ids and words of this code, never what was typed.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDbHarness, type DbHarness } from '../../test-support/db-harness.ts'
import { call, captureLogger } from '../../test-support/fakes.ts'
import {
  dataOf,
  emailOf,
  inviteTo,
  newMember,
  newParty,
  peopledProject,
} from '../../test-support/people-db.ts'
import {
  agreed,
  agreedRevert,
  asking,
  changed,
  codeOf,
  CREATE,
  definitionPackages,
  effectOf,
  grantsChange,
  names,
  takenBack,
} from '../../test-support/role-projects.ts'
import { MAX_PROBLEMS } from './replies.ts'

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

describe('the page reads all that is sent', () => {
  it('the roles, an effect, a change and nothing to change', async () => {
    const { app } = harness().app({ packages: definitionPackages() })
    const place = await peopledProject(app)
    const { page, projectId, user } = place
    const party = await newParty(place)
    await newMember(app, harness().db, place, { roleKeys: ['helper'], partyId: party })
    const chief = await newMember(app, harness().db, place, { roleKeys: ['chief'] })
    const path = `/api/projects/${projectId}/roles`
    const sent = async (to: string, cookie: string, body?: object): Promise<unknown> => {
      const res = await call(app, to, { cookie, ...(body === undefined ? {} : { body }) })
      expect(res.headers.get('cache-control')).toBe('no-store')
      return ((await res.json()) as { data: unknown }).data
    }
    await changed(page, projectId, CREATE)
    expect(await dataOf(page.projectRoles(projectId))).toEqual(await sent(path, user.cookie))
    expect(await dataOf(chief.page.projectRoles(projectId))).toEqual(
      await sent(path, chief.user.cookie),
    )

    const changes = [
      { kind: 'remove', role: 'helper' },
      { kind: 'copy', from: 'clerk', label: names('Copy') },
      grantsChange('clerk', { definition: 'view' }, {}),
      grantsChange('clerk', {}),
    ] as const
    for (const change of changes) {
      const input = await asking(page, projectId, change)
      const [read, raw] = [
        await dataOf(page.changeRole(projectId, input)),
        await sent(`${path}/change`, user.cookie, input),
      ]
      expect(read, change.kind).toEqual(raw)
    }
    const input = await asking(page, projectId, CREATE)
    const named = { ...input, change: { ...CREATE, label: names('Another') } }
    const { seen } = effectOf(await dataOf(page.changeRole(projectId, named)))
    const agreement = { ...named, confirmed: seen }
    const first = await dataOf(page.changeRole(projectId, agreement))
    expect(first).toEqual(await sent(`${path}/change`, user.cookie, agreement))
  })

  it('201 for what was done now, 200 for everything else', async () => {
    const { app } = harness().app({ packages: definitionPackages() })
    const { page, projectId, user } = await peopledProject(app)
    const path = `/api/projects/${projectId}/roles`
    const status = async (to: string, body: object): Promise<number> =>
      (await call(app, to, { cookie: user.cookie, body })).status
    const input = await asking(page, projectId, CREATE)
    const { seen } = effectOf(await dataOf(page.changeRole(projectId, input)))
    const agreement = { ...input, confirmed: seen }
    const undo = { id: randomUUID(), patchId: input.id, confirmed: null }
    expect([
      await status(`${path}/change`, input),
      await status(`${path}/change`, agreement),
      await status(`${path}/change`, agreement),
      await status(`${path}/revert`, undo),
    ]).toEqual([200, 201, 200, 200])
    const back = effectOf(await dataOf(page.revertRoleChange(projectId, undo)))
    expect([
      await status(`${path}/revert`, { ...undo, confirmed: back.seen }),
      await status(`${path}/revert`, { ...undo, confirmed: back.seen }),
    ]).toEqual([201, 200])
  })

  it('a body made to keep the server busy gets a short 400, whoever sends it and wherever to', async () => {
    const log = captureLogger()
    const { app } = harness().app({ packages: definitionPackages(), logger: log.logger })
    const [own, other] = [await peopledProject(app), await peopledProject(app)]
    const { baseVersionId } = await asking(own.page, own.projectId, CREATE)
    const grants = JSON.stringify(CREATE.grants)
    const list = (items: string): string =>
      `{"kind":"grants","role":"clerk","grants":${grants.slice(0, -1)},"modules":[${items}]}}`
    // Each just under the 64 KiB of the route.
    const words = Array.from({ length: 10_500 }, (_, i) => `"${i.toString(36).padStart(3, 'a')}"`)
    const changes = [
      list(words.join(',')),
      list(Array.from({ length: 31_000 }, () => '1').join(',')),
      list(`${'['.repeat(30_000)}${']'.repeat(30_000)}`),
      '['.repeat(30_000) + ']'.repeat(30_000),
    ]
    for (const projectId of [own.projectId, other.projectId, randomUUID()]) {
      for (const change of changes) {
        const body = `{"id":"${randomUUID()}","baseVersionId":"${baseVersionId}","change":${change}}`
        const res = await call(app, `/api/projects/${projectId}/roles/change`, {
          body,
          cookie: own.user.cookie,
        })
        const text = await res.text()
        expect(res.status, text.slice(0, 200)).toBe(400)
        expect(JSON.parse(text)).toMatchObject({ error: { code: 'invalid_change' } })
        expect(text.length).toBeLessThan(300)
      }
    }
    expect(log.text()).not.toContain('"level":"error"')
  })

  it('the names nobody knows, as many as fit, are not all told', async () => {
    const { app } = harness().app({ packages: definitionPackages() })
    const { page, projectId, user } = await peopledProject(app)
    const modules = Array.from({ length: 4000 }, (_, i) => `no_${String(i)}`)
    const input = await asking(page, projectId, grantsChange('clerk', { modules }))
    const res = await call(app, `/api/projects/${projectId}/roles/change`, {
      body: input,
      cookie: user.cookie,
    })
    const text = await res.text()
    expect([res.status, JSON.parse(text)]).toMatchObject([
      422,
      { error: { code: 'role_rejected' } },
    ])
    const { error } = JSON.parse(text) as { error: { details: { problems: unknown[] } } }
    expect(error.details.problems).toHaveLength(MAX_PROBLEMS)
    expect(text.length).toBeLessThan(10_000)
  })

  it('the field problems are those of the ids', async () => {
    const { app } = harness().app({ packages: definitionPackages() })
    const { projectId, user } = await peopledProject(app)
    const good = {
      ...{ id: randomUUID(), baseVersionId: randomUUID(), patchId: randomUUID() },
      ...{ change: CREATE, confirmed: null },
    }
    for (const [route, wrong] of [
      ['change', { id: 'x' }],
      ['change', { baseVersionId: null }],
      ['change', { confirmed: 7 }],
      ['revert', { patchId: '' }],
    ] as const) {
      const body = { ...good, ...wrong }
      const res = await call(app, `/api/projects/${projectId}/roles/${route}`, {
        body,
        cookie: user.cookie,
      })
      expect([res.status, await res.json()]).toMatchObject([
        400,
        {
          error: {
            code: 'validation_failed',
            details: { fields: [{ field: 'id', rule: 'invalid' }] },
          },
        },
      ])
    }
  })
})

describe('the log', () => {
  it('has ids, the action and the code; no name, label, address, key or value', async () => {
    const log = captureLogger()
    const { app } = harness().app({ packages: definitionPackages(), logger: log.logger })
    const place = await peopledProject(app)
    const { page, projectId, user } = place
    const party = await newParty(place, 'main_contractor', 'GİZLİ TARAF')
    const person = await newMember(app, harness().db, place, {
      roleKeys: ['helper'],
      partyId: party,
    })
    const guest = await inviteTo(place, party, { roleKeys: ['helper'] })
    const chief = await newMember(app, harness().db, place, { roleKeys: ['chief'] })
    const secret = { tr: 'GİZLİ ROL', en: 'SECRET ROLE' }
    const made = await changed(page, projectId, {
      ...CREATE,
      label: secret,
      description: { tr: 'GİZLİ AÇIKLAMA', en: 'SECRET TEXT' },
    })
    await takenBack(page, projectId, made.id)
    const codes = [
      await codeOf(agreed(page, projectId, { kind: 'remove', role: 'helper' })),
      await codeOf(agreed(page, projectId, { kind: 'remove', role: 'secret_role_id' })),
      await codeOf(agreed(page, projectId, { kind: 'remove', role: 'checker' })),
      await codeOf(
        agreed(page, projectId, { kind: 'copy', from: 'clerk', label: { tr: 'SECRET' } }),
      ),
      await codeOf(agreed(page, projectId, { ...CREATE, label: { en: 'SECRET\u0000' } })),
      await codeOf(agreed(chief.page, projectId, grantsChange('helper', { ai_spend: true }))),
      await codeOf(agreedRevert(page, projectId, made.id)),
    ]
    expect(codes).toEqual([
      ...['role_in_use', 'role_unknown', 'role_has_duty', 'role_rejected', 'invalid_change'],
      ...['role_escalation', 'not_latest'],
    ])
    await dataOf(agreed(page, projectId, { kind: 'remove', role: 'helper', move_to: 'clerk' }))

    const text = log.text()
    const lines = log.lines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .filter(({ message }) => String(message).startsWith('role change'))
    expect(lines[0]).toEqual({
      ...{ time: expect.any(String) as unknown, level: 'info', message: 'role change' },
      ...{ userId: user.id, projectId, patchId: made.id, action: 'create', role: made.role },
      ...{ moved: 0, cleared: 0, revoked: 0, ms: expect.any(Number) as unknown },
    })
    expect(lines.at(-1)).toMatchObject({ action: 'remove', role: 'helper', moved: 1, revoked: 1 })
    const refused = lines.filter(({ level }) => level === 'warn')
    // A body that is not a change is no attempt to change anything: it is not logged.
    expect(refused.map(({ code }) => code)).toEqual(codes.filter((c) => c !== 'invalid_change'))
    expect(refused.find(({ code }) => code === 'role_escalation')).toEqual({
      ...{ time: expect.any(String) as unknown, level: 'warn', message: 'role change refused' },
      ...{ userId: chief.user.id, projectId, patchId: expect.any(String) as unknown },
      ...{ action: 'grants', code: 'role_escalation', reason: 'restricted_role' },
    })
    const secrets = [
      ...[/SECRET/i, /GİZLİ/, /secret_role_id/, /Deneme Kişi/, /Kurulum/, /editable_by/],
      ...[guest.key, guest.email, await emailOf(harness().db, person.user), user.token],
    ]
    for (const secretText of secrets) {
      if (typeof secretText === 'string') expect(text).not.toContain(secretText)
      else expect(text).not.toMatch(secretText)
    }
  })
})
