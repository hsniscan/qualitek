/** Reads the values a condition asks for from a record that is being written, as it will be. */
import { GROUP_ITEM } from '@qualitek/definition'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import type { Problem } from './errors.ts'
import { UNKNOWN } from './evaluate.ts'
import type { ReadValue } from './evaluate.ts'
import { targetsOf } from './links.ts'
import type { LinkChange } from './links.ts'
import { ownField } from './paths.ts'
import type { LinkField, RecordModel } from './types.ts'

export interface RecordAsWritten {
  readonly model: RecordModel
  /** `data` after the write. */
  readonly data: JsonObject
  /** The links the request writes, by field; null: something is wrong with them. */
  readonly links: ReadonlyMap<string, LinkChange | null>
  readonly isNew: boolean
  /** What was refused: such a value is not known. */
  readonly wrong: readonly Problem[]
  /** The party field of a new record that may still be filled in. */
  readonly awaited: string | null
}

/** Of a record that is there only the only link of a field is known, and only when the request writes it. */
function linkValue(
  { links, isNew }: RecordAsWritten,
  name: string,
  { many }: LinkField,
): JsonValue | undefined | typeof UNKNOWN {
  const change = links.get(name)
  if (change === undefined) return isNew ? undefined : UNKNOWN
  if (change === null || (many && !isNew)) return UNKNOWN
  return many ? targetsOf(change) : targetsOf(change)[0]
}

/** `item`: the item of the group the condition stands in. */
export function recordReader(record: RecordAsWritten): (item: string | null) => ReadValue {
  const { model, data, wrong, awaited } = record
  // looked up for every condition of every row, so the errors are gone through once
  const placed = (path: string, item: string | null): string => `${path}\n${item ?? ''}`
  const wrongPlaces = new Set(wrong.map(({ path, item }) => placed(path, item ?? null)))
  return (current) => (asked) => {
    const path = current === null ? asked : asked.replace(GROUP_ITEM, current)
    const found = ownField(model, path)
    if (found === null || found.index !== null) return UNKNOWN
    const { field, item } = found
    if (field.path === awaited || wrongPlaces.has(placed(field.path, item))) return UNKNOWN
    if (field.type === 'closed' || field.type === 'table' || field.type === 'group') return UNKNOWN
    if (field.type === 'link') return linkValue(record, field.path, field)
    const [head = '', part = ''] = field.path.split('.')
    return item === null ? get(data, head) : get(get(get(data, head), item), part)
  }
}
