/**
 * The history of one record, as one person is told of it (decision 0019 §8): the newest change first, in the order of
 * `seq`, since a clock may go back. What is left out is left out in the statement: with a page that is shorter, or that
 * goes on after a change nobody was told of, the person would learn when that one was made. A change stands here when
 * the list of operations counts it; and a link whose target was deleted since keeps its line for whoever could see it.
 *
 * What the changes are called comes with them (access/past-fields.ts), made from the page as it goes out and from
 * nothing before it: a name that belongs to no change here would tell of one that was left out.
 */
import type { JsonValue } from '@qualitek/definition'
import { get, isObject } from '@qualitek/definition/json'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { actorFor } from '../../access/actor.ts'
import type { OtherPerson } from '../../access/actor.ts'
import { changeFilter } from '../../access/change-filter.ts'
import type { TableRow } from '../../access/column-names.ts'
import type { RecordGrant } from '../../access/grant.ts'
import type { PastFields, PlaceTold } from '../../access/past-fields.ts'
import { seesOtherParties, tellActors, tellPeople } from '../../access/people-of-records.ts'
import type { PersonAsked } from '../../access/people-of-records.ts'
import { both, inProject } from '../../access/sql-parts.ts'
import type { Condition, Fragment } from '../../access/sql-parts.ts'
import { Told } from '../../access/told.ts'
import type { ToldValue } from '../../access/told.ts'
import { namedRows } from '../../access/write-rows.ts'
import { isTextChange, readChange, rolePathOf, writeChange } from '../model/change-path.ts'
import type { ChangePlace } from '../model/change-path.ts'
import { fieldAtPlace } from '../model/place-field.ts'
import { storedValue } from '../model/stored.ts'
import type { Doubt, DoubtAsked, PartField, RecordModel } from '../model/types.ts'
import type { RecordReader } from './load.ts'
import { partiesInKey, shownKey } from './names.ts'
import type { KeyParties } from './names.ts'
import { partiesBy } from './parties.ts'
import type { PartyName } from './parties.ts'

export interface HistoryPage {
  /** 1 to 200. */
  readonly limit: number
  /** `next` of the page before. */
  readonly before?: string | undefined
}

/** A link, as it was: to which record, and in which place. */
export interface PastLink {
  readonly id: string
  /** Null: records of its type have no key. */
  readonly key: string | null
  readonly position: number
  readonly deleted?: true
}

/** There was something, and what it was cannot be said: a file, or a value the field no longer has the type of. */
export interface UnshownValue {
  readonly unshown: true
}
const UNSHOWN: UnshownValue = Object.freeze({ unshown: true })

/** A value of the record, a person or a party, a link, or the place of a table row; null: there was nothing. */
export type PastValue =
  JsonValue | ToldValue | PastLink | UnshownValue | { readonly position: number } | null

export interface PastChange {
  /** As in a role's field list, or @created, @deleted, @assigned_party. */
  readonly path: string
  /** The item of a group, or the row of a table: its item, or the id of a free row. */
  readonly item?: string
  /** The id of the link. */
  readonly link?: string
  readonly old: PastValue
  readonly new: PastValue
  readonly byEngine: boolean
  /**
   * Somebody asked for the value, and whoever did the operation said yes to it (decision 0034 §7): who asked. Null: nobody
   * of the project any more.
   */
  readonly askedBy?: ToldValue | null
  /** The values are texts that do not fit the field (decision 0034 §4a), of a slot of a link too. */
  readonly text?: true
  /**
   * Somebody has said of the doubtful value at `path` that it is right, or taken that back (decision 0034 §4c): `new` is
   * true or null. What it was then is not said: the rule may have asked another field at that time.
   */
  readonly approval?: { readonly rule: string; readonly message: Doubt['message'] }
  /** Of a text in a slot of a link: which one. A link says it itself. */
  readonly position?: number
}

/** Changes of one operation that stand together; a long one goes on in the next page. */
export interface PastOperation {
  readonly operationId: string
  readonly kind: string
  /** Null: nobody of the project any more. */
  readonly actor: ToldValue | null
  readonly at: string
  /** It opened the record, also when its first changes are on the next page. */
  readonly opened?: true
  readonly changes: readonly PastChange[]
}

/** `fields` and `lists`: what the changes of this page are called, and the options they name. */
export interface RecordHistory extends PastFields {
  readonly operations: readonly PastOperation[]
  /** Null: there is nothing older. */
  readonly next: string | null
}

interface Row {
  readonly id: string
  readonly operation: string
  readonly path: string
  readonly item: string | null
  readonly linkId: string | null
  readonly old: JsonValue | null
  readonly now: JsonValue | null
  readonly byEngine: boolean
  readonly at: Date
}
type Placed = Row & { readonly place: ChangePlace }

interface Work {
  readonly tx: ScopedDb
  readonly reader: RecordReader
  readonly grant: RecordGrant<'read'>
  readonly id: string
}

const COLUMNS = sql`c.id, c.seq, c.record_id, c.record_type, c.operation_id, c.path, c.item, c.link_id, c.old_value,
  c.new_value, c.by_engine, c.changed_at`

/** The changes `c` of the record the person is told of; `where`: which of them. */
function changesTold(
  { reader: { access, models, at }, grant, id }: Work,
  where: Condition,
): Fragment {
  const { field, target } = changeFilter(access, grant, models.doubts, at, 'any')
  return sql`
    from (select ${COLUMNS} from record_change c
           where c.record_id = ${id}::uuid and ${both(inProject('c', at), where)} order by c.seq desc offset 0) c
      join record x on x.id = c.record_id and ${inProject('x', at)}
     where ${field('c', 'x')} and (c.link_id is null or ${target(sql`c.link_id`)})`
}

/** Where the page begins; null: that is no change the person was told of. */
async function placeOf(work: Work, before: string): Promise<string | null> {
  const { rows } = await sql<{ seq: string }>`
    select c.seq::text as seq ${changesTold(work, sql<boolean>`c.id = ${before}::uuid`)}`.execute(
    work.tx,
  )
  return rows[0]?.seq ?? null
}

async function readPage(
  work: Work,
  limit: number,
  before: string | null,
): Promise<readonly Placed[]> {
  const older = before === null ? sql<boolean>`true` : sql<boolean>`c.seq < ${before}::int8`
  const { rows } = await sql<Row>`
    select c.id, c.operation_id as operation, c.path, c.item, c.link_id as "linkId", c.old_value as old,
           c.new_value as now, c.by_engine as "byEngine", c.changed_at as at ${changesTold(work, older)}
     order by c.seq desc limit ${limit}`.execute(work.tx)
  return rows.flatMap((row) => {
    const place = readChange(row)
    return place === null ? [] : [{ ...row, place }]
  })
}

/** The field a value belongs to; undefined for a link, a row and a mark, and where the definition has none. */
function valueFieldOf(model: RecordModel | undefined, place: ChangePlace): PartField | undefined {
  const field = fieldAtPlace(model, place)
  const isContainer = field?.type === 'link' || field?.type === 'table' || field?.type === 'group'
  return isContainer ? undefined : field
}

interface LinkedRecord {
  readonly id: string
  readonly type: string
  readonly key: string
  readonly deleted: boolean
}

/** What the page has to know beside its rows, read once for all of them. */
interface Known {
  readonly actors: ReadonlyMap<string, { readonly kind: string; readonly actor: ToldValue | null }>
  readonly askers: ReadonlyMap<string, ToldValue | null>
  readonly people: ReadonlyMap<string, ToldValue | null>
  readonly parties: ReadonlyMap<string, PartyName>
  readonly linked: ReadonlyMap<string, LinkedRecord>
  readonly keyParties: KeyParties
  readonly rows: ReadonlyMap<string, TableRow>
}

const once = (values: readonly string[]): readonly string[] => [...new Set(values)]
const isMember = ({ at }: ChangePlace): boolean => at === 'link' || at === 'groupLink'
const idIn = (value: JsonValue | null): readonly string[] => {
  const id = isObject(value) ? get(value, 'id') : undefined
  return typeof id === 'string' ? [id] : []
}

async function operationsOf(
  { tx, reader: { access, userId, at }, grant }: Work,
  ids: readonly string[],
): Promise<Known['actors']> {
  const { rows } = await sql<{ id: string; kind: string; actor: string; party: string | null }>`
    select o.id, o.kind, o.actor_id as actor, o.actor_party_id as party from operation o
     where o.id = any (${ids}::uuid[]) and ${inProject('o', at)}`.execute(tx)
  // the company of the day: whoever came to us since did the old work for the other one
  const decide = actorFor({ access, userId, seesPeople: seesOtherParties(access, grant.type) })
  const actors = rows.map((row) => ({
    row,
    actor: decide({ userId: row.actor, partyId: row.party }),
  }))
  const tell = await tellActors(
    tx,
    actors.map(({ actor }) => actor),
  )
  return new Map(
    actors.map(({ row, actor }) => [row.id, { kind: row.kind, actor: Told.valueOf(tell(actor)) }]),
  )
}

/** Of the changes that were asked for (proposals/decide.ts), who asked: by operation and place. */
async function askersOf(
  { tx, reader: { access, userId, at }, grant, id }: Work,
  operations: readonly string[],
): Promise<Known['askers']> {
  const { rows } = await sql<{ of: string; path: string; asker: string; party: string | null }>`
    select v.operation_id as of, v.path, v.created_by as asker, v.party_id as party from value_proposal v
     where v.record_id = ${id}::uuid and v.operation_id = any (${operations}::uuid[])
       and v.status = 'accepted' and ${inProject('v', at)}`.execute(tx)
  const decide = actorFor({ access, userId, seesPeople: seesOtherParties(access, grant.type) })
  const askers = rows.map((row) => ({
    at: askedAt(row.of, row.path),
    actor: decide({ userId: row.asker, partyId: row.party }),
  }))
  const tell = await tellActors(
    tx,
    askers.map(({ actor }) => actor),
  )
  return new Map(askers.map(({ at: place, actor }) => [place, Told.valueOf(tell(actor))]))
}

const askedAt = (operation: string, place: string): string => `${operation} ${place}`
/** A place as a proposal names it; null: nothing is asked for there. */
const proposedPlace = (place: ChangePlace): string | null =>
  place.at === 'field'
    ? place.field
    : place.at === 'group'
      ? `${place.groupItem}.${place.part}`
      : null

async function peopleOf(
  { tx, reader, grant: { type }, id: recordId }: Work,
  ids: readonly string[],
): Promise<Known['people']> {
  const asked = once(ids).map((userId): PersonAsked => ({
    ...{ userId, did: 'is named', recordId, type, openedFor: null },
  }))
  const told = await tellPeople(tx, { ...reader, action: 'read' }, asked, reader.at)
  return new Map(asked.map((one) => [one.userId, Told.valueOf(told.get(one))]))
}

async function linkedOf(
  { tx, reader: { at } }: Work,
  ids: readonly string[],
): Promise<Known['linked']> {
  if (ids.length === 0) return new Map()
  const { rows } = await sql<LinkedRecord>`
    select t.id, t.type, t.key, t.deleted_at is not null as deleted from record t
     where t.id = any (${once(ids)}::uuid[]) and ${inProject('t', at)}`.execute(tx)
  return new Map(rows.map((row) => [row.id, row]))
}

/** The rows of the tables, those that were taken out as well. */
async function rowsOf(
  { tx, reader: { at } }: Work,
  ids: readonly string[],
): Promise<Known['rows']> {
  if (ids.length === 0) return new Map()
  const { rows } = await sql<TableRow & { readonly id: string }>`
    select w.id, w.row_key as item, w.position from record_row w
     where w.id = any (${once(ids)}::uuid[]) and ${inProject('w', at)}`.execute(tx)
  return new Map(rows.map(({ id, item, position }) => [id, { item, position }]))
}

async function knownFor(work: Work, rows: readonly Placed[]): Promise<Known> {
  const { reader, grant, tx } = work
  const model = reader.models.types.get(grant.type)
  const valuesOf = (type: 'user' | 'party'): readonly string[] =>
    rows.flatMap(({ place, old, now }) => {
      const field = valueFieldOf(model, place)
      const isParty = type === 'party' && place.at === 'assignment'
      if (field?.type !== type && !isParty) return []
      return [old, now].flatMap((value) => {
        const id = field === undefined ? value : storedValue(field, value ?? undefined)
        return typeof id === 'string' ? [id] : []
      })
    })
  const targets = rows.flatMap(({ place, old, now }) =>
    isMember(place) ? [...idIn(old), ...idIn(now)] : [],
  )
  const linked = await linkedOf(work, targets)
  return {
    linked,
    actors: await operationsOf(work, once(rows.map(({ operation }) => operation))),
    askers: await askersOf(work, once(rows.map(({ operation }) => operation))),
    people: await peopleOf(work, valuesOf('user')),
    parties: await partiesBy(tx, 'id', valuesOf('party'), reader.at),
    keyParties: await partiesBy(
      ...([tx, 'key', [...linked.values()].flatMap(({ key }) => partiesInKey(key))] as const),
      reader.at,
    ),
    rows: await rowsOf(
      work,
      rows.flatMap(({ place }) => ('rowId' in place ? [place.rowId] : [])),
    ),
  }
}

const OTHER: OtherPerson = Object.freeze({ other: true })

function valueMaker(
  { reader: { access, models }, grant }: Work,
  { people, parties, linked, keyParties }: Known,
): (place: ChangePlace, value: JsonValue | null) => PastValue {
  const model = models.types.get(grant.type)
  const seesAll = seesOtherParties(access, grant.type)
  const isOwn = (party: string): boolean => grant.permits.some(({ partyId }) => partyId === party)
  const partyNamed = (id: JsonValue | null): ToldValue | UnshownValue => {
    const party = typeof id === 'string' ? parties.get(id) : undefined
    return party === undefined ? UNSHOWN : { id: party.id, name: party.name }
  }
  const linkTo = (value: JsonValue): PastLink | UnshownValue => {
    const [id = ''] = idIn(value)
    const target = linked.get(id)
    const position = isObject(value) ? get(value, 'position') : undefined
    if (target === undefined) return UNSHOWN
    return {
      ...{ id, key: shownKey(models.types.get(target.type), target.key, keyParties) },
      position: typeof position === 'number' ? position : 0,
      ...(target.deleted ? { deleted: true } : {}),
    }
  }
  return (place, value) => {
    if (value === null) return null
    if (isTextChange(place)) return value
    if (place.at === 'created' || place.at === 'deleted') return value
    if (place.at === 'ok') return true
    // whoever is told of the assignment at all is told whose work it became (assignmentFilter)
    if (place.at === 'assignment') return partyNamed(value)
    if (isMember(place)) return linkTo(value)
    if (place.at === 'row') {
      const position = isObject(value) ? get(value, 'position') : undefined
      return { position: typeof position === 'number' ? position : 0 }
    }
    const field = valueFieldOf(model, place)
    const stored = field === undefined ? null : storedValue(field, value)
    if (field === undefined || stored === null) return UNSHOWN
    if (field.type !== 'user' && field.type !== 'party') return stored
    if (typeof stored !== 'string') return UNSHOWN
    if (field.type === 'user') return people.get(stored) ?? UNSHOWN
    // whom a record belonged to before is told to whoever sees the records of every company, and to that company
    return seesAll || isOwn(stored) ? partyNamed(stored) : OTHER
  }
}

function itemOf(place: ChangePlace, rows: Known['rows']): { readonly item?: string } {
  if ('rowId' in place) return { item: rows.get(place.rowId)?.item ?? place.rowId }
  return 'groupItem' in place ? { item: place.groupItem } : {}
}

/** The doubt an approval is about, with the field its mark stands in: whoever is told of it sees all it asks. */
function approvedAt(
  { reader: { models }, grant: { type } }: Work,
  place: ChangePlace,
): (Pick<Doubt, 'rule' | 'message'> & { readonly marked: DoubtAsked }) | null {
  if (place.at !== 'ok') return null
  const doubt = models.doubts.get(type)?.find(({ key }) => key === place.key)
  const marked = doubt?.asks.find(({ path }) => doubt.paths.includes(path))
  if (doubt === undefined || marked === undefined) throw new Error('history: a doubt of no rule')
  return { rule: doubt.rule, message: doubt.message, marked }
}

/** The place of the value a doubt is about. */
function placeOfValue({ field: { path }, item }: DoubtAsked): ChangePlace {
  const [field = '', part = ''] = path.split('.')
  return item === null ? { at: 'field', field } : { at: 'group', field, groupItem: item, part }
}

const placeIn = (value: PastValue): readonly number[] =>
  isObject(value) && 'position' in value && typeof value.position === 'number'
    ? [value.position]
    : []

/** Whether the operation, of which more is on the next page, opened the record; the person may not be told that. */
async function hasOpened(work: Work, operation: string): Promise<boolean> {
  const { path } = writeChange({ at: 'created' })
  const opening = sql<boolean>`c.path = ${path} and c.operation_id = ${operation}::uuid`
  const { rows } = await sql`select 1 ${changesTold(work, opening)}`.execute(work.tx)
  return rows.length > 0
}

/**
 * Null: the person does not see the record, there or in the bin. 'unknown_page': `before` is no change they were told
 * of, and that there is such a change is not said either.
 */
export async function readHistory(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  id: string,
  { limit, before }: HistoryPage,
): Promise<RecordHistory | 'unknown_page' | null> {
  const work: Work = { tx, reader, grant, id }
  const columns = sql`r.id`
  const seen = await namedRows<{ id: string }>(
    ...([tx, reader.access, grant.type, { ids: [id], columns }, reader.at] as const),
  )
  if (seen.length === 0) return null
  const from = before === undefined ? null : await placeOf(work, before)
  if (before !== undefined && from === null) return 'unknown_page'
  const found = await readPage(work, limit + 1, from)
  const rows = found.slice(0, limit)
  const known = await knownFor(work, rows)
  const valueOf = valueMaker(work, known)
  const operations: { row: Placed; changes: PastChange[]; opened: boolean }[] = []
  const told: PlaceTold[] = []
  for (const row of rows) {
    const { path, old, now, byEngine, operation } = row
    const ok = approvedAt(work, row.place)
    const place = ok === null ? row.place : placeOfValue(ok.marked)
    const asked = proposedPlace(row.place)
    const asker = asked === null ? undefined : known.askers.get(askedAt(operation, asked))
    const change: PastChange = {
      ...{ path: ok?.marked.field.path ?? rolePathOf({ path }), ...itemOf(place, known.rows) },
      ...(ok === null ? {} : { approval: { rule: ok.rule, message: ok.message } }),
      ...(isTextChange(place) ? { text: true } : {}),
      ...(place.at === 'textSlot' ? { position: Number(place.slot) } : {}),
      ...('linkId' in place ? { link: place.linkId } : {}),
      ...{ old: valueOf(row.place, old), new: valueOf(row.place, now), byEngine },
      ...(asker === undefined ? {} : { askedBy: asker }),
    }
    const last = operations.at(-1)
    const opened = place.at === 'created'
    if (last?.row.operation === operation) {
      last.changes.push(change)
      last.opened ||= opened
    } else operations.push({ row, changes: [change], opened })
    const slots =
      place.at === 'textSlot'
        ? [Number(place.slot)]
        : isMember(place)
          ? [change.old, change.new].flatMap(placeIn)
          : []
    const tableRow = 'rowId' in place ? known.rows.get(place.rowId) : undefined
    told.push({ place, path: change.path, item: change.item, slots, row: tableRow })
  }
  const [end, after] = [operations.at(-1), found[limit]]
  if (end !== undefined && after?.operation === end.row.operation)
    end.opened ||= await hasOpened(work, after.operation)
  return {
    operations: operations.map(({ row, changes, opened }) => ({
      operationId: row.operation,
      kind: known.actors.get(row.operation)?.kind ?? '',
      actor: known.actors.get(row.operation)?.actor ?? null,
      at: row.at.toISOString(),
      ...(opened ? { opened } : {}),
      changes,
    })),
    ...reader.access.compiled.past(grant.type, told),
    next: found.length > limit ? (rows.at(-1)?.id ?? null) : null,
  }
}
