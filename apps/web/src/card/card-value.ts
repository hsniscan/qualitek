import type { CardField } from '../api/card-schemas.ts'
import { cellView, type CellContext, type CellView } from '../grid/cell-value.ts'
import type { GridColumn, GridOption, GridRow } from '../grid/types.ts'
import { groupCell } from './card-links.ts'

// A value on a card is written as the table writes it (grid/cell-value.ts): here it is told where in the record it is.

/** What a value is read from: the record, a linked one in a list, or a row inside it. */
export interface ValuesOnCard {
  readonly values: Readonly<Record<string, unknown>>
  readonly closed: readonly string[]
  /** As of a row of a table (grid/marks/). */
  readonly texts?: GridRow['texts']
  readonly doubts?: GridRow['doubts']
  readonly approved?: GridRow['approved']
}

const rowOf = ({ values, closed, texts }: ValuesOnCard): GridRow => ({
  ...{ id: '', version: 0, key: '', values, closed, texts },
})

/** As the table names a cell of a group: by an upper heading "group.item". */
export function columnOf(field: CardField, group: string | null): GridColumn {
  const { path, label, type, unit, list, emptyLabel } = field
  const top = group === null ? {} : { top: { id: `${group}.${path.split('.')[0] ?? ''}`, label } }
  return { ...{ path, label, name: label, type, unit, list, emptyLabel }, ...top }
}

/** `group`: the one the field is a cell of, where the card knows it; its path is then `<item>.<path>`. */
export function viewOf(
  from: ValuesOnCard,
  field: CardField,
  context: CellContext,
  group: string | null = groupCell(from.values, field.path)?.group ?? null,
): CellView {
  const view = cellView(rowOf(from), columnOf(field, group), context)
  if (view.kind !== 'empty' || group !== null) return view
  // Of a group that is closed on this record not even its name is among the values.
  const [head = '', ...rest] = field.path.split('.')
  const isLost = rest.length > 0 && !Object.hasOwn(from.values, head)
  const isClosed = from.closed.some((path) => path.endsWith(`.${rest.join('.')}`))
  return isLost && isClosed ? { kind: 'closed' } : view
}

/** An extra field of a link: 'crew.hours' is `hours` of what the link carries. */
export const throughView = (
  through: ValuesOnCard['values'],
  field: CardField,
  context: CellContext,
): CellView => {
  const path = field.path.split('.').at(-1) ?? field.path
  return viewOf({ values: through, closed: [] }, { ...field, path }, context, null)
}

/** Where there is little room the short name of an option stands for it. */
export const withShortNames = (
  lists: Readonly<Record<string, readonly GridOption[]>>,
): Readonly<Record<string, readonly GridOption[]>> =>
  Object.fromEntries(
    Object.entries(lists).map(([id, options]) => [
      id,
      options.map((option) => ({ ...option, label: option.short ?? option.label })),
    ]),
  )
