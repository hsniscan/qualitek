/**
 * The history of a record that is opened (decision 0019 §5): first that it was, then a row for everything that has a
 * value, so that the record can be put together again from its history alone.
 */
import type { JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import { writeChange } from '../model/change-path.ts'
import type { ChangeColumns, ChangePlace } from '../model/change-path.ts'
import type { Cells, NewLink, NewTableRow } from './new-parts.ts'
import type { NewRecord } from './settled-row.ts'

export interface ChangeRow extends ChangeColumns {
  readonly recordId: string
  readonly type: string
  readonly oldValue: JsonValue | null
  readonly newValue: JsonValue | null
  readonly byEngine: boolean
}

interface Added {
  readonly place: ChangePlace
  readonly value: JsonValue
  readonly byEngine: boolean
}

function valuesOf({ model, write, numbers }: NewRecord): readonly Added[] {
  const filled = new Set(write.filled.map(({ path, item }) => `${path} ${item ?? ''}`))
  const plain = Object.entries(write.data).flatMap(([field, value]): Added[] => {
    if (value === null) return []
    if (model.fields.get(field)?.type !== 'group')
      return [{ place: { at: 'field', field }, value, byEngine: filled.has(`${field} `) }]
    return Object.entries(isObject(value) ? value : {}).flatMap(([groupItem, parts]) =>
      Object.entries(isObject(parts) ? parts : {}).map(([part, inner]) => ({
        place: { at: 'group' as const, field, groupItem, part },
        value: inner,
        byEngine: filled.has(`${field}.${part} ${groupItem}`),
      })),
    )
  })
  const numbered = Object.entries(numbers).map(([field, value]) => ({
    ...{ place: { at: 'field' as const, field }, value, byEngine: true },
  }))
  return [...plain, ...numbered]
}

const cellsOf = (
  { data, filled }: Cells,
  placeOf: (part: string) => ChangePlace,
): readonly Added[] =>
  Object.entries(data).map(([part, value]) => ({
    ...{ place: placeOf(part), value, byEngine: filled.has(part) },
  }))

const linkAdded = (link: NewLink): readonly Added[] => {
  const { id: linkId, field, to, position } = link
  return [
    { place: { at: 'link', field, linkId }, value: { id: to, position }, byEngine: false },
    ...cellsOf(link, (part) => ({ at: 'linkPart', field, linkId, part })),
  ]
}

const rowAdded = (row: NewTableRow): readonly Added[] => {
  const { id: rowId, field, position } = row
  return [
    { place: { at: 'row', field, rowId }, value: { id: rowId, position }, byEngine: false },
    ...cellsOf(row, (part) => ({ at: 'cell', field, rowId, part })),
  ]
}

export function changesOfNew(
  record: NewRecord,
  links: readonly NewLink[],
  rows: readonly NewTableRow[],
): readonly ChangeRow[] {
  const added: readonly Added[] = [
    { place: { at: 'created' }, value: true, byEngine: false },
    ...valuesOf(record),
    ...links.flatMap(linkAdded),
    ...rows.flatMap(rowAdded),
  ]
  return added.map(({ place, value, byEngine }) => ({
    ...writeChange(place),
    ...{ recordId: record.id, type: record.model.id, oldValue: null, newValue: value, byEngine },
  }))
}
