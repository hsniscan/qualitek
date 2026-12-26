import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import {
  accept,
  addParty,
  addRecord,
  changeRole,
  invite,
  openProject,
  register,
  type Project,
} from '../src/requests.ts'
import { button, comeBackToTheTab } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { cellBox, status } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// Two people (decision 0031, section 6): one types in a window over a table, the other changes the roles. The table is
// read anew, and what was typed is still there, with the focus in it. Where the form is another one by then it is only
// read. What the focus of a real browser does when the page under a window goes can only be seen here.

test.use({ installationName: 'window-renewed' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = { width: 390, height: 844 }

const sheet = (page: Page): Locator => page.locator('dialog.form-dialog')
const box = (page: Page, name: string): Locator =>
  sheet(page).getByRole('textbox', { name, exact: true })
const alert = (page: Page): Locator => sheet(page).locator('.form-foot .alert')
const grid = (page: Page): Locator => page.getByRole('grid')
const rowOf = (page: Page, row: number): Locator =>
  page.locator(`.grid-body > [data-row="${String(row)}"]`)

interface Site {
  readonly owner: Visitor
  readonly engineer: Visitor
  readonly project: Project
  readonly rename: (name: string) => Promise<void>
}
async function site(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  names: readonly [owner: string, engineer: string],
): Promise<Site> {
  const [owner, engineer] = [await visitor(WIDE), await visitor(WIDE)]
  await register(owner, person(names[0]))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const guest = person(names[1])
  await register(engineer, guest)
  const choice = { partyId: company, roleKeys: ['qc_engineer'] }
  await accept(engineer, await invite(owner, project, guest.email, choice))
  const companies = [{ id: company, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId: project.projectId, companies, welds: 5 }))
  await addRecord(owner, project, 'ndt_rule', {
    ...{ weld_types: ['bw'], size_min: 6, vt_rate: 100, note: 'Müşteri istedi' },
    rates: { rt: { percent: 20 } },
  })
  // One that the engineer does not have: the definition is another one, and nothing of theirs is.
  const rename = (name: string): Promise<void> =>
    changeRole(owner, project, () => ({
      ...{ kind: 'rename', role: 'qc_inspector' },
      label: { tr: name, en: name },
    }))
  return { owner, engineer, project, rename }
}

/** The table is read anew under the window, and held back until it was looked at without rows. */
async function readAnew(page: Page, meanwhile: () => Promise<void>): Promise<void> {
  let open = (): void => undefined
  const isOpen = new Promise<void>((resolve) => {
    open = resolve
  })
  const views = '**/api/projects/*/views/*'
  await page.route(views, async (route) => {
    await isOpen
    await route.continue()
  })
  await comeBackToTheTab(page)
  await expect(grid(page)).toHaveCount(0)
  await meanwhile()
  open()
  await expect(grid(page)).toHaveCount(1)
  await page.unroute(views)
}

test('what is typed in a window stays while the roles are changed, and is saved', async ({
  visitor,
  installation,
}) => {
  const { engineer, project, rename } = await site(visitor, installation, [
    'Ada Örnek',
    'Alp Deneme',
  ])
  const { page } = engineer
  // the table and the window read at the same time
  engineer.mayBeBusy()

  await test.step('a drawing that is opened from the cell of a weld', async () => {
    await page.goto(`/projects/${project.projectId}/m/weld_log`)
    await button(page, 'Yeni Weld').click()
    await expect(cellBox(page)).toBeFocused()
    await page.keyboard.type('ISO-09031')
    await page.keyboard.press('Tab')
    await button(page, 'Yeni Isometric aç').click()
    const revision = box(page, 'Revision')
    await expect(revision).toBeFocused()
    await page.keyboard.type('1')
    await expect(button(sheet(page), 'Aç')).toBeEnabled()
    await rename('Saha inspektörü')
    await readAnew(page, async () => {
      await expect(revision).toBeFocused()
      await page.keyboard.type('2')
    })
    await expect(revision).toBeFocused()
    await page.keyboard.type('3')
    await expect(revision).toHaveValue('123')
    await expect(alert(page)).toBeEmpty()
    await expect(sheet(page)).toContainText('1 satır bu numarayı bekliyor')
    await page.keyboard.press('Enter')
    await expect(sheet(page)).toHaveCount(0)
    await expect(status(page)).toContainText('ISO-09031 açıldı, 1 satır ona bağlandı.')
    await expect(page.locator('.grid-row.is-new').first()).toContainText('ISO-09031')
    // in the table, and in none of its cells: which one is open to them nobody has said
    await expect(grid(page)).toBeFocused()
  })

  await test.step('a rule that is put right', async () => {
    await page.goto(`/projects/${project.projectId}/m/ndt/ndt_rules_grid`)
    await rowOf(page, 0).locator('[data-column="1"]').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Değiştir', exact: true }).click()
    await box(page, 'RT').fill('3')
    await rename('Gece inspektörü')
    await readAnew(page, async () => {
      await expect(box(page, 'RT')).toBeFocused()
      await page.keyboard.type('0')
    })
    await expect(box(page, 'RT')).toBeFocused()
    await expect(box(page, 'RT')).toHaveValue('30')
    await expect(box(page, 'Not')).toHaveValue('Müşteri istedi')
    await expect(alert(page)).toBeEmpty()
    await button(sheet(page), 'Kaydet').click()
    await expect(sheet(page)).toHaveCount(0)
    await expect(rowOf(page, 0)).toContainText('%30')
  })

  await test.step('a rule that is added, saved while the table is on its way', async () => {
    await button(page, 'Kural ekle').click()
    await box(page, 'UT').fill('15')
    await rename('Gündüz inspektörü')
    await readAnew(page, async () => {
      await button(sheet(page), 'Kaydet').dblclick()
      await expect(sheet(page)).toContainText('Kaydediliyor…')
    })
    await expect(sheet(page)).toHaveCount(0)
    await expect(rowOf(page, 1)).toContainText('NDT-002')
    await expect(rowOf(page, 2)).toHaveCount(0)
    await expect(button(page, 'Kural ekle')).toBeFocused()
  })
})

test('a window whose form is another one by then is only read, on a phone as well', async ({
  visitor,
  installation,
}) => {
  const { engineer, owner, project } = await site(visitor, installation, [
    'Ece Örnek',
    'Efe Deneme',
  ])
  const { page } = engineer
  await page.goto(`/projects/${project.projectId}/m/ndt/ndt_rules_grid`)
  await rowOf(page, 0).locator('[data-column="1"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Değiştir', exact: true }).click()
  await box(page, 'RT').fill('35')
  await box(page, 'Diameter En az').fill('8')

  await test.step('the note is hidden from them, and the window has only what they typed', async () => {
    await changeRole(owner, project, ({ roles }) => {
      const own = roles.find(({ id }) => id === 'qc_engineer')
      const hidden = own?.grants['hidden_fields'] as Record<string, readonly string[]> | undefined
      return {
        ...{ kind: 'grants', role: 'qc_engineer' },
        grants: {
          ...own?.grants,
          hidden_fields: { ...hidden, ndt_rule: [...(hidden?.['ndt_rule'] ?? []), 'note'] },
        },
      }
    })
    // the rows are asked for as the table still is: with the note
    engineer.expectRefusal('400 POST /api/projects/:id/records/ndt_rule/query')
    await comeBackToTheTab(page)
    await expect(alert(page)).toHaveText(
      'Bu form siz yazarken değişti. Yazdıklarınız yukarıda; pencereyi kapatıp yeniden açın.',
    )
    await expect(alert(page)).toBeFocused()
    await expect(sheet(page).locator('.form-value')).toHaveText(['8', '35'])
    await expect(sheet(page)).not.toContainText('Müşteri istedi')
    await expect(sheet(page).getByRole('textbox')).toHaveCount(0)
    await expect(button(sheet(page), 'Kaydet')).toBeDisabled()
    for (const size of [PHONE, WIDE.viewport]) {
      await page.setViewportSize(size)
      await expect.poll(() => overflowOf(page), { timeout: 2_000 }).toEqual([])
      await expect(alert(page)).toBeInViewport()
      await expect(button(sheet(page), 'Vazgeç')).toBeInViewport()
    }
  })

  await test.step('closed and opened again it is theirs again', async () => {
    await button(sheet(page), 'Vazgeç').click()
    await button(page, 'Kaydetmeden kapat').click()
    await expect(sheet(page)).toHaveCount(0)
    await expect(grid(page)).toBeFocused()
    await rowOf(page, 0).locator('[data-column="1"]').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Değiştir', exact: true }).click()
    await expect(box(page, 'RT')).toHaveValue('20')
    await expect(box(page, 'Not')).toHaveCount(0)
  })
})

/** Without the rules in any list of the role; what it had, to be given back. */
async function closeRules(owner: Visitor, project: Project): Promise<object> {
  const without = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.filter((one) => one !== 'ndt_rule')
    if (typeof value !== 'object' || value === null) return value
    const entries = Object.entries(value).filter(([key]) => key !== 'ndt_rule')
    return Object.fromEntries(entries.map(([key, one]) => [key, without(one)]))
  }
  let had: object = {}
  await changeRole(owner, project, ({ roles }) => {
    had = roles.find(({ id }) => id === 'qc_engineer')?.grants ?? {}
    return { kind: 'grants', role: 'qc_engineer', grants: without(had) }
  })
  return had
}

test('a table that is closed to them leaves the window with what they typed, and only that', async ({
  visitor,
  installation,
}) => {
  const { engineer, owner, project } = await site(visitor, installation, [
    'Oya Örnek',
    'Okan Deneme',
  ])
  const { page } = engineer
  engineer.mayBeBusy()
  const over = page.getByText('Bu bölüm bulunamadı')
  let had: object = {}
  /** They come back to the tab: the rows are asked for as the table was, and then the table. */
  const hears = async (): Promise<void> => {
    engineer.expectRefusal('404 POST /api/projects/:id/records/ndt_rule/query')
    engineer.expectRefusal('404 POST /api/projects/:id/records/ndt_rule/count')
    engineer.expectRefusal('404 GET /api/projects/:id/views/ndt_rules_grid')
    await comeBackToTheTab(page)
    await expect(over).toBeVisible()
  }

  await test.step('a rule that is changed, on a phone as well', async () => {
    await page.goto(`/projects/${project.projectId}/m/ndt/ndt_rules_grid`)
    await rowOf(page, 0).locator('[data-column="1"]').click({ button: 'right' })
    await page.getByRole('menuitem', { name: 'Değiştir', exact: true }).click()
    await box(page, 'RT').fill('35')
    had = await closeRules(owner, project)
    await hears()
    await expect(alert(page)).toHaveText(
      'Bu form size artık açık değil. Yazdıklarınız yukarıda; gerekiyorsa kopyalayıp pencereyi kapatın.',
    )
    await expect(alert(page)).toBeFocused()
    await expect(sheet(page).locator('.form-value')).toHaveText(['35'])
    await expect(sheet(page)).not.toContainText('Müşteri istedi')
    await expect(sheet(page)).not.toContainText('NDT-001')
    await expect(sheet(page).getByRole('textbox')).toHaveCount(0)
    await expect(button(sheet(page), 'Kaydet')).toBeDisabled()
    for (const size of [PHONE, WIDE.viewport]) {
      await page.setViewportSize(size)
      await expect.poll(() => overflowOf(page), { timeout: 2_000 }).toEqual([])
      await expect(alert(page)).toBeInViewport()
      await expect(button(sheet(page), 'Vazgeç')).toBeInViewport()
    }
    await button(sheet(page), 'Vazgeç').click()
    await button(page, 'Kaydetmeden kapat').click()
    await expect(sheet(page)).toHaveCount(0)
  })

  await test.step('theirs again: the table is there, and a window with nothing typed goes with it', async () => {
    await changeRole(owner, project, () => ({
      ...{ kind: 'grants', role: 'qc_engineer', grants: had },
    }))
    await comeBackToTheTab(page)
    await expect(rowOf(page, 0)).toContainText('NDT-001')
    await button(page, 'Kural ekle').click()
    await expect(sheet(page)).toBeVisible()
    await closeRules(owner, project)
    await hears()
    await expect(sheet(page)).toHaveCount(0)
  })
})
