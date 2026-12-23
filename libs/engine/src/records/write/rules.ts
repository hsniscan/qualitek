/**
 * What the records of a request say of one another and of those around them (decision 0019 §2, §4): a link to a record
 * that is not opened after all, links that have to say the same, a record that is deleted while another one points to
 * it. All of it is asked of how things stand when the write is done; so whoever is refused changes the answers of the
 * others, and they are asked again until nobody goes.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { both, inProject, isLive } from '../../access/sql-parts.ts'
import { targetsOf } from '../model/links.ts'
import type { RecordModel } from '../model/types.ts'
import { mismatches, singleFields } from './agree.ts'
import type { SingleLink } from './agree.ts'
import type { Beside } from './chain.ts'
import { baseOf } from './facts.ts'
import type { Facts } from './facts.ts'
import { RowRefused } from './refused.ts'
import { wrongAt } from './settle-rows.ts'
import { singleLink } from './settled-row.ts'
import type { AcceptedRow } from './settled-row.ts'
import type { RecordWriter } from './writer.ts'

/** Who points to a record that is to be deleted. */
export interface Linkers {
  /** Somebody the request does not delete. */
  readonly others: boolean
  /** Records the request deletes as well: as long as they go, they are not in the way. */
  readonly among: readonly string[]
}

export async function readLinkers(
  tx: ScopedDb,
  { at }: RecordWriter,
  ids: readonly string[],
): Promise<ReadonlyMap<string, Linkers>> {
  if (ids.length === 0) return new Map()
  // all of them together: asked for each record by itself, a table with few targets was read whole for each
  const { rows } = await sql<Linkers & { id: string }>`
    select l.to_id as id, bool_or(not l.from_id = any (${ids}::uuid[])) as others,
           coalesce(array_agg(distinct l.from_id::text) filter (where l.from_id = any (${ids}::uuid[])), '{}') as among
      from record_link l
     where l.to_id = any (${ids}::uuid[]) and ${both(inProject('l', at), isLive('l'))}
     group by l.to_id`.execute(tx)
  return new Map(rows.map(({ id, ...linkers }) => [id, linkers]))
}

export interface Around {
  readonly facts: Facts
  readonly linkers: ReadonlyMap<string, Linkers>
  /** By the record they point to, of those the request puts on another ground. */
  readonly beside: ReadonlyMap<string, readonly Beside[]>
}

interface Standing {
  readonly writer: RecordWriter
  readonly around: Around
  readonly byId: ReadonlyMap<string, AcceptedRow>
  /** New records of the request that are not opened after all. */
  readonly lost: ReadonlySet<string>
}

const newTargets = (row: AcceptedRow): readonly { field: string; target: string }[] => {
  if (row.op === 'update') return row.links.added.map(({ field, to }) => ({ field, target: to }))
  if (row.op !== 'create') return []
  return [...row.write.links].flatMap(([field, change]) =>
    targetsOf(change).map((target) => ({ field, target })),
  )
}

const seesAll = (): boolean => true
/** Of a record that is opened the person has named every link: nothing of what it says is hidden from them. */
const seesOf = (row: AcceptedRow): ((path: string) => boolean) =>
  'sees' in row ? row.sees : seesAll

/** The record another one stands on when the write is done. */
const groundOf =
  ({ around, byId }: Standing) =>
  (id: string): string | null => {
    const row = byId.get(id)
    if (row === undefined || row.op === 'delete')
      return around.facts.records.get(id)?.standsOn ?? null
    const base = baseOf(row.model)
    if (base === null) return null
    // the links of a change that names none were not read, and stay as they are
    const isKnown = row.op !== 'update' || row.now.links !== null
    return isKnown ? singleLink(row, base.field) : (around.facts.records.get(id)?.standsOn ?? null)
  }

const linksOf = (row: AcceptedRow): readonly SingleLink[] =>
  singleFields(row.model).flatMap(({ field, to }) => {
    const target = singleLink(row, field)
    return target === null ? [] : [{ field, to, target }]
  })

/** Whether the write puts another link into the field, or takes it away. */
function isChanged(row: AcceptedRow, field: string): boolean {
  if (row.op !== 'update') return true
  const plan = row.links.byField.get(field)
  return plan !== undefined && plan.added.length + plan.ended.length > 0
}

function mismatched(row: AcceptedRow, at: Standing): RowRefused | null {
  if (row.op === 'delete') return null
  const modelOf = (type: string): RecordModel | undefined => at.writer.models.types.get(type)
  const errors = mismatches({
    ...{ links: linksOf(row), modelOf, standsOn: groundOf(at) },
    isChanged: (field) => isChanged(row, field),
  })
  if (errors.length === 0) return null
  return wrongAt(
    row.id,
    errors.map(({ path }) => path),
    'link_mismatch',
    seesOf(row),
  )
}

/** Whether a record that points to this one would be left on the old ground (karar 0024 §7, 5). */
function leavesBehind(row: AcceptedRow, at: Standing): RowRefused | null {
  const base = baseOf(row.model)
  if (row.op !== 'update' || base === null || !isChanged(row, base.field)) return null
  const ground = singleLink(row, base.field)
  if (ground === null) return null
  const stays = (at.around.beside.get(row.id) ?? []).some(({ id, field, beside }) => {
    const own = at.byId.get(id)
    if (own?.op === 'delete') return false
    if (own?.op !== 'update' || own.now.links === null)
      return beside.length > 0 && !beside.includes(ground)
    if (singleLink(own, field) !== row.id) return false
    const others = linksOf(own).filter((link) => link.to === base.to && link.field !== field)
    return others.length > 0 && !others.some(({ target }) => target === ground)
  })
  // the person named the field; of the record that is in the way nothing is said
  return stays ? wrongAt(row.id, [base.field], 'link_mismatch', seesOf(row)) : null
}

function linked(row: AcceptedRow, { around, byId }: Standing): RowRefused | null {
  if (row.op !== 'delete') return null
  const linkers = around.linkers.get(row.id)
  const stays = linkers?.among.some((id) => byId.get(id)?.op !== 'delete') === true
  return linkers?.others === true || stays
    ? new RowRefused(row.id, { code: 'record_linked' })
    : null
}

function lostLinks(row: AcceptedRow, { lost }: Standing): RowRefused | null {
  const paths = newTargets(row).flatMap(({ field, target }) => (lost.has(target) ? [field] : []))
  return paths.length === 0
    ? null
    : wrongAt(row.id, [...new Set(paths)], 'link_not_found', seesOf(row))
}

export interface Kept {
  readonly rows: readonly AcceptedRow[]
  readonly refused: readonly RowRefused[]
}

/** The records whose going changes what is said of the row. */
function hangsOn(row: AcceptedRow, { linkers, beside }: Around): readonly string[] {
  if (row.op === 'delete') return linkers.get(row.id)?.among ?? []
  return [
    ...newTargets(row).map(({ target }) => target),
    ...linksOf(row).map(({ target }) => target),
    ...(beside.get(row.id) ?? []).map(({ id }) => id),
  ]
}

/** Row -> those that are asked again when it goes. */
function whoHangsOn(
  rows: readonly AcceptedRow[],
  around: Around,
): (ids: Iterable<string>) => readonly AcceptedRow[] {
  const byId = new Map<string, AcceptedRow[]>()
  for (const row of rows)
    for (const id of hangsOn(row, around)) {
      const there = byId.get(id)
      if (there === undefined) byId.set(id, [row])
      else there.push(row)
    }
  return (ids) => [...new Set([...ids].flatMap((id) => byId.get(id) ?? []))]
}

export interface RulesAsked {
  readonly writer: RecordWriter
  readonly around: Around
  /** New records that were refused before. */
  readonly lost: ReadonlySet<string>
  /** Those that went since the rows were asked the last time; null: they were not asked yet. */
  readonly since: Iterable<string> | null
}

/** Each time only those are asked again that hang on one that went: a thousand may go one after the other. */
export function keepRules(
  all: readonly AcceptedRow[],
  { writer, around, lost, since }: RulesAsked,
): Kept {
  const refused: RowRefused[] = []
  const byId = new Map(all.map((row) => [row.id, row]))
  const at = { writer, around, byId, lost: new Set(lost) }
  const hangingOn = whoHangsOn(all, around)
  for (let asked = since === null ? all : hangingOn(since); ;) {
    const out = asked.flatMap((row) =>
      byId.has(row.id)
        ? (lostLinks(row, at) ??
          mismatched(row, at) ??
          leavesBehind(row, at) ??
          linked(row, at) ??
          [])
        : [],
    )
    if (out.length === 0) return { rows: [...byId.values()], refused }
    refused.push(...out)
    for (const { id } of out) {
      if (byId.get(id)?.op === 'create') at.lost.add(id)
      byId.delete(id)
    }
    asked = hangingOn(out.map(({ id }) => id))
  }
}
