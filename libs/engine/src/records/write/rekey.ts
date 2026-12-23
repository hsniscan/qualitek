/**
 * Which key each record of a write has when it is done, and who has to go because of it (decision 0019 §3). A record
 * whose key goes through one that is renamed gets another key in the same write; when it cannot have it, the one that
 * was renamed is refused. Whoever goes gives its number and its key free for the next one and leaves those that hang on
 * it as they were, so everything is worked out again until nobody goes. The database is asked once for each key.
 */
import type { JsonValue } from '@qualitek/definition'
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordModel } from '../model/types.ts'
import type { Keyed as Dependent } from './chain.ts'
import { buildKeys, giveNumbers, keyHolders, matchOf } from './keys.ts'
import type { BuiltKeys, Holder, KeyedRow, Numbers, TypedKey } from './keys.ts'
import type { Counters } from './locks.ts'
import { RowRefused } from './refused.ts'
import type { Around, Kept } from './rules.ts'
import { keepRules } from './rules.ts'
import { wrongAt } from './settle-rows.ts'
import { ownValue, singleLink, valueOf } from './settled-row.ts'
import type { AcceptedRow, NewRecord, SettledRow } from './settled-row.ts'
import type { RecordWriter } from './writer.ts'

/** A record that stands and gets another key. */
export interface Rekeyed extends TypedKey {
  readonly id: string
  readonly oldKey: string
}

export interface KeysAsked {
  readonly writer: RecordWriter
  readonly around: Around
  /** What hangs on the records that are renamed, as it stands. */
  readonly chain: readonly Dependent[]
  readonly counters: Counters
  /** The key each record that stands has now. */
  readonly keyNow: ReadonlyMap<string, string>
  /** The changes that give their record another key, or may. */
  readonly renamed: ReadonlySet<string>
  /** New records that were refused before: nothing is linked to them. */
  readonly lost: ReadonlySet<string>
}

export interface Keyed extends Kept {
  readonly created: readonly NewRecord[]
  readonly counters: Counters
  /** Of the request and of those that hang on it; not the ones that come back from the bin. */
  readonly rekeyed: readonly Rekeyed[]
  /** Of the ones that come back: the key each has then. */
  readonly restored: ReadonlyMap<string, string>
  /** Those whose key somebody else in the write gets: they have to give it up before. */
  readonly parked: readonly string[]
}

const isNew = (row: AcceptedRow): row is SettledRow => row.op === 'create'

/** What the key of an going row is made of; null: it goes, or nothing touches its key. */
function keyedRow(
  row: AcceptedRow,
  numbers: Numbers,
  { chainOf, isTouched }: { chainOf: (id: string) => Dependent | undefined; isTouched: boolean },
): KeyedRow | null {
  const { id, model } = row
  if (row.op === 'delete') return null
  if (row.op === 'create') {
    const own = { write: row.write, numbers: numbers.get(id) ?? {} }
    return {
      ...{ id, model, value: (field) => valueOf(own, field) },
      target: (field) => singleLink(row, field),
    }
  }
  if (row.op === 'restore')
    return {
      ...{ id, model, value: (field) => ownValue(row.now.data, field) },
      target: (field) => singleLink(row, field),
    }
  const hanging = chainOf(id)
  if (!isTouched && hanging === undefined) return null
  const read = row.now.links !== null
  return {
    ...{ id, model, value: (field): JsonValue | null => ownValue(row.after, field) },
    target: (field) => (read ? singleLink(row, field) : linkOf(hanging, field)),
  }
}

const linkOf = (row: Dependent | undefined, field: string): string | null =>
  row?.links.find((link) => link.field === field)?.target ?? null

interface Round {
  readonly rows: readonly KeyedRow[]
  /** Those that hang on a renamed one, of the request and others. */
  readonly hanging: ReadonlySet<string>
  readonly numbers: Numbers
  readonly next: Counters
}

/** Whether a record hangs on a renamed one that is still to be written; what does not keeps its key. */
function hangingOn(
  chain: readonly Dependent[],
  isRoot: (id: string) => boolean,
): ReadonlySet<string> {
  const byId = new Map(chain.map((row) => [row.id, row]))
  const known = new Map<string, boolean>()
  const hangs = (id: string): boolean => {
    const before = known.get(id)
    if (before !== undefined) return before
    known.set(id, false)
    const does = (byId.get(id)?.links ?? []).some(({ target }) => isRoot(target) || hangs(target))
    known.set(id, does)
    return does
  }
  return new Set(chain.map(({ id }) => id).filter(hangs))
}

function roundOf(all: readonly AcceptedRow[], asked: KeysAsked): Round {
  const { writer, chain, counters, renamed } = asked
  const { numbers, next } = giveNumbers(all.filter(isNew), counters)
  const own = new Set(all.map(({ id }) => id))
  const hangs = hangingOn(chain, (id) => own.has(id) && renamed.has(id))
  const hanging = new Map(chain.filter(({ id }) => hangs.has(id)).map((row) => [row.id, row]))
  const others = [...hanging.values()].flatMap((row): KeyedRow[] => {
    const model = writer.models.types.get(row.type)
    if (model === undefined || own.has(row.id)) return []
    const value = (field: string): JsonValue | null => ownValue(row.data, field)
    return [{ id: row.id, model, value, target: (field) => linkOf(row, field) }]
  })
  const chainOf = (id: string): Dependent | undefined => hanging.get(id)
  const named = all.flatMap(
    (row) => keyedRow(row, numbers, { chainOf, isTouched: renamed.has(row.id) }) ?? [],
  )
  return { rows: [...named, ...others], hanging: hangs, numbers, next }
}

const keyPaths = ({ key }: RecordModel): readonly string[] => key.map(({ field }) => field)

/** The fields of the key the request writes. */
function namedPaths(row: AcceptedRow): readonly string[] {
  const paths = keyPaths(row.model)
  if (row.op !== 'update') return paths
  const { write } = row
  const changed = paths.filter((p) => Object.hasOwn(write.data, p) || write.links.has(p))
  return changed.length === 0 ? paths : changed
}

const seesAll = (): boolean => true
const seesOf = (row: AcceptedRow): ((path: string) => boolean) =>
  'sees' in row ? row.sees : seesAll

function keyTaken(row: AcceptedRow, takenBy: string | null): RowRefused {
  const sees = seesOf(row)
  const fields = namedPaths(row)
    .filter(sees)
    .map((path) => ({ path, code: 'duplicate' as const }))
  return new RowRefused(row.id, { code: 'key_taken', fields, takenBy })
}

/** The renamed records of the request a record hangs on. */
function rootsOf(
  id: string,
  byId: ReadonlyMap<string, KeyedRow>,
  isRoot: (id: string) => boolean,
): readonly string[] {
  const roots = new Set<string>()
  const met = new Set<string>()
  const walk = (one: string): void => {
    if (met.has(one)) return
    met.add(one)
    const row = byId.get(one)
    for (const { field, as } of row?.model.key ?? []) {
      const to = as === 'link' ? row?.target(field) : null
      if (to === null || to === undefined) continue
      if (isRoot(to)) roots.add(to)
      walk(to)
    }
  }
  walk(id)
  return [...roots]
}

interface Judged {
  readonly round: Round
  readonly keys: BuiltKeys
  readonly holders: ReadonlyMap<string, Holder>
  readonly going: ReadonlyMap<string, AcceptedRow>
}

/** Refuses a record for its own key, or the renamed ones it hangs on when nobody named its key. */
function refuser(
  { round, going }: Judged,
  { renamed }: KeysAsked,
): { readonly out: ReadonlyMap<string, RowRefused>; readonly refuse: Refuse } {
  const byId = new Map(round.rows.map((row) => [row.id, row]))
  const out = new Map<string, RowRefused>()
  const refuse: Refuse = (id, own, code) => {
    const row = going.get(id)
    if (row !== undefined && (row.op !== 'update' || renamed.has(id))) {
      out.set(id, own(row))
      return
    }
    for (const root of rootsOf(id, byId, (one) => going.has(one) && renamed.has(one))) {
      const at = going.get(root)
      if (at === undefined) continue
      const [path = ''] = namedPaths(at)
      // of what hangs on it nothing is said, neither that it is there nor who has its key
      out.set(
        root,
        code === 'key_taken' ? keyTaken(at, null) : wrongAt(root, [path], code, seesOf(at)),
      )
    }
  }
  return { out, refuse }
}

type Refuse = (
  id: string,
  own: (row: AcceptedRow) => RowRefused,
  code: 'key_taken' | 'key_too_long' | 'key_empty',
) => void

/**
 * The key a record keeps when its change is refused, as it is compared; null: it is new or comes from the bin. Null as
 * well when it hangs on another record that is renamed: whether that one goes too is only known in the next round. In a
 * request about one type there is none like that.
 */
function matchKept(id: string, { round, going }: Judged, { keyNow }: KeysAsked): string | null {
  const [row, now] = [going.get(id), keyNow.get(id)]
  if (row?.op !== 'update' || now === undefined || round.hanging.has(id)) return null
  return matchOf(row.model.id, now)
}

/** Whose key cannot be: each record by itself, and the renamed ones for what hangs on them. */
function refusedFor(judged: Judged, asked: KeysAsked): readonly RowRefused[] {
  const { round, keys, holders, going } = judged
  const matches = new Map(
    round.rows.flatMap(({ id, model }) => {
      const built = keys.get(id)
      return built === undefined || 'code' in built ? [] : [[id, matchOf(model.id, built.key)]]
    }),
  )
  const named = new Set(round.rows.map(({ id }) => id))
  /** Whether the record still has the key when the write is done. */
  const keeps = (id: string, match: string): boolean =>
    going.get(id)?.op !== 'delete' && (!named.has(id) || matches.get(id) === match)
  const first = new Map<string, string>()
  /** Who has the key; undefined: nobody. Null: somebody the person does not see. */
  const takenBy = (id: string, match: string): string | null | undefined => {
    const holder = holders.get(match)
    if (holder !== undefined && holder.id !== id && keeps(holder.id, match))
      return holder.isSeen ? holder.id : null
    const before = first.get(match)
    if (before === undefined) return undefined
    return going.has(before) ? before : null
  }
  const { out, refuse } = refuser(judged, asked)
  for (const { id, model } of round.rows) {
    const built = keys.get(id)
    if (built === undefined) throw new Error('records: a record without a key')
    if ('code' in built) {
      const [path = ''] = keyPaths(model)
      refuse(id, (row) => wrongAt(id, [path], built.code, seesOf(row)), built.code)
      continue
    }
    // whoever keeps the key is found by the others
    if (going.get(id)?.op !== 'restore' && asked.keyNow.get(id) === built.key) continue
    const match = matchOf(model.id, built.key)
    const by = takenBy(id, match)
    if (by === undefined) first.set(match, id)
    else refuse(id, (row) => keyTaken(row, by), 'key_taken')
  }
  // whoever goes keeps its key, and so another one may not have it: a column of numbers that move up by one and end at
  // one that is taken goes like that from its end to its beginning
  for (const [id] of out) {
    const match = matchKept(id, judged, asked)
    const claims = match === null ? undefined : first.get(match)
    if (match === null || claims === id) continue
    first.set(match, id)
    if (claims !== undefined && !out.has(claims))
      refuse(claims, (row) => keyTaken(row, id), 'key_taken')
  }
  return [...out.values()]
}

/** Those that change or give a key, once nobody goes any more. */
function settledKeys(
  { round, keys, going }: Judged,
  { keyNow }: KeysAsked,
): Omit<Keyed, keyof Kept> {
  const keyed = round.rows.flatMap(({ id, model }) => {
    const built = keys.get(id)
    return built === undefined || 'code' in built ? [] : [{ id, type: model.id, key: built.key }]
  })
  const rekeyed = keyed.flatMap(({ id, type, key }): Rekeyed[] => {
    const oldKey = keyNow.get(id)
    const op = going.get(id)?.op
    if (op === 'create' || op === 'restore' || oldKey === undefined || oldKey === key) return []
    return [{ id, type, key, oldKey }]
  })
  const wanted = new Map(keyed.map(({ id, type, key }) => [matchOf(type, key), id]))
  const byId = new Map(keyed.map((one) => [one.id, one.key]))
  return {
    created: [...going.values()].filter(isNew).map((row) => ({
      ...{ ...row, numbers: round.numbers.get(row.id) ?? {} },
      key: byId.get(row.id) ?? row.id,
    })),
    counters: round.next,
    rekeyed,
    restored: new Map(
      keyed.flatMap(({ id, key }) => (going.get(id)?.op === 'restore' ? [[id, key]] : [])),
    ),
    parked: rekeyed
      .filter(({ id, type, oldKey }) => (wanted.get(matchOf(type, oldKey)) ?? id) !== id)
      .map(({ id }) => id),
  }
}

/** The rules between the records and the keys, one after the other, until nobody goes. */
export async function withKeys(
  tx: ScopedDb,
  all: readonly AcceptedRow[],
  asked: KeysAsked,
): Promise<Keyed> {
  const { writer, around, keyNow } = asked
  const known = {
    models: writer.models,
    parties: around.facts.parties,
    keyOf: (id: string) => keyNow.get(id) ?? around.facts.records.get(id)?.key ?? null,
  }
  const holders = new Map<string, Holder>()
  const looked = new Set<string>()
  const news = new Set(all.filter(isNew).map(({ id }) => id))
  const refused: RowRefused[] = []
  let since: readonly string[] | null = null
  for (let rows = all; ;) {
    // of the ones that went since, the new ones cannot be linked to
    const wentBefore = refused.map(({ id }) => id).filter((id) => news.has(id))
    const lost = new Set([...asked.lost, ...wentBefore])
    const kept = keepRules(rows, { writer, around, lost, since })
    const round = roundOf(kept.rows, asked)
    const keys = buildKeys(round.rows, known)
    const going = new Map(kept.rows.map((row) => [row.id, row]))
    // the key of a record in the bin was free for anybody
    const hasAlready = (id: string, key: string): boolean =>
      going.get(id)?.op !== 'restore' && keyNow.get(id) === key
    const unasked = round.rows.flatMap(({ id, model }): TypedKey[] => {
      const built = keys.get(id)
      if (built === undefined || 'code' in built || hasAlready(id, built.key)) return []
      return looked.has(matchOf(model.id, built.key)) ? [] : [{ type: model.id, key: built.key }]
    })
    for (const [match, holder] of await keyHolders(tx, writer, unasked)) holders.set(match, holder)
    for (const { type, key } of unasked) looked.add(matchOf(type, key))
    const judged = { round, keys, holders, going }
    const gone = refusedFor(judged, asked)
    refused.push(...kept.refused, ...gone)
    if (gone.length === 0) return { rows: kept.rows, refused, ...settledKeys(judged, asked) }
    const out = new Set(gone.map(({ id }) => id))
    since = [...out]
    rows = kept.rows.filter(({ id }) => !out.has(id))
  }
}
