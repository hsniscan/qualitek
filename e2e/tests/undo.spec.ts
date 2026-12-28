import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { overflowOf } from '../src/layout.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import type { Visitor } from '../src/visitor.ts'
import { cell, cellBox, saved, says, status, typeAt } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// Undoing in the weld log (decision 0029, sections 1 to 4 and 8), with the real server and Chrome. That Ctrl+Z in a box
// is the one of the browser can only be seen here.

test.use({ installationName: 'undo' })

const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

interface Log {
  readonly owner: Visitor
  readonly address: string
  readonly joins: (visitor: Visitor, name: string, role?: string) => Promise<void>
}
async function log(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
): Promise<Log> {
  const owner = await visitor(WIDE)
  await register(owner, person('Ada Örnek'))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const { projectId } = project
  const companies = [{ id: company, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId, companies, welds: 40 }))
  const address = `/projects/${projectId}/m/weld_log`
  await owner.page.goto(address)
  await says(owner.page, 0, 'Weld no', 'W01')
  return {
    ...{ owner, address },
    joins: async (other, name, role = 'construction_engineer') => {
      const guest = person(name)
      await register(other, guest)
      const choice = { partyId: company, roleKeys: [role] }
      await accept(other, await invite(owner, project, guest.email, choice))
      await other.page.goto(address)
    },
  }
}
const said = (page: Page): Locator => status(page).locator('.undo-said')
/** By its keys: they are in its name. */
const step = (page: Page, name: 'Geri al, Ctrl+Z' | 'Yinele, Ctrl+Y'): Locator =>
  button(status(page), name)

test('typed, Enter, Ctrl+Z, Ctrl+Y: the cell changes and nobody is moved', async ({
  visitor,
  installation,
}) => {
  const { owner } = await log(visitor, installation)
  const { page } = owner
  const before = await (await cell(page, 1, 'Diameter')).innerText()

  await test.step('the next cell is open and untouched: what was written before goes back', async () => {
    await typeAt(page, 1, 'Diameter', '24')
    await page.keyboard.press('Enter')
    await expect(cellBox(page)).toBeFocused()
    await says(page, 1, 'Diameter', '24 in')
    await saved(page)
    const pressed = performance.now()
    await page.keyboard.press('Control+z')
    await says(page, 1, 'Diameter', before)
    // Section 9: half a second, with the time it takes to look at the page.
    const ms = performance.now() - pressed
    test.info().annotations.push({ type: 'ms', description: ms.toFixed(0) })
    expect(ms).toBeLessThan(500)
    await expect(said(page)).toHaveText(`Geri alındı. W02, Diameter: 24 in → ${before}`)
    await expect(await cell(page, 1, 'Diameter')).toHaveClass(/is-undone/)
    await expect(await cell(page, 2, 'Diameter')).toBeFocused()
  })

  await test.step('and comes again', async () => {
    await page.keyboard.press('Control+y')
    await says(page, 1, 'Diameter', '24 in')
    await expect(said(page)).toHaveText(`Yinelendi. W02, Diameter: ${before} → 24 in`)
    await page.reload()
    await says(page, 1, 'Diameter', '24 in')
    // the steps have gone with the page
    await expect(step(page, 'Geri al, Ctrl+Z')).toHaveCount(0)
    await (await cell(page, 1, 'Diameter')).click()
    await page.keyboard.press('Control+z')
    await expect(said(page)).toContainText('geri alınacak değişikliğiniz yok')
    await says(page, 1, 'Diameter', '24 in')
  })

  await test.step('while the server takes its time, the first sign is there at once', async () => {
    let letGo = (): void => undefined
    const held = new Promise<void>((resolve) => {
      letGo = resolve
    })
    await page.route('**/revert', async (route) => {
      await held
      await route.continue()
    })
    await typeAt(page, 2, 'Diameter', '20')
    await page.keyboard.press('ArrowDown')
    await saved(page)
    // Section 9: 0.2 seconds, by the clock of the page itself.
    const ms = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const start = performance.now()
          const look = (): void => {
            const isSaid = document.querySelector('.undo-done')?.textContent === 'Geri alınıyor'
            if (isSaid) resolve(performance.now() - start)
            else requestAnimationFrame(look)
          }
          const keys = { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }
          document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', keys))
          look()
        }),
    )
    test.info().annotations.push({ type: 'first sign, ms', description: ms.toFixed(0) })
    expect(ms).toBeLessThan(200)
    letGo()
    await expect(said(page)).toContainText('Geri alındı. W03')
    await page.unroute('**/revert')
  })

  await test.step('in a box that was typed into, Ctrl+Z is about its letters', async () => {
    const heat = await (await cell(page, 3, 'Side 1, Heat no')).innerText()
    await typeAt(page, 3, 'Side 1, Heat no', 'H-1')
    await page.keyboard.press('Enter')
    await saved(page)
    await page.keyboard.press('F2')
    await page.keyboard.type('DENEME')
    await expect(cellBox(page)).toHaveValue(/DENEME$/)
    for (let i = 0; i < 8; i += 1) await page.keyboard.press('Control+z')
    await expect(cellBox(page)).toBeFocused()
    await expect(cellBox(page)).not.toHaveValue(/DENEME/)
    await says(page, 3, 'Side 1, Heat no', 'H-1')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+z')
    await says(page, 3, 'Side 1, Heat no', heat)
  })

  await test.step('a name goes back too, and the button leaves the person in the table', async () => {
    await typeAt(page, 4, 'Root, Welder 2', 'K-014')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await says(page, 4, 'Root, Welder 2', 'K-014')
    await saved(page)
    const stands = await cell(page, 5, 'Root, Welder 2')
    await step(page, 'Geri al, Ctrl+Z').click()
    await says(page, 4, 'Root, Welder 2', '')
    await expect(said(page)).toHaveText('Geri alındı. W05, Root, Welder 2: K-014 → boş')
    await expect(stands).toBeFocused()
    await step(page, 'Yinele, Ctrl+Y').click()
    await says(page, 4, 'Root, Welder 2', 'K-014')
  })
})

test('somebody else has changed the cell: theirs stays, on a phone as well', async ({
  visitor,
  installation,
}) => {
  const { joins } = await log(visitor, installation)
  const [phone, other] = [await visitor(PHONE), await visitor(WIDE)]
  await joins(phone, 'Can Deneme')
  await joins(other, 'Ece Deneme')
  const { page } = phone
  const target = await cell(page, 0, 'Diameter')
  await target.tap()
  await target.tap()
  await expect(cellBox(page)).toBeFocused()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('10')
  await button(page.locator('dialog.edit-sheet'), 'Kaydet').tap()
  await saved(page)

  await other.page.reload()
  await typeAt(other.page, 0, 'Diameter', '12')
  await other.page.keyboard.press('ArrowDown')
  await saved(other.page)

  await step(page, 'Geri al, Ctrl+Z').tap()
  await expect(said(page)).toHaveText(
    'Geri alınmadı. W01, Diameter: siz yazdıktan sonra değişti, şimdi 12 in.',
  )
  await expect(said(page).getByRole('alert')).toContainText('Geri alınmadı')
  await says(page, 0, 'Diameter', '12 in')
  expect(await overflowOf(page)).toEqual([])

  // the other one has a step of their own; and the buttons are large enough for a finger
  await target.tap()
  await target.tap()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('14')
  await button(page.locator('dialog.edit-sheet'), 'Kaydet').tap()
  await saved(page)
  const box = await step(page, 'Geri al, Ctrl+Z').boundingBox()
  expect(box?.height).toBeGreaterThanOrEqual(44)
  await step(page, 'Geri al, Ctrl+Z').tap()
  await says(page, 0, 'Diameter', '12 in')
})

test('a new row that is not saved is not touched', async ({ visitor, installation }) => {
  const { owner } = await log(visitor, installation)
  const { page } = owner
  await typeAt(page, 1, 'Diameter', '24')
  await page.keyboard.press('ArrowDown')
  await saved(page)
  await button(page, 'Yeni Weld').click()
  await page.keyboard.type('ISO-01001')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+z')
  await expect(said(page)).toContainText('Bu satır henüz kaydedilmedi.')
  await expect(page.locator('.grid-row.is-new')).toContainText('ISO-01001')
  await button(status(page), 'Satırdan vazgeç').click()
  await page.keyboard.press('Control+z')
  await expect(said(page)).toContainText('Geri alındı. W02, Diameter: 24 in')
})

/** A row under the table, filled in from its drawing to its diameter; the person has gone from it into the list of so many. */
async function openRow(page: Page, no: string, listed = 40, welder?: string): Promise<void> {
  await button(page, 'Yeni Weld').click()
  await expect(cellBox(page)).toBeFocused()
  for (const text of ['ISO-01001', 'SP-01', no, 'Ana Yüklenici', '', '', 'BW', '', '6']) {
    await page.keyboard.type(text)
    await page.keyboard.press('Tab')
  }
  await page.keyboard.press('Escape')
  if (welder !== undefined) {
    await typeAt(page, listed, 'Root, Welder 1', welder)
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
  }
  await (await cell(page, listed - 1, 'Diameter')).click()
}
const newRow = (page: Page): Locator => page.locator('.grid-row.is-new')
const question = (page: Page): Locator => page.getByRole('dialog', { name: 'W22 silinsin mi?' })

test('the opening of a row is taken back: asked first, deleted, and brought back', async ({
  visitor,
  installation,
}) => {
  const { owner, joins } = await log(visitor, installation)
  const { page } = owner
  await openRow(page, 'W22')
  await expect(newRow(page)).toContainText('W22')
  await expect(newRow(page).locator('.grid-saved')).toHaveCount(1)

  await test.step('the question has the focus on what changes nothing, and letters go nowhere', async () => {
    await page.keyboard.press('Control+z')
    await expect(question(page)).toBeVisible()
    await expect(question(page)).toContainText('kayıt bütün hücreleriyle silinir')
    await expect(question(page)).not.toContainText('geri getire')
    await expect(button(question(page), 'Vazgeç')).toBeFocused()
    await page.keyboard.type('77z')
    await page.keyboard.press('Control+z')
    await expect(question(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(question(page)).toBeHidden()
    await expect(newRow(page)).not.toHaveClass(/is-deleted/)
    await expect(await cell(page, 39, 'Diameter')).toBeFocused()
  })

  await test.step('deleted: pale, with a word for it, and nothing is typed into it', async () => {
    await page.keyboard.press('Control+z')
    await button(question(page), 'Kaydı sil').click()
    await expect(said(page)).toHaveText('Geri alındı. W22 satırı silindi.')
    await expect(await cell(page, 39, 'Diameter')).toBeFocused()
    await expect(newRow(page)).toHaveClass(/is-deleted/)
    await expect(newRow(page)).toContainText('Silindi')
    await (await cell(page, 40, 'Diameter')).click()
    await page.keyboard.type('9')
    await expect(cellBox(page)).toHaveCount(0)
    await expect(page.locator('.grid-count')).toHaveText('40 kayıt')
  })

  await test.step('gone when the list is read again; and back, to be typed into', async () => {
    await page.getByPlaceholder('Numarayla ara').fill('ISO-01001')
    await expect(page.locator('.grid-count')).toHaveText('10 kayıt')
    await expect(newRow(page)).toHaveCount(0)
    await (await cell(page, 9, 'Diameter')).click()
    await page.keyboard.press('Control+y')
    await expect(said(page)).toContainText('Yinelendi. W22 satırı geri geldi.')
    await expect(newRow(page)).toContainText('W22')
    await says(page, 10, 'Diameter', '6 in')
    await typeAt(page, 10, 'Diameter', '8')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    await saved(page)
    await page.reload()
    await expect(page.locator('.grid-count')).toHaveText('11 kayıt')
    await page.getByPlaceholder('Numarayla ara').fill('')
    await expect(page.locator('.grid-count')).toHaveText('41 kayıt')
    await expect(newRow(page)).toHaveCount(0)
  })

  await test.step('a name that was looked up after the row was saved goes back first, and then they are asked', async () => {
    let letGo = (): void => undefined
    const held = new Promise<void>((resolve) => {
      letGo = resolve
    })
    await page.route('**/records/weld/options', async (route) => {
      const asked = route.request().postData() ?? ''
      if (asked.includes('"resolve"') && asked.includes('K-014')) await held
      await route.continue()
    })
    await openRow(page, 'W30', 41, 'K-014')
    await expect(newRow(page).locator('.grid-saved')).toHaveCount(1)
    letGo()
    await says(page, 41, 'Root, Welder 1', 'K-014')
    await saved(page)
    await page.keyboard.press('Control+z')
    await expect(said(page)).toHaveText('Geri alındı. W30, Root, Welder 1: K-014 → boş')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.keyboard.press('Control+z')
    const asked = page.getByRole('dialog', { name: 'W30 silinsin mi?' })
    // no button of it takes a press before it has been there for a while
    await expect(button(asked, 'Vazgeç')).toBeEnabled()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(newRow(page)).not.toHaveClass(/is-deleted/)
    await page.unroute('**/records/weld/options')
  })

  const inspector = await visitor(WIDE)
  await joins(inspector, 'Ece Deneme', 'qc_inspector')
  await test.step('whoever may not delete is told that it is for good, before the answer is there too', async () => {
    const { page: other } = inspector
    let letGo = (): void => undefined
    const held = new Promise<void>((resolve) => {
      letGo = resolve
    })
    await other.route('**/records/weld/create', async (route) => {
      await held
      await route.continue()
    })
    await openRow(other, 'W22A', 42)
    const asked = other.getByRole('dialog', { name: 'W22A silinsin mi?' })
    await other.keyboard.press('Control+z')
    await expect(asked).toContainText('Silineni geri getiremeyebilirsiniz.')
    await button(asked, 'Vazgeç').click()
    letGo()
    await expect(newRow(other).locator('.grid-saved')).toHaveCount(1)
    // the wait is over: no window by itself
    await expect(asked).toHaveCount(0)
    await other.keyboard.press('Control+z')
    await expect(asked).toContainText('Silineni kendiniz geri getiremezsiniz.')
    await button(asked, 'Kaydı sil').click()
    await expect(said(other)).toHaveText('Geri alındı. W22A satırı silindi.')
    await expect(step(other, 'Yinele, Ctrl+Y')).toHaveCount(0)
  })
})

// Decision 0030: the diameter says what the rates are, by a rule of the project.
test('the rates that a rule has written go back with the diameter, and only that is named', async ({
  visitor,
  installation,
}) => {
  const [owner, engineer] = [await visitor(WIDE), await visitor(WIDE)]
  const someone = person('Can Deneme')
  await register(owner, person('Ada Örnek'))
  await register(engineer, someone)
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const { projectId } = project
  const partyId = await addParty(owner, project, 'Ana Yüklenici', 'main_contractor')
  const choice = { partyId, roleKeys: ['qc_engineer'] }
  await accept(engineer, await invite(owner, project, someone.email, choice))
  const companies = [{ id: partyId, welder: 'K-014' }]
  await installation.addRecords(weldLog({ projectId, companies, welds: 10 }))
  const { page } = engineer
  const VT = 'VT oranı'

  await page.goto(`/projects/${projectId}/m/ndt/ndt_rules_grid`)
  await button(page.locator('.grid-message'), 'Kural ekle').click()
  const sheet = page.getByRole('dialog', { name: 'Kural ekle', exact: true })
  await sheet.locator('label', { hasText: 'BW' }).first().click()
  await sheet.getByRole('textbox', { name: 'Diameter En az', exact: true }).fill('20')
  await sheet.getByRole('textbox', { name: /^VT/ }).fill('50')
  await button(sheet, 'Kaydet').click()
  await expect(sheet).toBeHidden()

  await page.goto(`/projects/${projectId}/m/weld_log`)
  await says(page, 0, 'Weld type', 'Butt weld (BW)')
  await says(page, 0, VT, '')
  const diameter = await (await cell(page, 0, 'Diameter')).innerText()
  await typeAt(page, 0, 'Diameter', '24')
  await page.keyboard.press('Enter')
  await saved(page)
  await says(page, 0, VT, '%50')

  await test.step('one press for both', async () => {
    await (await cell(page, 1, 'Diameter')).click()
    await page.keyboard.press('Control+z')
    await expect(said(page)).toHaveText(`Geri alındı. W01, Diameter: 24 in → ${diameter}`)
    await says(page, 0, 'Diameter', diameter)
    await says(page, 0, VT, '')
    await expect(page.locator('.write-problems')).toHaveCount(0)
    await (await cell(page, 1, 'Diameter')).click()
    await page.keyboard.press('Control+y')
    await expect(said(page)).toHaveText(`Yinelendi. W01, Diameter: ${diameter} → 24 in`)
    await says(page, 0, VT, '%50')
  })

  await test.step('a rate that is typed while the undoing is on its way is theirs, unasked', async () => {
    let letGo = (): void => undefined
    const held = new Promise<void>((resolve) => {
      letGo = resolve
    })
    await page.route('**/revert', async (route) => {
      await held
      await route.continue()
    })
    await (await cell(page, 0, VT)).click()
    await page.keyboard.press('Control+z')
    await page.keyboard.type('50')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    const isWritten = page.waitForResponse('**/records/weld/*/update')
    letGo()
    expect((await isWritten).status()).toBe(200)
    await expect(said(page)).toHaveText(`Geri alındı. W01, Diameter: 24 in → ${diameter}`)
    await says(page, 0, 'Diameter', diameter)
    await page.unroute('**/revert')
    await page.reload()
    await says(page, 0, 'Diameter', diameter)
    await says(page, 0, VT, '%50')
  })

  await test.step('a rate of the rule that is written again from the history is theirs from then on', async () => {
    const type = async (column: string, text: string): Promise<void> => {
      await typeAt(page, 1, column, text)
      await page.keyboard.press('ArrowDown')
      await saved(page)
    }
    const small = await (await cell(page, 1, 'Diameter')).innerText()
    await type('Diameter', '24')
    await says(page, 1, VT, '%50')
    await type(VT, '30')
    await says(page, 1, VT, '%30')
    await (await cell(page, 1, VT)).click()
    await button(status(page), 'Geçmiş').click()
    await button(page.locator('.record-card'), `Eski değeri yaz: ${VT}, %50`).click()
    await says(page, 1, VT, '%50')
    await saved(page)
    await type('Diameter', small.replace(' in', ''))
    await says(page, 1, 'Diameter', small)
    await says(page, 1, VT, '%50')
  })
})
