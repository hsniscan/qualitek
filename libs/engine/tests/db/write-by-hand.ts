/**
 * What a request comes to by the words of decision 0019 §3 and §4, worked out on lists in memory: a second time and
 * without the code of the writer. Boxes, the parts that stand in them, and the things made of both.
 */
import { randomUUID } from 'node:crypto'
import type { RequestRow } from '../../src/records/write/index.ts'

export type Kind = 'box' | 'part' | 'thing'

export interface HandRecord {
  readonly id: string
  readonly kind: Kind
  /** Its own part of the key. */
  readonly name: string
  /** Of a box and of a thing: whose it is. */
  readonly party: string | null
  readonly weight: number | null
  readonly box: string | null
  readonly part: string | null
  /** The people a thing is linked to, with the number of each link. */
  readonly friends: readonly Friend[]
  readonly key: string
  readonly version: number
  readonly deleted: boolean
}
interface Friend {
  readonly to: string
  readonly position: number
}

export interface HandWorld {
  readonly records: ReadonlyMap<string, HandRecord>
  /** Person -> whose; they never change. */
  readonly people: ReadonlyMap<string, string>
}

/** Who asks: `us` for somebody who sees and writes the records of one company only; null: everything. */
export interface HandWriter {
  readonly us: string | null
}

export const FIELD_OF_NAME = { box: 'box_no', part: 'part_no', thing: 'mark' } as const
const PARTY_OF = { box: 'holder', part: null, thing: 'maker' } as const
type Values = Readonly<Record<string, unknown>>

export interface Judged {
  /** The record -> why it is not written, as 'code' or 'code path,path'. */
  readonly refused: ReadonlyMap<string, string>
  readonly unchanged: readonly string[]
  readonly world: HandWorld
}

const fold = (key: string): string => key.toLowerCase()

function sees(world: HandWorld, { us }: HandWriter, id: string, isDeleted = false): boolean {
  const employer = world.people.get(id)
  if (employer !== undefined) return us === null || employer === us
  const r = world.records.get(id)
  if (r === undefined || r.deleted !== isDeleted) return false
  return us === null || (r.kind !== 'part' && r.party === us)
}

const idIn = (value: unknown): string | null =>
  value === null || value === undefined ? null : (value as { id: string }).id

/** `{ replace }`: those that are not seen keep their numbers, the others take the free ones from 0 on. */
function replaced(
  world: HandWorld,
  who: HandWriter,
  now: readonly Friend[],
  to: string[],
): Friend[] {
  const hidden = now.filter((f) => !sees(world, who, f.to))
  const taken = new Set(hidden.map(({ position }) => position))
  const out = [...hidden]
  let n = 0
  for (const id of to) {
    while (taken.has(n)) n += 1
    taken.add(n)
    out.push({ to: id, position: n })
  }
  return out.sort((a, b) => a.position - b.position)
}

/** The record with the values of a request on it. */
function withValues(world: HandWorld, who: HandWriter, r: HandRecord, values: Values): HandRecord {
  const has = (name: string): boolean => Object.hasOwn(values, name)
  const party = PARTY_OF[r.kind]
  const name = FIELD_OF_NAME[r.kind]
  const friends = values['friends'] as { replace: { id: string }[] } | undefined
  return {
    ...r,
    ...(has(name) ? { name: values[name] as string } : {}),
    ...(party !== null && has(party) ? { party: values[party] as string | null } : {}),
    ...(has('weight') ? { weight: values['weight'] as number | null } : {}),
    ...(has('box') ? { box: idIn(values['box']) } : {}),
    ...(has('part') ? { part: idIn(values['part']) } : {}),
    ...(friends === undefined
      ? {}
      : {
          friends: replaced(
            world,
            who,
            r.friends,
            friends.replace.map(({ id }) => id),
          ),
        }),
  }
}

const same = (a: HandRecord, b: HandRecord): boolean => JSON.stringify(a) === JSON.stringify(b)

/** A row that may be written as far as it is looked at alone, and the record it makes. */
interface Taken {
  readonly row: RequestRow
  readonly after: HandRecord
  /** Whether the request gives the record another place or name. */
  readonly isRenamed: boolean
}

const live = (world: HandWorld, id: string | null): HandRecord | undefined => {
  const r = id === null ? undefined : world.records.get(id)
  return r?.deleted === false ? r : undefined
}

function one(
  world: HandWorld,
  who: HandWriter,
  row: RequestRow,
  { opens, deletes }: { opens: ReadonlyMap<string, string>; deletes: ReadonlySet<string> },
): Taken | string {
  const kind = row.type as Kind
  if (who.us !== null && kind === 'part') return 'not_found'
  const r = world.records.get(row.id)
  const isNew = row.op === undefined || row.op === 'create'
  if (!isNew && row.op !== 'restore') {
    if (r === undefined || r.kind !== kind) return 'not_found'
    if (r.deleted) return sees(world, who, row.id, true) ? 'record_deleted' : 'not_found'
    if (!sees(world, who, row.id)) return 'not_found'
    if ('version' in row && row.version !== r.version) return 'version_conflict'
  }
  if (row.op === 'delete')
    return { row, after: { ...(r as HandRecord), deleted: true }, isRenamed: false }
  if (row.op === 'restore') {
    if (r === undefined || r.kind !== kind) return 'not_found'
    if (!r.deleted) return sees(world, who, row.id) ? 'not_deleted' : 'not_found'
    if (!sees(world, who, row.id, true)) return 'not_found'
    const isGone = (id: string | null): boolean =>
      id !== null && (live(world, id) === undefined || deletes.has(id))
    if (isGone(r.box) || isGone(r.part)) return 'target_deleted'
    return { row, after: { ...r, deleted: false }, isRenamed: true }
  }
  const values = (row.op === 'update' ? row.changes : row.values) as Values
  const party = PARTY_OF[kind]
  const names = party !== null && Object.hasOwn(values, party)
  // a narrow role gives no record away, and opens its own only
  if (names && who.us !== null) {
    // given to somebody else nothing of the record is theirs to write any more
    if (row.op === 'update')
      return `field_read_only ${(values[party] === who.us ? [party] : Object.keys(values).sort()).join(',')}`
    if (values[party] !== who.us) return `party_not_allowed ${party}`
  }
  const blank: HandRecord = {
    ...{
      id: row.id,
      kind,
      name: '',
      party: party === null ? null : who.us,
      weight: null,
      box: null,
    },
    ...{ part: null, friends: [], key: '', version: 0, deleted: false },
  }
  const now = row.op === 'update' ? (r as HandRecord) : blank
  const wrong = (['box', 'part'] as const).filter((field) => {
    const id = idIn(values[field])
    if (id === null) return false
    if (deletes.has(id)) return true
    const there = world.records.get(id)
    if (there === undefined) return opens.get(id) !== field || (who.us !== null && field === 'part')
    return there.kind !== field || !sees(world, who, id)
  })
  const friends = (values['friends'] as { replace: { id: string }[] } | undefined)?.replace ?? []
  const after = withValues(world, who, now, values)
  if (friends.some(({ id }) => !sees(world, who, id))) wrong.push('friends' as 'box')
  else if (Object.hasOwn(values, 'friends') && after.friends.length > 3)
    wrong.push('friends' as 'box')
  if (wrong.length > 0) return `validation_failed ${wrong.sort().join(',')}`
  const isRenamed = now.name !== after.name || now.box !== after.box || now.part !== after.part
  return { row, after, isRenamed }
}

type After = ReadonlyMap<string, HandRecord>

function keyIn(after: After, r: HandRecord): string {
  const box = r.box === null ? '' : (after.get(r.box)?.key ?? '')
  if (r.kind === 'box') return r.name
  if (r.kind === 'part') return `${box}|${r.name}`
  const part = r.part === null ? '|' : (after.get(r.part)?.key ?? '|')
  // the box is not written twice: a part of the same box begins with it
  const own = part.startsWith(`${box}|`) && part !== '|' ? part.slice(box.length + 1) : part
  return r.part === null ? `${box}||${r.name}` : `${box}|${own}|${r.name}`
}

/** Everything as it stands when these are written, each with the key it has then. */
function written(world: HandWorld, taken: readonly Taken[]): After {
  const after = new Map(world.records)
  for (const { after: r } of taken) after.set(r.id, r)
  for (const kind of ['box', 'part', 'thing'] as const)
    for (const r of after.values())
      if (r.kind === kind && !r.deleted) after.set(r.id, { ...r, key: keyIn(after, r) })
  return after
}

/** Records that point to another one, by it. */
const pointsTo = (r: HandRecord, id: string): boolean => r.box === id || r.part === id

function brokenRules(
  world: HandWorld,
  taken: readonly Taken[],
  lost: ReadonlySet<string>,
): ReadonlyMap<string, string> {
  const after = written(world, taken)
  const goes = new Set(taken.filter(({ row }) => row.op === 'delete').map(({ row }) => row.id))
  const out = new Map<string, string>()
  for (const { row, after: r } of taken) {
    const before = world.records.get(r.id)
    if (row.op === 'delete') {
      const isLinked = [...world.records.values()].some(
        (o) => !o.deleted && pointsTo(o, r.id) && !goes.has(o.id),
      )
      if (isLinked) out.set(r.id, 'record_linked')
      continue
    }
    const isUpdate = row.op === 'update'
    const gone = (['box', 'part'] as const).filter((f) => r[f] !== null && lost.has(r[f]))
    if (gone.length > 0) {
      out.set(r.id, `validation_failed ${gone.join(',')}`)
      continue
    }
    if (r.kind === 'thing' && r.box !== null && r.part !== null) {
      const ground = after.get(r.part)?.box ?? null
      const touches = !isUpdate || before?.box !== r.box || before.part !== r.part
      if (touches && ground !== null && ground !== r.box)
        out.set(r.id, 'validation_failed box,part')
    }
    if (r.kind === 'part' && isUpdate && r.box !== null && before?.box !== r.box) {
      const isLeft = [...after.values()].some(
        (o) =>
          !o.deleted &&
          o.part === r.id &&
          live(world, o.id)?.part === r.id &&
          o.box !== null &&
          o.box !== r.box,
      )
      if (isLeft) out.set(r.id, 'validation_failed box')
    }
  }
  return out
}

/** Whose key cannot be, one after the other in the order of the request. */
function takenKeys(world: HandWorld, taken: readonly Taken[]): ReadonlyMap<string, string> {
  const after = written(world, taken)
  const rows = new Map(taken.map((t) => [t.after.id, t]))
  const isOwn = (id: string): boolean => {
    const t = rows.get(id)
    return t !== undefined && (t.row.op !== 'update' || t.isRenamed)
  }
  const rootsOf = (r: HandRecord): readonly string[] =>
    [r.box, r.part].flatMap((id) => {
      if (id === null) return []
      const to = after.get(id)
      const isRoot = rows.get(id)?.row.op === 'update' && rows.get(id)?.isRenamed === true
      return [...(isRoot ? [id] : []), ...(to === undefined ? [] : rootsOf(to))]
    })
  const isKept = (r: HandRecord): boolean => {
    const before = world.records.get(r.id)
    return before?.deleted === false && before.key === r.key
  }
  const all = [...after.values()].filter(({ deleted }) => !deleted)
  const nameOf = (r: HandRecord): string => `${r.kind} ${fold(r.key)}`
  const has = new Map<string, string>()
  for (const r of all) if (isKept(r)) has.set(nameOf(r), r.id)
  // an old name in other letters is still the record's own
  for (const r of all) {
    const before = world.records.get(r.id)
    if (!isKept(r) && before?.deleted === false && fold(before.key) === fold(r.key))
      has.set(nameOf(r), r.id)
  }
  const order = new Map(taken.map(({ after: r }, i) => [r.id, i]))
  const moved = all
    .filter((r) => !isKept(r))
    .sort((a, b) => {
      const [x, y] = [order.get(a.id) ?? Infinity, order.get(b.id) ?? Infinity]
      return x === y ? (a.id < b.id ? -1 : 1) : x < y ? -1 : 1
    })
  const out = new Map<string, string>()
  for (const r of moved) {
    const other = has.get(nameOf(r))
    if (other === undefined || other === r.id) has.set(nameOf(r), r.id)
    else for (const id of isOwn(r.id) ? [r.id] : rootsOf(r)) out.set(id, 'key_taken')
  }
  // whoever is refused keeps its old number, which another one may have been given; not of what hangs on others
  for (const id of out.keys()) {
    const [t, before] = [rows.get(id), world.records.get(id)]
    if (t?.row.op !== 'update' || before === undefined || rootsOf(t.after).length > 0) continue
    const name = `${before.kind} ${fold(before.key)}`
    const taker = has.get(name)
    has.set(name, id)
    const given = taker === undefined ? undefined : after.get(taker)
    if (given === undefined || given.id === id || out.has(given.id)) continue
    for (const one of isOwn(given.id) ? [given.id] : rootsOf(given)) out.set(one, 'key_taken')
  }
  return out
}

export function judge(world: HandWorld, who: HandWriter, rows: readonly RequestRow[]): Judged {
  const kinds = rows.filter(({ op }) => op === undefined || op === 'create')
  const none = { opens: new Map<string, string>(), deletes: new Set<string>() }
  const alone = rows.map((row) => one(world, who, row, none))
  // of those that are deleted, the ones that may be; of those that are opened, all that are right by themselves
  const deletes = new Set(
    rows
      .filter((row, i) => row.op === 'delete' && typeof alone[i] !== 'string')
      .map(({ id }) => id),
  )
  const opens = new Map(
    kinds
      .filter(({ type }) => who.us === null || type !== 'part')
      .filter((row) => {
        const found = alone[rows.indexOf(row)]
        return typeof found !== 'string' || !found.startsWith('party_not_allowed')
      })
      .map(({ id, type }) => [id, type]),
  )
  const looked = rows.map((row) => one(world, who, row, { opens, deletes }))
  const refused = new Map<string, string>()
  rows.forEach(({ id }, i) => {
    const found = looked[i]
    if (typeof found === 'string') refused.set(id, found)
  })
  let taken = looked.filter((found) => typeof found !== 'string')
  const drop = (gone: ReadonlyMap<string, string>): void => {
    for (const [id, why] of gone) refused.set(id, why)
    taken = taken.filter(({ after }) => !gone.has(after.id))
  }
  for (let gone = 1; gone > 0;) {
    for (let more = 1; more > 0;) {
      const lost = new Set(kinds.map(({ id }) => id).filter((id) => refused.has(id)))
      const broken = brokenRules(world, taken, lost)
      drop(broken)
      more = broken.size
    }
    const keys = takenKeys(world, taken)
    drop(keys)
    gone = keys.size
  }
  const isSame = ({ row, after }: Taken): boolean =>
    row.op === 'update' && same(after, world.records.get(after.id) as HandRecord)
  const unchanged = taken.filter(isSame).map(({ after }) => after.id)
  const changed = new Set(taken.filter((t) => !isSame(t)).map(({ after }) => after.id))
  const after = [...written(world, taken)].map(([id, r]): [string, HandRecord] => [
    id,
    changed.has(id) ? { ...r, version: r.version + 1 } : r,
  ])
  return { refused, unchanged, world: { ...world, records: new Map(after) } }
}

export const newId = (): string => randomUUID()
