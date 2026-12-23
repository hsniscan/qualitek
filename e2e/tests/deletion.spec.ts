import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register } from '../src/requests.ts'
import { alert, button, card, confirm, expectPage, expectProject, link } from '../src/screens.ts'

test.use({ installationName: 'deletion' })

const ACCOUNT = 'Silme Yapı'
// Two spaces, as a name pasted from a spreadsheet has them; the screen shows one.
const PROJECT = 'Kuzey  Rıhtımı'
const SHOWN = 'Kuzey Rıhtımı'
/** A day and the time of day: "22 Ocak 2027 14:05". */
const MOMENT = String.raw`\d{1,2} \p{L}+ \d{4} \d{2}:\d{2}`

test('the owner deletes a project and opens it again; a subcontractor reads what became of it', async ({
  visitor,
}) => {
  const owner = await visitor()
  const guest = await visitor()
  const member = person('Taşeron Kalitecisi')
  await register(owner, person('Hesap Sahibi'))
  await register(guest, member)
  const project = await openProject(owner, { account: ACCOUNT, project: PROJECT })
  const partyId = await addParty(owner, project, 'Örnek Taşeron', 'subcontractor')
  await accept(
    guest,
    await invite(owner, project, member.email, { partyId, roleKeys: ['subcon_quality'] }),
  )
  await guest.page.goto(`/projects/${project.projectId}`)
  await expectProject(guest.page, SHOWN)
  const title = `“${SHOWN}” projesi silinsin mi?`

  await test.step('the question: who is in it, and its name written out', async () => {
    const { page } = owner
    await page.goto(`/accounts/${project.accountId}`)
    await expectPage(page, ACCOUNT)
    await button(card(page, 'Projeler'), 'Sil').click()
    const dialog = page.getByRole('dialog', { name: title })
    await expect(dialog).toContainText('Projede 2 kişi ve 1 firma var.')
    await expect(button(dialog, 'Projeyi sil')).toBeDisabled()
    const field = dialog.getByRole('textbox', { name: 'Silmek için projenin adını yazın' })
    await field.fill('Kuzey')
    await expect(button(dialog, 'Projeyi sil')).toBeDisabled()
    await field.fill(SHOWN)
    await confirm(page, title, 'Projeyi sil')
    await expect(page.getByRole('status')).toContainText(`“${SHOWN}” silindi.`)
    await expect(card(page, 'Projeler')).toContainText('Bu firma hesabında henüz proje yok.')
    await expect(card(page, 'Silinen projeler')).toContainText(
      new RegExp(`Geri açmak için son gün: ${MOMENT}\\.`, 'u'),
    )
    await expect(page.getByRole('heading', { name: 'Silinen projeler' })).toBeFocused()
  })

  await test.step('the subcontractor finds it closed, and the note instead of a welcome', async () => {
    const { page, expectRefusal } = guest
    expectRefusal('404 GET /api/projects/:id')
    await page.reload()
    await expect(alert(page, 'Proje bulunamadı ya da bu projeye erişiminiz yok.')).toBeVisible()
    await link(page, 'Projelerime dön').click()
    await expectPage(page, 'Projelerim')
    const note = card(page, 'Silinen projeler')
    await expect(note).toContainText(SHOWN)
    await expect(note).toContainText(ACCOUNT)
    await expect(note).toContainText(
      /Bu projeyi hesap sahibi sildi\. \d{1,2} \p{L}+ \d{4} gününden sonra kalıcı olarak silinir\./u,
    )
    await expect(note.getByRole('link')).toHaveCount(0)
    await expect(note.getByRole('button')).toHaveCount(0)
  })

  await test.step('opened again: everybody is back where they were', async () => {
    const { page } = owner
    await button(card(page, 'Silinen projeler'), 'Geri aç').click()
    await expect(page.getByRole('status')).toContainText(`“${SHOWN}” geri açıldı.`)
    await expect(card(page, 'Silinen projeler')).toBeHidden()
    await expect(link(card(page, 'Projeler'), SHOWN)).toBeFocused()
    await guest.page.reload()
    await link(guest.page, SHOWN).click()
    await expectProject(guest.page, SHOWN)
  })
})
