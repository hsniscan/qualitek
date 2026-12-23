/** `data` of a record before and after a write (decision 0019 §2). Nothing in it is null: what has no value is not there. */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get, obj } from '@qualitek/definition/json'
import type { Parts } from './parts.ts'
import { sameValue } from './values.ts'

/** The plain fields of a record, or those of one item of a group. */
export interface DataPart {
  readonly group: string | null
  readonly item: string | null
  readonly parts: Pick<Parts, 'written' | 'filled'>
}

const isFull = (value: JsonValue | null): value is JsonValue =>
  value !== null && !(typeof value === 'object' && Object.keys(value).length === 0)

/** The values that are left when these are written over them. */
function merged(
  before: JsonObject,
  changes: Readonly<Record<string, JsonValue | null>>,
): JsonObject {
  const after = Object.entries({ ...before, ...changes })
  return Object.fromEntries(after.filter(([, value]) => isFull(value)))
}

/** `data` as it will be. A field the definition no longer has stays as it is. */
export function dataAfter(before: JsonObject, sections: readonly DataPart[]): JsonObject {
  return sections.reduce<JsonObject>((data, { group, item, parts }) => {
    const changes = { ...parts.filled, ...parts.written }
    if (group === null || item === null) return merged(data, changes)
    const items = obj(get(data, group))
    return merged(data, {
      [group]: merged(items, { [item]: merged(obj(get(items, item)), changes) }),
    })
  }, before)
}

/** The keys that change, each with its new value; null: the key goes. */
export function changedKeys(
  before: JsonObject,
  after: JsonObject,
): Readonly<Record<string, JsonValue | null>> {
  const names = [...new Set([...Object.keys(before), ...Object.keys(after)])]
  const changed = names.filter((name) => !sameValue(get(before, name), get(after, name)))
  return Object.fromEntries(changed.map((name) => [name, get(after, name) ?? null]))
}
