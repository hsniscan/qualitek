/**
 * The texts that do not fit their fields (decision 0034 §4a), group by group: what the file said in a field, of whose
 * records, and on how many. Only of records the person sees and of fields they may filter by (`has_text`): what a group
 * counts, the list finds. A field that is closed to them on some records is therefore left out on all.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { rowFilter } from '../../access/row-filter.ts'
import type { Named } from '../../access/told.ts'
import { readFilter } from '../model/filter.ts'
import { ownField } from '../model/paths.ts'
import { placesOf } from '../model/texts.ts'
import type { RecordModel } from '../model/types.ts'
import { isTextAt } from './condition-sql.ts'
import { listFields } from './list-fields.ts'
import type { ListFields } from './list-fields.ts'
import { filterFields } from './list-records.ts'
import type { RecordReader } from './load.ts'
import { partiesBy } from './parties.ts'

/** How many are given; whoever puts the largest right sees the next. */
export const TEXT_GROUPS = 200

export interface TextGroup {
  /** As `$text` has it: `crew[1]` is one place of `crew`. */
  readonly path: string
  /** `undefined`: the field is a link, and nothing it could point to was found. */
  readonly kind: 'undefined' | 'unfit'
  readonly text: string
  /** Whose the records are; null: nobody's, or the person does not see the field that says it. */
  readonly party: Named | null
  /** Records. */
  readonly count: number
}

export interface TextGroups {
  /** The largest first. */
  readonly groups: readonly TextGroup[]
  readonly more: boolean
}

interface Found {
  readonly path: string
  readonly text: string
  readonly party: string | null
  readonly count: number
}

/** The fields `{ has_text: true }` asks about: also those whose texts may be linked (bind-check.ts). */
export function askedPaths(model: RecordModel, fields: ListFields): readonly string[] {
  const read = readFilter({ has_text: true }, filterFields(fields), '', placesOf(model))
  return read.ok && read.filter.op === 'has_text' ? read.filter.paths : []
}

/** Whether the groups are divided by whose the records are: not for somebody who does not see it on every one. */
export const isFirmShown = ({ partyField }: RecordModel, fields: ListFields): boolean =>
  partyField !== null && fields.of(partyField) !== null

export async function textGroups(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
): Promise<TextGroups> {
  const { models, at } = reader
  const model = models.types.get(grant.type)
  const fields = listFields(reader, grant)
  const paths = model === undefined ? [] : askedPaths(model, fields)
  if (model === undefined || paths.length === 0) return { groups: [], more: false }
  const party = isFirmShown(model, fields) ? sql`r.party_id` : sql`null::uuid`
  // `data` is unpacked once in each row (`offset 0`, list-fields.ts); most records have no text
  const { rows } = await sql<Found>`
    select t.name as path, t.text, r.party, count(*)::int as count
      from (select ${party} as party, r.data -> '$text' as texts from record r
             where ${rowFilter(grant, at).covers('r')} offset 0) r
     cross join lateral jsonb_each_text(r.texts) as t(name, text)
     where r.texts is not null and ${isTextAt(sql`t.name`, paths)}
     group by t.name, t.text, r.party
     order by count(*) desc, t.name collate "C", t.text collate "C", r.party nulls last
     limit ${TEXT_GROUPS + 1}`.execute(tx)
  const given = rows.slice(0, TEXT_GROUPS)
  const firms = await partiesBy(
    tx,
    'id',
    given.flatMap((row) => row.party ?? []),
    at,
  )
  return {
    groups: given.map(({ path, text, party: id, count }) => {
      const firm = id === null ? undefined : firms.get(id)
      return {
        path,
        kind: ownField(model, path)?.field.type === 'link' ? 'undefined' : 'unfit',
        text,
        party: firm === undefined ? null : { id: firm.id, name: firm.name },
        count,
      }
    }),
    more: rows.length > TEXT_GROUPS,
  }
}
