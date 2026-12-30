import { randomUUID } from 'node:crypto'
import type { Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { lowTargetsOf, overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { openProject, register } from '../src/requests.ts'
import {
  alert,
  button,
  card,
  confirm,
  expectPage,
  expectProject,
  link,
  row,
} from '../src/screens.ts'
import { problems, saved, says, status, typeAt } from '../src/weld-cells.ts'

// The demo project from beginning to end (decision 0026, section 5), as the scenario there tells it: the real server
// writes its 3,000 welds.

test.use({ installationName: 'demo-project' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true }
const NAME = 'Deneme projesi'
const OPEN = 'Deneme projesi aç'
const RESTART = 'Baştan başlat'
const QUESTION = 'Deneme projesi baştan başlasın mı?'
const HEAT = 'Side 1, Heat no'
/** What the sample says there. */
const MADE_UP = /^H\d{6}$/
/** Some four seconds here (decision 0026, section 5), in the program at most a minute. */
const FILLED = { timeout: 60_000 }

/** Whether the browser would ask before the page is left. */
const holdsThePage = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  })

const idIn = (page: Page): string => /\/projects\/([^/]+)/.exec(page.url())?.[1] ?? ''

test('opened, written in, started again, deleted', async ({ visitor }) => {
  test.setTimeout(180_000)
  const owner = await visitor(WIDE)
  const { page } = owner
  await register(owner, person('Hesap Sahibi'))
  const { accountId } = await openProject(owner, {
    account: 'Örnek Montaj',
    project: 'Kuzey Rıhtımı',
  })

  await test.step('two presses open one project, and it opens by itself once it is full', async () => {
    await page.goto('/')
    await button(page, OPEN).dblclick()
    const own = card(page, 'Örnek Montaj')
    await expect(button(own, 'Hazırlanıyor…')).toBeDisabled()
    await expect(own.getByRole('status')).toHaveText(
      'Örnek kayıtlar yazılıyor, birkaç saniye sürer.',
    )
    await expect(status(page)).toContainText('3.000 kayıt', FILLED)
    await expectProject(page, NAME)
    await expect(page.locator('.demo-banner')).toContainText('Buradaki bütün veriler uydurmadır')
  })

  const first = idIn(page)
  await test.step('a value is changed', async () => {
    await says(page, 0, HEAT, MADE_UP)
    await typeAt(page, 0, HEAT, 'H-DENEME')
    await page.keyboard.press('Enter')
    await saved(page)
    await says(page, 0, HEAT, 'H-DENEME')
  })

  await test.step('one that is not taken stays in its cell, and holds the page', async () => {
    await typeAt(page, 1, 'Diameter', 'x')
    await page.keyboard.press('Enter')
    await expect(problems(page, 1)).toBeVisible()
    expect(await holdsThePage(page)).toBe(true)
  })

  await test.step('started again: another project, and what was changed is as it was', async () => {
    await button(page, RESTART).click()
    const dialog = page.getByRole('dialog', { name: QUESTION })
    await expect(dialog).toContainText('silinir ve geri getirilemez')
    await expect(button(dialog, 'Vazgeç')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await button(page, RESTART).click()
    await button(dialog, RESTART).click()
    await expect(dialog).toContainText('Örnek kayıtlar yazılıyor')
    await expect(dialog).toBeHidden(FILLED)
    await expect(status(page)).toContainText('3.000 kayıt', FILLED)
    expect(idIn(page)).not.toBe(first)
    await says(page, 0, HEAT, MADE_UP)
    // What was left there was agreed to: nothing is said of it here, nor asked when the page is left.
    expect(await holdsThePage(page)).toBe(false)
    await expect(page.locator('.unsaved-strip')).toHaveCount(0)
  })

  await test.step('nobody can be invited, and the page says why', async () => {
    await page.goto(`/projects/${idIn(page)}/people?invite`)
    await expectPage(page, 'Kişiler ve davet')
    await expect(page.getByText('Deneme projesine kişi davet edilemez')).toBeVisible()
    await expect(button(page, 'Kişi davet et')).toHaveCount(0)
    await expect(button(page, RESTART)).toBeVisible()
  })

  await test.step('one demo project in the list, with its label; the one before is nowhere', async () => {
    await page.goto('/')
    const own = card(page, 'Örnek Montaj')
    await expect(own.getByRole('listitem')).toHaveCount(2)
    await expect(row(own, NAME)).toContainText('Örnek veri')
    await expect(button(own, OPEN)).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Silinen projeler' })).toHaveCount(0)
    await expect(link(own, 'Yeni proje')).toBeVisible()
  })

  await test.step('deleted after one question; the other project stays, and it is offered again', async () => {
    await page.goto(`/accounts/${accountId}`)
    const projects = card(page, 'Projeler')
    await button(row(projects, NAME), 'Sil').click()
    await confirm(page, 'Deneme projesi silinsin mi?', 'Sil')
    await expect(page.getByRole('status')).toContainText(['Deneme projesi silindi.'])
    await expect(projects.getByRole('listitem')).toHaveCount(1)
    await expect(row(projects, 'Kuzey Rıhtımı')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Silinen projeler' })).toHaveCount(0)
    await page.goto('/')
    await expect(button(page, OPEN)).toBeVisible()
  })
})

test('one that was cut off is not opened, and "Yeniden dene" puts another in its place', async ({
  visitor,
  installation,
}) => {
  test.setTimeout(120_000)
  const owner = await visitor(PHONE)
  const { page } = owner
  await register(owner, person('Yarım Kalan'))
  const { projectId } = await openProject(owner, { account: 'Örnek Yapı', project: 'Güney Sahası' })
  const cut = randomUUID()
  await installation.cutDemo({ id: cut, name: NAME, beside: projectId })
  /** The minute is counted by the page (`useDemoLate`). */
  const aMinuteLater = (): Promise<void> => page.clock.fastForward(60_000)
  await page.clock.install()

  await page.goto(`/projects/${cut}/settings`)
  await expectPage(page, NAME)
  await expect(page.getByText('Örnek kayıtlar yazılıyor')).toBeVisible()
  await aMinuteLater()
  await expect(page.getByText('Deneme projesi hazırlanamadı.')).toBeVisible()
  await expect(button(page, 'Yeniden dene')).toBeVisible()

  await page.goto('/')
  const unfilled = row(card(page, 'Örnek Yapı'), NAME)
  await expect(unfilled).toContainText('Hazırlanıyor')
  await aMinuteLater()
  await expect(unfilled).toContainText('Deneme projesi hazırlanamadı.')
  await expect(unfilled.getByRole('link')).toHaveCount(0)
  expect(await overflowOf(page)).toEqual([])
  expect(await lowTargetsOf(page)).toEqual([])
  await button(unfilled, 'Yeniden dene').click()
  await expect(page.locator('.demo-banner')).toBeVisible(FILLED)
  expect(idIn(page)).not.toBe(cut)
  expect(await overflowOf(page)).toEqual([])
  await page.goto('/')
  await expect(row(card(page, 'Örnek Yapı'), NAME)).toHaveCount(1)
})

test('a server that is busy with the demo projects of others says so, and is asked again', async ({
  visitor,
}) => {
  test.setTimeout(120_000)
  const owner = await visitor(PHONE)
  const { page } = owner
  owner.mayBeBusy()
  await register(owner, person('Sıradaki Kişi'))
  await openProject(owner, { account: 'Örnek Boru', project: 'Batı Sahası' })
  const asked: unknown[] = []
  await page.route('**/api/accounts/*/demo', async (route) => {
    asked.push(route.request().postDataJSON())
    if (asked.length > 1) return route.continue()
    const error = { code: 'service_busy' }
    return route.fulfill({ status: 503, json: { success: false, data: null, error } })
  })
  await page.goto('/')
  expect(await overflowOf(page)).toEqual([])
  expect(await lowTargetsOf(page)).toEqual([])
  await button(page, OPEN).click()
  await expect(alert(page, 'Birazdan yeniden deneyin.')).toBeFocused()
  await button(page, OPEN).click()
  await expect(page.locator('.demo-banner')).toBeVisible(FILLED)
  expect(asked[1]).toEqual(asked[0])
})
