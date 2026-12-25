import type { JsonObject } from '@qualitek/engine/records'
import type { ReadRecord } from '../api/records-client.ts'
import { plainOf, valueAt } from '../grid/write/cell-spot.ts'
import type { Unused } from '../grid/write/sought.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { fieldsOf } from './draft.ts'
import type { FormDefinition, FormField } from './types.ts'

// Somebody else was faster and has opened the record: what the person typed in the window is not in it, and they are
// told so where it is something else (decision 0024, section 10.5).

const nameIn = (value: unknown): string | null => {
  if (typeof value !== 'object' || value === null || !('name' in value)) return null
  return typeof value.name === 'string' ? value.name : null
}

/** As the window or the table would write it. */
function shown({ rule }: FormField, value: unknown, locale: Locale): string | undefined {
  if (typeof value === 'number') return value.toLocaleString(locale, { maximumFractionDigits: 10 })
  const all = (Array.isArray(value) ? value : [value]) as readonly unknown[]
  const texts = all.map((one) => {
    const option = rule.options?.find(({ id }) => id === one)
    if (option !== undefined) return labelText(option.label, locale, option.id)
    return nameIn(one) ?? (typeof one === 'string' ? one : undefined)
  })
  return texts.includes(undefined) ? undefined : texts.join(', ')
}

/** `record`: null when it could not be read, and then nothing is said of what is in it. */
export function unusedIn(
  form: FormDefinition,
  mine: JsonObject,
  record: ReadRecord | null,
  locale: Locale,
): readonly Unused[] {
  return fieldsOf(form).flatMap((field) => {
    const { path, item, label } = field
    const spot = { field: path, item }
    const typed = valueAt(mine, spot)
    if (plainOf(typed) === '') return []
    const isTold = record !== null && !record.closed.includes(path)
    const stands = isTold ? valueAt(record.values, spot) : undefined
    if (stands !== undefined && plainOf(stands) === plainOf(typed)) return []
    const said = { label, mine: shown(field, typed, locale) ?? '' }
    if (stands === undefined) return [{ ...said, theirs: undefined }]
    return [{ ...said, theirs: plainOf(stands) === '' ? null : shown(field, stands, locale) }]
  })
}
