// That the removal of a demo project does not get slower with the projects that were removed before it
// (0038, decision 0026 §4.1). On a new server no table has statistics, the rows of a removed project
// are still in the indexes, and an index that has only the project in common with the question of a
// foreign key looks as good to PostgreSQL as the right one: every deleted row then reads all rows of
// the project, and a step runs into the statement timeout. How many rows are read is asked of the
// database: unlike a time it is the same on a busy machine.
import type pg from 'pg'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { listProjectTables } from './helpers/catalog.ts'
import { countsOf, fullProject, markDeleted, purgeStep } from './helpers/purge.ts'
import type { Tenant } from './helpers/seed.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

// Half of what the sample of a demo project has.
const [RECORDS, LINKS, CHANGES, OPERATIONS] = [1_500, 7_500, 37_500, 18]
/** So many operations as weeks of work in it leave: more than one step takes. */
const EDITS = 6_000
/**
 * A step may read this many times the rows the project had. It passes over the rows that were removed
 * before it, and asks of each row it deletes, table by table, whether something still points at it:
 * measured at most 3 times. Reading the project once for every deleted row is 35 times and more.
 */
const TIMES = 10
/**
 * No step reads a whole table, of all companies, but for two that have no index for it (0038, part 4):
 * the parties of a project are a few and it is one row itself, so these are asked a few times at all.
 */
const KNOWN = [
  'record_assignment from party',
  'record_assignment from project',
  'record_change from project',
]

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
beforeEach(async () => {
  db = await createScratchDatabase()
  // One connection for all steps, as the pool of the server gives it: it keeps the plans it once made.
  ;[owner, app] = [await db.owner(), await db.app()]
  // Statistics never come by themselves.
  for (const table of [...(await listProjectTables(owner)), 'project'])
    await owner.query(`alter table ${table} set (autovacuum_enabled = false)`)
})
afterEach(() => teardown([app, owner], db))

/** Copies of the row fullProject made for the table, each with an id and what `over` says for its i. */
async function copies(
  t: Tenant,
  table: string,
  count: number,
  over: string,
  from = 'generate_series(1, $2::int) as i',
): Promise<void> {
  const { rows } = await owner.query<{ name: string }>(
    `select quote_ident(attname) as name from pg_attribute
      where attrelid = $1::regclass and attnum > 0 and not attisdropped
        and attgenerated = '' and attidentity = ''`,
    [table],
  )
  const names = rows.map(({ name }) => name)
  await owner.query(
    `insert into ${table} (${names.join(', ')})
     select ${names.map((name) => `n.${name}`).join(', ')}
       from ${table} as s cross join ${from}
      cross join lateral jsonb_populate_record(s, jsonb_build_object('id', uuidv7(), 'i', i) || ${over}) as n
      where s.id = $1`,
    [t.rows[table], count],
  )
}

/** A demo project as the sample fills it; with `edits`, one that was worked in. */
async function demo(edits: number): Promise<Tenant> {
  const t = await fullProject(owner, { demo: true })
  // More than one step takes, so the rows nothing points at have to be looked for.
  const records = edits > 0 ? 2 * RECORDS : RECORDS
  const id = `$$${t.projectId}$$::uuid`
  // The rows of a table by a number, to spread others over them.
  await owner.query(`
    drop table if exists numbered;
    create temporary table numbered (name text, n bigint, id uuid, primary key (name, n))`)
  const counts: Record<string, number> = {}
  const keep = async (table: string): Promise<void> => {
    const { rowCount } = await owner.query(
      `insert into numbered select '${table}', row_number() over (order by id) - 1, id
         from ${table} where project_id = ${id}`,
    )
    counts[table] = rowCount ?? 0
  }
  const nth = (table: string, i: string): string =>
    `(select x.id from numbered as x where x.name = '${table}' and x.n = (${i}) % ${String(counts[table])})`
  await copies(t, 'record', records, `jsonb_build_object('key', 'k' || i)`)
  await copies(t, 'operation', OPERATIONS + edits, `'{}'`)
  await keep('record')
  await keep('operation')
  // This connection keeps the plans it made while the tables were nearly empty.
  await owner.query('discard plans')
  const record = `'record_id', ${nth('record', 'i')}`
  const operation = `'operation_id', ${nth('operation', 'i')}`
  // Many links lead to a few records, as all the work of a drawing leads to it.
  await copies(
    t,
    'record_link',
    LINKS,
    `jsonb_build_object('from_id', ${nth('record', 'i')}, 'to_id', ${nth('record', 'i % 30')})`,
  )
  await copies(t, 'record_change', CHANGES, `jsonb_build_object(${record}, ${operation})`)
  await owner.query(
    `insert into record_change (account_id, project_id, operation_id, record_id, record_type, path,
                                link_id, new_value, created_by)
     select l.account_id, l.project_id, ${nth('operation', '1')}, l.from_id, 'sample_type',
            'sample_link.note', l.id, '1', l.created_by
       from record_link as l where l.project_id = ${id}`,
  )
  await copies(t, 'record_assignment', records, `jsonb_build_object(${record})`)
  await copies(t, 'record_row', records, `jsonb_build_object(${record}, 'row_key', 'r' || i)`)
  await copies(t, 'record_key_history', records, `jsonb_build_object(${record}, ${operation})`)
  await copies(
    t,
    'value_proposal',
    records,
    `jsonb_build_object(${record}, 'path', 'p' || i, 'source_operation_id', ${nth('operation', 'i')})`,
  )
  await copies(t, 'state_history', records, `jsonb_build_object(${record})`)
  await copies(
    t,
    'step_instance',
    records,
    `jsonb_build_object(${record}, ${operation}, 'status', 'draft', 'workflow', 'w' || i)`,
  )
  await keep('step_instance')
  await copies(
    t,
    'step_point',
    records,
    `jsonb_build_object('step_instance_id', ${nth('step_instance', 'i')})`,
  )
  return t
}

interface Work {
  readonly outcome: string
  /** Read in the project tables: their rows, and the entries of their indexes. */
  readonly rows: number
  /** 'record from party': a step that deleted from party has read rows of all of record. */
  readonly whole: readonly string[]
}

/** One step, and what the database counted while it ran. */
async function countedStep(): Promise<Work> {
  await app.query('begin')
  const { outcome } = await purgeStep(app)
  const { rows } = await app.query<{ name: string; removed: number; rows: number; all: number }>(
    `select t.relname as name, t.n_tup_del::int as removed, t.seq_tup_read::float8 as rows,
            t.seq_tup_read::float8 + (select coalesce(sum(pg_stat_get_xact_tuples_returned(i.indexrelid)), 0)
               from pg_index as i where i.indrelid = t.relid)::float8 as all
       from pg_stat_xact_user_tables as t where t.schemaname = 'public'`,
  )
  // Otherwise the next step may still find the counts of this one.
  await app.query('select pg_stat_force_next_flush()')
  await app.query('commit')
  const from = rows.filter((t) => t.removed > 0).map((t) => t.name)
  return {
    outcome,
    rows: rows.reduce((sum, t) => sum + t.all, 0),
    whole: rows
      // It looks for its project in all projects: a short table.
      .filter((t) => t.rows > 0 && t.name !== 'project')
      .map((t) => `${t.name} from ${from.join()}`),
  }
}

it.each([
  ['never analyzed', false],
  ['analyzed before the project was there', true],
])(
  'one demo project after the other: no step reads the project again for every row, in tables %s',
  async (_name, isAnalyzed) => {
    // Of two indexes that look equally good PostgreSQL takes the one that was created last. For the
    // question who links to a record this is the wrong one of the two.
    await owner.query(`
      drop index record_link_project_from;
      create index record_link_project_from on record_link (project_id, from_id)`)
    const neighbour = await demo(0)
    if (isAnalyzed) await owner.query('analyze')
    const beside = await countsOf(owner, neighbour.projectId)
    const whole = new Set<string>()
    for (const edits of [0, 0, EDITS, 0]) {
      const t = await demo(edits)
      const had = Object.values(await countsOf(owner, t.projectId)).reduce((sum, n) => sum + n, 0)
      await markDeleted(owner, t.projectId)
      // Somebody reads all the while, as a backup does: until then PostgreSQL may forget no removed row.
      await owner.query('begin isolation level repeatable read')
      await owner.query('select from project')
      for (let last = ''; last !== 'purged';) {
        const step = await countedStep()
        expect(step.outcome).not.toBe('idle')
        for (const one of step.whole) whole.add(one)
        expect(step.rows).toBeLessThan(TIMES * had)
        last = step.outcome
      }
      await owner.query('commit')
    }
    expect([...whole].toSorted()).toEqual(KNOWN)
    expect(await countsOf(owner, neighbour.projectId)).toEqual(beside)
  },
  300_000,
)
