import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, keyOf, openProject, register } from '../src/requests.ts'
import type { Secret } from '../src/secret.ts'
import type { Visitor } from '../src/visitor.ts'
import {
  box,
  button,
  card,
  confirm,
  expectPage,
  expectPath,
  expectProject,
  link,
  linkField,
  menu,
  press,
  registerOnScreen,
  row,
} from '../src/screens.ts'

// The six steps the project owner tries (decision 0014, "Deneme senaryosu"), with the ready packages.
// Each test starts from a project of its own, so that none of them is long on a slow machine.

test.use({ installationName: 'roles' })

const NIGHT = 'Gece vardiyası inspektörü'
const INSPECTOR = 'İnspektör'
const ENGINEER = 'Kalite mühendisi'
const MANAGER = 'Proje yöneticisi'

/** The line of a role in the list; its name stands before the number of people. */
const inList = (page: Page, name: string): Locator =>
  page
    .getByRole('list', { name: 'Projedeki roller' })
    .getByRole('button', { name: new RegExp(`^${name} `) })
const openRole = async (page: Page, name: string): Promise<Locator> => {
  await inList(page, name).click()
  return card(page, name)
}
const question = (page: Page, title: string): Locator =>
  page.getByRole('dialog', { name: title, exact: true })
const said = (page: Page, text: string): Promise<void> =>
  expect(page.getByRole('status').filter({ hasText: text })).toBeVisible()

/** Step 2: copy, name, close the boxes for files, save once. */
async function copyInspector(page: Page): Promise<Locator> {
  await button(await openRole(page, INSPECTOR), 'Kopyala').click()
  const form = card(page, `“${INSPECTOR}” rolünün kopyası`)
  await form.getByRole('textbox', { name: 'Rolün adı', exact: true }).fill(NIGHT)
  const everywhere = form.getByRole('group', { name: 'Görünen bütün tablolarda' })
  const files = everywhere.getByRole('checkbox', { name: 'Dışa aktarma' })
  // Some tables have it: one press takes it from all of them.
  await expect(files).toBeChecked({ indeterminate: true })
  await files.click()
  await expect(files).not.toBeChecked()
  await button(form, 'Kaydet').click()
  return question(page, `“${NIGHT}” rolü açılsın mı?`)
}

async function openRoles(owner: Visitor): Promise<string> {
  await register(owner, person('Proje Sahibi'))
  const project = await openProject(owner, { account: 'Rol Yapı', project: 'Rol Projesi' })
  await owner.page.goto(`/projects/${project.projectId}`)
  await link(menu(owner.page), 'Roller').click()
  await expectPage(owner.page, 'Roller')
  return project.projectId
}

test('a role is copied, saved once and taken back (steps 1 to 3)', async ({ visitor }) => {
  const owner = await visitor()
  const { page } = owner
  const projectId = await openRoles(owner)

  await test.step('1. the roles, and what the first change ends', async () => {
    await expectPath(page, `/projects/${projectId}/roles`)
    await expect(page.getByRole('list', { name: 'Projedeki roller' })).toContainText(ENGINEER)
    await expect(page.getByText('paket kurulumu artık geri alınamaz')).toBeVisible()
  })

  await test.step('2. a copy without files, saved once', async () => {
    const dialog = await copyInspector(page)
    await expect(dialog).toContainText('Yeni rolün yetkileri')
    await expect(dialog).toContainText('Görme')
    await expect(dialog).not.toContainText('Dışa aktarma')
    await expect(dialog).toContainText('Kopyalanmayan görevler')
    await expect(dialog).toContainText('paket kurulumu artık geri alınamaz')
    await confirm(page, `“${NIGHT}” rolü açılsın mı?`, 'Onayla ve kaydet')
    await said(page, 'Rol kaydedildi.')
    await expect(inList(page, NIGHT)).toHaveAttribute('aria-current', 'true')
    await expect(card(page, NIGHT)).toContainText('Bu projede açıldı')
  })

  await test.step('3. undone: the new role is gone', async () => {
    await button(page, 'Geri al').click()
    await expect(question(page, 'Son değişiklik geri alınsın mı?')).toContainText(
      'Geri alınan değişiklik yeniden getirilemez',
    )
    await confirm(page, 'Son değişiklik geri alınsın mı?', 'Geri al')
    await said(page, 'Son rol değişikliği geri alındı.')
    await expect(inList(page, NIGHT)).toBeHidden()
    await expect(button(page, 'Geri al')).toBeHidden()
  })
})

/** Step 4: a party, then an invitation with the new role; the link goes to the other person. */
async function inviteOnScreen(page: Page, email: string): Promise<Secret> {
  await link(menu(page), 'Kişiler ve davet').click()
  const parties = card(page, 'Taraflar')
  await button(parties, 'Taraf ekle').click()
  await parties.getByRole('textbox', { name: 'Taraf adı' }).fill('Deneme Yüklenici')
  await parties.getByRole('combobox', { name: 'Taraf türü' }).selectOption('Ana yüklenici')
  await button(parties, 'Taraf ekle').click()
  await expect(row(parties, 'Deneme Yüklenici')).toBeVisible()
  await button(page, 'Davet et').click()
  const form = card(page, 'Projeye davet et')
  await form.getByRole('textbox', { name: 'E-posta' }).fill(email)
  await form
    .getByRole('combobox', { name: 'Taraf' })
    .selectOption('Deneme Yüklenici (Ana yüklenici)')
  await press(page, NIGHT)
  await button(form, 'Davet oluştur').click()
  return keyOf(await linkField(page).inputValue())
}

test('a role somebody has asks where they go when it is removed (step 4)', async ({ visitor }) => {
  const owner = await visitor()
  const { page } = owner
  const member = person('Deneme İnspektörü')
  await openRoles(owner)
  await copyInspector(page)
  await confirm(page, `“${NIGHT}” rolü açılsın mı?`, 'Onayla ve kaydet')
  const key = await inviteOnScreen(page, member.email)

  await test.step('the invited person joins in a window of their own', async () => {
    const { page: other } = await visitor()
    await key.use((token) => other.goto(`/invite#${token}`))
    await link(other, 'Hesap oluştur').click()
    await registerOnScreen(other, member, member.email)
    await button(other, 'Daveti kabul et').click()
    await expectPage(other, 'Proje ayarları')
    await expectProject(other, 'Rol Projesi')
  })

  await test.step('the role is removed, and they move to the inspectors', async () => {
    await link(menu(page), 'Roller').click()
    await expect(inList(page, NIGHT)).toContainText('1 kişi')
    await button(await openRole(page, NIGHT), 'Rolü kaldır').click()
    const dialog = question(page, `“${NIGHT}” rolü kaldırılsın mı?`)
    const target = dialog.getByRole('combobox', {
      name: 'Bu rolü taşıyan üyeler (1) hangi role geçsin?',
    })
    await expect(target).toBeVisible()
    await expect(button(dialog, 'Rolü kaldır')).toBeDisabled()
    // An agreement is about what was read: with the summary of another target it is no agreement.
    const summary = page.waitForResponse((answer) => answer.url().endsWith('/roles/change'))
    await target.selectOption('Salt okunur')
    const { data } = (await (await summary).json()) as { data: { seen: string } }
    await expect(dialog).toContainText('Hepsi “Salt okunur” rolüne taşınır.')
    await target.selectOption(INSPECTOR)
    await expect(dialog).toContainText(`Hepsi “${INSPECTOR}” rolüne taşınır.`)
    owner.expectRefusal('409 POST /api/projects/:id/roles/change')
    await page.route(
      '**/roles/change',
      (route) => {
        const sent = route.request().postDataJSON() as object
        return route.continue({ postData: { ...sent, confirmed: data.seen } })
      },
      { times: 1 },
    )
    await button(dialog, 'Rolü kaldır').click()
    await expect(dialog).toContainText('Yeni özete bakıp yeniden onaylayın.')
    await expect(target.locator('option:checked')).toHaveText(INSPECTOR)
    await expect(dialog).toContainText(`Hepsi “${INSPECTOR}” rolüne taşınır.`)
    await confirm(page, `“${NIGHT}” rolü kaldırılsın mı?`, 'Rolü kaldır')
    await said(page, 'Rol kaldırıldı.')
    await expect(inList(page, NIGHT)).toBeHidden()
    await expect(inList(page, INSPECTOR)).toContainText('1 kişi')
  })
})

test('a role that is needed stays, and the page says where (step 5)', async ({ visitor }) => {
  const owner = await visitor()
  const { page } = owner
  await openRoles(owner)
  const role = await openRole(page, ENGINEER)
  const remove = button(role, 'Rolü kaldır')
  await expect(remove).toBeDisabled()
  await expect(remove).toHaveAccessibleDescription(/yerine başka rol konmamış görevlerde/)
  await remove.click({ force: true })
  await expect(page.getByRole('dialog')).toBeHidden()
  await role.getByText('Kaldırılmasını engelleyen görevler (19)').click()
  await expect(role).toContainText('Fit-up ve kaynak muayenesi › Kaynak muayenesi')
})

test('a link shows no right to change it where the role does not see its records', async ({
  visitor,
}) => {
  const owner = await visitor()
  const { page } = owner
  await openRoles(owner)
  const role = await openRole(page, 'Üçüncü taraf muayene')
  await role.getByRole('searchbox').fill('uygunsuzluk')
  await role.getByRole('button', { name: /^Gözlem \/ uygunsuzluk Alanlar/ }).click()
  for (const [name, table] of [
    ['Hat', 'Hat'],
    ['İzometri', 'İzometri'],
  ] as const) {
    const change = box(page, `${name}: değiştirme`)
    await expect(change).not.toBeChecked()
    await expect(change).toBeDisabled()
    await expect(change).toHaveAccessibleDescription(
      new RegExp(`rol “${table}” tablosunu görmediği için`),
    )
  }
  // Nothing was changed by showing it so.
  await expect(button(page, 'Kaydet')).toBeHidden()
})

test('a project manager meets locked roles, and what only the owner undoes (step 6)', async ({
  visitor,
}) => {
  const owner = await visitor()
  const guest = await visitor()
  const { page } = owner
  const member = person('Deneme Yöneticisi')
  await register(guest, member)
  const projectId = await openRoles(owner)
  const project = { projectId, accountId: '', account: '', name: 'Rol Projesi' }
  const partyId = await addParty(owner, project, 'Örnek Ana Yüklenici', 'main_contractor')
  const choice = { partyId, roleKeys: ['read_only'] }
  await accept(guest, await invite(owner, project, member.email, choice))

  await test.step('6. a project manager sees that role locked', async () => {
    await page.goto(`/projects/${project.projectId}/people`)
    const theirs = row(card(page, 'Üyeler'), member.email)
    await button(theirs, 'Rol ve tarafı değiştir').click()
    await press(page, 'Salt okunur')
    await press(page, MANAGER)
    await button(theirs, 'Kaydet').click()
    await expect(theirs).toContainText('Değişiklik kaydedildi.')

    const { page: other } = guest
    await other.goto(`/projects/${project.projectId}/roles`)
    await expect(inList(other, MANAGER)).toContainText('Kilitli')
    const role = await openRole(other, MANAGER)
    await expect(role).toContainText('Bu rol kilitli')
    for (const name of ['Adını değiştir', 'Rolü kaldır']) {
      await expect(button(role, name)).toBeDisabled()
      await expect(button(role, name)).toHaveAccessibleDescription(/yalnız hesap sahibi/)
    }
    const files = role
      .getByRole('group', { name: 'Görünen bütün tablolarda' })
      .getByRole('checkbox', { name: 'Dışa aktarma' })
    await expect(files).toBeDisabled()
    // Another role is open to them, but for what they do not have themselves.
    await openRole(other, INSPECTOR)
    await expect(box(other, 'Weld log')).toBeEnabled()
    const people = box(other, 'Kişileri davet etme ve yönetme')
    await expect(people).toBeDisabled()
    await expect(people).toHaveAccessibleDescription(/yalnız hesap sahibi verir/)
  })

  await test.step('7. what a project manager closes and cannot give back, only the owner undoes', async () => {
    const { page: other } = guest
    const role = await openRole(other, ENGINEER)
    await role.getByRole('searchbox').fill('RT kategorisi')
    // A field the manager may not change themselves: taken away, they cannot give it again.
    await box(other, 'RT kategorisi: değiştirme').click()
    await button(role, 'Kaydet').click()
    const title = `“${ENGINEER}” rolü kaydedilsin mi?`
    await expect(question(other, title)).toContainText('Bunu yalnız hesap sahibi geri alabilir.')
    await confirm(other, title, 'Onayla ve kaydet')
    const undo = button(other, 'Geri al')
    await expect(undo).toBeDisabled()
    await expect(undo).toHaveAccessibleDescription(/yalnız hesap sahibi geri alabilir/)

    await page.goto(`/projects/${project.projectId}/roles`)
    await expect(page.getByText(`“${ENGINEER}” rolünün yetkileri değişti.`)).toBeVisible()
    await button(page, 'Geri al').click()
    await confirm(page, 'Son değişiklik geri alınsın mı?', 'Geri al')
    await said(page, 'Son rol değişikliği geri alındı.')
  })
})
