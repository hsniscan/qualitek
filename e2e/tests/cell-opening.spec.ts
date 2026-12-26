import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { accept, addParty, addRecord, invite, openProject, register } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { cell, cellBox, says, status } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// A drawing and a spool that the program does not have are opened from the weld they were typed for (decision 0024,
// section 10), by the quality engineer of the ready packages, with the real server and Chrome. That a letter typed right
// after a press is in the window, and what Enter does in it, can only be seen here.

test.use({ installationName: 'cell-opening' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const COMPANY = 'Ana Yüklenici'
const SUBCONTRACTOR = 'Örnek Boru'
const WELDS = 10

interface Log {
  readonly quality: Visitor
  readonly address: string
  readonly projectId: string
  readonly joins: (name: string, role: string) => Promise<Visitor>
  /** By somebody else, from somewhere else. */
  readonly adds: (type: string, values: object) => Promise<string>
}
async function log(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
  name: string,
): Promise<Log> {
  const owner = await visitor(WIDE)
  await register(owner, person(`${name} Kurucu`))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, COMPANY, 'main_contractor')
  await addParty(owner, project, SUBCONTRACTOR, 'subcontractor')
  const { projectId } = project
  const companies = [{ id: company, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId, companies, welds: WELDS }))
  const address = `/projects/${projectId}/m/weld_log`
  const joins: Log['joins'] = async (guestName, role) => {
    const [other, guest] = [await visitor(WIDE), person(guestName)]
    await register(other, guest)
    const choice = { partyId: company, roleKeys: [role] }
    await accept(other, await invite(owner, project, guest.email, choice))
    await other.page.goto(address)
    await expect(button(other.page, 'Yeni Weld')).toBeEnabled()
    return other
  }
  return {
    ...{ address, projectId, joins },
    quality: await joins(`${name} Kalite`, 'qc_engineer'),
    adds: (type, values) => addRecord(owner, project, type, values),
  }
}
const keys = async (page: Page, ...names: readonly string[]): Promise<void> => {
  for (const name of names) await page.keyboard.press(name)
}
const window_ = (page: Page): Locator => page.locator('dialog.form-dialog')
const count = (page: Page): Locator => page.locator('main .grid-count')
interface Typed {
  readonly iso: string
  readonly spool?: string
  readonly rows: number
  readonly no?: string
}
/** From "Yeni Weld" through the first row; each Enter after it is one more like it. */
async function type(page: Page, { iso, spool = '', rows, no = 'W01' }: Typed): Promise<void> {
  await button(page, 'Yeni Weld').click()
  await expect(cellBox(page)).toBeFocused()
  await page.keyboard.type(iso)
  await keys(page, 'Tab')
  if (spool !== '') await page.keyboard.type(spool)
  await keys(page, 'Tab')
  await page.keyboard.type(no)
  await keys(page, 'Tab')
  await page.keyboard.type(COMPANY)
  await keys(page, 'Tab', 'Tab', 'Tab')
  await page.keyboard.type('BW')
  await keys(page, 'Tab', 'Tab')
  await page.keyboard.type('8')
  await keys(page, 'Enter')
  for (let n = 1; n < rows; n += 1) await keys(page, 'Enter')
}
const newRow = (n: number): number => WELDS + n

test('a drawing and its spool are opened for the four rows that wait for them, and taken back again', async ({
  visitor,
  installation,
}) => {
  const { quality, address, projectId } = await log(visitor, installation, 'Ada')
  const { page } = quality

  await test.step('four rows without a stop: one question, and nobody is moved', async () => {
    await type(page, { iso: 'ISO-09031', spool: 'SP-01', rows: 4 })
    await expect(status(page)).toContainText('ISO-09031 bulunamadı. 4 satır onu bekliyor.')
    await expect(button(page, 'Yeni Isometric aç')).toHaveCount(1)
    await expect(cellBox(page)).toBeFocused()
    await expect(await cell(page, newRow(0), 'Isometric')).toHaveClass(/is-asks/)
    await expect(page.locator('.write-problems')).toHaveCount(0)
    await expect(window_(page)).toHaveCount(0)
    expect(await overflowOf(page)).toEqual([])
  })

  await test.step('the window takes the letters that follow the press', async () => {
    // the similar numbers come in the middle of what is typed
    await page.route('**/records/weld/options', async (route) => {
      const isNear = 'near' in (route.request().postDataJSON() as object)
      if (isNear) await new Promise((done) => setTimeout(done, 300))
      await route.continue()
    })
    const ms = await page.evaluate(async () => {
      const ask = [...document.querySelectorAll('button')].find(
        (one) => one.textContent === 'Yeni Isometric aç',
      )
      const start = performance.now()
      ask?.click()
      // what the press has led to is there before any other event is
      await Promise.resolve()
      const field = document.querySelector('dialog.form-dialog input')
      const isThere = field !== null && document.activeElement === field
      await new Promise((done) => requestAnimationFrame(done))
      return isThere ? performance.now() - start : Infinity
    })
    test.info().annotations.push({ type: 'window, ms', description: ms.toFixed(0) })
    expect(ms).toBeLessThan(500)
    await page.keyboard.type('1', { delay: 0 })
    await expect(window_(page)).toContainText('Benzer numaralara bakılıyor')
    // Enter means nothing before they are there, and is not remembered
    await keys(page, 'Enter')
    await expect(button(window_(page), 'Aç')).toBeVisible()
    await page.keyboard.type('0')
    await expect(window_(page).getByRole('textbox', { name: 'Revision' })).toHaveValue('10')
    await expect(window_(page)).toContainText('4 satır bu numarayı bekliyor')
    await page.unroute('**/records/weld/options')
  })

  await test.step('no company is filled in; that of the rows is there to be pressed', async () => {
    const boxes = window_(page).getByRole('combobox', { name: /subcontractor/ })
    await expect(boxes).toHaveCount(2)
    for (const one of await boxes.all()) await expect(one).toHaveValue('')
    await button(window_(page), `Satırdaki firma: ${COMPANY}`).first().click()
    await expect(boxes.first().locator('option:checked')).toHaveText(new RegExp(COMPANY))
    await expect(boxes.last()).toHaveValue('')
    // Enter that takes one of the open list opens nothing yet
    await boxes.last().focus()
    await keys(page, 'Alt+ArrowDown', 'ArrowDown', 'Enter')
    await expect(boxes.last()).not.toHaveValue('')
    await expect(window_(page)).toBeVisible()
    await expect(button(window_(page), 'Aç')).toBeEnabled()
  })

  await test.step('its area and its line are asked, and a line that is not there opens nothing', async () => {
    await expect(window_(page).locator('.form-label')).toHaveText([
      ...[
        'Revision',
        'Area',
        'Line',
        'Erection subcontractor (field)',
        'Fabrication subcontractor (shop)',
      ],
    ])
    await window_(page).getByRole('combobox', { name: 'Area' }).selectOption({ label: 'Area 02' })
    const line = window_(page).getByRole('textbox', { name: 'Line' })
    await line.fill('L-999')
    await keys(page, 'Enter')
    await expect(window_(page).locator('.field-error')).toContainText('Bu numarada kayıt yok')
    await expect(line).toBeFocused()
    await expect(status(page)).toContainText('ISO-09031 bulunamadı. 4 satır onu bekliyor.')
    await line.fill('L-100')
  })

  await test.step('Enter opens it, the rows go to it, and its spool is the next question', async () => {
    // on a closed list as in a box
    await window_(page).locator('select').first().focus()
    await keys(page, 'Enter')
    await expect(window_(page)).toHaveCount(0)
    await expect(status(page)).toContainText('ISO-09031 açıldı, 4 satır ona bağlandı.')
    await expect(status(page)).toContainText('SP-01 bulunamadı. 4 satır onu bekliyor.')
    // back in the fifth row, which they have not begun
    await expect(await cell(page, newRow(4), 'Weld no')).toBeFocused()
    await button(page, 'Yeni Spool aç').click()
    await expect(window_(page)).toContainText('Isometric ISO-09031')
    await expect(button(window_(page), 'Aç')).toBeEnabled()
    await button(window_(page), 'Aç').click()
    await expect(window_(page)).toHaveCount(0)
    await expect(count(page)).toHaveText(`${String(WELDS + 4)} kayıt (4 yeni)`)
    for (const n of [0, 1, 2, 3]) {
      await says(page, newRow(n), 'Isometric', 'ISO-09031')
      await says(page, newRow(n), 'Spool', 'SP-01')
      await expect(await cell(page, newRow(n), 'Weld no')).toHaveText(
        new RegExp(`W0${String(n + 1)}$`),
      )
    }
    await says(page, newRow(0), 'Diameter', '8 in')
    for (const n of [0, 3]) {
      await says(page, newRow(n), 'Area', 'Area 02')
      await says(page, newRow(n), 'Line', 'L-100')
    }
  })

  await test.step('taken back in this order: the welds, the spool, the drawing', async () => {
    const asked = page.getByRole('dialog')
    for (const name of ['W04', 'W03', 'W02', 'W01', 'SP-01', 'ISO-09031']) {
      await keys(page, 'Control+z')
      await expect(asked).toContainText(`${name} silinsin mi?`)
      await button(asked, 'Kaydı sil').click()
      await expect(asked).toHaveCount(0)
      await expect(status(page)).toContainText('Geri alındı.')
    }
    await page.goto(`/projects/${projectId}/m/isometrics`)
    await expect(count(page)).toHaveText(/^\d+ kayıt$/)
    await expect(page.getByRole('gridcell', { name: 'ISO-09031' })).toHaveCount(0)
    await page.goto(address)
    await expect(count(page)).toHaveText(`${String(WELDS)} kayıt`)
  })
})

test('a number that was typed wrong leads to the one that is there', async ({
  visitor,
  installation,
}) => {
  const { quality } = await log(visitor, installation, 'Can')
  const { page } = quality
  await type(page, { iso: 'ISO-1001', rows: 2 })
  await expect(status(page)).toContainText('ISO-1001 bulunamadı. 2 satır onu bekliyor.')

  await test.step('from the list of the cell, reached with the arrow', async () => {
    await (await cell(page, newRow(0), 'Isometric')).click()
    await keys(page, 'F2')
    await expect(page.locator('.cell-list li')).toHaveText('Yeni Isometric aç: ISO-1001')
    await keys(page, 'ArrowDown', 'Enter')
    await expect(window_(page)).toContainText('Yeni Isometric: ISO-1001')
  })

  await test.step('Enter neither opens nor links while one is offered', async () => {
    const offered = window_(page).getByRole('group', { name: /başka yazılışla var/ })
    await expect(offered).toContainText('ISO-01001')
    await expect(offered).toContainText('Revision')
    await expect(offered).not.toContainText('Line')
    await expect(window_(page).getByRole('textbox', { name: 'Revision' })).toBeFocused()
    await page.keyboard.type('7')
    await keys(page, 'Enter', 'Enter')
    await expect(window_(page)).toBeVisible()
    await expect(button(window_(page), 'Yine de yeni aç')).toBeVisible()
  })

  await test.step('pressed, it is linked to both, and nothing was opened', async () => {
    await button(window_(page), 'Var olanı kullan: ISO-01001').click()
    await expect(window_(page)).toHaveCount(0)
    await says(page, newRow(0), 'Isometric', 'ISO-01001')
    await says(page, newRow(1), 'Isometric', 'ISO-01001')
    await expect(await cell(page, newRow(0), 'Isometric')).toBeFocused()
    await expect(status(page)).toContainText('2 satır ISO-01001 kaydına bağlandı.')
  })
})

test('two people type the same drawing: one is opened, and both have their rows on it', async ({
  visitor,
  installation,
}) => {
  const { quality, joins, adds } = await log(visitor, installation, 'Ece')
  const [one, two] = [quality, await joins('Deniz Saha', 'construction_engineer')]
  const inspector = await joins('Umut Denetçi', 'qc_inspector')
  await type(one.page, { iso: 'ISO-09050', rows: 2 })
  await type(two.page, { iso: 'ISO-09050', rows: 1, no: 'W07' })
  for (const { page } of [one, two]) {
    await button(page, 'Yeni Isometric aç').click()
    await expect(button(window_(page), 'Aç')).toBeVisible()
  }
  await one.page.keyboard.type('1')
  await keys(one.page, 'Enter')
  await expect(status(one.page)).toContainText('ISO-09050 açıldı, 2 satır ona bağlandı.')

  await two.page.keyboard.type('2')
  two.expectRefusal('409 POST /api/projects/:id/records/isometric/create')
  await keys(two.page, 'Enter')
  await expect(window_(two.page)).toHaveCount(0)
  await expect(status(two.page)).toContainText(
    'ISO-09050 az önce açılmış; satırlar ona bağlandı. Yazdığınız Revision 2 kullanılmadı, kayıtta 1 yazıyor.',
  )
  await says(two.page, newRow(0), 'Isometric', 'ISO-09050')

  await test.step('whoever opens none has the words of before, and looks for all of them with one press', async () => {
    const { page } = inspector
    await type(page, { iso: 'ISO-09051', rows: 1 })
    await expect(await cell(page, newRow(0), 'Isometric')).toHaveClass(/is-refused/)
    // for them it is wrong, and the next row begins with it
    await expect(cellBox(page)).toHaveValue('ISO-09051')
    await keys(page, 'Tab', 'Tab', 'Enter')
    await page.locator('.write-problems').click()
    const lines = page.locator('.problem-line')
    await expect(lines).toHaveCount(2)
    await expect(lines.first()).toContainText('bu numarada kayıt yok ya da size açık değil')
    await expect(button(page, 'Yeni Isometric aç')).toHaveCount(0)
    await adds('isometric', { iso_no: 'ISO-09051', revision: '0' })
    await button(lines.first(), 'Yeniden ara').click()
    await expect(status(page)).toContainText('2 satır ISO-09051 kaydına bağlandı.')
    await expect(count(page)).toHaveText(/\(2 yeni\)$/)
  })
})

test('the drawing of a new row is corrected: its spool is looked for in that one, and opened there', async ({
  visitor,
  installation,
}) => {
  const { quality, adds } = await log(visitor, installation, 'Oya')
  const { page } = quality
  const there = await adds('isometric', { iso_no: 'ISO-09200', revision: '0' })
  await adds('spool', { iso: { id: there }, spool_no: 'SP-01' })

  /** A row on a drawing and a spool that are there; they are still in it. */
  const begin = async (row: number, no: string): Promise<void> => {
    await button(page, 'Yeni Weld').click()
    await expect(cellBox(page)).toBeFocused()
    await (await cell(page, newRow(row), 'Isometric')).click()
    await page.keyboard.type('ISO-01001')
    await keys(page, 'Tab')
    await page.keyboard.type('SP-01')
    await keys(page, 'Tab')
    await page.keyboard.type(no)
    await keys(page, 'Tab')
    await page.keyboard.type(COMPANY)
    await keys(page, 'Tab', 'Tab', 'Tab')
    await page.keyboard.type('BW')
    await keys(page, 'Tab')
  }
  const corrected = async (row: number, iso: string): Promise<void> => {
    await (await cell(page, newRow(row), 'Isometric')).click()
    await page.keyboard.type(iso)
    await keys(page, 'Tab')
  }

  await test.step('one that has a spool of that number: the row is saved with it', async () => {
    await begin(0, 'W71')
    await corrected(0, 'ISO-09200')
    await says(page, newRow(0), 'Isometric', 'ISO-09200')
    await (await cell(page, 0, 'Weld no')).click()
    await expect(count(page)).toHaveText(`${String(WELDS + 1)} kayıt (1 yeni)`)
    await says(page, newRow(0), 'Spool', 'SP-01')
  })

  await test.step('one that is not there: both are opened from the row, and it is saved', async () => {
    await begin(1, 'W72')
    await corrected(1, 'ISO-09201')
    await expect(status(page)).toContainText('ISO-09201 bulunamadı. 1 satır onu bekliyor.')
    await button(page, 'Yeni Isometric aç').click()
    await page.keyboard.type('0')
    await expect(button(window_(page), 'Aç')).toBeVisible()
    await keys(page, 'Enter')
    await expect(status(page)).toContainText('SP-01 bulunamadı. 1 satır onu bekliyor.')
    await button(page, 'Yeni Spool aç').click()
    await expect(window_(page)).toContainText('Isometric ISO-09201')
    await button(window_(page), 'Aç').click()
    await expect(window_(page)).toHaveCount(0)
    await (await cell(page, 0, 'Weld no')).click()
    await expect(count(page)).toHaveText(`${String(WELDS + 2)} kayıt (2 yeni)`)
    await page.reload()
    await expect(count(page)).toHaveText(`${String(WELDS + 2)} kayıt`)
  })
})
