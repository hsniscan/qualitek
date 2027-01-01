/** Which record a row of a file is, by its number: today's, one it had before, or one in the bin (decision 0034 §3). */
import type { JsonValue } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { DELETED } from '../../access/marks-of-change.ts'
import { seesOtherParties } from '../../access/people-of-records.ts'
import { binFilter, coversRow } from '../../access/row-filter.ts'
import { both, existing, filterColumns, inProject } from '../../access/sql-parts.ts'
import { foldKey } from '../model/fold.ts'
import { buildKey } from '../model/key.ts'
import type { RecordModel } from '../model/types.ts'
import { givenField } from '../model/place-field.ts'
import { checkValue, isEmpty } from '../model/values.ts'
import type { RecordWriter } from '../write/writer.ts'
import { seesPath } from './compare-cells.ts'
import type { FileRow, Found } from './compare-rows.ts'
import type { ImportFieldError, ImportRowCode } from './contract.ts'

export interface Numbered {
  readonly key: string
  /** The parts that are neither a link nor a company, as they would be stored. */
  readonly values: ReadonlyMap<string, JsonValue>
}
export interface NotNumbered {
  readonly code: ImportRowCode
  readonly fields: readonly ImportFieldError[]
}

export function numberOf(
  writer: RecordWriter,
  model: RecordModel,
  row: FileRow,
  { facts, opened }: Pick<Found, 'facts' | 'opened'>,
): Numbered | NotNumbered {
  const fields: ImportFieldError[] = []
  /** Numbers the program gives to whatever else is opened: a row of a file that has none is not written. */
  const without: ImportFieldError[] = []
  const values = new Map<string, JsonValue>()
  for (const { field: path } of model.key) {
    const own = model.fields.get(path)
    const given = givenField(own)
    const [cell, field] = [row.cells.get(path), given ?? own]
    // told of only to whoever sees that the record has such a number
    const isTold = given !== null && seesPath(writer.access, model.id, path)
    if (isTold && (cell === undefined || ('value' in cell && isEmpty(cell.value)))) {
      without.push({ path, code: 'required' })
      continue
    }
    if (cell === undefined || field === undefined) continue
    const isLink = field.type === 'link'
    if (isLink || field.type === 'party') {
      const code = isLink ? 'link_not_found' : 'party_unknown'
      if ('text' in cell || row.lost.has(path) || row.many.has(path)) fields.push({ path, code })
      continue
    }
    if (field.type === 'closed' || field.type === 'table' || field.type === 'group') continue
    const read = 'value' in cell ? checkValue(field, cell.value, undefined) : null
    if (read === null) fields.push({ path, code: 'wrong_type' })
    else if ('code' in read) fields.push({ path, code: read.code })
    else if (read.value !== null) values.set(path, read.value)
  }
  if (fields.length > 0) return { code: 'key_text', fields }
  if (without.length > 0) return { code: 'required', fields: without }
  const partyAt = (path: string): string | null =>
    row.links.get(path) ??
    // whoever works for one company only opens for it, and need not say so
    (path === model.partyField && !seesOtherParties(writer.access, model.id)
      ? writer.partyId
      : null)
  const built = buildKey(model, {
    value: (path) =>
      model.fields.get(path)?.type === 'party' ? (partyAt(path) ?? undefined) : values.get(path),
    partyKey: (id) => facts.parties.get(id) ?? '',
    targetKey: (path) => {
      const id = row.links.get(path)
      return id === undefined ? null : (facts.records.get(id)?.key ?? opened.get(id)?.key ?? null)
    },
  })
  return 'key' in built
    ? { key: built.key, values }
    : { code: 'key_text', fields: [{ path: '', code: built.code }] }
}

interface Called {
  readonly id: string
  readonly fold: string
}
const byFold = (rows: readonly Called[]): ReadonlyMap<string, readonly string[]> =>
  new Map(
    [...Map.groupBy(rows, ({ fold }) => fold)].map(([fold, all]) => [
      fold,
      [...new Set(all.map(({ id }) => id))],
    ]),
  )

/** Folded number -> the record the person sees that has it. */
export async function haveNumber(
  tx: ScopedDb,
  { at }: RecordWriter,
  grant: RecordGrant<'read'>,
  folds: readonly string[],
): Promise<ReadonlyMap<string, readonly string[]>> {
  if (folds.length === 0) return new Map()
  const { rows } = await sql<Called>`
    with f as materialized (
      select ${filterColumns('r')}, r.key_match as fold from record r
       where ${existing('r', grant.type, at)} and r.key_match = any (${folds}::text[]))
    select f.id, f.fold from f where ${coversRow(grant, 'f', at)}`.execute(tx)
  return byFold(rows)
}

/** The same by the numbers they had before. Where several had one nobody knows which is meant. */
export async function hadNumber(
  tx: ScopedDb,
  { at }: RecordWriter,
  grant: RecordGrant<'read'>,
  folds: readonly string[],
): Promise<ReadonlyMap<string, readonly string[]>> {
  if (folds.length === 0) return new Map()
  const { rows } = await sql<Called>`
    with h as materialized (
      select distinct h.record_id, qualitek_fold(h.old_key) as fold from record_key_history h
       where ${inProject('h', at)} and qualitek_fold(h.old_key) = any (${folds}::text[])),
    f as materialized (
      select ${filterColumns('r')}, h.fold from h join record r on r.id = h.record_id
       where ${existing('r', grant.type, at)})
    select f.id, f.fold from f where ${coversRow(grant, 'f', at)}`.execute(tx)
  return byFold(rows)
}

/**
 * Folded number -> the number, of records in the bin; empty for whoever does not see the bin. One that went when an
 * upload was undone is none: nobody took it out.
 */
export async function inBin(
  tx: ScopedDb,
  { access, at }: RecordWriter,
  grant: RecordGrant<'read'>,
  folds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const bin = access.record(grant.type, 'delete')
  if (bin === null || folds.length === 0) return new Map()
  const undone = sql<boolean>`coalesce((
    select u.kind = 'import' from record_change c
      join operation o on o.id = c.operation_id
      left join operation u on u.id = o.reverts_operation_id
     where c.record_id = r.id and ${inProject('c', at)} and c.path = ${DELETED}
       and c.new_value = 'true'::jsonb
     order by c.seq desc limit 1), false)`
  const { rows } = await sql<{ key: string; fold: string }>`
    select r.key, r.key_match as fold from record r
     where ${both(inProject('r', at), binFilter(bin, grant, at).covers('r'))}
       and r.deleted_at is not null and r.key_match = any (${folds}::text[]) and not ${undone}
     order by r.deleted_at`.execute(tx)
  return new Map(rows.map(({ key, fold }) => [fold, key]))
}

export const foldOf = (number: Numbered): string => foldKey(number.key)
