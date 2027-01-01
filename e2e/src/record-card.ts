import { expect, type Locator, type Page } from '@playwright/test'
import type { Installation } from './installation.ts'
import { person, type Person } from './people.ts'
import type { MadeRecords } from './records.ts'
import {
  accept,
  addParty,
  addRecord,
  changeRecord,
  invite,
  openProject,
  register,
  type Project,
} from './requests.ts'
import { button } from './screens.ts'
import type { Visitor } from './visitor.ts'
import { weldLog } from './weld-log.ts'

// The card of a record beside the weld log (decision 0032), as the tests of it find it on the page.

export const WIDE = { viewport: { width: 1440, height: 900 } }
/** The narrowest phone there is a rule for. */
export const PHONE = { viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true }

/** Beside the table, called by the whole number of its record. */
export const beside = (page: Page, name: string | RegExp): Locator =>
  page.getByRole('complementary', { name, exact: true })
/** Over the whole screen. */
export const over = (page: Page, name: string | RegExp): Locator =>
  page.getByRole('dialog', { name, exact: true })
/** Whichever is open. */
export const anyCard = (page: Page): Locator => page.locator('.record-card')
export const tab = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('tab', { name: new RegExp(`^${name}( ?\\d+)?$`) })
/** The value under the name of a field. */
export const fact = (scope: Locator, name: string): Locator =>
  scope
    .locator('.record-facts > div')
    .filter({ has: scope.page().locator('dt').getByText(name, { exact: true }) })
    .locator('dd')
/** What is pressed to change the value of a field: the value itself, or the pencil beside the links in it. */
export const toChange = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('button', { name: new RegExp(`^${name}: .*, değiştir$`) })
/** The box that is open on the card, in its place or in the sheet over it. */
export const cardBox = (page: Page): Locator => anyCard(page).locator('.cell-box')
/** Writes it over what stands there, and stays on the value. */
export async function writeOnCard(page: Page, name: string, text: string): Promise<void> {
  await toChange(anyCard(page), name).click()
  await cardBox(page).fill(text)
  await page.keyboard.press('Enter')
  await expect(cardBox(page)).toHaveCount(0)
}
/** Told from the others because the card is about it. */
export const rowInCard = (page: Page): Locator => page.locator('.grid-row.is-in-card')

/** The small button beside the number of a row, which is there while the mouse is on the row. */
export async function pressCardButton(page: Page, row: number): Promise<void> {
  const line = page.locator(`.grid-body [data-row="${String(row)}"]`)
  await line.hover()
  await button(line, 'Kartı aç').click()
}

export interface CardLog {
  readonly owner: Visitor
  readonly project: Project
  readonly made: MadeRecords
  readonly address: string
  /** Its subcontractors, by their names. */
  readonly parties: Readonly<Record<'Taşeron A' | 'Taşeron B', string>>
  /** Of a weld, by its place in the list from 0. */
  readonly weld: (n: number) => string
  /** The address of the card of a weld. */
  readonly cardOf: (weld: string) => string
  /** Somebody of a company of the project; the record log is not open yet. */
  readonly joins: (visitor: Visitor, who: Person, company: string, role?: string) => Promise<void>
}

/** Drawings of ten welds, one to "Taşeron A" and one to "Taşeron B" in turn; no weld is to be examined with UT. */
export async function cardLog(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  { name, welds = 40, options = WIDE }: { name: string; welds?: number; options?: object },
): Promise<CardLog> {
  const owner = await visitor(options)
  await register(owner, person(name))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const parties = {
    'Taşeron A': await addParty(owner, project, 'Taşeron A', 'subcontractor'),
    'Taşeron B': await addParty(owner, project, 'Taşeron B', 'subcontractor'),
  }
  const { projectId } = project
  const companies = [
    { id: parties['Taşeron A'], welder: 'K-014' },
    { id: parties['Taşeron B'], welder: 'K-021' },
  ]
  const plain = weldLog({ projectId, companies, welds })
  const ndt = { rt: { group_rate: 10 }, mt_pt: { group_rate: 100 }, ut: { group_rate: 0 } }
  const made = {
    ...plain,
    records: plain.records.map((one) =>
      one.type === 'weld' ? { ...one, data: { ...one.data, ndt } } : one,
    ),
  }
  await installation.addRecords(made)
  const address = `/projects/${projectId}/m/weld_log`
  const ids = made.records.filter(({ type }) => type === 'weld').map(({ id }) => id)
  return {
    ...{ owner, project, made, address, parties },
    weld: (n) => ids[n] ?? '',
    cardOf: (weld) => `${address}/weld_log_grid/r/weld/${weld}`,
    joins: async (other, who, company, role = 'subcon_quality') => {
      await register(other, who)
      const partyId = parties[company as keyof typeof parties]
      const choice = { partyId, roleKeys: [role] }
      await accept(other, await invite(owner, project, who.email, choice))
    },
  }
}

/** A test package and a WPS of its own for a weld, through the real API. */
export async function tie(log: CardLog, weld: string): Promise<void> {
  const { owner, project } = log
  const company = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const pack = await addRecord(owner, project, 'test_package', { tp_no: 'TP-01' })
  const wps = await addRecord(owner, project, 'wps', {
    ...{ wps_no: 'WPS-01', owner: company, process: ['gtaw', 'smaw'], status: 'approved' },
  })
  await changeRecord(owner, project, ['weld', weld], {
    ...{ test_package: { id: pack }, wps: { id: wps }, process: ['gtaw', 'smaw'] },
  })
}

/** How often each address was asked for from now on. */
export function countAsked(page: Page): (part: RegExp) => number {
  const asked: string[] = []
  page.on('request', (request) => {
    asked.push(`${request.method()} ${new URL(request.url()).pathname}`)
  })
  return (part) => asked.filter((one) => part.test(one)).length
}
