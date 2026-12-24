/**
 * The records of pasted rows, found by their numbers (decision 0027 §2, §3, §11, Y1). A row is answered with the one
 * record that has the whole of its number, and beside it, never instead of it, with those that may be meant as well.
 * What the person does not see is not there, is counted by nothing and is nobody's near one.
 */
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import { isShown } from '../../access/query.ts'
import { alikeBy, askedEnds, endsAs, endsOf } from '../model/alike.ts'
import type { Alike, AskedEnds, Ends } from '../model/alike.ts'
import { splitKey } from '../model/key.ts'
import { LIMITS } from '../model/limits.ts'
import type { RecordReader } from './load.ts'
import { cellText, isRequired, linksIn, numbersOf, partyKeys } from './match-parts.ts'
import type { AskedNumber, Cells, Links, Matching } from './match-parts.ts'
import { onceStoredAs, seenAmong, storedLike } from './match-sql.ts'
import type { Stored } from './match-sql.ts'
import { partiesInKey, shownKey } from './names.ts'
import type { KeyParties } from './names.ts'
import { partiesBy } from './parties.ts'
import { readRecords } from './read-records.ts'
import type { ReadRecord } from './read-records.ts'
import { labelled } from './resolve.ts'
import type { NamedOne } from './resolve.ts'

export interface MatchRequest {
  /** Fields of the number of the type; one that is not here is empty in every row. */
  readonly fields: readonly string[]
  /** Texts, in the order of `fields`. A date, an amount or an option as it is stored. */
  readonly rows: readonly (readonly string[])[]
  /** Paths of a view: what is read of the records. */
  readonly columns: readonly string[]
}

export interface NearRecord {
  readonly id: string
  readonly key: string
  readonly why: Alike
}
/** What the links of a row that is no record are. */
export type RowLinks = Readonly<Record<string, NamedOne>>

/**
 * old: by a number it had before, or that something it stands on had. many: several are called so. missing: there is
 * none, or none the person sees. `part`: the field of the number that is missing or stands for several; without it,
 * the record itself. elsewhere: that part is the whole number of a record that does not fit the rest of the row.
 */
export type MatchedRow = { readonly near: readonly NearRecord[] } & (
  | { readonly id: string; readonly old?: true }
  | {
      readonly many: true
      readonly old?: true
      readonly part?: string
      readonly links: RowLinks
    }
  | {
      readonly missing: true
      readonly part?: string
      readonly elsewhere?: true
      readonly links: RowLinks
    }
)
export interface Matched {
  readonly ok: true
  /** One for each row, in their order. */
  readonly matches: readonly MatchedRow[]
  /** Each once: every record of a row, and the near one of a row that has only one. */
  readonly records: readonly ReadRecord[]
}
export interface MatchRefused {
  readonly ok: false
  readonly code: 'unknown_field'
}

/** So many near ones of a row at most: who has more than one is not asked which. */
export const NEAREST = 5

/** A row, and all that is worked out for it. */
interface Row {
  readonly cells: Cells
  readonly links: Links
  readonly numbers: readonly AskedNumber[]
  /** The first required field without a text. */
  readonly empty: string | null
}
interface Candidate {
  readonly id: string
  readonly why: Alike
}
interface Candidates {
  readonly whole: readonly string[]
  readonly near: readonly Candidate[]
}

const isNamed = ({ links }: Row): boolean => [...links.values()].every((one) => 'id' in one)
const distinct = <T>(all: readonly T[]): readonly T[] => [...new Set(all)]
const keysIn = (rows: readonly Row[]): readonly string[] =>
  distinct(rows.flatMap(({ numbers }) => numbers.flatMap(({ key }) => key ?? [])))

/** The rows with their links looked up, each as often as it is there. */
async function readRows(
  matching: Matching,
  { fields, rows }: MatchRequest,
): Promise<readonly Row[]> {
  const { key } = matching.model
  const cells = rows.map(
    (texts): Cells =>
      new Map(
        texts.flatMap((text, n) => {
          const [field, clean] = [fields[n], cellText(text)]
          return field === undefined || clean === '' ? [] : [[field, clean] as const]
        }),
      ),
  )
  const required = key.filter((part) => isRequired(matching.model, part))
  const emptyIn = (one: Cells): string | null =>
    required.find(({ field }) => !one.has(field))?.field ?? null
  const none: Cells = new Map()
  // of a row that names no record nothing is looked up
  const links = await linksIn(
    matching,
    cells.map((one) => (emptyIn(one) === null ? one : none)),
  )
  const parties = await partyKeys(matching)
  return cells.map((one, n) => {
    const [empty, own] = [emptyIn(one), links[n] ?? new Map()]
    const numbers = empty === null ? numbersOf(matching, one, own, parties) : []
    return { cells: one, links: own, numbers, empty }
  })
}

type Finder = (row: Row) => Candidates

/** Among the stored numbers those that are one of the row's, and those that are like one. */
function finder(stored: readonly Stored[], ends: Ends): Finder {
  const byKey = Map.groupBy(stored, ({ key }) => key)
  const partsOf = new Map(stored.map(({ id, key }) => [id, splitKey(key)]))
  const byEnds = new Map<string, ReadonlyMap<string, readonly Stored[]>>()
  const endsLike = (as: Ends): ReadonlyMap<string, readonly Stored[]> => {
    const name = `${String(as.first)} ${String(as.last)}`
    const known = byEnds.get(name) ?? Map.groupBy(stored, ({ key }) => endsAs(key, ends, as))
    byEnds.set(name, known)
    return known
  }
  const alikeTo = ({ key, parts }: AskedNumber): readonly Candidate[] => {
    if (key === null) return []
    const { as, names } = askedEnds(key, ends)
    const like = endsLike(as)
    return names
      .flatMap((name) => like.get(name) ?? [])
      .flatMap(({ id }) => {
        const why = alikeBy(parts, partsOf.get(id) ?? [])
        return why === null ? [] : [{ id, why }]
      })
  }
  return (row) => {
    // a link that was not found has only the text of its cell: no number is taken for the whole one by that
    const whole = isNamed(row)
      ? row.numbers.flatMap(({ key }) => (key === null ? [] : (byKey.get(key) ?? [])))
      : []
    const ids = distinct(whole.map(({ id }) => id))
    const near = new Map(row.numbers.flatMap(alikeTo).map((one) => [one.id, one]))
    return { whole: ids, near: [...near.values()] }
  }
}

const endsAsked = (rows: readonly Row[], ends: Ends): readonly AskedEnds[] =>
  keysIn(rows).map((key) => askedEnds(key, ends))

/** What a row is, before anything is called by its name. */
type Answer =
  | { readonly is: 'record'; readonly id: string; readonly old: boolean }
  | { readonly is: 'many'; readonly old: boolean; readonly part?: string }
  | { readonly is: 'missing'; readonly part?: string; readonly elsewhere?: true }

/** The first link that keeps the row from being a record; null: all of them are found. */
function stoppedBy({ links }: Row, order: readonly string[]): Answer | null {
  for (const part of order) {
    const one = links.get(part)
    if (one === undefined || 'id' in one) continue
    if ('many' in one) return { is: 'many', old: false, part }
    return { is: 'missing', part, ...('elsewhere' in one ? { elsewhere: true } : {}) }
  }
  return null
}

function answerOf(
  row: Row,
  { whole, once }: { readonly whole: readonly string[]; readonly once: readonly string[] },
  order: readonly string[],
): Answer {
  if (row.empty !== null) return { is: 'missing', part: row.empty }
  const stopped = stoppedBy(row, order)
  const isOpen = stopped === null || (stopped.is === 'missing' && stopped.elsewhere !== true)
  if (!isOpen) return stopped
  const byOldLink = [...row.links.values()].some((one) => 'id' in one && one.old === true)
  const [ids, old] = whole.length > 0 ? [whole, byOldLink] : [once, true]
  const [id] = ids
  if (id === undefined) return stopped ?? { is: 'missing' }
  return ids.length === 1 ? { is: 'record', id, old } : { is: 'many', old }
}

/** By the number it had: only of a row that has no number of today, for this person. */
async function onceOf(
  { tx, reader, grant }: Matching,
  rows: readonly Row[],
): Promise<(row: Row) => readonly string[]> {
  const once = await onceStoredAs(tx, reader, grant, keysIn(rows))
  return ({ numbers }) =>
    distinct(numbers.flatMap(({ key }) => (once.get(key ?? '') ?? []).map(({ id }) => id)))
}

/** The links of every row, called as they are today. */
async function linkNames(
  { tx, reader, model }: Matching,
  rows: readonly Row[],
): Promise<(row: Row) => RowLinks> {
  const names = new Map<string, NamedOne>()
  for (const { field } of model.key) {
    const def = model.fields.get(field)
    if (def?.type !== 'link') continue
    const found = new Map(
      rows.flatMap(({ links }) => {
        const one = links.get(field)
        return one !== undefined && 'id' in one ? [[one.id, one] as const] : []
      }),
    )
    for (const one of await labelled({ tx, reader }, def.to, [...found.values()]))
      if ('id' in one) names.set(one.id, one)
  }
  return ({ links }) =>
    Object.fromEntries(
      [...links].flatMap(([field, one]) => {
        if (!('id' in one)) return []
        const label = names.get(one.id)?.label ?? ''
        return [[field, { id: one.id, label, ...(one.old === true ? { old: true } : {}) }]]
      }),
    )
}

/** As `matches` says it. */
function told(answer: Answer, links: () => RowLinks, near: readonly NearRecord[]): MatchedRow {
  if (answer.is === 'record') return { id: answer.id, ...(answer.old ? { old: true } : {}), near }
  const part = answer.part === undefined ? {} : { part: answer.part }
  if (answer.is === 'many')
    return { many: true, ...(answer.old ? { old: true } : {}), ...part, links: links(), near }
  const elsewhere = answer.elsewhere === undefined ? {} : { elsewhere: answer.elsewhere }
  return { missing: true, ...part, ...elsewhere, links: links(), near }
}

const WHY: readonly Alike[] = ['spelling', 'empty']
/** The nearest first: by why, then by their numbers. */
function nearest(
  near: readonly Candidate[],
  { model }: Matching,
  { keys, parties }: { readonly keys: ReadonlyMap<string, string>; readonly parties: KeyParties },
): readonly NearRecord[] {
  return near
    .flatMap(({ id, why }) => {
      const key = keys.get(id)
      return key === undefined ? [] : [{ id, key, why }]
    })
    .toSorted(
      (a, b) =>
        WHY.indexOf(a.why) - WHY.indexOf(b.why) ||
        (a.key === b.key ? 0 : a.key < b.key ? -1 : 1) ||
        (a.id < b.id ? -1 : 1),
    )
    .slice(0, NEAREST)
    .map(({ key, ...one }) => ({ ...one, key: shownKey(model, key, parties) ?? '' }))
}

async function matchRows(matching: Matching, request: MatchRequest): Promise<Matched> {
  const { tx, reader, grant, model } = matching
  // the same cells twice are looked up once
  const names = request.rows.map((texts) => JSON.stringify(texts))
  const places = new Map(distinct(names).map((name, n) => [name, n]))
  const once = new Map(request.rows.map((texts, n) => [names[n] ?? '', texts]))
  const rows = await readRows(matching, { ...request, rows: [...once.values()] })

  const ends = endsOf(model.key.map((part) => ({ required: isRequired(model, part) })))
  const asked = { keys: keysIn(rows), ends, alike: endsAsked(rows, ends) }
  const stored = asked.keys.length === 0 ? [] : await storedLike(tx, reader, grant.type, asked)
  const candidates = rows.map(finder(stored, ends))
  const ids = candidates.flatMap(({ whole, near }) => [...whole, ...near.map(({ id }) => id)])
  // from here on only of what the person sees
  const keys = await seenAmong(tx, reader, grant, distinct(ids))
  const whole = candidates.map((one) => one.whole.filter((id) => keys.has(id)))

  const without = rows.filter((_row, n) => whole[n]?.length === 0)
  const onceIs = await onceOf(matching, without)
  const order = model.key.map(({ field }) => field)
  const answers = rows.map((row, n) => {
    const today = whole[n] ?? []
    return answerOf(row, { whole: today, once: today.length > 0 ? [] : onceIs(row) }, order)
  })

  const parties = await partiesBy(tx, 'key', [...keys.values()].flatMap(partiesInKey), reader.at)
  const near = candidates.map((one, n) => {
    const answer = answers[n]
    const isOther = ({ id }: Candidate): boolean => answer?.is !== 'record' || answer.id !== id
    return nearest(one.near.filter(isOther), matching, { keys, parties })
  })
  const linksIs = await linkNames(matching, rows)
  const matches = rows.map((row, n) =>
    told(answers[n] ?? { is: 'missing' }, () => linksIs(row), near[n] ?? []),
  )
  const wanted = matches.flatMap((one) => [
    ...('id' in one ? [one.id] : []),
    ...(one.near.length === 1 ? one.near.map(({ id }) => id) : []),
  ])
  const records = await readRecords(tx, reader, grant, distinct(wanted), request.columns)
  return {
    ok: true,
    matches: names.flatMap((name) => matches[places.get(name) ?? -1] ?? []),
    records,
  }
}

/** Refused for a field the person does not see as for one that is not there, without its name. */
export async function matchRecords(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  request: MatchRequest,
): Promise<Matched | MatchRefused> {
  const { access, models } = reader
  const model = models.types.get(grant.type)
  const { fields, columns } = request
  const fits = (path: string): boolean => path.length <= LIMITS.path && isShown(access, grant, path)
  const isPart = (path: string): boolean => model?.key.some(({ field }) => field === path) === true
  if (model === undefined || ![...fields, ...columns].every(fits) || !fields.every(isPart))
    return { ok: false, code: 'unknown_field' }
  return matchRows({ tx, reader, grant, model }, request)
}
