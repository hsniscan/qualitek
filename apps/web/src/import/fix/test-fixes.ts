import type { TableColumn } from '../../api/views-client.ts'
import type { CellValue } from '../read/contract.ts'
import { SheetWork, type WorkSetup } from '../sheet-work.ts'
import { bookOf, COLUMNS, ENTRY, FILE, SETUP, STANDING } from '../test-import.ts'
import type { FixesView, FixView } from './fix-work.ts'

// A made-up list of trees with values in wrong columns, for the tests of the proposals. No program code uses it.

const column = (path: string, name: string, more: Partial<TableColumn>): TableColumn => ({
  ...{ path, label: { tr: name, en: name }, name: { tr: name, en: name } },
  ...{ type: 'text', write: { field: path, required: false } },
  ...more,
})
const own = (...paths: readonly string[]): readonly TableColumn[] =>
  COLUMNS.filter(({ path }) => paths.includes(path))
/** Two columns of days, one of a list, two links, and some that take any text or number. */
export const WIDE: WorkSetup = {
  ...SETUP,
  entry: ENTRY,
  table: {
    ...SETUP.table,
    columns: [
      ...own('forest', 'tree', 'planted'),
      column('felled', 'Felled', { type: 'date' }),
      ...own('keepers[0]', 'kind', 'height', 'owner'),
      column('seed', 'Seed', {
        ...{ type: 'link', write: { field: 'seed', required: false, link: true } },
      }),
      column('note', 'Note', {}),
    ],
  },
}
export const LENT: WorkSetup = {
  ...WIDE,
  entry: { ...ENTRY, standIn: STANDING.entry.standIn },
  table: {
    ...WIDE.table,
    columns: [
      ...WIDE.table.columns,
      column('region', 'Region', {
        ...{ type: 'link', write: { field: 'region', required: false, link: true } },
      }),
    ],
  },
}
export type Cells = readonly CellValue[]
export const HEAD: Cells = [
  ...['Forest', 'Tree no', 'Planted', 'Felled', 'Keeper 1', 'Kind', 'Height', 'Owner', 'Seed'],
  'Note',
]
export const DAY = { date: '2026-05-12' } as const
export const LATER = { date: '2026-06-20' } as const
/** The cells after the number: planted, felled, keeper, kind, height, owner, seed, note. */
export const rowsOf = (...all: readonly Cells[]): readonly Cells[] => [
  HEAD,
  ...all.map((row, at): Cells => ['F-1', `T${String(at + 1)}`, ...row]),
]
export const GOOD: Cells = [DAY, LATER, 'Ann', 'Oak', 3, 'North Co', 'S-7', 'x']
/** Enough of them that no column is mostly wrong. */
export const good = (count: number): readonly Cells[] => Array.from({ length: count }, () => GOOD)

const NUMBERS: Readonly<Record<string, readonly string[]>> = {
  'keepers[0]': ['ann', 'K-14', 'both'],
  seed: ['s-7', 'both', 'two'],
}
/** Every text the server is asked about; `two` is the number of several records. */
export function tellAll(work: SheetWork): readonly string[] {
  const asked: string[] = []
  for (let next = work.nextFixTexts(); next !== null; next = work.nextFixTexts()) {
    const { path, texts } = next
    asked.push(...texts.map((text) => `${path} ${text}`))
    const known = NUMBERS[path]?.map((one) => one.toLowerCase()) ?? []
    work.fixTextsTold(
      path,
      texts,
      texts.map((text) =>
        text === 'two'
          ? { many: true }
          : known.includes(text.toLowerCase())
            ? { id: text }
            : { missing: true },
      ),
    )
  }
  return asked
}
export async function workWith(rows: readonly Cells[], setup = WIDE): Promise<SheetWork> {
  const work = new SheetWork(bookOf(rows))
  await work.openFile(FILE, setup)
  await work.readSheet(0)
  return work
}
export async function fixesIn(
  rows: readonly Cells[],
  setup = WIDE,
): Promise<{ readonly work: SheetWork; readonly fixes: FixesView }> {
  const work = await workWith(rows, setup)
  tellAll(work)
  return { work, fixes: work.findFixes() }
}
export const inShort = ({ moves, from, choices, count }: FixView): string => {
  const moved = moves.map((one) => `${one.from}>${one.to}`).join(' ')
  const asked = from === null ? '' : `${from}>${(choices ?? []).join('|')}?`
  return `${moved}${asked} ${String(count)}`
}
/** By the row of Excel, what is sent of each cell. */
export function sentBy(work: SheetWork): ReadonlyMap<number, Readonly<Record<string, unknown>>> {
  work.startCompare()
  const sent = new Map<number, Readonly<Record<string, unknown>>>()
  const { text = '{"rows":[]}' } = work.nextCompare(null, 400) ?? {}
  const { rows } = JSON.parse(text) as {
    rows: { row: number; cells: Record<string, { ref?: string; value?: unknown; text?: string }> }[]
  }
  for (const { row, cells } of rows)
    sent.set(
      row,
      Object.fromEntries(
        Object.entries(cells).map(([path, { ref, value, text: red }]) => [
          path,
          ref ?? value ?? `red ${red ?? ''}`,
        ]),
      ),
    )
  return sent
}
