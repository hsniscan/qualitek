/**
 * The rows of a file that was taken out of this table (decision 0035 §5). The record of such a row is found by its mark,
 * before its number is read. Two readings of the row are looked up: as a change of that record, which is the cells that
 * were touched beside what the record points to today, and as the whole row that the file shows, for a new record.
 */
import type { JsonValue } from '@qualitek/definition'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { narrowedBy } from '../model/ground.ts'
import { ownField } from '../model/paths.ts'
import { isOpenList } from '../model/texts.ts'
import type { RecordModel } from '../model/types.ts'
import { isEmpty } from '../model/values.ts'
import { writtenField } from '../read/write-options.ts'
import { knownRecords, readFacts } from '../write/facts.ts'
import { readStanding } from '../write/standing.ts'
import type { Standing, StandingLink } from '../write/standing.ts'
import type { RecordWriter } from '../write/writer.ts'
import { changesAfter } from './compare-after.ts'
import type { After } from './compare-after.ts'
import { isPartyTold } from './compare-called.ts'
import { numberOf } from './compare-numbers.ts'
import type { Numbered, NotNumbered } from './compare-numbers.ts'
import { isId } from './compare-rows.ts'
import type { AskedRow, FileRow, Follows, Found } from './compare-rows.ts'
import type { FileUploads } from './file-uploads.ts'
import type { Cell, CompareAnswer, CompareRequest, OwnRow } from './contract.ts'

/** What the mark of a row says to the server; null: it is none of this type and project. */
export type OpenMark = (mark: string) => { readonly id: string; readonly seq: bigint } | null

type Asked = CompareRequest['rows'][number]
/** A row whose record is there and seen. */
export interface OwnFound {
  readonly standing: Standing
  /** Of the last change that the file shows. */
  readonly seq: bigint
  readonly touched: ReadonlySet<string>
  /** Of these the cells that nobody has touched; the file itself has changed their places since. */
  readonly again: ReadonlySet<string>
  /** Of these the cells whose value was deleted in the file. */
  readonly clears: readonly string[]
  /** Columns the row says nothing in. */
  readonly empty: readonly string[]
  /** A part of the number was written, or taken away. */
  readonly isNumberTouched: boolean
  /** None was, and the file itself has given the record another number since. */
  readonly isNumberAgain: boolean
  readonly isNumberEmptied: boolean
  /** What the person said of the row, if it was asked about. */
  readonly answer: OwnRow['answer']
}
export interface OwnRows {
  /** In the order of the request; null: no own row, or one whose mark is not known. */
  readonly found: readonly (OwnFound | null)[]
  readonly after: After
}

const isBlank = (cell: Cell | undefined): boolean => {
  if (cell === undefined) return true
  if ('ref' in cell) return cell.ref.trim() === ''
  return 'value' in cell && isEmpty(cell.value)
}

const linkAt = ({ links }: Standing, path: string): StandingLink | undefined =>
  links?.find(({ field }) => field === path)
const stands = (standing: Standing, path: string): boolean =>
  linkAt(standing, path) !== undefined || !isEmpty(standing.data[path])

export async function readOwn(
  tx: ScopedDb,
  writer: RecordWriter,
  model: RecordModel,
  rows: readonly Asked[],
  { openMark, uploads }: { readonly openMark: OpenMark; readonly uploads: FileUploads },
): Promise<OwnRows> {
  const marked = rows.map(({ own }) => (own === undefined ? null : openMark(own.mark)))
  const ids = [...new Set(marked.flatMap((one) => one?.id ?? []))]
  const standing =
    ids.length === 0
      ? new Map<string, Standing>()
      : await readStanding(tx, writer, { ids: new Map([[model.id, ids]]), links: ids, rows: [] })
  const inKey = model.key.map(({ field }) => field)
  const found = rows.map(({ cells, own }, n): OwnFound | null => {
    const mark = marked[n] ?? null
    const there = mark === null ? undefined : standing.get(mark.id)
    // one in the bin is answered as one that never was, also to whoever sees the bin
    if (own === undefined || mark === null || there === undefined || there.inBin) return null
    const touched = new Set(own.touched)
    const again = new Set(own.again?.filter((path) => touched.has(path)))
    const parts = inKey.filter((path) => touched.has(path))
    const isNumberTouched = parts.some((path) => !again.has(path))
    return {
      ...{ standing: there, seq: mark.seq, touched, again, empty: own.empty ?? [] },
      clears: (own.clears ?? []).filter((path) => touched.has(path)),
      ...{ isNumberTouched, isNumberAgain: parts.length > 0 && !isNumberTouched },
      // where nothing stands nothing is taken away
      isNumberEmptied: parts.some((path) => isBlank(cells[path]) && stands(there, path)),
      answer: own.answer,
    }
  })
  const since = new Map<string, bigint>()
  for (const one of found) {
    if (one === null) continue
    const before = since.get(one.standing.id)
    if (before === undefined || one.seq < before) since.set(one.standing.id, one.seq)
  }
  return { found, after: await changesAfter(tx, writer, model, uploads, since) }
}

/**
 * Links of the number that were not touched, but stand on another part of it that was: the piece of the one sheet is
 * none of another sheet. They are looked for by the name in the file, as if they had been touched.
 */
function followsOf(
  models: RecordWriter['models'],
  model: RecordModel,
  { cells }: Asked,
  { standing, touched }: OwnFound,
): ReadonlyMap<string, Follows> {
  const inKey = new Set(model.key.map(({ field }) => field))
  const seen = (path: string): string | undefined => {
    const link = linkAt(standing, path)
    return link?.isSeen === true ? link.target : undefined
  }
  return new Map(
    [...inKey].flatMap((path) => {
      if (touched.has(path) || isBlank(cells[path]) || !standing.view.shows(path)) return []
      const by = narrowedBy(models, model, path)?.by ?? []
      const on = by.filter((one) => inKey.has(one) && touched.has(one) && !isBlank(cells[one]))
      if (on.length === 0) return []
      return [[path, { id: seen(path), on: new Map(on.map((one) => [one, seen(one)])) }]]
    }),
  )
}

/** The row as a change of its record. */
export function asChange(
  models: RecordWriter['models'],
  model: RecordModel,
  asked: Asked,
  own: OwnFound,
): AskedRow {
  const { row, cells } = asked
  const { standing } = own
  const follows = followsOf(models, model, asked, own)
  const touched = new Set([...own.touched, ...follows.keys()])
  const beside = (standing.links ?? []).filter(
    ({ field, isSeen }) => isSeen && !touched.has(field) && standing.view.shows(field),
  )
  return {
    ...{ row, as: null, touched, follows, isOfRecord: true },
    cells: Object.fromEntries(Object.entries(cells).filter(([path]) => touched.has(path))),
    beside: new Map(beside.map(({ field, target }) => [field, target])),
  }
}

/**
 * The rows as the file shows them. What was not touched still means what it meant when the file was taken out, by
 * whatever name that is called today: a sheet of the old name may be another one by now.
 */
export async function asShown(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  model: RecordModel,
  rows: readonly { readonly asked: Asked; readonly own: OwnFound }[],
  after: After,
): Promise<readonly AskedRow[]> {
  const meant = rows.map(({ asked, own }) =>
    Object.entries(asked.cells).flatMap(([path, cell]) => {
      const field = ownField(model, path)?.field
      if (field === undefined || own.touched.has(path) || !('ref' in cell)) return []
      if (!own.standing.view.shows(field.path)) return []
      // on another sheet the same name is another piece
      const grounds = narrowedBy(writer.models, model, field.path)?.by ?? []
      if (grounds.some((by) => own.touched.has(by))) return []
      const ids = after.pointedTo(own.standing, own.seq, path)
      return ids.length === 0 ? [] : [{ path, field, cell, ids }]
    }),
  )
  const all = [...new Set(meant.flat().flatMap(({ ids }) => ids))]
  const records = await knownRecords(tx, writer, all)
  const { openParties } = await readFacts(tx, writer, { records: [], parties: all, people: [] })
  return rows.map(({ asked: { row, as, cells }, own }, n) => {
    const known = (meant[n] ?? []).flatMap(({ path, field, cell, ids }): [string, Cell][] => {
      const [id] = ids
      if (id === undefined) return []
      if (field.type === 'party') {
        const mayWrite = writtenField(writer, grant, path).ok
        const isTold = openParties.has(id) && isPartyTold(writer, { type: model.id, mayWrite }, id)
        return isTold ? [[path, { value: id }]] : []
      }
      const isThere = ids.every((one) => {
        const there = records.get(one)
        return there?.isSeen === true && field.type === 'link' && there.type === field.to
      })
      if (isOpenList(field)) return isThere ? [[path, { value: ids }]] : []
      // another record may have the name by now: it stays a name
      return [[path, isThere ? { value: id } : { text: cell.ref }]]
    })
    return { row, as, cells, touched: own.touched, known: new Map(known) }
  })
}

/** The number its record would have with the parts that were touched, the rest of it as it is today. */
export async function numberToday(
  tx: ScopedDb,
  writer: RecordWriter,
  model: RecordModel,
  rows: readonly { readonly row: FileRow; readonly own: OwnFound }[],
  { facts, opened }: Found,
): Promise<readonly (Numbered | NotNumbered)[]> {
  const partyPaths = model.key.filter(({ as }) => as === 'party').map(({ field }) => field)
  const theirs = rows.flatMap(({ own }) =>
    partyPaths.map((path) => own.standing.data[path]).filter(isId),
  )
  const { parties } = await readFacts(tx, writer, { records: [], parties: theirs, people: [] })
  return rows.map(({ row, own: { standing } }) => {
    const [cells, links] = [new Map<string, Cell>(), new Map(row.links)]
    const records = new Map(facts.records)
    for (const { field: path, as } of model.key) {
      const cell = row.cells.get(path)
      if (row.touched?.has(path) === true) {
        if (cell !== undefined) cells.set(path, cell)
        continue
      }
      // one the person does not see still stands in the number they do see; its id is not answered
      const link = as === 'link' ? linkAt(standing, path) : undefined
      const value: JsonValue | undefined = link?.target ?? standing.data[path]
      if (value === undefined || value === null) continue
      cells.set(path, { value })
      if (link !== undefined) {
        links.set(path, link.target)
        const there = { type: '', key: link.targetKey, isSeen: link.isSeen, standsOn: null }
        records.set(link.target, records.get(link.target) ?? there)
      } else if (as === 'party' && isId(value)) links.set(path, value)
    }
    const all = { records, parties: new Map([...parties, ...facts.parties]) }
    return numberOf(
      writer,
      model,
      { ...row, cells, links },
      { opened, facts: { ...facts, ...all } },
    )
  })
}

/** The row with the cells alone that were touched: all that is compared with a record that is there. */
export function touchedOnly(row: FileRow): FileRow {
  const { touched } = row
  if (touched === undefined) return row
  const only = <T>(all: ReadonlyMap<string, T>): Map<string, T> =>
    new Map([...all].filter(([path]) => touched.has(path)))
  return { ...row, cells: only(row.cells), lists: only(row.lists), many: only(row.many) }
}

/** Links that stood in a list when the file was taken out, stand there today and are not in the cell any more. */
export function takenOut(
  model: RecordModel,
  row: FileRow,
  standing: Standing,
  /** What the cell held before by the file: what stands there and is not in it any more was taken out. */
  thenAt: (path: string) => readonly string[],
): Pick<CompareAnswer, 'takenOut'> {
  const all = [...row.lists, ...row.partly].flatMap(([path, named]) => {
    const field = model.fields.get(path)
    if (!isOpenList(field) || row.many.has(path) || !standing.view.shows(path)) return []
    const then = new Set(thenAt(path))
    const links = (standing.links ?? [])
      .filter((link) => link.field === path && link.isSeen && then.has(link.target))
      .filter(({ target }) => !named.includes(target))
      .map(({ target, targetKey }) => ({ id: target, key: targetKey }))
    return links.length === 0 ? [] : [{ path, links }]
  })
  return all.length === 0 ? {} : { takenOut: all }
}
