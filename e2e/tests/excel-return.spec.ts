import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { takenOut, type ChosenFile, type OwnFile, type Row } from '../src/own-file.ts'
import { person } from '../src/people.ts'
import { cardLog } from '../src/record-card.ts'
import {
  addParty,
  changeRecord,
  openProject,
  register,
  uploadRows,
  type Project,
} from '../src/requests.ts'
import { button } from '../src/screens.ts'
import { WIDE } from '../src/table-design.ts'
import type { Visitor } from '../src/visitor.ts'
import { status, table } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// The file of "Excel'e aktar" comes back by "Excel yükle" (decision 0035 §5), with the real server, a Worker and Chrome:
// only what the person has touched is written, and every other case is asked about.

test.use({ installationName: 'excel-return' })

const WELDS = 20
const NARROW = { width: 1024, height: 768 }
interface Changed {
  readonly operations: readonly {
    readonly kind: string
    readonly changes: readonly { readonly path: string }[]
  }[]
}
interface Log {
  readonly owner: Visitor
  readonly page: Page
  readonly project: Project
  readonly company: string
  readonly dialog: Locator
  readonly title: (name: string) => Locator
  readonly write: Locator
  /** The id of the weld at a place of the list, from 0. */
  readonly weld: (n: number) => string
  /** By the key of a record that is there: a spool is "ISO-01001|SP-01". */
  readonly idOf: (type: string, key: string) => string
  readonly read: (path: string) => Promise<unknown>
  /** What stands in the record, without what every write changes. */
  readonly standing: (id: string) => Promise<Record<string, unknown>>
  readonly operations: () => Promise<number>
  readonly history: (id: string) => Promise<Changed['operations']>
  /** `next`: the page after the one of the columns, where that is not the comparison. */
  readonly choose: (file: ChosenFile, next?: string) => Promise<void>
  /** At both widths, for who looks at them. */
  readonly shots: (name: string) => Promise<void>
}
async function log(
  visitor: (options?: object) => Promise<Visitor>,
  installation: Installation,
): Promise<Log> {
  const owner = await visitor(WIDE)
  await register(owner, person('Nil Örnek'))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const company = await addParty(owner, project, 'Taşeron A', 'subcontractor')
  const { projectId } = project
  const companies = [{ id: company, welder: 'K-014' }]
  const made = weldLog({ projectId, companies, welds: WELDS })
  await installation.addRecords(made)
  owner.mayBeBusy()
  const { page } = owner
  await page.goto(`/projects/${projectId}/m/weld_log`)
  await expect(table(page)).toBeVisible()
  const welds = made.records.filter(({ type }) => type === 'weld')
  const dialog = page.getByRole('dialog')
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const read = async (path: string): Promise<unknown> => {
    const { origin } = new URL(page.url())
    const answer = await owner.context.request.get(`${origin}/api/projects/${projectId}${path}`)
    expect(answer.ok()).toBe(true)
    return ((await answer.json()) as { readonly data: unknown }).data
  }
  return {
    ...{ owner, page, project, company, dialog, title, read },
    write: dialog.getByRole('button', { name: /kaydı yaz$/u }),
    weld: (n) => welds[n]?.id ?? '',
    idOf: (type, key) => made.records.find((one) => one.type === type && one.key === key)?.id ?? '',
    standing: async (id) => (await read(`/records/weld/${id}`)) as Record<string, unknown>,
    operations: async () =>
      ((await read('/operations')) as { readonly operations: readonly unknown[] }).operations
        .length,
    history: async (id) => ((await read(`/records/weld/${id}/history`)) as Changed).operations,
    choose: async (file, next = 'Karşılaştırma') => {
      await button(page, 'Excel yükle').click()
      await dialog.locator('input[type="file"]').setInputFiles(file)
      await expect(title('Hangi sütun nereye yazılsın?')).toBeFocused()
      await button(dialog, 'Karşılaştır').press('Enter')
      await expect(title(next)).toBeFocused()
    },
    shots: async (name) => {
      for (const [width, size] of Object.entries({ 1024: NARROW, 1440: WIDE.viewport })) {
        await page.setViewportSize(size)
        // Nothing of it stands beside the window.
        const isWithin = await dialog.evaluate((one) =>
          [one, ...one.querySelectorAll('.import-part, .import-rows, .import-cell, button')].every(
            (each) => each.scrollWidth <= each.clientWidth + 2 || each.tagName === 'BUTTON',
          ),
        )
        await page.screenshot({ path: test.info().outputPath(`${name}-${width}.png`) })
        expect.soft(isWithin, `${name} at ${width}`).toBe(true)
      }
    },
  }
}
const put = (rows: Row[], row: number, at: number, value: Row[number]): void => {
  rows[row]?.splice(at, 1, value)
}
/** The row of a weld in the file, by what stands in it. */
const rowOf = (
  rows: readonly Row[],
  at: (path: string) => number,
  iso: string,
  no: string,
): number => rows.findIndex((row) => row[at('iso')] === iso && row[at('weld_no')] === no)
const size = (n: number): number => 2 + (n % 5) * 2

test('only the touched cell is written, what changed meanwhile is asked about, and the upload is undone', async ({
  visitor,
  installation,
}) => {
  const it = await log(visitor, installation)
  const { page, dialog, title, write, weld } = it
  let file: OwnFile | null = null
  const changed = (...[change]: Parameters<OwnFile['with']>): Promise<ChosenFile> => {
    if (file === null) throw new Error('nothing was taken out')
    return file.with(change)
  }

  await test.step('a file nobody has touched, in another order, leaves no trace', async () => {
    file = await takenOut(page)
    const before = await it.operations()
    await it.choose(await changed((rows) => rows.toReversed()))
    await expect(dialog).toContainText('Hiçbir hücre değiştirilmemiş; 20 kayda dokunulmamış.')
    await expect(write).toBeDisabled()
    await it.shots('1-dokunulmamis')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(await it.operations()).toBe(before)
  })
  await test.step('of two touched cells the one somebody has changed meanwhile comes unticked, with both values', async () => {
    await changeRecord(it.owner, it.project, ['weld', weld(1)], { size_inch: 24 })
    const [before, old] = [await it.operations(), (await it.history(weld(0))).length]
    await it.choose(
      await changed((rows, at) => {
        put(rows, rowOf(rows, at, 'ISO-01001', 'W01'), at('size_inch'), 3)
        put(rows, rowOf(rows, at, 'ISO-01001', 'W02'), at('size_inch'), 5)
        return rows
      }),
    )
    await expect(dialog).toContainText('2 satırda 2 hücre değiştirilmiş; 18 kayda dokunulmamış.')
    const since = dialog.getByRole('region', { name: 'Size sorulan hücreler: 1' }).first()
    await expect(since).toContainText('Siz aktardıktan sonra programda değişmiş.')
    await expect(since.getByRole('cell', { name: /^24 in/u })).toBeVisible()
    await expect(since.getByRole('cell', { name: /^5 in/u })).toBeVisible()
    await expect(since.getByRole('checkbox', { checked: true })).toHaveCount(0)
    await since.scrollIntoViewIfNeeded()
    await it.shots('2-arada-degismis')
    await expect(write).toHaveText('1 kaydı yaz')
    await write.press('Enter')
    await expect(title('Yükleme bitti')).toBeFocused()

    expect(await it.operations()).toBe(before + 1)
    const history = await it.history(weld(0))
    expect(history).toHaveLength(old + 1)
    expect(history[0]?.changes).toHaveLength(1)
    expect(JSON.stringify(history[0]?.changes)).toContain('size_inch')
    expect(JSON.stringify(await it.standing(weld(1)))).toContain('"size_inch":24')
    expect(JSON.stringify(await it.standing(weld(0)))).toContain('"size_inch":3')
  })
  await test.step('undone, the value is the one it was', async () => {
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(title('Yükleme geri alınsın mı?')).toBeFocused()
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(title('Yükleme geri alındı')).toBeFocused()
    expect(JSON.stringify(await it.standing(weld(0)))).toContain(`"size_inch":${String(size(0))}`)
    expect(JSON.stringify(await it.standing(weld(1)))).toContain('"size_inch":24')
    await button(dialog, 'Tabloya dön').click()
  })
})

test('copied rows are opened with all their cells, and rows with another number keep their records', async ({
  visitor,
  installation,
}) => {
  const it = await log(visitor, installation)
  const { page, dialog, title, write, weld } = it
  const file = await takenOut(page)

  await test.step('copies are opened all at once, and nothing of them without that', async () => {
    await it.choose(
      await file.with((rows, at) => {
        const copies = ['W07', 'W08', 'W09'].map((no, i) =>
          (rows[rowOf(rows, at, 'ISO-01001', no)] ?? []).with(at('weld_no'), `X${String(i + 1)}`),
        )
        return [...rows, ...copies]
      }),
    )
    const copied = dialog.getByRole('region', { name: 'Kopyalanmış satırlar: 3' }).first()
    await expect(copied).toBeVisible()
    await expect(write).toBeDisabled()
    // Who leads the project writes no rate: it is not copied, and that is said.
    await expect(dialog).toContainText(/Yeni kayda şu sütunlar dosyadan geçmez: [^.]*NDT oranı/u)
    await it.shots('3-kopyalar')
    const all = button(copied, 'Hepsini yeni kayıt olarak aç')
    await all.focus()
    await page.keyboard.press('Enter')
    await expect(dialog).toContainText('3 yeni, eklenecek')
    // The button is gone: the keyboard is where the window begins.
    await expect(title('Karşılaştırma')).toBeFocused()
    await it.shots('4-kopyalar-acilacak')
    await write.press('Enter')
    await expect(title('Yükleme bitti')).toBeFocused()
    await expect(dialog).toContainText('3 kayıt eklendi')
    await button(dialog, 'Tabloya dön').click()
    await expect(status(page)).toContainText('23 kayıt')
  })
  await test.step('each of them is its source, cell for cell', async () => {
    const again = await takenOut(page)
    await again.with((rows, at, paths) => {
      for (const [i, no] of ['W07', 'W08', 'W09'].entries()) {
        const source = rows[rowOf(rows, at, 'ISO-01001', no)] ?? []
        const copy = rows[rowOf(rows, at, 'ISO-01001', `X${String(i + 1)}`)] ?? []
        // Who leads the project writes no rate of NDT: of a new weld the program's own rules give it (0034, 8-3).
        const ruled = ['vt_rate', 'mt_pt.group_rate', 'rt.group_rate', 'rt_category']
        const own = [0, ...['weld_no', ...ruled].map(at)]
        const differs = source.flatMap((cell, place) =>
          own.includes(place) || JSON.stringify(cell) === JSON.stringify(copy[place] ?? null)
            ? []
            : [`${paths[place] ?? ''}: ${JSON.stringify([cell, copy[place]])}`],
        )
        expect(differs).toEqual([])
      }
      return rows
    })
  })
  await test.step('another number is one answer for all of them, and the records stay the same ones', async () => {
    await it.choose(
      await file.with((rows, at) => {
        for (const no of ['W01', 'W02'])
          put(rows, rowOf(rows, at, 'ISO-01002', no), at('weld_no'), `${no}A`)
        return rows
      }),
    )
    const moved = dialog.getByRole('region', { name: 'Numarası değiştirilmiş satırlar: 2' }).first()
    await expect(moved).toBeVisible()
    await expect(write).toBeDisabled()
    await it.shots('5-numarasi-degisen')
    await button(moved, 'Hepsinin numarası değişti: 2 satır').click()
    await expect(write).toHaveText('2 kaydı yaz')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    for (const [n, no] of [
      [10, 'W01A'],
      [11, 'W02A'],
    ] as const)
      expect(JSON.stringify(await it.standing(weld(n)))).toContain(`"weld_no":"${no}"`)
    await button(dialog, 'Tabloya dön').click()
    await expect(status(page)).toContainText('23 kayıt')
  })
})

test('a sorted file means what it meant, one sorted column is asked about, and a spool goes with its isometric', async ({
  visitor,
  installation,
}) => {
  const it = await log(visitor, installation)
  const { page, dialog, title, write, weld } = it
  const file = await takenOut(page)

  await test.step('rows sorted with their hidden column: only what was touched is there', async () => {
    await it.choose(
      await file.with((rows, at) => {
        put(rows, rowOf(rows, at, 'ISO-01002', 'W03'), at('size_inch'), 7)
        return rows.toSorted((a, b) =>
          JSON.stringify(b[at('weld_no')]).localeCompare(JSON.stringify(a[at('weld_no')])),
        )
      }),
    )
    await expect(dialog).toContainText('1 satırda 1 hücre değiştirilmiş; 19 kayda dokunulmamış.')
    await expect(write).toHaveText('1 kaydı yaz')
    await button(dialog, 'Geri dön').click()
    await button(dialog, 'Vazgeç').click()
    await expect(dialog).toHaveCount(0)
  })
  await test.step('one column sorted by itself is not ticked', async () => {
    await it.choose(
      await file.with((rows, at) => {
        const sizes = rows
          .map((row) => row[at('size_inch')] ?? null)
          .toSorted((a, b) => Number(a) - Number(b))
        return rows.map((row, i) => row.with(at('size_inch'), sizes[i] ?? null))
      }),
    )
    await expect(dialog).toContainText('değer satırlar arasında yer değiştirmiş görünüyor')
    await expect(write).toBeDisabled()
    await it.shots('6-tek-sutun-siralanmis')
    await button(dialog, 'Geri dön').click()
    await button(dialog, 'Vazgeç').click()
    await expect(dialog).toHaveCount(0)
  })
  await test.step('with another isometric the spool is the one of that isometric, and it is asked first', async () => {
    await it.choose(
      await file.with((rows, at) => {
        const row = rowOf(rows, at, 'ISO-01001', 'W01')
        put(rows, row, at('iso'), 'ISO-01002')
        put(rows, row, at('weld_no'), 'W31')
        return rows
      }),
    )
    const moved = dialog.getByRole('region', { name: 'Numarası değiştirilmiş satırlar: 1' }).first()
    await expect(moved).toContainText('ISO-01001 / SP-01 / W01')
    await expect(write).toBeDisabled()
    await moved.getByRole('button', { name: /^Numarası değişti: /u }).press('Enter')
    await expect(write).toHaveText('1 kaydı yaz')
    await it.shots('7-izometri-degisti')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    const now = JSON.stringify(await it.standing(weld(0)))
    expect(now).toContain(it.idOf('spool', 'ISO-01002|SP-01'))
    expect(now).not.toContain(it.idOf('spool', 'ISO-01001|SP-01'))
    await button(dialog, 'Tabloya dön').click()
    await expect(status(page)).toContainText('20 kayıt')
  })
})

/** As it is pasted from the cells in sight: the hidden column stays behind. */
const withoutMark = (row: Row | undefined): Row => (row ?? []).with(0, null)
const leave = async ({ dialog }: Log): Promise<void> => {
  const back = button(dialog, 'Geri dön')
  const give = button(dialog, 'Vazgeç')
  // One step at a time: the button of the step before is still there while the next one comes.
  await expect(async () => {
    if (!(await give.isVisible())) await back.click({ timeout: 1_000 })
    await expect(give).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 15_000 })
  await give.click()
  await expect(dialog).toHaveCount(0)
}

test('a row without its mark is written over no record, and rows go to an isometric that is opened with them', async ({
  visitor,
  installation,
}) => {
  const it = await log(visitor, installation)
  const { page, dialog, title, write, weld } = it
  const file = await takenOut(page)

  await test.step('a pasted copy with another value stops both rows, and says why', async () => {
    const before = await it.operations()
    await it.choose(
      await file.with((rows, at) => [
        ...rows,
        withoutMark(rows[rowOf(rows, at, 'ISO-01001', 'W02')]).with(at('size_inch'), 77),
      ]),
    )
    await expect(dialog).toContainText('1 satırı siz eklemişsiniz; bunlar numarasıyla eşleşir.')
    await expect(dialog).toContainText(
      'Dosyada aynı numara birden çok kez, farklı değerlerle geçiyor.',
    )
    await expect(dialog).toContainText('Sorunlu satırlar (2)')
    await expect(write).toBeDisabled()
    await it.shots('8-izsiz-kopya')
    await leave(it)
    expect(await it.operations()).toBe(before)
    expect(JSON.stringify(await it.standing(weld(1)))).toContain(`"size_inch":${String(size(1))}`)
  })
  const toNew = async (iso: string): Promise<void> => {
    await expect(dialog).toContainText(iso)
    const revision = dialog.getByRole('textbox', { name: /Revision/u })
    if (iso.startsWith('ISO')) await revision.fill('0')
    await button(dialog, 'Devam').click()
    await expect(title('Karşılaştırma')).toBeVisible()
  }
  await test.step('copies with an isometric that is not there are opened right after it was agreed to', async () => {
    await it.choose(
      await file.with((rows, at) => [
        ...rows,
        ...['W01', 'W02'].map((no) =>
          (rows[rowOf(rows, at, 'ISO-01001', no)] ?? []).with(at('iso'), 'ISO-09999'),
        ),
      ]),
      'Programda olmayanlar',
    )
    await toNew('ISO-09999')
    await button(dialog, 'Hepsini yeni kayıt olarak aç').click()
    await expect(dialog).toContainText('2 yeni, eklenecek')
    await expect(title('Karşılaştırma')).toBeVisible()
    await it.shots('9-yeni-izometriye-kopya')
    // The isometric and its spool are opened with them.
    await expect(write).toHaveText('4 kaydı yaz')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await button(dialog, 'Tabloya dön').click()
    await expect(status(page)).toContainText('22 kayıt')
  })
  const standingOf = async (type: string, id: string): Promise<string> =>
    JSON.stringify(await it.read(`/records/${type}/${id}`))
  await test.step('a row moved to one that is not there keeps its record, and the new isometric has its company', async () => {
    await it.choose(
      await file.with((rows, at) => {
        put(rows, rowOf(rows, at, 'ISO-01001', 'W03'), at('iso'), 'ISO-09998')
        return rows
      }),
      'Programda olmayanlar',
    )
    await toNew('ISO-09998')
    await dialog.getByRole('button', { name: /^Numarası değişti: /u }).click()
    await expect(write).toHaveText('3 kaydı yaz')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await button(dialog, 'Tabloya dön').click()
    await expect(status(page)).toContainText('22 kayıt')
    const now = await standingOf('weld', weld(2))
    expect(now).toContain('ISO-09998')
    const ids = [...now.matchAll(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gu)].map(([id]) => id)
    const { origin } = new URL(page.url())
    const isometrics: string[] = []
    for (const id of new Set(ids)) {
      const at = `${origin}/api/projects/${it.project.projectId}/records/isometric/${id}`
      const answer = await it.owner.context.request.get(at)
      if (answer.ok()) isometrics.push(await answer.text())
    }
    expect(isometrics.join()).toContain('ISO-09998')
    expect(isometrics.join()).toContain(it.company)
  })
  await test.step('a spool an isometric does not have is opened in it', async () => {
    await it.choose(
      await file.with((rows, at) => {
        put(rows, rowOf(rows, at, 'ISO-01002', 'W04'), at('spool'), 'SP-07')
        return rows
      }),
      'Programda olmayanlar',
    )
    await toNew('SP-07')
    await dialog.getByRole('button', { name: /^Numarası değişti: /u }).click()
    await expect(write).toHaveText('2 kaydı yaz')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await button(dialog, 'Tabloya dön').click()
    const now = await standingOf('weld', weld(13))
    expect(now).toContain('SP-07')
    expect(now).toContain(it.idOf('isometric', 'ISO-01002'))
  })
})

test('a number that cannot change says why, and one answer is only for those that can', async ({
  visitor,
  installation,
}) => {
  const it = await log(visitor, installation)
  const { page, dialog, title, write, weld, owner, project } = it
  await changeRecord(owner, project, ['weld', weld(5)], { spool: null })
  await page.reload()
  await expect(table(page)).toBeVisible()
  const file = await takenOut(page)
  await changeRecord(owner, project, ['weld', weld(5)], {
    spool: { id: it.idOf('spool', 'ISO-01001|SP-02') },
  })
  await it.choose(
    await file.with((rows, at) => {
      const linked = rowOf(rows, at, 'ISO-01001', 'W06')
      put(rows, linked, at('iso'), 'ISO-01002')
      put(rows, linked, at('weld_no'), 'W46')
      put(rows, rowOf(rows, at, 'ISO-01001', 'W07'), at('spool'), null)
      put(rows, rowOf(rows, at, 'ISO-01001', 'W08'), at('weld_no'), 'W08A')
      return rows
    }),
  )
  const moved = dialog.getByRole('region', { name: 'Numarası değiştirilmiş satırlar: 3' }).first()
  const row = (no: string): Locator => moved.getByRole('row').filter({ hasText: no })
  await expect(row('W46')).toContainText('Spool SP-02 programda bağlı, yeni numaraya uymuyor.')
  await expect(row('W07')).toContainText('Dosyada numaranın bu kısmı boş: Spool.')
  await expect(row('W07')).toContainText('Programdaki ISO-01001 / SP-02 / W07 da yerinde kalır.')
  await expect(moved.getByRole('button', { name: /^Numarası değişti: /u })).toHaveCount(1)
  await moved.scrollIntoViewIfNeeded()
  await it.shots('10-numarasi-degisemeyen')
  await button(moved, 'Hepsinin numarası değişti: 1 satır').click()
  await expect(write).toHaveText('1 kaydı yaz')
  await write.click()
  await expect(title('Yükleme bitti')).toBeFocused()
  expect(JSON.stringify(await it.standing(weld(7)))).toContain('"weld_no":"W08A"')
  expect(JSON.stringify(await it.standing(weld(6)))).toContain('"weld_no":"W07"')
  await button(dialog, 'Tabloya dön').click()
  await expect(status(page)).toContainText('20 kayıt')
})

test('a subcontractor changes a result that stands: it waits for a yes, and an upload cut off goes on', async ({
  visitor,
  installation,
}) => {
  // Three times it is waited until the page has given up asking again.
  test.setTimeout(120_000)
  const all = await cardLog(visitor, installation, { name: 'Eda Örnek', welds: 20 })
  const { owner, project, address } = all
  const sub = await visitor(WIDE)
  await all.joins(sub, person('Ada Deneme'), 'Taşeron A')
  sub.mayBeBusy()
  sub.mayBeOffline()
  const { page } = sub
  // The result of the main company: what a subcontractor says of it waits for a yes.
  const stands = { id: all.weld(1), changes: { ndt: { rt: { result: 'rej' } } } }
  await uploadRows(owner, project, ['weld', 'weld_log_import'], [stands] as never, 0)
  await page.goto(address)
  await expect(table(page)).toBeVisible()
  const dialog = page.locator('dialog.import-dialog')
  const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
  const history = async (id: string): Promise<number> => {
    const { origin } = new URL(page.url())
    const at = `${origin}/api/projects/${project.projectId}/records/weld/${id}/history`
    const answer = (await (await owner.context.request.get(at)).json()) as {
      readonly data: Changed
    }
    return answer.data.operations.length
  }
  const file = await takenOut(page)
  const compare = async (chosen: ChosenFile): Promise<void> => {
    await dialog.locator('input[type="file"]').setInputFiles(chosen)
    await expect(title('Hangi sütun nereye yazılsın?')).toBeFocused()
    await button(dialog, 'Karşılaştır').press('Enter')
    await expect(title('Karşılaştırma')).toBeFocused()
  }

  await test.step('the full VT result is asked for, and nothing else of the row', async () => {
    await button(page, 'Excel yükle').click()
    await compare(
      await file.with((rows, at) => {
        put(rows, rowOf(rows, at, 'ISO-01001', 'W01'), at('vt_result'), 'Rejected')
        return rows
      }),
    )
    await expect(dialog).toContainText('1 satırda 1 hücre değiştirilmiş; 9 kayda dokunulmamış.')
    await expect(dialog).toContainText('Ana firmanın onayına gidecek (1 değer)')
    const before = await history(all.weld(0))
    await page.screenshot({ path: test.info().outputPath('11-taseron-onaya.png') })
    await button(dialog, '1 değeri onaya gönder').click()
    await expect(dialog).toContainText('1 değer ana firmanın onayını bekliyor.')
    expect(await history(all.weld(0))).toBe(before)
    await button(dialog, 'Tabloya dön').click()
    await expect(dialog).toHaveCount(0)
  })
  await test.step('with the old result in the same file it takes its own question back, and sees so first', async () => {
    await button(page, 'Excel yükle').click()
    await compare(await file.with((rows) => rows))
    await expect(dialog).toContainText('Geri çekilecek öneriler (1)')
    await expect(dialog).not.toContainText('Ana firmanın onayına gidecek')
    await page.screenshot({ path: test.info().outputPath('13-oneri-geri-cekilir.png') })
    const before = await history(all.weld(0))
    await button(dialog, '1 öneriyi geri çek').click()
    await expect(dialog).toContainText('1 bekleyen öneri geri çekildi.')
    expect(await history(all.weld(0))).toBe(before)
    await button(dialog, 'Tabloya dön').click()
    await expect(dialog).toHaveCount(0)
    // Nothing waits by now: the file is as it was taken out.
    await button(page, 'Excel yükle').click()
    await compare(await file.with((rows) => rows))
    await expect(dialog).not.toContainText('Geri çekilecek öneriler')
    await button(dialog, 'Geri dön').click()
    await button(dialog, 'Vazgeç').click()
    await expect(dialog).toHaveCount(0)
  })
  await test.step('the full VT result deleted in the file is asked for as well, and stands until the yes', async () => {
    await button(page, 'Excel yükle').click()
    await compare(
      await file.with((rows, at) => {
        put(rows, rowOf(rows, at, 'ISO-01001', 'W01'), at('vt_result'), null)
        return rows
      }),
    )
    const cleared = dialog.getByRole('region', { name: 'Sildiğiniz değerler (1)' }).first()
    await expect(cleared).toContainText('Silinmesi ana firmanın onayına gider.')
    await expect(button(dialog, '0 kaydı yaz')).toBeDisabled()
    const box = cleared.getByRole('checkbox', { name: /değeri sil$/u })
    await box.click()
    await expect(box).toBeChecked()
    await cleared.scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('19-taseron-siler.png') })
    const before = await history(all.weld(0))
    await button(dialog, '1 değeri onaya gönder').click()
    await expect(dialog).toContainText('1 değer ana firmanın onayını bekliyor.')
    await expect(dialog).not.toContainText('değer silindi')
    expect(await history(all.weld(0))).toBe(before)
    await button(dialog, 'Tabloya dön').click()
    await expect(dialog).toHaveCount(0)
    // The value is in the file again: the question is taken back.
    await button(page, 'Excel yükle').click()
    await compare(await file.with((rows) => rows))
    await expect(dialog).toContainText('Geri çekilecek öneriler (1)')
    await button(dialog, '1 öneriyi geri çek').click()
    await expect(dialog).toContainText('1 bekleyen öneri geri çekildi.')
    await button(dialog, 'Tabloya dön').click()
    await expect(dialog).toHaveCount(0)
  })

  const heats = (...welds: readonly string[]): Promise<ChosenFile> =>
    file.with((rows, at) => {
      for (const no of welds)
        put(rows, rowOf(rows, at, 'ISO-01001', no), at('side_1.heat_no'), `H-7${no}`)
      return rows
    })
  let changed = await heats('W03', 'W04')
  /**
   * The connection is gone while it is written: before anything is, after the first of two parts, or after all of it, and
   * then only the answer is lost.
   */
  const cutOff = async (after: 'nothing' | 'half' | 'all'): Promise<void> => {
    let [isSplit, isWritten] = [after !== 'half', after === 'nothing']
    await page.route(/\/chunks\/\d+$/u, async (route) => {
      if (!isSplit) {
        isSplit = true
        sub.expectRefusal('413 POST /api/projects/:id/imports/:id/chunks/1')
        const error = { code: 'payload_too_large', message: '' }
        await route.fulfill({ status: 413, json: { success: false, data: null, error } })
        return
      }
      if (isWritten) {
        await route.abort()
        return
      }
      isWritten = true
      if (after === 'half') {
        await route.continue()
        return
      }
      await route.fetch()
      await route.abort()
    })
    await button(page, 'Excel yükle').click()
    await compare(changed)
    await button(dialog, '2 kaydı yaz').click()
    await expect(title('Yükleme yarım kaldı')).toBeVisible({ timeout: 30_000 })
    await page.unroute(/\/chunks\/\d+$/u)
  }
  await test.step('cut off and left as it is, nothing is there', async () => {
    const before = await history(all.weld(2))
    await cutOff('nothing')
    await button(dialog, 'Böyle bırak').click()
    await expect(title('Yükleme böyle bırakıldı')).toBeVisible()
    await button(dialog, 'Tabloya dön').click()
    expect(await history(all.weld(2))).toBe(before)
  })
  await test.step('cut off and taken up with the same file from the list, the rest of it is written', async () => {
    const before = [await history(all.weld(2)), await history(all.weld(3))]
    await cutOff('half')
    await expect(dialog).toContainText('Yükleme yarım kaldı: 1 / 2.')
    // As the server says it once it has waited for the next part long enough.
    const asked = /\/(operations|imports\/[0-9a-f-]+)(\?.*)?$/u
    await page.route(asked, async (route) => {
      if (route.request().resourceType() === 'document') {
        await route.continue()
        return
      }
      const answer = await route.fetch()
      const body = (await answer.text()).replaceAll('"isStale":false', '"isStale":true')
      await route.fulfill({ response: answer, body })
    })
    await page.goto(`/projects/${project.projectId}/operations`)
    await button(page, 'Sürdür').first().click()
    await compare(changed)
    await expect(dialog).toContainText('2 satırda 2 hücre değiştirilmiş; 8 kayda dokunulmamış.')
    await page.screenshot({ path: test.info().outputPath('12-surdurulen.png') })
    // What was written is the same by now; of the rest nothing is ticked that the person has not looked at.
    await expect(button(dialog, 'Yüklemeyi bitir')).toBeVisible()
    await dialog.getByRole('checkbox', { name: 'Hepsini işaretle' }).first().click()
    await button(dialog, '1 kaydı yaz').click()
    await expect(title('Yükleme bitti')).toBeVisible()
    expect([await history(all.weld(2)), await history(all.weld(3))]).toEqual(
      before.map((count) => count + 1),
    )
    await page.unroute(asked)
    await page.goto(address)
    await expect(table(page)).toBeVisible()
  })
  await test.step('where only the answer was lost, going on writes nothing twice', async () => {
    const before = await history(all.weld(4))
    changed = await heats('W05', 'W06')
    await cutOff('all')
    await button(dialog, 'Sürdür').click()
    await expect(title('Yükleme bitti')).toBeVisible()
    expect(await history(all.weld(4))).toBe(before + 1)
  })
})

test('the same file comes back again and again: a value that is put back is shown, and a copy is asked about once', async ({
  visitor,
  installation,
}) => {
  const it = await log(visitor, installation)
  const { page, dialog, title, write, weld } = it
  const file = await takenOut(page)
  let [inches, hasCopy, copied] = [3, false, 5]
  /** The one file, as the person has it by now. */
  const sent = (): Promise<ChosenFile> =>
    file.with((rows, at) => {
      const own = rowOf(rows, at, 'ISO-01001', 'W04')
      put(rows, own, at('size_inch'), inches)
      if (!hasCopy) return rows
      const copy = [...(rows[rowOf(rows, at, 'ISO-01001', 'W07')] ?? [])]
      copy[at('weld_no')] = 'W77'
      copy[at('size_inch')] = copied
      return [...rows, copy]
    })
  const stands = async (): Promise<string> => JSON.stringify(await it.standing(weld(3)))
  const before = size(3)
  const written = async (said: string): Promise<void> => {
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await expect(dialog).toContainText(said)
    await button(dialog, 'Tabloya dön').click()
  }

  await test.step('the value is changed and uploaded', async () => {
    await it.choose(await sent())
    await expect(write).toHaveText('1 kaydı yaz')
    await written('1 kayıt değişti')
    expect(await stands()).toContain('"size_inch":3')
  })
  await test.step('the old value in the same file is a difference, and not ticked', async () => {
    inches = before
    await it.choose(await sent())
    await expect(dialog).toContainText(
      'Bu dosyayla daha önce değiştirilmiş; dosyada eski değer duruyor.',
    )
    await expect(write).toBeDisabled()
    await it.shots('14-dosyada-eski-deger')
    await dialog.getByRole('checkbox').last().click()
    await expect(write).toHaveText('1 kaydı yaz')
    await written('1 kayıt değişti')
    expect(await stands()).toContain(`"size_inch":${String(before)}`)
  })
  await test.step('another value goes on as if the file had been taken out now', async () => {
    inches = 9
    hasCopy = true
    await it.choose(await sent())
    await button(dialog, 'Hepsini yeni kayıt olarak aç').click()
    await expect(write).toHaveText('2 kaydı yaz')
    await written('1 kayıt eklendi')
    await expect(status(page)).toContainText('21 kayıt')
  })
  await test.step('the copied row is its own record by now, and nothing is asked', async () => {
    await it.choose(await sent())
    await expect(dialog).not.toContainText('Kopyalanmış')
    await expect(write).toBeDisabled()
    await button(dialog, 'Geri dön').click()
    await button(dialog, 'Vazgeç').click()
    copied = 7
    await it.choose(await sent())
    await expect(dialog).not.toContainText('Kopyalanmış')
    await expect(write).toHaveText('1 kaydı yaz')
    await it.shots('15-kopyanin-ikinci-yuklemesi')
    await written('1 kayıt değişti')
    await expect(status(page)).toContainText('21 kayıt')
  })
})

test('a value deleted in the file goes only when it is ticked, and comes back with the undoing', async ({
  visitor,
  installation,
}) => {
  const it = await log(visitor, installation)
  const { page, dialog, title, write, weld } = it
  const file = await takenOut(page)
  const inches = async (n: number): Promise<unknown> =>
    /"size_inch":(\d+)/u.exec(JSON.stringify(await it.standing(weld(n))))?.[1]
  const sizes = (): Promise<readonly unknown[]> => Promise.all([0, 1, 2].map(inches))
  const all = [0, 1, 2].map((n) => String(size(n)))
  /** Three sizes and a type, which no weld is without, are deleted; one size is another. */
  const sent = (): Promise<ChosenFile> =>
    file.with((rows, at) => {
      for (const no of ['W01', 'W02', 'W03'])
        put(rows, rowOf(rows, at, 'ISO-01001', no), at('size_inch'), null)
      put(rows, rowOf(rows, at, 'ISO-01001', 'W04'), at('weld_type'), null)
      put(rows, rowOf(rows, at, 'ISO-01001', 'W05'), at('size_inch'), 17)
      return rows
    })
  const cleared = dialog.getByRole('region', { name: 'Sildiğiniz değerler (3)' }).first()

  await test.step('nothing is ticked, and what is not ticked stays whatever else is written', async () => {
    await it.choose(await sent())
    await expect(cleared.getByRole('checkbox', { checked: true })).toHaveCount(0)
    await expect(cleared.getByRole('row').filter({ hasText: 'W02' })).toContainText(
      `${String(size(1))} in`,
    )
    await expect(dialog).toContainText('Sildiniz; bu alan boş olamaz, programda kalır.')
    await expect(dialog).not.toContainText('Boş hücre hiçbir değeri silmez.')
    await cleared.scrollIntoViewIfNeeded()
    await it.shots('16-silinen-degerler')
    await expect(write).toHaveText('1 kaydı yaz')
    await write.click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await expect(dialog).not.toContainText('değer silindi')
    expect(await sizes()).toEqual(all)
    await button(dialog, 'Tabloya dön').click()
  })
  await test.step('one is ticked: it goes alone, and the undoing brings it back', async () => {
    await it.choose(await sent())
    const box = cleared.getByRole('row').filter({ hasText: 'W02' }).getByRole('checkbox')
    await box.click()
    await expect(box).toBeChecked()
    await button(dialog, '1 kaydı yaz, 1 değeri sil').click()
    await expect(title('Yükleme bitti')).toBeFocused()
    await expect(dialog).toContainText('1 değer silindi.')
    await it.shots('17-silindi')
    expect(await sizes()).toEqual([all[0], undefined, all[2]])
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(title('Yükleme geri alınsın mı?')).toBeFocused()
    await button(dialog, 'Yüklemeyi geri al').click()
    await expect(title('Yükleme geri alındı')).toBeFocused()
    expect(await sizes()).toEqual(all)
    await button(dialog, 'Tabloya dön').click()
  })
  await test.step('a column without any value left is warned of; one box ticks all of it', async () => {
    await it.choose(
      await file.with((rows, at) => rows.map((row) => row.with(at('size_inch'), null))),
    )
    await expect(dialog).toContainText(/sütununun bütün değerleri dosyada silinmiş/u)
    const column = dialog.getByRole('region', { name: 'Sildiğiniz değerler (20)' }).first()
    const every = column.getByRole('checkbox', { name: 'Hepsini işaretle' })
    await every.click()
    await expect(every).toBeChecked()
    await expect(button(dialog, '20 kaydı yaz, 20 değeri sil')).toBeEnabled()
    await column.scrollIntoViewIfNeeded()
    await it.shots('18-butun-sutun')
    await every.click()
    await expect(every).not.toBeChecked()
    await expect(write).toBeDisabled()
    await leave(it)
    expect(await sizes()).toEqual(all)
  })
})
