import { dayText, numberText, type CellContext } from '../cell-value.ts'
import type { GridColumn } from '../types.ts'
import { ownOptions, wordFor } from './OptionTicks.tsx'
import type { FilterValue } from './query.ts'
import type { NameOf } from './types.ts'

function listText(
  field: GridColumn,
  ids: readonly string[],
  context: CellContext,
  nameOf: NameOf,
): string {
  const { t } = context
  const own = ownOptions(field, context)
  const [first = ''] = ids
  const found = own === null ? nameOf(field.path, first) : own.find(({ id }) => id === first)?.label
  // On its way, or gone from the list.
  if (found === undefined) return t('filter_chosen', { n: ids.length })
  const name = found ?? t(wordFor('filter_closed', field))
  return ids.length === 1 ? name : t('filter_more_chosen', { first: name, n: ids.length - 1 })
}

function endsText(
  { type, unit }: GridColumn,
  { from, to }: Extract<FilterValue, { readonly kind: 'between' }>,
  { t, locale }: CellContext,
): string {
  // A share has its sign in the number.
  const after = unit === undefined || unit === '%' ? '' : ` ${unit}`
  const write = (end: number | string | null): string =>
    typeof end === 'number'
      ? `${numberText(end, locale, unit)}${after}`
      : dayText(end ?? '', locale)
  const [first, last] = [write(from), write(to)]
  if (from !== null && to !== null) return t('filter_between', { from: first, to: last })
  if (type === 'number')
    return to === null ? t('filter_at_least', { from: first }) : t('filter_at_most', { to: last })
  return to === null ? t('filter_since', { from: first }) : t('filter_until', { to: last })
}

function withoutEmpty(
  field: GridColumn,
  value: Exclude<FilterValue, { readonly kind: 'presence' }>,
  context: CellContext,
  nameOf: NameOf,
): string | null {
  switch (value.kind) {
    case 'list':
      return value.ids.length === 0 ? null : listText(field, value.ids, context, nameOf)
    case 'between':
      return value.from === null && value.to === null ? null : endsText(field, value, context)
    case 'text':
      return value.text === '' ? null : `“${value.text}”`
  }
}

/** What a filter is set to, in a few words. */
export function filterText(
  field: GridColumn,
  value: FilterValue,
  context: CellContext,
  nameOf: NameOf,
): string {
  const { t } = context
  if (value.kind === 'presence') return t(value.filled ? 'filter_filled' : 'filter_empty')
  const text = withoutEmpty(field, value, context, nameOf)
  if (text === null) return t('filter_empty')
  return value.empty ? t('filter_or_empty', { value: text }) : text
}
