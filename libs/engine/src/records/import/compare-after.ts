/**
 * What became of records since a file was taken out of them (decision 0035 §5): whether a place was changed after the
 * change the mark of the row names, and what stood there then. By the numbers of the changes, never by their values.
 */
import type { JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { CREATED } from '../../access/marks-of-change.ts'
import { inProject } from '../../access/sql-parts.ts'
import { rolePathOf } from '../model/change-path.ts'
import { ownField } from '../model/paths.ts'
import type { RecordModel } from '../model/types.ts'
import { knownRecords } from '../write/facts.ts'
import type { Standing } from '../write/standing.ts'
import type { RecordWriter } from '../write/writer.ts'
import { isId } from './compare-rows.ts'
import type { FileUploads } from './file-uploads.ts'

interface ChangeRow {
  readonly id: string
  readonly seq: string
  readonly path: string
  readonly item: string | null
  readonly link: string | null
  readonly before: JsonValue | null
  readonly after: JsonValue | null
  readonly operation: string
  readonly byEngine: boolean
}
interface Member {
  readonly id: string
  readonly position: number
}
const memberOf = (value: JsonValue | null): Member | null => {
  if (!isObject(value)) return null
  const { id, position } = value
  return isId(id) && typeof position === 'number' ? { id, position } : null
}

/** `unknown`: a link came or went that the person is not told of. */
export type Became = 'same' | 'changed' | 'unknown'
export interface After {
  readonly became: (id: string, seq: bigint, path: string) => Became
  /** What the place pointed to then, links and companies alone; those the person does not see are among them. */
  readonly pointedTo: (standing: Standing, seq: bigint, path: string) => readonly string[]
  /**
   * Whether an upload of the file wrote the place, and that is not undone; never of a link the person is not told of,
   * and not where a rule alone wrote with it. `granted`: operations that count as well (grantedTo).
   */
  readonly wrote: (id: string, seq: bigint, path: string, granted?: ReadonlySet<string>) => boolean
  /** The links that uploads of the file have put into the field. */
  readonly linked: (id: string, path: string) => readonly string[]
  /** An upload of the file has opened the record. */
  readonly opened: (id: string) => boolean
}

/** `since`: record -> the number of a change; what came before the lowest one of it is not read. */
export async function changesAfter(
  tx: ScopedDb,
  writer: Pick<RecordWriter, 'access' | 'models' | 'at' | 'userId'>,
  model: RecordModel,
  uploads: FileUploads,
  since: ReadonlyMap<string, bigint>,
): Promise<After> {
  const { at } = writer
  const seqs = [...since.values()].map(String)
  const { rows } =
    since.size === 0
      ? { rows: [] }
      : // `offset 0` keeps each record to its own changes: after a big upload, before the tables are analysed, a plain join
        // put every mark beside the whole history of the project and took seconds (decision 0035, notes of 6-6c1)
        await sql<ChangeRow>`
    select c.record_id as id, c.seq::text as seq, c.path, c.item, c.link_id as link,
           c.old_value as before, c.new_value as after, c.operation_id as operation,
           c.by_engine as "byEngine"
      from unnest(${[...since.keys()]}::uuid[], ${seqs}::bigint[]) m (id, seq)
     cross join lateral (
       select * from record_change c
        where c.record_id = m.id and c.seq > m.seq and ${inProject('c', at)} offset 0) c
     order by c.seq`.execute(tx)
  const byRecord = Map.groupBy(rows, ({ id }) => id)
  const targets = rows.flatMap(({ link, before, after }) =>
    link === null ? [] : [before, after].flatMap((value) => memberOf(value)?.id ?? []),
  )
  const known = await knownRecords(tx, writer, [...new Set(targets)])
  const isTold = ({ link, before, after }: ChangeRow): boolean =>
    link === null ||
    [before, after].every((value) => {
      const to = memberOf(value)
      return to === null || known.get(to.id)?.isSeen === true
    })
  /** The changes of the field after that one; of one item of a group alone, where the path names it. */
  const changesOf = (id: string, seq: bigint, path: string): readonly ChangeRow[] => {
    const found = ownField(model, path)
    if (found === null) return []
    return (byRecord.get(id) ?? []).filter(
      (row) =>
        BigInt(row.seq) > seq &&
        rolePathOf(row) === found.field.path &&
        (found.item === null || row.item === found.item),
    )
  }
  const isOwn = ({ operation }: ChangeRow): boolean => uploads.of.has(operation)
  /** Without what an upload of the file wrote and undid again: there stands what stood before it. */
  const standingOf = (all: readonly ChangeRow[]): readonly ChangeRow[] => {
    const undoneAt = new Map<string, number>()
    all.forEach(({ operation }, n) => {
      const of = uploads.of.get(operation)
      if (of !== undefined && of !== operation) undoneAt.set(of, n)
    })
    return all.filter(({ operation }, n) => {
      const of = uploads.of.get(operation)
      return of === undefined || (!uploads.undone.has(of) && n > (undoneAt.get(of) ?? -1))
    })
  }
  const changesAt = (id: string, seq: bigint, path: string): readonly ChangeRow[] => {
    const index = ownField(model, path)?.index ?? null
    return standingOf(
      changesOf(id, seq, path).filter(({ link, item, before, after }) => {
        if (index === null) return true
        // a link that is moved leaves one place and comes to another
        return link === null
          ? item === String(index)
          : [before, after].some((value) => memberOf(value)?.position === index)
      }),
    )
  }
  return {
    wrote: (id, seq, path, granted) => {
      const own = changesAt(id, seq, path).filter(
        (change) => !change.byEngine && (isOwn(change) || granted?.has(change.operation) === true),
      )
      return own.length > 0 && own.every(isTold)
    },
    linked: (id, path) =>
      standingOf(changesOf(id, 0n, path))
        .filter((change) => change.link !== null && isOwn(change))
        .flatMap(({ after }) => memberOf(after)?.id ?? []),
    opened: (id) =>
      standingOf((byRecord.get(id) ?? []).filter(({ path }) => path === CREATED)).some(isOwn),
    became: (id, seq, path) => {
      const here = changesAt(id, seq, path)
      // what others wrote before the file did was put to the person then
      const others = here.slice(here.findLastIndex(isOwn) + 1)
      if (others.length === 0) return 'same'
      return others.some(isTold) ? 'changed' : 'unknown'
    },
    pointedTo: (standing, seq, path) => {
      const found = ownField(model, path)
      if (found === null) return []
      const { field, item, index } = found
      const changes = changesOf(standing.id, seq, path)
      if (field.type === 'party' && item === null) {
        const first = changes.find((row) => row.path === field.path)
        const id = first === undefined ? standing.data[path] : first.before
        return isId(id) ? [id] : []
      }
      if (field.type !== 'link' || item !== null) return []
      const links = new Map<string, Member>(
        (standing.links ?? [])
          .filter((link) => link.field === field.path)
          .map(({ id, target, position }) => [id, { id: target, position }]),
      )
      for (const { link, before } of changes.toReversed()) {
        if (link === null) continue
        const was = memberOf(before)
        if (was === null) links.delete(link)
        else links.set(link, was)
      }
      return [...links.values()]
        .filter(({ position }) => index === null || position === index)
        .sort((a, b) => a.position - b.position)
        .map(({ id }) => id)
    },
  }
}
