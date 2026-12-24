import type { Locale } from '../../messages.ts'
import { plain } from '../../ui/plain.ts'
import { labelText } from '../../ui/show.ts'
import type { GridColumn } from '../types.ts'

/** The columns a search finds, in the order they come in; one is found by the name of its group too. */
export function findColumns(
  columns: readonly GridColumn[],
  search: string,
  locale: Locale,
): readonly GridColumn[] {
  const words = plain(search, locale).split(' ').filter(Boolean)
  return columns.filter(({ name, top, path }) => {
    const text = plain(
      [labelText(top?.label ?? {}, locale, ''), labelText(name, locale, path)].join(' '),
      locale,
    )
    return words.every((word) => text.split(/[\s,/()]+/).some((part) => part.startsWith(word)))
  })
}
