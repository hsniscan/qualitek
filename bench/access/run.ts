/**
 * The speed test of the row filter (decision 0014 §8, "Kabul ölçütü"), against a database of its own that it makes and
 * drops:
 *
 *   node bench/access/run.ts                  about five minutes
 *   node bench/access/run.ts --operations     the list of operations only
 *
 * As the application role with row level security on; one connection; the data in memory; the median of five runs, timed
 * at the client. Prints a table and ends with 1 when a query is over its limit. Run it while nothing else uses the machine. Not part of CI: what the time depends on is watched there by libs/engine/tests/db/plans.db.test.ts.
 */
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { createKysely, sql } from '../../db/src/query.ts'
import type { RawBuilder, ScopedDb } from '../../db/src/query.ts'
import { createScratchDatabase, withClient } from '../../db/src/testing/scratch.ts'
import {
  assignmentFilter,
  compileAccess,
  effectiveAccess,
  listOperations,
  queryPath,
  recordParties,
  rowFilter,
  valueQuery,
} from '../../libs/engine/src/index.ts'
import type { Access, RecordStore } from '../../libs/engine/src/index.ts'
import { readRealDefinition } from '../../libs/engine/tests/support.ts'
import { BELOW_TOP, load, PARTY } from './load.ts'

const RUNS = 5
const ONLY_OPERATIONS = process.argv.includes('--operations')
const ONE_PERMIT = 750
const TWO_PERMITS = 1_200

interface Result {
  readonly name: string
  readonly rows: number
  readonly ms: number
  readonly worst: number
  readonly limit: number
}

const pg = createRequire(new URL('../../libs/engine/package.json', import.meta.url))('pg') as {
  readonly Pool: new (config: object) => Parameters<typeof createKysely>[0]
}
const definition = readRealDefinition()
const roles = definition['roles'] as Record<string, object>
/** Sees welds and nothing else: many of them and no operation on any, for which the whole history was walked once. */
const WELDS_ONLY = ['welds_only']
const onlyWelds = (...actions: string[]): object => ({
  ...roles['subcon_quality'],
  records: { weld: actions },
  hidden_fields: {},
})
/** Gives its own welds to others: the ready roles that give work see every record, which asks nothing of a row. */
const GIVER = ['giver']
const deletable = (role: object | undefined): object =>
  Object.fromEntries(
    Object.entries((role as { records: Record<string, string[]> }).records).map(([type, actions]) => [
      type,
      [...actions, 'delete'],
    ]),
  )
const compiled = compileAccess({
  ...definition,
  roles: {
    ...roles,
    welds_only: onlyWelds('read'),
    giver: onlyWelds('read', 'assign'),
    // no ready role with a scope of its own deletes
    deleter: { ...roles['subcon_quality'], records: { ...deletable(roles['subcon_quality']) } },
  },
} as typeof definition)
/** The files of mixed reports and packages closed, as a project may ask for (tools/fixtures/access_example.json). */
const strict = compileAccess(readRealDefinition({ example: true }))
const as = (roleKeys: readonly string[], partyId: string | null, from = compiled): Access =>
  effectiveAccess(from, { accountOwner: false, isMember: true, roleKeys, partyId, people: null })

const SUB = ['subcon_quality']
const LAB = ['ndt_contractor']
const INSPECTOR = ['third_party']

const store: RecordStore = {
  value: (alias, step) => sql<string | null>`${sql.ref(`${alias}.data`)} ->> ${step.path}`,
  linked: (alias) => sql<string | null>`${sql.ref(`${alias}.key`)}`,
  type: sql`text`,
  linkField: (step) => step.path,
}
const TWO_FIELDS = sql`r.data ->> 'area' = 'A3' and r.data ->> 'weld_type' = 'BW'`

const db = await createScratchDatabase()
const results: Result[] = []
try {
  const at = await withClient(db.owner, load)
  const pool = new pg.Pool({ ...db.appConfig, max: 1 })
  const kysely = createKysely(pool)

  const measure = async (
    name: string,
    work: (tx: ScopedDb) => Promise<readonly unknown[]>,
    limit = ONE_PERMIT,
  ): Promise<readonly unknown[]> => {
    const times: number[] = []
    let rows: readonly unknown[] = []
    for (let i = 0; i < RUNS; i += 1) {
      await kysely.transaction().execute(async (tx) => {
        await sql`select set_config('app.account_id', ${at.accountId}, true),
                         set_config('app.project_id', ${at.projectId}, true)`.execute(tx)
        const start = performance.now()
        rows = await work(tx as ScopedDb)
        times.push(performance.now() - start)
      })
    }
    times.sort((a, b) => a - b)
    const n = (rows[0] as { n?: number } | undefined)?.n ?? rows.length
    const [ms = 0, worst = 0] = [times[Math.floor(RUNS / 2)], times.at(-1)]
    results.push({ name, rows: n, ms, worst, limit })
    return rows
  }
  const rowsOf =
    (query: RawBuilder<unknown>) =>
    async (tx: ScopedDb): Promise<readonly unknown[]> =>
      (await query.execute(tx)).rows

  const lists = async (name: string, access: Access, type: string, limit = ONE_PERMIT): Promise<void> => {
    const grant = access.record(type, 'read')
    if (grant === null) throw new Error(`${name}: no grant`)
    const rows = rowFilter(grant, at)
    const page = (and: RawBuilder<unknown>): RawBuilder<unknown> => sql`
      select r.id, r.key, r.data, ${rows.marks('r')} as marks from record r
       where ${rows.covers('r')} and ${and} order by r.key limit 100`
    const count = (and: RawBuilder<unknown>): RawBuilder<unknown> =>
      sql`select count(*)::int as n from record r where ${rows.covers('r')} and ${and}`
    const [first] = (await measure(`${name}: ilk 100`, rowsOf(page(sql`true`)), limit)) as { id: string }[]
    if (type === 'weld') {
      await measure(`${name}: iki alan süzgeci, ilk 100`, rowsOf(page(TWO_FIELDS)), limit)
      await measure(`${name}: iki alan süzgeci, sayı`, rowsOf(count(TWO_FIELDS)), limit)
    }
    await measure(`${name}: sayı`, rowsOf(count(sql`true`)), limit)
    if (first) await measure(`${name}: tekil`, rowsOf(page(sql`r.id = ${first.id}::uuid`)), limit)
  }

  const sub = as(SUB, PARTY.sub1)
  const tables = async (): Promise<void> => {
  await lists('Kaynak, taşeron', sub, 'weld')
  await lists('Kaynak, kaydı olmayan taşeron', as(SUB, PARTY.subNew), 'weld')
  await lists('Kaynak, büyük NDT firması', as(LAB, PARTY.labBig), 'weld')
  await lists('Kaynak, küçük NDT firması', as(LAB, PARTY.labSmall), 'weld')
  await lists('Kaynak, muayene firması (açtıkları)', as(INSPECTOR, PARTY.inspector), 'weld')
  await lists('Kaynak, iki izin (NDT ve muayene)', as([...LAB, ...INSPECTOR], PARTY.labBig), 'weld', TWO_PERMITS)
  await lists('Kaynak, iki izin (NDT ve taşeron)', as([...LAB, ...SUB], PARTY.labBig), 'weld', TWO_PERMITS)
  for (const [name, type] of [
    ['NDT raporu, taşeron', 'ndt_report'],
    ['Test paketi belgesi, taşeron', 'tp_document'],
    ['Punch, taşeron', 'punch_item'],
    ['Spool, taşeron, `whole`', 'spool'],
    ['İzometri, taşeron', 'isometric'],
    ['Hat, taşeron', 'line'],
    ['WPS, taşeron (`shared`)', 'wps'],
    ['Yeterlilik, taşeron', 'qualification'],
  ] as const)
    await lists(name, sub, type)
  for (const [name, type] of [
    ['NDT raporu, taşeron, dosya kapalı (`whole`)', 'ndt_report'],
    ['Test paketi belgesi, dosya kapalı (`whole` iki adım)', 'tp_document'],
  ] as const)
    await lists(name, as(SUB, PARTY.sub1, strict), type)

  for (const [name, party] of [
    ['atama 1.000', PARTY.inspectorFew],
    ['atama 30.000', PARTY.inspectorMany],
  ] as const) {
    const inspector = as(INSPECTOR, party)
    for (const [title, type] of [
      ['Kaynak', 'weld'],
      ['İzometri', 'isometric'],
      ['NDT raporu', 'ndt_report'],
      ['WPS', 'wps'],
      ['PQR', 'pqr'],
      ['Kaynakçı', 'welder'],
      ['Yeterlilik', 'qualification'],
    ] as const)
      await lists(`${title}, ${name}`, inspector, type)
  }
  // giving work in bulk: whose each of a thousand records is, and to whom each was given
  const giver = as(GIVER, PARTY.sub1)
  const [read, assign] = [giver.record('weld', 'read'), giver.record('weld', 'assign')]
  if (read === null || assign === null) throw new Error('no grant')
  const thousand = sql`r.type = 'weld' and r.key > 'weld-050000' and r.key <= 'weld-051000'`
  await measure(
    'Atama denetimi, 1.000 kayıt',
    rowsOf(sql`select r.id, ${rowFilter(read, at).marks('r')} as marks, ${recordParties(assign, at).parties('r')} as parties
                 from record r where r.project_id = ${at.projectId}::uuid and ${thousand}`),
  )
  await measure(
    'Atamaları okuma, 1.000 kayıt',
    rowsOf(sql`select a.record_id, a.party_id from record_assignment a join record r on r.id = a.record_id
                where a.deleted_at is null and r.project_id = ${at.projectId}::uuid and ${thousand}
                  and ${assignmentFilter(giver, read, at)('r', sql`a.party_id`)}`),
  )

  for (const [name, access] of [
    ['taşeron', sub],
    ['atama 30.000', as(INSPECTOR, PARTY.inspectorMany)],
    ['bütün kayıtları gören', as(['qc_engineer'], null)],
  ] as const) {
    const grant = access.record('weld', 'read')
    if (grant === null) throw new Error('no grant')
    const rows = rowFilter(grant, at)
    for (const path of ['wps', 'welders[0]', 'iso.line']) {
      const steps = queryPath(access, grant, path)
      // the line of an isometric is not open to an inspection company
      if (steps === null && name.startsWith('atama')) continue
      if (steps === null) throw new Error(`${path}: unknown field`)
      const value = valueQuery(steps, at, store)
      const like = value.some('r', (v) => sql<boolean>`${v} like '%1%'`)
      const page = (and: RawBuilder<unknown>, by: RawBuilder<unknown>): RawBuilder<unknown> => sql`
        select r.id, r.key, r.data, ${rows.marks('r')} as marks from record r
         where ${rows.covers('r')} and ${and} order by ${by} nulls last, r.id limit 100`
      const label = `Bağdan \`${path}\`, ${name}`
      await measure(`${label}: süzme, ilk 100`, rowsOf(page(like, sql`r.key`)))
      await measure(
        `${label}: süzme, sayı`,
        rowsOf(sql`select count(*)::int as n from record r where ${rows.covers('r')} and ${like}`),
      )
      await measure(`${label}: sıralama, ilk 100`, rowsOf(page(sql`true`, value.value('r'))))
    }
  }
  }
  if (!ONLY_OPERATIONS) await tables()

  for (const [name, roles, party, limit] of [
    ['taşeron', SUB, PARTY.sub1, ONE_PERMIT],
    ['kaydı olmayan taşeron', SUB, PARTY.subNew, ONE_PERMIT],
    ['20 kaynağı olan taşeron', SUB, PARTY.subFew, ONE_PERMIT],
    ['işi eskide kalmış taşeron', SUB, PARTY.subOld, ONE_PERMIT],
    ['15.000 kaydı görüp hiçbir işlemi göremeyen', WELDS_ONLY, PARTY.subIdle, ONE_PERMIT],
    ['büyük NDT firması', LAB, PARTY.labBig, ONE_PERMIT],
    ['küçük NDT firması', LAB, PARTY.labSmall, ONE_PERMIT],
    ['muayene firması', INSPECTOR, PARTY.inspector, ONE_PERMIT],
    ['atama 1.000', INSPECTOR, PARTY.inspectorFew, ONE_PERMIT],
    ['atama 30.000', INSPECTOR, PARTY.inspectorMany, ONE_PERMIT],
    ['iki izin (NDT ve muayene)', [...LAB, ...INSPECTOR], PARTY.labBig, TWO_PERMITS],
    ['bütün kayıtları gören', ['qc_engineer'], null, ONE_PERMIT],
    ['silebilen taşeron', ['deleter'], PARTY.sub1, ONE_PERMIT],
    ['silebilen, 20 kaynağı olan taşeron', ['deleter'], PARTY.subFew, ONE_PERMIT],
  ] as const) {
    const viewer = { access: as(roles, party), people: null, models: { doubts: new Map() }, userId: randomUUID() }
    await measure(`İşlem listesi, ${name}`, (tx) => listOperations(tx, viewer, { limit: 50 }, at), limit)
    // where the newest are ordinary operations, which are asked one by one
    const page = { limit: 50, before: BELOW_TOP }
    await measure(`Büyük işlemlerin altındaki sayfa, ${name}`, (tx) => listOperations(tx, viewer, page, at), limit)
    // "Son işlemler", as the page asks it: 20 and whether there are more; the ordinary ones are walked past
    await measure(`Son işlemler, ${name}`, (tx) => listOperations(tx, viewer, { limit: 21, bulk: true }, at), limit)
    const older = { ...page, limit: 21, bulk: true }
    await measure(`Son işlemler, büyüklerin altında, ${name}`, (tx) => listOperations(tx, viewer, older, at), limit)
  }
  await pool.end()
} finally {
  await db.drop()
}

const line = (cells: readonly string[]): string => `| ${cells.join(' | ')} |\n`
const out = process.stdout
out.write(line(['Sorgu', 'Satır', 'Ortanca (ms)', 'En uzun (ms)', 'Sınır']))
out.write(line(['---', '---', '---', '---', '---']))
for (const r of results) {
  const over = r.ms > r.limit ? ' **AŞTI**' : ''
  out.write(line([r.name, String(r.rows), `${r.ms.toFixed(0)}${over}`, r.worst.toFixed(0), String(r.limit)]))
}
process.exitCode = results.some((r) => r.ms > r.limit) ? 1 : 0
