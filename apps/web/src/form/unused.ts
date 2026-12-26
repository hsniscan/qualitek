import type { JsonObject } from '@qualitek/engine/records'
import type { ReadRecord } from '../api/records-client.ts'
import { plainOf, valueAt } from '../grid/write/cell-spot.ts'
import type { Unused } from '../grid/write/sought.ts'
import type { Locale } from '../messages.ts'
import { fieldsOf } from './draft.ts'
import { valueText } from './shown-value.ts'
import type { FormDefinition } from './types.ts'

// Somebody else was faster and has opened the record: what the person typed in the window is not in it, and they are
// told so where it is something else (decision 0024, section 10.5).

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
    const said = { label, mine: valueText(field, typed, locale) ?? '' }
    if (stands === undefined) return [{ ...said, theirs: undefined }]
    return [{ ...said, theirs: plainOf(stands) === '' ? null : valueText(field, stands, locale) }]
  })
}
