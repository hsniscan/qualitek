// The removal of a deleted demo project (0038, decision 0026 §4.1): the scene its tests share, and the
// catalog checks a new project table has to pass. Every value is made up (rule 9).
import type pg from 'pg'
import { withoutTrigger } from '../../src/testing/scratch.ts'
import { DEMO_SAMPLE } from './accounts.ts'
import { listProjectTables } from './catalog.ts'
import { buildRow, insertRow, seedTenant } from './seed.ts'
import type { Row, Tenant } from './seed.ts'
import { approveStep, revoke } from './steps.ts'

/** purge_started_at, or the deletion of a demo project, is not written that way (0038). */
export const PURGE_RULE = 'QK022'
export const STEP = 'app_project_purge_step'
/** What the application may run of 0038: it takes no argument. */
export const PURGE_FUNCTIONS: Readonly<Record<string, string>> = { [STEP]: '' }

export interface Step {
  readonly outcome: 'more' | 'purged' | 'idle'
  readonly project_id: string | null
  readonly late: number
}

export async function purgeStep(client: pg.ClientBase, name = STEP): Promise<Step> {
  const r = await client.query<Step>(`select * from ${name}()`)
  const row = r.rows[0]
  if (row === undefined || r.rows.length !== 1) throw new Error(`${name}: not one row`)
  return row
}

/** Every step until there is nothing left to do. */
export async function purgeAll(client: pg.ClientBase, name = STEP): Promise<readonly Step[]> {
  const steps: Step[] = []
  for (;;) {
    const step = await purgeStep(client, name)
    steps.push(step)
    if (step.outcome === 'idle') return steps
    if (steps.length > 2000) throw new Error(`${name}: it does not come to an end`)
  }
}

/** The source of the step, as the catalog has it. */
export async function stepSource(client: pg.ClientBase): Promise<string> {
  const sql = `select pg_get_functiondef('${STEP}()'::regprocedure) as def`
  return (await client.query<{ def: string }>(sql)).rows[0]?.def ?? ''
}

/** Creates a changed copy of the step under another name: each \`from\` must be there exactly once. */
export async function changedStep(
  client: pg.ClientBase,
  name: string,
  changes: readonly (readonly [from: string, to: string])[],
): Promise<string> {
  let source = await stepSource(client)
  for (const [from, to] of [[`public.${STEP}()`, `public.${name}()`] as const, ...changes]) {
    if (source.split(from).length !== 2) throw new Error(`not exactly once in the step: ${from}`)
    source = source.replace(from, () => to)
  }
  await client.query(source)
  return name
}

/** At most \`rows\` rows in a step. */
export const smallSteps = (client: pg.ClientBase, name: string, rows: number): Promise<string> =>
  changedStep(client, name, [[':= 2500;', `:= ${String(rows)};`]])

/**
 * What the row of seedTenant for every table leaves out: a chain of three in every table that points
 * at itself, a change that names a link, and a closed party that an upload opened. Runs in a transaction of its own.
 */
async function chains(owner: pg.ClientBase, t: Tenant): Promise<void> {
  const add = async (table: string, over: Row): Promise<string> => {
    const row = { ...(await buildRow(owner, table, t)), ...over }
    await insertRow(owner, table, row)
    return String(row['id'])
  }
  await owner.query('begin')
  try {
    const chain = async (table: string, column: string, over: Row = {}): Promise<string> => {
      const first = await add(table, {})
      return add(table, { ...over, [column]: await add(table, { ...over, [column]: first }) })
    }
    await chain('record', 'parent_id')
    await chain('operation', 'reverts_operation_id', { kind: 'revert' })
    const version = await chain('definition_version', 'parent_id')
    await chain('definition_patch', 'reverts_patch_id', {
      ...{ status: 'reverted', result_version_id: version },
      ...{ decided_by: t.userId, decided_at: new Date() },
    })
    const approved = await approveStep(owner, t, { by: t.userId, party: t.partyId })
    if (!approved.ok) throw new Error(`no approval: ${String(approved.message)}`)
    const revoked = await revoke(owner, t, approved.row, t.userId)
    if (!revoked.ok) throw new Error(`no revocation: ${String(revoked.message)}`)
    await add('record_change', { path: 'sample_link.note', link_id: t.rows['record_link'] })
    // the ring party -> import_run -> operation -> party (0046)
    await owner.query('update party set import_run_id = $2, closed_at = now() where id = $1', [
      t.partyId,
      t.importRunId,
    ])
    await owner.query('update operation set actor_party_id = $2 where id = $1', [
      t.operationId,
      t.partyId,
    ])
    await owner.query('update import_run set operation_id = $2 where id = $1', [
      t.importRunId,
      t.operationId,
    ])
    await owner.query('commit')
  } catch (error) {
    await owner.query('rollback')
    throw error
  }
}

/** A project with rows in every project table; with \`beside\`, one more in its account. */
export async function fullProject(
  owner: pg.ClientBase,
  what: { readonly beside?: Tenant; readonly demo?: boolean; readonly deleted?: boolean } = {},
): Promise<Tenant> {
  const t = await seedTenant(owner, what.beside, what.demo === true ? DEMO_SAMPLE : undefined)
  await chains(owner, t)
  if (what.deleted === true) await markDeleted(owner, t.projectId)
  return t
}

export const markDeleted = async (owner: pg.ClientBase, projectId: string): Promise<void> => {
  await owner.query(
    'update project set deleted_at = now(), deleted_by = created_by where id = $1',
    [projectId],
  )
}

/** The deletion of a demo project does not change: only a test moves it back in time. */
export const deletedLongAgo = (
  owner: pg.ClientBase,
  projectId: string,
  ago: string,
): Promise<void> =>
  withoutTrigger(owner, 'project', 'project_purge_rules', async () => {
    await owner.query('update project set deleted_at = now() - $2::interval where id = $1', [
      projectId,
      ago,
    ])
  })

/** Every row of the project in every project table, and its own, as they are. */
export async function rowsOf(
  owner: pg.ClientBase,
  projectId: string,
): Promise<Readonly<Record<string, readonly unknown[]>>> {
  const rows: Record<string, readonly unknown[]> = {}
  for (const table of [...(await listProjectTables(owner)), 'project']) {
    const column = table === 'project' ? 'id' : 'project_id'
    const r = await owner.query<{ row: unknown }>(
      `select to_jsonb(t) as row from ${table} as t where t.${column} = $1 order by t.id`,
      [projectId],
    )
    rows[table] = r.rows.map((x) => x.row)
  }
  return rows
}

export const countsOf = async (
  owner: pg.ClientBase,
  projectId: string,
): Promise<Readonly<Record<string, number>>> =>
  Object.fromEntries(
    Object.entries(await rowsOf(owner, projectId)).map(([table, rows]) => [table, rows.length]),
  )

/** The tables the step deletes from, in its order. */
export async function deletedTables(client: pg.ClientBase): Promise<readonly string[]> {
  return [...(await stepSource(client)).matchAll(/delete from public\.(\w+) as/g)].map(
    (m) => m[1] ?? '',
  )
}

const DELETE_GUARD = (table: string, fn: string): string =>
  `CREATE TRIGGER ${fn} AFTER DELETE ON public.${table} REFERENCING OLD TABLE AS old_rows ` +
  `FOR EACH STATEMENT EXECUTE FUNCTION ${fn}()`
const TRUNCATE_GUARD = (table: string): string =>
  `CREATE TRIGGER project_rows_truncate_guard BEFORE TRUNCATE ON public.${table} ` +
  'FOR EACH STATEMENT EXECUTE FUNCTION project_rows_truncate_guard()'

const LETS_GO = `update public.party as p set import_run_id = null
     where p.project_id = v_id and p.import_run_id = any (v_ids);
    delete from public.import_run`

/**
 * What a project table still needs, one line per lack: both guards, enabled ALWAYS; a place in the step
 * before every table it points at; and, if it points at itself, a step that knows.
 */
export async function purgeProblems(client: pg.ClientBase): Promise<readonly string[]> {
  const problems: string[] = []
  const tables = [...(await listProjectTables(client)), 'project']
  const { rows: triggers } = await client.query<{ def: string }>(
    `select pg_get_triggerdef(oid) as def from pg_trigger where not tgisinternal and tgenabled = 'A'`,
  )
  const always = new Set(triggers.map((t) => t.def))
  const order = await deletedTables(client)
  for (const table of tables) {
    const guard = table === 'project' ? 'project_delete_guard' : 'project_rows_delete_guard'
    if (!always.has(DELETE_GUARD(table, guard))) problems.push(`${table}: no guard on delete`)
    if (!always.has(TRUNCATE_GUARD(table))) problems.push(`${table}: no guard on truncate`)
    if (order.filter((name) => name === table).length !== 1)
      problems.push(`${table}: not once in the step`)
  }
  for (const name of order) if (!tables.includes(name)) problems.push(`${name}: no project table`)
  const { rows: pointers } = await client.query<{ child: string; parent: string; column: string }>(
    `select c.conrelid::regclass::text as child, c.confrelid::regclass::text as parent,
            a.attname::text as column
       from pg_constraint c
       join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f' and c.conrelid::regclass::text = any ($1) and c.confrelid::regclass::text = any ($1)`,
    [tables],
  )
  const source = await stepSource(client)
  for (const { child, parent, column } of pointers) {
    // The project's pointer at its version is emptied first.
    if (child === 'project') continue
    // So is that of a party at the upload that opened it (0046): the three tables stand in a ring.
    if (`${child}.${column}` === 'party.import_run_id' && source.includes(LETS_GO)) continue
    if (child !== parent) {
      if (order.indexOf(child) > order.indexOf(parent)) problems.push(`${child}: after ${parent}`)
    } else if (
      !new RegExp(
        `from public\\.${child} as c\\s+where c\\.project_id = v_id and c\\.${column} = t\\.id`,
      ).test(source)
    ) {
      problems.push(`${child}: points at itself through ${column}`)
    }
  }
  return problems
}
