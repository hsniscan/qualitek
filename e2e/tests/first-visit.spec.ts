import { expect, test } from '../src/fixtures.ts'
import { placesWithKey } from '../src/key-traces.ts'
import { lowTargetsOf, overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { addParty, invite, keyOf, openProject, register } from '../src/requests.ts'
import {
  alert,
  button,
  card,
  expectPage,
  expectPath,
  expectProject,
  heading,
  link,
  linkField,
  menu,
  pasteField,
  press,
  registerOnScreen,
  row,
  SUBCONTRACTOR_ROLE,
} from '../src/screens.ts'

// The two ways to begin, and an invitation whose link is pasted (decision 0017, sections 2, 4, 8).

test.use({ installationName: 'first-visit' })

const WELCOME = 'Hoş geldiniz. Nasıl başlıyorsunuz?'
const OPENED = 'Bir projeye davet edildiniz.'

test('one person starts for their company and invites, the other pastes the link', async ({
  visitor,
}) => {
  const owner = await visitor()
  const guest = await visitor()
  const starting = person('Ayşe Örnek')
  const invited = person('Mehmet Deneme')
  const { page } = owner

  await test.step('the company account and the first project', async () => {
    await page.goto('/register')
    await registerOnScreen(page, starting, starting.email)
    await expectPage(page, WELCOME)
    await link(card(page, 'Şirketim için başlatıyorum'), 'Firma hesabı oluştur').click()
    await page.getByRole('textbox', { name: 'Firma hesabı adı' }).fill('Örnek Montaj')
    await button(page, 'Firma hesabı oluştur').click()
    await expectPage(page, 'Projelerim')
    await link(card(page, 'Örnek Montaj'), 'Yeni proje').click()
    await page.getByRole('textbox', { name: 'Proje adı' }).fill('Deneme Terminali')
    await button(page, 'Proje oluştur').click()
    await expectPage(page, 'Proje ayarları')
    await expect(link(menu(page), 'NDT')).toBeVisible()
    await link(menu(page), 'Kişiler ve davet').click()
    await expectPage(page, 'Kişiler ve davet')
  })

  const shown = await test.step('an invitation, from the page of the account', async () => {
    await page.goto('/')
    await link(card(page, 'Örnek Montaj'), 'Firma hesabı').click()
    await link(row(card(page, 'Projeler'), 'Deneme Terminali'), 'Kişi davet et').click()
    const form = card(page, 'Projeye davet et')
    await expect(form.getByRole('textbox', { name: 'E-posta' })).toBeFocused()
    expect(new URL(page.url()).pathname).toMatch(/\/people\/invite$/)
    await form.getByRole('textbox', { name: 'E-posta' }).fill(invited.email)
    await button(form, 'Taraf ekle').click()
    await form.getByRole('textbox', { name: 'Taraf adı' }).fill('Örnek Taşeron')
    await form.getByRole('combobox', { name: 'Taraf türü' }).selectOption('Taşeron')
    await button(form, 'Taraf ekle').click()
    await press(page, SUBCONTRACTOR_ROLE)
    await button(form, 'Davet oluştur').click()
    await expect(linkField(page)).toBeVisible()
    expect(new URL(page.url()).pathname).toMatch(/\/people$/)
    const value = await linkField(page).inputValue()
    // Back leads to where the person came from, not to an empty form.
    await page.goBack()
    await expectPage(page, 'Örnek Montaj')
    return value
  })
  const key = keyOf(shown)

  await test.step('the other one pastes the message they were sent', async () => {
    const { page: theirs } = guest
    await theirs.goto('/register')
    await registerOnScreen(theirs, invited, invited.email)
    await expectPage(theirs, WELCOME)
    const waiting = card(theirs, 'Davet bekliyorum')
    await expect(waiting).toContainText(invited.email)

    const field = pasteField(theirs)
    await key.use((token) => field.fill(`https://ornek.test/invite#${token}`))
    await button(waiting, 'Daveti aç').click()
    await expect(alert(theirs, 'Burada bu sitenin davet bağlantısı yok')).toBeVisible()
    await expectPath(theirs, '/')

    const site = new URL(theirs.url()).origin
    await key.use((token) =>
      field.fill(`Merhaba Mehmet,\ndavetin:\n${site}/invite#${token}\nKolay gelsin`),
    )
    await field.press('Enter')
    await expectPage(theirs, 'Proje daveti')
    await expect(theirs.getByRole('status')).toHaveText(OPENED)
    expect(await placesWithKey(guest, key), 'places that hold the key').toEqual([])

    await button(theirs, 'Daveti kabul et').click()
    await expectPage(theirs, 'Proje ayarları')
    await expectProject(theirs, 'Deneme Terminali')
    expect(await placesWithKey(guest, key), 'places that hold the key').toEqual([])
    await theirs.goBack()
    await expectPage(theirs, 'Projelerim')
    await expect(theirs.getByRole('textbox')).toHaveCount(0)
  })

  await test.step('no second company account, and the reason', async () => {
    await page.goto('/')
    await link(page, 'Ayrıntı').click()
    await expect(page.getByText('Bir kişi en çok bir firma hesabı açabilir')).toBeVisible()
    await expect(button(page, 'Firma hesabı oluştur')).toBeHidden()
  })
})

test('a visitor pastes the link, signs in, and the key is left nowhere', async ({ visitor }) => {
  const owner = await visitor()
  await register(owner, person('Davet Eden'))
  const project = await openProject(owner, { account: 'Davet Eden Yapı', project: 'Davetli Proje' })
  const partyId = await addParty(owner, project, 'Örnek Taşeron', 'subcontractor')
  const invited = person('Davetli Taşeron')
  const key = await invite(owner, project, invited.email, {
    partyId,
    roleKeys: ['subcon_quality'],
  })
  const guest = await visitor()
  const { page } = guest
  const paste = async (): Promise<void> => {
    const { origin } = new URL(page.url())
    await key.use((token) => pasteField(page).fill(`${origin}/invite#${token}`))
    await button(page, 'Daveti aç').click()
    await expect(page.getByRole('status')).toHaveText(OPENED)
  }

  await page.goto('/invite')
  await expect(page.getByText('Davet edecek kişiye bu adresi verin')).toBeHidden()
  await paste()
  expect(await placesWithKey(guest, key), 'places that hold the key').toEqual([])

  // It is in no storage, so a reload forgets it: the box is there again.
  await page.reload()
  await expect(pasteField(page)).toHaveValue('')
  await paste()
  await link(page, 'Hesap oluştur').click()
  await expectPath(page, '/register?next=%2Finvite')
  await registerOnScreen(page, invited, invited.email)
  await expectPage(page, 'Proje daveti')
  expect(await placesWithKey(guest, key), 'places that hold the key').toEqual([])
  await button(page, 'Daveti kabul et').click()
  await expectProject(page, 'Davetli Proje')
})

test('both ways fit the narrowest phone, and a finger can press everything', async ({
  visitor,
}) => {
  const someone = await visitor({ viewport: { width: 320, height: 640 }, hasTouch: true })
  const { page } = someone
  await register(someone, person('Dar Ekran Kişisi'))
  for (const [path, name] of [
    ['/', WELCOME],
    ['/invite', 'Proje daveti'],
  ] as const) {
    await page.goto(path)
    await expect(heading(page, name)).toBeVisible()
    await expect(pasteField(page)).toBeVisible()
    await button(page, 'Daveti aç').tap()
    await expect(alert(page, 'Burada bu sitenin davet bağlantısı yok')).toBeVisible()
    expect(await overflowOf(page), path).toEqual([])
    expect(await lowTargetsOf(page), path).toEqual([])
  }
})
