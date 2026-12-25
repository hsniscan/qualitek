/**
 * What a number that is not there may have been meant to be, asked before a record is opened with it (decision 0024
 * §10.4, §7 S10). Every record is one the person sees: the others are left out before anything is counted or compared,
 * so that the answer is the one of a project that never had them. What is alike only alike.ts says.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant, ReferenceGrant } from '../../access/grant.ts'
import { liveLink } from '../../access/link-walk.ts'
import { opensOf } from '../../access/opening.ts'
import { coversRow, rowFilter } from '../../access/row-filter.ts'
import { both, column, existing, filterColumns, inSet } from '../../access/sql-parts.ts'
import type { Condition } from '../../access/sql-parts.ts'
import { alike, NEIGHBOURS, NO_DOUBT, sieveOf } from '../model/alike.ts'
import type { Neighbours } from '../model/alike.ts'
import { narrowedBy } from '../model/ground.ts'
import { escapedPart, keyParts } from '../model/key.ts'
import { cleanText } from '../model/text.ts'
import { recordOptions } from './field-options.ts'
import type { FieldOption, FieldOptions, OptionsRefused } from './field-options.ts'
import type { RecordReader } from './load.ts'
import { groundsSeen } from './resolve.ts'
import type { TextAsked } from './resolve.ts'
import { described, groundsIn, writtenField } from './write-options.ts'

export interface NearRequest {
  /** A path of a view: a link from which the person can open a record (opening.ts). */
  readonly field: string
  readonly near: TextAsked
}

export interface NearNumbers {
  readonly ok: true
  /** The same number, written in another way. */
  readonly same: readonly FieldOption[]
  /** It looks like none of the numbers around it, and these have the same digits. */
  readonly meant: readonly FieldOption[]
  /** It looks like none of the numbers around it: one of them, where no record can be offered. */
  readonly like: string | null
  /** What `values` of the options holds. */
  readonly describe?: FieldOptions['describe']
}

const NOTHING: NearNumbers = Object.freeze({ ok: true, ...NO_DOUBT })

interface Targets {
  readonly tx: ScopedDb
  readonly reader: RecordReader
  readonly seen: ReferenceGrant<'read'>
}
interface Found {
  readonly id: string
  readonly key: string
}
/** The record that the new one stands on, which the row names. */
interface Ground extends Found {
  /** The field that says it. */
  readonly field: string
}

/** The number of a record is the last part of its name: what it stands on comes before it. */
function numberIn(key: string): string {
  const last = keyParts(key).at(-1)
  return last !== undefined && 'text' in last ? last.text : ''
}

/** Neither what may be left out of a number nor what a stored one is escaped with. */
const SEPARATORS = ' .-_\\'
/** What SQL does with `sieveOf`; every digit is ASCII. No expression: there are as many numbers as records. */
function passes(row: string, text: string): Condition {
  const key = column(row, 'key_match')
  const sieve = sieveOf(text)
  if ('letters' in sieve)
    return sql<boolean>`translate(${key}, ${sql.lit(SEPARATORS)}, '') = ${sieve.letters.replaceAll('\\', '')}`
  const digits = sql<boolean>`translate(${key}, translate(${key}, '23456789', ''), '') = ${sieve.digits}`
  // only noughts and ones: without this every number that has no digit at all would come too
  const hasDigit = sql<boolean>`(strpos(${key}, '0') > 0 or strpos(${key}, '1') > 0)`
  return sieve.digits === '' ? both(digits, hasDigit) : digits
}

/**
 * The records the number may be one of. `materialized`: whether the person sees a record is asked of the few that are
 * left, and of no other. Beside a record they stand on there are few to begin with.
 */
async function candidates(
  { tx, reader: { at }, seen }: Targets,
  text: string,
  ground: Ground | null,
): Promise<readonly Found[]> {
  const may =
    ground === null
      ? passes('r', text)
      : inSet(
          column('r', 'id'),
          sql`select k.from_id from record_link k
               where ${liveLink('k', ground.field, at)} and k.to_id = ${ground.id}::uuid`,
        )
  const { rows } = await sql<Found>`
    with f as materialized (
      select ${filterColumns('r')}, r.key from record r where ${both(existing('r', seen.type, at), may)})
    select f.id, f.key from f where ${coversRow(seen, 'f', at)} order by f.key, f.id`.execute(tx)
  return rows
}

/**
 * The numbers around the place where it would stand among all of its type: a new drawing has none of its own yet. The
 * hundred on each side are those the person sees; how many others stand between them changes nothing.
 */
async function neighbours(
  { tx, reader: { at }, seen }: Targets,
  text: string,
  ground: Ground | null,
): Promise<Neighbours> {
  const key = [...(ground === null ? [] : [ground.key]), escapedPart(text)].join('|')
  const isSeen = rowFilter(seen, at).covers('r')
  const before = await sql<Pick<Found, 'key'>>`
    select r.key from record r where ${isSeen} and r.key <= ${key}
     order by r.key desc limit ${NEIGHBOURS}`.execute(tx)
  const after = await sql<Pick<Found, 'key'>>`
    select r.key from record r where ${isSeen} and r.key > ${key}
     order by r.key limit ${NEIGHBOURS}`.execute(tx)
  const numbers = (rows: readonly Pick<Found, 'key'>[]): readonly string[] =>
    rows.map(({ key: one }) => numberIn(one)).filter((number) => number !== '')
  return { before: numbers(before.rows), after: numbers(after.rows) }
}

/** By their ids, with their names and what tells them apart. */
async function toldOf(
  { tx, reader, seen }: Targets,
  field: string,
  { same, meant, like }: ReturnType<typeof alike<Found & { readonly number: string }>>,
): Promise<NearNumbers> {
  const ids = [...same, ...meant].map(({ id }) => id)
  if (ids.length === 0) return { ...NOTHING, like }
  const asks = { field, ids, limit: ids.length }
  const found = await recordOptions({ tx, reader, asks }, seen)
  const { options, describe } = await described({ tx, reader }, seen.type, found)
  const named = (all: readonly Found[]): readonly FieldOption[] =>
    all.flatMap(({ id }) => options.find((option) => option.id === id) ?? [])
  return {
    ...{ ok: true, same: named(same), meant: named(meant), like },
    ...(describe === undefined ? {} : { describe }),
  }
}

export async function nearNumbers(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  { field: path, near: { text: typed, with: row = {} } }: NearRequest,
): Promise<NearNumbers | OptionsRefused> {
  const written = writtenField(reader, grant, path)
  if (!written.ok) return written
  const { writer, field } = written
  const { access, models } = reader
  if (field.type !== 'link') return { ok: false, code: 'not_filterable', path }
  // a list of records for whoever may open one: nobody else is told what there is beside the number they typed
  if (access.record(field.to, 'create') === null) return { ok: false, code: 'forbidden' }
  const seen = access.reference(field.to)
  const opens = opensOf(access, writer, field)
  if (opens === null || seen === null) return { ok: false, code: 'not_filterable', path }
  const text = cleanText(typed).replace(/ {2,}/gu, ' ')
  if (text === '') return NOTHING
  const targets = { tx, reader, seen }
  const narrowed = narrowedBy(models, writer.model, field.path)
  const isGrounded = opens.on !== undefined
  const asked =
    isGrounded && narrowed !== null ? [...new Set(groundsIn(row, narrowed, writer))] : []
  const grounds = [...(await groundsSeen({ tx, reader, narrowed }, asked))]
  const [first] = grounds
  // one the person does not see is one that is not there, and of two nobody knows which is meant
  if (isGrounded && (first === undefined || asked.length > 1)) return NOTHING
  const ground =
    first === undefined || opens.on === undefined
      ? null
      : { id: first[0], key: first[1], field: opens.on }
  const found = await candidates(targets, text, ground)
  const around = await neighbours(targets, text, ground)
  const numbered = found.map((one) => ({ ...one, number: numberIn(one.key) }))
  return toldOf(targets, path, alike(text, numbered, around))
}
