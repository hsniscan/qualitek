/**
 * What a cell of a table can be set to (decision 0019 §1, `for: "write"`; decision 0024 §3, §7 S4). On top of what a
 * filter is offered (field-options.ts): the field is one the person writes, the records are those that fit the rest of
 * the row, and beside the number stands what tells two of them apart.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { pathRights, writerOf } from '../../access/cell-write.ts'
import type { Writer } from '../../access/cell-write.ts'
import { describedBy } from '../../access/describe.ts'
import { engineWrites, modelField } from '../../access/field-rules.ts'
import { givenBy } from '../../access/given.ts'
import type { RecordGrant } from '../../access/grant.ts'
import { liveLink } from '../../access/link-walk.ts'
import type { RowValues } from '../../access/project.ts'
import { showsSteps } from '../../access/query.ts'
import { rowFilter } from '../../access/row-filter.ts'
import { ALWAYS, both, column, inProject, inSet, NEVER } from '../../access/sql-parts.ts'
import type { Condition } from '../../access/sql-parts.ts'
import { narrowedBy } from '../model/ground.ts'
import type { Narrowed } from '../model/ground.ts'
import type { RecordField } from '../model/types.ts'
import { isPartyAskedFor, named, personOptions, recordOptions } from './field-options.ts'
import type {
  FieldOption,
  FieldOptions,
  OptionsRefused,
  OptionsRequest,
  Place,
} from './field-options.ts'
import type { RecordReader } from './load.ts'
import { readRecords } from './read-records.ts'

/** What the rest of the row says the field stands on: the ids in those of its links that the person sees. */
export const groundsIn = (
  row: Readonly<Record<string, string>>,
  { by }: Narrowed,
  { read }: Writer,
): readonly string[] =>
  by.flatMap((name) => {
    const isSeen = read.permits.some(({ visible }) => visible.has(name))
    const id = Object.hasOwn(row, name) ? row[name] : undefined
    return isSeen && id !== undefined ? [id] : []
  })

/**
 * The records that stand on what another link of the row points to: the parts of its own drawing. A link the person
 * does not see is no answer to anything, and one to a record they do not see leaves nothing, as if there were none.
 */
function fitsRow({ reader, asks }: Place, writer: Writer, field: string): Condition {
  const narrowed = narrowedBy(reader.models, writer.model, field)
  const { with: row = {}, ids } = asks
  // whoever asks for names has chosen already
  if (narrowed === null || ids !== undefined) return ALWAYS
  const named = groundsIn(row, narrowed, writer)
  if (named.length === 0) return ALWAYS
  const { base } = narrowed
  const { access, at } = reader
  const seen = access.reference(base.to)
  if (seen === null) return NEVER
  const grounds = sql`select t.id from record t
    where t.id = any (${named}::uuid[]) and ${rowFilter(seen, at).covers('t')}`
  return inSet(
    column('r', 'id'),
    sql`select k.from_id from record_link k
         where ${liveLink('k', base.field, at)} and ${inSet(sql`k.to_id`, grounds)}`,
  )
}

/** Closed on this record and empty are one: neither says anything of it here. */
const saysNothing = (value: RowValues[string]): boolean => value === null || isEmptyLink(value)
const isEmptyLink = (value: unknown): boolean =>
  typeof value === 'object' &&
  value !== null &&
  'items' in value &&
  Array.isArray(value.items) &&
  value.items.length === 0

/** By id, those of the fields that have a value the person sees; a record without any is not there. */
export async function valuesOf(
  { tx, reader }: Pick<Place, 'tx' | 'reader'>,
  type: string,
  ids: readonly string[],
  paths: readonly string[],
): Promise<(id: string, among: readonly string[]) => RowValues | null> {
  const grant = reader.access.record(type, 'read')
  const isAsked = grant !== null && ids.length > 0 && paths.length > 0
  const rows = isAsked ? await readRecords(tx, reader, grant, ids, paths) : []
  const found = new Map(rows.map(({ id, values }) => [id, values]))
  return (id, among) => {
    const own = Object.entries(found.get(id) ?? {}).filter(
      ([path, value]) => among.includes(path) && !saysNothing(value),
    )
    return own.length === 0 ? null : Object.fromEntries(own)
  }
}

/** With what tells the records apart, of those the person sees it of; `gives`: and with what each gives to the row. */
export async function described(
  place: Pick<Place, 'tx' | 'reader'>,
  type: string,
  found: FieldOptions,
  gives: readonly string[] = [],
): Promise<FieldOptions> {
  const describe = describedBy(place.reader.access, type)
  const beside = describe?.columns.map(({ path }) => path) ?? []
  const ids = found.options.map(({ id }) => id)
  const of = await valuesOf(place, type, ids, [...new Set([...beside, ...gives])])
  const options = found.options.map((option): FieldOption => {
    const [values, given] = [of(option.id, beside), of(option.id, gives)]
    return {
      ...option,
      ...(values === null ? {} : { values }),
      ...(given === null ? {} : { gives: given }),
    }
  })
  return { ...found, options, ...(describe === null ? {} : { describe }) }
}

/** All open companies of the project (decision 0019 §1): whoever writes the field may name any of them. */
export async function partyOptions(
  { tx, reader, asks }: Place,
  sharedKinds: readonly string[],
): Promise<FieldOptions> {
  const { rows } = await sql<{ id: string; name: string; kind: string }>`
    select p.id, p.name, p.kind from party p
     where ${both(inProject('p', reader.at), isPartyAskedFor(asks.ids))}`.execute(tx)
  return named(
    rows.map(({ id, name, kind }) => ({
      ...{ id, label: name },
      ...(sharedKinds.includes(kind) ? { shares: true as const } : {}),
    })),
    asks,
  )
}

export interface Written {
  readonly ok: true
  readonly writer: Writer
  readonly field: RecordField
  /** It says whose the record is. */
  readonly isOwner: boolean
}

/** The field of a cell, for whoever may write it on some record; one they do not see is not there. */
export function writtenField(
  { access, models }: RecordReader,
  grant: RecordGrant<'read'>,
  path: string,
): Written | OptionsRefused {
  const steps = access.compiled.steps(grant.type, path) ?? []
  if (!showsSteps(access, grant, steps)) return { ok: false, code: 'unknown_field' }
  const readOnly: OptionsRefused = { ok: false, code: 'field_read_only', path }
  const [step, ...rest] = steps
  const writer = writerOf(access, models, grant.type)
  // past a link it is a field of another record
  if (step === undefined || rest.length > 0 || writer === null) return readOnly
  const rights = pathRights(writer, step.path)
  const field = modelField(writer.model, step)?.field
  if (field === undefined || engineWrites(field) || !(rights.create || rights.update))
    return readOnly
  return { ok: true, writer, field, isOwner: step.path === writer.type.partyField }
}

export async function writeOptions(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  asks: OptionsRequest,
): Promise<FieldOptions | OptionsRefused> {
  const { field: path } = asks
  const written = writtenField(reader, grant, path)
  if (!written.ok) return written
  const { writer, field, isOwner } = written
  const place = { tx, reader, asks }
  switch (field.type) {
    case 'link': {
      const fits = fitsRow(place, writer, field.path)
      const seen = reader.access.reference(field.to)
      const gives = givenBy(reader.access, writer, path).map(({ from }) => from)
      return described(place, field.to, await recordOptions(place, seen, fits), gives)
    }
    case 'party':
      return partyOptions(place, isOwner ? writer.type.sharedKinds : [])
    case 'user':
      return personOptions(place, grant.type, field)
    default:
      // a choice has its options in the definition of the table, as for a filter; the rest is typed
      return { ok: false, code: 'not_filterable', path }
  }
}
