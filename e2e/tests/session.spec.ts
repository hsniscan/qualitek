import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { endSession, openProject, register } from '../src/requests.ts'
import {
  alert,
  card,
  expectPage,
  expectPath,
  heading,
  expectSignedInAs,
  expectProject,
  link,
  menu,
  signIn,
  signOut,
} from '../src/screens.ts'

test.use({ installationName: 'session' })

const PROJECT = 'Oturum Projesi'

test('after signing out by choice the next person lands on their own home page', async ({
  visitor,
}) => {
  const first = person('Birinci Kişi')
  const second = person('İkinci Kişi')
  await register(await visitor(), second)
  const shared = await visitor()
  const { page } = shared
  await register(shared, first)
  const { projectId } = await openProject(shared, { account: 'Oturum Yapı', project: PROJECT })
  await page.goto(`/projects/${projectId}`)
  await expectPage(page, 'Weld log')
  await expectProject(page, PROJECT)
  // What the table still asks for when the session ends is refused, and that is not what is looked at here.
  await expect(page.locator('main').getByRole('status')).toHaveText('0 kayıt')
  await expect(page.locator('main')).toContainText('Bu tabloda henüz kayıt yok.')

  await signOut(page)
  await expectPage(page, 'Giriş yap')
  await expectPath(page, '/login')
  await signIn(page, second)

  await expectPath(page, '/')
  await expectSignedInAs(page, second)
  await expect(heading(page, 'Hoş geldiniz. Nasıl başlıyorsunuz?')).toBeVisible()
  await expect(page.getByText(PROJECT)).toBeHidden()
})

test('when the session ends by itself, signing in again leads back to the same page', async ({
  visitor,
}) => {
  const someone = person('Oturumu Düşen')
  const only = await visitor()
  const { page, expectRefusal } = only
  await register(only, someone)
  const { projectId } = await openProject(only, { account: 'Oturum Yapı', project: PROJECT })
  await page.goto(`/projects/${projectId}/people`)
  await expect(card(page, 'Üyeler')).toBeVisible()

  await endSession(only)
  // Between the pages of a project nothing is asked for what the menu knows; the roles are.
  expectRefusal('401 GET /api/projects/:id/roles')
  await link(menu(page), 'Roller').click()

  await expect(alert(page, 'Oturumunuz sona erdi. Yeniden giriş yapın.')).toBeVisible()
  await expectPath(page, `/login?next=${encodeURIComponent(`/projects/${projectId}/roles`)}`)
  await signIn(page, someone)
  await expectPage(page, 'Roller')
  await expectPath(page, `/projects/${projectId}/roles`)
  await expectProject(page, PROJECT)
})
