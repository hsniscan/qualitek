import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { blocksOf } from './blocks.ts'
import { fieldsOf, keyOf, sectionOfOne } from './draft.ts'
import { formText } from './messages-form.ts'
import { problemText } from './problem-text.ts'
import type { FormDefinition, FormRange } from './types.ts'
import type { RecordForm } from './use-record-form.ts'

// Why a record cannot be saved as it stands, in one line: where its sentence would be, and above the
// buttons for what no box can say. Only what is said already: nobody is corrected while still typing.

type Said = Pick<RecordForm, 'problemOf' | 'isReversed' | 'lacksOne'>

function reversedText(ranges: readonly FormRange[], state: Said, locale: Locale): string | null {
  const range = ranges.find(({ from, to }) => state.isReversed(from, to))
  if (range === undefined) return null
  return `${labelText(range.label, locale, range.from)}: ${formText(locale, 'range_reversed')}`
}

/** The first of them; null: nothing is said to be wrong. */
export function reasonText(form: FormDefinition, state: Said, locale: Locale): string | null {
  for (const field of fieldsOf(form)) {
    const code = state.problemOf(keyOf(field))
    if (code === null) continue
    return `${labelText(field.label, locale, field.path)}: ${problemText(code, field.rule, locale)}`
  }
  const reversed = reversedText(form.ranges, state, locale)
  if (reversed !== null || !state.lacksOne) return reversed
  return formText(locale, sectionOfOne(form) === -1 ? 'not_from_here' : 'one_needed')
}

/** Of a range whose ends stand apart, and of values none of which is here: no box says it. */
export function unplacedText(form: FormDefinition, state: Said, locale: Locale): string | null {
  const apart = form.ranges.filter(
    (range) =>
      !form.sections.some((section) =>
        blocksOf(section, [range]).some(({ kind }) => kind === 'range'),
      ),
  )
  const reversed = reversedText(apart, state, locale)
  if (reversed !== null) return reversed
  return state.lacksOne && sectionOfOne(form) === -1 ? formText(locale, 'not_from_here') : null
}
