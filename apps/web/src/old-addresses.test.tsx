import { describe, expect, it } from 'vitest'
import { messages } from './messages.ts'
import {
  accountPath,
  accountPeoplePath,
  newProjectPath,
  PATHS,
  projectPath,
  projectPeoplePath,
  projectRolesPath,
} from './routing/routing.ts'
import {
  ACCOUNT_A,
  PROJECT_1,
  account,
  installedAnswer,
  projectDetail,
  projectSummary,
} from './test/fixtures.ts'
import {
  fakeApi,
  form,
  heading,
  input,
  mountApp,
  ok,
  setupDom,
  submit,
  type,
  user,
} from './test/harness.tsx'
import { accountPeople, projectPeople } from './test/people-fixtures.ts'
import { projectRoles } from './test/roles-fixtures.ts'

// Decision 0017, "Kabul ölçütleri": no address people have kept stops working, and signing in
// first leads back to it.

const tr = messages.tr
setupDom()

const routes = {
  'GET /api/projects': ok({
    canCreateAccount: true,
    accounts: [account({ projects: [projectSummary()] })],
  }),
  [`GET /api/projects/${PROJECT_1}`]: ok(installedAnswer()),
  [`GET /api/projects/${PROJECT_1}/people`]: ok(projectPeople()),
  [`GET /api/projects/${PROJECT_1}/roles`]: ok(projectRoles()),
  [`GET /api/accounts/${ACCOUNT_A}/people`]: ok(accountPeople()),
}

const PAGES = [
  [PATHS.home, tr.projects_heading],
  [PATHS.accountNew, tr.account_create],
  [PATHS.invite, tr.invite_page_heading],
  [accountPath(ACCOUNT_A), account().name],
  [newProjectPath(ACCOUNT_A), tr.project_new],
  [accountPeoplePath(ACCOUNT_A), tr.account_people_heading],
  [projectPath(PROJECT_1), projectDetail().name],
  [projectPeoplePath(PROJECT_1), tr.project_people_heading],
  [projectRolesPath(PROJECT_1), tr.roles_heading],
] as const

const address = (): string => `${window.location.pathname}${window.location.search}`

describe('every address', () => {
  it.each(PAGES)('%s opens its page', async (path, title) => {
    await mountApp(fakeApi({ ...routes, 'GET /api/auth/me': ok({ user }) }), { path })
    expect(address()).toBe(path)
    expect(heading()).toBe(title)
  })

  it.each(PAGES)('%s is where signing in leads back to', async (path, title) => {
    await mountApp(fakeApi({ ...routes, 'POST /api/auth/login': ok({ user }) }), {
      path: `${PATHS.login}?next=${encodeURIComponent(path)}`,
    })
    type(input(tr.email_label), user.email)
    type(input(tr.password_label), 'uzun-bir-deneme-parolasi')
    await submit(form())
    expect(address()).toBe(path)
    expect(heading()).toBe(title)
  })
})
