import type { CellValue } from '../grid/write/read-cell.ts'
import { editText } from '../grid/write/edit-text.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import { formText } from './messages-form.ts'
import type { FormField } from './types.ts'

// The value of a field as a text beside the boxes, or in place of one.

const nameIn = (value: unknown): string | null => {
  if (typeof value !== 'object' || value === null || !('name' in value)) return null
  return typeof value.name === 'string' ? value.name : null
}
/** Of a link: the numbers of the records. */
const keysIn = (value: unknown): readonly string[] | null => {
  if (typeof value !== 'object' || value === null || !('items' in value)) return null
  const items = Array.isArray(value.items) ? (value.items as readonly { key?: unknown }[]) : []
  return items.flatMap(({ key }) => (typeof key === 'string' ? [key] : []))
}

/** As the window or the table would write it; undefined: it cannot be said. */
export function valueText(
  { rule, names }: FormField,
  value: unknown,
  locale: Locale,
): string | undefined {
  if (typeof value === 'number') return value.toLocaleString(locale, { maximumFractionDigits: 10 })
  if (typeof value === 'boolean' || rule.type === 'date' || rule.type === 'range')
    return editText(value as CellValue, rule, locale)
  const keys = keysIn(value)
  if (keys !== null) return keys.join(', ')
  const all = (Array.isArray(value) ? value : [value]) as readonly unknown[]
  const texts = all.map((one) => {
    const option = rule.options?.find(({ id }) => id === one)
    if (option !== undefined) return labelText(option.label, locale, option.id)
    return nameIn(one) ?? names?.get(String(one)) ?? (typeof one === 'string' ? one : undefined)
  })
  return texts.includes(undefined) ? undefined : texts.join(', ')
}

const isEmpty = (value: unknown): boolean =>
  value === null ||
  value === undefined ||
  value === '' ||
  (Array.isArray(value) && value.length === 0)

/** With a word for nothing: that of the field ("All"), or "empty". */
export function shownValue(
  field: FormField,
  value: unknown,
  locale: Locale,
  { withUnit = false }: { readonly withUnit?: boolean } = {},
): string {
  const empty =
    field.emptyLabel === undefined
      ? formText(locale, 'empty')
      : labelText(field.emptyLabel, locale, '')
  const text = isEmpty(value) ? '' : (valueText(field, value, locale) ?? '')
  if (text === '') return empty
  const { unit } = field.rule
  if (!withUnit || unit === undefined) return text
  return unit === 'in' ? `${text} ${formText(locale, 'unit_inch')}` : `${text} ${unit}`
}
