/**
 * The rows behind the records that are read (decision 0019 §1, §7): the records themselves, then for all of them
 * together the rows of their tables and their links, level after level as far as fields past a link are wanted. The
 * number of statements hangs on the fields and not on how many records there are.
 */
import type { JsonObject } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { RawBuilder, ScopedDb } from '@qualitek/db/query'
import type { RecordGrant, ReferenceGrant, SeeAction } from '../../access/grant.ts'
import { markedRows, markedTargets } from '../../access/marked-rows.ts'
import type { MarkedRow, RowsAsked, TargetRow } from '../../access/marked-rows.ts'
import type { RowMarks } from '../../access/row-marks.ts'
import type { RowCan } from '../../access/row-rights.ts'
import { rowViews } from '../../access/row-view.ts'
import { inProject, isLive } from '../../access/sql-parts.ts'
import type { InProject } from '../../access/sql-parts.ts'
import type { Access } from '../../access/types.ts'
import type { CompiledRecords } from '../model/types.ts'
import type { Wanted } from './wanted.ts'

export interface RecordReader {
  readonly access: Access
  readonly models: CompiledRecords
  /** Whoever asks: of what they did themselves they are always told. */
  readonly userId: string
  readonly at: InProject
}

/** The columns of a record its values are made of. */
export interface StoredRecord {
  readonly id: string
  readonly type: string
  readonly key: string
  readonly version: number
  readonly data: JsonObject
  readonly created_at: Date
  readonly created_by: string
  /** The company of whoever opened it, on that day. */
  readonly opened_for: string | null
  readonly updated_at: Date
  readonly updated_by: string
}

export interface StoredRow {
  readonly record_id: string
  readonly field: string
  readonly row_key: string
  readonly data: JsonObject
}

/** A link of a record that was read. */
export interface LoadedLink<A extends SeeAction> {
  readonly link: string
  readonly position: number
  readonly through: JsonObject
  readonly target: { readonly id: string; readonly key: string; readonly deleted: boolean }
  readonly marks: RowMarks<`reference_${A}`> | null
  /** The record it points to, when fields of it are wanted and the person sees it. */
  readonly record: LoadedRecord<A> | null
}

export interface LoadedRecord<A extends SeeAction> {
  readonly stored: StoredRecord
  readonly wanted: Wanted
  /** By field. */
  readonly rows: ReadonlyMap<string, readonly StoredRow[]>
  readonly links: ReadonlyMap<string, readonly LoadedLink<A>[]>
}

interface LinkRow extends TargetRow {
  readonly link: string
  readonly from_id: string
  readonly field: string
  readonly position: number
  readonly through: JsonObject | null
  readonly target_key: string
  readonly target_deleted: boolean
  /** Null when no field of any target is wanted. The times come as text: it is one JSON value. */
  readonly target: Omit<StoredRecord, 'created_at' | 'updated_at'> & {
    readonly created_at: string
    readonly updated_at: string
  }
}

/** By their names in a StoredRecord. */
const COLUMNS = {
  ...{ id: 'id', type: 'type', key: 'key', version: 'version', data: 'data' },
  ...{ created_at: 'created_at', created_by: 'created_by', opened_for: 'created_party_id' },
  ...{ updated_at: 'updated_at', updated_by: 'updated_by' },
} as const satisfies Readonly<Record<keyof StoredRecord, string>>

const storedColumns = (alias: string): RawBuilder<unknown> =>
  sql.join(
    Object.entries(COLUMNS).map(
      ([name, column]) => sql`${sql.ref(`${alias}.${column}`)} as ${sql.id(name)}`,
    ),
  )
/** Of a target as one value: its columns stand beside those of the link. */
const asOneValue = (alias: string): RawBuilder<unknown> =>
  sql`jsonb_build_object(${sql.join(
    Object.entries(COLUMNS).flatMap(([name, column]) => [
      sql.lit(name),
      sql.ref(`${alias}.${column}`),
    ]),
  )})`

/** A record that is seen, with what is wanted of it. */
interface Asked {
  readonly stored: StoredRecord
  readonly wanted: Wanted
}

const fieldsOf = (
  { access }: RecordReader,
  { stored: { type }, wanted }: Asked,
  kind: 'link' | 'table',
): readonly { readonly name: string; readonly to: string | undefined }[] =>
  [...wanted.keys()].flatMap((name) => {
    const field = access.compiled.types.get(type)?.fields.get(name)
    return field?.kind === kind && !field.engineWritten ? [{ name, to: field.to }] : []
  })

async function tableRows(
  tx: ScopedDb,
  reader: RecordReader,
  all: readonly Asked[],
): Promise<readonly StoredRow[]> {
  const fields = all.flatMap((one) => fieldsOf(reader, one, 'table').map(({ name }) => name))
  if (fields.length === 0) return []
  const { rows } = await sql<StoredRow>`
    select w.record_id, w.field, w.row_key, w.data from record_row w
     where w.record_id = any (${all.map(({ stored }) => stored.id)}::uuid[])
       and w.field = any (${[...new Set(fields)]}::text[])
       and ${inProject('w', reader.at)} and ${isLive('w')}
     order by w.record_id, w.field, w.position, w.id`.execute(tx)
  return rows
}

type Grants<A extends SeeAction> = ReadonlyMap<string, ReferenceGrant<A>>

async function linkRows<A extends SeeAction>(
  tx: ScopedDb,
  reader: RecordReader,
  all: readonly Asked[],
  { fields, grants }: { readonly fields: readonly string[]; readonly grants: Grants<A> },
): Promise<readonly MarkedRow<LinkRow, LoadedLink<A>['marks']>[]> {
  if (fields.length === 0) return []
  const wantsMore = all.some(({ wanted }) =>
    [...wanted.values()].some(({ target }) => target !== null),
  )
  const columns = sql`l.id as link, l.from_id, l.field, l.position, l.through, t.key as target_key,
    t.deleted_at is not null as target_deleted,
    ${wantsMore ? asOneValue('t') : sql`null::jsonb`} as target`
  const from = all.map(({ stored }) => stored.id)
  return markedTargets<LinkRow, A>(tx, grants, { from, fields, columns }, reader.at)
}

const fromJson = ({ created_at, updated_at, ...rest }: LinkRow['target']): StoredRecord => ({
  ...rest,
  created_at: new Date(created_at),
  updated_at: new Date(updated_at),
})

interface FoundLink<A extends SeeAction> {
  readonly asked: Asked
  readonly field: string
  readonly link: Omit<LoadedLink<A>, 'record'>
  /** What is wanted of the record it points to; null: nothing, or it is not seen. */
  readonly next: Asked | null
}

/** The links of the records that were asked for, each with the marks of its target. */
async function linksOf<A extends SeeAction>(
  tx: ScopedDb,
  reader: RecordReader,
  action: A,
  all: readonly Asked[],
): Promise<readonly FoundLink<A>[]> {
  const fields = all.flatMap((one) => fieldsOf(reader, one, 'link'))
  const types = new Set(fields.flatMap(({ to }) => to ?? []))
  const grants: Grants<A> = new Map(
    [...types].flatMap((type) => {
      const grant = reader.access.reference(type, action)
      return grant === null ? [] : [[type, grant] as const]
    }),
  )
  const views = new Map([...grants].map(([type, grant]) => [type, rowViews(grant)]))
  const names = [...new Set(fields.map(({ name }) => name))]
  const rows = Map.groupBy(
    await linkRows(tx, reader, all, { fields: names, grants }),
    ({ row }) => row.from_id,
  )
  return all.flatMap((asked) => {
    const own = new Map(fieldsOf(reader, asked, 'link').map(({ name, to }) => [name, to]))
    return (rows.get(asked.stored.id) ?? []).flatMap(({ row, marks }): readonly FoundLink<A>[] => {
      if (!own.has(row.field)) return []
      // nothing in the tables keeps a link from pointing to a record of another type: that one is shown to nobody,
      // and what became of it is not told either
      const isOfType = row.target_type === own.get(row.field)
      const known = isOfType ? marks : null
      const isSeen = known !== null && views.get(row.target_type)?.(known) != null
      const target = asked.wanted.get(row.field)?.target ?? null
      return [
        {
          ...{ asked, field: row.field },
          link: {
            ...{ link: row.link, position: row.position, through: row.through ?? {}, marks: known },
            target: {
              id: row.target_id,
              key: row.target_key,
              deleted: isOfType && row.target_deleted,
            },
          },
          next: isSeen && target !== null ? { stored: fromJson(row.target), wanted: target } : null,
        },
      ]
    })
  })
}

/**
 * What belongs to the records, in their order. The same record may stand among them more than once, with other fields
 * wanted: it was reached in two ways.
 */
async function loadLevel<A extends SeeAction>(
  tx: ScopedDb,
  reader: RecordReader,
  action: A,
  all: readonly Asked[],
): Promise<readonly LoadedRecord<A>[]> {
  if (all.length === 0) return []
  const rows = Map.groupBy(await tableRows(tx, reader, all), (row) => row.record_id)
  const links = await linksOf(tx, reader, action, all)
  const further = links.flatMap(({ next }) => next ?? [])
  const loaded = await loadLevel(tx, reader, action, further)
  const recordOf = new Map(further.map((next, n) => [next, loaded[n] ?? null]))
  const linksBy = Map.groupBy(links, ({ asked }) => asked)
  return all.map((asked) => {
    const byField = Map.groupBy(linksBy.get(asked) ?? [], ({ field }) => field)
    return {
      ...asked,
      rows: Map.groupBy(rows.get(asked.stored.id) ?? [], ({ field }) => field),
      links: new Map(
        [...byField].map(([field, own]) => [
          field,
          own.map(({ link, next }) => ({
            ...link,
            record: next === null ? null : (recordOf.get(next) ?? null),
          })),
        ]),
      ),
    }
  })
}

export interface MarkedRecord<A extends SeeAction> {
  readonly record: LoadedRecord<A>
  readonly marks: RowMarks<A>
  readonly can: RowCan | null
}

/**
 * Those of the records the person sees, each once and in the order of their ids. What they are linked to is seen by the
 * same action: an export shows of it what may be exported.
 */
export async function loadRecords<A extends SeeAction>(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<A>,
  {
    ids,
    wanted,
    bin,
  }: Pick<RowsAsked, 'ids' | 'bin'> & {
    readonly wanted: Wanted
  },
): Promise<readonly MarkedRecord<A>[]> {
  if (ids.length === 0) return []
  const columns = storedColumns('r')
  const { access, at } = reader
  const rows = await markedRows<StoredRecord, A>(tx, grant, { ids, columns, bin }, at, access)
  const byId = new Map(rows.map((one) => [one.row.id, one]))
  const seen = [...new Set(ids)].flatMap((id) => byId.get(id) ?? [])
  const asked = seen.map(({ row }) => ({ stored: row, wanted }))
  const loaded = await loadLevel(tx, reader, grant.action, asked)
  return loaded.flatMap((record, n) => {
    const own = seen[n]
    return own === undefined ? [] : [{ record, marks: own.marks, can: own.can }]
  })
}
