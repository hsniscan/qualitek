import type { Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { person } from '../src/people.ts'
import {
  accept,
  addParty,
  endSession,
  invite,
  openProject,
  register,
  type Project,
} from '../src/requests.ts'
import { button, expectPage, expectPath, link, menu, signIn, signOut } from '../src/screens.ts'
import type { Installation } from '../src/installation.ts'
import type { Visitor } from '../src/visitor.ts'
import { cell, cellBox, problems, saved, says, status, typeAt } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// Typing into the cells of a table (decision 0024, 6-3c): a made-up weld log, the real server and Chrome.

test.use({ installationName: 'cell-writing' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const UPDATE = 'POST /api/projects/:id/records/weld/:id/update'

interface Site {
  readonly owner: Visitor
  readonly project: Project
  readonly address: string
  /** Lets one more person in, and shows them the table. */
  readonly joins: (visitor: Visitor, name: string, role: string) => Promise<void>
}
let count = 0
async function site(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
): Promise<Site & { readonly someone: ReturnType<typeof person> }> {
  count += 1
  const owner = await visitor(WIDE)
  const someone = person(`Ayşe Örnek ${String(count)}`)
  await register(owner, someone)
  const names = { account: 'Örnek Montaj', project: 'Deneme Terminali' }
  const project = await openProject(owner, names)
  const company = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const companies = [{ id: company, welder: 'K-014' }]
  const { projectId } = project
  await installation.addRecords(weldLog({ projectId, companies, welds: 40 }))
  const address = `/projects/${projectId}/m/weld_log`
  const shows = async (page: Page): Promise<void> => {
    await page.goto(address)
    await says(page, 0, 'Weld no', 'W01')
  }
  await shows(owner.page)
  return {
    ...{ owner, someone, project, address },
    joins: async (other, name, role) => {
      const guest = person(name)
      await register(other, guest)
      await accept(
        other,
        await invite(owner, project, guest.email, { partyId: company, roleKeys: [role] }),
      )
      await shows(other.page)
    },
  }
}

test('what is typed into a cell is there after a reload; what cannot be read is not lost', async ({
  visitor,
  installation,
}) => {
  const { owner } = await site(visitor, installation)
  const { page } = owner

  await test.step('a day without its year, Tab to the next cell, Enter back to the column below', async () => {
    await typeAt(page, 1, 'Weld date', '5.12')
    await page.keyboard.press('Tab')
    await expect(cellBox(page)).toBeFocused()
    await expect(cellBox(page)).toHaveAttribute('aria-label', 'WPS')
    // Over the four welders, over two that are filled in by themselves, and over the VT date.
    for (let n = 0; n < 6; n += 1) await page.keyboard.press('Tab')
    await expect(cellBox(page)).toHaveAttribute('aria-label', 'VT result')
    await page.keyboard.type('rej')
    await page.keyboard.press('Enter')
    await expect(cellBox(page)).toHaveAttribute('aria-label', 'Weld date')
    await page.keyboard.press('Escape')
    await says(page, 1, 'Weld date', '05.12.2026')
    await saved(page)
  })

  await test.step('a field of a side, an option and a fraction of an inch', async () => {
    await typeAt(page, 1, 'Side 1, Heat no', 'H-DENEME')
    await page.keyboard.press('Enter')
    await typeAt(page, 1, 'Diameter', '3/4')
    await page.keyboard.press('ArrowDown')
    await saved(page)
  })

  await test.step('all of it is there after a reload', async () => {
    await page.reload()
    await says(page, 1, 'Weld date', '05.12.2026')
    await says(page, 1, 'VT result', 'Rejected')
    await says(page, 1, 'Side 1, Heat no', 'H-DENEME')
    await says(page, 1, 'Diameter', '0,75 in')
  })

  await test.step('there is no 31 November: the text stays, and the way back to it', async () => {
    await typeAt(page, 2, 'Weld date', '31.11.2026')
    await page.keyboard.press('ArrowDown')
    const wrong = await cell(page, 2, 'Weld date')
    await expect(wrong).toHaveText('31.11.2026')
    await expect(wrong).toHaveAttribute('aria-invalid', 'true')
    await problems(page, 1).click()
    const line = page.locator('.problem-line')
    await expect(line).toContainText('ISO-01001 / SP-01 / W03')
    await expect(line).toContainText('Böyle bir tarih yok.')
    await button(page, 'Hücreye git').click()
    await expect(cellBox(page)).toHaveValue('31.11.2026')
    await expect(page.locator('.cell-tip')).toContainText('Eski değer duruyor')
    await page.keyboard.press('Escape')
    await says(page, 2, 'Weld date', '04.12.2026')
    await expect(page.locator('.write-problems')).toHaveCount(0)
  })

  await test.step('on the way out it is asked about what would be lost', async () => {
    await typeAt(page, 3, 'Diameter', 'geniş')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    const question = page.getByRole('dialog', { name: '1 hücre kaydedilmedi' })
    await link(menu(page), 'Isometrics').click()
    await button(question, 'Kal').click()
    await says(page, 3, 'Diameter', 'geniş')
    // Another tab of theirs has one more: signing out would take that too.
    const second = await owner.context.newPage()
    await second.goto(new URL(page.url()).pathname)
    await typeAt(second, 4, 'Diameter', 'dar')
    await second.keyboard.press('ArrowUp')
    await signOut(page)
    const leaving = page.getByRole('dialog', { name: '2 hücre henüz kaydedilmedi' })
    await expect(leaving).toContainText('Deneme Terminali: kaydedilmemiş 1 hücre var.')
    await expect(leaving).toContainText('Başka sekmede: 1 hücre.')
    await button(leaving, 'Bekle').click()
    await expectPage(page, 'Weld log')
    await signOut(page)
    await button(leaving, 'Bırak ve çık').click()
    await expectPage(page, 'Giriş yap')
    for (const tab of [page, second]) {
      await expectPage(tab, 'Giriş yap')
      expect(await tab.evaluate(() => window.sessionStorage.length)).toBe(0)
    }
  })
})

test('the way to a cell, pressed twice, leaves a box that writes: two values go to two rows', async ({
  visitor,
  installation,
}) => {
  const { owner } = await site(visitor, installation)
  const { page } = owner
  /** What cannot be read, and the list with the way to it. */
  const refused = async (row: number, text: string): Promise<void> => {
    await typeAt(page, row, 'Diameter', text)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await problems(page, 1).click()
  }

  await test.step('12 and Enter, 14 and Enter', async () => {
    await refused(2, 'abc')
    await button(page, 'Hücreye git').dblclick()
    await expect(cellBox(page)).toBeFocused()
    await expect(cellBox(page)).toHaveValue('abc')
    await page.keyboard.press('Control+a')
    await page.keyboard.type('12')
    await page.keyboard.press('Enter')
    await page.keyboard.type('14')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await says(page, 2, 'Diameter', '12 in')
    await says(page, 3, 'Diameter', '14 in')
    await saved(page)
    await expect(page.locator('.write-problems')).toHaveCount(0)
  })

  await test.step('pressed in the middle of a value it leaves that in the box; a press elsewhere writes it', async () => {
    await refused(6, 'dar')
    await button(page, 'Hücreye git').click()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('1')
    await button(page, 'Hücreye git').dblclick()
    await expect(cellBox(page)).toBeFocused()
    await page.keyboard.type('6')
    await expect(cellBox(page)).toHaveValue('16')
    await (await cell(page, 9, 'Diameter')).click()
    await says(page, 6, 'Diameter', '16 in')
    await saved(page)
  })

  await test.step('both are there after a reload', async () => {
    await page.reload()
    await says(page, 2, 'Diameter', '12 in')
    await says(page, 3, 'Diameter', '14 in')
    await says(page, 6, 'Diameter', '16 in')
  })
})

test('a lost connection and a page that is loaded again lose nothing', async ({
  visitor,
  installation,
}) => {
  const { owner, someone, address } = await site(visitor, installation)
  const { page, context } = owner

  await test.step('two cells wait, and go by themselves', async () => {
    owner.mayBeOffline()
    await context.setOffline(true)
    await typeAt(page, 1, 'Diameter', '12')
    await page.keyboard.press('Enter')
    await page.keyboard.type('14')
    await page.keyboard.press('ArrowDown')
    await expect(status(page)).toContainText('Bağlantı yok: 2 hücre bekliyor')
    await says(page, 2, 'Diameter', '14 in')
    await context.setOffline(false)
    await saved(page)
    await expect(status(page)).not.toContainText('Bağlantı yok')
  })

  await test.step('what waited when the page was loaded again is sent then', async () => {
    let isLost = true
    await page.route('**/update', (route) => (isLost ? route.abort() : route.continue()))
    await typeAt(page, 4, 'Diameter', '16')
    await page.keyboard.press('Enter')
    await expect(status(page)).toContainText('Bağlantı yok')
    // Left half typed; the browser asks before it lets the page go.
    await page.keyboard.type('1')
    page.once('dialog', (dialog) => void dialog.accept())
    isLost = false
    await page.reload()
    await says(page, 4, 'Diameter', '16 in')
    await saved(page)
    await says(page, 5, 'Diameter', '1')
    await problems(page, 1).click()
    await expect(page.locator('.problem-line')).toContainText('yarıda kaldınız')
    await button(page, 'Vazgeç').click()
    await page.reload()
    await says(page, 1, 'Diameter', '12 in')
    await says(page, 4, 'Diameter', '16 in')
  })

  await test.step('a session that ends takes nothing: it goes on once they are back', async () => {
    await endSession(owner)
    owner.expectRefusal(`401 ${UPDATE}`)
    await typeAt(page, 6, 'Diameter', '18')
    await page.keyboard.press('Enter')
    await signIn(page, someone)
    await expectPath(page, address)
    await says(page, 6, 'Diameter', '18 in')
    await saved(page)
    await page.reload()
    await says(page, 6, 'Diameter', '18 in')
  })
})

test('two people at one table, and who may not write what', async ({ visitor, installation }) => {
  const { owner, joins } = await site(visitor, installation)
  const [inspector, reader] = [await visitor(WIDE), await visitor(WIDE)]
  await joins(inspector, 'Can Deneme', 'qc_inspector')
  await joins(reader, 'Ece Deneme', 'read_only')
  const { page } = owner
  const other = inspector.page

  await test.step('the same cell: the second one is asked, and decides', async () => {
    await typeAt(page, 1, 'Diameter', '20')
    // While the owner is still in the cell.
    await typeAt(other, 1, 'Diameter', '22')
    await other.keyboard.press('Enter')
    await saved(other)
    owner.expectRefusal(`409 ${UPDATE}`)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await problems(page, 1).click()
    await expect(page.locator('.problem-line')).toContainText(
      'Siz yazarken bir başkası burayı 22 in yaptı.',
    )
    await button(page, '20 in yazılsın').click()
    await saved(page)
    await other.reload()
    await says(other, 1, 'Diameter', '20 in')
  })

  await test.step('another cell of the row: both are saved, and the change is told', async () => {
    await typeAt(other, 2, 'Wall thickness', '9,27')
    await other.keyboard.press('Enter')
    await saved(other)
    await typeAt(page, 2, 'Diameter', '24')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(status(page)).toContainText('Wall thickness 9,27 mm')
    await says(page, 2, 'Wall thickness', '9,27 mm')
    await says(page, 2, 'Diameter', '24 in')
    await expect(page.locator('.write-problems')).toHaveCount(0)
  })

  await test.step('a cell somebody may not write opens for nothing, and says so', async () => {
    await button(other, 'Sütunlar').click()
    await other.getByPlaceholder('Sütunun ya da grubun adı').fill('rt category')
    await other.keyboard.press('Enter')
    const locked = other.locator('[role="gridcell"]:focus')
    await expect(locked).toHaveAttribute('aria-readonly', 'true')
    await expect(locked).toHaveClass(/is-locked/)
    await other.keyboard.type('x')
    await expect(status(other)).toContainText('Bu hücreye yazamazsınız.')
    await expect(cellBox(other)).toHaveCount(0)
  })

  await test.step('who only reads has no box and no grey cell', async () => {
    const own = reader.page
    await (await cell(own, 1, 'Diameter')).dblclick()
    await own.keyboard.type('5')
    await expect(cellBox(own)).toHaveCount(0)
    await expect(own.locator('.is-locked')).toHaveCount(0)
  })
})
