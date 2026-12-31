import type { Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { addParty, invite, openProject, register, type Project } from '../src/requests.ts'
import {
  box,
  button,
  card,
  expectPage,
  heading,
  linkField,
  row,
  SUBCONTRACTOR_ROLE,
} from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'

// Rules that hold on every page. Console errors, exceptions and answers of 500 or more are
// watched in every test (src/visitor.ts); here the pages are walked one after another.

test.use({ installationName: 'every-page' })

interface Stop {
  readonly path: string
  readonly tr: string
  readonly en: string
}

const OUTSIDE: readonly Stop[] = [
  { path: '/login', tr: 'Giriş yap', en: 'Sign in' },
  { path: '/register', tr: 'Hesap oluştur', en: 'Create account' },
  { path: '/invite', tr: 'Proje daveti', en: 'Project invitation' },
]

/** Read before the person has an account: afterwards the page says why there is no second one. */
const ACCOUNT_FORM: Stop = {
  path: '/accounts/new',
  tr: 'Firma hesabı oluştur',
  en: 'Create company account',
}

/** The same: who has an account is shown the list there. */
const FIRST_VISIT: Stop = {
  path: '/',
  tr: 'Hoş geldiniz. Nasıl başlıyorsunuz?',
  en: 'Welcome. How do you want to start?',
}

const inside = ({ accountId, account, projectId }: Project): readonly Stop[] => [
  { path: '/', tr: 'Projelerim', en: 'My projects' },
  ACCOUNT_FORM,
  { path: `/accounts/${accountId}`, tr: account, en: account },
  { path: `/accounts/${accountId}/projects/new`, tr: 'Yeni proje', en: 'New project' },
  // The entry of the project, which leads on to the first section with a screen.
  { path: `/projects/${projectId}`, tr: 'Weld log', en: 'Weld log' },
  { path: `/projects/${projectId}/m/ndt`, tr: 'NDT', en: 'NDT' },
  { path: `/projects/${projectId}/m/nowhere`, tr: 'Bölüm', en: 'Section' },
  { path: `/projects/${projectId}/people`, tr: 'Kişiler ve davet', en: 'People and invitations' },
  {
    path: `/projects/${projectId}/people/invite`,
    tr: 'Kişiler ve davet',
    en: 'People and invitations',
  },
  { path: `/projects/${projectId}/operations`, tr: 'Son işlemler', en: 'Recent operations' },
  { path: `/projects/${projectId}/roles`, tr: 'Roller', en: 'Roles' },
  {
    path: `/accounts/${accountId}/people`,
    tr: 'Firma hesabındaki kişiler',
    en: 'People in the company account',
  },
]

/** Everything on the page has come: what is still loading says so to a screen reader too. */
const settled = (page: Page): Promise<void> =>
  expect(page.locator('[aria-busy=true]')).toHaveCount(0)

/** Long names, a party and an open invitation, so that the pages have something on them. */
async function fullProject(owner: Visitor): Promise<Project> {
  const project = await openProject(owner, {
    account: 'Uzun Adli Ornek Yapi ve Endustri Insaat Taahhut',
    project: 'Rafineri Genisletme Birinci Etap Boru Hatlari',
  })
  const partyId = await addParty(owner, project, 'Ornek Borulama ve Montaj', 'subcontractor')
  const { email } = person('Kimse')
  await invite(owner, project, email, { partyId, roleKeys: ['subcon_quality'] })
  return project
}

test('every page speaks English to someone who chose English', async ({ visitor }) => {
  const owner = await visitor()
  const { page } = owner
  const someone = person('Test Owner')
  await page.goto('/login')
  await button(page, 'English').click()
  await expect(heading(page, 'Sign in')).toBeVisible()
  await page.getByRole('link', { name: 'Create account' }).click()
  await expectPage(page, 'Create account')
  await expect(page.getByRole('radio', { name: 'English' })).toBeChecked()
  await page.getByRole('textbox', { name: 'Full name' }).fill(someone.name)
  await page.getByRole('textbox', { name: 'Email' }).fill(someone.email)
  await someone.password.use((value) => page.getByLabel('Password', { exact: true }).fill(value))
  await button(page, 'Create account').click()
  await expectPage(page, 'Welcome. How do you want to start?')

  // Every page is opened anew: the language comes from the account, not from what was on screen.
  const inEnglish = async ({ path, en }: Stop): Promise<void> => {
    await page.goto(path)
    await expectPage(page, en)
    await settled(page)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    // The names made up above have no Turkish letter: one here is a text left in Turkish.
    expect(await page.locator('body').innerText(), path).not.toMatch(/[çğıöşüÇĞİÖŞÜ]/)
  }
  await inEnglish(FIRST_VISIT)
  await inEnglish({ path: '/invite', tr: 'Proje daveti', en: 'Project invitation' })
  await inEnglish(ACCOUNT_FORM)
  await expect(page.getByRole('textbox', { name: 'Company account name' })).toBeVisible()
  for (const stop of inside(await fullProject(owner))) await inEnglish(stop)
})

test('nothing reaches over the edge of a phone', async ({ visitor }) => {
  const phone = { viewport: { width: 375, height: 812 }, hasTouch: true }
  const guest = await visitor(phone)
  const owner = await visitor(phone)
  await register(owner, person('Uzunca Adli Soyadli Deneme Kisisi'))
  const fits = async (page: Page, { path, tr }: Stop): Promise<void> => {
    await page.goto(path)
    await expectPage(page, tr)
    await settled(page)
    expect(await overflowOf(page), path).toEqual([])
  }
  for (const stop of OUTSIDE) await fits(guest.page, stop)
  await fits(owner.page, FIRST_VISIT)
  await fits(owner.page, ACCOUNT_FORM)
  await expect(owner.page.getByRole('textbox', { name: 'Firma hesabı adı' })).toBeVisible()
  for (const stop of inside(await fullProject(owner))) await fits(owner.page, stop)
})

test('a role with all its boxes fits the narrowest phone, each big enough for a finger', async ({
  visitor,
}) => {
  const owner = await visitor({ viewport: { width: 320, height: 640 }, hasTouch: true })
  const { page } = owner
  await register(owner, person('Dar Ekran Sahibi'))
  const project = await openProject(owner, { account: 'Dar Yapı', project: 'Dar Proje' })
  await page.goto(`/projects/${project.projectId}/roles`)
  await page.getByRole('button', { name: /^Kalite mühendisi / }).click()
  const role = card(page, 'Kalite mühendisi')
  // The list gives its place to the role; the way back is there.
  await expect(role.getByRole('heading', { name: 'Kalite mühendisi' })).toBeFocused()
  await role.getByRole('button', { name: /^Weld log: tablolar/ }).click()
  await role.getByRole('button', { name: /^Weld Alanlar/ }).click()
  await expect(box(page, 'RT category: değiştirme')).toBeChecked()
  expect(await overflowOf(page)).toEqual([])
  const low = await role
    .locator('label:has(input), button')
    .evaluateAll((all) =>
      all
        .filter((one) => one.getBoundingClientRect().height < 44)
        .map(({ textContent }) => textContent),
    )
  expect(low).toEqual([])
  await button(role, 'Bütün roller').click()
  await expect(page.getByRole('button', { name: /^Kalite mühendisi / })).toBeFocused()
})

test('the bar for saving covers nothing that has the focus, on a low phone either', async ({
  visitor,
}) => {
  const owner = await visitor({ viewport: { width: 320, height: 640 } })
  const { page } = owner
  await register(owner, person('Alçak Ekran Sahibi'))
  const project = await openProject(owner, { account: 'Alçak Yapı', project: 'Alçak Proje' })
  await page.goto(`/projects/${project.projectId}/roles`)
  await page.getByRole('button', { name: /^Kalite mühendisi / }).click()
  await button(card(page, 'Kalite mühendisi'), 'Kopyala').click()
  await expect(page.getByRole('textbox', { name: 'Rolün adı', exact: true })).toBeFocused()
  const underBar = (): Promise<string | null> =>
    page.evaluate(() => {
      const [focused, bar] = [document.activeElement, document.querySelector('.save-bar')]
      if (focused === null || bar === null) throw new Error('nothing has the focus, or no bar')
      if (bar.contains(focused)) return null
      const covers = focused.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 1
      return covers ? focused.outerHTML.slice(0, 120) : null
    })
  const covered = [await underBar()]
  for (let step = 0; step < 25; step += 1) {
    await page.keyboard.press('Tab')
    covered.push(await underBar())
  }
  expect(covered.filter((one) => one !== null)).toEqual([])
})

test('the last of fifty roles is reached without the end of the page', async ({ visitor }) => {
  const owner = await visitor({ viewport: { width: 1280, height: 720 } })
  const { page } = owner
  await register(owner, person('Çok Rollü Sahip'))
  const project = await openProject(owner, { account: 'Çok Yapı', project: 'Çok Rollü Proje' })
  await page.route('**/api/projects/*/roles', async (route) => {
    const answer = await route.fetch()
    const body = (await answer.json()) as { data: { roles: { id: string }[] } }
    const { roles } = body.data
    const more = Array.from({ length: 50 - roles.length }, (_, n) => ({
      ...roles[0],
      id: `made_up_${String(n)}`,
      label: { tr: `Zemin rolü ${String(n + 10)}`, en: `Zemin ${String(n + 10)}` },
    }))
    const data = { ...body.data, roles: [...roles, ...more] }
    await route.fulfill({ response: answer, json: { ...body, data } })
  })
  await page.goto(`/projects/${project.projectId}/roles`)
  const list = page.getByRole('list', { name: 'Projedeki roller' })
  await expect(list.getByRole('button')).toHaveCount(50)
  const heights = await list.evaluate((one) => [one.clientHeight, one.scrollHeight] as const)
  expect(heights[0]).toBeLessThanOrEqual(720)
  expect(heights[1]).toBeGreaterThan(heights[0])
  await list.evaluate((one) => {
    one.scrollIntoView({ block: 'start' })
    one.scrollTop = one.scrollHeight
  })
  await expect(list.getByRole('button').last()).toBeInViewport({ ratio: 1 })
})

test('an invitation can be made with the keyboard alone', async ({ visitor }) => {
  const owner = await visitor()
  const { page } = owner
  await register(owner, person('Klavye Kullanan'))
  const project = await openProject(owner, { account: 'Klavye Yapı', project: 'Klavye Projesi' })
  await addParty(owner, project, 'Örnek Taşeron', 'subcontractor')
  const { email } = person('Klavyeyle Davetli')
  await page.goto(`/projects/${project.projectId}/people`)
  await expect(card(page, 'Üyeler')).toBeVisible()
  const { keyboard } = page

  /** Goes on with Tab until the wanted element has the focus; a trap or a gap ends in a fault. */
  const tabTo = async (target: ReturnType<typeof button>): Promise<void> => {
    for (let presses = 0; presses < 25; presses += 1) {
      if (await target.evaluate((element) => element === document.activeElement)) return
      await keyboard.press('Tab')
    }
    await expect(target).toBeFocused()
  }

  await tabTo(button(page, 'Kişi davet et'))
  await keyboard.press('Enter')
  const form = card(page, 'Projeye davet et')
  await expect(form.getByRole('textbox', { name: 'E-posta' })).toBeFocused()
  await keyboard.type(email)
  const party = form.getByRole('combobox', { name: 'Taraf' })
  await tabTo(party)
  await keyboard.press('ArrowDown')
  await expect(party.getByRole('option', { selected: true })).toHaveText('Örnek Taşeron (Taşeron)')
  await tabTo(box(page, SUBCONTRACTOR_ROLE))
  await keyboard.press('Space')
  await expect(box(page, SUBCONTRACTOR_ROLE)).toBeChecked()
  await keyboard.press('Enter')

  await expect(linkField(page)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Davet bağlantısı' })).toBeFocused()
  await expect(row(card(page, 'Açık davetler'), email)).toBeVisible()
})
