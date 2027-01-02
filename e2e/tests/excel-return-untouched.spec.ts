import type { Locator } from '@playwright/test'
import { expect, test } from '../src/fixtures.ts'
import { takenOut } from '../src/own-file.ts'
import { person } from '../src/people.ts'
import { accept, addParty, invite, openProject, register } from '../src/requests.ts'
import { button } from '../src/screens.ts'
import { WIDE } from '../src/table-design.ts'
import { table } from '../src/weld-cells.ts'
import { weldLog } from '../src/weld-log.ts'

// The file of "Excel'e aktar" that comes back as it was (decision 0035 §5). Beside excel-return.spec.ts, whose
// installation has as many people as one may register.

test.use({ installationName: 'excel-return-untouched' })

const WELDS = 20
interface Changed {
  readonly operations: readonly unknown[]
}

test('a file nobody has touched writes nothing, whoever takes it out and whatever stands in it', async ({
  visitor,
  installation,
}) => {
  test.setTimeout(120_000)
  const owner = await visitor(WIDE)
  await register(owner, person('Ece Örnek'))
  const project = await openProject(owner, { account: 'Örnek Montaj', project: 'Deneme Sahası' })
  const { projectId } = project
  const companies = [
    { id: await addParty(owner, project, 'Taşeron A', 'subcontractor'), welder: 'A/014' },
    { id: await addParty(owner, project, 'Taşeron B', 'subcontractor'), welder: 'K-021' },
  ]
  const plain = weldLog({ projectId, companies, welds: WELDS })
  const isWeld = ({ type }: { readonly type: string }): boolean => type === 'weld'
  const ids = plain.records.filter(isWeld).map(({ id }) => id)
  const TYPES = ['bw', 'sw', 'let']
  /** The places of the welders in a weld: the first is empty and the second not, one is empty between two, or all are. */
  const PLACES = [[1], [0, 2], [], [0]]
  await installation.addRecords({
    ...plain,
    records: plain.records.map((one) => {
      const n = ids.indexOf(one.id)
      if (n === -1) return one
      const data = {
        ...{ ...one.data, size_inch: n % 2 === 0 ? 0.75 : 1.25, thickness_mm: 0.1 + 0.2 },
        ...{ weld_type: TYPES[n % 3], location: n % 2 === 0 ? 'shop' : 'field' },
        ...{ vt_date: '2026-12-28', sides: { side_1: { heat_no: '007' } } },
      }
      return { ...one, data }
    }),
    links: plain.links.flatMap((one) =>
      one.field === 'welders'
        ? (PLACES[ids.indexOf(one.from) % 4] ?? []).map((place) => ({ ...one, place }))
        : [one],
    ),
  })
  const sub = await visitor(WIDE)
  const who = person('Can Deneme')
  await register(sub, who)
  const choice = { partyId: companies[0]?.id ?? '', roleKeys: ['subcon_quality'] }
  await accept(sub, await invite(owner, project, who.email, choice))

  /** All that was ever written in the project. */
  const written = async (): Promise<readonly number[]> => {
    const { origin } = new URL(owner.page.url())
    const count = async (path: string): Promise<number> => {
      const at = `${origin}/api/projects/${projectId}${path}`
      const answer = await owner.context.request.get(at)
      expect(answer.ok()).toBe(true)
      const { data } = (await answer.json()) as { readonly data: Changed }
      return data.operations.length
    }
    const counts = [await count('/operations')]
    for (const { type, id } of plain.records)
      counts.push(await count(`/records/${type}/${id}/history`))
    return counts
  }
  for (const [one, records] of [
    [owner, 20],
    [sub, 10],
  ] as const)
    await test.step(`${String(records)} records`, async () => {
      const { page } = one
      one.mayBeBusy()
      await page.goto(`/projects/${projectId}/m/weld_log`)
      await expect(table(page)).toBeVisible()
      const file = await takenOut(page)
      const before = await written()
      const untouched = await file.with((rows, at) => {
        expect(rows).toHaveLength(records)
        const first = rows.find(
          (row) => row[at('iso')] === 'ISO-01001' && row[at('weld_no')] === 'W01',
        )
        const inFile = (path: string): unknown => first?.[at(path)]
        expect(['welders[0]', 'welders[1]', 'size_inch', 'side_1.heat_no'].map(inFile)).toEqual([
          ...[null, 'A/014', 0.75, '007'],
        ])
        for (const path of ['weld_date', 'vt_date', 'weld_type', 'location'])
          expect(inFile(path), path).not.toBeNull()
        return rows
      })
      const dialog = page.locator('dialog.import-dialog')
      const title = (name: string): Locator => dialog.getByRole('heading', { level: 2, name })
      await button(page, 'Excel yükle').click()
      await dialog.locator('input[type="file"]').setInputFiles(untouched)
      await expect(title('Hangi sütun nereye yazılsın?')).toBeFocused()
      await button(dialog, 'Karşılaştır').press('Enter')
      await expect(title('Karşılaştırma')).toBeFocused()
      await expect(dialog).toContainText(
        `Hiçbir hücre değiştirilmemiş; ${String(records)} kayda dokunulmamış.`,
      )
      await expect(button(dialog, '0 kaydı yaz')).toBeDisabled()
      expect(await written()).toEqual(before)
    })
})
