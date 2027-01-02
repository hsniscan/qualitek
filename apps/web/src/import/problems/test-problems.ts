import type { CompareAnswer } from '../../api/imports-schema.ts'
import type { OpenWorkbook } from '../read/client.ts'
import type { SheetRow } from '../read/contract.ts'
import { Workbook } from '../read/workbook.ts'
import type { MappingView } from '../sheet-work.ts'
import { SheetWork, type WorkSetup } from '../sheet-work.ts'
import { SETUP } from '../test-import.ts'

// For the tests of the file of what is not written: files are read by the reader itself. No program code uses it.

export const openHere = async (file: Blob): Promise<OpenWorkbook> => {
  const book = await Workbook.open(file)
  return {
    sheets: book.sheets,
    read: (sheet, onRows, options) => book.read(sheet, onRows, options),
    close: () => undefined,
  }
}

export async function rowsOf(file: Blob): Promise<readonly SheetRow[]> {
  const rows: SheetRow[] = []
  await (
    await openHere(file)
  ).read(0, (more) => {
    rows.push(...more)
  })
  return rows
}

export async function workOn(
  file: Blob,
  setup: WorkSetup = SETUP,
): Promise<{ readonly work: SheetWork; readonly mapping: MappingView }> {
  const work = new SheetWork(openHere)
  await work.openFile(file, setup)
  return { work, mapping: await work.readSheet(0) }
}

interface Asked {
  readonly row: number
  readonly cells: Readonly<Record<string, { readonly ref?: string; readonly value?: unknown }>>
}
/** Every row that is asked about is new, but for what `more` says of it. Returns what was asked. */
export function compareAll(
  work: SheetWork,
  more: (asked: Asked) => Partial<CompareAnswer> = () => ({}),
): readonly Asked[] {
  const all: Asked[] = []
  work.startCompare()
  for (let next = work.nextCompare(null, 400); next !== null; next = work.nextCompare(null, 400)) {
    const { rows } = JSON.parse(next.text) as { rows: Asked[] }
    all.push(...rows)
    const base = { links: {}, texts: {}, many: [], kept: [], doubts: [], is: 'new', similar: [] }
    // As the server: what comes as a text may be kept as one.
    const textsOf = (cells: object): object =>
      Object.fromEntries(
        Object.entries(cells as Record<string, { readonly text?: string }>).flatMap(
          ([path, { text }]) => (text === undefined ? [] : [[path, text]]),
        ),
      )
    work.compared(
      rows.map(
        (one) =>
          ({ ...base, texts: textsOf(one.cells), row: one.row, ...more(one) }) as CompareAnswer,
      ),
    )
  }
  work.settle()
  return all
}

/** With the code of each reason as its words. */
export function fileOf(work: SheetWork): Blob {
  const { refused, left } = work.problemReasons()
  return work.problemFile(
    new Map([
      ...[...refused].map(([name, { code }]) => [name, `row: ${code}`] as const),
      ...[...left].map(([name, { code, path }]) => [name, `${path}: ${code}`] as const),
    ]),
  )
}
