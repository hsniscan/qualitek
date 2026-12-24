/**
 * The links and table rows an operation touched, as they stand (decision 0019 §6): there or ended, and of the links what
 * they point to. That a record they point to was deleted since is a change of that record; whether the person could see
 * it is asked all the same.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { seenAsTarget } from '../../access/change-filter.ts'
import { inProject } from '../../access/sql-parts.ts'
import { LINK_COLUMNS } from '../write/standing.ts'
import type { LinkRow, StandingLink, StandingTableRow } from '../write/standing.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { Undone } from './changes.ts'

export interface Target {
  readonly type: string
  readonly key: string
  readonly isLive: boolean
  /** The person sees it as the target of a link, or would if it were not deleted. */
  readonly isSeen: boolean
}

export type MemberLink = StandingLink & { readonly isLive: boolean }
export type MemberRow = StandingTableRow & { readonly isLive: boolean }

export interface Members {
  readonly links: ReadonlyMap<string, MemberLink>
  readonly rows: ReadonlyMap<string, MemberRow>
  readonly targets: ReadonlyMap<string, Target>
}

const once = (ids: readonly string[]): readonly string[] => [...new Set(ids)]

export async function readTargets(
  tx: ScopedDb,
  { access, at }: RecordWriter,
  ids: readonly string[],
): Promise<Members['targets']> {
  if (ids.length === 0) return new Map()
  const seen = seenAsTarget(access, 't', 'any', at) ?? sql`false`
  const { rows } = await sql<Target & { id: string }>`
    select t.id, t.type, t.key, t.deleted_at is null as "isLive", coalesce(${seen}, false) as "isSeen"
      from record t where t.id = any (${once(ids)}::uuid[]) and ${inProject('t', at)}`.execute(tx)
  return new Map(rows.map(({ id, ...target }) => [id, target]))
}

/** The ids of the links and the rows that were changed, those of records that go or come back as a whole apart. */
export function membersIn(all: readonly Undone[]): {
  readonly links: readonly string[]
  readonly rows: readonly string[]
} {
  const places = all.flatMap(({ changes, asked }) => [...changes, ...asked].map((c) => c.place))
  return {
    links: once(places.flatMap((p) => ('linkId' in p ? [p.linkId] : []))),
    rows: once(places.flatMap((p) => ('rowId' in p ? [p.rowId] : []))),
  }
}

export async function readMembers(
  tx: ScopedDb,
  writer: RecordWriter,
  all: readonly Undone[],
): Promise<Members> {
  const { at } = writer
  const asked = membersIn(all.filter(({ kind }) => kind === 'changed'))
  const links =
    asked.links.length === 0
      ? []
      : (
          await sql<LinkRow & { isLive: boolean }>`
            select ${LINK_COLUMNS}, l.deleted_at is null as "isLive" from record_link l
             where l.id = any (${asked.links}::uuid[]) and ${inProject('l', at)}`.execute(tx)
        ).rows
  const rows =
    asked.rows.length === 0
      ? []
      : (
          await sql<MemberRow>`
            select w.id, w.field, w.row_key as "rowKey", w."position", w.data, w.deleted_at is null as "isLive"
              from record_row w
             where w.id = any (${asked.rows}::uuid[]) and ${inProject('w', at)}`.execute(tx)
        ).rows
  const targets = await readTargets(
    tx,
    writer,
    links.map(({ target }) => target),
  )
  return {
    links: new Map(
      links.map((link) => {
        const target = targets.get(link.target)
        const told = { targetKey: target?.key ?? '', isSeen: target?.isSeen === true }
        return [link.id, { ...link, ...told }]
      }),
    ),
    rows: new Map(rows.map((row) => [row.id, row])),
    targets,
  }
}
