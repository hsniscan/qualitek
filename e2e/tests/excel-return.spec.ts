import type { Locator, Page } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import type { Installation } from '../src/installation.ts'
import { takenOut, type ChosenFile, type OwnFile, type Row } from '../src/own-file.ts'
import { person } from '../src/people.ts'
import { addParty, changeRecord, openProject, register, type Project } from '../src/requests.ts'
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
  readonly choose: (file: ChosenFile) => Promise<void>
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
    ...{ owner, page, project, dialog, title, read },
    write: dialog.getByRole('button', { name: /kaydı yaz$/u }),
    weld: (n) => welds[n]?.id ?? '',
    idOf: (type, key) => made.records.find((one) => one.type === type && one.key === key)?.id ?? '',
    standing: async (id) => (await read(`/records/weld/${id}`)) as Record<string, unknown>,
    operations: async () =>
      ((await read('/operations')) as { readonly operations: readonly unknown[] }).operations
        .length,
    history: async (id) => ((await read(`/records/weld/${id}/history`)) as Changed).operations,
    choose: async (file) => {
      await button(page, 'Excel yükle').click()
      await dialog.locator('input[type="file"]').setInputFiles(file)
      await expect(title('Hangi sütun nereye yazılsın?')).toBeFocused()
      await button(dialog, 'Karşılaştır').press('Enter')
      await expect(title('Karşılaştırma')).toBeFocused()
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
    await button(moved, 'Hepsinin numarası değişti').click()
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
