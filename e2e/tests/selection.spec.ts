import type { Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { lowTargetsOf, overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { accept, addParty, endSession, invite, openProject, register } from '../src/requests.ts'
import {
  button,
  card,
  expectPage,
  expectPath,
  expectProject,
  heading,
  link,
  row,
  signIn,
} from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'

// "Projelerim" and the page of a company account (decision 0017, sections 1, 3 and 9).

test.use({ installationName: 'selection' })

const OWN = { account: 'Örnek Montaj', project: 'Deneme Terminali' }

/** Somebody with a company account of their own who was also invited to a project of another. */
async function ownerAndGuest(visitor: Visitor, host: Visitor, names = OWN): Promise<void> {
  const someone = person('Ayşe Örnek')
  await register(visitor, someone)
  await openProject(visitor, names)
  await register(host, person('Başka Sahip'))
  const other = await openProject(host, {
    account: 'Deneme Endüstri',
    project: 'Numune Depolama Sahası',
  })
  const partyId = await addParty(host, other, 'Örnek Taşeron', 'subcontractor')
  const choice = { partyId, roleKeys: ['subcon_quality'] }
  await accept(visitor, await invite(host, other, someone.email, choice))
}

test('own and invited projects stand apart, and every old way still leads where it did', async ({
  visitor,
}) => {
  const someone = await visitor()
  const { page } = someone
  await ownerAndGuest(someone, await visitor())
  await page.goto('/')

  const own = card(page, 'Firmamın projeleri')
  const invitedTo = card(page, 'Davet edildiğim projeler')
  await expect(own.getByRole('listitem')).toHaveCount(1)
  await expect(row(own, OWN.project)).toBeVisible()
  await expect(invitedTo.getByRole('listitem')).toHaveCount(1)
  await expect(row(invitedTo, 'Numune Depolama Sahası')).toContainText('Deneme Endüstri')
  await expect(page.getByRole('navigation')).toHaveCount(0)

  await test.step('to the people of the account: hand it over, take somebody out', async () => {
    await link(own, 'Firma hesabı').click()
    await expectPage(page, OWN.account)
    await expect(heading(page, OWN.account)).toBeFocused()
    await link(card(page, 'Kişiler'), 'Kişileri yönet').click()
    await expectPage(page, 'Firma hesabındaki kişiler')
    await expect(card(page, 'Sahipliği devret')).toBeVisible()
    const owners = card(page, 'Hesap sahipleri')
    for (const name of ['Sahipliği kaldır', 'Firma hesabından çıkar']) {
      await expect(button(owners, name)).toBeVisible()
    }
    await link(page, 'Firma hesabına dön').click()
    await expectPage(page, OWN.account)
  })

  await test.step('to the invitation form, two presses from "Projelerim"', async () => {
    await link(page, 'Projelerime dön').click()
    await expectPage(page, 'Projelerim')
    await link(own, 'Firma hesabı').click()
    const project = row(card(page, 'Projeler'), OWN.project)
    await link(project, 'Kişi davet et').click()
    await expectPage(page, 'Kişiler ve davet')
    await expect(card(page, 'Projeye davet et')).toBeVisible()
    await page.goBack()
    await expectPage(page, OWN.account)
  })

  await test.step('to a project of one’s own, a new one, and one of somebody else', async () => {
    for (const [name, title] of [
      [OWN.project, 'Weld log'],
      ['Yeni proje', 'Yeni proje'],
      ['Numune Depolama Sahası', 'Weld log'],
    ] as const) {
      await page.goto('/')
      await link(page, name).click()
      await expectPage(page, title)
      if (name !== title) await expectProject(page, name)
      await page.goBack()
      await expectPage(page, 'Projelerim')
    }
  })
})

test('the page of an account comes back after signing in, and is closed to others', async ({
  visitor,
}) => {
  const owner = await visitor()
  const { page } = owner
  const someone = person('Hesap Sahibi')
  await register(owner, someone)
  const { accountId } = await openProject(owner, OWN)
  await endSession(owner)

  await page.goto(`/accounts/${accountId}`)
  await expectPath(page, `/login?next=${encodeURIComponent(`/accounts/${accountId}`)}`)
  await signIn(page, someone)
  await expectPage(page, OWN.account)
  await expectPath(page, `/accounts/${accountId}`)
  await expect(row(card(page, 'Kişiler'), someone.email)).toContainText('Bütün projeler')

  const stranger = await visitor()
  await register(stranger, person('Yabancı Kişi'))
  await stranger.page.goto(`/accounts/${accountId}`)
  await expectPage(stranger.page, 'Firma hesabı')
  await expect(stranger.page.getByRole('alert')).toContainText('Firma hesabı bulunamadı')
  await expect(stranger.page.getByText(OWN.account)).toBeHidden()
})

test('both pages fit the narrowest phone, and a finger can press everything on them', async ({
  visitor,
}) => {
  const someone = await visitor({ viewport: { width: 320, height: 640 }, hasTouch: true })
  const { page } = someone
  // One word without a place to break, as long as a name may be.
  const long = 'Uzunadlıörnekyapı'.repeat(7)
  await ownerAndGuest(someone, await visitor(), { account: `${long}H`, project: `${long}P` })
  const check = async (what: string): Promise<void> => {
    await expect(page.locator('[aria-busy=true]')).toHaveCount(0)
    expect(await overflowOf(page), what).toEqual([])
    expect(await lowTargetsOf(page), what).toEqual([])
  }
  await page.goto('/')
  await expect(card(page, 'Davet edildiğim projeler')).toBeVisible()
  await check('Projelerim')
  // The circle is all that is seen of the person here; the name is still read out.
  await expect(page.getByRole('group', { name: 'Hesap' })).toContainText('Ayşe Örnek')
  await link(page, 'Firma hesabı').tap()
  await expect(row(card(page, 'Kişiler'), 'Bütün projeler')).toBeVisible()
  await check('the company account')
})

/** The words of what has the focus, one Tab after another. */
async function tabThrough(page: Page, count: number): Promise<readonly string[]> {
  const said: string[] = []
  for (let step = 0; step < count; step += 1) {
    await page.keyboard.press('Tab')
    said.push(await page.evaluate(() => document.activeElement?.textContent.trim() ?? ''))
  }
  return said
}

test('a project is chosen with the keyboard alone, in the order it is read', async ({
  visitor,
}) => {
  const someone = await visitor()
  const { page } = someone
  await ownerAndGuest(someone, await visitor())
  await page.goto('/')
  await expect(card(page, 'Davet edildiğim projeler')).toBeVisible()

  expect(await tabThrough(page, 10)).toEqual([
    'Qualitek',
    'Çıkış yap',
    'Firma hesabı',
    'Yeni proje',
    OWN.project,
    'Deneme projesi aç',
    'Numune Depolama Sahası',
    'Davet bağlantısını aç',
    'Ayrıntı',
    'Sistem durumu',
  ])
  for (let back = 0; back < 7; back += 1) await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Enter')
  await expect(heading(page, OWN.account)).toBeFocused()

  await expect(row(card(page, 'Kişiler'), 'Bütün projeler')).toBeVisible()
  expect(await tabThrough(page, 5)).toEqual([
    'Yeni proje',
    OWN.project,
    'Kişi davet et',
    'Sil',
    'Kişileri yönet',
  ])
  await page.goBack()
  await expect(heading(page, 'Projelerim')).toBeFocused()
})
