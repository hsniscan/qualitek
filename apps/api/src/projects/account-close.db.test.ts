// Closing a company account and opening it again through the HTTP API, against a real, migrated
// scratch database (decision 0026 §6, S-2). The rules themselves: db/tests/account-close.test.ts.
import type { Hono } from 'hono'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createDbHarness, type DbHarness } from '../test-support/db-harness.ts'
import { call } from '../test-support/fakes.ts'
import {
  asOwner,
  newAccount,
  newProject,
  postAccount,
  projectList,
  registerUser,
  type TestUser,
} from '../test-support/projects.ts'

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

/** The status and the code, or the data. */
async function post(app: Hono, by: TestUser, path: string, body: unknown): Promise<unknown> {
  const res = await call(app, path, { body, cookie: by.cookie })
  const { data, error } = (await res.json()) as { data: unknown; error: { code: string } | null }
  return error === null ? data : [res.status, error.code]
}
const close = (app: Hono, by: TestUser, id: string, name: string): Promise<unknown> =>
  post(app, by, `/api/accounts/${id}/close`, { name })
const reopen = (app: Hono, by: TestUser, id: string): Promise<unknown> =>
  post(app, by, `/api/accounts/${id}/reopen`, {})

it('closes the account, opens another, and takes the first one back when there is room', async () => {
  const { app } = harness().app()
  const boss = await registerUser(app)
  const first = await newAccount(app, boss, 'Birinci Firma')
  const project = await newProject(app, boss, first, 'Proje Bir')

  expect(await close(app, boss, first, 'Birinci Firma')).toEqual([409, 'account_projects_left'])
  const gone = `/api/accounts/${first}/projects/${project}/delete`
  await post(app, boss, gone, { name: 'Proje Bir' })
  expect(await close(app, boss, first, 'İkinci Firma')).toEqual([409, 'name_mismatch'])
  const closed = await close(app, boss, first, ' Birinci  Firma ')
  expect(closed).toEqual({ reopenUntil: expect.stringMatching(/^\d{4}-.*Z$/) as string })
  expect(await close(app, boss, first, 'Birinci Firma')).toEqual(closed)
  expect(await projectList(app, boss)).toMatchObject({
    canCreateAccount: true,
    accounts: [],
    closedAccounts: [{ id: first, name: 'Birinci Firma', ...(closed as object) }],
    deletedProjects: [{ id: project, canRestore: false }],
  })

  const second = await newAccount(app, boss, 'İkinci Firma')
  expect(await reopen(app, boss, first)).toEqual([409, 'account_reopen_limit'])
  await close(app, boss, second, 'İkinci Firma')
  expect(await reopen(app, boss, first)).toEqual({})
  expect(await reopen(app, boss, first)).toEqual({})
  expect(await projectList(app, boss)).toMatchObject({
    canCreateAccount: false,
    accounts: [{ id: first, status: 'active' }],
    closedAccounts: [{ id: second }],
    deletedProjects: [{ id: project, canRestore: true }],
  })
})

it('another owner is told apart from the creator; a stranger is told nothing', async () => {
  const { app } = harness().app()
  const [boss, partner, stranger] = [
    await registerUser(app),
    await registerUser(app),
    await registerUser(app),
  ]
  const id = await newAccount(app, boss, 'Ortak Firma')
  await asOwner(harness().db, [
    [
      `insert into account_member (account_id, user_id, account_role, created_by)
       values ($1, (select id from app_user where id = $2), 'owner', $2)`,
      [id, partner.id],
    ],
  ])
  expect(await close(app, stranger, id, 'Ortak Firma')).toEqual([404, 'not_found'])
  expect(await reopen(app, stranger, id)).toEqual([404, 'not_found'])
  await close(app, partner, id, 'Ortak Firma')
  await newAccount(app, boss, 'Yeni Firma')
  expect(await reopen(app, partner, id)).toEqual([409, 'account_reopen_creator_limit'])
  // Nobody is taken out of it meanwhile, through the page neither.
  const leave = `/api/accounts/${id}/owners/remove`
  expect(await post(app, partner, leave, { userId: boss.id })).toEqual([409, 'account_inactive'])
  await asOwner(harness().db, [
    [`update account set closed_at = now() - interval '720 hours' where id = $1`, [id]],
  ])
  expect(await reopen(app, partner, id)).toEqual([409, 'account_reopen_expired'])
  expect(await projectList(app, partner)).toMatchObject({ accounts: [], closedAccounts: [] })
})

it('five closed within 720 hours: no sixth', async () => {
  const { app } = harness().app()
  const boss = await registerUser(app)
  for (let i = 0; i < 5; i += 1) {
    await close(app, boss, await newAccount(app, boss, 'Kısa Ömürlü'), 'Kısa Ömürlü')
  }
  const res = await postAccount(app, boss, { id: crypto.randomUUID(), name: 'Altıncı' })
  expect(res.status).toBe(409)
  expect(await res.json()).toMatchObject({ error: { code: 'closed_accounts_full' } })
  expect(await projectList(app, boss)).toMatchObject({ canCreateAccount: true })
})
