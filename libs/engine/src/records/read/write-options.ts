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
import { modelField } from '../../access/field-rules.ts'
import type { RecordGrant } from '../../access/grant.ts'
import { liveLink } from '../../access/link-walk.ts'
import { showsSteps } from '../../access/query.ts'
import { rowFilter } from '../../access/row-filter.ts'
import { ALWAYS, both, column, inProject, inSet, NEVER } from '../../access/sql-parts.ts'
import type { Condition } from '../../access/sql-parts.ts'
import { narrowedBy } from '../model/ground.ts'
import { isAskedFor, named, personOptions, recordOptions } from './field-options.ts'
import type {
  FieldOption,
  FieldOptions,
  OptionsRefused,
  OptionsRequest,
  Place,
} from './field-options.ts'
import type { RecordReader } from './load.ts'
import { readRecords } from './read-records.ts'

/**
 * The records that stand on what another link of the row points to: the parts of its own drawing. A link the person
 * does not see is no answer to anything, and one to a record they do not see leaves nothing, as if there were none.
 */
function fitsRow({ reader, asks }: Place, writer: Writer, field: string): Condition {
  const narrowed = narrowedBy(reader.models, writer.model, field)
  const { with: row = {}, ids } = asks
  // whoever asks for names has chosen already
  if (narrowed === null || ids !== undefined) return ALWAYS
  const named = narrowed.by.flatMap((name) => {
    const isSeen = writer.read.permits.some(({ visible }) => visible.has(name))
    const id = Object.hasOwn(row, name) ? row[name] : undefined
    return isSeen && id !== undefined ? [id] : []
  })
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

/** With what tells the records apart, of those the person sees it of. */
async function described(
  { tx, reader }: Place,
  type: string,
  found: FieldOptions,
): Promise<FieldOptions> {
  const { access } = reader
  const describe = describedBy(access, type)
  const grant = access.record(type, 'read')
  if (describe === null || grant === null) return found
  const ids = found.options.map(({ id }) => id)
  const paths = describe.columns.map(({ path }) => path)
  const rows = await readRecords(tx, reader, grant, ids, paths)
  const valuesOf = new Map(
    rows.map(({ id, values }) => [
      id,
      // closed on this record and empty are one: neither says anything of it here
      Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null)),
    ]),
  )
  const options = found.options.map((option): FieldOption => {
    const values = valuesOf.get(option.id) ?? {}
    return Object.keys(values).length === 0 ? option : { ...option, values }
  })
  return { ...found, options, describe }
}

/** All companies of the project (decision 0019 §1): whoever writes the field may name any of them. */
async function partyOptions(
  { tx, reader, asks }: Place,
  sharedKinds: readonly string[],
): Promise<FieldOptions> {
  const { rows } = await sql<{ id: string; name: string; kind: string }>`
    select p.id, p.name, p.kind from party p
     where ${both(inProject('p', reader.at), isAskedFor('p.id', asks.ids))}`.execute(tx)
  return named(
    rows.map(({ id, name, kind }) => ({
      ...{ id, label: name },
      ...(sharedKinds.includes(kind) ? { shares: true as const } : {}),
    })),
    asks,
  )
}

export async function writeOptions(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  asks: OptionsRequest,
): Promise<FieldOptions | OptionsRefused> {
  const { access, models } = reader
  const { field: path } = asks
  const steps = access.compiled.steps(grant.type, path) ?? []
  if (!showsSteps(access, grant, steps)) return { ok: false, code: 'unknown_field' }
  const readOnly: OptionsRefused = { ok: false, code: 'field_read_only', path }
  const [step, ...rest] = steps
  const writer = writerOf(access, models, grant.type)
  // past a link it is a field of another record
  if (step === undefined || rest.length > 0 || writer === null) return readOnly
  const rights = pathRights(writer, step.path)
  const field = modelField(writer.model, step)?.field
  if (field === undefined || !(rights.create || rights.update)) return readOnly
  const place = { tx, reader, asks }
  switch (field.type) {
    case 'closed':
      return readOnly
    case 'link': {
      const fits = fitsRow(place, writer, field.path)
      return described(
        place,
        field.to,
        await recordOptions(place, access.reference(field.to), fits),
      )
    }
    case 'party': {
      const { type } = writer
      return partyOptions(place, step.path === type.partyField ? type.sharedKinds : [])
    }
    case 'user':
      return personOptions(place, grant.type, field)
    default:
      // a choice has its options in the definition of the table, as for a filter; the rest is typed
      return { ok: false, code: 'not_filterable', path }
  }
}
