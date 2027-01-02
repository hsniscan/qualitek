/**
 * The speed test of the record functions (decision 0019 §8, "Hız ölçütleri"), against a database of its own that it
 * makes and drops:
 *
 *   node bench/records/run.ts        about two minutes
 *
 * With `--numbers` it only looks numbers up (numbers.ts), with `--history` it only reads the history of a record
 * (history.ts), with `--undo` one cell is undone, alone and while others write many records (undo.ts), with `--near` a
 * number that is not there is compared with 100,000 others, on data of its own (near.ts; half a minute), and only with
 * `--fills` the welds are counted that the rules would change (fills.ts; a minute and a half). With `--columns` it only
 * adds a column to the weld log and takes it back, gives one another name, and takes one away and brings it back
 * (columns.ts; two minutes). With `--card` it only reads cards: what they are made of, the record and what points to it,
 * a line with 5,000 welds among them, and the card of a weld of 110 fields that was arranged for everybody (card.ts; a
 * minute). With `--texts` it only links a text on many welds, part by part, and undoes that (texts.ts; two minutes). With
 * `--export` it only reads what a file of 30,000 welds is made of (export.ts). With
 * `--lists` it leaves the single records and their pages out (lists.ts, http.ts alone). The data are those of
 * world.ts. As the application role with row level security on; one connection; the data in memory; `jit` off, as in
 * every scope; timed at the client, the median of seven runs. Prints a table and ends with 1 when a line is over its
 * limit. Run it while nothing else uses the machine. Not part of CI.
 */
import { createRequire } from 'node:module'
import { createKysely, sql } from '../../db/src/query.ts'
import type { ScopedDb } from '../../db/src/query.ts'
import { createScratchDatabase, withClient } from '../../db/src/testing/scratch.ts'
import { readRecord, readRecords } from '../../libs/engine/src/index.ts'
import type { Access, ReadFields } from '../../libs/engine/src/index.ts'
import { cardLines } from './card.ts'
import { columnsOverHttp } from './columns.ts'
import { exportLines } from './export.ts'
import { fillLines } from './fills.ts'
import { changeOften, historyLines } from './history.ts'
import { historyOverHttp, httpLines } from './http.ts'
import { approveSome, listLines } from './lists.ts'
import { loadDrawings, nearLines } from './near.ts'
import { numberLines, numberWelds } from './numbers.ts'
import { bindOverHttp } from './texts.ts'
import { undoOverHttp } from './undo.ts'
import { accessOf, loadWorld, models, PARTY, PLAIN, WELD_LOG, WHO } from './world.ts'

const RUNS = 7
const PAGE = 200
const ONLY_NUMBERS = process.argv.includes('--numbers')
const ONLY_LISTS = process.argv.includes('--lists')
const ONLY_HISTORY = process.argv.includes('--history')
const ONLY_UNDO = process.argv.includes('--undo')
const ONLY_NEAR = process.argv.includes('--near')
const ONLY_FILLS = process.argv.includes('--fills')
const ONLY_COLUMNS = process.argv.includes('--columns')
const ONLY_CARD = process.argv.includes('--card')
const ONLY_TEXTS = process.argv.includes('--texts')
/** With data that the others are not measured on. */
const ONLY_EXPORT = process.argv.includes('--export')
const IS_APART = ONLY_EXPORT || ONLY_NEAR || ONLY_FILLS || ONLY_COLUMNS || ONLY_CARD || ONLY_TEXTS
/** Milliseconds: a single record; what the links and the people add to the page of a list. */
const LIMIT = { single: 300, people: 100, page: 750 }

const pg = createRequire(new URL('../../libs/engine/package.json', import.meta.url))('pg') as {
  readonly Pool: new (config: object) => Parameters<typeof createKysely>[0] & {
    readonly on: (event: 'error', listener: () => void) => void
  }
}
const db = await createScratchDatabase()
const results: { name: string; ms: number; worst: number; limit: number }[] = []
try {
  const at = await withClient(db.owner, ONLY_NEAR ? loadDrawings : loadWorld)
  if (!ONLY_NEAR) console.log(await withClient(db.owner, approveSome))
  const pool = new pg.Pool({ ...db.appConfig, max: 1 })
  // the database may be dropped before the server has heard that a connection was ended
  pool.on('error', () => undefined)
  const kysely = createKysely(pool)
  const inScope = <T>(work: (tx: ScopedDb) => Promise<T>): Promise<T> =>
    kysely.transaction().execute(async (tx) => {
      await sql`select set_config('app.account_id', ${at.accountId}, true), set_config('app.project_id', ${at.projectId}, true),
                       set_config('jit', 'off', true)`.execute(tx)
      return work(tx as ScopedDb)
    })
  const measure = async (work: (tx: ScopedDb) => Promise<unknown>, runs = RUNS): Promise<{ ms: number; worst: number }> => {
    const times: number[] = []
    for (let i = 0; i < runs; i += 1)
      await inScope(async (tx) => {
        const start = performance.now()
        await work(tx)
        times.push(performance.now() - start)
      })
    times.sort((a, b) => a - b)
    return { ms: times[Math.floor(runs / 2)] ?? 0, worst: times.at(-1) ?? 0 }
  }
  /** Records of the party: spread all over the project, or as the list gives them, one isometric after the other. */
  const idsOf = async (type: string, party: string, column: string, n: number, order = 'md5(key)'): Promise<string[]> =>
    withClient(db.owner, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `select id from record where project_id = $1 and type = $2 and ${column} = $3 and deleted_at is null
          order by ${order} limit $4`,
        [at.projectId, type, party, n],
      )
      return rows.map(({ id }) => id)
    })
  const reader = (access: Access) => ({ access, models, userId: at.me, at })

  const page = async (name: string, access: Access, ids: readonly string[]): Promise<void> => {
    const grant = access.record('weld', 'read')
    if (grant === null) throw new Error(`${name}: no grant`)
    const read = (fields: ReadFields) => (tx: ScopedDb) => readRecords(tx, reader(access), grant, ids, fields)
    const rows = await inScope(read(WELD_LOG))
    if (rows.length !== PAGE) throw new Error(`${name}: ${String(rows.length)} rows`)
    const base = await measure(read(PLAIN))
    const people = await measure(read([...PLAIN, 'company', 'created_by', 'updated_by']))
    const whole = await measure(read([...WELD_LOG, 'created_by', 'updated_by']))
    results.push({ name: `${name}: 200 satır, düz alanlar`, ...base, limit: LIMIT.page })
    results.push({
      name: `${name}: kişi ve taraf çevirisi (fark)`,
      ...{ ms: people.ms - base.ms, worst: people.worst - base.ms, limit: LIMIT.people },
    })
    results.push({ name: `${name}: Weld log'un bütün sütunları, kişilerle`, ...whole, limit: LIMIT.page })
  }

  const [sub, lab, both, wide] = [WHO.sub, WHO.lab, WHO.both, WHO.wide].map((who) => accessOf(who)) as [Access, Access, Access, Access]
  const single = async (): Promise<void> => {
    const own = await idsOf('weld', PARTY.sub1, 'party_id', PAGE)
    // the numbers of the welds of one isometric are 5,000 apart (load.ts)
    const inOrder = "substr(key, 6)::int % 5000, key"
    await page('Taşeron, izometri sırasıyla', sub, await idsOf('weld', PARTY.sub1, 'party_id', PAGE, inOrder))
    await page('Taşeron, projeye dağılmış', sub, own)
    await page('Bütün kayıtları gören', wide, own)
    const given = await inScope(async (tx) => {
      const { rows } = await sql<{ to_id: string }>`
        select distinct l.to_id from record_link l join record r on r.id = l.from_id join record w on w.id = l.to_id
         where l.field = 'welds' and r.type = 'ndt_request' and r.second_party_id = ${PARTY.labBig}::uuid
           and w.deleted_at is null limit ${PAGE}`.execute(tx)
      return rows.map(({ to_id }) => to_id)
    })
    await page('NDT firması', lab, given)
    await page('İki izin (NDT ve muayene)', both, given)

    for (const [name, access, type, party, column] of [
      ['Kaynak, taşeron', sub, 'weld', PARTY.sub1, 'party_id'],
      ['Kaynak, bütün kayıtları gören', wide, 'weld', PARTY.sub1, 'party_id'],
      ['NDT talebi (30 kaynak), taşeron', sub, 'ndt_request', PARTY.sub1, 'party_id'],
      ['NDT raporu (14 kaynak), NDT firması', lab, 'ndt_report', PARTY.labBig, 'party_id'],
      ['Spool, taşeron', sub, 'spool', PARTY.sub1, 'party_id'],
      ['WPS, taşeron', sub, 'wps', PARTY.sub1, 'party_id'],
    ] as const) {
      const grant = access.record(type, 'read')
      const [id] = await idsOf(type, party, column, 1)
      if (grant === null || id === undefined) throw new Error(`${name}: nothing to read`)
      results.push({
        name: `Tekil: ${name}`,
        ...(await measure((tx) => readRecord(tx, reader(access), grant, id))),
        limit: LIMIT.single,
      })
    }
  }
  if (ONLY_NEAR)
    for (const { name, limit, work } of nearLines(at)) results.push({ name: `Benzer. ${name}`, limit, ...(await measure(work)) })
  if (ONLY_FILLS)
    for (const { name, limit, work } of await withClient(db.owner, (client) => fillLines(client, at)))
      results.push({ name: `Kurallar. ${name}`, limit, ...(await measure(work)) })
  if (ONLY_EXPORT)
    for (const { name, limit, work } of await exportLines(inScope, reader))
      results.push({ name: `Excel'e aktarma. ${name}`, limit, ...(await measure(work)) })
  if (ONLY_CARD)
    for (const { name, limit, runs, work } of await withClient(db.owner, (client) => cardLines(client, at, reader)))
      results.push({ name: `Kart. ${name}`, limit, ...(await measure(work, runs)) })
  if (!IS_APART && !ONLY_NUMBERS && !ONLY_HISTORY && !ONLY_UNDO) {
    if (!ONLY_LISTS) await single()
    for (const { name, limit, work } of await inScope((tx) => listLines(tx, reader)))
      results.push({ name: `Liste. ${name}`, limit, ...(await measure(work)) })
    results.push(...(await httpLines(db, at, RUNS)))
  }
  if (!IS_APART && !ONLY_NUMBERS && !ONLY_LISTS && !ONLY_UNDO) {
    const weld = await withClient(db.owner, (client) => changeOften(client, at))
    for (const { name, limit, work } of await inScope((tx) => historyLines(tx, reader, weld)))
      results.push({ name: `Geçmiş. ${name}`, limit, ...(await measure(work)) })
    results.push(await historyOverHttp(db, at, weld, RUNS))
  }
  if (!IS_APART && !ONLY_LISTS && !ONLY_HISTORY && !ONLY_UNDO) {
    await withClient(db.owner, (client) => numberWelds(client, at))
    for (const { name, limit, work } of await withClient(db.owner, (client) => numberLines(client, at, reader)))
      results.push({ name: `Numara. ${name}`, limit, ...(await measure(work)) })
  }
  // last of all: it writes into the welds
  if (!IS_APART && !ONLY_NUMBERS && !ONLY_LISTS && !ONLY_HISTORY) results.push(...(await undoOverHttp(db, at, RUNS)))
  if (ONLY_TEXTS) results.push(...(await bindOverHttp(db, at, 3)))
  if (ONLY_COLUMNS) results.push(...(await columnsOverHttp(db, at, RUNS)))
  await pool.end()
} finally {
  await db.drop()
}

for (const { name, ms, worst, limit } of results)
  process.stdout.write(
    `${name.padEnd(66)} ${ms.toFixed(0).padStart(6)} ms  en uzun ${worst.toFixed(0).padStart(6)}  sınır ${String(limit)}${ms > limit ? '  AŞTI' : ''}\n`,
  )
if (results.some(({ ms, limit }) => ms > limit)) process.exitCode = 1
