/** Which cells an upload wrote and another operation changed since (decision 0034 §2, going on after a break). */
import type { JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { CREATED } from '../../access/marks-of-change.ts'
import { inProject } from '../../access/sql-parts.ts'
import { rolePathOf } from '../model/change-path.ts'
import { ownField } from '../model/paths.ts'
import type { RecordModel } from '../model/types.ts'
import type { RecordWriter } from '../write/writer.ts'

interface ChangeRow {
  readonly id: string
  readonly path: string
  readonly item: string | null
  readonly link: string | null
  readonly value: JsonValue | null
  readonly isOwn: boolean
}

const positionOf = (value: JsonValue | null): unknown =>
  isObject(value) ? value['position'] : undefined

export type Since = (id: string, path: string) => boolean

/** `operationId`: that of the upload; what undid a part of it is its own as well. */
export async function changedSince(
  tx: ScopedDb,
  { at }: RecordWriter,
  model: RecordModel,
  operationId: string,
  ids: readonly string[],
): Promise<Since> {
  if (ids.length === 0) return () => false
  const { rows } = await sql<ChangeRow>`
    with own as materialized (
      select o.id from operation o
       where (o.id = ${operationId}::uuid or o.reverts_operation_id = ${operationId}::uuid)
         and ${inProject('o', at)})
    select c.record_id as id, c.path, c.item, c.link_id as link,
           coalesce(c.new_value, c.old_value) as value,
           c.operation_id in (select own.id from own) as "isOwn"
      from record_change c
     where c.record_id = any (${ids}::uuid[]) and ${inProject('c', at)}
     order by c.seq`.execute(tx)
  const byRecord = Map.groupBy(rows, ({ id }) => id)
  return (id, path) => {
    const found = ownField(model, path)
    if (found === null) return false
    const { field, item, index } = found
    const at = (byRecord.get(id) ?? []).filter((row) => {
      if (rolePathOf(row) !== field.path) return false
      if (item !== null) return row.item === item
      if (index === null) return true
      // a text says its place itself, a link in its value
      return row.link === null ? row.item === String(index) : positionOf(row.value) === index
    })
    return at.at(-1)?.isOwn === false && at.some(({ isOwn }) => isOwn)
  }
}

/** Of these the records the operations opened. */
export async function openedIn(
  tx: ScopedDb,
  { at }: RecordWriter,
  operations: readonly string[],
  ids: readonly string[],
): Promise<ReadonlySet<string>> {
  if (ids.length === 0 || operations.length === 0) return new Set()
  const { rows } = await sql<{ id: string }>`
    select c.record_id as id from record_change c
     where c.record_id = any (${ids}::uuid[]) and ${inProject('c', at)} and c.path = ${CREATED}
       and c.operation_id = any (${operations}::uuid[])`.execute(tx)
  return new Set(rows.map(({ id }) => id))
}
