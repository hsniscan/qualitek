import type { Locator } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { xlsxOf } from '../../apps/web/src/import/read/xlsx.test-support.ts'
import { addParty } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import { PHONE, site } from '../src/table-design.ts'
import { table } from '../src/weld-cells.ts'

// "Excel yükle" from the file to the undoing (decision 0034, 8-1e; X20, X21), with the real server, a Worker and Chrome,
// from a made-up file.

test.use({ installationName: 'excel-upload' })

test('a file is matched, compared, written, uploaded again and undone', async ({
  visitor,
  installation,
}) => {
  const { owner, project, joins, address } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const dialog = page.getByRole('dialog')
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const write = dialog.getByRole('button', { name: /kaydı yaz$/u })

  await test.step('nobody uploads with a phone', async () => {
    const phone = await joins('Can Deneme', 'qc_engineer', 'ours', PHONE)
    await phone.goto(address)
    await expect(table(phone)).toBeVisible()
    await expect(button(phone, 'Excel yükle')).toHaveCount(0)
  })

  const file = {
    name: 'ornek-weld-log.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(
      xlsxOf([
        ['Company', 'Line', 'ISO No', 'Weld no', 'Weld type', 'Weld date'],
        ...Array.from({ length: 450 }, (_, i) => [
          ...['Taşeron A', 'L-100', 'ISO-01002', `X${String(i + 1)}`, 'Butt weld'],
          { date: '2026-05-14' },
        ]),
        ['Taşeron A', 'L-100', 'ISO-01002', 'X451', 'Butt weld', { error: '#N/A' }],
        ['Taşeron A', 'L-100', 'ISO-01002', { error: '#N/A' }, 'Butt weld', null],
      ]),
    ),
  }
  const choose = async (): Promise<void> => {
    await button(page, 'Excel yükle').click()
    await expect(title('Excel yükle')).toBeFocused()
    await dialog.locator('input[type="file"]').setInputFiles(file)
  }
  /** Its headings were matched before: nothing is asked about them (X28). */
  const toComparedAtOnce = async (): Promise<void> => {
    await choose()
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('Bu dosya tanındı: ornek-weld-log.xlsx.')
    await expect(write).toBeVisible()
  }
  const toCompared = async (): Promise<void> => {
    await choose()
    await expect(title('Hangi sütun nereye yazılsın?')).toBeFocused()
    // A part of the number the file has no column for is said, not guessed.
    // The tick is drawn once the Worker has answered: `check` would look for it before that.
    const noSpool = dialog.getByRole('checkbox', { name: 'Spool: Excel’de yok' })
    await noSpool.click()
    await expect(noSpool).toBeChecked()
    await button(dialog, 'Karşılaştır').press('Enter')
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(write).toBeVisible()
  }

  await test.step('the file is compared, and what cannot be written is listed', async () => {
    await toCompared()
    await expect(dialog).toContainText('451 yeni, eklenecek')
    await expect(dialog).toContainText('Yazılacak, kırmızı duracak hücreler (1)')
    await expect(dialog).toContainText('Excel’de formül hatası var.')
    await expect(dialog).toContainText('Sorunlu satırlar (1)')
  })
  await test.step('what is not written is downloaded, and is known when it is chosen again (X31)', async () => {
    const coming = page.waitForEvent('download')
    await button(dialog, 'Yazılmayanları Excel olarak indir').click()
    const download = await coming
    expect(download.suggestedFilename()).toBe('ornek-weld-log - yazılmayanlar.xlsx')
    const path = await download.path()
    await button(dialog, 'Geri dön').click()
    await button(dialog, 'Vazgeç').click()
    await button(page, 'Excel yükle').click()
    await dialog.locator('input[type="file"]').setInputFiles(path)
    // Its column of reasons is not there for the upload: the headings are the ones that were matched.
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('0 yeni, eklenecek')
    await expect(dialog).toContainText('Sorunlu satırlar (1)')
    await button(dialog, 'Geri dön').click()
    await button(dialog, 'Vazgeç').click()
    await toComparedAtOnce()
  })
  await test.step('it is written in parts', async () => {
    await expect(write).toHaveText('451 kaydı yaz')
    await write.press('Enter')
    await expect(title('Yükleme bitti')).toBeFocused()
    await expect(dialog).toContainText('451 kayıt eklendi')
    await button(dialog, 'Tabloya dön').click()
    await expect(page.locator('.grid-status')).toContainText('471 kayıt')
  })
  await test.step('the same file once more asks nothing about its columns, and changes nothing', async () => {
    await toComparedAtOnce()
    await expect(dialog).toContainText('451 aynı, atlanacak')
    await expect(write).toBeDisabled()
    await button(dialog, 'Eşlemeyi düzelt').click()
    await expect(title('Hangi sütun nereye yazılsın?')).toBeFocused()
    await expect(dialog.getByRole('checkbox', { name: 'Spool: Excel’de yok' })).toBeChecked()
    await button(dialog, 'Vazgeç').click()
    await expect(dialog).toHaveCount(0)
  })
  await test.step('another upload is undone as a whole', async () => {
    file.buffer = Buffer.from(
      xlsxOf([
        ['Company', 'Line', 'ISO No', 'Weld no', 'Weld type', 'Weld date'],
        ['Taşeron A', 'L-100', 'ISO-01002', 'X1', 'Butt weld', { date: '2026-05-15' }],
        ['Taşeron A', 'L-100', 'ISO-01002', 'Y1', 'Butt weld', { date: '2026-05-15' }],
      ]),
    )
    await toComparedAtOnce()
    await expect(dialog).toContainText('Farklı olanlar (1)')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(title('Yükleme geri alınsın mı?')).toBeFocused()
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(title('Yükleme geri alındı')).toBeFocused()
    await button(dialog, 'Tabloya dön').click()
    await expect(page.locator('.grid-status')).toContainText('471 kayıt')
  })
  await test.step('a weld of another company stands by itself, and nothing of it is ticked (227)', async () => {
    await addParty(owner, project, 'Taşeron B', 'subcontractor')
    file.buffer = Buffer.from(
      xlsxOf([
        ['Company', 'Line', 'ISO No', 'Weld no', 'Weld type', 'Weld date'],
        ['Taşeron B', 'L-100', 'ISO-01002', 'X1', 'Butt weld', { date: '2026-05-16' }],
        ['Taşeron A', 'L-100', 'ISO-01002', 'X2', 'Butt weld', { date: '2026-05-16' }],
      ]),
    )
    await toComparedAtOnce()
    await expect(dialog).toContainText('Farklı olanlar (1)')
    const elsewhere = dialog.getByRole('region', { name: 'Başka firmada kayıtlı (1)' }).last()
    await expect(elsewhere).toContainText('Programda Taşeron A, dosyada Taşeron B')
    await expect(elsewhere.getByRole('checkbox', { checked: true })).toHaveCount(0)
    await expect(write).toHaveText('1 kaydı yaz')
    await page.screenshot({ path: test.info().outputPath('baska-firmada.png') })
    await elsewhere.getByRole('checkbox', { name: 'Hepsini işaretle' }).click()
    await expect(write).toHaveText('2 kaydı yaz')
    await button(dialog, 'Geri dön').click()
    await button(dialog, 'Vazgeç').click()
    await expect(dialog).toHaveCount(0)
  })
  await test.step('results of before the program come with the file, and its filters find them (X23, X24)', async () => {
    const rt = ['RT RESULT', 'RT REPORT NO', 'RT REPORT DATE']
    file.buffer = Buffer.from(
      xlsxOf([
        ['Company', 'Line', 'ISO No', 'Weld no', 'Weld type', 'Weld date', ...rt],
        ...[
          // refused, with its report; then one that was accepted and has none
          ['X1', 'Rejected', 'RT-ESKI-1', { date: '2026-05-20' }],
          ['X2', 'Accepted'],
        ].map(([no = '', ...result]) => [
          ...['Taşeron A', 'L-100', 'ISO-01002', no, 'Butt weld', { date: '2026-05-14' }],
          ...result,
        ]),
      ]),
    )
    await toCompared()
    await expect(dialog).toContainText('Farklı olanlar (2)')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await expect(dialog).toContainText('Raporu eksik: 1')
    await expect(dialog).toContainText('Yüklenen retler: 1')
    await button(dialog, 'Tabloya dön').click()
  })
  await test.step('a result written in another way is asked once, and counts as what was said (X23, X28)', async () => {
    const shot = (name: string): Promise<Buffer> =>
      page.screenshot({ path: test.info().outputPath(`${name}.png`) })
    const headings = ['Company', 'Line', 'ISO No', 'Weld no', 'Weld type', 'Weld date']
    const results = (...all: readonly (readonly string[])[]): void => {
      file.buffer = Buffer.from(
        xlsxOf([
          [...headings, 'RT RESULT', 'UT RESULT'],
          ...all.map(([no = '', ...result]) => [
            ...['Taşeron A', 'L-100', 'ISO-01002', no, 'Butt weld', { date: '2026-05-14' }],
            ...result,
          ]),
        ]),
      )
    }
    const spelling = (text: string): Locator =>
      dialog.getByRole('combobox', { name: `“${text}”: programdaki seçenek` })
    results(['X3', 'R', 'OK'], ['X4', 'OK', 'R'], ['X5', 'OK', 'OK'])
    await choose()
    const noSpool = dialog.getByRole('checkbox', { name: 'Spool: Excel’de yok' })
    await noSpool.click()
    await expect(noSpool).toBeChecked()
    await button(dialog, 'Karşılaştır').press('Enter')
    await expect(spelling('R')).toBeFocused()
    await expect(spelling('R')).toHaveValue('')
    await shot('1-yazim-sorusu')
    await spelling('R').selectOption({ label: 'Rejected' })
    await spelling('OK').selectOption({ label: 'Accepted' })
    await expect(spelling('OK').locator('option:checked')).toHaveText('Accepted')
    await shot('2-yazim-cevaplandi')
    await button(dialog, 'Karşılaştır').press('Enter')
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('Farklı olanlar (3)')
    await expect(dialog).not.toContainText('kırmızı duracak hücreler')
    await shot('3-karsilastirma')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    // The one of the step before, and two of this file.
    await expect(dialog).toContainText('Yüklenen retler: 3')
    await shot('4-yuklenen-retler')
    await button(dialog, 'Tabloya dön').click()

    await toComparedAtOnce()
    await expect(dialog).toContainText('3 aynı, atlanacak')
    await expect(dialog).toContainText('R = Rejected (2 hücre)')
    await expect(write).toBeDisabled()
    await shot('5-ikinci-kez-sorulmaz')
    await button(dialog, 'Geri dön').click()
    await button(dialog, 'Vazgeç').click()

    results(['X3', 'R', 'OK'], ['X6', 'RET', 'OK'])
    await choose()
    await expect(spelling('RET')).toBeVisible()
    await expect(spelling('R')).toHaveCount(0)
    await shot('6-yalniz-yeni-yazim')
    await button(dialog, 'Vazgeç').click()
    await expect(dialog).toHaveCount(0)
  })
})

test('what the file names and the program does not have is opened with it, and undone with it (X25)', async ({
  visitor,
  installation,
}) => {
  const { owner, project, address } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const dialog = page.getByRole('dialog')
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const row = (weld: string, spool: string, date: string): (string | { date: string })[] => [
    ...['Taşeron A', 'L-900', 'L-900-01', spool, weld, 'Butt weld'],
    ...[{ date }, 'K-914'],
  ]

  const file = {
    name: 'ornek-yeni-hat.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(
      xlsxOf([
        [
          ...['Company', 'Line', 'ISO No', 'Spool', 'Weld no', 'Weld type', 'Weld date'],
          'WELDER 1',
        ],
        row('W1', 'SP-01', '2026-02-03'),
        row('W2', 'SP-01', '2026-04-28'),
        row('W3', 'SP-02', '2026-03-11'),
      ]),
    ),
  }
  const choose = async (): Promise<void> => {
    await button(page, 'Excel yükle').click()
    await dialog.locator('input[type="file"]').setInputFiles(file)
  }
  const isListed = async (): Promise<void> => {
    await expect(title('Programda olmayanlar')).toBeFocused()
    await expect(dialog).toContainText('Welder (1)')
    await expect(dialog).toContainText('3 satır, 03.02.2026 ile 28.04.2026 arası')
    await expect(dialog).toContainText('1 Line')
    await expect(dialog).toContainText('1 Isometric')
    await expect(dialog).toContainText('2 Spool')
  }

  await test.step('it is listed by type, and one thing is asked', async () => {
    await choose()
    await expect(title('Hangi sütun nereye yazılsın?')).toBeFocused()
    // The table has a "Welder 1" for the root and one for the cap: which one is meant the person says.
    const welder = dialog.getByLabel(/^WELDER 1/u)
    await welder.selectOption({ label: 'Root, Welder 1' })
    await expect(welder).toHaveValue('welders[0]')
    await button(dialog, 'Karşılaştır').press('Enter')
    await isListed()
    await dialog.getByLabel(/Revision/u).fill('0')
    await button(dialog, 'Devam').press('Enter')
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('3 yeni, eklenecek')
  })
  await test.step('it is written before the rows', async () => {
    // The line, the isometric, two spools, the welder and three welds.
    await button(dialog, '8 kaydı yaz').click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await expect(dialog).toContainText('8 kayıt eklendi')
    await button(dialog, 'Tabloya dön').click()
    await expect(page.locator('.grid-status')).toContainText('23 kayıt')
  })
  await test.step('the same file once more asks nothing, and changes nothing', async () => {
    await choose()
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('Bu dosya tanındı: ornek-yeni-hat.xlsx.')
    await expect(dialog).toContainText('3 aynı, atlanacak')
    await expect(dialog.getByRole('button', { name: /kaydı yaz$/u })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })
  await test.step('undone, it takes with it what it has opened', async () => {
    const { projectId } = project
    await page.goto(`/projects/${projectId}/operations`)
    await button(page, 'Yüklemeyi geri al').click()
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(button(page, 'Yüklemeyi geri al')).toHaveCount(0)
    await page.goto(address)
    await expect(page.locator('.grid-status')).toContainText('20 kayıt')
    await choose()
    await isListed()
  })
})

test('a list without isometrics is uploaded, then the one with them: no weld is there twice (X27)', async ({
  visitor,
  installation,
}) => {
  const { owner } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const dialog = page.getByRole('dialog')
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const choose = async (name: string, rows: Parameters<typeof xlsxOf>[0]): Promise<void> => {
    await button(page, 'Excel yükle').click()
    await dialog.locator('input[type="file"]').setInputFiles({
      name,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(xlsxOf(rows)),
    })
    await expect(title('Hangi sütun nereye yazılsın?')).toBeFocused()
    const noSpool = dialog.getByRole('checkbox', { name: 'Spool: Excel’de yok' })
    await noSpool.click()
    await expect(noSpool).toBeChecked()
  }
  const goOn = async (): Promise<void> => {
    await button(dialog, 'Karşılaştır').press('Enter')
    await expect(title('Programda olmayanlar')).toBeFocused()
    await dialog.getByLabel(/Revision/u).fill('0')
    await button(dialog, 'Devam').press('Enter')
    await expect(title('Karşılaştırma')).toBeVisible()
  }
  const welds = ['W1', 'W2', 'W3']
  const rest = ['Butt weld', { date: '2026-03-02' }]

  await test.step('the line stands in for the isometric, and it is said', async () => {
    await choose('ornek-isometricsiz.xlsx', [
      ['Company', 'Line', 'Weld no', 'Weld type', 'Weld date'],
      ...welds.map((weld) => ['Taşeron A', 'L-950', weld, ...rest]),
    ])
    await expect(dialog).toContainText('onun yerine yazılacak.')
    await goOn()
    await expect(dialog).toContainText('3 yeni, eklenecek')
    // The line, the isometric with its number and three welds.
    await button(dialog, '5 kaydı yaz').click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await button(dialog, 'Tabloya dön').click()
    await expect(page.locator('.grid-status')).toContainText('23 kayıt')
  })
  await test.step('the list with isometrics asks once, and adds no weld', async () => {
    await choose('ornek-isometricli.xlsx', [
      ['Company', 'Line', 'ISO No', 'Weld no', 'Weld type', 'Weld date'],
      ...welds.map((weld) => ['Taşeron A', 'L-950', 'L-950-01', weld, ...rest]),
    ])
    await goOn()
    await expect(dialog).toContainText(/3 kayıt zaten var, .+ eklensin mi\?/u)
    await button(dialog, 'Evet, ekle').click()
    await expect(dialog).toContainText('Farklı olanlar (3)')
    // The isometric and three welds.
    await button(dialog, '4 kaydı yaz').click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await button(dialog, 'Tabloya dön').click()
    await expect(page.locator('.grid-status')).toContainText('23 kayıt')
  })
})

test('a file of a company nobody has opened, with two welders in a cell, is uploaded in one go (X15, X26, X27)', async ({
  visitor,
  installation,
}) => {
  const { owner, project, address } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const dialog = page.getByRole('dialog')
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const row = (weld: string, welder: string): (string | { date: string })[] => [
    ...['Deneme Boru Montaj', 'L-970', 'L-970-01', 'SP-01', weld, 'Butt weld'],
    ...[{ date: '2026-03-02' }, welder],
  ]
  const choose = async (): Promise<void> => {
    await button(page, 'Excel yükle').click()
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'ornek-yeni-firma.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(
        xlsxOf([
          ['Company', 'Line', 'ISO No', 'Spool', 'Weld no', 'Weld type', 'Weld date', 'WELDER 1'],
          row('W1', 'K-971 / K-972'),
          row('W2', 'K-971'),
        ]),
      ),
    })
  }
  const kind = dialog.getByRole('combobox', { name: 'Deneme Boru Montaj: ne yapılsın?' })
  const companies = async (): Promise<number> => {
    await page.goto(`/projects/${project.projectId}/people`)
    await expect(page.getByText('Taşeron A').first()).toBeVisible()
    const found = await page.getByText('Deneme Boru Montaj').count()
    await page.goto(address)
    await expect(table(page)).toBeVisible()
    return found
  }
  const openCompany = async (): Promise<void> => {
    await expect(title('Programda olmayanlar')).toBeFocused()
    await kind.selectOption({ label: 'Taşeron olarak aç' })
    await expect(kind).toHaveValue('subcontractor')
    await button(dialog, 'Devam').click()
    await expect(kind).toHaveCount(0)
    await expect(dialog).toContainText('Welder (2)')
  }

  await test.step('the company and the split are asked first', async () => {
    await choose()
    const welder = dialog.getByLabel(/^WELDER 1/u)
    await welder.selectOption({ label: 'Root, Welder 1' })
    await expect(welder).toHaveValue('welders[0]')
    await button(dialog, 'Karşılaştır').press('Enter')
    await expect(title('Programda olmayanlar')).toBeFocused()
    await expect(dialog).toContainText('1 hücrede birden çok Welder var. Örnek: K-971 / K-972.')
    await expect(kind).toHaveValue('')
    await page.screenshot({ path: test.info().outputPath('firma-ve-bolme.png') })
  })
  await test.step('given up before anything is written, the company is closed again', async () => {
    await openCompany()
    await page.screenshot({ path: test.info().outputPath('firma-acildi.png') })
    const undone = page.waitForResponse((answer) => answer.url().endsWith('/undo'))
    await page.keyboard.press('Escape')
    expect((await undone).ok()).toBe(true)
    await expect(dialog).toHaveCount(0)
    expect(await companies()).toBe(0)
  })
  await test.step('all of it is written in one go', async () => {
    await choose()
    await openCompany()
    await dialog.getByLabel(/Revision/u).fill('0')
    await button(dialog, 'Devam').click()
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('2 yeni, eklenecek')
    await page.screenshot({ path: test.info().outputPath('karsilastirma.png') })
    // The line, the isometric, the spool, two welders and two welds.
    await button(dialog, '7 kaydı yaz').click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await expect(dialog).toContainText('7 kayıt eklendi')
    await button(dialog, 'Tabloya dön').click()
    await expect(page.locator('.grid-status')).toContainText('22 kayıt')
    expect(await companies()).toBeGreaterThan(0)
  })
  await test.step('the same file once more asks nothing, and changes nothing', async () => {
    await choose()
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('2 aynı, atlanacak')
    await expect(dialog.getByRole('button', { name: /kaydı yaz$/u })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })
  await test.step('undone, it takes all it has opened with it, and the company is closed', async () => {
    await page.goto(`/projects/${project.projectId}/operations`)
    await button(page, 'Yüklemeyi geri al').first().click()
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(dialog).toHaveCount(0)
    expect(await companies()).toBe(0)
    await expect(page.locator('.grid-status')).toContainText('20 kayıt')
  })
})

test('only the rows that are written open anything: no welder, isometric or company of the others (X25, X26)', async ({
  visitor,
  installation,
}) => {
  const { owner, project, address } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const dialog = page.getByRole('dialog')
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const kind = (name: string): Locator =>
    dialog.getByRole('combobox', { name: `${name}: ne yapılsın?` })

  await test.step('two companies are opened, and then the row of one is unticked', async () => {
    await button(page, 'Excel yükle').click()
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'ornek-iki-firma.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(
        xlsxOf([
          ['Company', 'Line', 'ISO No', 'Spool', 'Weld no', 'Weld type', 'Weld date', 'WELDER 1'],
          ...[
            ['Deneme Boru Montaj', 'L-981', 'L-981-01', 'SP-01', 'W1', 'K-981'],
            ['Uydurma Kazan', 'L-982', 'L-982-01', 'SP-02', 'W2', 'K-982'],
          ].map(([company = '', line = '', iso = '', spool = '', weld = '', welder = '']) => [
            ...[company, line, iso, spool, weld, 'Butt weld', { date: '2026-03-02' }, welder],
          ]),
        ]),
      ),
    })
    const welder = dialog.getByLabel(/^WELDER 1/u)
    await welder.selectOption({ label: 'Root, Welder 1' })
    await expect(welder).toHaveValue('welders[0]')
    await button(dialog, 'Karşılaştır').press('Enter')
    await expect(title('Programda olmayanlar')).toBeFocused()
    for (const name of ['Deneme Boru Montaj', 'Uydurma Kazan']) {
      await kind(name).selectOption({ label: 'Taşeron olarak aç' })
      await expect(kind(name)).toHaveValue('subcontractor')
    }
    await button(dialog, 'Devam').click()
    await expect(dialog).toContainText('Welder (2)')
    await dialog.getByLabel(/Revision/u).fill('0')
    await button(dialog, 'Devam').click()
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('2 yeni, eklenecek')
    await expect(button(dialog, '10 kaydı yaz')).toBeEnabled()
    const row = dialog.getByRole('checkbox', { name: /W2.*: kaydı aç/u })
    if (!(await row.isVisible())) await dialog.getByText('Yeni kayıtlar (2)').click()
    await row.click()
    await expect(row).not.toBeChecked()
    await page.screenshot({ path: test.info().outputPath('isareti-kalkan-satir.png') })
  })
  await test.step('what only that row named is not there afterwards', async () => {
    // The line, the isometric, the spool, the welder and the weld of the other one.
    await button(dialog, '5 kaydı yaz').click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await expect(dialog).toContainText('5 kayıt eklendi')
    await button(dialog, 'Tabloya dön').click()
    await expect(page.locator('.grid-status')).toContainText('21 kayıt')
    await expect(table(page)).toContainText('Deneme Boru Montaj')
    await page.goto(`/projects/${project.projectId}/people`)
    await expect(page.getByText('Deneme Boru Montaj').first()).toBeVisible()
    await expect(page.getByText('Uydurma Kazan')).toHaveCount(0)
    await page.goto(address)
    await expect(table(page)).toBeVisible()
  })
})

test('a WPS nobody knows is written red, is listed, is the same the second time, and goes with the undoing (X15, X42)', async ({
  visitor,
  installation,
}) => {
  const { owner, project, address } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const dialog = page.getByRole('dialog')
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const shot = (name: string): Promise<Buffer> =>
    page.screenshot({ path: test.info().outputPath(`${name}.png`) })
  const choose = async (): Promise<void> => {
    await button(page, 'Excel yükle').click()
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'ornek-tanimsiz-wps.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(
        xlsxOf([
          ['Company', 'Line', 'ISO No', 'Weld no', 'Weld type', 'Weld date', 'WPS'],
          ['Taşeron A', 'L-100', 'ISO-01002', 'Z1', 'Butt weld', { date: '2026-05-14' }, 'WPS-977'],
          ['Taşeron A', 'L-100', 'ISO-01002', 'Z2', 'Butt weld', 'iskele yok', 'WPS-977'],
        ]),
      ),
    })
  }
  const strip = page.getByText(/^Yüklemeden kalanlar:/u)

  await test.step('it is said apart from what is not written', async () => {
    await expect(table(page)).toBeVisible()
    await expect(strip).toHaveCount(0)
    await choose()
    const noSpool = dialog.getByRole('checkbox', { name: 'Spool: Excel’de yok' })
    await noSpool.click()
    await expect(noSpool).toBeChecked()
    await button(dialog, 'Karşılaştır').press('Enter')
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('Yazılacak, kırmızı duracak hücreler (3)')
    await expect(dialog).not.toContainText('Yazılmayan hücreler')
    await shot('1-karsilastirma')
    await button(dialog, '2 kaydı yaz').click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await expect(dialog).toContainText('3 hücre kırmızı yazıldı')
    await shot('2-yukleme-bitti')
  })
  await test.step('the list opens from the end of the upload, and shows its records', async () => {
    await button(dialog, 'Yüklemeden kalanlar').click()
    await expect(title('Yüklemeden kalanlar')).toBeFocused()
    await expect(dialog).toContainText('Tanımsız (2 hücre)')
    await expect(dialog).toContainText('WPS-977')
    await expect(dialog).toContainText('Sütununa uymayan (1 hücre)')
    await shot('3-yuklemeden-kalanlar')
    await dialog.getByRole('button', { name: /WPS-977: sütundaki/u }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('.grid-status')).toContainText('2 kayıt')
    await shot('4-goster')
    await button(page, 'Bütün kayıtları göster').click()
    await expect(page.locator('.grid-status')).toContainText('22 kayıt')
    await shot('5-serit')
  })
  await test.step('the same file once more changes nothing', async () => {
    await choose()
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('2 aynı, atlanacak')
    await expect(dialog.getByRole('button', { name: /kaydı yaz$/u })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })
  await test.step('undone, nothing of it is left', async () => {
    await page.goto(`/projects/${project.projectId}/operations`)
    await button(page, 'Yüklemeyi geri al').click()
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(dialog).toHaveCount(0)
    await page.goto(address)
    await expect(page.locator('.grid-status')).toContainText('20 kayıt')
    await expect(strip).toHaveCount(0)
  })
})

test('values in a wrong column are proposed, moved with a yes, and are the same the second time (X43)', async ({
  visitor,
  installation,
}) => {
  const { owner, project, address } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const dialog = page.getByRole('dialog')
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const shot = (name: string): Promise<Buffer> =>
    page.screenshot({ path: test.info().outputPath(`${name}.png`) })
  const day = { date: '2026-05-14' }
  type Cell = string | null | { date: string }
  const row = (weld: string, ...cells: readonly Cell[]): readonly Cell[] => [
    ...['Taşeron A', 'L-100', 'ISO-01002', weld, 'Butt weld', ...cells],
  ]
  const choose = async (): Promise<void> => {
    await button(page, 'Excel yükle').click()
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'ornek-kaymis.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(
        xlsxOf([
          [
            ...['Company', 'Line', 'ISO No', 'Weld no', 'Weld type', 'Fit-up date', 'Weld date'],
            'WELDER 1',
          ],
          ...Array.from({ length: 8 }, (_, i) => row(`V${String(i + 1)}`, day, day, 'K-014')),
          ...['V9', 'V10', 'V11'].map((weld) => row(weld, day, 'K-014', day)),
          row('V12', null, null, { date: '2026-05-16' }),
        ]),
      ),
    })
  }
  const swapped = dialog.getByRole('checkbox', {
    name: 'Weld date ile Root, Welder 1 yer değiştirmiş: 3 satır',
  })
  const where = dialog.getByRole('combobox', { name: 'Nereye?' })
  const answer = async (): Promise<void> => {
    await expect(title('Düzeltme önerileri')).toBeVisible()
    await expect(swapped).not.toBeChecked()
    await expect(where.locator('option:checked')).toHaveText('Olduğu yerde kalsın')
    // The tick is drawn once the Worker has answered.
    await swapped.click()
    await expect(swapped).toBeChecked()
    await where.selectOption({ label: 'Weld date' })
    await expect(where.locator('option:checked')).toHaveText('Weld date')
  }

  await test.step('they are asked about before anything is compared', async () => {
    await choose()
    const noSpool = dialog.getByRole('checkbox', { name: 'Spool: Excel’de yok' })
    await noSpool.click()
    await expect(noSpool).toBeChecked()
    const welder = dialog.getByLabel(/^WELDER 1/u)
    await welder.selectOption({ label: 'Root, Welder 1' })
    await expect(welder).toHaveValue('welders[0]')
    await button(dialog, 'Karşılaştır').press('Enter')
    await expect(title('Düzeltme önerileri')).toBeFocused()
    await shot('1-oneriler')
    await button(dialog, '3 satırın hepsini göster').click()
    await expect(dialog.getByRole('cell', { name: /V11/u })).toBeVisible()
    await answer()
    await shot('2-isaretlendi')
    await button(dialog, 'İşaretli 2 öneriyi uygula').press('Enter')
  })
  await test.step('the comparison says what was moved, and nothing stays red', async () => {
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('12 yeni, eklenecek')
    await expect(dialog).toContainText('Onayladığınız taşımalar')
    await expect(dialog).not.toContainText('kırmızı duracak hücreler')
    await shot('3-karsilastirma')
    await button(dialog, '12 kaydı yaz').click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await button(dialog, 'Tabloya dön').click()
    await expect(page.locator('.grid-status')).toContainText('32 kayıt')
  })
  await test.step('the same file once more is asked about again, and changes nothing', async () => {
    await choose()
    await expect(title('Düzeltme önerileri')).toBeVisible()
    await expect(dialog).toContainText('Geçen sefer: Taşı')
    await expect(dialog).toContainText('Geçen sefer: Weld date')
    await shot('4-ikinci-yukleme')
    await answer()
    await button(dialog, 'İşaretli 2 öneriyi uygula').click()
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('12 aynı, atlanacak')
    await expect(dialog.getByRole('button', { name: /kaydı yaz$/u })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })
  await test.step('undone, what was moved goes with it', async () => {
    await page.goto(`/projects/${project.projectId}/operations`)
    await button(page, 'Yüklemeyi geri al').click()
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(dialog).toHaveCount(0)
    await page.goto(address)
    await expect(page.locator('.grid-status')).toContainText('20 kayıt')
  })
})

test('a list of spools opens the isometric it names, is the same the second time, and goes with it (8-7a)', async ({
  visitor,
  installation,
}) => {
  const { owner, address } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()
  await page.goto(`${address}/spool_grid`)
  const count = page.locator('.grid-status')
  await expect(count).toContainText(/[1-9]\d* kayıt/u)
  const before = Number(/(\d+) kayıt/u.exec((await count.textContent()) ?? '')?.[1])
  const dialog = page.getByRole('dialog')
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const choose = async (): Promise<void> => {
    await button(page, 'Excel yükle').click()
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'ornek-spool-listesi.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(
        xlsxOf([
          ['ISO NO', 'SPOOL', 'COMPANY'],
          ['ISO-08001', 'SP-01', 'Taşeron A'],
          ['ISO-08001', 'SP-02', 'Taşeron A'],
        ]),
      ),
    })
  }

  await test.step('its headings are known, and the revision of the new isometric is asked once', async () => {
    await choose()
    await expect(title('Hangi sütun nereye yazılsın?')).toBeFocused()
    await button(dialog, 'Karşılaştır').press('Enter')
    await expect(title('Programda olmayanlar')).toBeFocused()
    await expect(dialog).toContainText('1 Isometric')
    await dialog.getByLabel(/Revision/u).fill('0')
    await button(dialog, 'Devam').press('Enter')
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('2 yeni, eklenecek')
    // The isometric and its two spools.
    await button(dialog, '3 kaydı yaz').click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await button(dialog, 'Tabloya dön').click()
    await expect(count).toContainText(`${String(before + 2)} kayıt`)
  })
  await test.step('the same file once more changes nothing', async () => {
    await choose()
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('2 aynı, atlanacak')
    await expect(dialog.getByRole('button', { name: /kaydı yaz$/u })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })
  await test.step('undone, the isometric goes with the spools', async () => {
    await page.goto(address.replace(/\/m\/.*$/u, '/operations'))
    await button(page, 'Yüklemeyi geri al').click()
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(button(page, 'Yüklemeyi geri al')).toHaveCount(0)
    await page.goto(`${address}/spool_grid`)
    await expect(count).toContainText(`${String(before)} kayıt`)
    await choose()
    await expect(title('Programda olmayanlar')).toBeFocused()
  })
})

test('a list of PQRs, then one of WPSs that names them, is the same the second time, is completed in the cell and goes with the undoing (8-7c, 8-7d)', async ({
  visitor,
  installation,
}) => {
  const { owner, address } = await site(visitor, installation, 'Nil Örnek')
  const { page } = owner
  owner.mayBeBusy()
  const count = page.locator('.grid-status')
  const dialog = page.getByRole('dialog')
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const write = dialog.getByRole('button', { name: /kaydı yaz$/u })
  const open = async (view: string): Promise<number> => {
    await page.goto(address.replace(/\/m\/.*$/u, `/m/welding_resources/${view}`))
    await expect(count).toContainText(/\d+ kayıt/u)
    return Number(/(\d+) kayıt/u.exec((await count.textContent()) ?? '')?.[1])
  }
  const choose = async (name: string, rows: Parameters<typeof xlsxOf>[0]): Promise<void> => {
    await button(page, 'Excel yükle').click()
    await dialog.locator('input[type="file"]').setInputFiles({
      name,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(xlsxOf(rows)),
    })
  }
  const compare = async (): Promise<void> => {
    await expect(title('Hangi sütun nereye yazılsın?')).toBeFocused()
    await button(dialog, 'Karşılaştır').press('Enter')
    await expect(title('Karşılaştırma')).toBeVisible()
  }
  const wpss = (): Promise<void> =>
    choose('ornek-wps-listesi.xlsx', [
      ['WPS NO', 'OWNER', 'REVISION', 'PROCESS', 'PQR', 'STATUS'],
      ['WPS-801', 'Taşeron A', '0', 'GTAW', 'PQR-801', 'Approved'],
      ['WPS-802', 'Taşeron A', '0', 'SMAW', 'PQR-801, PQR-802', 'Approved'],
      ['WPS-803', 'Taşeron A', '0', 'GTAW', 'PQR-801, PQR-809', 'Approved'],
    ])

  await test.step('the PQRs are known by their headings', async () => {
    const before = await open('pqr_grid')
    await choose('ornek-pqr-listesi.xlsx', [
      ['PQR NO', 'OWNER', 'PROCESS', 'TESTED THICKNESS (MM)'],
      ['PQR-801', 'Taşeron A', 'GTAW', 12],
      ['PQR-802', 'Taşeron A', 'SMAW', 20],
    ])
    await compare()
    await expect(dialog).toContainText('2 yeni, eklenecek')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await button(dialog, 'Tabloya dön').click()
    await expect(count).toContainText(`${String(before + 2)} kayıt`)
  })
  const before = await open('wps_grid')
  await test.step('the PQRs of a WPS are linked, one and several in a cell', async () => {
    await wpss()
    await compare()
    await expect(dialog).toContainText('3 yeni, eklenecek')
    await expect(dialog).not.toContainText('Yazılmayan hücreler')
    await expect(dialog).toContainText('Yazılacak, kırmızı duracak hücreler (1)')
    await expect(dialog).toContainText('Hücrede birden çok numara var ve hepsi bulunamadı')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await button(dialog, 'Tabloya dön').click()
    await expect(count).toContainText(`${String(before + 3)} kayıt`)
    await expect(page.getByRole('row').filter({ hasText: 'WPS-801' })).toContainText('PQR-801')
    await expect(page.getByRole('row').filter({ hasText: 'WPS-802' })).toContainText('PQR-802')
  })
  await test.step('the same file once more changes nothing', async () => {
    await wpss()
    await expect(title('Karşılaştırma')).toBeVisible()
    await expect(dialog).toContainText('3 aynı, atlanacak')
    await expect(write).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })
  await test.step('the red one is not linked at once, and says what to do', async () => {
    await button(page, 'Listeyi aç').click()
    await expect(dialog).toContainText('Hücrede birden çok numara var')
    await expect(button(dialog, 'Bağla')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  })
  const red = page.getByRole('row').filter({ hasText: 'WPS-803' })
  const cell = red.getByRole('gridcell').filter({ hasText: 'PQR-801' })
  await test.step('opened, what it names is chosen, and the other goes only with a yes', async () => {
    await expect(cell).toContainText('PQR-801, PQR-809')
    await cell.click()
    await page.keyboard.press('Enter')
    const box = page.getByRole('combobox', { name: /PQR/u })
    await expect(box).toHaveValue('PQR-801')
    await expect(page.getByText('Programda yok ya da size açık değil: PQR-809.')).toBeVisible()
    owner.expectRefusal('400 POST /api/projects/:id/records/wps/:id/update')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: /kaydedilmedi/iu }).click()
    await expect(page.getByText('PQR-809 hücreden kalkacak.').first()).toBeVisible()
    await button(page, 'Kaldır ve kaydet').click()
    await expect(red).not.toContainText('PQR-809')
    await expect(red).toContainText('PQR-801')
  })
  await test.step('Ctrl+Z brings the text back', async () => {
    await red.getByRole('gridcell').filter({ hasText: 'PQR-801' }).click()
    await page.keyboard.press('Control+z')
    await expect(red).toContainText('PQR-801, PQR-809')
  })
  await test.step('undone, the WPSs are gone but for the one somebody has worked on since', async () => {
    await page.goto(address.replace(/\/m\/.*$/u, '/operations'))
    await button(page, 'Yüklemeyi geri al').first().click()
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(dialog).toHaveCount(0)
    expect(await open('wps_grid')).toBe(before + 1)
  })
})
