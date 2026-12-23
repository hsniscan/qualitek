import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register } from '../src/requests.ts'
import { button, card, comeBackToTheTab, heading, link, row } from '../src/screens.ts'

// The list of projects read again: after a failure, and in a tab somebody comes back to (decision
// 0017, sections 5 and 6).

test.use({ installationName: 'project-list' })

const NAMES = { account: 'Örnek Montaj', project: 'Deneme Terminali' }

test('a project joined elsewhere is there when somebody comes back to the tab', async ({
  visitor,
}) => {
  const host = await visitor()
  const guest = await visitor()
  const { page } = guest
  const someone = person('Beklenen Kişi')
  await register(host, person('Başka Sahip'))
  await register(guest, someone)
  const project = await openProject(host, { account: 'Deneme Endüstri', project: 'Numune Sahası' })
  await page.goto('/')
  await expect(heading(page, 'Hoş geldiniz. Nasıl başlıyorsunuz?')).toBeVisible()
  const partyId = await addParty(host, project, 'Örnek Taşeron', 'subcontractor')
  const choice = { partyId, roleKeys: ['subcon_quality'] }
  await accept(guest, await invite(host, project, someone.email, choice))

  await comeBackToTheTab(page)
  await expect(row(card(page, 'Davet edildiğim projeler'), 'Numune Sahası')).toBeVisible()
})

for (const [where, viewport] of [
  ['beside the page', { width: 1280, height: 800 }],
  ['in the panel of a phone', { width: 375, height: 667 }],
] as const) {
  test(`the list of projects ${where} is read again without closing`, async ({ visitor }) => {
    const owner = await visitor({ viewport })
    const { page } = owner
    await register(owner, person('Ayşe Örnek'))
    const project = await openProject(owner, NAMES)
    const opener = page.getByRole('button', { name: `Proje değiştir: ${NAMES.project}, ` })
    const refused = { success: false, data: null, error: { code: 'rate_limited' } }
    owner.expectRefusal('429 GET /api/projects')
    for (const press of ['the mouse', 'the keyboard']) {
      await page.route('**/api/projects', (route) => route.fulfill({ status: 429, json: refused }))
      await page.goto(`/projects/${project.projectId}/m/ndt`)
      if (viewport.width < 900) await button(page, 'Menü').click()
      await opener.click()
      const retry = button(page, 'Yeniden dene')
      await expect(retry).toBeVisible()
      await page.unroute('**/api/projects')
      if (press === 'the mouse') await retry.click()
      else await retry.press('Enter')
      await expect(link(page, NAMES.project), press).toBeVisible()
      await expect(opener, press).toHaveAttribute('aria-expanded', 'true')
      await expect(opener, press).toBeFocused()
    }
  })
}
