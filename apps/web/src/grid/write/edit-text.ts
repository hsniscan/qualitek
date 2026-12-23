import { plainNumber } from '@qualitek/engine/records'
import type { Locale } from '../../messages.ts'
import { labelText } from '../../ui/show.ts'
import type { CellRule } from './cell-rule.ts'
import type { CellValue } from './read-cell.ts'

// What stands in the box when a cell is opened to be changed: read again it is the same value (decision
// 0024, section 2). Not what the table shows: that has thousands in groups and a unit.

const WORDS = {
  tr: { yes: 'Evet', no: 'Hayır', between: 'ile' },
  en: { yes: 'Yes', no: 'No', between: 'to' },
} as const

const numberText = (value: number, locale: Locale): string =>
  locale === 'tr' ? plainNumber(value).replace('.', ',') : plainNumber(value)

function dayText(value: string, locale: Locale): string {
  const [year = '', month = '', day = ''] = value.split('-')
  return [day, month, year].join(locale === 'tr' ? '.' : '/')
}

/** Of a record, a party or a person the caller knows the name; here it is empty. */
export function editText(value: CellValue | null, rule: CellRule, locale: Locale): string {
  if (value === null) return ''
  if (typeof value === 'boolean') return value ? WORDS[locale].yes : WORDS[locale].no
  if (typeof value === 'number') return numberText(value, locale)
  if (typeof value === 'object' && 'from' in value) {
    const [from, to] = [numberText(value.from, locale), numberText(value.to, locale)]
    return `${from} ${WORDS[locale].between} ${to}`
  }
  if (rule.type === 'date') return dayText(value as string, locale)
  if (rule.type !== 'choice') return value as string
  const chosen: readonly string[] = typeof value === 'string' ? [value] : value
  return chosen
    .map((id) =>
      labelText(rule.options?.find((option) => option.id === id)?.label ?? {}, locale, id),
    )
    .join(rule.many === true ? '; ' : ', ')
}
