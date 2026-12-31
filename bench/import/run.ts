/**
 * How long a part of an upload and of its undoing takes, and so keeps the turn of the project (decision 0034 §2, X8 and
 * X9: under five seconds), against a database of its own that it makes and drops:
 *
 *   node bench/import/run.ts            12,000 records
 *   node bench/import/run.ts 70000      about as many as the largest upload in one project has
 *
 * Records of 45 values, 400 in a part, one part after the other. The first tenth of the records was there before and is
 * changed, the others are opened. In the end what was there before must be there as it was. Prints a table and ends with 1
 * when a line is over its limit. Run it while nothing else uses the machine. Not part of CI.
 */
import {
  fresh,
  IMPORT_DEFINITION,
  next,
  uploadsOf,
} from '../../libs/engine/tests/db/import-world.ts'
import { openWriteDatabase } from '../../libs/engine/tests/db/write-world.ts'
import { f } from '../../libs/engine/tests/records/made-up.ts'
import { change } from '../../libs/engine/tests/support.ts'

const LIMIT_MS = 5000
const PART = 400
const WIDE = Array.from({ length: 40 }, (_v, i) => `column_${String(i)}`)
const records = Number(process.argv[2] ?? 12_000)
if (!Number.isInteger(records) || records < PART) throw new Error('how many records, 400 at least')

const definition = change(
  IMPORT_DEFINITION,
  ...WIDE.map((name) => ({ at: ['record_types', 'crate', 'fields', name], set: f('text') })),
)
const valuesOf = (row: number, word: string): object =>
  Object.fromEntries(WIDE.map((name, i) => [name, `${word} ${String(row)} ${String(i)}`]))

const lines: { name: string; ms: number; worst: number; total: number }[] = []
const timed = async (name: string, runs: number, work: (i: number) => Promise<void>): Promise<void> => {
  const times: number[] = []
  for (let i = 0; i < runs; i += 1) {
    const from = performance.now()
    await work(i)
    times.push(performance.now() - from)
  }
  const sorted = times.toSorted((a, b) => a - b)
  lines.push({
    ...{ name, ms: sorted[Math.floor(sorted.length / 2)] ?? 0, worst: sorted.at(-1) ?? 0 },
    total: times.reduce((sum, ms) => sum + ms, 0),
  })
}

const db = await openWriteDatabase(definition)
try {
  const at = await db.project()
  const boss = await db.person(at, ['loader'])
  const up = uploadsOf(db, at)
  const parts = Math.ceil(records / PART)
  const oldParts = Math.max(1, Math.floor(parts / 10))
  const old = Array.from({ length: oldParts }, (_v, part) =>
    Array.from({ length: PART }, (_w, i) =>
      fresh(part * PART + i + 1, { owner: at.us, ...valuesOf(i, 'before') }),
    ),
  )
  const first = await up.open(boss)
  for (const [i, rows] of old.entries()) await up.send(boss, first, i + 1, rows)
  const digest = async (): Promise<string> => {
    const { rows } = await db.owner.query<{ of: string }>(
      `select md5(string_agg(id::text || data::text, '' order by id)) as of from record
        where project_id = $1 and deleted_at is null`,
      [at.projectId],
    )
    return rows[0]?.of ?? ''
  }
  const before = await digest()
  await db.owner.query('analyze')

  const run = await up.open(boss)
  await timed('a part is written', parts, async (part) => {
    const rows =
      old[part]?.map(({ id, row }) => next(id, 1, valuesOf(row, 'after'), row)) ??
      Array.from({ length: PART }, (_w, i) =>
        fresh(part * PART + i + 1, { owner: at.us, ...valuesOf(i, 'new') }),
      )
    const sent = await up.send(boss, run, part + 1, rows, { last: part + 1 === parts })
    if (sent.outcome !== 'written' || sent.response.written.length !== PART)
      throw new Error(`not written: ${sent.outcome}`)
  })
  let from: number | null = null
  await timed('the rights to three parts are asked', Math.floor(parts / 3), async () => {
    const checked = await up.check(boss, run, from)
    if (checked.outcome !== 'checked' || !checked.response.ok) throw new Error('not checked')
    from = checked.response.next
  })
  await timed('a part is undone', parts, async (i) => {
    const undone = await up.undo(boss, run, parts - i)
    if (undone.outcome !== 'undone' || undone.response.reverted !== PART)
      throw new Error(`not undone: ${undone.outcome}`)
  })
  if ((await digest()) !== before) throw new Error('what was there before is not as it was')
} finally {
  await db.close()
}
console.log(`${String(records)} records, ${String(PART)} in a part`)
console.table(
  lines.map(({ name, ms, worst, total }) => ({
    ...{ name, 'median ms': Math.round(ms), 'worst ms': Math.round(worst) },
    ...{ 'total s': Math.round(total / 100) / 10, 'limit ms': LIMIT_MS },
  })),
)
if (lines.some(({ worst }) => worst > LIMIT_MS)) process.exitCode = 1
