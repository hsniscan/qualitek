/**
 * The speed test of the record functions (decision 0019 §8, "Hız ölçütleri"), against a database of its own that it
 * makes and drops:
 *
 *   node bench/records/run.ts        about two minutes
 *
 * The data are those of bench/access/load.ts, with people added: 300 of them opened and changed the welds, and most of
 * what they changed is not in the history, so that the search for their last change walks through all of it. As the
 * application role with row level security on; one connection; the data in memory; `jit` off, as in every scope; timed
 * at the client, the median of seven runs. Prints a table and ends with 1 when a line is over its limit. Run it while
 * nothing else uses the machine. Not part of CI.
 */
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { createKysely, sql } from '../../db/src/query.ts'
import type { ScopedDb } from '../../db/src/query.ts'
import { createScratchDatabase, withClient } from '../../db/src/testing/scratch.ts'
import {
  compileAccess,
  compileRecords,
  effectiveAccess,
  readRecord,
  readRecords,
} from '../../libs/engine/src/index.ts'
import type { Access, ReadFields } from '../../libs/engine/src/index.ts'
import { readRealDefinition } from '../../libs/engine/tests/support.ts'
import { load, PARTY } from '../access/load.ts'

const RUNS = 7
const PAGE = 200
const PEOPLE = 300
/** Milliseconds: a single record; what the links and the people add to the page of a list. */
const LIMIT = { single: 300, people: 100, page: 750 }

const pg = createRequire(new URL('../../libs/engine/package.json', import.meta.url))('pg') as {
  readonly Pool: new (config: object) => Parameters<typeof createKysely>[0]
}
const definition = readRealDefinition()
const compiled = compileAccess(definition)
const models = compileRecords(definition)
const as = (roleKeys: readonly string[], partyId: string): Access =>
  effectiveAccess(compiled, { accountOwner: false, isMember: true, roleKeys, partyId, people: null })

interface View {
  readonly columns: readonly (string | { readonly group: string })[]
}

/** The columns of the weld log, its groups taken apart. */
function columnsOf(view: string, type: string): readonly string[] {
  const { columns } = (definition['views'] as unknown as Record<string, View>)[view] ?? { columns: [] }
  const group = (name: string): readonly string[] => {
    const field = compiled.types.get(type)?.fields.get(name)
    return [...(field?.items ?? [])].flatMap((item) =>
      [...(field?.inner.keys() ?? [])]
        .map((part) => `${item}.${part}`)
        .filter((path) => compiled.steps(type, path) !== undefined),
    )
  }
  return columns.flatMap((column) => {
    if (typeof column !== 'string') return group(column.group)
    return column.startsWith('group:') ? group(column.slice('group:'.length)) : [column]
  })
}

const WELD_LOG = columnsOf('weld_log_grid', 'weld')
const isLinked = (path: string): boolean =>
  compiled.types.get('weld')?.fields.get(path.split(/[.[]/u)[0] ?? '')?.kind === 'link'
const PLAIN = WELD_LOG.filter((path) => !isLinked(path) && path !== 'company')

const db = await createScratchDatabase()
const results: { name: string; ms: number; worst: number; limit: number }[] = []
try {
  const at = await withClient(db.owner, async (client) => {
    const loaded = await load(client)
    const users = Array.from({ length: PEOPLE }, () => randomUUID())
    await client.query(
      `insert into app_user (id, email, display_name) select u, u || '@example.test', 'Kişi ' || n
         from unnest($1::uuid[]) with ordinality x (u, n)`,
      [users],
    )
    await client.query(
      `insert into project_member (account_id, project_id, user_id, party_id, created_by)
       select $1, $2, u, ($4::uuid[])[1 + n % cardinality($4::uuid[])], u
         from unnest($3::uuid[]) with ordinality x (u, n)`,
      [loaded.accountId, loaded.projectId, users, Object.values(PARTY)],
    )
    await client.query(
      `update record set created_by = ($1::uuid[])[1 + abs(hashtext(id::text)) % $2],
                         updated_by = ($1::uuid[])[1 + abs(hashtext(key)) % $2]
        where type = 'weld'`,
      [users, PEOPLE],
    )
    await client.query('vacuum analyze')
    return { ...loaded, me: users[0] ?? '' }
  })
  const pool = new pg.Pool({ ...db.appConfig, max: 1 })
  const kysely = createKysely(pool)
  const inScope = <T>(work: (tx: ScopedDb) => Promise<T>): Promise<T> =>
    kysely.transaction().execute(async (tx) => {
      await sql`select set_config('app.account_id', ${at.accountId}, true), set_config('app.project_id', ${at.projectId}, true),
                       set_config('jit', 'off', true)`.execute(tx)
      return work(tx as ScopedDb)
    })
  const measure = async (work: (tx: ScopedDb) => Promise<unknown>): Promise<{ ms: number; worst: number }> => {
    const times: number[] = []
    for (let i = 0; i < RUNS; i += 1)
      await inScope(async (tx) => {
        const start = performance.now()
        await work(tx)
        times.push(performance.now() - start)
      })
    times.sort((a, b) => a - b)
    return { ms: times[Math.floor(RUNS / 2)] ?? 0, worst: times.at(-1) ?? 0 }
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

  const sub = as(['subcon_quality'], PARTY.sub1)
  const lab = as(['ndt_contractor'], PARTY.labBig)
  const both = as(['ndt_contractor', 'third_party'], PARTY.labBig)
  const wide = as(['qc_engineer'], PARTY.main)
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
  await pool.end()
} finally {
  await db.drop()
}

for (const { name, ms, worst, limit } of results)
  process.stdout.write(
    `${name.padEnd(66)} ${ms.toFixed(0).padStart(6)} ms  en uzun ${worst.toFixed(0).padStart(6)}  sınır ${String(limit)}${ms > limit ? '  AŞTI' : ''}\n`,
  )
if (results.some(({ ms, limit }) => ms > limit)) process.exitCode = 1
