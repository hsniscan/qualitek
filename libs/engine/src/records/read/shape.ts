/** From the projection to the answer: keys as people read them, and the short name of every linked record. */
import type { LinkCell, LinkedRecord, RowValues } from '../../access/project.ts'
import type { RecordReader } from './load.ts'
import { linkLabel, partiesInKey, shownKey } from './names.ts'
import type { KeyParties } from './names.ts'

export interface ReadLink {
  /** The id of the link: whoever takes it away or changes it names it by this. */
  readonly link: string
  /** The number of its place, from 0, of a link that has them. */
  readonly slot?: number
  readonly id: string
  /** Null: records of its type have no key. */
  readonly key: string | null
  /** The key without what the row shows already. */
  readonly label: string | null
  readonly through?: RowValues
  /** The fields that were asked for past the link. */
  readonly values?: RowValues
}

export interface ReadCell extends Omit<LinkCell, 'items'> {
  readonly items: readonly ReadLink[]
}

interface Link {
  readonly name: string
  readonly to: string
  readonly cell: LinkCell
}

const isCell = (value: unknown): value is LinkCell =>
  typeof value === 'object' && value !== null && Object.hasOwn(value, 'items')

/** The links among the values of a record of the type. */
function linksIn({ access }: RecordReader, type: string, values: RowValues): readonly Link[] {
  const fields = access.compiled.types.get(type)?.fields
  return Object.entries(values).flatMap(([name, value]) => {
    const field = fields?.get(name)
    return field?.kind === 'link' && field.to !== undefined && isCell(value)
      ? [{ name, to: field.to, cell: value }]
      : []
  })
}

/** Every party named in the keys of the linked records, however far. */
export const partiesInLinks = (
  reader: RecordReader,
  type: string,
  values: RowValues,
): readonly string[] =>
  linksIn(reader, type, values).flatMap(({ to, cell }) =>
    cell.items.flatMap(({ key, values: inner = {} }) => [
      ...partiesInKey(key),
      ...partiesInLinks(reader, to, inner),
    ]),
  )

/**
 * The keys that say in the same row what a longer one may leave out: of links with one record. Beside several nobody
 * could tell which of them is meant.
 */
const besideOf = (links: readonly Link[], own: string): readonly string[] =>
  links.flatMap(({ name, cell: { items } }) =>
    name !== own && items.length === 1 ? items.map(({ key }) => key) : [],
  )

export function shapeValues(
  reader: RecordReader,
  type: string,
  values: RowValues,
  parties: KeyParties,
): RowValues {
  const links = linksIn(reader, type, values)
  const cells = links.map(({ name, to, cell }): readonly [string, ReadCell] => {
    const model = reader.models.types.get(to)
    const beside = besideOf(links, name)
    const shaped = ({ link = '', key, values: inner, ...rest }: LinkedRecord): ReadLink => ({
      ...{ link, ...rest, key: shownKey(model, key, parties) },
      label: linkLabel(model, key, beside, parties),
      ...(inner === undefined ? {} : { values: shapeValues(reader, to, inner, parties) }),
    })
    return [name, { ...cell, items: cell.items.map(shaped) }]
  })
  return { ...values, ...Object.fromEntries(cells) }
}
