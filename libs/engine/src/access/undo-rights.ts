/**
 * What a person needs to undo a change (decision 0019 §6, "Yetki koşulları"), as far as the definition says it: for the
 * list of operations, which shows a button beside each of them. Whether it goes for every record of the operation is
 * asked when it is undone (records/undo/rights.ts); so a closed button is true, and an open one may still be refused.
 */
import { sql } from '@qualitek/db/query'
import type { CompiledRecords } from '../records/model/types.ts'
import { approvalPath } from '../records/model/change-path.ts'
import { mayApproveSome } from './approve.ts'
import type { Doubts } from './change-filter.ts'
import { ruledUndo } from './fill-rights.ts'
import type { RuledUndo } from './fill-rights.ts'
import { ASSIGNED, CREATED, DELETED } from './marks-of-change.ts'
import { inProject } from './sql-parts.ts'
import type { Condition, InProject } from './sql-parts.ts'
import type { Access } from './types.ts'

export interface UndoAsker {
  readonly access: Access
  readonly userId: string
  /**
   * `doubts`: without them nobody is told of an approval, nor finds it again to undo it. `types` and `fills`: without
   * them nothing says of a value that only a rule writes it.
   */
  readonly models: Pick<CompiledRecords, 'doubts'> &
    Partial<Pick<CompiledRecords, 'types' | 'fills'>>
}

/** So many changes of an operation are looked at: one operation as a rule does one thing with many records. */
const LOOKED_AT = 200

/** Type and path of a change, as `keyOf` puts them together. */
const keysOf = (type: string, paths: Iterable<string>): readonly string[] =>
  [...paths].map((path) => `${type} ${path}`)

/** The kinds of change the person can undo on no record; `own`: in an operation of their own. */
export function shutKeys(access: Access, doubts: Doubts, own: boolean): readonly string[] {
  return [...access.compiled.types].flatMap(([type, { allPaths, fields }]) => {
    // what only the engine writes by now does not go back, and nobody needs a right to it
    const engine = new Set(
      [...fields.values()].flatMap((field) =>
        [field, ...field.inner.values()].flatMap((one) =>
          one.engineWritten && one.loaded === undefined ? [one.path] : [],
        ),
      ),
    )
    const writable = new Set(
      (access.record(type, 'update')?.permits ?? []).flatMap((permit) => [
        ...permit.writable,
        // as an upload has written them (decision 0034 §5)
        ...permit.loadable,
      ]),
    )
    const deletes = access.record(type, 'delete') !== null
    const opens = own && access.record(type, 'create') !== null
    return keysOf(type, [
      ...[...allPaths].filter((path) => !writable.has(path) && !engine.has(path)),
      ...(doubts.get(type) ?? [])
        .filter((doubt) => !mayApproveSome(access, type, doubt))
        .map(({ key }) => approvalPath(key)),
      ...(deletes ? [] : [DELETED]),
      ...(deletes || opens ? [] : [CREATED]),
      ...(access.record(type, 'assign') === null ? [ASSIGNED] : []),
    ])
  })
}

/**
 * Whether one of the first changes of the operation is of a kind the person can undo on no record. What the engine
 * wrote goes back with the rest and is not asked; nor are the values of a record the operation opened. But where rules
 * alone have written into a record, whoever undoes it is asked whether they may put the rules to it (fill-rights.ts).
 */
export function closedToUndo(
  operation: string,
  { access, userId, models }: UndoAsker,
  at: InProject,
): Condition {
  const o = sql.id(operation)
  const { types, fills, doubts } = models
  const ruled =
    types === undefined || fills === undefined ? null : ruledUndo(access, { types, fills })
  const shut = (own: boolean): Condition =>
    sql<boolean>`(c.record_type || ' ' || c.path) = any(${[...shutKeys(access, doubts, own)]}::text[])`
  // the history of a record begins with its opening, so one row says it; by the operation all of its changes were read
  const opened = sql<boolean>`(
    select m.operation_id from record_change m
     where m.record_id = c.record_id and ${inProject('m', at)} order by m.seq limit 1) = ${o}.id`
  const byPerson = sql<boolean>`not c.by_engine
       and case when ${o}.actor_id = ${userId}::uuid then ${shut(true)} else ${shut(false)} end
       and (c.path like '@%' or not ${opened})`
  // only of what the rules were put to, and of its undoing: any other operation has a person in each of its records
  const byRules = ({ types, shut: closedPaths }: RuledUndo): Condition => sql<boolean>`
       ${o}.kind in ('rule_apply', 'revert') and c.by_engine
       and (c.record_type <> all(${[...types]}::text[])
         or (c.record_type || ' ' || c.path) = any(${[...closedPaths]}::text[]))
       and not exists (
         select 1 from record_change typed
          where typed.record_id = c.record_id and typed.operation_id = ${o}.id and ${inProject('typed', at)}
            and not typed.by_engine)`
  const closed = ruled === null ? byPerson : sql<boolean>`((${byPerson}) or (${byRules(ruled)}))`
  return sql<boolean>`exists (
    select 1 from (select c.record_id, c.record_type, c.path, c.by_engine from record_change c
                    where c.operation_id = ${o}.id and ${inProject('c', at)} limit ${LOOKED_AT} offset 0) c
     where ${closed})`
}
