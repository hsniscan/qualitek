/** One row of a file beside the record it is, cell by cell (decision 0034 §3, §4a, §7). Pure. */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import type { Access } from '../../access/types.ts'
import { checkUpdate } from '../../access/write.ts'
import { foldKey } from '../model/fold.ts'
import { shortKey } from '../model/key.ts'
import { plainNumber } from '../model/numbers.ts'
import { ownField } from '../model/paths.ts'
import type { FoundField } from '../model/paths.ts'
import type { LinkField, RecordModel } from '../model/types.ts'
import { isOpenList, mayHoldText, textKept, textsOf } from '../model/texts.ts'
import { readField } from '../model/place-field.ts'
import type { GivenValue } from '../model/settle.ts'
import { checkValue, isEmpty, sameValue } from '../model/values.ts'
import { isWaiting } from '../proposals/open.ts'
import type { PlaceOpen } from '../proposals/open.ts'
import { fatesOf } from '../proposals/split.ts'
import { bareName } from '../read/names.ts'
import type { Standing, StandingLink } from '../write/standing.ts'
import type { RecordWriter } from '../write/writer.ts'
import type { FileRow } from './compare-rows.ts'
import type { Clock } from '../model/clock.ts'
import type { ValuePlace } from '../model/fills.ts'
import { whyNotCleared } from './clears.ts'
import type {
  Cell,
  ChangedCell,
  ClearedCell,
  ImportFieldError,
  MayReplace,
  NotClearedWhy,
  Side,
  Waited,
} from './contract.ts'

/** Whether the person sees the field on any record. */
export const seesPath = (access: Access, type: string, path: string): boolean =>
  access.record(type, 'read')?.permits.some(({ visible }) => visible.has(path)) === true

/** What a cell says once its links are looked up and its value is read. */
export type Said =
  | { readonly is: 'empty' }
  | { readonly is: 'value'; readonly value: JsonValue }
  /** `keep`: as it is kept; null: not even as a text. */
  | { readonly is: 'text'; readonly text: string; readonly keep: string | null }
  | { readonly is: 'many' }
  | { readonly is: 'wrong'; readonly error: ImportFieldError }

const rawText = (value: JsonValue): string => {
  if (typeof value === 'string') return value
  return typeof value === 'number' ? plainNumber(value) : JSON.stringify(value)
}

export const groupHas = (model: RecordModel, item: string): string | null =>
  [...model.fields].find(([, field]) => field.type === 'group' && field.items.has(item))?.[0] ??
  null

/** What stands in a field that is no link. */
export function storedAt(
  model: RecordModel,
  data: JsonObject,
  path: string,
  { item }: FoundField,
): JsonValue | undefined {
  if (item === null) return data[path]
  const group = data[groupHas(model, item) ?? '']
  const parts = isObject(group) ? group[item] : undefined
  return isObject(parts) ? parts[path.slice(item.length + 1)] : undefined
}

export function saidBy(
  model: RecordModel,
  row: FileRow,
  path: string,
  cell: Cell,
  now: JsonValue | undefined,
): Said {
  const found = ownField(model, path)
  if (found === null) return { is: 'wrong', error: { path, code: 'unknown_field' } }
  const field = readField(found.field)
  const unfit = (text: string): Said => ({
    ...{ is: 'text', text },
    keep: mayHoldText(model, path) ? textKept(model, path, text) : null,
  })
  if ('text' in cell) return unfit(cell.text)
  if (field.type === 'link' || field.type === 'party') {
    const [id, many, lost] = [row.links.get(path), row.many.get(path), row.lost.get(path)]
    if (id !== undefined) return { is: 'value', value: id }
    if (many !== undefined) return { is: 'many' }
    const list = row.lists.get(path)
    if (list !== undefined) return { is: 'value', value: list }
    const code = field.type === 'link' ? 'link_not_found' : 'party_unknown'
    if (lost === null || (lost !== undefined && field.type === 'party'))
      return { is: 'wrong', error: { path, code } }
    return lost === undefined ? { is: 'empty' } : unfit(lost)
  }
  if ('ref' in cell) return { is: 'wrong', error: { path, code: 'wrong_type' } }
  if (isEmpty(cell.value)) return { is: 'empty' }
  if (field.type === 'closed') return { is: 'value', value: cell.value }
  if (field.type === 'table' || field.type === 'group')
    return { is: 'wrong', error: { path, code: 'not_supported' } }
  const read = checkValue(field, cell.value, now)
  if ('code' in read) return unfit(rawText(cell.value))
  return read.value === null ? { is: 'empty' } : { is: 'value', value: read.value }
}

export interface RowNow {
  readonly model: RecordModel
  readonly standing: Standing
  readonly mayReplace: MayReplace
  /** The record was found by its number of today: the parts of it say the same, however they are written. */
  readonly byNumber: boolean
  /** By path: what of the text that stands there the links of the row do not name (text-left.ts). */
  readonly left: ReadonlyMap<string, readonly string[]>
  /** By path, what the side of the person waits for; null: who asks knows nothing of that, and is told `locked`. */
  readonly open: ReadonlyMap<string, PlaceOpen> | null
  /** Who asked for it, as the person is told; null: they did. */
  readonly askerOf: (waits: PlaceOpen) => Waited['by']
  /** Places whose value was deleted in the file. */
  readonly cleared?: { readonly paths: readonly string[]; readonly clock: Clock }
}
export interface CellsCompared {
  readonly cells: readonly Omit<ChangedCell, 'changedSince'>[]
  readonly clears: readonly Omit<ClearedCell, 'changedSince'>[]
  readonly notCleared: readonly { readonly path: string; readonly why: NotClearedWhy }[]
  readonly locked: readonly string[]
  readonly kept: readonly { readonly path: string; readonly text: string }[]
  readonly texts: Readonly<Record<string, string>>
  readonly wrong: readonly ImportFieldError[]
  /** Something is written otherwise, and the person may not change the record at all. */
  readonly isShut: boolean
  /** Another value of whoever fills the place stands there; only where `open` was given, as `waits`. */
  readonly stands: readonly { readonly path: string; readonly now: Side; readonly next: Side }[]
  readonly waits: readonly string[]
  readonly withdraws: readonly (Waited & {
    readonly path: string
    readonly now: Side
    readonly next: Side
  })[]
}

interface Place {
  readonly value: JsonValue | null
  /** A link the person does not see. */
  readonly isHidden: boolean
}

function linkedAt(
  { links }: Standing,
  name: string,
  field: LinkField,
  index: number | null,
): Place {
  const all = (links ?? []).filter((link) => link.field === name)
  const here = index === null ? all : all.filter(({ position }) => position === index)
  const seen = here.filter(({ isSeen }) => isSeen).map(({ target }) => target)
  const isHidden = seen.length < here.length
  if (field.many && index === null) return { value: seen.length === 0 ? null : seen, isHidden }
  return { value: seen[0] ?? null, isHidden }
}

/**
 * A link the file names on the stand-in, of a record that has another holder by now: what stands there is never put on
 * the stand-in again (decision 0034 §4, 5). Null: it is none of these; else whether the record has it under its name.
 */
function movedOn(row: FileRow, { links }: Standing, path: string): 'same' | 'other' | null {
  const on = row.onStandIn.get(path)
  if (on === undefined) return null
  const at = (name: string): StandingLink | undefined => links?.find(({ field }) => field === name)
  const [holder, now] = [at(on.holder), at(path)]
  if (holder?.target === row.links.get(on.holder)) return null
  if (now?.isSeen !== true) return 'other'
  const name = shortKey(now.targetKey, [holder?.isSeen === true ? holder.targetKey : ''])
  return foldKey(bareName(name)) === foldKey(on.name) ? 'same' : 'other'
}

/** As the columns of an upload name it: `item.field`. */
const isPlace = (place: ValuePlace, path: string): boolean =>
  (place.at === 'field' ? place.field : `${place.groupItem}.${place.part}`) === path

/** Several options are a set: in which order they were chosen says nothing. */
const inOrder = (value: JsonValue): JsonValue =>
  Array.isArray(value) ? [...(value as readonly JsonValue[])].map(rawText).sort() : value
const isThere = (now: JsonValue, next: JsonValue): boolean =>
  sameValue(inOrder(now), inOrder(next)) || (Array.isArray(now) && now.includes(next))

/**
 * Of the parts of a cell that several records are called by those that still have to be asked about: not one a link of
 * which stands there already, or the same file would ask again the second time.
 */
function stillAsked(row: FileRow, path: string, now: JsonValue | null): boolean {
  const stands = Array.isArray(now) ? now : [now]
  const open = (row.many.get(path) ?? []).filter(
    ({ ids }) => !ids.some((id) => stands.includes(id)),
  )
  if (open.length > 0) row.many.set(path, open)
  else row.many.delete(path)
  return open.length > 0
}
/** The links of a list that do not stand there: to send one that does would be refused as one written twice. */
const missingIn = (now: JsonValue | null, next: JsonValue): readonly JsonValue[] => {
  const stands: readonly JsonValue[] = Array.isArray(now) ? now : []
  return (Array.isArray(next) ? (next as readonly JsonValue[]) : [next]).filter(
    (one) => !stands.includes(one),
  )
}
/** A part of a number that differs in its capitals only is the same number. */
const isSamePart = (now: JsonValue, next: JsonValue): boolean =>
  typeof now === 'string' && typeof next === 'string' && foldKey(now) === foldKey(next)

const side = (value: JsonValue | null | undefined): Side =>
  value === null || value === undefined ? null : { value }

export function compareCells(
  { access, models }: RecordWriter,
  row: FileRow,
  { model, standing, mayReplace, byNumber, left, open, askerOf, cleared }: RowNow,
): CellsCompared {
  const { data, view, targets } = standing
  const cells: Omit<ChangedCell, 'changedSince'>[] = []
  const locked: string[] = []
  const kept: { path: string; text: string }[] = []
  const texts: Record<string, string> = {}
  const wrong: ImportFieldError[] = []
  const given: (GivenValue & { readonly now: Side; readonly next: Side })[] = []
  const unfit: { readonly path: string; readonly place: string; readonly text: string }[] = []
  let isShut = false
  const inKey = new Set(model.key.map(({ field }) => field))
  const textsNow = textsOf(data)
  /** A touched part of the number that differs in its capitals alone is the same number: it stays, and is told. */
  const tellPart = (path: string, cell: Cell): void => {
    const field = ownField(model, path)?.field
    if (row.touched?.has(path) !== true || field === undefined || field.type === 'link') return
    if (field.type === 'party' || !seesPath(access, model.id, path) || !view.shows(path)) return
    const [now, said] = [data[path], saidBy(model, row, path, cell, data[path])]
    if (said.is === 'value' && now !== undefined && !sameValue(now, said.value))
      kept.push({ path, text: rawText(said.value) })
  }
  for (const [path, cell] of row.cells) {
    if (byNumber && inKey.has(path)) {
      tellPart(path, cell)
      continue
    }
    if (row.stoodIn.has(path)) {
      // the person wrote it themselves, so they are told that it stays as it is
      const isOther =
        standing.links?.find(({ field }) => field === path)?.target !== row.links.get(path)
      if (row.touched?.has(path) === true && isOther && 'ref' in cell)
        kept.push({ path, text: cell.ref })
      continue
    }
    const found = ownField(model, path)
    // closed to the person on every record: answered as no field at all
    if (found === null || !seesPath(access, model.id, found.field.path)) {
      wrong.push({ path, code: 'unknown_field' })
      continue
    }
    const { field, index } = found
    // seen on other records: that it is closed here is said whatever stands there
    if (!view.shows(field.path)) {
      locked.push(path)
      continue
    }
    const moved = movedOn(row, standing, path)
    if (moved !== null) {
      // it is said and never dropped in silence
      if (moved === 'other') kept.push({ path, text: row.onStandIn.get(path)?.name ?? '' })
      continue
    }
    const place: Place =
      field.type === 'link'
        ? linkedAt(standing, found.item === null ? field.path : path, field, index)
        : { value: storedAt(model, data, path, found) ?? null, isHidden: false }
    const isList = isOpenList(field)
    if (isList && row.many.has(path)) stillAsked(row, path, place.value)
    const said = saidBy(model, row, path, cell, place.value ?? undefined)
    if (said.is === 'empty') continue
    if (said.is === 'wrong') {
      wrong.push(said.error)
      continue
    }
    const text = textsNow[path]
    const now: Side =
      place.value !== null ? { value: place.value } : text === undefined ? null : { text }
    if (said.is === 'many') {
      // it is one of them already: there is nothing to ask
      stillAsked(row, path, place.value)
      continue
    }
    let next: Side
    if (said.is === 'text') {
      if (said.keep === null || place.value !== null || place.isHidden) {
        kept.push({ path, text: said.text })
        continue
      }
      if (text === said.keep) continue
      next = { text: said.keep }
      unfit.push({ path: field.path, place: path, text: said.text })
    } else {
      if (place.value !== null) {
        if (isThere(place.value, said.value)) {
          // that it is said is news only where another value waits; a number only tells which record it is
          if (open?.has(path) === true && field.type !== 'link' && !inKey.has(path))
            given.push({
              ...{ path: field.path, place: path, stands: place.value, value: place.value },
              ...{ now, next: now },
            })
          continue
        }
        if (inKey.has(path) && isSamePart(place.value, said.value)) {
          tellPart(path, cell)
          continue
        }
      }
      // in a list it has its own place beside them
      if (place.isHidden && !isList) {
        locked.push(path)
        continue
      }
      next = { value: isList ? missingIn(place.value, said.value) : said.value }
      if (Array.isArray(next.value) && isList && next.value.length === 0) continue
    }
    const asked = 'value' in next ? next.value : null
    const rights =
      targets.update === null
        ? null
        : checkUpdate(access, model.id, targets.update, { [field.path]: asked }, { loads: true })
    if (rights === null || (!rights.ok && rights.code === 'forbidden')) isShut = true
    if (field.type !== 'link' && asked !== null)
      given.push({
        ...{ path: field.path, place: path, stands: place.value, value: asked },
        ...{ now, next },
      })
    const isFull = place.value !== null && !isList
    const mayWrite =
      readField(field).type !== 'closed' &&
      rights?.ok === true &&
      (!isFull || mayReplace(access, model.id, field.path))
    if (!mayWrite) {
      locked.push(path)
      continue
    }
    if ('text' in next) texts[path] = next.text
    const drops = 'value' in next ? (left.get(path) ?? []) : []
    cells.push({
      ...{ path, now, next, wasEmpty: now === null, approval: null },
      ...(drops.length === 0 ? {} : { drops }),
    })
  }
  const notCleared: { path: string; why: NotClearedWhy }[] = []
  const emptied: (Omit<ClearedCell, 'changedSince'> & { readonly mayWrite: boolean })[] = []
  for (const path of cleared?.paths ?? []) {
    const found = ownField(model, path)
    // what the person is not shown is not spoken of
    if (found === null || !seesPath(access, model.id, found.field.path)) continue
    const { field, index, item } = found
    if (!view.shows(field.path)) continue
    const place =
      field.type === 'link'
        ? linkedAt(standing, item === null ? field.path : path, field, index)
        : { value: storedAt(model, data, path, found) ?? null, isHidden: false }
    const text = textsNow[path]
    const now: Side =
      place.value !== null ? { value: place.value } : text === undefined ? null : { text }
    if (now === null && !place.isHidden) continue
    const why =
      cleared === undefined ? null : whyNotCleared(access, model, standing, path, cleared.clock)
    if (why !== null) {
      notCleared.push({ path, why })
      continue
    }
    const rights =
      targets.update === null
        ? null
        : checkUpdate(access, model.id, targets.update, { [field.path]: null }, { loads: true })
    if (rights === null || (!rights.ok && rights.code === 'forbidden')) isShut = true
    const mayWrite =
      readField(field).type !== 'closed' &&
      rights?.ok === true &&
      (place.value === null || mayReplace(access, model.id, field.path))
    if (field.type !== 'link' && place.value !== null)
      given.push({
        ...{ path: field.path, place: path, stands: place.value, value: null },
        ...{ now, next: null, isCleared: true },
      })
    const isOfRule =
      readField(field).type === 'number' &&
      models.fills
        .get(model.id)
        ?.some(({ pairs }) =>
          pairs.some(({ parts }) => parts.some(({ place }) => isPlace(place, path))),
        ) === true
    emptied.push({ path, now, approval: null, mayWrite, ...(isOfRule && { isOfRule }) })
  }
  /** Of what was deleted: what is written, what waits for a yes, and what the person may not do. */
  const settleCleared = (
    asked: ReadonlySet<string>,
    waiting: ReadonlySet<string>,
    waitedAt: (path: string) => { waited?: Waited },
  ): Pick<CellsCompared, 'clears' | 'notCleared'> => ({
    clears: emptied.flatMap(({ mayWrite, ...one }) => {
      if (waiting.has(one.path) || (!mayWrite && !asked.has(one.path))) return []
      const approval = asked.has(one.path) ? ('replace' as const) : null
      return [{ ...one, approval, ...waitedAt(one.path) }]
    }),
    notCleared: [
      ...notCleared,
      ...emptied.flatMap(({ path, mayWrite }) =>
        mayWrite || asked.has(path) ? [] : [{ path, why: 'no_right' as const }],
      ),
    ],
  })
  const all = {
    ...settleCleared(new Set(), new Set(), () => ({})),
    ...{ cells, locked, kept, texts, wrong, isShut, stands: [], waits: [], withdraws: [] },
  }
  if (open === null || targets.update === null) return all
  const values = { type: model.id, target: targets.update, values: given, loads: true, open }
  const { fates, back, leavesText } = fatesOf(access, values)
  const asks = given.flatMap(({ place: path, now, next, stands, value }) => {
    const fate = fates.get(path)
    if (fate !== 'fill' && fate !== 'replace') return []
    const waits = isWaiting(open.get(path), { before: stands, value })
    return [{ path, now, next, wasEmpty: now === null, approval: fate, waits }]
  })
  // what waits there and goes for this value; the same one that is asked for anew is no news
  const waitedAt = ({ path, next }: Pick<ChangedCell, 'path' | 'next'>): { waited?: Waited } => {
    const waits = open.get(path)
    if (waits === undefined || next === null || !('value' in next)) return {}
    if (sameValue(waits.value ?? undefined, next.value)) return {}
    return { waited: { asked: side(waits.value), by: askerOf(waits) } }
  }
  const stands = given.filter(({ place: path }) => fates.get(path) === 'stands')
  const leftTexts = unfit.filter(({ path }) => leavesText(path))
  const taken = new Set([
    ...asks.map(({ path }) => path),
    ...[...stands, ...leftTexts].map((one) => one.place),
  ])
  const withdraws = given
    .filter(({ place }) => back.has(place))
    .flatMap(({ place: path, now, next }) => {
      const waits = open.get(path)
      return waits === undefined
        ? []
        : [{ path, now, next, asked: side(waits.value), by: askerOf(waits) }]
    })
    .sort((a, b) => (a.path < b.path ? -1 : 1))
  const order = [...row.cells.keys()]
  const wasCleared = new Set(emptied.map(({ path }) => path))
  const settled = settleCleared(
    new Set(asks.flatMap(({ path }) => (wasCleared.has(path) ? [path] : []))),
    new Set(asks.flatMap(({ path, waits }) => (waits ? [path] : []))),
    (path) => {
      const waits = open.get(path)
      return waits === undefined || waits.value === null
        ? {}
        : { waited: { asked: side(waits.value), by: askerOf(waits) } }
    },
  )
  return {
    ...{ ...all, ...settled },
    cells: [
      ...cells.filter(({ path }) => !taken.has(path)),
      ...asks.flatMap(({ waits, ...cell }) => (waits || wasCleared.has(cell.path) ? [] : [cell])),
    ]
      .map((cell) => ({ ...cell, ...waitedAt(cell) }))
      .sort((a, b) => order.indexOf(a.path) - order.indexOf(b.path)),
    locked: locked.filter((path) => !taken.has(path)),
    // one that was deleted is told in `notCleared`
    stands: stands.flatMap(({ place: path, now, next }) =>
      wasCleared.has(path) ? [] : [{ path, now, next }],
    ),
    withdraws,
    kept: [...kept, ...leftTexts.map(({ place: path, text }) => ({ path, text }))],
    texts: Object.fromEntries(Object.entries(texts).filter(([path]) => !taken.has(path))),
    waits: asks.flatMap(({ path, waits }) => (waits ? [path] : [])),
  }
}
