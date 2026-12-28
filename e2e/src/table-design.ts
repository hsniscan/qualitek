import type { Locator, Page } from '@playwright/test'
import { expect } from './fixtures.ts'
import type { Installation } from './installation.ts'
import { person } from './people.ts'
import { accept, addParty, invite, openProject, register, type Project } from './requests.ts'
import { button } from './screens.ts'
import type { Visitor } from './visitor.ts'
import { table } from './weld-cells.ts'
import { weldLog } from './weld-log.ts'

// "Tabloyu düzenle" over the weld log (decision 0031), as the tests of it find it on the page.

export const WIDE = { viewport: { width: 1440, height: 900 } }
export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

export const columns = (page: Page): Locator =>
  page.getByRole('dialog', { name: 'Sütunlar', exact: true })
export const panel = (page: Page): Locator => page.locator('dialog.filter-panel:has(.design-step)')
export const heading = (page: Page): Locator => panel(page).getByRole('heading', { level: 2 })
export const listed = (page: Page): Locator => panel(page).getByRole('listitem')
/** Of the list in the panel; the name first, and under it what is written in it. */
export const row = (page: Page, name: string): Locator =>
  panel(page)
    .locator('.design-row')
    .filter({ has: page.locator('.design-name').getByText(name, { exact: true }) })
export const column = (page: Page, name: string): Locator =>
  page.getByRole('columnheader', { name, exact: true })

export interface Site {
  readonly owner: Visitor
  readonly project: Project
  readonly address: string
  /** Somebody of the main contractor, of a subcontractor or of the client, with the table before them. */
  readonly joins: (name: string, role: string, party?: string, options?: object) => Promise<Page>
}
export async function site(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  name: string,
  options: object = WIDE,
): Promise<Site> {
  const owner = await visitor(options)
  await register(owner, person(name))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const parties: Record<string, string> = {
    ours: await addParty(owner, project, 'Ana Yüklenici', 'main_contractor'),
    theirs: await addParty(owner, project, 'Taşeron A', 'subcontractor'),
  }
  const { projectId } = project
  const companies = [{ id: parties['theirs'] ?? '', welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId, companies, welds: 20 }))
  const address = `/projects/${projectId}/m/weld_log`
  await owner.page.goto(address)
  await expect(table(owner.page)).toBeVisible()
  return {
    ...{ owner, project, address },
    joins: async (who, role, party = 'ours', size = WIDE) => {
      if (party === 'client')
        parties[party] ??= await addParty(owner, project, 'İşveren B', 'client')
      const [other, guest] = [await visitor(size), person(who)]
      await register(other, guest)
      const choice = { partyId: parties[party] ?? '', roleKeys: [role] }
      await accept(other, await invite(owner, project, guest.email, choice))
      await other.page.goto(address)
      await expect(table(other.page)).toBeVisible()
      return other.page
    },
  }
}

export async function openPanel(page: Page): Promise<void> {
  await button(page, 'Sütunlar').click()
  await button(columns(page), 'Tabloyu düzenle').click()
  await expect(listed(page).first()).toBeVisible()
}
export async function toEffect(page: Page, name: string, kind: string): Promise<void> {
  await button(panel(page), 'Sütun ekle').click()
  const box = panel(page).getByRole('textbox', { name: 'Sütunun adı' })
  await expect(box).toBeFocused()
  await page.keyboard.type(name)
  await panel(page).getByRole('radio', { name: kind }).check()
}
export const next = async (page: Page): Promise<void> => {
  await button(panel(page), 'Devam').click()
  await expect(heading(page)).toHaveText('Kaydetmeden önce')
}
export const agree = (page: Page): Promise<void> => button(panel(page), 'Herkes için ekle').click()
/** Of a column something is chosen in: its own options, one after the other with Enter. */
export async function writeOptions(page: Page, options: readonly string[]): Promise<void> {
  await panel(page).getByRole('radio', { name: 'Kendim yazacağım' }).check()
  await panel(page).getByRole('textbox', { name: '1. seçenek' }).focus()
  for (const [at, name] of options.entries()) {
    if (at > 0) await page.keyboard.press('Enter')
    await page.keyboard.type(name)
  }
}
/** On the summary: what a role of another company gets of the new column. */
export const openTo = async (page: Page, role: string, right: string): Promise<void> => {
  await panel(page).getByRole('combobox', { name: role }).selectOption(right)
}
export const isAdded = (page: Page, name: string): Promise<void> =>
  expect(panel(page)).toContainText(`${name} eklendi.`)
