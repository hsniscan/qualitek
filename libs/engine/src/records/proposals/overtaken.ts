/**
 * What was written beside a value since it was asked for (decision 238). Whoever decides is told that the place, or one
 * that is decided together with it, is no longer what the side that asked has seen; they may accept it still.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { decidedWith } from '../../access/replace.ts'
import { showsField } from '../../access/row-filter.ts'
import { both, either, inProject } from '../../access/sql-parts.ts'
import { writeChange } from '../model/change-path.ts'
import type { ProposalReader } from './types.ts'

/** A place of a proposal (`k1.result`) as the history writes it: the path of the group, and the item beside it. */
function changedAt(path: string, place: string): { readonly path: string; readonly item: string } {
  const [field = '', part] = path.split('.')
  const [groupItem = ''] = place.split('.')
  const { path: written, item } = writeChange(
    part === undefined ? { at: 'field', field } : { at: 'group', field, groupItem, part },
  )
  return { path: written, item: item ?? '' }
}

/**
 * Those of the open proposals `ids`. A yes to what the same side asked for is no reason, nor that it was undone: it is
 * their own value that stood there. `pathOf`: place -> the path of a role's field list, of every place that waits.
 */
export async function overtakenOf(
  tx: ScopedDb,
  { access, at }: ProposalReader,
  grant: RecordGrant<'read'>,
  {
    ids,
    pathOf,
  }: { readonly ids: readonly string[]; readonly pathOf: ReadonlyMap<string, string> },
): Promise<ReadonlySet<string>> {
  if (ids.length === 0) return new Set()
  // `of`: the place that waits; `place`: one whose change is asked for it
  const pairs = [...pathOf].flatMap(([of, path]) =>
    decidedWith(access.compiled, grant.type, path).map((name) => {
      const place = name === path ? of : name
      return { of, place, field: name, ...changedAt(name, place) }
    }),
  )
  const column = (name: 'of' | 'place' | 'field' | 'path' | 'item'): readonly string[] =>
    pairs.map((pair) => pair[name])
  const shown = either(
    [...new Set(column('field'))].map((field) =>
      both(sql<boolean>`p.field = ${field}`, showsField(grant, field, 'r', at)),
    ),
  )
  const { rows } = await sql<{ id: string }>`
    select v.id from value_proposal v join record r on r.id = v.record_id and ${inProject('r', at)}
     where v.id = any (${ids}::uuid[]) and ${inProject('v', at)} and exists (
       select 1 from record_change c
         join unnest(${column('of')}::text[], ${column('place')}::text[], ${column('field')}::text[],
                     ${column('path')}::text[], ${column('item')}::text[]) as p (of, place, field, path, item)
           on p.of = v.path and p.path = c.path and p.item = coalesce(c.item, '')
        where c.record_id = v.record_id and c.seq > v.record_seq and ${inProject('c', at)} and ${shown}
          and not exists (
            select 1 from value_proposal s
             where s.record_id = v.record_id and s.path = p.place and s.status = 'accepted' and ${inProject('s', at)}
               and coalesce(s.party_id, s.created_by) = coalesce(v.party_id, v.created_by)
               and (s.operation_id = c.operation_id or s.operation_id = (
                 select u.reverts_operation_id from operation u where u.id = c.operation_id and ${inProject('u', at)}))))`.execute(
    tx,
  )
  return new Set(rows.map(({ id }) => id))
}
