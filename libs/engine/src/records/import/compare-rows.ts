/** The rows of a file while they are compared, and what their links and companies are (decision 0034 §3). */
import type { JsonValue } from '@qualitek/definition'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { joinedParts, listedParts } from '../model/cell-parts.ts'
import { foldKey } from '../model/fold.ts'
import { narrowedBy } from '../model/ground.ts'
import { buildKey, shortKey } from '../model/key.ts'
import { ownField } from '../model/paths.ts'
import { isOpenList } from '../model/texts.ts'
import type { RecordField, RecordModel } from '../model/types.ts'
import { bareName } from '../read/names.ts'
import { resolveTexts } from '../read/resolve.ts'
import type { Resolved } from '../read/resolve.ts'
import { knownRecords, readFacts } from '../write/facts.ts'
import type { Facts } from '../write/facts.ts'
import type { RecordWriter } from '../write/writer.ts'
import { writtenField } from '../read/write-options.ts'
import { called, isPartyTold } from './compare-called.ts'
import { seesPath } from './compare-cells.ts'
import type { Cell, CompareRequest } from './contract.ts'

type Asked = CompareRequest['rows'][number]

/** A row as it is looked up; an own one is looked up in a way of its own (compare-own.ts). */
export interface AskedRow extends Omit<Asked, 'own'> {
  /** Of an own row: the only cells that count where the record is there. */
  readonly touched?: ReadonlySet<string>
  /** What its record points to where the row says nothing of it: path -> id. */
  readonly beside?: ReadonlyMap<string, string>
  /** Cells that are known better than by their text. */
  readonly known?: ReadonlyMap<string, Cell>
  /** Touched only because what they stand on was: each is looked up anew where that is another one by now. */
  readonly follows?: ReadonlyMap<string, Follows>
  /** No other link stands in for one that the row leaves out. */
  readonly isOfRecord?: boolean
}

/** A link of a record that stands on others of its links. */
export interface Follows {
  /** What the record points to there today; undefined: nothing, or nothing the person sees. */
  readonly id: string | undefined
  /** Path -> what the others point to today. */
  readonly on: ReadonlyMap<string, string | undefined>
}

export interface FileRow extends Omit<Asked, 'cells' | 'own'> {
  readonly touched?: Set<string>
  readonly follows?: ReadonlyMap<string, Follows>
  readonly cells: Map<string, Cell>
  /** Links the file does not know: another one stood in for them, here or already in the file (it has its number). */
  readonly stoodIn: ReadonlySet<string>
  /** Links that were looked for on such a stand-in -> that link, and what the file calls the record there. */
  readonly onStandIn: ReadonlyMap<string, { readonly holder: string; readonly name: string }>
  /** Path -> id of what was found; those the person chose are among them. Never of a list of links: `lists`. */
  readonly links: Map<string, string>
  /** The same of the lists of links without places: every record the cell names, each once. */
  readonly lists: Map<string, readonly string[]>
  /** Of a list a part of which is not found, and which is in `lost` for it: the records its other parts may mean. */
  readonly partly: Map<string, readonly string[]>
  /** A cell of a list may have several texts that several records are called by. */
  readonly many: Map<string, readonly Several[]>
  /**
   * Path -> the text of a link or a company that was not found; null: an id that is none for this person. Of a list the
   * whole cell, as soon as a part of it is not found.
   */
  readonly lost: Map<string, string | null>
}

/** A text that several records or companies are called by. */
export interface Several {
  readonly text: string
  readonly ids: readonly string[]
}

/** What the person said yes to and is not there yet. */
export interface Opened {
  readonly type: string
  readonly id: string
  /** As it will be stored; null: it cannot have one. */
  readonly key: string | null
  readonly parts: Readonly<Record<string, JsonValue>>
}

export interface Found {
  readonly rows: readonly FileRow[]
  readonly opened: ReadonlyMap<string, Opened>
  /** Of everything the links of the rows point to. */
  readonly facts: Facts
}

/** The cells as they are compared: where nothing is said of a link another one stands in for, that one is asked. */
export function fileRow(
  { row, as, cells, touched, beside, known, follows, isOfRecord = false }: AskedRow,
  standIn: CompareRequest['standIn'],
): FileRow {
  const own = new Map(Object.entries(cells))
  const given = Object.entries(isOfRecord ? {} : standIn).flatMap(
    ([holder, by]): [string, Cell][] => {
      const cell = own.get(by)
      return own.has(holder) || cell === undefined ? [] : [[holder, cell]]
    },
  )
  for (const [path, cell] of [...given, ...(known ?? [])]) own.set(path, cell)
  return {
    ...{ row, as, cells: own, stoodIn: new Set(given.map(([holder]) => holder)) },
    ...{ links: new Map(beside), lists: new Map(), many: new Map(), lost: new Map() },
    partly: new Map(),
    ...(touched === undefined ? {} : { touched: new Set(touched) }),
    ...(follows === undefined ? {} : { follows }),
    onStandIn: new Map(),
  }
}

export const isId = (text: unknown): text is string =>
  typeof text === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u.exec(text) !== null

const typeAt = (model: RecordModel, path: string): 'link' | 'party' | null => {
  const type = ownField(model, path)?.field.type
  return type === 'link' || type === 'party' ? type : null
}

/** Paths of links and companies, each after those that say on what its records stand. */
function pathsOf(writer: RecordWriter, model: RecordModel, rows: readonly FileRow[]): string[] {
  const rank = (path: string): number => {
    const field = ownField(model, path)?.field
    return field?.type === 'link' ? writer.models.keyOrder.indexOf(field.to) : -1
  }
  return [...new Set(rows.flatMap(({ cells }) => [...cells.keys()]))]
    .filter((path) => typeAt(model, path) !== null)
    .sort((a, b) => rank(a) - rank(b))
}

export async function openedOf(
  tx: ScopedDb,
  writer: RecordWriter,
  opens: readonly CompareRequest['opens'][number][],
): Promise<ReadonlyMap<string, Opened>> {
  if (opens.length === 0) return new Map()
  const ids = opens.flatMap(({ key }) => Object.values(key).filter(isId))
  const facts = await readFacts(tx, writer, { records: ids, parties: ids, people: [] })
  const opened = new Map<string, Opened>()
  const order = (type: string): number => writer.models.keyOrder.indexOf(type)
  for (const { type, id, key: parts } of [...opens].sort((a, b) => order(a.type) - order(b.type))) {
    const model = writer.models.types.get(type)
    if (model === undefined) continue
    const target = (field: string): string | null => {
      const to = parts[field]
      if (typeof to !== 'string') return null
      const there = facts.records.get(to)
      return there?.isSeen === true ? there.key : (opened.get(to)?.key ?? null)
    }
    const built = buildKey(model, {
      value: (field) => parts[field],
      partyKey: (party) => facts.parties.get(party) ?? '',
      targetKey: target,
    })
    opened.set(id, { type, id, parts, key: 'key' in built ? built.key : null })
  }
  return opened
}

/** What is opened by its type, what it stands on (null: on nothing) and its own number: asked by every row. */
export type OpenedBy = ReadonlyMap<string, readonly string[]>
const openedAs = (type: string, ground: string | null, number: string): string =>
  JSON.stringify([type, ground, foldKey(number)])
const groundOf = (model: RecordModel | undefined): string | null =>
  model?.key.find(({ as }) => as === 'link')?.field ?? null

export function openedBy(models: RecordWriter['models'], opened: Iterable<Opened>): OpenedBy {
  const by = new Map<string, string[]>()
  for (const { type, id, parts } of opened) {
    const model = models.types.get(type)
    const ground = groundOf(model)
    const on = ground === null ? null : parts[ground]
    if (model === undefined || (on !== null && typeof on !== 'string')) continue
    const own = model.key.filter(({ as }) => as === 'value').map(({ field }) => parts[field])
    const name = openedAs(type, on, own.map(String).join(' / '))
    const all = by.get(name)
    if (all === undefined) by.set(name, [id])
    else all.push(id)
  }
  return by
}

/** Of what is opened the one with the text as its own number, on what the rest of the row names. */
function openedCalled(
  { openedBy: by, model, models }: Column,
  row: FileRow,
  to: string,
  text: string,
): string | null {
  const target = models.types.get(to)
  const ground = groundOf(target)
  const base = ground === null ? undefined : target?.fields.get(ground)
  const on = [...row.links].flatMap(([path, id]) => {
    const field = ownField(model, path)?.field
    return base?.type === 'link' && field?.type === 'link' && field.to === base.to ? [id] : []
  })
  const grounds = ground === null ? [null] : [...new Set(on)]
  const [id, ...more] = grounds.flatMap((one) => by.get(openedAs(to, one, text.trim())) ?? [])
  return id === undefined || more.length > 0 ? null : id
}

interface FieldColumn extends Column {
  readonly path: string
  readonly field: RecordField
}
interface Column {
  readonly opened: ReadonlyMap<string, Opened>
  readonly openedBy: OpenedBy
  readonly model: RecordModel
  readonly models: RecordWriter['models']
}

interface AskedText {
  readonly row: FileRow
  readonly text: string
}
type Ids = readonly string[]

/**
 * What each text of one column may mean, asked once with what the rest of its row says of it: none, one, or several.
 * Null: the field is hidden, or none at all; the values say it as they do of any other.
 */
async function idsCalled(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  column: FieldColumn,
  texts: readonly AskedText[],
): Promise<readonly Ids[] | null> {
  const { path, model, field } = column
  const narrowed = narrowedBy(writer.models, model, field.path)
  const asked = new Map<
    string,
    { text: string; with: Record<string, string>; isOnOpened: boolean }
  >()
  const keys = texts.map(({ row, text }) => {
    const beside = (narrowed?.by ?? []).flatMap((by) => {
      const id = row.links.get(by)
      return id === undefined ? [] : [[by, id] as const]
    })
    const key = JSON.stringify([text, beside])
    if (!asked.has(key))
      asked.set(key, {
        ...{ text, with: Object.fromEntries(beside) },
        isOnOpened: beside.some(([, id]) => column.opened.has(id)),
      })
    return key
  })
  const all = [...asked.values()]
  if (all.length === 0) return []
  const answer = await resolveTexts(tx, writer, grant, { field: path, resolve: all })
  if (!answer.ok && answer.code === 'unknown_field') return null
  const said = answer.ok ? answer.resolved : all.map((): Resolved => ({ many: true }))
  const open = all.filter((_one, n) => {
    const one = said[n]
    return one !== undefined && 'many' in one
  })
  const grounds = await knownRecords(
    tx,
    writer,
    open.flatMap((one) => Object.values(one.with)),
  )
  const ids =
    open.length === 0
      ? []
      : await called(
          tx,
          writer,
          field,
          { type: model.id, mayWrite: answer.ok },
          open.map(({ text, with: beside }) => {
            const [ground] = Object.values(beside)
            const there = ground === undefined ? undefined : grounds.get(ground)
            return { text, ground: there?.isSeen === true ? there.key : null }
          }),
        )
  const meant = new Map(open.map((one, n) => [one, ids[n] ?? []]))
  const known = new Map(
    [...asked].map(([key, one], n): [string, Ids] => {
      const found = said[n]
      // on what is only being opened nothing stands yet
      if (one.isOnOpened) return [key, []]
      return [key, found !== undefined && 'id' in found ? [found.id] : (meant.get(one) ?? [])]
    }),
  )
  return texts.map(({ row, text }, n) => {
    const own = known.get(keys[n] ?? '') ?? []
    if (own.length > 0 || field.type !== 'link') return own
    const id = openedCalled(column, row, field.to, text)
    return id === null ? [] : [id]
  })
}

/** The texts of one column. */
async function resolveColumn(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  column: Column & { readonly path: string; readonly rows: readonly FileRow[] },
): Promise<void> {
  const { path, model, rows } = column
  const field = ownField(model, path)?.field
  if (field === undefined) return
  const asked = rows.flatMap((row) => {
    const cell = row.cells.get(path)
    // nothing but blanks is an empty cell
    return cell === undefined || !('ref' in cell) || cell.ref.trim() === ''
      ? []
      : [{ row, text: cell.ref, chosen: cell.chosen ?? {} }]
  })
  const ask = (texts: readonly AskedText[]): ReturnType<typeof idsCalled> =>
    idsCalled(tx, writer, grant, { ...column, field }, texts)
  if (isOpenList(field)) return resolveLists(path, asked, ask)
  const said = await ask(asked)
  for (const [n, { row, text }] of asked.entries()) {
    const ids = said?.[n]
    if (ids === undefined) continue
    const [id] = ids
    if (ids.length > 1) row.many.set(path, [{ text, ids }])
    else if (id === undefined) row.lost.set(path, text)
    else row.links.set(path, id)
  }
}

/** A text in a cell of a list, and the records it may mean; null: nobody was asked yet. */
interface Part extends AskedText {
  readonly cell: number
  readonly ids: Ids | null
}

/**
 * The cells of a list of links: the whole of it, then what stands between the signs of a list, and of what is still not
 * known what stands between those of one number (cell-parts.ts). All of it is found or none of it is linked. Each part is
 * asked as a cell of its own is, so that one the person does not see is never told from one there is not.
 */
async function resolveLists(
  path: string,
  cells: readonly (AskedText & { readonly chosen: Readonly<Record<string, string>> })[],
  ask: (texts: readonly AskedText[]) => ReturnType<typeof idsCalled>,
): Promise<void> {
  // `choose` has looked at these already
  const chosen = cells.map(
    (one) => new Map(Object.entries(one.chosen).map(([text, id]) => [foldKey(text), id])),
  )
  let parts = cells.map(({ row, text }, cell): Part => ({ row, text, cell, ids: null }))
  for (const split of [null, listedParts, joinedParts]) {
    if (split !== null)
      parts = parts.flatMap((part): readonly Part[] => {
        const own = part.ids === null || part.ids.length > 0 ? [] : split(part.text)
        const isWhole = own.length === 0 || (own.length === 1 && own[0] === part.text)
        return isWhole ? [part] : own.map((text) => ({ ...part, text, ids: null }))
      })
    parts = parts.map((part) => {
      const id = part.ids === null ? chosen[part.cell]?.get(foldKey(part.text)) : undefined
      return id === undefined ? part : { ...part, ids: [id] }
    })
    const open = parts.filter(({ ids }) => ids === null)
    const said = await ask(open)
    if (said === null) return
    const found = new Map(open.map((part, n) => [part, said[n] ?? []]))
    parts = parts.map((part) => ({ ...part, ids: part.ids ?? found.get(part) ?? [] }))
  }
  for (const [cell, own] of Map.groupBy(parts, (part) => part.cell)) {
    const { row, text } = cells[cell] ?? {}
    if (row === undefined || text === undefined) continue
    if (own.some(({ ids }) => ids === null || ids.length === 0)) {
      row.lost.set(path, text)
      row.partly.set(path, [...new Set(own.flatMap(({ ids }) => ids ?? []))])
      continue
    }
    const all = own.map((part) => ({ text: part.text, ids: part.ids ?? [] }))
    row.lists.set(path, [...new Set(all.flatMap(({ ids }) => (ids.length === 1 ? ids : [])))])
    const several = all.filter(({ ids }) => ids.length > 1)
    // one that is written twice is asked once, as it is written first
    if (several.length > 0)
      row.many.set(
        path,
        [
          ...new Map(several.toReversed().map((one) => [foldKey(one.text), one])).values(),
        ].toReversed(),
      )
  }
}

/** What a link stands on is known by now: where that is what it was, the link is no part of the change. */
function follow(rows: readonly FileRow[], path: string): void {
  for (const { cells, links, lost, touched, follows } of rows) {
    const one = follows?.get(path)
    if (one === undefined) continue
    if ([...one.on].some(([by, id]) => links.get(by) !== id)) continue
    for (const all of [cells, links, lost, touched]) all?.delete(path)
    if (one.id !== undefined) links.set(path, one.id)
  }
}

/** An id the person chose is asked again: what they do not see is none. */
export function choose(
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  model: RecordModel,
  { rows, facts, opened }: Found,
): void {
  const isTold = (path: string, id: string): boolean => {
    const mayWrite = writtenField(writer, grant, path).ok
    return isPartyTold(writer, { type: model.id, mayWrite }, id)
  }
  for (const row of rows)
    for (const [path, cell] of row.cells) {
      const field = ownField(model, path)?.field
      // of a field that is hidden nothing is said, as of one that is none
      if (field !== undefined && !seesPath(writer.access, model.id, field.path)) continue
      if (field?.type !== 'link' && field?.type !== 'party') continue
      const isThere = (id: string): boolean => {
        if (field.type === 'party') return facts.openParties.has(id) && isTold(path, id)
        const there = facts.records.get(id)
        return (
          (there?.isSeen === true && there.type === field.to) || opened.get(id)?.type === field.to
        )
      }
      if ('ref' in cell) {
        // of a part of a cell; one that is none for this person is not told from one nobody chose
        const good = Object.entries(cell.chosen ?? {}).filter(([, id]) => isThere(id))
        if (cell.chosen !== undefined)
          row.cells.set(path, { ref: cell.ref, chosen: Object.fromEntries(good) })
        continue
      }
      if (!('value' in cell) || cell.value === null || cell.value === '') continue
      const ids = isOpenList(field) && Array.isArray(cell.value) ? cell.value : [cell.value]
      const good = ids.filter((id) => isId(id) && isThere(id)) as readonly string[]
      const [first] = good
      if (first === undefined || good.length < ids.length) row.lost.set(path, null)
      else if (isOpenList(field)) row.lists.set(path, [...new Set(good)])
      else row.links.set(path, first)
    }
}

export async function findLinks(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  model: RecordModel,
  {
    rows: asked,
    opens,
    standIn,
  }: Pick<CompareRequest, 'opens' | 'standIn'> & { readonly rows: readonly AskedRow[] },
  /** Of the definition, whether it works in this file or not. */
  pairs: Readonly<Record<string, string>>,
): Promise<Found> {
  const rows = asked.map((row) => fileRow(row, standIn))
  const opened = await openedOf(tx, writer, opens)
  const paths = pathsOf(writer, model, rows)
  const at = (type: 'link' | 'party', of: (row: FileRow, path: string) => unknown): string[] =>
    paths
      .filter((path) => typeAt(model, path) === type)
      .flatMap((path) => rows.flatMap((row) => of(row, path)).filter(isId))
  const chosen = (row: FileRow, path: string): unknown => {
    const cell = row.cells.get(path)
    if (cell === undefined || 'text' in cell) return null
    return 'value' in cell ? cell.value : Object.values(cell.chosen ?? {})
  }
  const first = await readFacts(tx, writer, {
    ...{ records: at('link', chosen), parties: at('party', chosen), people: [] },
  })
  choose(writer, grant, model, { rows, facts: first, opened })
  const { models } = writer
  const column = { model, models, rows, opened, openedBy: openedBy(models, opened.values()) }
  for (const path of paths) {
    follow(rows, path)
    await resolveColumn(tx, writer, grant, { ...column, path })
  }
  const linked = (row: FileRow, path: string): unknown => row.links.get(path)
  const facts = await readFacts(tx, writer, {
    ...{ records: at('link', linked), parties: at('party', linked), people: [] },
  })
  const keyAt = (row: FileRow, path: string): string | null => {
    const id = row.links.get(path) ?? ''
    return facts.records.get(id)?.key ?? opened.get(id)?.key ?? null
  }
  const grounds = new Map(paths.map((path) => [path, narrowedBy(models, model, path)?.by ?? []]))
  // whoever wrote the number of the stand-in there knew no holder either (decision 0034 §4, 212)
  const marked = rows.map((row): FileRow => {
    const written = Object.entries(pairs).flatMap(([holder, by]) => {
      const [own, other] = [keyAt(row, holder), keyAt(row, by)]
      return own !== null && other !== null && foldKey(own) === foldKey(other) ? [holder] : []
    })
    const stoodIn = new Set([...row.stoodIn, ...written])
    const onStandIn = paths.flatMap((path) => {
      const [holder] = (grounds.get(path) ?? []).filter((by) => stoodIn.has(by))
      const key = keyAt(row, path)
      if (holder === undefined || key === null) return []
      const name = bareName(shortKey(key, [keyAt(row, holder) ?? '']))
      return [[path, { holder, name }] as const]
    })
    return { ...row, stoodIn, onStandIn: new Map(onStandIn) }
  })
  return { rows: marked, opened, facts }
}
