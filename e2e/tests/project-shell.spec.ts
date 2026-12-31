import type { Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { lowTargetsOf, overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register, type Project } from '../src/requests.ts'
import {
  alert,
  button,
  card,
  comeBackToTheTab,
  confirm,
  expectPage,
  expectPath,
  expectProject,
  heading,
  link,
  menu,
  press,
  row,
  SUBCONTRACTOR_ROLE,
} from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'

// The inside of a project with the ready packages (decision 0017, sections 5, 7 and 11).

test.use({ installationName: 'project-shell' })

const NAMES = { account: 'Örnek Montaj', project: 'Deneme Terminali' }
const PIPING = [
  ...['Özet', 'Weld log', 'Site inspections', 'Isometrics', 'NDT', 'Test packages'],
  ...['Punch list', '3D saha durumu'],
]
const SHARED = [
  ...[
    'Observation / NCR',
    'Welder and WPS',
    'Welder qualification test',
    'Saha aksiyonları',
    'Saha verisi',
  ],
  'Analiz arşivi',
]
const PAGES = ['Son işlemler', 'Kişiler ve davet', 'Roller', 'Proje ayarları']

async function owned(owner: Visitor): Promise<Project> {
  await register(owner, person('Ayşe Örnek'))
  return openProject(owner, NAMES)
}

/** Somebody who joins the project with one role, for a subcontractor. */
async function joined(
  owner: Visitor,
  project: Project,
  guest: Visitor,
  role: string,
): Promise<string> {
  const someone = person('Can Deneme')
  await register(guest, someone)
  const partyId = await addParty(owner, project, `Taraf ${role}`, 'subcontractor')
  await accept(guest, await invite(owner, project, someone.email, { partyId, roleKeys: [role] }))
  return someone.email
}

const menuNames = (page: Page): Promise<readonly string[]> =>
  menu(page).getByRole('link').allInnerTexts()

test('the menu shows what is open to each person, and a closed section looks like none', async ({
  visitor,
}) => {
  const owner = await visitor()
  const project = await owned(owner)
  const base = `/projects/${project.projectId}`

  await test.step('the owner sees everything, and gets from module to module', async () => {
    const { page } = owner
    await page.goto(base)
    await expectPage(page, 'Weld log')
    await expectPath(page, `${base}/m/weld_log`)
    expect(await menuNames(page)).toEqual([...PIPING, ...SHARED, ...PAGES])
    // One line of work: its name, and nothing to press.
    await expect(page.getByText('İş kolu', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /İş kolu/ })).toHaveCount(0)

    const asked = owner.asked().length
    for (const name of ['Isometrics', 'NDT', 'Welder and WPS']) {
      await link(menu(page), name).click()
      await expectPage(page, name)
      await expect(heading(page, name)).toBeFocused()
      await expect(link(menu(page), name)).toHaveAttribute('aria-current', 'page')
      // Its records in a table; before there are any, what the section is for.
      await expect(page.getByRole('grid')).toBeVisible()
      await expect(page.locator('main')).toContainText('Bu tabloda henüz kayıt yok.')
    }
    // For each the definition of its table, the rows and their number: the project is not read again.
    const between = owner.asked().slice(asked)
    expect(between.filter((url) => !/\/(?:views|records)\//.test(url))).toEqual([])
    await page.goBack()
    await expectPage(page, 'NDT')
  })

  await test.step('the tabs of a module: the focus stays, "Diğer" gives its tab to the row', async () => {
    const { page } = owner
    const tabs = page.getByRole('navigation', { name: '“NDT” sekmeleri' })
    await link(tabs, 'NDT reports').click()
    await expectPath(page, `${base}/m/ndt/ndt_reports_grid`)
    await expect(link(tabs, 'NDT reports')).toBeFocused()
    await expect(page.getByRole('grid', { name: 'NDT reports' })).toBeVisible()
    await link(tabs, 'NDT backlog').click()
    await expect(card(page, 'Bu ekran hazırlanıyor')).toContainText('“NDT backlog”')
    // What the section is for stands above it, open.
    const about = page.locator('.module-about')
    await expect(about).toBeVisible()
    const [top, below] = [
      await about.boundingBox(),
      await card(page, 'Bu ekran hazırlanıyor').boundingBox(),
    ]
    if (top === null || below === null) throw new Error('not on the page')
    expect(top.y + top.height).toBeLessThanOrEqual(below.y)
    await button(tabs, 'Diğer').click()
    const last = tabs.getByRole('link').last()
    // Not its innerText: that is empty until the row was drawn once (content-visibility in popover.css).
    const name = (await last.textContent()) ?? ''
    expect(name).not.toBe('')
    await last.click()
    await expect(link(tabs, name)).toBeFocused()
    await expect(link(tabs, name)).toHaveAttribute('aria-current', 'page')
    await page.reload()
    await expect(link(tabs, name)).toHaveAttribute('aria-current', 'page')
  })

  await test.step('a subcontractor', async () => {
    const guest = await visitor()
    const { page } = guest
    await joined(owner, project, guest, 'subcon_quality')
    await page.goto(base)
    await expectPage(page, 'Weld log')
    expect(await menuNames(page)).toEqual([
      ...['Weld log', 'Site inspections', 'Isometrics', 'NDT', 'Test packages', 'Punch list'],
      ...['Observation / NCR', 'Welder and WPS', 'Welder qualification test'],
      ...['Son işlemler', 'Proje ayarları'],
    ])
    // Closed to them, and not there at all: the same answer, and no name of what is closed.
    for (const path of ['m/overview', 'm/nowhere', 'm/ndt/penalty_dashboard']) {
      await page.goto(`${base}/${path}`)
      await expect(alert(page, 'Bu bölüm bulunamadı ya da bu bölüme erişiminiz yok.')).toBeVisible()
      await expectPage(page, 'Bölüm')
      await expect(link(menu(page), 'Weld log')).toBeVisible()
    }
  })

  await test.step('somebody who may only look', async () => {
    const guest = await visitor()
    const { page } = guest
    await joined(owner, project, guest, 'read_only')
    await page.goto(base)
    await expectPage(page, 'Weld log')
    await expect(menu(page).getByRole('link')).not.toHaveCount(0)
    // Every module, and of the pages of the project only its settings.
    expect(await menuNames(page)).toEqual([...PIPING, ...SHARED, 'Son işlemler', 'Proje ayarları'])
    await expect(button(page, 'Kurulumu geri al')).toHaveCount(0)
  })
})

test('an open tab follows a changed role, and closes for somebody taken out of the project', async ({
  visitor,
}) => {
  const owner = await visitor()
  const guest = await visitor()
  const project = await owned(owner)
  const email = await joined(owner, project, guest, 'subcon_quality')
  const { page: open } = guest
  await open.goto(`/projects/${project.projectId}/m/weld_log`)
  await expectPage(open, 'Weld log')
  await expect(link(menu(open), 'Özet')).toHaveCount(0)

  const { page } = owner
  await page.goto(`/projects/${project.projectId}/people`)
  const theirs = row(card(page, 'Üyeler'), email)
  await button(theirs, 'Rol ve tarafı değiştir').click()
  await press(page, 'Salt okunur')
  await press(page, SUBCONTRACTOR_ROLE)
  await press(page, 'Bu kişinin bütün tarafların kayıtlarını göreceğini biliyorum.')
  await button(theirs, 'Kaydet').click()
  await expect(theirs).toContainText('Değişiklik kaydedildi.')
  await comeBackToTheTab(open)
  await expect(link(menu(open), 'Özet')).toBeVisible()
  await expectPage(open, 'Weld log')

  // Not over the table: coming back it asks for its rows as well, and which refusal comes first is chance.
  await link(menu(open), 'Proje ayarları').click()
  await expectPage(open, 'Proje ayarları')
  await button(theirs, 'Projeden çıkar').click()
  await confirm(page, 'Can Deneme projeden çıkarılsın mı?', 'Projeden çıkar')
  guest.expectRefusal('404 GET /api/projects/:id')
  await comeBackToTheTab(open)
  await expect(alert(open, 'Proje bulunamadı ya da bu projeye erişiminiz yok.')).toBeVisible()
  await expect(heading(open, 'Proje')).toBeFocused()
  await expect(menu(open)).toHaveCount(0)
  await link(open, 'Projelerime dön').click()
  await expect(open.getByText(NAMES.project)).toHaveCount(0)
})

test('another project is chosen in the menu, by pointer and by keyboard', async ({ visitor }) => {
  const host = await visitor()
  const guest = await visitor()
  const own = await owned(guest)
  await register(host, person('Başka Sahip'))
  const other = await openProject(host, { account: 'Deneme Endüstri', project: 'Numune Sahası' })
  const { page } = guest
  await page.goto(`/projects/${own.projectId}/m/weld_log`)
  const opener = page.getByRole('button', { name: `Proje değiştir: ${NAMES.project}, ` })
  await opener.press('Enter')
  await expect(opener).toHaveAttribute('aria-expanded', 'true')
  // The way out is there at once; the projects may come a moment later.
  await expect(link(page, 'Bütün projelerim')).toBeVisible()
  await expect(link(page, NAMES.project)).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(link(page, NAMES.project)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(opener).toBeFocused()
  await expect(link(page, 'Bütün projelerim')).toBeHidden()
  await opener.click()
  await heading(page, 'Weld log').click()
  await expect(link(page, 'Bütün projelerim')).toBeHidden()
  await opener.click()
  await link(page, 'Bütün projelerim').click()
  await expectPage(page, 'Projelerim')

  guest.expectRefusal('404 GET /api/projects/:id')
  await page.goto(`/projects/${other.projectId}/m/weld_log`)
  await expect(alert(page, 'Proje bulunamadı ya da bu projeye erişiminiz yok.')).toBeVisible()
  await expect(menu(page)).toHaveCount(0)
})

/** What has the focus: its name, and whether all of it is in sight. */
const focused = (page: Page): Promise<{ name: string; inSight: boolean; inPanel: boolean }> =>
  page.evaluate(() => {
    const one = document.activeElement
    if (one === null) throw new Error('nothing has the focus')
    const { top, bottom, left, right, width, height } = one.getBoundingClientRect()
    const middle = document.elementFromPoint(left + width / 2, top + height / 2)
    return {
      name: one.getAttribute('aria-label') ?? one.textContent.trim(),
      inSight:
        top >= 0 &&
        bottom <= window.innerHeight &&
        left >= 0 &&
        right <= window.innerWidth &&
        (one === middle || one.contains(middle)),
      inPanel: one.closest('dialog') !== null,
    }
  })

test('on a phone the menu is opened, walked through and closed with the keyboard alone', async ({
  visitor,
}) => {
  const owner = await visitor({ viewport: { width: 375, height: 667 } })
  const { page } = owner
  const project = await owned(owner)
  await page.goto(`/projects/${project.projectId}/m/ndt`)
  await expectPage(page, 'NDT')
  const { keyboard } = page
  const opener = button(page, 'Menü')

  await keyboard.press('Tab')
  await expect(opener).toBeFocused()
  await keyboard.press('Enter')
  await expect(button(page, 'Menüyü kapat')).toBeFocused()

  const seen: string[] = []
  for (let step = 0; step < 20; step += 1) {
    await keyboard.press('Tab')
    const { name, inSight, inPanel } = await focused(page)
    expect({ name, inSight, inPanel }).toEqual({ name, inSight: true, inPanel: true })
    seen.push(name)
  }
  expect(seen.slice(1)).toEqual([...PIPING, ...SHARED, ...PAGES, 'Çıkış yap'])
  // Past the end the browser's own buttons have their turn, then the panel again; never the page.
  for (let step = 0; step < 4; step += 1) {
    await keyboard.press('Tab')
    const behind = page.locator('main :focus, .bar :focus')
    await expect(behind).toHaveCount(0)
  }

  await keyboard.press('Escape')
  await expect(opener).toBeFocused()
  await expect(menu(page)).toHaveCount(0)

  await keyboard.press('Enter')
  // The menu goes on below its last line in sight, and says so until its end is there.
  const modules = page.locator('.menu-panel .menu-modules')
  const fade = (): Promise<string> =>
    modules.evaluate((one) => getComputedStyle(one).getPropertyValue('mask-image'))
  await expect.poll(fade).toContain('gradient')
  await modules.evaluate((one) => {
    one.scrollTop = one.scrollHeight
  })
  await expect.poll(fade).toBe('none')
  await link(menu(page), 'Weld log').press('Enter')
  await expectPage(page, 'Weld log')
  await expect(heading(page, 'Weld log')).toBeFocused()
  await expect(menu(page)).toHaveCount(0)

  // The back button of a phone leads to the page before, with or without the panel over it.
  await opener.press('Enter')
  await expect(menu(page)).toBeVisible()
  await page.goBack()
  await expectPage(page, 'NDT')
  await expect(menu(page)).toHaveCount(0)

  // Turned on its side a tablet has room for the menu: the panel must not hold the page unseen.
  await opener.press('Enter')
  await expect(page.locator('.menu-panel')).toBeVisible()
  await page.setViewportSize({ width: 1024, height: 768 })
  await expect(page.locator('.menu-panel')).toHaveCount(0)
  await link(menu(page), 'Weld log').click()
  await expectPage(page, 'Weld log')
})

test('the narrowest phone: nothing over the edge, everything big enough for a finger', async ({
  visitor,
}) => {
  const owner = await visitor({ viewport: { width: 320, height: 640 }, hasTouch: true })
  const { page } = owner
  await register(owner, person('Uzunca Adli Soyadli Deneme Kisisi'))
  const project = await openProject(owner, {
    account: 'Uzun Adli Ornek Yapi ve Endustri Insaat Taahhut',
    project: 'Rafineri Genisletme Birinci Etap Boru Hatlari',
  })
  const base = `/projects/${project.projectId}`
  const check = async (what: string): Promise<void> => {
    await expect(page.locator('[aria-busy=true]')).toHaveCount(0)
    expect(await overflowOf(page), what).toEqual([])
    expect(await lowTargetsOf(page), what).toEqual([])
  }
  for (const [path, title] of [
    ['m/ndt', 'NDT'],
    ['m/welding_resources', 'Welder and WPS'],
    ['settings', 'Proje ayarları'],
    ['people', 'Kişiler ve davet'],
    ['roles', 'Roller'],
  ] as const) {
    await page.goto(`${base}/${path}`)
    await expectPage(page, title)
    await check(path)
  }

  await page.goto(`${base}/m/ndt`)
  await button(page, 'Diğer').tap()
  await check('the tabs that do not fit')
  await page.keyboard.press('Escape')
  await button(page, 'Menü').tap()
  await check('the menu')
  await page.getByRole('button', { name: /^Proje değiştir: / }).tap()
  await expect(link(page, 'Bütün projelerim')).toBeVisible()
  await check('the projects')
  await link(menu(page), 'Punch list').tap()
  await expectPage(page, 'Punch list')
})

test('every line of the menu is reached in a low window, and stays in sight with the focus', async ({
  visitor,
}) => {
  const owner = await visitor({ viewport: { width: 1440, height: 900 } })
  const { page } = owner
  const project = await owned(owner)
  await page.goto(`/projects/${project.projectId}/m/analysis`)
  await expectPage(page, 'Analiz arşivi')
  const all = [...PIPING, ...SHARED, ...PAGES]
  const box = page.locator('.frame .menu-modules')
  const scrolls = (): Promise<boolean> => box.evaluate((one) => one.scrollHeight > one.clientHeight)
  // Fourteen modules fit without scrolling (decision 0017, section 5).
  expect(await scrolls()).toBe(false)

  for (const [width, height, alone] of [
    [1366, 768, true],
    [960, 470, false],
    [932, 430, false],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.reload()
    await expectPage(page, 'Analiz arşivi')
    await expect(link(menu(page), 'Analiz arşivi')).toBeVisible()
    const size = `${String(width)}x${String(height)}`
    // The open module is in sight though it is the last; what stands above and below stays there.
    if (alone) {
      expect(await scrolls(), size).toBe(true)
      for (const name of ['Analiz arşivi', 'Proje ayarları']) {
        await expect(link(menu(page), name)).toBeInViewport({ ratio: 1 })
      }
      await expect(button(page, 'Çıkış yap')).toBeInViewport({ ratio: 1 })
    }
    await page.getByRole('button', { name: /^Proje değiştir: / }).focus()
    for (const name of [...all, 'Çıkış yap']) {
      await page.keyboard.press('Tab')
      expect(await focused(page), size).toEqual({ name, inSight: true, inPanel: false })
    }
    await link(menu(page), 'Roller').click()
    await expectPage(page, 'Roller')
    await page.goBack()
  }
  await expectProject(page, NAMES.project)
})
