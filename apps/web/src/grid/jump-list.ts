import type { Locale } from '../messages.ts'
import { plain } from '../ui/plain.ts'
import { labelText } from '../ui/show.ts'
import type { GridColumn } from './types.ts'

export interface JumpGroup {
  readonly id: string
  /** Null for columns that stand in no group. */
  readonly name: string | null
  readonly columns: readonly GridColumn[]
}

/** The columns by their groups, in the order of the table; a search finds a group by its name too. */
export function jumpList(
  columns: readonly GridColumn[],
  search: string,
  locale: Locale,
): readonly JumpGroup[] {
  const words = plain(search, locale).split(' ').filter(Boolean)
  const fits = ({ name, top, path }: GridColumn): boolean => {
    const text = plain(
      [labelText(top?.label ?? {}, locale, ''), labelText(name, locale, path)].join(' '),
      locale,
    )
    return words.every((word) => text.split(/[\s,/()]+/).some((part) => part.startsWith(word)))
  }
  const groups: JumpGroup[] = []
  for (const column of columns.filter(fits)) {
    const id = column.top?.id ?? ''
    const last = groups.at(-1)
    if (last?.id === id) {
      groups[groups.length - 1] = { ...last, columns: [...last.columns, column] }
    } else {
      const name = column.top === undefined ? null : labelText(column.top.label, locale, id)
      groups.push({ id, name, columns: [column] })
    }
  }
  return groups
}
