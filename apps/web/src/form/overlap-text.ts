import { canFitOne } from '@qualitek/engine/records'
import type { Locale } from '../messages.ts'
import { isDirty, type ReadDraft } from './draft.ts'
import { formText } from './messages-form.ts'
import type { Draft, FormDefinition, OtherRow } from './types.ts'

// Which rows that are there already can fit the same record as the one being filled in (decision 0023,
// section 2): said while it is typed, and never a reason not to save it. Two rows of the same kind are
// compared by the engine; which rows there are, the page has read.

/** By name; the others are counted. */
const MOST_NAMED = 5

/** Null: none does, or what is typed is not a record yet. */
export function overlapText(
  form: FormDefinition,
  {
    draft,
    read,
    others,
  }: {
    readonly draft: Draft
    readonly read: ReadDraft
    readonly others: readonly OtherRow[]
  },
  locale: Locale,
): string | null {
  if (!isDirty(draft) || read.problems.size > 0 || read.reversed.size > 0) return null
  const found = others.filter(({ values }) =>
    form.lookups.some((lookup) => canFitOne(lookup, read.values, values)),
  )
  if (found.length === 0) return null
  const named = found
    .flatMap(({ key }) => (key === null ? [] : [key]))
    .toSorted(new Intl.Collator(locale, { numeric: true }).compare)
    .slice(0, MOST_NAMED)
  const rest = found.length - named.length
  const key = rest === 1 ? 'overlap_row' : 'overlap_rows'
  const names = rest === 0 ? named : [...named, formText(locale, key, { n: String(rest) })]
  const isHighest = form.lookups.every(({ highest }) => highest)
  return formText(locale, isHighest ? 'overlap_highest' : 'overlap', {
    others: new Intl.ListFormat(locale, { type: 'conjunction' }).format(names),
  })
}
