import type { Locale } from '../messages.ts'
import { isEmptyEntry, keyOf } from './draft.ts'
import { formText } from './messages-form.ts'
import { shownValue } from './shown-value.ts'
import type { Draft, Entry, FormDefinition, FormField } from './types.ts'

// A window whose form is not this person's any more (decision 0031, section 6): it is only read. What they typed stands
// in it as a text, to be copied; nothing that was read with the rights of before does.

/**
 * `changed`: its form is another one by now; `closed`: they have none any more; `over`: nor the table; `gone`: the
 * record is deleted, or closed to them.
 */
export type WindowLock = 'changed' | 'closed' | 'over' | 'gone'

function typedText(field: FormField, entry: Entry, locale: Locale): string {
  if (isEmptyEntry(entry)) return shownValue(field, null, locale)
  return typeof entry === 'string' ? entry : shownValue(field, entry, locale)
}

/** `hasEmptied`: also what was emptied is something they did, as over a record. */
export function lockedForm(
  form: FormDefinition,
  typed: Draft,
  { locale, hasEmptied }: { readonly locale: Locale; readonly hasEmptied: boolean },
): FormDefinition {
  const { recordType, recordLabel, label } = form
  const sections = form.sections.map(({ label: name, fields }) => ({
    ...(name === undefined ? {} : { label: name }),
    fields: fields.flatMap((field): readonly FormField[] => {
      const entry = typed[keyOf(field)]
      if (entry === undefined || (isEmptyEntry(entry) && !hasEmptied)) return []
      const { path, item, label: own, rule } = field
      const fixed = typedText(field, entry, locale)
      return [{ path, ...(item === undefined ? {} : { item }), label: own, rule, fixed }]
    }),
  }))
  return {
    ...{ recordType, recordLabel, label },
    sections: sections.filter(({ fields }) => fields.length > 0),
    ...{ ranges: [], oneOf: [], sentence: null, lookups: [] },
  }
}

/** `isUnknown`: no answer came to what was sent from it. */
export function lockText(
  lock: WindowLock,
  { hasTyped, isUnknown }: { readonly hasTyped: boolean; readonly isUnknown: boolean },
  locale: Locale,
): string {
  if (isUnknown)
    return formText(locale, lock === 'changed' ? 'lock_unknown' : 'lock_closed_unknown')
  const why = formText(
    locale,
    lock === 'gone'
      ? 'change_gone'
      : lock === 'closed' || lock === 'over'
        ? 'lock_closed'
        : hasTyped
          ? 'lock_changed'
          : 'lock_changed_empty',
  )
  if (lock === 'changed') return why
  return `${why} ${formText(locale, hasTyped ? 'lock_typed' : 'lock_empty')}`
}
