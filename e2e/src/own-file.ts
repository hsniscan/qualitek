import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { readBack } from '../../apps/web/src/export/test-export.ts'
import type { CellValue } from '../../apps/web/src/import/read/contract.ts'
import { writeXlsx } from '../../apps/web/src/import/problems/xlsx-writer.ts'
import { button } from './screens.ts'

// The file the table was taken out as, changed the way a person changes it in Excel: the hidden row and the hidden column
// stay, and go with their rows.

export type Row = CellValue[]
export interface ChosenFile {
  readonly name: string
  readonly mimeType: string
  readonly buffer: Buffer
}
export interface OwnFile {
  /** `at` tells in which place of a row the field stands. */
  readonly with: (
    change: (rows: Row[], at: (path: string) => number, paths: readonly string[]) => Row[],
  ) => Promise<ChosenFile>
}

/** Takes the whole table out, on the screen. */
export async function takenOut(page: Page): Promise<OwnFile> {
  await button(page, 'Excel’e aktar').click()
  const dialog = page.getByRole('dialog', { name: 'Excel’e aktar' })
  await dialog.getByRole('radio', { name: /^Tablonun bütün sütunları/u }).check()
  const coming = page.waitForEvent('download')
  await button(dialog, 'Aktar').click()
  const path = await (await coming).path()
  await button(dialog, 'Kapat').click()
  const { rows } = await readBack(new Blob([new Uint8Array(await readFile(path))]))
  const width = rows.reduce((most, { cells }) => Math.max(most, cells.length), 0)
  const all = rows.map(({ cells }): Row =>
    Array.from({ length: width }, (_, i) => cells[i] ?? null),
  )
  const at = (path: string): number => {
    const place = all[0]?.indexOf(`qk:${path}`) ?? -1
    if (place === -1) throw new Error(`no column of ${path}: ${JSON.stringify(all[0])}`)
    return place
  }
  return {
    with: async (change) => {
      const changed = change(
        all.slice(3).map((row) => [...row]),
        at,
        (all[0] ?? []).map(String),
      )
      const file = writeXlsx({
        ...{ name: 'Weld log', wide: 1 },
        rows: [...all.slice(0, 3), ...changed].map((cells) => ({ cells })),
      })
      return {
        name: 'ornek-aktarilan.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: Buffer.from(await file.arrayBuffer()),
      }
    },
  }
}
