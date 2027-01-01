// The database side of the revert guard (decision 0012 §5, step 4). Undoing an installation is
// refused while the project holds data. Every project table is in one of four classes: a root
// whose single row blocks the revert, a table that cannot hold a row without a parent row of the
// same project (never queried: when its parent is empty, so is it), a table the installation
// itself writes, or one whose rows are no data of the project and block nothing (never queried). The API keeps the classes with their conditions in INSTALL_TABLE_CLASSES (3c-3)
// and builds its queries from it; this list is what the migrations promise about them, checked
// against the catalog: the foreign keys behind "dependent" and the indexes behind the queries.
import type pg from 'pg'
import { listProjectTables } from './catalog.ts'

export type InstallClass =
  | { readonly kind: 'root' }
  | { readonly kind: 'written' }
  | { readonly kind: 'personal' }
  | { readonly kind: 'dependent'; readonly parent: string }

const root: InstallClass = { kind: 'root' }
const written: InstallClass = { kind: 'written' }
const under = (parent: string): InstallClass => ({ kind: 'dependent', parent })

export const INSTALL_CLASSES: Readonly<Record<string, InstallClass>> = {
  record: root,
  party: root,
  invitation: root,
  sequence_counter: root,
  import_run: root,
  import_mapping: root,
  definition_version: written,
  definition_patch: written,
  operation: written,
  project_member: written,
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

/**
 * Whether the catalog holds a foreign key child (column, project_id) -> parent (id, project_id)
 * with both child columns NOT NULL, validated and enforced: then a child row cannot exist without
 * a parent row in the same project.
 */
async function bindsToParent(
  client: pg.ClientBase,
  child: string,
  parent: string,
): Promise<boolean> {
  const r = await client.query<{ bound: boolean }>(
    `select exists (
       select 1 from pg_constraint k
        where k.contype = 'f' and k.convalidated and k.conenforced
          and k.conrelid = to_regclass($1) and k.confrelid = to_regclass($2)
          and cardinality(k.conkey) = 2
          and (select array_agg(a.attname::text order by a.attname)
                 from pg_attribute a
                where a.attrelid = k.confrelid and a.attnum = any(k.confkey))
              = array['id', 'project_id']
          and exists (select 1 from unnest(k.conkey, k.confkey) u(child, parent)
                        join pg_attribute c on c.attrelid = k.conrelid and c.attnum = u.child
                        join pg_attribute p on p.attrelid = k.confrelid and p.attnum = u.parent
                       where c.attname = 'project_id' and p.attname = 'project_id')
          and (select bool_and(a.attnotnull) from pg_attribute a
                where a.attrelid = k.conrelid and a.attnum = any(k.conkey))) as bound`,
    [child, parent],
  )
  return r.rows[0]?.bound === true
}

/** Whether a valid, whole-table (not partial) btree index starts with project_id. */
async function hasProjectIndex(client: pg.ClientBase, table: string): Promise<boolean> {
  const r = await client.query<{ found: boolean }>(
    `select exists (
       select 1 from pg_index i
         join pg_class c on c.oid = i.indexrelid
         join pg_am m on m.oid = c.relam and m.amname = 'btree'
         join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
        where i.indrelid = to_regclass($1) and i.indisvalid and i.indpred is null
          and a.attname = 'project_id') as found`,
    [table],
  )
  return r.rows[0]?.found === true
}

/**
 * One problem per broken promise: a project table without a class or a class without a table, a
 * dependent table whose foreign key does not bind it, a parent chain that does not end in a root,
 * and a table that is not dependent without an index on project_id.
 */
export async function installClassProblems(
  client: pg.ClientBase,
  classes: Readonly<Record<string, InstallClass>> = INSTALL_CLASSES,
): Promise<readonly string[]> {
  const tables = new Set(await listProjectTables(client))
  const problems: string[] = []
  for (const table of tables) {
    if (!(table in classes)) problems.push(`${table}: sınıfı yok / project table without a class`)
  }
  for (const [table, own] of Object.entries(classes)) {
    if (!tables.has(table)) {
      problems.push(`${table}: sınıfı var ama proje tablosu değil / not a project table`)
      continue
    }
    if (own.kind !== 'dependent') {
      if (!(await hasProjectIndex(client, table))) {
        problems.push(`${table}: project_id ile başlayan dizin yok / no index on project_id`)
      }
      continue
    }
    if (!(await bindsToParent(client, table, own.parent))) {
      problems.push(`${table}: ${own.parent} satırına zorunlu bağı yok / not bound to its parent`)
    }
    const seen = new Set([table])
    let above = own.parent
    for (let next = classes[above]; next?.kind === 'dependent' && !seen.has(above);) {
      seen.add(above)
      above = next.parent
      next = classes[above]
    }
    if (classes[above]?.kind !== 'root') {
      problems.push(`${table}: üst zinciri kök tabloda bitmiyor / chain does not end in a root`)
    }
  }
  return problems
}
