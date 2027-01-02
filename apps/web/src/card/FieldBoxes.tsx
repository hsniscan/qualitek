import type { ReactElement, ReactNode } from 'react'
import type { CardBox, CardField } from '../api/card-schemas.ts'
import type { ValuesOnCard } from './card-value.ts'
import { labelText } from '../ui/show.ts'
import { hasCell, rowsInside, type DrawnGroup, type RecordOnCard } from './card-lines.ts'
import { CellContent } from '../grid/CellContent.tsx'
import { linksOf } from './card-links.ts'
import { CardValue, EmptyMark, ThroughValues } from './CardValue.tsx'
import { BoxNote } from './Box.tsx'
import type { CardKit } from './kit.ts'

// What stands in the boxes with fields of the record itself.

type BoxOf<K extends CardBox['kind']> = Extract<CardBox, { readonly kind: K }>

interface OfRecord {
  readonly kit: CardKit
  readonly record: RecordOnCard | null
}

const nameIn = (kit: CardKit, { label }: Pick<CardField, 'label'>): string =>
  labelText(label, kit.context.locale, '')

/** Names over their values, three beside each other, on a phone two. */
export function Facts({
  kit,
  record,
  fields,
}: OfRecord & { readonly fields: readonly CardField[] }): ReactElement {
  return (
    <dl className="record-facts">
      {fields.map((field) => (
        <div key={field.path} className={field.type === 'long_text' ? 'is-long' : undefined}>
          <dt>{nameIn(kit, field)}</dt>
          <dd>
            <CardValue {...{ kit, record, field }} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** It may be wider than the card. */
const Table = ({
  children,
  isGrid,
}: {
  readonly children: ReactNode
  readonly isGrid?: true
}): ReactElement => (
  <div className={isGrid === true ? 'record-table is-grid' : 'record-table'}>
    <table>{children}</table>
  </div>
)

interface Heading {
  readonly id: string
  readonly name: string
  readonly span: number
}

/** The neighbours under one upper heading together. */
function headingsOf(kit: CardKit, fields: readonly CardField[]): readonly Heading[] {
  return fields.reduce<readonly Heading[]>((all, { path, top }) => {
    const last = all.at(-1)
    if (top !== undefined && last?.id === top.id)
      return [...all.slice(0, -1), { ...last, span: last.span + 1 }]
    return [
      ...all,
      { id: top?.id ?? path, name: top === undefined ? '' : nameIn(kit, top), span: 1 },
    ]
  }, [])
}

/** The numbered places of a link under their headings, the empty ones too. */
export function Places({
  kit,
  record,
  box: { fields, through },
}: OfRecord & { readonly box: BoxOf<'places'> }): ReactElement {
  const headings = headingsOf(kit, fields)
  return (
    <Table isGrid>
      <thead>
        {headings.every(({ name }) => name === '') ? null : (
          <tr>
            {headings.map(({ id, name, span }, at) => (
              // the places of one group may stand apart: the same heading is there twice then
              <th key={`${id} ${String(at)}`} scope="colgroup" colSpan={span}>
                {name}
              </th>
            ))}
          </tr>
        )}
        <tr>
          {fields.map((field) => (
            <th key={field.path} scope="col" className="is-under">
              {nameIn(kit, field)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr>
          {fields.map((field) => (
            <td key={field.path}>
              <CardValue {...{ kit, record, field }} />
              {record === null
                ? null
                : linksOf(record, field.path).found.map((link) => (
                    <ThroughValues key={link.id} {...{ kit, link }} fields={through} />
                  ))}
            </td>
          ))}
        </tr>
      </tbody>
    </Table>
  )
}

/** A row for each item of a group: the sides of a joint, the methods of a test. */
export function Group({
  kit,
  record,
  unmet,
  box: { group, columns, rows, isClosed },
}: OfRecord & {
  readonly unmet: readonly string[]
  readonly box: DrawnGroup
}): ReactElement {
  if (isClosed)
    return (
      <BoxNote>
        <CellContent t={kit.context.t} view={{ kind: 'closed' }} />
      </BoxNote>
    )
  if (rows.length === 0) return record === null ? <Coming /> : <Nothing kit={kit} />
  return (
    <Table>
      <thead>
        <tr>
          <td />
          {columns.map((column) => (
            <th key={column.path} scope="col">
              {nameIn(kit, column)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.item}>
            <th scope="row">{labelText(row.label, kit.context.locale, row.item)}</th>
            {columns.map((column) => (
              <td key={column.path}>
                {hasCell(row, column, unmet) ? (
                  <CardValue
                    {...{ kit, record, group }}
                    field={{ ...column, path: `${row.item}.${column.path}` }}
                  />
                ) : null}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </Table>
  )
}

/** A table inside the record. */
export function InnerRows({
  kit,
  record,
  box: { field, columns, list },
}: OfRecord & { readonly box: BoxOf<'rows'> }): ReactElement {
  if (record === null) return <Coming />
  if (record.closed.includes(field))
    return (
      <BoxNote>
        <CellContent t={kit.context.t} view={{ kind: 'closed' }} />
      </BoxNote>
    )
  const rows = rowsInside(record, field)
  if (rows.length === 0)
    return (
      <BoxNote>
        <EmptyMark kit={kit} />
      </BoxNote>
    )
  const { lists, locale } = kit.context
  const options = list === undefined ? [] : (lists[list] ?? [])
  return (
    <Table>
      <thead>
        <tr>
          <th scope="col">{list === undefined ? kit.say('row') : null}</th>
          {columns.map((column) => (
            <th key={column.path} scope="col">
              {nameIn(kit, column)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ row, values }, at) => {
          const option = options.find(({ id }) => id === row)
          const inside: ValuesOnCard = { values, closed: [] }
          return (
            <tr key={row}>
              <th scope="row">
                {option === undefined
                  ? (at + 1).toLocaleString(locale)
                  : labelText(option.label, locale, row)}
              </th>
              {columns.map((column) => (
                <td key={column.path}>
                  <CardValue
                    // What is written there is no field of the record by that name.
                    {...{ kit: { ...kit, hand: null }, record: inside }}
                    field={{ ...column, path: column.path.slice(field.length + 1) }}
                  />
                </td>
              ))}
            </tr>
          )
        })}
      </tbody>
    </Table>
  )
}

/** The place of what is still being read. */
export const Coming = (): ReactElement => (
  <BoxNote>
    <span className="record-coming" />
  </BoxNote>
)

const Nothing = ({ kit }: Pick<OfRecord, 'kit'>): ReactElement => (
  <BoxNote>{kit.say('no_info')}</BoxNote>
)
