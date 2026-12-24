/**
 * Which key each record of a write has when it is done, and who has to go because of it (decision 0019 §3). A record
 * whose key goes through one that is renamed gets another key in the same write; when it cannot have it, the one that
 * was renamed is refused. Whoever goes gives its number and its key free for the next one and leaves those that hang on
 * it as they were, so what hangs on it is asked again until nobody goes. The database is asked once for each key.
 */
import type { Keyed as Dependent } from './chain.ts'
import { breather } from './breath.ts'
import { Claims } from './claims.ts'
import type { Loser, Wanted } from './claims.ts'
import { isNew, KeyBook } from './key-book.ts'
import { giveNumbers, matchOf } from './keys.ts'
import type { Holder, KeyedRow, TypedKey } from './keys.ts'
import type { Counters } from './locks.ts'
import { RowRefused } from './refused.ts'
import { Rules } from './rules.ts'
import type { Around } from './rules.ts'
import { wrongAt } from './settle-rows.ts'
import type { AcceptedRow, NewRecord } from './settled-row.ts'
import type { RecordModel } from '../model/types.ts'
import type { RecordWriter } from './writer.ts'

/** A record that stands and gets another key. */
export interface Rekeyed extends TypedKey {
  readonly id: string
  readonly oldKey: string
}

export interface KeysAsked {
  readonly writer: Pick<RecordWriter, 'models'>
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
  /** The records that have one of the keys, by `matchOf`. */
  readonly holdersOf: (keys: readonly TypedKey[]) => Promise<ReadonlyMap<string, Holder>>
}

export interface Keyed {
  readonly rows: readonly AcceptedRow[]
  readonly refused: readonly RowRefused[]
  readonly created: readonly NewRecord[]
  readonly counters: Counters
  /** Of the request and of those that hang on it; not the ones that come back from the bin. */
  readonly rekeyed: readonly Rekeyed[]
  /** Of the ones that come back: the key each has then. */
  readonly restored: ReadonlyMap<string, string>
  /** Those whose key somebody else in the write gets: they have to give it up before. */
  readonly parked: readonly string[]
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

type KeyCode = 'key_taken' | 'key_too_long' | 'key_empty'

/** A record whose key cannot be. */
interface Failed {
  readonly id: string
  readonly code: KeyCode
  readonly takenBy: string | null
}

const lost = ({ id, takenBy }: Loser): Failed => ({ id, code: 'key_taken', takenBy })

/** Each record refused for its own key, and the renamed ones for what hangs on them. */
function refusedFor(
  failed: readonly Failed[],
  { going, rows }: KeyBook,
  { renamed }: KeysAsked,
): readonly RowRefused[] {
  const out = new Map<string, RowRefused>()
  for (const { id, code, takenBy } of failed) {
    const row = going.get(id)
    if (row !== undefined && (row.op !== 'update' || renamed.has(id))) {
      const [path = ''] = keyPaths(row.model)
      out.set(
        id,
        code === 'key_taken' ? keyTaken(row, takenBy) : wrongAt(id, [path], code, seesOf(row)),
      )
      continue
    }
    for (const root of rootsOf(id, rows, (one) => going.has(one) && renamed.has(one))) {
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
  return [...out.values()]
}

/** Those that change or give a key, once nobody goes any more. */
function settledKeys(
  book: KeyBook,
  { keyNow, counters }: KeysAsked,
): Omit<Keyed, 'rows' | 'refused'> {
  const { going, built } = book
  const { numbers, next } = giveNumbers([...going.values()].filter(isNew), counters)
  const keyed = book.all().flatMap((id) => {
    const [row, own] = [book.rows.get(id), built.get(id)]
    return row === undefined || own === undefined || 'code' in own
      ? []
      : [{ id, type: row.model.id, key: own.key }]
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
      ...{ ...row, numbers: numbers.get(row.id) ?? {} },
      key: byId.get(row.id) ?? row.id,
    })),
    counters: next,
    rekeyed,
    restored: new Map(
      keyed.flatMap(({ id, key }) => (going.get(id)?.op === 'restore' ? [[id, key]] : [])),
    ),
    parked: rekeyed
      .filter(({ id, type, oldKey }) => (wanted.get(matchOf(type, oldKey)) ?? id) !== id)
      .map(({ id }) => id),
  }
}

/** The order in which records get a key: those of the request, then what hangs on them. */
function placesOf(all: readonly AcceptedRow[], chain: readonly Dependent[], book: KeyBook) {
  const own = new Map(all.map(({ id }, i) => [id, i]))
  const hanging = new Map(chain.map(({ id }, i) => [id, all.length + i]))
  return (id: string): number => (book.going.has(id) ? own : hanging).get(id) ?? Infinity
}

/** So many keys are worked out before the others are asked for. */
const PIECE = 200

/**
 * The rules between the records and the keys, one after the other, until nobody goes. A key that is taken in the
 * database is asked before one that two of the request want: whoever gives way to one that goes itself could have had it.
 */
export async function withKeys(all: readonly AcceptedRow[], asked: KeysAsked): Promise<Keyed> {
  const { writer, around, chain, counters, keyNow, renamed, holdersOf } = asked
  const breathe = breather()
  const rules = new Rules(all, asked)
  const refused: RowRefused[] = [...rules.ask()]
  const known = {
    models: writer.models,
    parties: around.facts.parties,
    keyOf: (id: string) => keyNow.get(id) ?? around.facts.records.get(id)?.key ?? null,
  }
  const book = new KeyBook(rules.rows(), { known, chain, counters, renamed })
  const claims = new Claims()
  const placeOf = placesOf(all, chain, book)
  const inOrder = (failed: readonly Failed[]): readonly Failed[] =>
    failed.toSorted((a, b) => placeOf(a.id) - placeOf(b.id))
  const wantedBy = (id: string): Wanted | null => {
    const [row, own] = [book.rows.get(id), book.built.get(id)]
    if (row === undefined || own === undefined || 'code' in own) return null
    // the key of a record in the bin was free for anybody
    const isKept = book.going.get(id)?.op !== 'restore' && keyNow.get(id) === own.key
    return { type: row.model.id, key: own.key, isKept }
  }
  const keeps = (id: string, isSame: boolean): boolean =>
    book.going.get(id)?.op !== 'delete' && (!book.rows.has(id) || isSame)
  const seen = (id: string | null): string | null => (id !== null && book.going.has(id) ? id : null)
  for (let ids = book.all(); ;) {
    const failed: Failed[] = []
    let worked = 0
    for (const id of book.work(ids)) {
      const own = book.built.get(id)
      if (own !== undefined && 'code' in own) failed.push({ id, code: own.code, takenBy: null })
      claims.want(id, wantedBy(id))
      worked += 1
      if (worked % PIECE === 0) await breathe()
    }
    claims.found(await holdersOf(claims.unasked()))
    const held = [...failed, ...claims.held(keeps).map(lost)]
    const first = refusedFor(inOrder(held), book, asked)
    const beaten = (): readonly Failed[] =>
      claims.beaten(placeOf).map(({ id, takenBy }) => lost({ id, takenBy: seen(takenBy) }))
    const gone = first.length > 0 ? first : refusedFor(inOrder(beaten()), book, asked)
    if (gone.length === 0) return { rows: rules.rows(), refused, ...settledKeys(book, asked) }
    const without = rules.drop(gone.map(({ id }) => id))
    refused.push(...gone, ...without)
    ids = book.drop([...gone, ...without].map(({ id }) => id))
    await breathe()
  }
}
