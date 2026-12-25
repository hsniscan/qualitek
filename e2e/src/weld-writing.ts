import { randomUUID } from 'node:crypto'
import type { Page, Request, Route } from '@playwright/test'
import { expect } from './fixtures.ts'
import type { Installation } from './installation.ts'
import { person } from './people.ts'
import type { MadeRecords } from './records.ts'
import { accept, addParty, changeRecord, invite, openProject, register } from './requests.ts'
import type { Visitor } from './visitor.ts'
import { cell, table } from './weld-cells.ts'
import { weldLog } from './weld-log.ts'

// Somebody types into a weld log over a network that is slow, while others change it.

export const WIDE = { width: 1440, height: 900 }

export interface Log {
  readonly page: Page
  readonly sent: readonly Sent[]
  readonly address: string
  readonly made: MadeRecords
  /** Every page of the list that was asked for is there, also those ahead. */
  readonly isQuiet: () => Promise<void>
  /** Lets one more person in, who writes too. */
  readonly joins: (visitor: Visitor, name: string) => Promise<void>
  /** Somebody else has written that. */
  readonly by: (
    visitor: Visitor,
    record: readonly [type: string, id: string],
    changes: object,
  ) => Promise<void>
}
export async function log(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  name: string,
  welds: number,
  isWelded: (n: number) => boolean = () => false,
): Promise<Log> {
  const owner = await visitor({ viewport: WIDE })
  await register(owner, person(name))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const { projectId } = project
  const companies = [{ id: company, welder: 'K-014' }]
  const made = weldLog({ projectId, companies, welds, isWelded })
  await installation.addRecords(made)
  const { page } = owner
  const sent: Sent[] = []
  page.on('request', (request) => {
    const record = /\/records\/weld\/([^/]+)\/update$/.exec(new URL(request.url()).pathname)?.[1]
    if (record === undefined) return
    const { changes } = request.postDataJSON() as Pick<Sent, 'changes'>
    sent.push({ record, changes })
  })
  const waiting = new Set<Request>()
  const isRows = (request: Request): boolean => /\/records\/weld\/query$/.test(request.url())
  page.on('request', (request) => {
    if (isRows(request)) waiting.add(request)
  })
  for (const end of ['requestfinished', 'requestfailed'] as const)
    page.on(end as 'requestfinished', (request) => waiting.delete(request))
  const address = `/projects/${projectId}/m/weld_log`
  return {
    ...{ page, sent, made, address },
    // The next one is asked for with the answer to the one before.
    isQuiet: async () => {
      let quiet = 0
      await expect
        .poll(() => (quiet = waiting.size === 0 ? quiet + 1 : 0), { intervals: [100] })
        .toBeGreaterThan(3)
    },
    joins: async (other, guestName) => {
      const guest = person(guestName)
      await register(other, guest)
      const choice = { partyId: company, roleKeys: ['project_manager'] }
      await accept(other, await invite(owner, project, guest.email, choice))
      await other.page.goto(address)
    },
    by: (other, record, changes) => changeRecord(other, project, record, changes),
  }
}
export interface Sent {
  readonly record: string
  readonly changes: Readonly<Record<string, unknown>>
}
export const after = (ms: number) => async (route: Route) => {
  await new Promise((done) => setTimeout(done, ms))
  await route.continue()
}
/** Whoever asks waits until it is let go. */
export function gate(): {
  readonly hold: (route: Route) => Promise<void>
  readonly open: () => void
} {
  let open = (): void => undefined
  const isOpen = new Promise<void>((resolve) => {
    open = resolve
  })
  return {
    hold: async (route) => {
      await isOpen
      await route.continue()
    },
    open: () => {
      open()
    },
  }
}
/** A page opens where it was left. */
export const toTop = (page: Page): Promise<void> =>
  table(page)
    .locator('..')
    .evaluate((scroller) => {
      scroller.scrollTop = 0
    })
export const QUERY = '**/records/weld/query'

/** Three welds of a drawing that comes before all others. */
export function before(
  { projectId, records, links }: MadeRecords,
  isoNo = 'ISO-01000',
): MadeRecords {
  const ids = new Map<string, string>()
  const added = records
    .filter(({ key }) => /^ISO-01001([|](SP-01([|]W0[123])?|SP-02))?$/.test(key))
    .map((one) => {
      const id = randomUUID()
      ids.set(one.id, id)
      const data = 'iso_no' in one.data ? { ...one.data, iso_no: isoNo } : one.data
      return { ...one, id, data, key: one.key.replace('ISO-01001', isoNo) }
    })
  const theirs = links.flatMap((one) => {
    const from = ids.get(one.from)
    return from === undefined ? [] : [{ ...one, from, to: ids.get(one.to) ?? one.to }]
  })
  return { projectId, records: added, links: theirs }
}

/** Said of a row that is still on its way, when somebody types there. */
export const COMING = 'Satır yükleniyor, gelince yazın.'

/** Down to a row that has not been read, and is not the first of them; its place in the list. */
export async function goFar(page: Page, column = 'Diameter'): Promise<number> {
  await (await cell(page, 1, column)).click()
  // How far that is depends on what had been read by the time that nothing more was.
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('PageDown')
    const row = await page.evaluate(() => {
      const own = document.querySelector('.grid-row:has(.grid-waiting[tabindex="0"])')
      const at = Number(own?.getAttribute('data-row') ?? 0)
      const above = document.querySelector(`.grid-row.is-coming[data-row="${String(at - 1)}"]`)
      return own === null || above === null ? null : at
    })
    if (row !== null) return row
  }
  throw new Error('every row has been read')
}

/** Which row they stand in; null: in none. */
export const standsIn = (page: Page): Promise<string | null> =>
  page.evaluate(
    () =>
      document
        .querySelector('.grid-body [role="gridcell"][tabindex="0"]')
        ?.closest('[data-row]')
        ?.getAttribute('data-row') ?? null,
  )

/** All rows in sight are there. */
export const isRead = (page: Page): Promise<void> =>
  expect(page.locator('.grid-row.is-coming')).toHaveCount(0)

/** They see that the row is there, and begin anew: so long after the last key (use-editing.ts, REST_MS). */
export async function looksUp(page: Page): Promise<void> {
  await isRead(page)
  const until = await page.evaluate(() => performance.now() + 750)
  await page.waitForFunction((at) => performance.now() > at, until)
}

/** The row that is at the upper edge of the table. */
export const scrollTo = (page: Page, row: number): Promise<void> =>
  table(page)
    .locator('..')
    .evaluate((scroller, at) => {
      const height = parseFloat(getComputedStyle(scroller).getPropertyValue('--grid-row'))
      scroller.scrollTop = at * height
    }, row)

/** The drawing and the number of the weld that is seen in the cell they stand in; null: none is. */
export const weldSeen = (page: Page): Promise<string | null> =>
  page.evaluate(() => {
    const own = document.querySelector('.grid-body [tabindex="0"]')?.closest('[data-row]')
    const text = own?.querySelector<HTMLElement>('.grid-frozen')?.innerText ?? ''
    const [iso, weld] = [/ISO-\d+[A-Z]?/.exec(text)?.[0], /\bW\d+[A-Z]?\b/.exec(text)?.[0]]
    return iso === undefined || weld === undefined ? null : `${iso} ${weld}`
  })
