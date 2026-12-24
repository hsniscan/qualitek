/** Values that stand beside a link or in a row of a table, as they are when an operation is undone. */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import type { PartFields } from '../model/types.ts'
import { fits, same } from './plan-fields.ts'
import type { IsNeeded } from './plan-fields.ts'
import { skip } from './skipped.ts'
import type { Skip } from './skipped.ts'

export interface PartChange {
  readonly part: string
  readonly path: string
  readonly old: JsonValue | null
  readonly now: JsonValue | null
}

/** Link or row -> its values as the operation left it, of those somebody changed since. */
export type LaterParts = ReadonlyMap<string, ReadonlyMap<string, JsonValue | null>>

/** Whether nothing beside the link or in the row was changed since the operation; or it was put back. */
export const isAsLeft = (id: string, data: JsonObject, later: LaterParts): boolean =>
  [...(later.get(id) ?? [])].every(([part, value]) => same(get(data, part), value))

/**
 * Whether a link or a row that ended may stand again with these values: they fit, and none that is needed is missing.
 * As in a new one a file may be missing, which nobody can send yet (parts.ts), and so may what the engine writes. A
 * value no field has any more stays, as it does in those that never ended.
 */
export const partsFit = (fields: PartFields, data: JsonObject, needs: IsNeeded): boolean =>
  [...fields].every(([part, field]) => {
    const value = get(data, part) ?? null
    if (value !== null) return fits(field, value)
    return field.type === 'closed' || field.type === 'file' || !needs(field)
  })

export interface PartsPlan {
  readonly data: JsonObject
  readonly skipped: readonly Skip[]
}

export function planParts(
  {
    fields,
    item,
    needs,
  }: { readonly fields: PartFields; readonly item: string; readonly needs: IsNeeded },
  data: JsonObject,
  changes: readonly PartChange[],
): PartsPlan {
  const skipped: Skip[] = []
  const going = changes.filter(({ part, path, old, now }) => {
    const field = fields.get(part)
    if (field === undefined) {
      skipped.push({ code: 'field_gone', place: null })
      return false
    }
    if (!same(get(data, part), now)) {
      skipped.push(skip('changed', path, item))
      return false
    }
    if (fits(field, old) && !(old === null && needs(field))) return true
    skipped.push(skip('invalid', path, item))
    return false
  })
  const written = Object.entries({
    ...data,
    ...Object.fromEntries(going.map(({ part, old }) => [part, old])),
  })
  return {
    data: Object.fromEntries(written.filter((e): e is [string, JsonValue] => e[1] !== null)),
    skipped,
  }
}
