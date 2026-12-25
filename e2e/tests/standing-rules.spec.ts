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
  const at = `/projects/${project.projectId}/m`

  await test.step('without a rule there is nothing over the table', async () => {
    await page.goto(`${at}/ndt/ndt_rules_grid`)
    await expect(rules(page)).toBeVisible()
    await expect(strip(page)).toHaveText('')
  })
  const top = await topOf(page)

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
    expect(await topOf(page)).toBe(top)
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
    await expect(strip(page)).toContainText(
      'Kurallar bu arada değişti; hiçbir kayıt değiştirilmedi.',
    )
    await expect(strip(page)).toContainText(WILL)
    expect(await topOf(page)).toBe(top)
  })

  await test.step('a double click puts them to the welds once', async () => {
    await button(strip(page), 'Uygula').dblclick()
    await expect(strip(page)).toContainText('7 kayıt değişti.')
    await expect(button(strip(page), 'Geri al')).toBeVisible()
    expect(await topOf(page)).toBe(top)
  })

  await test.step('the weld log has the rates and their rule, and the typed one', async () => {
    await page.goto(`${at}/weld_log`)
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
  await page.goto(`/projects/${project.projectId}/m/ndt/ndt_rules_grid`)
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

  await test.step('undone, the welds are as they were and would change again', async () => {
    await menu.getByRole('link', { name: 'NDT', exact: true }).click()
    await page.getByRole('link', { name: 'NDT rules', exact: true }).click()
    await expect(strip(page)).toContainText('7 kayıt değişti.')
    await button(strip(page), 'Geri al').click()
    await expect(strip(page)).toContainText('7 kayıt geri alındı.')
    await expect(strip(page)).toContainText(WILL)
    await menu.getByRole('link', { name: 'Weld log', exact: true }).click()
    await toRates(page)
    await says(page, 2, RT, '')
    await says(page, 1, RT, '%10')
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
    await page.goto(`/projects/${project.projectId}/m/ndt/ndt_rules_grid`)
    await expect(page.locator('main')).toContainText(/kendiliğinden uygulanmaz|erişiminiz yok/)
    await expect(strip(page)).toHaveCount(0)
    expect(asked.filter((url) => url.includes('/fills/'))).toEqual([])
  }
})
