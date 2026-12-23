import type { Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { placesWithKey } from '../src/key-traces.ts'
import { person, type Person } from '../src/people.ts'
import { addParty, invite, keyOf, openProject, register } from '../src/requests.ts'
import type { Secret } from '../src/secret.ts'
import {
  alert,
  button,
  card,
  expectPage,
  expectPath,
  expectProject,
  link,
  linkField,
  menu,
  press,
  registerOnScreen,
  row,
  signIn,
  signOut,
  SUBCONTRACTOR_ROLE,
} from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'

test.use({ installationName: 'invitation' })

async function addPartyOnScreen(page: Page, name: string, kind: string): Promise<void> {
  const parties = card(page, 'Taraflar')
  await button(parties, 'Taraf ekle').click()
  await parties.getByRole('textbox', { name: 'Taraf adı' }).fill(name)
  await parties.getByRole('combobox', { name: 'Taraf türü' }).selectOption(kind)
  await button(parties, 'Taraf ekle').click()
  await expect(row(parties, name)).toContainText(kind)
}

/** What the invitation page says about the invitation, before anything is accepted. */
async function expectInvitation(page: Page): Promise<void> {
  await expectPage(page, 'Proje daveti')
  await expect(page.getByRole('status')).toHaveText('Bir projeye davet edildiniz.')
  for (const [term, value] of [
    ['Proje', 'Davetli Proje'],
    ['Firma hesabı', 'Davet Eden Yapı'],
    ['Rol', SUBCONTRACTOR_ROLE],
    ['Taraf', 'Örnek Taşeron'],
  ] as const) {
    const facts = page.getByRole('term').filter({ hasText: new RegExp(`^${term}$`) })
    await expect(facts.locator('xpath=following-sibling::dd')).toHaveText(value)
  }
}

/** The key must be gone from everywhere but the tab's own storage, where signing in needs it. */
const expectKeyOnlyInTab = async (visitor: Visitor, key: Secret): Promise<void> => {
  expect(await placesWithKey(visitor, key), 'places that hold the key').toEqual(['sessionStorage'])
}

/**
 * Half a day later than it is. An invitation is open for seven days to the second, and its end is
 * set by the clock of the database: in a browser whose clock is a moment behind that one, more
 * than seven days are left, and the page would say 8. Half a day from both edges it says 7.
 */
const setClockAhead = (page: Page): Promise<void> =>
  page.clock.install({ time: Date.now() + 12 * 60 * 60 * 1000 })

test('the first parties and an invitation, whose link is seen once and kept nowhere', async ({
  visitor,
}) => {
  const owner = await visitor()
  const { page } = owner
  await setClockAhead(page)
  const invited = person('Davetli Taşeron')
  await register(owner, person('Davet Eden'))
  const project = await openProject(owner, { account: 'İlk Yapı', project: 'İlk Proje' })
  await page.goto(`/projects/${project.projectId}`)
  await link(menu(page), 'Kişiler ve davet').click()
  await expectPage(page, 'Kişiler ve davet')

  await expect(card(page, 'Taraflar')).toContainText('Bu projeye henüz taraf eklenmedi.')
  await addPartyOnScreen(page, 'Örnek Ana Firma', 'Ana firma')
  await addPartyOnScreen(page, 'Örnek Taşeron', 'Taşeron')

  await button(page, 'Kişi davet et').click()
  const form = card(page, 'Projeye davet et')
  await form.getByRole('textbox', { name: 'E-posta' }).fill(invited.email)
  await form.getByRole('combobox', { name: 'Taraf' }).selectOption('Örnek Taşeron (Taşeron)')
  await press(page, SUBCONTRACTOR_ROLE)
  await button(form, 'Davet oluştur').click()

  await expect(card(page, 'Davet bağlantısı')).toContainText('Bu bağlantı bir daha gösterilmez.')
  const shown = await linkField(page).inputValue()
  const { origin } = new URL(page.url())
  const looksRight = shown.startsWith(`${origin}/invite#`) && /#[A-Za-z0-9_-]{43}$/.test(shown)
  expect(looksRight, 'the link leads to /invite of this site and ends in a key').toBe(true)
  const key = keyOf(shown)
  // The field it is copied from, and nowhere else.
  expect(await placesWithKey(owner, key), 'places that hold the key').toEqual([
    'a field on the page',
  ])
  const waiting = row(card(page, 'Açık davetler'), invited.email)
  await expect(waiting).toContainText('7 gün kaldı')
  await expect(waiting).toContainText(SUBCONTRACTOR_ROLE)

  await page.reload()

  await expect(waiting).toBeVisible()
  await expect(card(page, 'Davet bağlantısı')).toBeHidden()
  expect(key.isIn(await page.content()), 'the link is shown again').toBe(false)
  expect(await placesWithKey(owner, key), 'places that hold the key').toEqual([])
  await expectProject(page, 'İlk Proje')
  await link(menu(page), 'Proje ayarları').click()
  await expectPage(page, 'Proje ayarları')
  // A party and an invitation: the page knows that the installation can no longer be undone.
  await expect(card(page, 'Kurulu paketler')).toContainText('şu anda geri alınamıyor')
})

/** An owner with a project, two parties and an open invitation to `invited`. */
async function invitationFor(owner: Visitor, invited: Person): Promise<Secret> {
  await register(owner, person('Davet Eden'))
  const names = { account: 'Davet Eden Yapı', project: 'Davetli Proje' }
  const project = await openProject(owner, names)
  await addParty(owner, project, 'Örnek Ana Yüklenici', 'main_contractor')
  const partyId = await addParty(owner, project, 'Örnek Taşeron', 'subcontractor')
  return invite(owner, project, invited.email, { partyId, roleKeys: ['subcon_quality'] })
}

test('the wrong person is refused with the reason; the invited one joins and sees that project only', async ({
  visitor,
}) => {
  const invited = person('Davetli Taşeron')
  const wrong = person('Başka Kişi')
  const key = await invitationFor(await visitor(), invited)
  await register(await visitor(), wrong)
  const guest = await visitor()
  const { page } = guest

  await test.step('the link opens and leaves the address', async () => {
    await key.use((token) => page.goto(`/invite#${token}`))
    await expectInvitation(page)
    await expectKeyOnlyInTab(guest, key)
  })

  await test.step('the wrong person is told why', async () => {
    guest.expectRefusal('403 POST /api/invitations/accept')
    await link(page, 'Giriş yap').click()
    await expectPath(page, '/login?next=%2Finvite')
    await signIn(page, wrong)
    await expect(page.getByText(`Şu adresle giriş yaptınız: ${wrong.email}`)).toBeVisible()
    await button(page, 'Daveti kabul et').click()
    await expect(alert(page, 'Bu davet başka bir e-posta adresine yapılmış.')).toBeVisible()
    await expect(page.getByText(/Davetin yapıldığı adres: k•+@o•+/)).toBeVisible()
    await expect(page.getByText(invited.email)).toBeHidden()
    await expectPage(page, 'Proje daveti')
    await signOut(page)
  })

  await test.step('the invited person registers, writing the address in capitals', async () => {
    await expectInvitation(page)
    await link(page, 'Hesap oluştur').click()
    await registerOnScreen(page, invited, invited.email.toUpperCase())
    await expectInvitation(page)
    await expectKeyOnlyInTab(guest, key)
    await button(page, 'Daveti kabul et').click()
    await expectPage(page, 'Weld log')
    await expectProject(page, 'Davetli Proje')
    expect(await placesWithKey(guest, key), 'places that hold the key').toEqual([])
  })

  await test.step('they see that project and nothing of its people', async () => {
    const pathname = new URL(page.url()).pathname.replace('/m/weld_log', '')
    await link(menu(page), 'Proje ayarları').click()
    await expect(card(page, 'Kurulu paketler')).toBeVisible()
    await expect(link(page, 'Kişiler ve davet')).toBeHidden()
    await expect(button(page, 'Kurulumu geri al')).toBeHidden()
    await link(page, 'Qualitek').click()
    const invitedTo = card(page, 'Davet edildiğim projeler')
    await expect(invitedTo.getByRole('listitem')).toHaveCount(1)
    await expect(row(invitedTo, 'Davetli Proje')).toContainText('Davet Eden Yapı')
    await expect(page.getByRole('region')).toHaveCount(1)
    await expect(link(page, 'Firma hesabı')).toBeHidden()
    await expect(link(page, 'Yeni proje')).toBeHidden()

    guest.expectRefusal('403 GET /api/projects/:id/people')
    await page.goto(`${pathname}/people`)
    await expect(alert(page, 'Bu işlem için yetkiniz yok.')).toBeVisible()
    await expect(card(page, 'Üyeler')).toBeHidden()
    await expect(button(page, 'Kişi davet et')).toBeHidden()
  })
})
