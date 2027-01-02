import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import type { MadeRecords } from '../src/records.ts'
import {
  accept,
  addParty,
  addRecord,
  invite,
  openProject,
  register,
  type Project,
} from '../src/requests.ts'
import { button, expectPage } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { cell, says } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// The rules of a table and the records that stand (decision 0030, section 5): the quality engineer writes a rule, is
// told how many welds it would change, puts it to them, finds the rate in the weld log, and undoes it.

test.use({ installationName: 'standing-rules' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = { width: 390, height: 844 }
const COMPANY = 'Ana Yüklenici'
const RT = 'RT (Radiography), NDT oranı'
const WILL = 'Bu kurallara göre 7 kayıt değişecek (Weld).'

/** The rate of the second weld was typed by hand: of the others nobody has said anything. */
function withOneRate({ records, ...rest }: MadeRecords): MadeRecords {
  const [, typed] = records.filter(({ type }) => type === 'weld')
  return {
    ...rest,
    records: records.map((one) =>
      one.type === 'weld' && one !== typed
        ? { ...one, data: { ...one.data, ndt: undefined } }
        : one,
    ),
  }
}

/** The rates stand side by side: from the one that has a name of its own the others are in sight. */
const toRates = async (page: Page): Promise<void> => {
  await cell(page, 0, 'VT oranı')
}
const strip = (page: Page): Locator => page.locator('.standing')
const rules = (page: Page): Locator => page.getByRole('grid', { name: 'NDT rules', exact: true })
const topOf = async (page: Page): Promise<number> => (await rules(page).boundingBox())?.y ?? 0

const WIDTHS = [390, 768, 1024, 1440] as const
/** As in use-small-screen.ts: below it the filters are behind one button. */
const SMALL = 700
/** There is the least room: the buttons are their icons there, as "Excel yükle" and "Excel'e aktar" stand beside them. */
const TIGHT: readonly number[] = [768, 1024]
/** Where the rows begin at each width: what is said over them must not move them. */
async function topsOf(page: Page): Promise<readonly number[]> {
  const tops: number[] = []
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    // The bar over the rows takes its other form, of another height, only after the page has become that wide.
    const bar = page.locator('.grid-filters')
    await expect(bar).toHaveClass(
      width < SMALL ? /is-small/ : TIGHT.includes(width) ? /is-tight/ : /is-whole/,
    )
    tops.push(await topOf(page))
  }
  await page.setViewportSize(WIDE.viewport)
  return tops
}
const at = (project: Project, section: string): string =>
  `/projects/${project.projectId}/m/${section}`

interface Site {
  readonly project: Project
  readonly joins: (visitor: Visitor, name: string, partyId: string, role: string) => Promise<void>
  readonly mainCompany: string
  readonly subCompany: string
}
async function site(owner: Visitor, installation: Installation): Promise<Site> {
  await register(owner, person('Ayşe Örnek'))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const mainCompany = await addParty(owner, project, COMPANY, 'main_contractor')
  const subCompany = await addParty(owner, project, 'Taşeron A', 'subcontractor')
  const companies = [{ id: subCompany, welder: 'K-014' }]
  const log = weldLog({ projectId: project.projectId, companies, welds: 10 })
  await installation.addRecords(withOneRate(log))
  return {
    ...{ project, mainCompany, subCompany },
    joins: async (visitor, name, partyId, role) => {
      const guest = person(name)
      await register(visitor, guest)
      const choice = { partyId, roleKeys: [role] }
      await accept(visitor, await invite(owner, project, guest.email, choice))
    },
  }
}

test('a rule is put to the welds that stand, and that is undone', async ({
  visitor,
  installation,
}) => {
  const [owner, engineer] = [await visitor(WIDE), await visitor(WIDE)]
  const { project, mainCompany, joins } = await site(owner, installation)
  await joins(engineer, 'Can Deneme', mainCompany, 'qc_engineer')
  const { page } = engineer

  await test.step('without a rule there is nothing over the table', async () => {
    await page.goto(at(project, 'ndt/ndt_rules_grid'))
    await expect(rules(page)).toBeVisible()
    await expect(strip(page)).toHaveText('')
  })
  // with a row in it, as in the steps after
  let tops: readonly number[] = []

  await test.step('BW from 4 inches on, RT 20: seven welds would change, the typed one stays', async () => {
    await button(page.locator('.grid-message'), 'Kural ekle').click()
    const sheet = page.getByRole('dialog', { name: 'Kural ekle', exact: true })
    await sheet.locator('label', { hasText: 'BW' }).first().click()
    await sheet.getByRole('textbox', { name: 'Diameter En az', exact: true }).fill('4')
    await sheet.getByRole('textbox', { name: /^RT/ }).fill('20')
    await button(sheet, 'Kaydet').click()
    await expect(sheet).toBeHidden()
    await expect(strip(page)).toContainText(WILL)
    await expect(strip(page)).toContainText('Elle yazılmış 1 kayda dokunulmaz.')
    tops = await topsOf(page)
    expect(await overflowOf(page)).toEqual([])
  })

  await test.step('on a phone it is read and pressed as well', async () => {
    await page.setViewportSize(PHONE)
    await expect(button(strip(page), 'Uygula')).toBeVisible()
    expect(await overflowOf(page)).toEqual([])
    await page.setViewportSize(WIDE.viewport)
  })

  await test.step('somebody else writes a rule: nothing is changed, and it is counted anew', async () => {
    await addRecord(engineer, project, 'ndt_rule', {
      ...{ weld_types: ['bw'], size_min: 6 },
      rates: { rt: { percent: 50 } },
    })
    engineer.expectRefusal('409 POST /api/projects/:id/fills/ndt_rule/apply')
    await button(strip(page), 'Uygula').click()
    await expect(strip(page)).toContainText('Kurallar bu arada değişti; uygulanmadı.')
    await expect(strip(page)).toContainText(WILL)
    expect(await topsOf(page)).toEqual(tops)
  })

  await test.step('whoever clicks on and on puts them to the welds once, and undoes nothing', async () => {
    const box = await button(strip(page), 'Uygula').boundingBox()
    if (box === null) throw new Error('no button')
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
    await button(strip(page), 'Uygula').click()
    for (let press = 0; press < 12; press += 1) await page.mouse.click(x, y, { delay: 250 })
    await expect(strip(page)).toHaveText('7 kayıt değişti.Geri al')
    await expect(button(strip(page), 'Geri al')).toBeEnabled()
    expect(await topsOf(page)).toEqual(tops)
  })

  await test.step('the weld log has the rates and their rule, and the typed one', async () => {
    await page.goto(at(project, 'weld_log'))
    await expectPage(page, 'Weld log')
    await toRates(page)
    await says(page, 0, RT, '')
    await says(page, 1, RT, '%10')
    await says(page, 2, RT, '%50')
    await says(page, 6, RT, '%20')
  })
})

test('it goes on while the person is in the weld log, and is undone when they come back', async ({
  visitor,
  installation,
}) => {
  const [owner, engineer] = [await visitor(WIDE), await visitor(WIDE)]
  const { project, mainCompany, joins } = await site(owner, installation)
  await joins(engineer, 'Can Deneme', mainCompany, 'qc_engineer')
  const { page } = engineer
  await page.goto(at(project, 'ndt/ndt_rules_grid'))
  await button(page.locator('.grid-message'), 'Kural ekle').click()
  const sheet = page.getByRole('dialog', { name: 'Kural ekle', exact: true })
  await sheet.locator('label', { hasText: 'BW' }).first().click()
  await sheet.getByRole('textbox', { name: 'Diameter En az', exact: true }).fill('4')
  await sheet.getByRole('textbox', { name: /^RT/ }).fill('20')
  await button(sheet, 'Kaydet').click()
  const menu = page.getByRole('navigation', { name: 'Ana menü' })

  await test.step('the old rates do not stay in the log', async () => {
    let letGo = (): void => undefined
    const held = new Promise<void>((resolve) => (letGo = resolve))
    await page.route('**/fills/*/apply', async (route) => {
      await held
      await route.continue()
    })
    await button(strip(page), 'Uygula').click()
    await expect(strip(page)).toContainText('Uygulanıyor…')
    await menu.getByRole('link', { name: 'Weld log', exact: true }).click()
    await expectPage(page, 'Weld log')
    await toRates(page)
    await says(page, 2, RT, '')
    letGo()
    await expect(await cell(page, 2, RT)).toHaveText('%20')
  })

  const toRules = async (): Promise<void> => {
    await menu.getByRole('link', { name: 'NDT', exact: true }).click()
    await page.getByRole('link', { name: 'NDT rules', exact: true }).click()
    await expect(strip(page)).toHaveText('7 kayıt değişti.Geri al')
  }
  await test.step('seen, it can still be undone after another look at the weld log', async () => {
    await toRules()
    await expect(button(strip(page), 'Geri al')).toBeEnabled()
    await menu.getByRole('link', { name: 'Weld log', exact: true }).click()
    await expectPage(page, 'Weld log')
    await toRules()
  })

  await test.step('undone, the welds are as they were and would change again', async () => {
    await button(strip(page), 'Geri al').click()
    await expect(strip(page)).toContainText('7 kayıt geri alındı.')
    await expect(strip(page)).toContainText(WILL)
    await menu.getByRole('link', { name: 'Weld log', exact: true }).click()
    await toRates(page)
    await says(page, 2, RT, '')
    await says(page, 1, RT, '%10')
  })

  await test.step('a key that is held down is one press', async () => {
    await page.goto(at(project, 'ndt/ndt_rules_grid'))
    const apply = button(strip(page), 'Uygula')
    await expect(apply).toBeEnabled()
    const written: string[] = []
    page.on('request', (request) => {
      if (/\/(revert|apply)$/.test(request.url())) written.push(request.url())
    })
    await apply.focus()
    for (let repeat = 0; repeat < 40; repeat += 1) {
      await page.keyboard.down('Enter')
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 50)))
    }
    await page.keyboard.up('Enter')
    await expect(strip(page)).toHaveText('7 kayıt değişti.Geri al')
    expect(written).toHaveLength(1)
  })
})

test('Ctrl+Z after "Uygula" takes the welds back, and only then the rule', async ({
  visitor,
  installation,
}) => {
  const [owner, engineer] = [await visitor(WIDE), await visitor(WIDE)]
  const { project, mainCompany, joins } = await site(owner, installation)
  await joins(engineer, 'Can Deneme', mainCompany, 'qc_engineer')
  const { page } = engineer
  const menu = page.getByRole('navigation', { name: 'Ana menü' })
  await addRecord(engineer, project, 'ndt_rule', {
    ...{ weld_types: ['bw'], size_min: 4 },
    rates: { rt: { percent: 20 } },
  })
  await page.goto(at(project, 'ndt/ndt_rules_grid'))
  await button(strip(page), 'Uygula').click()
  await expect(strip(page)).toHaveText('7 kayıt değişti.Geri al')
  const under = page.locator('.undo-said')
  const inLog = async (rate: string): Promise<void> => {
    await menu.getByRole('link', { name: 'Weld log', exact: true }).click()
    await toRates(page)
    await says(page, 2, RT, rate)
    await menu.getByRole('link', { name: 'NDT', exact: true }).click()
    await page.getByRole('link', { name: 'NDT rules', exact: true }).click()
  }

  await test.step('the rate of the rule is typed over, and put to the welds', async () => {
    await (await cell(page, 0, RT, rules(page))).click()
    await page.keyboard.type('30')
    await page.keyboard.press('Enter')
    await expect(await cell(page, 0, RT, rules(page))).toHaveText('%30')
    await expect(strip(page)).toContainText(WILL)
    await button(strip(page), 'Uygula').click()
    await expect(strip(page)).toContainText('7 kayıt değişti.')
  })

  await test.step('Ctrl+Z where they stand: the welds go back, and the rule stays', async () => {
    await page.keyboard.press('Control+z')
    await expect(strip(page)).toContainText('7 kayıt geri alındı.')
    await expect(under).toHaveText('Kuralların değiştirdiği kayıtlar geri alındı.')
    await expect(await cell(page, 0, RT, rules(page))).toHaveText('%30')
    await inLog('%20')
  })

  await test.step('Ctrl+Y does not put them to the welds again', async () => {
    // no button that would do nothing
    await expect(page.locator('.undo-button')).toHaveText(['Geri al'])
    await (await cell(page, 0, RT, rules(page))).click()
    await page.keyboard.press('Control+y')
    await expect(under).toContainText('üstteki “Uygula”ya basın.')
    await expect(strip(page)).toContainText(WILL)
  })

  await test.step('the next one is for the rule, and the one after that for the first time', async () => {
    await page.keyboard.press('Control+z')
    await expect(await cell(page, 0, RT, rules(page))).toHaveText('%20')
    await expect(strip(page)).toHaveText('')
    await page.keyboard.press('Control+z')
    await expect(strip(page)).toContainText('7 kayıt geri alındı.')
    await expect(await cell(page, 0, RT, rules(page))).toHaveText('%20')
    await inLog('')
  })
})

test('whoever does not put rules to them is told nothing of it', async ({
  visitor,
  installation,
}) => {
  const [owner, welding, sub] = [await visitor(WIDE), await visitor(WIDE), await visitor(WIDE)]
  const { project, mainCompany, subCompany, joins } = await site(owner, installation)
  await joins(welding, 'Ece Deneme', mainCompany, 'welding_engineer')
  await joins(sub, 'Efe Deneme', subCompany, 'subcon_quality')
  for (const { page } of [welding, sub]) {
    const asked: string[] = []
    page.on('request', (request) => asked.push(request.url()))
    await page.goto(at(project, 'ndt/ndt_rules_grid'))
    await expect(page.locator('main')).toContainText(/kendiliğinden uygulanmaz|erişiminiz yok/)
    await expect(strip(page)).toHaveCount(0)
    expect(asked.filter((url) => url.includes('/fills/'))).toEqual([])
  }
})
