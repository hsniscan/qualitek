/**
 * From what somebody typed or pasted into cells to what stands there (decision 0019 §1, "Metinden kayda"; decision 0024
 * §3): the text is a whole name and never a part of one, so that "K-01" is not K-014. A text that names several is
 * answered with that and nothing is chosen. What the person does not see is not there, and is not counted either.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant, ReferenceGrant } from '../../access/grant.ts'
import type { Writer } from '../../access/cell-write.ts'
import { liveLink } from '../../access/link-walk.ts'
import { coversRow } from '../../access/row-filter.ts'
import { both, existing, filterColumns, inProject } from '../../access/sql-parts.ts'
import type { Fragment } from '../../access/sql-parts.ts'
import { narrowedBy } from '../model/ground.ts'
import type { Narrowed } from '../model/ground.ts'
import { BETWEEN, shortKey } from '../model/key.ts'
import type { LinkField, RecordModel } from '../model/types.ts'
import { personOptions } from './field-options.ts'
import type { FieldOption, OptionsRefused, Place } from './field-options.ts'
import type { RecordReader } from './load.ts'
import { bareName, linkLabel, partiesInKey, shownKey } from './names.ts'
import type { KeyParties, OldKey } from './names.ts'
import { looseName, numbersAmong } from './numbers-in-sql.ts'
import type { Numbers } from './numbers-in-sql.ts'
import { toldKeys } from './old-keys.ts'
import { partiesBy } from './parties.ts'
import { lookedFor } from './search-sql.ts'
import { groundsIn, partyOptions, writtenField } from './write-options.ts'

export interface TextAsked {
  readonly text: string
  /** What the other links of the row point to, as in OptionsRequest. */
  readonly with?: Readonly<Record<string, string>> | undefined
}
export interface ResolveRequest {
  /** A path of a view. */
  readonly field: string
  readonly resolve: readonly TextAsked[]
}

/**
 * missing: there is none, or none the person sees. elsewhere: the text is the whole number of one they see, and names
 * another ground than the row does ("ISO-1/SP01" beside ISO-2).
 */
export type Resolved = NamedOne | NotNamed
export interface NamedOne {
  readonly id: string
  /** What it is called today, as in the list one chooses from. */
  readonly label: string
  /** The text is a number it had before. */
  readonly old?: true
}
export type NotNamed =
  { readonly missing: true } | { readonly many: true } | { readonly elsewhere: true }
export interface ResolvedTexts {
  readonly ok: true
  /** One for each text, in their order. */
  readonly resolved: readonly Resolved[]
}

/** What a text was found to be, before anything is called by a name. */
type TheOne = { readonly id: string; readonly old?: true } | NotNamed

const MISSING: NotNamed = Object.freeze({ missing: true })
const MANY: NotNamed = Object.freeze({ many: true })
const ELSEWHERE: NotNamed = Object.freeze({ elsewhere: true })

const theOne = (ids: ReadonlySet<string>): TheOne => {
  const [id] = ids
  if (id === undefined) return MISSING
  return ids.size === 1 ? { id } : MANY
}

/**
 * How the number of a record is compared: as it is shown, and only then without the blanks around its strokes, which
 * people leave out ("ISO-1/SP01"). A stroke may also stand inside a number: whoever writes it as it is shown gets it.
 */
type Way = (name: string) => string
const AS_SHOWN: Way = (name) => name
const WAYS: readonly Way[] = [AS_SHOWN, (name) => name.replace(/ ?\/ ?/gu, '/')]

/** Names as they are compared -> what is called so. */
type Called = ReadonlyMap<string, ReadonlySet<string>>
function calledBy(
  all: readonly (readonly [name: string | null, id: string])[],
  way: Way = AS_SHOWN,
): Called {
  const called = new Map<string, Set<string>>()
  for (const [name, id] of all) {
    const key = name === null ? '' : way(lookedFor(name))
    // what has no name is not called by none
    if (key === '') continue
    called.set(key, (called.get(key) ?? new Set()).add(id))
  }
  return called
}
const NOBODY: ReadonlySet<string> = new Set()

const byName = (
  options: readonly FieldOption[],
  asked: readonly TextAsked[],
): readonly Resolved[] => {
  const called = calledBy(options.map(({ id, label }) => [label, id]))
  const labels = new Map(options.map(({ id, label }) => [id, label]))
  return asked.map(({ text }) => {
    const one = theOne(called.get(lookedFor(text)) ?? NOBODY)
    return 'id' in one ? { id: one.id, label: labels.get(one.id) ?? '' } : one
  })
}

// ----------------------------------------------------------------------------- records
interface Found {
  readonly id: string
  readonly key: string
  /** The key of today, where `key` is one it had before. */
  readonly today: string
  /** What it stands on, where the rest of a row may say on which. */
  readonly bases: readonly string[]
}

/** A text and, where the rest of its row says something, the records it may stand on: those the person sees. */
interface Wanted {
  readonly name: string
  readonly on: readonly string[] | null
}

/** The records a link may point to. */
interface Targets {
  readonly tx: ScopedDb
  readonly reader: RecordReader
  readonly model: RecordModel
  readonly seen: ReferenceGrant<'read'>
  readonly narrowed: Narrowed | null
}

/** Of the records on which the rest of a row may stand those the person sees: id -> key. */
async function groundsSeen(
  { tx, reader: { access, at }, narrowed }: Targets,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const grant = narrowed === null ? null : access.reference(narrowed.base.to)
  if (grant === null || ids.length === 0) return new Map()
  const { rows } = await sql<{ id: string; key: string }>`
    select r.id, r.key from record r
     where r.id = any (${ids}::uuid[]) and ${both(existing('r', grant.type, at), coversRow(grant, 'r', at))}`.execute(
    tx,
  )
  return new Map(rows.map(({ id, key }) => [id, key]))
}

const basesOf = ({ narrowed, reader: { at } }: Targets): Fragment =>
  narrowed === null
    ? sql`'{}'::uuid[]`
    : sql`array(select k.to_id from record_link k
                 where k.from_id = f.id and ${liveLink('k', narrowed.base.field, at)})`

/** `materialized`: whether the person sees a record is asked of the few that have the name, and of no other. */
async function recordsCalled(targets: Targets, numbers: Numbers): Promise<readonly Found[]> {
  const { tx, reader, seen } = targets
  const { at } = reader
  const { rows } = await sql<Found>`
    with f as materialized (
      select ${filterColumns('r')}, r.key, r.key as today from record r
       where ${both(existing('r', seen.type, at), numbers.ofRow('r'))})
    select f.id, f.key, f.today, ${basesOf(targets)} as bases from f where ${coversRow(seen, 'f', at)}`.execute(
    tx,
  )
  return rows
}

/** The same by the keys they had before; one that had several of them comes with each. */
async function recordsOnceCalled(targets: Targets, numbers: Numbers): Promise<readonly Found[]> {
  const { tx, reader, seen } = targets
  const { at } = reader
  const { rows } = await sql<Found>`
    with h as materialized (
      select distinct h.record_id, h.old_key from record_key_history h
       where ${both(inProject('h', at), numbers.ofOldKey(sql`h.old_key`))}),
    f as materialized (
      select ${filterColumns('r')}, h.old_key as key, r.key as today from h join record r on r.id = h.record_id
       where ${existing('r', seen.type, at)})
    select f.id, f.key, f.today, ${basesOf(targets)} as bases from f where ${coversRow(seen, 'f', at)}`.execute(
    tx,
  )
  return rows
}

const partiesOf = ({ tx, reader }: Targets, keys: Iterable<string>): Promise<KeyParties> =>
  partiesBy(tx, 'key', [...keys].flatMap(partiesInKey), reader.at)

/** Names of records: as they are shown, and of those the numbers alone (decision 0020 §1). */
interface Names {
  readonly shown: Called
  readonly bare: Called
}

/** `beside`: the key of what the records stand on, whose part of their name a cell beside it leaves out. */
function namesOf(
  model: RecordModel,
  found: readonly Found[],
  parties: KeyParties,
  way: Way,
  beside: readonly string[] = [],
): Names {
  const shown = found.map(({ id, key }) => [linkLabel(model, key, beside, parties), id] as const)
  const bare = found.map(({ id, key }) => [bareName(shortKey(key, beside)), id] as const)
  return { shown: calledBy(shown, way), bare: calledBy(bare, way) }
}

/** What a text names today; null: nothing the person sees, and it may be a number that one had before. */
type Finder = (wanted: Wanted) => TheOne | null

/**
 * Named by the first of these that is anybody's: the whole name; the one a cell shows beside what the record stands on;
 * the same two without the companies in them. All four in one way (WAYS) before the next.
 *
 * A text that is the whole name of a record the row does not allow is never taken for another one: neither for one that
 * had the number before, nor for a short name it only is without its blanks ("C / 1" is 1 of C, and not C/1 of P-1).
 */
function finder(
  { model }: Targets,
  found: readonly Found[],
  grounds: ReadonlyMap<string, string>,
  parties: KeyParties,
): Finder {
  const standing = new Map([...grounds.keys()].map((id): [string, Found[]] => [id, []]))
  for (const one of found) for (const base of one.bases) standing.get(base)?.push(one)
  // what stands on nothing is not elsewhere: such a number is only not there
  const grounded = new Set(found.filter(({ bases }) => bases.length > 0).map(({ id }) => id))
  const ways = WAYS.map((way) => ({
    way,
    whole: namesOf(model, found, parties, way),
    short: new Map(
      [...grounds].map(([id, key]) => [
        id,
        namesOf(model, standing.get(id) ?? [], parties, way, [key]),
      ]),
    ),
  }))
  const kinds = ['shown', 'bare'] as const
  return ({ name, on }) => {
    const here = new Set((on ?? []).flatMap((id) => (standing.get(id) ?? []).map((one) => one.id)))
    const isAllowed = (id: string): boolean => on === null || here.has(id)
    for (const { way, whole, short } of ways) {
      const asked = way(name)
      const wholeOf = kinds.map((kind) => [...(whole[kind].get(asked) ?? [])])
      const steps = kinds.flatMap((kind, n) => [
        { isShort: false, ids: (wholeOf[n] ?? []).filter(isAllowed) },
        {
          isShort: true,
          ids: (on ?? []).flatMap((id) => [...(short.get(id)?.[kind].get(asked) ?? [])]),
        },
      ])
      const others = wholeOf.flat().filter((id) => !isAllowed(id))
      const first = steps.find(({ ids }) => ids.length > 0)
      const isGuess = first?.isShort === true && way !== AS_SHOWN
      if (first !== undefined && (others.length === 0 || !isGuess))
        return theOne(new Set(first.ids))
      // on a ground the person does not see nothing is there, and nothing is elsewhere
      if (others.length > 0)
        return on?.length !== 0 && others.some((id) => grounded.has(id)) ? ELSEWHERE : MISSING
    }
    return null
  }
}

/** Null: with a company in it the person is not told of, and no name that a record was found by. */
function toldName(key: OldKey): string | null {
  const texts = key.flatMap((part) => (typeof part === 'string' ? [part] : []))
  return texts.length === key.length ? texts.join(BETWEEN) : null
}

/** A record with the key it is stored with today. */
export type NamedRecord =
  { readonly id: string; readonly key: string; readonly old?: true } | NotNamed

/** `found`: what was looked among. */
const keysOf = (found: readonly Found[]): ReadonlyMap<string, string> =>
  new Map(found.map(({ id, today }) => [id, today]))
const withKey = (one: TheOne, keys: ReadonlyMap<string, string>): NamedRecord =>
  'id' in one ? { ...one, key: keys.get(one.id) ?? '' } : one

/** By a number a record had before: only the whole of it, and only when one record had it (decision 0019 §1). */
async function onceCalled(
  targets: Targets,
  wanted: readonly Wanted[],
): Promise<readonly NamedRecord[]> {
  const { tx, reader, seen, model } = targets
  if (!model.keyHistory || wanted.length === 0) return wanted.map(() => MISSING)
  const names = [...new Set(wanted.map(({ name }) => looseName(name)))]
  const numbers = await numbersAmong(tx, reader.models, model, names, reader.at)
  const found = await recordsOnceCalled(targets, numbers)
  const keys = await toldKeys(
    tx,
    reader,
    seen,
    found.map(({ key }) => key),
  )
  const shown = keys.map((key, n) => [toldName(key), found[n]?.id ?? ''] as const)
  const bare = found.map(({ id, key }) => [bareName(key), id] as const)
  const called = WAYS.flatMap((way) =>
    [shown, bare].map((all) => ({ way, by: calledBy(all, way) })),
  )
  const bases = new Map(found.map(({ id, bases: all }) => [id, all]))
  const today = keysOf(found)
  return wanted.map(({ name, on }) => {
    const fits = (id: string): boolean =>
      on === null || on.some((ground) => bases.get(id)?.includes(ground) === true)
    const [ids] = called
      .map(({ way, by }) => new Set([...(by.get(way(name)) ?? [])].filter(fits)))
      .filter(({ size }) => size > 0)
    return ids?.size === 1 ? withKey({ ...theOne(ids), old: true }, today) : MISSING
  })
}

/** The names to look for: each text, and with the name of what it may stand on before it. */
function looked(
  { narrowed, reader: { models } }: Targets,
  wanted: readonly Wanted[],
  grounds: ReadonlyMap<string, string>,
  parties: KeyParties,
): readonly string[] {
  const base = narrowed === null ? undefined : models.types.get(narrowed.base.to)
  const heads = new Map(
    [...grounds].map(([id, key]) => [
      id,
      [shownKey(base, key, parties) ?? '', bareName(key)].map((name) => looseName(lookedFor(name))),
    ]),
  )
  const names = wanted.flatMap(({ name, on }) => {
    const text = looseName(name)
    return [text, ...(on ?? []).flatMap((id) => (heads.get(id) ?? []).map((head) => head + text))]
  })
  return [...new Set(names)]
}

/** The row the texts stand in: its type, and what the person reads of it. Whether they write it is asked elsewhere. */
export type RowRead = Pick<Writer, 'model' | 'read'>

/** The record each text names in a link of the row, of those the person sees. */
export async function namedRecords(
  { tx, reader }: Pick<Targets, 'tx' | 'reader'>,
  row: RowRead,
  field: LinkField,
  asked: readonly TextAsked[],
): Promise<readonly NamedRecord[]> {
  const { access, models, at } = reader
  const [seen, model] = [access.reference(field.to), models.types.get(field.to)]
  if (seen === null || model === undefined || model.key.length === 0)
    return asked.map(() => MISSING)
  const narrowed = narrowedBy(models, row.model, field.path)
  const targets = { tx, reader, model, seen, narrowed }
  const rows = asked.map(({ text, with: links = {} }) => ({
    name: lookedFor(text),
    on: narrowed === null ? [] : groundsIn(links, narrowed, row),
  }))
  const grounds = await groundsSeen(targets, [...new Set(rows.flatMap(({ on }) => on))])
  const wanted = rows.map(({ name, on }): Wanted => {
    return { name, on: on.length === 0 ? null : on.filter((id) => grounds.has(id)) }
  })
  const groundParties = await partiesOf(targets, grounds.values())
  const names = looked(targets, wanted, grounds, groundParties)
  const found = await recordsCalled(targets, await numbersAmong(tx, models, model, names, at))
  const parties = await partiesOf(
    targets,
    found.map(({ key }) => key),
  )
  const find = finder(targets, found, grounds, parties)
  const keys = keysOf(found)
  const today = wanted.map((one) => {
    const named = find(one)
    return named === null ? null : withKey(named, keys)
  })
  const open = wanted.filter((_one, n) => today[n] === null)
  const before = new Map((await onceCalled(targets, open)).map((one, n) => [open[n], one]))
  return wanted.map((one, n) => today[n] ?? before.get(one) ?? MISSING)
}

/** The same with the names of today in the place of the stored keys. */
export async function labelled(
  { tx, reader }: Pick<Targets, 'tx' | 'reader'>,
  type: string,
  named: readonly NamedRecord[],
): Promise<readonly Resolved[]> {
  const model = reader.models.types.get(type)
  const inKeys = named.flatMap((one) => ('id' in one ? partiesInKey(one.key) : []))
  const parties = await partiesBy(tx, 'key', inKeys, reader.at)
  return named.map((one) => {
    if (!('id' in one)) return one
    const { key, ...rest } = one
    return { ...rest, label: shownKey(model, key, parties) ?? '' }
  })
}

/** What each text is in the field of a cell: a record, a company or a person. */
export async function resolveTexts(
  tx: ScopedDb,
  reader: RecordReader,
  grant: RecordGrant<'read'>,
  { field: path, resolve }: ResolveRequest,
): Promise<ResolvedTexts | OptionsRefused> {
  const written = writtenField(reader, grant, path)
  if (!written.ok) return written
  const { field } = written
  const place: Place = { tx, reader, asks: { field: path, limit: Number.MAX_SAFE_INTEGER } }
  switch (field.type) {
    case 'link': {
      const named = await namedRecords(place, written.writer, field, resolve)
      return { ok: true, resolved: await labelled(place, field.to, named) }
    }
    case 'party':
      return { ok: true, resolved: byName((await partyOptions(place, [])).options, resolve) }
    case 'user': {
      const { options } = await personOptions(place, grant.type, field)
      return { ok: true, resolved: byName(options, resolve) }
    }
    default:
      return { ok: false, code: 'not_filterable', path }
  }
}
