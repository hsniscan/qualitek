import type { Locator, Page } from '@playwright/test'
import type { Installation } from './installation.ts'
import { person, type Person } from './people.ts'
import { accept, addParty, invite, openProject, register, type Project } from './requests.ts'
import type { Visitor } from './visitor.ts'
import { weldLog } from './weld-log.ts'

// A weld log somebody else deletes from, and "Silinenler" (decision 0023, NK-3 §3).

export const WIDE = { viewport: { width: 1440, height: 900 } }
export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

export interface Site {
  readonly project: Project
  /** Who deletes from somewhere else. */
  readonly owner: Visitor
  readonly guest: Visitor
  readonly who: Person
  readonly company: string
  readonly welds: readonly string[]
  readonly at: (section: string) => string
}
export async function site(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  names: readonly [owner: string, guest: string],
  role = 'qc_engineer',
): Promise<Site> {
  const [owner, guest] = [await visitor(WIDE), await visitor(WIDE)]
  await register(owner, person(names[0]))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const who = person(names[1])
  await register(guest, who)
  await accept(
    guest,
    await invite(owner, project, who.email, { partyId: company, roleKeys: [role] }),
  )
  const made = weldLog({
    projectId: project.projectId,
    companies: [{ id: company, welder: 'K-014' }],
    welds: 12,
  })
  // none of them has a rate yet: the rules give it
  await installation.addRecords({
    ...made,
    records: made.records.map((one) =>
      one.type === 'weld' ? { ...one, data: { ...one.data, ndt: undefined } } : one,
    ),
  })
  return {
    ...{ project, owner, guest, who, company },
    welds: made.records.filter(({ type }) => type === 'weld').map(({ id }) => id),
    at: (section) => `/projects/${project.projectId}/m/${section}`,
  }
}

export const bin = (page: Page): Locator =>
  page.getByRole('dialog', { name: 'Silinenler', exact: true })
/** By its number; there may be another one of the same number. */
export const rowOf = (page: Page, name: string): Locator =>
  bin(page).getByRole('listitem').filter({ hasText: name })
/** Its name goes on with what tells it from another one of that number. */
export const back = (page: Page, name: string): Locator =>
  rowOf(page, name).getByRole('button', { name: new RegExp(`^Geri getir: ${name}(,|$)`) })
/** The request that brings one back. */
export const BACK = /\/restore$/
