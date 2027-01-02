/**
 * What a filter, or a cell, can be set to where the definition has no list of it (decision 0019 §1, "Seçenek kutusu"):
 * the records a link can point to, the companies and the people. Only what the person would be shown in a record
 * anyway: a record by the grant for links to its type, a company and a person by the circle the names of people are
 * told in (access/actor.ts). What is left out is not told, neither here nor when a name is asked for by its id. What a
 * cell asks beside that is in write-options.ts.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { circleOf } from '../../access/actor.ts'
import type { Described } from '../../access/describe.ts'
import type { Grant, RecordGrant } from '../../access/grant.ts'
import { seesOtherParties, tellPeople } from '../../access/people-of-records.ts'
import type { RowValues } from '../../access/project.ts'
import { rowFilter } from '../../access/row-filter.ts'
import { ALWAYS, both, inProject } from '../../access/sql-parts.ts'
import type { Condition } from '../../access/sql-parts.ts'
import { Told } from '../../access/told.ts'
import { comparedAs } from '../model/filter.ts'
import type { FilterCode } from '../model/filter.ts'
import { foldKey } from '../model/fold.ts'
import { cleanText, withoutJoiners } from '../model/text.ts'
import type { RecordField } from '../model/types.ts'
import { listFields } from './list-fields.ts'
import type { AskedField } from './list-fields.ts'
import { filterFields } from './list-records.ts'
import type { RecordReader } from './load.ts'
import { partiesInKey, shownKey } from './names.ts'
import { partiesBy } from './parties.ts'
import { keySearch } from './search-sql.ts'

export interface OptionsRequest {
  /** 'write': only of a field the person writes; left out: a filter. */
  readonly for?: 'filter' | 'write' | undefined
  /** A path of a view. */
  readonly field: string
  /** A part of the name. */
  readonly search?: string | undefined
  /** Instead of a list: the names of these, of those that may be named. */
  readonly ids?: readonly string[] | undefined
  /** To write: what the other links of the row point to, by their fields; one the person does not see says nothing. */
  readonly with?: Readonly<Record<string, string>> | undefined
  readonly limit: number
}

export interface FieldOption {
  readonly id: string
  readonly label: string
  /** Of the fields in `describe` those that have a value the person sees on this record. */
  readonly values?: RowValues
  /** What the record gives to a new row (access/given.ts), by its own fields; one without a value is not there. */
  readonly gives?: RowValues
  /** A company: with it as the owner others see the record too. */
  readonly shares?: true
}

export interface FieldOptions {
  readonly ok: true
  readonly options: readonly FieldOption[]
  readonly hasMore: boolean
  /** What `values` holds; left out when only the number is shown. */
  readonly describe?: Described
}

export interface OptionsRefused {
  readonly ok: false
  /**
   * field_read_only: only where it is asked for to be written. forbidden: what the number would be of the person opens
   * none of (near-numbers.ts). names_several: the text to link on many records is not that of one (bind-check.ts).
   */
  readonly code:
    Exclude<FilterCode, 'invalid_filter'> | 'field_read_only' | 'forbidden' | 'names_several'
  readonly path?: string
}

export interface Place {
  readonly tx: ScopedDb
  readonly reader: RecordReader
  readonly asks: OptionsRequest
}

export const isAskedFor = (column: string, ids: OptionsRequest['ids']): Condition =>
  ids === undefined ? ALWAYS : sql<boolean>`${sql.ref(column)} = any (${ids}::uuid[])`

/** The companies that may be chosen; by their id also one that is closed, for its name where it stands. */
export const isPartyAskedFor = (ids: OptionsRequest['ids']): Condition =>
  ids === undefined ? sql<boolean>`p.closed_at is null` : isAskedFor('p.id', ids)

/** Those with the text in their name, in the order of the alphabet: there are few companies and people. */
export function named(
  all: readonly FieldOption[],
  { search = '', ids, limit }: OptionsRequest,
): FieldOptions {
  const asked = foldKey(withoutJoiners(cleanText(search)))
  const found = all
    .filter(({ label }) => foldKey(withoutJoiners(label)).includes(asked))
    .toSorted((a, b) => a.label.localeCompare(b.label, 'tr') || (a.id < b.id ? -1 : 1))
  return ids === undefined
    ? { ok: true, options: found.slice(0, limit), hasMore: found.length > limit }
    : { ok: true, options: found, hasMore: false }
}

/** `fits`: of the record `r`. */
export async function recordOptions(
  { tx, reader, asks }: Place,
  grant: Grant | null,
  fits: Condition = ALWAYS,
): Promise<FieldOptions> {
  if (grant === null) return { ok: true, options: [], hasMore: false }
  const { models, at } = reader
  const { ids, limit } = asks
  // the text is looked for in the number of today: one that a record had before is no name of it here
  const search = ids === undefined ? keySearch(models, grant.type, asks.search ?? '') : null
  const { rows } = await sql<{ id: string; key: string }>`
    select r.id, r.key from record r
     where ${both(rowFilter(grant, at).covers('r'), isAskedFor('r.id', ids), fits, search?.now('r') ?? ALWAYS)}
     order by r.key, r.id limit ${ids === undefined ? limit + 1 : ids.length}`.execute(tx)
  const found = ids === undefined ? rows.slice(0, limit) : rows
  const parties = await partiesBy(
    tx,
    'key',
    found.flatMap(({ key }) => partiesInKey(key)),
    at,
  )
  const model = models.types.get(grant.type)
  const options = found.flatMap(({ id, key }): readonly FieldOption[] => {
    const label = shownKey(model, key, parties)
    // records without a number cannot be told apart by a name
    return label === null ? [] : [{ id, label }]
  })
  return { ok: true, options, hasMore: rows.length > found.length }
}

/** The type of the records the field stands on: who is told of whom hangs on it. */
const standsOn = ({ steps }: AskedField, grant: RecordGrant<'read'>): string =>
  steps.findLast((step) => step.path !== null)?.type ?? grant.type

async function partyOptions({ tx, reader, asks }: Place, type: string): Promise<FieldOptions> {
  const { access, at } = reader
  const { everybody, partyId } = circleOf({ access, seesPeople: seesOtherParties(access, type) })
  if (!everybody && partyId === null) return named([], asks)
  const isTold = everybody ? ALWAYS : sql<boolean>`p.id = ${partyId}::uuid`
  const { rows } = await sql<{ id: string; name: string }>`
    select p.id, p.name from party p
     where ${both(inProject('p', at), isTold, isPartyAskedFor(asks.ids))}`.execute(tx)
  return named(
    rows.map(({ id, name }) => ({ id, label: name })),
    asks,
  )
}

/** Members, of the roles the field asks for; by their id also one whose membership has ended. */
export async function personOptions(
  { tx, reader, asks }: Place,
  type: string,
  field: RecordField,
): Promise<FieldOptions> {
  const roles = field.type === 'user' ? field.roles : null
  const fits = roles === null ? ALWAYS : sql<boolean>`m.role_keys && ${[...roles]}::text[]`
  const isOffered =
    asks.ids === undefined ? both(sql<boolean>`m.active`, fits) : isAskedFor('m.user_id', asks.ids)
  const { rows } = await sql<{ user_id: string }>`
    select m.user_id from project_member m
     where ${both(inProject('m', reader.at), isOffered)}`.execute(tx)
  const asked = rows.map(({ user_id }) => ({
    ...({ userId: user_id, did: 'is named', recordId: '', type, openedFor: null } as const),
  }))
  const told = await tellPeople(tx, { ...reader, action: 'read' }, asked, reader.at)
  const options = [...told.values()].flatMap((one): readonly FieldOption[] => {
    const value = Told.valueOf(one)
    return value === null || 'other' in value ? [] : [{ id: value.id, label: value.name }]
  })
  return named(options, asks)
}

/** What a filter by the field can be set to. A choice has its options in the definition of the table. */
export async function filterOptions(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  request: OptionsRequest,
): Promise<FieldOptions | OptionsRefused> {
  const { field: path } = request
  const fields = listFields(reader, grant)
  const asked = fields.of(path)
  const known = filterFields(fields)(path)
  if (asked === null || known === null) return { ok: false, code: 'unknown_field' }
  const place = { tx, reader, asks: request }
  if (known.closed !== true) {
    switch (comparedAs(asked.field)) {
      case 'link':
        return recordOptions(place, asked.steps.at(-1)?.grant ?? null)
      case 'party':
        return partyOptions(place, standsOn(asked, grant))
      case 'user':
        return personOptions(place, standsOn(asked, grant), asked.field)
      default:
        break
    }
  }
  return { ok: false, code: 'not_filterable', path }
}
