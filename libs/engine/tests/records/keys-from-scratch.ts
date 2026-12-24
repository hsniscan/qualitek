/**
 * The keys of a write as they were worked out before (part 5-4b): everything again from the beginning each time somebody
 * goes. Slow and easy to follow; keys-random.test.ts holds the writer against it. That code as it
 * was, but for `isCareful`: then nobody gives way to one of the same write while others still go.
 */
import type { JsonValue } from '@qualitek/definition'
import { targetsOf } from '../../src/records/model/links.ts'
import type { RecordModel } from '../../src/records/model/types.ts'
import { mismatches } from '../../src/records/write/agree.ts'
import type { SingleLink } from '../../src/records/write/agree.ts'
import type { Keyed as Dependent } from '../../src/records/write/chain.ts'
import { baseOf, singleFields } from '../../src/records/model/ground.ts'
import { giveNumbers, keyFor, matchOf } from '../../src/records/write/keys.ts'
import type {
  BuiltKeys,
  Holder,
  KeyedRow,
  KeysKnown,
  Numbers,
  TypedKey,
} from '../../src/records/write/keys.ts'
import type { Counters } from '../../src/records/write/locks.ts'
import { RowRefused } from '../../src/records/write/refused.ts'
import type { Keyed, KeysAsked, Rekeyed } from '../../src/records/write/rekey.ts'
import type { Around, RulesAsked } from '../../src/records/write/rules.ts'
import { wrongAt } from '../../src/records/write/settle-rows.ts'
import { ownValue, singleLink, valueOf } from '../../src/records/write/settled-row.ts'
import type { AcceptedRow, SettledRow } from '../../src/records/write/settled-row.ts'

/** The key of each record, those first that others go through. */
function buildKeys(rows: readonly KeyedRow[], known: KeysKnown): BuiltKeys {
  const place = new Map(known.models.keyOrder.map((type, i) => [type, i]))
  const placeOf = ({ model }: KeyedRow): number => place.get(model.id) ?? 0
  const built = new Map<string, ReturnType<typeof keyFor>>()
  for (const row of rows.toSorted((a, b) => placeOf(a) - placeOf(b)))
    built.set(row.id, keyFor(row, built, known))
  return built
}

interface Standing {
  readonly writer: KeysAsked['writer']
  readonly around: Around
  readonly byId: ReadonlyMap<string, AcceptedRow>
  /** New records of the request that are not opened after all. */
  readonly lost: ReadonlySet<string>
}

const newTargets = (row: AcceptedRow): readonly { field: string; target: string }[] => {
  if (row.op === 'update') return row.links.added.map(({ field, to }) => ({ field, target: to }))
  if (row.op !== 'create') return []
  return [...row.write.links].flatMap(([field, change]) =>
    targetsOf(change).map((target) => ({ field, target })),
  )
}

/** The record another one stands on when the write is done. */
const groundOf =
  ({ around, byId }: Standing) =>
  (id: string): string | null => {
    const row = byId.get(id)
    if (row === undefined || row.op === 'delete')
      return around.facts.records.get(id)?.standsOn ?? null
    const base = baseOf(row.model)
    if (base === null) return null
    // the links of a change that names none were not read, and stay as they are
    const isKnown = row.op !== 'update' || row.now.links !== null
    return isKnown ? singleLink(row, base.field) : (around.facts.records.get(id)?.standsOn ?? null)
  }

const linksOf = (row: AcceptedRow): readonly SingleLink[] =>
  singleFields(row.model).flatMap(({ field, to }) => {
    const target = singleLink(row, field)
    return target === null ? [] : [{ field, to, target }]
  })

/** Whether the write puts another link into the field, or takes it away. */
function isChanged(row: AcceptedRow, field: string): boolean {
  if (row.op !== 'update') return true
  const plan = row.links.byField.get(field)
  return plan !== undefined && plan.added.length + plan.ended.length > 0
}

function mismatched(row: AcceptedRow, at: Standing): RowRefused | null {
  if (row.op === 'delete') return null
  const modelOf = (type: string): RecordModel | undefined => at.writer.models.types.get(type)
  const errors = mismatches({
    ...{ links: linksOf(row), modelOf, standsOn: groundOf(at) },
    isChanged: (field) => isChanged(row, field),
  })
  if (errors.length === 0) return null
  return wrongAt(
    row.id,
    errors.map(({ path }) => path),
    'link_mismatch',
    seesOf(row),
  )
}

/** Whether a record that points to this one would be left on the old ground (karar 0024 §7, 5). */
function leavesBehind(row: AcceptedRow, at: Standing): RowRefused | null {
  const base = baseOf(row.model)
  if (row.op !== 'update' || base === null || !isChanged(row, base.field)) return null
  const ground = singleLink(row, base.field)
  if (ground === null) return null
  const stays = (at.around.beside.get(row.id) ?? []).some(({ id, field, beside }) => {
    const own = at.byId.get(id)
    if (own?.op === 'delete') return false
    if (own?.op !== 'update' || own.now.links === null)
      return beside.length > 0 && !beside.includes(ground)
    if (singleLink(own, field) !== row.id) return false
    const others = linksOf(own).filter((link) => link.to === base.to && link.field !== field)
    return others.length > 0 && !others.some(({ target }) => target === ground)
  })
  // the person named the field; of the record that is in the way nothing is said
  return stays ? wrongAt(row.id, [base.field], 'link_mismatch', seesOf(row)) : null
}

function linked(row: AcceptedRow, { around, byId }: Standing): RowRefused | null {
  if (row.op !== 'delete') return null
  const linkers = around.linkers.get(row.id)
  const stays = linkers?.among.some((id) => byId.get(id)?.op !== 'delete') === true
  return linkers?.others === true || stays
    ? new RowRefused(row.id, { code: 'record_linked' })
    : null
}

function lostLinks(row: AcceptedRow, { lost }: Standing): RowRefused | null {
  const paths = newTargets(row).flatMap(({ field, target }) => (lost.has(target) ? [field] : []))
  return paths.length === 0
    ? null
    : wrongAt(row.id, [...new Set(paths)], 'link_not_found', seesOf(row))
}

interface Kept {
  readonly rows: readonly AcceptedRow[]
  readonly refused: readonly RowRefused[]
}

/** The records whose going changes what is said of the row. */
function hangsOn(row: AcceptedRow, { linkers, beside }: Around): readonly string[] {
  if (row.op === 'delete') return linkers.get(row.id)?.among ?? []
  return [
    ...newTargets(row).map(({ target }) => target),
    ...linksOf(row).map(({ target }) => target),
    ...(beside.get(row.id) ?? []).map(({ id }) => id),
  ]
}

/** Row -> those that are asked again when it goes. */
function whoHangsOn(
  rows: readonly AcceptedRow[],
  around: Around,
): (ids: Iterable<string>) => readonly AcceptedRow[] {
  const byId = new Map<string, AcceptedRow[]>()
  for (const row of rows)
    for (const id of hangsOn(row, around)) {
      const there = byId.get(id)
      if (there === undefined) byId.set(id, [row])
      else there.push(row)
    }
  return (ids) => [...new Set([...ids].flatMap((id) => byId.get(id) ?? []))]
}

/** Each time only those are asked again that hang on one that went: a thousand may go one after the other. */
function keepRules(
  all: readonly AcceptedRow[],
  { writer, around, lost, since }: RulesAsked & { readonly since: Iterable<string> | null },
): Kept {
  const refused: RowRefused[] = []
  const byId = new Map(all.map((row) => [row.id, row]))
  const at = { writer, around, byId, lost: new Set(lost) }
  const hangingOn = whoHangsOn(all, around)
  for (let asked = since === null ? all : hangingOn(since); ;) {
    const out = asked.flatMap((row) =>
      byId.has(row.id)
        ? (lostLinks(row, at) ??
          mismatched(row, at) ??
          leavesBehind(row, at) ??
          linked(row, at) ??
          [])
        : [],
    )
    if (out.length === 0) return { rows: [...byId.values()], refused }
    refused.push(...out)
    for (const { id } of out) {
      if (byId.get(id)?.op === 'create') at.lost.add(id)
      byId.delete(id)
    }
    asked = hangingOn(out.map(({ id }) => id))
  }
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
function refusedFor(
  judged: Judged,
  asked: KeysAsked,
  /** Records that give way to one of the write, which may go itself. */
  hasty: { isCareful: boolean; count: number },
): readonly RowRefused[] {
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
  const beaten: (() => void)[] = []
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
    const holder = holders.get(match)
    const isHeld = holder !== undefined && holder.id !== id && keeps(holder.id, match)
    const isBeaten = by !== undefined && !isHeld
    if (isBeaten) hasty.count += 1
    if (by === undefined) first.set(match, id)
    else if (isBeaten && hasty.isCareful)
      beaten.push(() => {
        refuse(id, (row) => keyTaken(row, by), 'key_taken')
      })
    else refuse(id, (row) => keyTaken(row, by), 'key_taken')
  }
  if (hasty.isCareful) {
    if (out.size === 0) for (const one of beaten) one()
    return [...out.values()]
  }
  // whoever goes keeps its key, and so another one may not have it: a column of numbers that move up by one and end at
  // one that is taken goes like that from its end to its beginning
  for (const [id] of out) {
    const match = matchKept(id, judged, asked)
    const claims = match === null ? undefined : first.get(match)
    if (match === null || claims === id) continue
    first.set(match, id)
    if (claims !== undefined && !out.has(claims)) hasty.count += 1
    if (claims !== undefined && !out.has(claims))
      refuse(claims, (row) => keyTaken(row, id), 'key_taken')
  }
  return [...out.values()]
}

/** Those that change or give a key, once nobody goes any more. */
function settledKeys(
  { round, keys, going }: Judged,
  { keyNow }: KeysAsked,
): Omit<Keyed, 'rows' | 'refused'> {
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
export async function fromScratch(
  all: readonly AcceptedRow[],
  asked: KeysAsked,
  isCareful: boolean,
): Promise<Keyed & { readonly hasty: number; readonly rounds: number }> {
  const hasty = { isCareful, count: 0 }
  let rounds = 0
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
    for (const [match, holder] of await asked.holdersOf(unasked)) holders.set(match, holder)
    for (const { type, key } of unasked) looked.add(matchOf(type, key))
    const judged = { round, keys, holders, going }
    const gone = refusedFor(judged, asked, hasty)
    rounds += 1
    refused.push(...kept.refused, ...gone)
    if (gone.length === 0)
      return { rows: kept.rows, refused, ...settledKeys(judged, asked), hasty: hasty.count, rounds }
    const out = new Set(gone.map(({ id }) => id))
    since = [...out]
    rows = kept.rows.filter(({ id }) => !out.has(id))
  }
}
