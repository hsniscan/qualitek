// Which rows stop an installation from being undone (decision 0012 §5, step 4). Every project table
// is in exactly one class; the queries of the undo check and of `canRevert` are generated from this
// constant and written nowhere else. A test compares it with the database catalog and with
// db/tests/helpers/install-classes.ts, so a new project table fails the tests until it has a class.
//
// The keys are in query order: cheapest and most likely to stop first.
import { sql, type RawBuilder, type ScopedDb } from '@qualitek/db/query'

export type InstallTableClass =
  /** One row of the project, deleted ones included, stops the undo. */
  | { readonly kind: 'root' }
  /** Cannot have a row without a row of `parent` in the same project, so it is not queried. */
  | { readonly kind: 'dependent'; readonly parent: string }
  /**
   * The installation writes rows here itself. `stops` gives the SQL condition (on alias t) of a row
   * that did not come from an installation or its undoing; null when the check is made elsewhere.
   */
  | { readonly kind: 'written'; readonly stops: StopCondition | null }
  /** What somebody arranged on their own screen: no data of the project, so it stops nothing. */
  | { readonly kind: 'personal' }

/**
 * Takes the project's id for its subqueries. They must name it themselves: with `t.project_id` the
 * planner does not know which project it is, guesses from the average one and may read the whole
 * table.
 */
type StopCondition = (project: RawBuilder<unknown>) => RawBuilder<unknown>

const root: InstallTableClass = { kind: 'root' }
const under = (parent: string): InstallTableClass => ({ kind: 'dependent', parent })

/** A definition_patch row that installs packages or a company template, or undoes either. */
const isInstallPatch = (alias: 't' | 'p'): RawBuilder<unknown> => sql`
  (${sql.ref(`${alias}.base_version_id`)} is null and ${sql.ref(`${alias}.status`)} = 'applied'
   or ${sql.ref(`${alias}.status`)} = 'reverted'
      and ${sql.ref(`${alias}.result_version_id`)} is null)`

export const INSTALL_TABLE_CLASSES: Readonly<Record<string, InstallTableClass>> = {
  record: root,
  party: root,
  invitation: root,
  sequence_counter: root,
  // an upload names the version it was begun by, a mapping the fields of one
  import_run: root,
  import_mapping: root,
  definition_version: {
    kind: 'written',
    stops: () => sql`t.source not in ('package_install', 'template')`,
  },
  // Also a patch that does not have exactly one operation of its own (rule 5): the undo has to point
  // at the installation's one operation, so without it neither `canRevert` nor the undo says yes.
  definition_patch: {
    kind: 'written',
    stops: (project) => sql`
      not ${isInstallPatch('t')}
      or (select count(*) from operation o
           where o.project_id = ${project}
             and o.source_ref = 'definition_patch:' || t.id::text) <> 1`,
  },
  // Not a membership operation either (decision 0013 §11): parties, invitations and members who do
  // not own the account stop the undo in their own tables, while taking an owner out of the company
  // account leaves an operation here and nothing else.
  operation: {
    kind: 'written',
    stops: (project) => sql`
      t.kind <> 'membership' and not exists (select 1 from definition_patch p
                   where p.project_id = ${project} and ${isInstallPatch('p')}
                     and t.source_ref = 'definition_patch:' || p.id::text)`,
  },
  // Active members who do not own the account: app_project_uninstall_roles refuses them (`in_use`),
  // because a handler inside the scope does not read account_member (decision 0011 §4).
  project_member: { kind: 'written', stops: null },
  record_link: under('record'),
  record_assignment: under('record'),
  record_row: under('record'),
  record_key_history: under('record'),
  step_instance: under('record'),
  state_history: under('record'),
  record_change: under('record'),
  step_point: under('step_instance'),
  import_chunk: under('import_run'),
  value_proposal: under('record'),
  view_preference: { kind: 'personal' },
}

type Stops = RawBuilder<{ readonly stops: boolean }>

/** The text comes from the constant above only; the project id is a parameter. */
function stopQuery(table: string, projectId: string, stops: StopCondition | null): Stops {
  const project = sql`${projectId}::uuid`
  const condition = stops === null ? sql`` : sql`and (${stops(project)})`
  return sql<{ readonly stops: boolean }>`
    select exists (select 1 from ${sql.table(table)} t
                    where t.project_id = ${project} ${condition}) as stops`
}

export interface StopQuery {
  readonly table: string
  readonly query: Stops
}

/** One query per root and written table, in the order they run. */
export const stopQueries = (projectId: string): readonly StopQuery[] =>
  Object.entries(INSTALL_TABLE_CLASSES).flatMap(([table, own]): StopQuery[] => {
    if (own.kind === 'root') return [{ table, query: stopQuery(table, projectId, null) }]
    if (own.kind !== 'written' || own.stops === null) return []
    return [{ table, query: stopQuery(table, projectId, own.stops) }]
  })

/** Whether the project holds a row that stops the undo; stops at the first one found. */
export async function holdsOtherRows(tx: ScopedDb, projectId: string): Promise<boolean> {
  for (const { query } of stopQueries(projectId)) {
    const { rows } = await query.execute(tx)
    if (rows[0]?.stops !== false) return true
  }
  return false
}
