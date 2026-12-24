/**
 * The records a request names as they stand (decision 0019 §4 step 5): read once for all of them, after they are locked
 * and in statements of their own.
 */
import type { JsonObject } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RowTargets } from '../../access/row-rights.ts'
import type { RowView } from '../../access/row-view.ts'
import { both, inProject, isDeleted, isLive } from '../../access/sql-parts.ts'
import { namedRows } from '../../access/write-rows.ts'
import { readChange, writeChange } from '../model/change-path.ts'
import { knownRecords } from './facts.ts'
import type { RecordWriter } from './writer.ts'

export interface StandingLink {
  readonly id: string
  readonly field: string
  readonly target: string
  readonly targetKey: string
  readonly position: number
  readonly through: JsonObject
  /** The person sees what it points to, and so the link; of another one they are told only that there is one. */
  readonly isSeen: boolean
}

export interface StandingTableRow {
  readonly id: string
  readonly field: string
  readonly rowKey: string
  readonly position: number
  readonly data: JsonObject
}

interface Stored {
  readonly id: string
  readonly type: string
  readonly key: string
  readonly version: number
  readonly data: JsonObject
}

/** A record the person sees, there or in the bin. */
export interface Standing extends Stored {
  readonly inBin: boolean
  readonly view: RowView
  readonly targets: RowTargets
  /** Every live link, by field and place; null: nothing the request does asks for them, and they were not read. */
  readonly links: readonly StandingLink[] | null
  /** The same of the rows of its tables. */
  readonly rows: readonly StandingTableRow[] | null
}

export interface StandingAsked {
  /** Record type -> the records the request names of it. */
  readonly ids: ReadonlyMap<string, readonly string[]>
  /** Those of them whose links, and whose table rows, are asked for. */
  readonly links: readonly string[]
  readonly rows: readonly string[]
}

export interface LinkRow {
  readonly id: string
  readonly from: string
  readonly field: string
  readonly target: string
  readonly position: number
  readonly through: JsonObject
}

export const LINK_COLUMNS = sql`l.id, l.from_id as "from", l.field, l.to_id as target, l."position",
           coalesce(l.through, '{}'::jsonb) as through`

/** Every live link of the records, by `typeOf` the type of each. */
export async function liveLinks(
  tx: ScopedDb,
  writer: RecordWriter,
  typeOf: ReadonlyMap<string, string>,
): Promise<ReadonlyMap<string, readonly StandingLink[]>> {
  if (typeOf.size === 0) return new Map()
  const { rows } = await sql<LinkRow>`
    select ${LINK_COLUMNS} from record_link l
     where l.from_id = any (${[...typeOf.keys()]}::uuid[]) and ${both(inProject('l', writer.at), isLive('l'))}
     order by l.from_id, l.field, l."position", l.id`.execute(tx)
  // put together here: joined in the statement each link was looked for among all targets
  const targets = await knownRecords(tx, writer, [...new Set(rows.map(({ target }) => target))])
  const links = rows.map(({ from, ...link }) => {
    const target = targets.get(link.target)
    const field = writer.models.types.get(typeOf.get(from) ?? '')?.fields.get(link.field)
    // nothing in the tables keeps a link from pointing to a record of another type: that one is shown to nobody
    const isSeen = target?.isSeen === true && field?.type === 'link' && field.to === target.type
    return { from, link: { ...link, targetKey: target?.key ?? '', isSeen } }
  })
  const byRecord = Map.groupBy(links, ({ from }) => from)
  return new Map([...byRecord].map(([id, all]) => [id, all.map(({ link }) => link)]))
}

export async function liveRows(
  tx: ScopedDb,
  { at }: RecordWriter,
  ids: readonly string[],
): Promise<ReadonlyMap<string, readonly StandingTableRow[]>> {
  if (ids.length === 0) return new Map()
  const { rows } = await sql<StandingTableRow & { of: string }>`
    select w.id, w.record_id as "of", w.field, w.row_key as "rowKey", w."position", w.data from record_row w
     where w.record_id = any (${ids}::uuid[]) and ${both(inProject('w', at), isLive('w'))}
     order by w.record_id, w.field, w."position", w.id`.execute(tx)
  return Map.groupBy(rows, ({ of }) => of)
}

/** By their ids; one the person does not see is not among them. */
export async function readStanding(
  tx: ScopedDb,
  writer: RecordWriter,
  asked: StandingAsked,
): Promise<ReadonlyMap<string, Standing>> {
  const { access, at } = writer
  const columns = sql`r.id, r.type, r.key, r.version, r.data`
  const found: Omit<Standing, 'links' | 'rows'>[] = []
  for (const [type, ids] of asked.ids)
    for (const { row, inBin, view, targets } of await namedRows<Stored>(
      ...([tx, access, type, { ids, columns }, at] as const),
    )) {
      const { id, key, version, data } = row
      found.push({ id, type, key, version, data, inBin, view, targets })
    }
  const typeOf = new Map([...asked.ids].flatMap(([type, ids]) => ids.map((id) => [id, type])))
  const withLinksOf = new Map(asked.links.map((id) => [id, typeOf.get(id) ?? '']))
  const [links, rows] = [
    await liveLinks(tx, writer, withLinksOf),
    await liveRows(tx, writer, asked.rows),
  ]
  const [withLinks, withRows] = [new Set(asked.links), new Set(asked.rows)]
  return new Map(
    found.map((one) => [
      one.id,
      {
        ...one,
        links: withLinks.has(one.id) ? (links.get(one.id) ?? []) : null,
        rows: withRows.has(one.id) ? (rows.get(one.id) ?? []) : null,
      },
    ]),
  )
}

export interface EndedLink extends StandingLink {
  /** What it points to is still there. */
  readonly isLive: boolean
}

interface EndRow {
  readonly from: string
  readonly operation: string
  readonly path: string
  readonly item: string | null
  readonly linkId: string | null
}

/** Record -> the links that ended with it when it was deleted last. */
async function endedIds(
  tx: ScopedDb,
  { at }: Pick<RecordWriter, 'at'>,
  ids: readonly string[],
): Promise<ReadonlyMap<string, readonly string[]>> {
  const { path } = writeChange({ at: 'deleted' })
  const { rows } = await sql<EndRow>`
    select c.record_id as "from", c.operation_id as operation, c.path, c.item, c.link_id as "linkId"
      from record_change c
     where c.record_id = any (${ids}::uuid[]) and ${inProject('c', at)}
       and case when c.link_id is null then c.path = ${path} and c.new_value = 'true'::jsonb
                else c.by_engine and c.new_value is null end
     order by c.seq`.execute(tx)
  const placed = rows.map((row) => ({ ...row, place: readChange(row)?.at }))
  const last = new Map(
    placed.flatMap(({ from, operation, place }) =>
      place === 'deleted' ? [[from, operation]] : [],
    ),
  )
  const ended = placed.filter(
    ({ from, operation, place }) => place === 'link' && last.get(from) === operation,
  )
  const byRecord = Map.groupBy(ended, ({ from }) => from)
  return new Map([...byRecord].map(([id, all]) => [id, all.flatMap(({ linkId }) => linkId ?? [])]))
}

/**
 * The links that ended with each record when it was deleted last (decision 0019 §4, "Geri getirme"): those the engine
 * ended in that operation. One that a person took away before, or in another deletion, is not among them.
 */
export async function endedWith(
  tx: ScopedDb,
  { at }: Pick<RecordWriter, 'at'>,
  ids: readonly string[],
): Promise<ReadonlyMap<string, readonly EndedLink[]>> {
  const byRecord = ids.length === 0 ? new Map<string, string[]>() : await endedIds(tx, { at }, ids)
  const linkIds = [...byRecord.values()].flat()
  if (linkIds.length === 0) return new Map()
  const { rows: links } = await sql<LinkRow>`
    select ${LINK_COLUMNS} from record_link l
     where l.id = any (${linkIds}::uuid[]) and ${both(inProject('l', at), isDeleted('l'))}
     order by l.from_id, l.field, l."position", l.id`.execute(tx)
  const { rows: targets } = await sql<{ id: string; key: string; isLive: boolean }>`
    select t.id, t.key, t.deleted_at is null as "isLive" from record t
     where t.id = any (${[...new Set(links.map(({ target }) => target))]}::uuid[]) and ${inProject('t', at)}`.execute(
    tx,
  )
  const byId = new Map(targets.map((target) => [target.id, target]))
  const ended = links.map(({ from, ...link }) => {
    const target = byId.get(link.target)
    const isLiveTarget = target?.isLive === true
    return {
      from,
      link: { ...link, targetKey: target?.key ?? '', isSeen: false, isLive: isLiveTarget },
    }
  })
  return new Map(
    [...Map.groupBy(ended, ({ from }) => from)].map(([id, all]) => [
      id,
      all.map(({ link }) => link),
    ]),
  )
}
