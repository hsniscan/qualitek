/** The rows of a file while they are compared, and what their links and companies are (decision 0034 §3). */
import type { JsonValue } from '@qualitek/definition'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { foldKey } from '../model/fold.ts'
import { narrowedBy } from '../model/ground.ts'
import { buildKey, shortKey } from '../model/key.ts'
import { ownField } from '../model/paths.ts'
import type { RecordModel } from '../model/types.ts'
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

export interface FileRow extends Omit<Asked, 'cells'> {
  readonly cells: Map<string, Cell>
  /** Links the file does not know: another one stood in for them, here or already in the file (it has its number). */
  readonly stoodIn: ReadonlySet<string>
  /** Links that were looked for on such a stand-in -> that link, and what the file calls the record there. */
  readonly onStandIn: ReadonlyMap<string, { readonly holder: string; readonly name: string }>
  /** Path -> id of what was found; those the person chose are among them. */
  readonly links: Map<string, string>
  readonly many: Map<string, { readonly text: string; readonly ids: readonly string[] }>
  /** Path -> the text of a link or a company that was not found; null: an id that is none for this person. */
  readonly lost: Map<string, string | null>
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
export function fileRow({ row, as, cells }: Asked, standIn: CompareRequest['standIn']): FileRow {
  const own = new Map(Object.entries(cells))
  const given = Object.entries(standIn).flatMap(([holder, by]): [string, Cell][] => {
    const cell = own.get(by)
    return own.has(holder) || cell === undefined ? [] : [[holder, cell]]
  })
  for (const [holder, cell] of given) own.set(holder, cell)
  return {
    ...{ row, as, cells: own, stoodIn: new Set(given.map(([holder]) => holder)) },
    ...{ links: new Map(), many: new Map(), lost: new Map(), onStandIn: new Map() },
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

interface Column {
  readonly opened: ReadonlyMap<string, Opened>
  readonly openedBy: OpenedBy
  readonly model: RecordModel
  readonly models: RecordWriter['models']
}

/** The texts of one column, each once with what the rest of its row says of it. */
async function resolveColumn(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  column: Column & { readonly path: string; readonly rows: readonly FileRow[] },
): Promise<void> {
  const { path, model, rows } = column
  const field = ownField(model, path)?.field
  if (field === undefined) return
  const narrowed = narrowedBy(writer.models, model, field.path)
  const asked = new Map<
    string,
    { text: string; with: Record<string, string>; of: FileRow[]; isOnOpened: boolean }
  >()
  for (const row of rows) {
    const cell = row.cells.get(path)
    // nothing but blanks is an empty cell
    if (cell === undefined || !('ref' in cell) || cell.ref.trim() === '') continue
    const beside = (narrowed?.by ?? []).flatMap((by) => {
      const id = row.links.get(by)
      return id === undefined ? [] : [[by, id] as const]
    })
    const key = JSON.stringify([cell.ref, beside])
    const one = asked.get(key) ?? {
      ...{ text: cell.ref, with: Object.fromEntries(beside), of: [] },
      isOnOpened: beside.some(([, id]) => column.opened.has(id)),
    }
    one.of.push(row)
    asked.set(key, one)
  }
  const all = [...asked.values()]
  if (all.length === 0) return
  const answer = await resolveTexts(tx, writer, grant, { field: path, resolve: all })
  // hidden, or no field at all: the values say it as they do of any other
  if (!answer.ok && answer.code === 'unknown_field') return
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
  for (const [n, one] of all.entries()) {
    const found = said[n]
    const several = meant.get(one) ?? []
    // on what is only being opened nothing stands yet
    const known = one.isOnOpened ? [] : found !== undefined && 'id' in found ? [found.id] : several
    for (const row of one.of) {
      const [first] = known
      const id =
        first ?? (field.type === 'link' ? openedCalled(column, row, field.to, one.text) : null)
      if (known.length > 1) row.many.set(path, { text: one.text, ids: known })
      else if (id === null) row.lost.set(path, one.text)
      else row.links.set(path, id)
    }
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
      if (!('value' in cell) || (field?.type !== 'link' && field?.type !== 'party')) continue
      if (cell.value === null || cell.value === '') continue
      const id = isId(cell.value) ? cell.value : ''
      const there = facts.records.get(id)
      const isThere =
        field.type === 'party'
          ? facts.openParties.has(id) && isTold(path, id)
          : (there?.isSeen === true && there.type === field.to) || opened.get(id)?.type === field.to
      if (isThere) row.links.set(path, id)
      else row.lost.set(path, null)
    }
}

export async function findLinks(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  model: RecordModel,
  { rows: asked, opens, standIn }: CompareRequest,
  /** Of the definition, whether it works in this file or not. */
  pairs: Readonly<Record<string, string>>,
): Promise<Found> {
  const rows = asked.map((row) => fileRow(row, standIn))
  const opened = await openedOf(tx, writer, opens)
  const paths = pathsOf(writer, model, rows)
  const at = (type: 'link' | 'party', of: (row: FileRow, path: string) => unknown): string[] =>
    paths
      .filter((path) => typeAt(model, path) === type)
      .flatMap((path) => rows.map((row) => of(row, path)).filter(isId))
  const chosen = (row: FileRow, path: string): unknown => {
    const cell = row.cells.get(path)
    return cell !== undefined && 'value' in cell ? cell.value : null
  }
  const first = await readFacts(tx, writer, {
    ...{ records: at('link', chosen), parties: at('party', chosen), people: [] },
  })
  choose(writer, grant, model, { rows, facts: first, opened })
  const { models } = writer
  const column = { model, models, rows, opened, openedBy: openedBy(models, opened.values()) }
  for (const path of paths) await resolveColumn(tx, writer, grant, { ...column, path })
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
