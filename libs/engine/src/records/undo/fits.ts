/** Whether an old value may stand in its field again (decision 0030 §6, decision 0019 §6). */
import type { JsonValue } from '@qualitek/definition'
import type { PartField } from '../model/types.ts'
import { checkValue, sameValue } from '../model/values.ts'

export const same = (a: JsonValue | null | undefined, b: JsonValue | null | undefined): boolean =>
  sameValue(a ?? undefined, b ?? undefined)

/** Whether the field may hold the value again; that it is needed and would be empty is asked with the whole record. */
export function fits(field: PartField, old: JsonValue | null): boolean {
  if (field.type === 'closed') return field.loaded !== null && fits(field.loaded, old)
  if (old === null) return true
  const checked = checkValue(field, old, old)
  return 'value' in checked && same(checked.value, old)
}
