/** The field a change of the history is about (change-path.ts), as the definition of today has it. */
import type { ChangePlace } from './change-path.ts'
import type { RecordField, RecordModel } from './types.ts'

/** Of a link or a table row that field itself; undefined: the definition has none, or the place is none. */
export function fieldAtPlace(
  model: RecordModel | undefined,
  place: ChangePlace,
): RecordField | undefined {
  if (!('field' in place)) return undefined
  const field = model?.fields.get(place.field)
  switch (place.at) {
    case 'group':
    case 'textPart':
      return field?.type === 'group'
        ? field.items.get(place.groupItem)?.fields.get(place.part)
        : undefined
    case 'linkPart':
      return field?.type === 'link' ? field.through.get(place.part) : undefined
    case 'cell':
      return field?.type === 'table' ? field.columns.get(place.part) : undefined
    // no group has a link in it
    case 'groupLink':
      return undefined
    default:
      return field
  }
}
