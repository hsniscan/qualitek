import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register } from '../src/requests.ts'
import {
  alert,
  box,
  button,
  card,
  confirm,
  expectPage,
  heading,
  expectProject,
  link,
  press,
  row,
  SUBCONTRACTOR_ROLE,
} from '../src/screens.ts'

test.use({ installationName: 'membership' })

const ACCOUNT = 'Üyelik Yapı'
const PROJECT = 'Üyelik Projesi'

test('the owner changes a role and removes the person, who loses the project at once', async ({
  visitor,
}) => {
  const owner = await visitor()
  const guest = await visitor()
  const member = person('Çıkarılan Üye')
  await register(owner, person('Hesap Sahibi'))
  await register(guest, member)
  const project = await openProject(owner, { account: ACCOUNT, project: PROJECT })
  const partyId = await addParty(owner, project, 'Örnek Taşeron', 'subcontractor')
  const choice = { partyId, roleKeys: ['subcon_quality'] }
  const key = await invite(owner, project, member.email, choice)
  await accept(guest, key)
  await guest.page.goto(`/projects/${project.projectId}`)
  await expectPage(guest.page, 'Proje ayarları')
  await expectProject(guest.page, PROJECT)

  await test.step('change the role', async () => {
    const { page } = owner
    await page.goto(`/projects/${project.projectId}/people`)
    const theirs = row(card(page, 'Üyeler'), member.email)
    await expect(theirs).toContainText(SUBCONTRACTOR_ROLE)
    await button(theirs, 'Rol ve tarafı değiştir').click()
    await press(page, 'Salt okunur')
    await press(page, SUBCONTRACTOR_ROLE)
    // Someone of a subcontractor would see everyone's records: asked about before it is saved.
    await button(theirs, 'Kaydet').click()
    await expect(theirs).toContainText('Devam etmek için bu kutuyu işaretleyin.')
    await press(page, 'Bu kişinin bütün tarafların kayıtlarını göreceğini biliyorum.')
    await button(theirs, 'Kaydet').click()
    await expect(theirs).toContainText('Değişiklik kaydedildi.')
    await page.reload()
    await expect(theirs).toContainText('Salt okunur')
    await expect(theirs).not.toContainText(SUBCONTRACTOR_ROLE)
  })

  await test.step('remove from the company account', async () => {
    const { page } = owner
    await page.goto('/')
    await link(card(page, ACCOUNT), 'Firma hesabı').click()
    await expectPage(page, ACCOUNT)
    await expect(row(card(page, 'Kişiler'), member.email)).toContainText('Salt okunur')
    await link(page, 'Kişileri yönet').click()
    await expectPage(page, 'Firma hesabındaki kişiler')
    const theirs = row(card(page, 'Projelerdeki kişiler'), member.email)
    await button(theirs, 'Firma hesabından çıkar').click()
    const title = `${member.name} firma hesabından çıkarılsın mı?`
    await expect(page.getByRole('dialog', { name: title })).toContainText(
      '1 projedeki üyeliği kapanacak.',
    )
    await confirm(page, title, 'Firma hesabından çıkar')
    await expect(page.getByRole('status')).toContainText('Kişi çıkarıldı. Kapanan üyelik: 1.')
    await expect(theirs).toBeHidden()
    await expect(card(page, 'Son değişiklikler')).toContainText(
      `şu kişiyi firma hesabından çıkardı: ${member.name}`,
    )
  })

  await test.step('the project is gone for them', async () => {
    const { page, expectRefusal } = guest
    expectRefusal('404 GET /api/projects/:id')
    await page.reload()
    await expect(alert(page, 'Proje bulunamadı ya da bu projeye erişiminiz yok.')).toBeVisible()
    await expect(page.getByText(PROJECT)).toBeHidden()
    await link(page, 'Projelerime dön').click()
    await expect(heading(page, 'Hoş geldiniz. Nasıl başlıyorsunuz?')).toBeVisible()
  })

  await test.step('the used link says that it was used', async () => {
    const { page } = guest
    await key.use((token) => page.goto(`/invite#${token}`))
    await expect(alert(page, 'Bu davet daha önce kabul edilmiş.')).toBeVisible()
    await expectPage(page, 'Proje daveti')
    await expect(button(page, 'Daveti kabul et')).toBeHidden()
  })
})

test('the only owner cannot be taken away, and the page says why', async ({ visitor }) => {
  const { page, ...rest } = await visitor()
  const owner = person('Tek Sahip')
  await register({ page, ...rest }, owner)
  const { accountId } = await openProject({ page, ...rest }, { account: ACCOUNT, project: PROJECT })
  await page.goto(`/accounts/${accountId}/people`)

  const own = row(card(page, 'Hesap sahipleri'), owner.email)
  for (const name of ['Sahipliği kaldır', 'Firma hesabından çıkar']) {
    await expect(button(own, name)).toBeDisabled()
    await expect(button(own, name)).toHaveAccessibleDescription(/tek sahibi çıkarılamaz/)
    // Closed for the eye and for the program, but a press must do nothing either.
    await button(own, name).click({ force: true })
    await expect(page.getByRole('dialog')).toBeHidden()
  }
  await page.reload()
  await expect(own).toContainText('Siz')
})

test('the owner takes the role of another party only together with that party', async ({
  visitor,
}) => {
  const visit = await visitor()
  const { page } = visit
  const owner = person('Taraf Seçen Sahip')
  await register(visit, owner)
  const project = await openProject(visit, { account: ACCOUNT, project: PROJECT })
  await addParty(visit, project, 'Örnek Taşeron', 'subcontractor')
  await page.goto(`/projects/${project.projectId}/people`)
  const own = row(card(page, 'Üyeler'), owner.email)
  await expect(own).toContainText('Taraf yok')

  await button(own, 'Rol ve tarafı değiştir').click()
  const role = box(page, SUBCONTRACTOR_ROLE)
  await expect(role).toBeDisabled()
  await expect(role).toHaveAccessibleDescription('Bir taraf seçin.')
  await role.click({ force: true })
  await expect(role).not.toBeChecked()

  await own.getByRole('combobox', { name: 'Taraf' }).selectOption('Örnek Taşeron (Taşeron)')
  await press(page, SUBCONTRACTOR_ROLE)
  await button(own, 'Kaydet').click()
  // The owner was the only project manager, and that role does not go with a subcontractor.
  await confirm(page, 'Rol ve tarafı değiştir', 'Kaydet')
  await expect(own).toContainText('Değişiklik kaydedildi.')

  await page.reload()
  await expect(own).toContainText(SUBCONTRACTOR_ROLE)
  await expect(own).toContainText('Örnek Taşeron')
  await expect(own).not.toContainText('Taraf yok')
})
