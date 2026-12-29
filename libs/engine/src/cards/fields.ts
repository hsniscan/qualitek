/** Which columns the card draws for a person, and what it says of each (decision 0032 §1). */
import { cellWrite } from '../access/cell-write.ts'
import type { CellWrite, Writer } from '../access/cell-write.ts'
import { fieldAt } from '../access/fields.ts'
import type { RecordGrant } from '../access/grant.ts'
import { showsSteps } from '../access/query.ts'
import { firstMissing, RUNS } from '../access/readiness.ts'
import type { Runs } from '../access/readiness.ts'
import type { Access } from '../access/types.ts'
import type { TableColumn } from '../access/view-compile.ts'
import type { ListOption } from '../access/view-columns.ts'
import type { CardField, CardPart, CompiledCard } from './types.ts'

/** They have no value to show before files are kept (5-7). */
const FILES = ['file', 'photo']
/** So many fields tell a record apart. */
const FEW = 4
const NONE: ReadonlySet<string> = new Set()

export interface Reader {
  readonly access: Access
  readonly grant: RecordGrant<'read'>
  readonly runs: Runs
  /** Everything there is counts as drawn: for writing the card down, never for a person. */
  readonly isWhole?: true
}

/** Of a card that may be written on; `writer` null: this person writes no record of the type, or nobody does. */
export interface CardReader extends Reader {
  readonly writer: Writer | null
}

/** Null: this person reads no record of the type, or there is no such type. */
export function readerOf(access: Access, type: string, runs: Runs = RUNS): Reader | null {
  const grant = access.record(type, 'read')
  return grant === null ? null : { access, grant, runs }
}

export const isSeen = ({ access, grant }: Reader, { steps, neverGiven }: TableColumn): boolean =>
  !neverGiven && showsSteps(access, grant, steps)

/** Seen, and with a value that somebody or something writes today. */
export const isDrawn = (reader: Reader, column: TableColumn): boolean =>
  isSeen(reader, column) &&
  (reader.isWhole === true ||
    (firstMissing([column.needs], reader.runs) === null && !FILES.includes(column.type)))

/**
 * The fields in the order of the first table, as far as the person sees it: a column that is closed to them must not
 * move the others. Those it does not have come after, by id.
 */
export function inTableOrder(reader: Reader, { parts, table }: CompiledCard): readonly CardPart[] {
  const names = table.flatMap((column) =>
    column.steps.length === 1 && isSeen(reader, column)
      ? [column.steps[0]?.path.split('.')[0] ?? '']
      : [],
  )
  const place = ({ name }: CardPart): number => {
    const found = names.indexOf(name)
    return found === -1 ? names.length : found
  }
  return parts.toSorted((a, b) => place(a) - place(b))
}

/** The type of the card that opens from the end of the column. */
function opensOf({ access }: Reader, { steps, type }: TableColumn): string | undefined {
  const last = steps.at(-1)
  if (type !== 'link' || last === undefined) return undefined
  const to = fieldAt(access.compiled.types.get(last.type), last.path)?.to
  return to !== undefined && access.record(to, 'read') !== null ? to : undefined
}

export function cardField(
  reader: Reader,
  column: TableColumn,
  label: CardField['label'] = column.longName,
): CardField {
  const { path, type, unit, list, emptyLabel } = column
  const opens = opensOf(reader, column)
  return {
    ...{ path, label, type },
    ...(unit === undefined ? {} : { unit }),
    ...(list === undefined ? {} : { list }),
    ...(emptyLabel === null ? {} : { emptyLabel }),
    ...(opens === undefined ? {} : { opens }),
  }
}

/** What a record that is there takes in the column; what only a new one does is not for a card. */
export function writeOf({ writer }: CardReader, { steps }: TableColumn): CellWrite | undefined {
  const write = writer === null ? undefined : cellWrite(writer, steps)
  return write?.only === 'create' ? undefined : write
}

/** The field in the box it is written in: at one place of the card, whatever else names it. */
export function ownField(
  reader: CardReader,
  column: TableColumn,
  label?: CardField['label'],
): CardField {
  const write = writeOf(reader, column)
  return { ...cardField(reader, column, label), ...(write === undefined ? {} : { write }) }
}

/** A field of the record itself, and not whom or what it belongs to. */
const isOwn = ({ steps, type }: TableColumn): boolean =>
  steps.length === 1 && type !== 'link' && type !== 'party'

const isInNumber = ({ steps }: TableColumn, key: readonly string[]): boolean =>
  steps.length === 1 && key.includes(steps[0]?.path ?? '')

/**
 * What tells a record apart beside its number: what its type says of itself, or the first fields of its first table. A
 * link, a company and what is read through a link are the same on most rows, so they only fill up.
 */
export function summaryOf(reader: Reader): readonly TableColumn[] {
  const { compiled } = reader.access
  const { type } = reader.grant
  const drawn = (columns: readonly TableColumn[] = []): readonly TableColumn[] =>
    columns.filter((column) => isDrawn(reader, column))
  const described = drawn(compiled.described.get(type)?.columns)
  if (described.length > 0) return described
  const key = compiled.types.get(type)?.key ?? []
  const all = drawn(compiled.cards.get(type)?.table).filter(
    (column) => !column.startsHidden && column.type !== 'table' && !isInNumber(column, key),
  )
  return [...all.filter(isOwn), ...all.filter((column) => !isOwn(column))].slice(0, FEW)
}

/**
 * What stands under the number of a card: what is written, or, when nothing of that is drawn, what tells it apart. What
 * the project has closed on the card leaves its place empty (layout.ts): nothing nobody chose comes instead.
 */
export function headerOf(
  reader: Reader,
  closed: ReadonlySet<string> = NONE,
): readonly TableColumn[] {
  const { compiled } = reader.access
  const { type } = reader.grant
  const key = compiled.types.get(type)?.key ?? []
  const beside = (columns: readonly TableColumn[]): readonly TableColumn[] =>
    columns.filter((column) => isDrawn(reader, column) && !isInNumber(column, key)).slice(0, FEW)
  const written = beside(compiled.cards.get(type)?.header ?? [])
  const all = written.length > 0 ? written : beside(summaryOf(reader))
  return all.filter(({ path }) => !closed.has(path))
}

/** The option lists these columns name. */
export const listsOf = (
  lists: ReadonlyMap<string, readonly ListOption[]> | undefined,
  used: Iterable<string>,
): Readonly<Record<string, readonly ListOption[]>> =>
  Object.fromEntries([...new Set(used)].map((id) => [id, lists?.get(id) ?? []]))
