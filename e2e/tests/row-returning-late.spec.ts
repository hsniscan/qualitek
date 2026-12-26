import type { Locator, Page } from '@playwright/test'
import { back, BACK, bin, site } from '../src/deleted-welds.ts'
import { expect, test } from '../src/fixtures.ts'
import { deleteRecord } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import { cell, cellBox, saved, says, status, table, typeAt } from '../src/weld-cells.ts'

// The answer comes after the window has gone (decision 0023, "3b'nin notları"): until then "Undo" does not go past it,
// and whoever is typing by then goes on typing where they are.

test.use({ installationName: 'row-returning-late' })

const [W02, W03] = ['W02', 'W03'].map((no) => `ISO-01001 / SP-01 / ${no}`) as [string, string]
const row = (page: Page, at: number): Locator =>
  table(page).locator(`.grid-body > [data-row="${String(at)}"]`)

/** Requests like this wait for `go`; the one that was asked for last holds them. */
async function holding(page: Page, url: RegExp): Promise<{ readonly go: () => void }> {
  let open = (): void => undefined
  const isOpen = new Promise<void>((resolve) => {
    open = resolve
  })
  await page.route(url, async (route) => {
    await isOpen
    await route.continue()
  })
  return {
    go: () => {
      open()
    },
  }
}

test('"Undo" and "Redo" do not go past a record that is on its way, nor past one that is being deleted', async ({
  visitor,
  installation,
}) => {
  const { owner, guest, project, welds, at } = await site(visitor, installation, [
    'Ece Örnek',
    'Can Deneme',
  ])
  const { page } = guest
  await owner.page.goto('/')
  await deleteRecord(owner, project, ['weld', welds[1] ?? ''])
  await page.goto(at('isometrics'))
  const open = (): Promise<void> =>
    page.getByRole('link', { name: 'Weld log', exact: true }).first().click()
  await open()
  await typeAt(page, 0, 'Diameter', '5')
  await page.keyboard.press('Enter')
  await saved(page)

  const pressed = async (said: string): Promise<void> => {
    await (await cell(page, 0, 'Diameter')).click()
    for (const key of ['z', 'z', 'y', 'z']) {
      await page.keyboard.press(`Control+${key}`)
      await expect(status(page)).toContainText(said)
    }
    await says(page, 0, 'Diameter', '5 in')
  }
  const undoneThen = async (question: string): Promise<void> => {
    await page.keyboard.press('Control+z')
    const dialog = page.getByRole('dialog', { name: question, exact: true })
    await expect(dialog).toBeVisible()
    await button(dialog, 'Vazgeç').click()
  }

  await test.step('it is brought back: what was typed since is undone, and done again', async () => {
    const { go } = await holding(page, BACK)
    await button(page, 'Silinenler').click()
    await expect(back(page, W02)).toBeEnabled()
    await back(page, W02).click()
    await page.keyboard.press('Escape')
    await expect(bin(page)).toBeHidden()
    await pressed('W02 geri getiriliyor…')
    await typeAt(page, 3, 'Diameter', '16')
    await page.keyboard.press('Enter')
    await says(page, 3, 'Diameter', '16 in')
    await saved(page)
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('Geri alındı.')
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('W02 geri getiriliyor…')
    go()
    await expect(status(page)).toContainText('W02 geri geldi.')
    // the answer has taken nothing of what they undid
    await page.keyboard.press('Control+y')
    await says(page, 3, 'Diameter', '16 in')
    await page.keyboard.press('Control+z')
    await expect(status(page)).toContainText('Geri alındı.')
    await undoneThen(`${W02} silinsin mi?`)
  })

  await test.step('it is deleted, and the page left before the answer', async () => {
    const { go } = await holding(page, /\/records\/weld\/[0-9a-f-]{36}\/delete$/)
    await (await cell(page, 2, 'Diameter')).click()
    await button(page, 'Satır işlemleri').click()
    await page.getByRole('menuitem', { name: 'Sil', exact: true }).click()
    const question = page.getByRole('dialog', { name: /silinsin mi\?$/ })
    await expect(button(question, 'Kaydı sil')).toBeEnabled()
    await button(question, 'Kaydı sil').click()
    await page.goBack()
    await open()
    await pressed('siliniyor…')
    go()
    await expect(status(page)).toContainText('silindi.')
    await says(page, 0, 'Diameter', '5 in')
  })
})

test('whoever types when the answer comes goes on in the same cell, and no row moves', async ({
  visitor,
  installation,
}) => {
  const { owner, guest, project, welds, at } = await site(visitor, installation, [
    'Ela Örnek',
    'Efe Deneme',
  ])
  const { page } = guest
  await owner.page.goto('/')
  for (const one of welds.slice(1, 3)) await deleteRecord(owner, project, ['weld', one])
  await page.goto(at('weld_log'))
  await (await cell(page, 4, 'Diameter')).click()
  await expect(row(page, 4)).toContainText('W07')
  const { go } = await holding(page, BACK)
  await button(page, 'Silinenler').click()
  await expect(back(page, W02)).toBeEnabled()
  await back(page, W02).click()
  await page.keyboard.press('Escape')
  await expect(bin(page)).toBeHidden()

  await page.keyboard.type('1')
  go()
  await expect(status(page)).toContainText('W02 geri geldi.')
  await expect(status(page)).toContainText('Liste değişti')
  await page.keyboard.type('6')
  await expect(cellBox(page)).toHaveValue('16')
  await page.keyboard.press('Enter')
  await saved(page)
  await expect(row(page, 4)).toContainText('W07')
  await says(page, 4, 'Diameter', '16 in')

  await test.step('nor under the mouse of whoever is not typing; the list is read anew when it is asked for', async () => {
    const second = await holding(page, BACK)
    await button(page, 'Silinenler').click()
    await expect(back(page, W03)).toBeEnabled()
    await back(page, W03).click()
    await page.keyboard.press('Escape')
    await expect(bin(page)).toBeHidden()
    second.go()
    await expect(status(page)).toContainText('W03 geri geldi.')
    await expect(row(page, 4)).toContainText('W07')
    await button(page, 'Yenile').click()
    await expect(row(page, 1)).toContainText('W02')
    await expect(row(page, 2)).toContainText('W03')
    await expect(row(page, 6)).toContainText('W07')
    await says(page, 6, 'Diameter', '16 in')
  })

  await test.step('signing out with some on their way asks first', async () => {
    for (const one of welds.slice(1, 3)) await deleteRecord(owner, project, ['weld', one])
    const last = await holding(page, BACK)
    await button(page, 'Silinenler').click()
    for (const name of [W02, W03]) {
      await expect(back(page, name)).toBeEnabled()
      await back(page, name).click()
    }
    await page.keyboard.press('Escape')
    await button(page, 'Çıkış yap').click()
    const question = page.getByRole('dialog', { name: '2 kayıt henüz geri gelmedi', exact: true })
    await button(question, 'Bekle').click()
    last.go()
    await expect(status(page)).toContainText('W03 geri geldi.')
  })
})
