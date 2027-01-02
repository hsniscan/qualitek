import type { CardBox, CardField, CardLayout, CardRecord } from '../api/card-schemas.ts'
import type { CellWrite, GridColumn, GridRow, Label } from '../grid/types.ts'
import { columnOf } from './card-value.ts'

// The fields of a card as the queue writes them (decision 0032, "7b'nin tarifi"): each a column, by the name a table has
// for it. A field stands in one box of the card only with what it takes (`write`), and so once among these.

/** "RT, Report no": what stands over it and what it is called, wherever it is spoken of by itself. */
function under(over: Label, label: Label): Label {
  const languages = Object.keys(over).filter((one) => label[one] !== undefined)
  const both = languages.map((one) => [one, `${over[one] ?? ''}, ${label[one] ?? ''}`])
  return { ...label, ...(Object.fromEntries(both) as Label) }
}

type Written = CardField & { readonly write: CellWrite }
const hasWrite = (field: CardField): field is Written => field.write !== undefined
/** What the links say themselves is not changed here. */
const isWritten = (field: CardField): field is Written =>
  hasWrite(field) && field.write.through !== true

/** Those of one box. */
export const columnsIn = (box: CardBox): readonly GridColumn[] => {
  switch (box.kind) {
    case 'facts':
    case 'places':
    case 'links':
      return box.fields.filter(isWritten).map((field) => ({
        ...columnOf(field, null),
        name: field.top === undefined ? field.label : under(field.top.label, field.label),
        write: field.write,
      }))
    case 'group':
      return box.rows.flatMap(({ item, label, without = [] }) =>
        box.columns
          .filter((column) => isWritten(column) && !without.includes(column.path))
          .map((column) => ({
            ...columnOf({ ...column, path: `${item}.${column.path}` }, box.group),
            name: under(label, column.label),
            // Of a column of a group the server names no item: the row is one.
            write: { ...(column as Written).write, item },
          })),
      )
    case 'rows':
    case 'linked':
    case 'history':
      return []
  }
}

/** Every value of the card this person may write on some record. */
export const writtenColumns = ({ tabs }: Pick<CardLayout, 'tabs'>): readonly GridColumn[] =>
  tabs.flatMap(({ boxes }) => boxes.flatMap(columnsIn))

/**
 * Every value the card draws, by path: an answer that takes the place of what was read of the record has to have all of
 * them, or those it has not would stand there as empty.
 */
export const pathsOn = ({
  header,
  tabs,
}: Pick<CardLayout, 'header' | 'tabs'>): readonly string[] => {
  const pathsIn = (box: CardBox): readonly string[] => {
    switch (box.kind) {
      case 'facts':
      case 'places':
      case 'links':
        return box.fields.map(({ path }) => path)
      case 'group':
        return box.rows.flatMap(({ item, without = [] }) =>
          box.columns.flatMap(({ path }) => (without.includes(path) ? [] : [`${item}.${path}`])),
        )
      case 'rows':
        return [box.field]
      case 'linked':
      case 'history':
        return []
    }
  }
  const inBoxes = tabs.flatMap(({ boxes }) => boxes.flatMap(pathsIn))
  return [...new Set([...header.fields.map(({ path }) => path), ...inBoxes])]
}

/** A field that this person writes elsewhere, for its links say something themselves: as a column of its own. */
export const apartColumn = (field: CardField): GridColumn | null =>
  field.write?.through === true ? { ...columnOf(field, null), write: field.write } : null

/** The record of a card as a row of a table. */
export const asRow = (record: CardRecord): GridRow => ({
  ...{ id: record.id, version: record.version, values: record.values, closed: record.closed },
  ...{ key: record.key ?? '', texts: record.texts, doubts: record.doubts },
  ...(record.approved === undefined ? {} : { approved: record.approved }),
  ...(record.can === undefined ? {} : { can: record.can }),
})
