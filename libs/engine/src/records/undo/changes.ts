/**
 * What an operation did, record by record (decision 0019 §6): read from its changes, which nobody can change any more.
 * Of each place the first old and the last new value count: an import may write one place twice, and what it left as it
 * was is not undone.
 */
import type { JsonValue } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import { readChange, writeChange } from '../model/change-path.ts'
import type { ChangePlace } from '../model/change-path.ts'
import { sameValue } from '../model/values.ts'
import type { RecordWriter } from '../write/writer.ts'

export type FieldPlace = Exclude<ChangePlace, { readonly at: 'created' | 'deleted' | 'assignment' }>

export interface Change<P = FieldPlace> {
  readonly place: P
  /** As in a role's field list. */
  readonly path: string
  /** Before the operation; null: nothing. */
  readonly old: JsonValue | null
  /** As the operation left it. */
  readonly now: JsonValue | null
  readonly byEngine: boolean
  /** Of its last change. */
  readonly seq: number
}

export interface GivenWork {
  /** Of the row of record_assignment. */
  readonly id: string
  readonly partyId: string
  /** False: the operation ended it. */
  readonly isGiven: boolean
}

/** `both`: deleted or brought back, and changed beside that; only an import could do it. */
export type Kind = 'opened' | 'deleted' | 'restored' | 'changed' | 'both'

export interface Undone {
  readonly id: string
  readonly type: string
  readonly kind: Kind
  /** The change by which the record was opened or brought back. */
  readonly since: number
  /** When that was, in microseconds. */
  readonly sinceTime: number
  /** Places that are no longer as they were before; what the engine did as well. */
  readonly changes: readonly Change[]
  /** Everything somebody wrote, for the rights. */
  readonly asked: readonly Change[]
  /** Whether a field, a link or a table was written at all. */
  readonly isChanged: boolean
  readonly work: readonly GivenWork[]
}

interface Row {
  readonly record: string
  readonly type: string
  readonly path: string
  readonly item: string | null
  readonly linkId: string | null
  readonly old: JsonValue | null
  readonly now: JsonValue | null
  readonly byEngine: boolean
  readonly seq: string
  readonly time: string
}

interface Placed extends Change<ChangePlace> {
  readonly record: string
  readonly type: string
  readonly time: number
}

const COLUMNS = sql`c.record_id as record, c.record_type as type, c.path, c.item, c.link_id as "linkId",
  c.old_value as old, c.new_value as now, c.by_engine as "byEngine", c.seq::text as seq,
  (pg_catalog.date_part('epoch', c.changed_at) * 1000000)::int8::text as time`

/** The same for two changes of one place of a record. */
export const placeName = (place: ChangePlace): string =>
  JSON.stringify(Object.entries(place).sort())

/** One change of each place: from its first old value to its last new one. */
function net(all: readonly Placed[]): readonly Placed[] {
  const byPlace = Map.groupBy(all, ({ place }) => placeName(place))
  return [...byPlace.values()].flatMap((same) => {
    const [first, last] = [same[0], same.at(-1)]
    return first === undefined || last === undefined ? [] : [{ ...last, old: first.old }]
  })
}

const isNet = ({ old, now }: Placed): boolean => !sameValue(old ?? undefined, now ?? undefined)

type At<K extends ChangePlace['at']> = Placed & {
  readonly place: Extract<ChangePlace, { readonly at: K }>
}
const isAt =
  <K extends ChangePlace['at']>(kind: K) =>
  (change: Placed): change is At<K> =>
    change.place.at === kind

const isInField = (change: Placed): change is Placed & Change =>
  !['created', 'deleted', 'assignment'].includes(change.place.at)

function undoneOf(id: string, type: string, all: readonly Placed[]): Undone {
  const nets = net(all)
  const opened = nets.find(isAt('created'))
  const moved = nets.filter(isAt('deleted')).find(isNet)
  const [changes, written] = [nets.filter(isInField), all.filter(isInField)]
  const asked = net(written.filter(({ byEngine }) => !byEngine)).filter(isInField)
  const since = opened ?? moved
  const alone = moved?.now === true ? 'deleted' : 'restored'
  return {
    ...{ id, type, since: since?.seq ?? 0, sinceTime: since?.time ?? 0 },
    kind:
      opened !== undefined
        ? 'opened'
        : moved === undefined
          ? 'changed'
          : asked.length > 0
            ? 'both'
            : alone,
    ...{ changes: changes.filter(isNet), asked, isChanged: written.length > 0 },
    work: nets
      .filter(isAt('assignment'))
      .filter(isNet)
      .flatMap(({ place, old, now }) => {
        const partyId = now ?? old
        const id = place.assignmentId
        return typeof partyId === 'string' ? [{ id, partyId, isGiven: old === null }] : []
      }),
  }
}

/** One transaction of an import: its records, and the first and the last of its changes. */
export interface PartOfOperation {
  readonly records: readonly string[]
  readonly first: number
  readonly last: number
}

/**
 * Of a record the operation opened only that it did: it goes as a whole, and an import has many millions of its values.
 * `part`: nothing but what was written there; between its changes there may be those of others.
 */
export async function changesOfOperation(
  tx: ScopedDb,
  { at }: RecordWriter,
  operationId: string,
  part: PartOfOperation | null = null,
): Promise<readonly Undone[]> {
  const { path } = writeChange({ at: 'created' })
  const inPart =
    part === null
      ? sql``
      : sql` and c.record_id = any (${part.records}::uuid[])
             and c.seq between ${part.first}::int8 and ${part.last}::int8`
  const ofOperation = sql`c.operation_id = ${operationId}::uuid and ${inProject('c', at)}${inPart}`
  const { rows: opened } = await sql<Row>`
    select ${COLUMNS} from record_change c where ${ofOperation} and c.path = ${path}`.execute(tx)
  const ids = opened.map(({ record }) => record)
  const { rows: others } = await sql<Row>`
    select ${COLUMNS} from record_change c
     where ${ofOperation} and c.record_id <> all (${ids}::uuid[]) order by c.seq`.execute(tx)
  const placed = [...opened, ...others].flatMap((row): readonly Placed[] => {
    // what has none of the forms is told to nobody and nothing of it is undone (change-path.ts)
    const place = readChange(row)
    return place === null ? [] : [{ ...row, place, seq: Number(row.seq), time: Number(row.time) }]
  })
  return [...Map.groupBy(placed, ({ record }) => record)].map(([id, all]) =>
    undoneOf(id, all[0]?.type ?? '', all),
  )
}
