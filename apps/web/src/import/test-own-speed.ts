import type { CompareAnswer } from '../api/imports-schema.ts'
import { openHere } from './problems/test-problems.ts'
import { SheetWork } from './sheet-work.ts'
import { SETUP } from './test-import.ts'
import { edited, openedMarks } from './test-own.ts'

// How long a file of the table itself takes that comes back with a few cells touched, as the Worker reads it, without
// the network: `node src/import/test-own-speed.ts [rows] [touched] [columns]`. No program code uses it.

const [count = 30_000, touched = 50, wide = 60] = process.argv.slice(2).map(Number)
const since = (start: number): string => `${((performance.now() - start) / 1000).toFixed(2)} s`
const { table } = SETUP
const more = Array.from({ length: Math.max(0, wide - table.columns.length) }, (_, i) => {
  const [path, label] = [`more_${String(i)}`, { tr: `Sütun ${String(i)}`, en: `More ${String(i)}` }]
  const write = { field: path, required: false }
  return { path, label, name: label, type: 'text' as const, write }
})
const setup = {
  ...SETUP,
  projectId: 'p1',
  table: { ...table, columns: [...table.columns, ...more] },
}
const paths = setup.table.columns.map(({ path }) => path)
const said: Record<string, string | number> = {
  rows: count,
  touched,
  'columns of it': paths.length,
}
const height = paths.indexOf('height') + 1
const file = await edited(
  count,
  (rows) =>
    rows.map((row, i) => (i % Math.floor(count / touched) === 0 ? row.with(height, -1) : row)),
  { setup },
)
said['file'] = `${(file.size / 2 ** 20).toFixed(1)} MB`

const begun = performance.now()
const work = new SheetWork(openHere)
await work.openFile(file, setup)
await work.readSheet(0)
said['read'] = since(begun)
let start = performance.now()
let [requests, longest] = [0, 0]
for (let next = work.nextMarks(); next !== null; next = work.nextMarks()) {
  const opened = openedMarks(next, { paths })
  const one = performance.now()
  work.marksTold(opened)
  longest = Math.max(longest, performance.now() - one)
  requests += 1
}
said['marks'] =
  `${since(start)}, ${String(requests)} requests, the longest part ${longest.toFixed(0)} ms`
start = performance.now()
await work.recognise([])
said['places'] = since(start)
start = performance.now()
work.startCompare()
let asked = 0
for (let next = work.nextCompare(null, 400); next !== null; next = work.nextCompare(null, 400)) {
  const { rows } = JSON.parse(next.text) as { rows: { row: number }[] }
  asked += rows.length
  work.compared(
    rows.map(({ row }): CompareAnswer => ({
      ...{ row, is: 'differs', id: String(row), version: 1, key: String(row), party: null },
      ...{ links: {}, texts: {}, many: [], kept: [], doubts: [], formerKey: null, locked: [] },
      cells: [
        {
          ...{ path: 'height', now: { value: row }, next: { value: -1 }, wasEmpty: false },
          ...{ changedSince: false, approval: null },
        },
      ],
    })),
  )
}
const { own, toWrite } = work.settle()
said['compared'] = since(start)
said['in all'] = since(begun)
if (asked !== touched || toWrite !== touched || own?.untouched !== count - touched)
  throw new Error(JSON.stringify({ asked, toWrite, own }))
process.stdout.write(`${JSON.stringify(said, null, 2)}\n`)
