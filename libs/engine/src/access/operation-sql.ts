/**
 * What the two stages of the list of operations have in common (decision 0014 §8 rule 7, 0019 §8): which operations a
 * person is shown, and of how many records.
 *
 * The changes of an operation are read in a select of their own that ends with `offset 0`, wherever they are read: for
 * the operations asked one by one, for those asked with sets, and to count. What is asked of the records stands
 * outside of it. Otherwise the database joins the whole history with the records first; that took 10 to 20 seconds
 * where large operations stand near the top.
 */
import { sql } from '@qualitek/db/query'
import { armsOf } from './change-filter.ts'
import type { Doubts } from './change-filter.ts'
import { ASSIGNED } from './marks-of-change.ts'
import { readGrants } from './read-grants.ts'
import { both, either, inProject } from './sql-parts.ts'
import { closedToUndo } from './undo-rights.ts'
import type { UndoAsker } from './undo-rights.ts'
import type { Condition, Fragment, InProject } from './sql-parts.ts'
import type { Access, PeopleLevel } from './types.ts'

/** `revert` is asked apart: what it undoes decides. */
const RECORD_KINDS = ['edit', 'bulk_edit', 'import', 'rule_apply']
/** Those that write many records at once: the list of the page has them alone (decision 0029 §6). */
const BULK_KINDS = ['bulk_edit', 'import', 'rule_apply']

export interface Viewer {
  readonly access: Access
  readonly people: PeopleLevel
}

/** Type and path of a change in one text: the first question about it, answered without its record. */
export const keyOf = (type: string, path: string): string => `${type} ${path}`
export const KEY = sql`(c.record_type || ' ' || c.path)`

/** Every kind of change the person can be told of on some record. */
export function toldKeys(access: Access, doubts: Doubts): readonly string[] {
  const keys = readGrants(access).flatMap((read) => [
    ...armsOf(read, doubts)
      .flatMap(({ open, closable }) => [...open, ...closable.flatMap(({ paths }) => paths)])
      .map((path) => keyOf(read.type, path)),
    keyOf(read.type, ASSIGNED),
  ])
  return [...new Set(keys)]
}

/** The changes `c` where the condition holds, of the kinds the person can be told of. */
export const changesWhere = (
  condition: Condition,
  keys: readonly string[],
  at: InProject,
): Fragment => sql`(
  select c.operation_id, c.record_id, c.record_type, c.path, c.link_id, c.old_value, c.new_value
    from record_change c
   where ${condition} and ${inProject('c', at)} and ${KEY} = any(${[...keys]}::text[]) offset 0) c`

export const changesOf = (operation: Fragment, keys: readonly string[], at: InProject): Fragment =>
  changesWhere(sql<boolean>`c.operation_id = ${operation}`, keys, at)

/** How one stage finds the changes the person is told of. */
export interface Stage {
  /** `from ... where ...`: the changes `c` of an operation, asked for everything but the target of a link. */
  readonly told: (operation: Fragment) => Fragment
  readonly target: (link: Fragment) => Condition
}

/** Of a change `c`: that it is about no link, or about one whose target is seen. */
export const hasTarget = (target: Stage['target']): Condition =>
  sql<boolean>`(c.link_id is null or ${target(sql`c.link_id`)})`

export const isTold = ({ told, target }: Stage, operation: Fragment): Condition =>
  sql<boolean>`exists (select 1 ${told(operation)} and ${hasTarget(target)})`

const undoesOneOf = (alias: string, kinds: readonly string[], at: InProject): Condition => {
  const o = sql.id(alias)
  return sql<boolean>`(${o}.kind = 'revert' and exists (
    select 1 from operation b
     where b.id = ${o}.reverts_operation_id and ${inProject('b', at)} and b.kind = any(${[...kinds]}::text[])))`
}

/** An operation on the definition is undone on the screen of the roles, and what it is about decides who sees it. */
export const undoesDefinition = (alias: string, at: InProject): Condition =>
  undoesOneOf(alias, ['definition_change'], at)

/** An import, or the undoing of one. It is undone part by part, and what was undone is not done again (0034 §2). */
export const isOfImport = (alias: string, at: InProject): Condition =>
  sql<boolean>`(${sql.id(alias)}.kind = 'import' or ${undoesOneOf(alias, ['import'], at)})`

/** An operation on many records at once, or the undoing of one. */
export const isBulk = (alias: string, at: InProject): Condition =>
  sql<boolean>`(${sql.id(alias)}.kind = any(${[...BULK_KINDS]}::text[])
    or ${undoesOneOf(alias, BULK_KINDS, at)})`

/** The operations of this alias the person sees; `changed` is asked of those on records only. */
export function shown(
  { access, people }: Viewer,
  alias: string,
  changed: Condition,
  at: InProject,
): Condition {
  const kind = sql`${sql.id(alias)}.kind`
  const undoes = undoesDefinition(alias, at)
  const onRecords = sql<boolean>`(${kind} = any(${RECORD_KINDS}::text[])
    or (${kind} = 'revert' and not ${undoes}))`
  return either([
    ...(people === null ? [] : [sql<boolean>`${kind} = 'membership'`]),
    ...(access.definition === 'none' ? [] : [sql<boolean>`${kind} = 'definition_change'`, undoes]),
    both(onRecords, changed),
  ])
}

export const operations = (condition: Condition, limit: number, at: InProject): Fragment => sql`
  select o.id, o.kind, o.actor_id, o.actor_party_id, o.started_at, o.reverts_operation_id, o.detail, o.record_count
    from operation o where ${inProject('o', at)} and ${condition} order by o.id desc limit ${limit}`

/**
 * The page with what is told of each operation. A record is counted when one of its changes is told. The target of a
 * link is asked last and only for a record that nothing else shows: an import has more links than records.
 *
 * `reverts_shown` is the operation that was undone, if the person sees that one too: whoever is told that records were
 * thrown away again may not be told of the import that made them, and its id tells when that was.
 */
export const counted = (
  page: Fragment,
  viewer: Viewer & UndoAsker,
  stage: Stage,
  at: InProject,
): Fragment => sql`
  select p.*, ${closedToUndo('p', viewer, at)} as closed,
         (select back.id from operation back
           where back.id = p.reverts_operation_id and ${inProject('back', at)}
             and ${shown(viewer, 'back', isTold(stage, sql`back.id`), at)}) as reverts_shown,
         ${undoesDefinition('p', at)} as of_definition, ${isOfImport('p', at)} as of_import,
         exists (select 1 from operation u where u.reverts_operation_id = p.id and ${inProject('u', at)}) as undone,
         (select count(*)::int from (
            select c.record_id, bool_or(c.link_id is null) as plain,
                   array_agg(c.link_id) filter (where c.link_id is not null) as links
              ${stage.told(sql`p.id`)} group by c.record_id offset 0) d
           where d.plain or exists (
             select 1 from unnest(d.links) l (id) where ${stage.target(sql`l.id`)})) as records
    from (${page}) p order by p.id desc`
