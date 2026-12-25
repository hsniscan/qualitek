/**
 * What becomes of an operation that is undone by the words of decision 0019 §6, worked out on lists in memory: a second
 * time and without the code under test. The world is that of write-by-hand.ts; beside it stands which link is which,
 * since a link that was taken away and put back by somebody is another one.
 */
import { brokenRules, FIELD_OF_NAME, PARTY_OF, takenKeys, written } from './write-by-hand.ts'
import type { Friend, HandRecord, HandWorld, Taken } from './write-by-hand.ts'

/** 'box', 'part', or 'friends <person>' -> the number of that link. */
type Links = Readonly<Record<string, number>>

/** A record and its links, at one moment. */
export interface Snapshot {
  readonly r: HandRecord
  readonly links: Links
}
export type Moment = ReadonlyMap<string, Snapshot>

type Did = 'opened' | 'deleted' | 'restored' | 'changed'
interface Entry {
  readonly id: string
  readonly did: Did
  /** Null: it was not there. */
  readonly before: Snapshot | null
  readonly after: Snapshot
}
export interface HandOperation {
  readonly id: string
  readonly actor: string
  readonly entries: readonly Entry[]
}

let made = 0
const namesOf = (r: HandRecord): readonly string[] => [
  ...(r.box === null ? [] : ['box']),
  ...(r.part === null ? [] : ['part']),
  ...r.friends.map(({ to }) => `friends ${to}`),
]
const targetOf = (r: HandRecord, name: string): string | null =>
  name === 'box' ? r.box : name === 'part' ? r.part : (name.split(' ')[1] ?? null)

/** The moment after a request: a link to the same record as before is the same link. */
export function nextMoment(before: Moment, world: HandWorld): Moment {
  return new Map(
    [...world.records].map(([id, r]) => {
      const old = before.get(id)
      const links = namesOf(r).map((name): [string, number] => {
        const own = old?.links[name]
        if (own !== undefined && old !== undefined && targetOf(old.r, name) === targetOf(r, name))
          return [name, own]
        made += 1
        return [name, made]
      })
      return [id, { r, links: Object.fromEntries(links) }]
    }),
  )
}

export function operationOf(
  id: string,
  actor: string,
  [before, after]: readonly [Moment, Moment],
  records: readonly string[],
): HandOperation {
  const entries = records.flatMap((one): Entry[] => {
    const [old, now] = [before.get(one) ?? null, after.get(one)]
    if (now === undefined) return []
    const did =
      old === null
        ? 'opened'
        : now.r.deleted && !old.r.deleted
          ? 'deleted'
          : old.r.deleted && !now.r.deleted
            ? 'restored'
            : 'changed'
    return [{ id: one, did, before: old, after: now }]
  })
  return { id, actor, entries }
}

export interface HandAsker {
  readonly userId: string
  /** Sees and writes the records of one company only; null: everything. */
  readonly us: string | null
  readonly deletes: boolean
}

export type JudgedUndo =
  | 'no'
  /** Nor this, and it is said why: who does not delete sees what points to it. */
  | 'linked'
  | {
      readonly moment: Moment
      readonly written: readonly string[]
      /** 'id code path,path', sorted. */
      readonly stays: readonly string[]
      /** Records of which nothing is undone for a reason of the whole record, sorted. */
      readonly whole: readonly string[]
    }

const live = (moment: Moment, id: string | null): boolean =>
  id !== null && moment.get(id)?.r.deleted === false

/** Which links differ between two moments of a record. */
const linkNames = ({ before, after }: Entry): readonly string[] =>
  [...new Set([...Object.keys(before?.links ?? {}), ...Object.keys(after.links)])].filter(
    (name) => before?.links[name] !== after.links[name],
  )
const isMoved = (entry: Entry, name: string): boolean =>
  positionOf(entry.before?.r, name) !== positionOf(entry.after.r, name)
const positionOf = (r: HandRecord | undefined, name: string): number | null =>
  r?.friends.find(({ to }) => `friends ${to}` === name)?.position ?? null

const FIELDS = ['name', 'weight', 'party'] as const
const pathOf = (r: HandRecord, field: (typeof FIELDS)[number]): string =>
  field === 'name' ? FIELD_OF_NAME[r.kind] : field === 'party' ? (PARTY_OF[r.kind] ?? '') : field

interface Asked {
  readonly world: HandWorld
  readonly now: Moment
  readonly who: HandAsker
  readonly log: readonly HandOperation[]
  readonly operation: HandOperation
}

function sees({ world, now }: Asked, us: string | null, id: string): boolean {
  if (us === null) return true
  const employer = world.people.get(id)
  if (employer !== undefined) return employer === us
  const r = now.get(id)?.r
  return r !== undefined && r.kind !== 'part' && r.party === us
}

/** Whether the person is told of anything the operation did. */
function isTold(asked: Asked): boolean {
  const { now, who, operation } = asked
  return operation.entries.some((entry) => {
    const { id, did, before, after } = entry
    if (!sees(asked, who.us, id)) return false
    if (!live(now, id)) return who.deletes && (did === 'deleted' || did === 'restored')
    if (did !== 'changed') return true
    const isPlain = FIELDS.some((field) => before?.r[field] !== after.r[field])
    const names = new Set([
      ...linkNames(entry),
      ...Object.keys(after.links).filter((name) => isMoved(entry, name)),
    ])
    const isLinked = [...names].some((name) =>
      [before?.r, after.r].some((r) => {
        const to = r === undefined ? null : targetOf(r, name)
        const isThere = to !== null && (live(now, to) || asked.world.people.has(to))
        const has = r !== undefined && namesOf(r).includes(name)
        return has && isThere && sees(asked, who.us, to)
      }),
    )
    return isPlain || isLinked
  })
}

function mayChange(asked: Asked, entry: Entry): boolean {
  const { us } = asked.who
  if (us === null) return true
  const { before, after } = entry
  if (before?.r.party !== after.r.party) return false
  const names = [
    ...linkNames(entry),
    ...Object.keys(after.links).filter((name) => isMoved(entry, name)),
  ]
  return names.every((name) =>
    [before, after].every((side) => {
      const to = Object.hasOwn(side.links, name) ? targetOf(side.r, name) : null
      return to === null || sees(asked, us, to)
    }),
  )
}

/** A record of the operation as it is with its old values, and what of it stays. */
function changedBack(
  { now }: Asked,
  entry: Entry,
  isThere: (id: string) => boolean,
): { readonly after: Snapshot; readonly stays: ReadonlyMap<string, ReadonlySet<string>> } {
  const { id, before, after } = entry
  const at = now.get(id) as Snapshot
  const old = before as Snapshot
  const stays = new Map<string, Set<string>>()
  const stay = (code: string, path: string): void => {
    stays.set(code, new Set([...(stays.get(code) ?? []), path]))
  }
  let r = at.r
  const links = new Map(Object.entries(at.links))
  for (const field of FIELDS) {
    if (old.r[field] === after.r[field]) continue
    if (r[field] === after.r[field]) r = { ...r, [field]: old.r[field] }
    else stay('changed', pathOf(r, field))
  }
  for (const name of ['box', 'part'] as const) {
    if (old.links[name] === after.links[name]) continue
    if (at.links[name] !== after.links[name]) stay('changed', name)
    else if (old.r[name] !== null && !isThere(old.r[name])) stay('target_deleted', name)
    else {
      r = { ...r, [name]: old.r[name] }
      links.delete(name)
      const link = old.links[name]
      if (link !== undefined) links.set(name, link)
    }
  }
  const names = linkNames(entry).filter((name) => name.startsWith('friends '))
  let friends: readonly Friend[] = r.friends
  const drop = (name: string): void => {
    friends = friends.filter(({ to }) => `friends ${to}` !== name)
    links.delete(name)
  }
  for (const name of names) {
    if (after.links[name] === undefined) continue
    if (at.links[name] === after.links[name]) drop(name)
    else stay('changed', 'friends')
  }
  const back = names
    .filter((name) => old.links[name] !== undefined)
    .sort((a, b) => (positionOf(old.r, a) ?? 0) - (positionOf(old.r, b) ?? 0))
  for (const name of back) {
    if (at.links[name] === old.links[name]) stay('changed', 'friends')
    else if (friends.length >= 3) stay('too_many', 'friends')
    else if (links.has(name)) stay('duplicate', 'friends')
    else {
      friends = [
        ...friends,
        { to: name.split(' ')[1] ?? '', position: positionOf(old.r, name) ?? 0 },
      ]
      links.set(name, old.links[name] as number)
    }
  }
  for (const name of Object.keys(after.links)) {
    if (names.includes(name) || !name.startsWith('friends ') || !isMoved(entry, name)) continue
    const isSame = at.links[name] === after.links[name]
    if (!isSame || positionOf(at.r, name) !== positionOf(after.r, name)) stay('changed', 'friends')
    else
      friends = friends.map((f) =>
        `friends ${f.to}` === name ? { ...f, position: positionOf(old.r, name) ?? 0 } : f,
      )
  }
  const sorted = [...friends].sort((a, b) => a.position - b.position || (a.to < b.to ? -1 : 1))
  return { after: { r: { ...r, friends: sorted }, links: Object.fromEntries(links) }, stays }
}

const isSame = (a: Snapshot, b: Snapshot): boolean => {
  const plain = ({ r, links }: Snapshot): string =>
    JSON.stringify([
      r.name,
      r.weight,
      r.party,
      r.box,
      r.part,
      r.friends,
      Object.entries(links).sort(),
    ])
  return plain(a) === plain(b)
}

const TOLD: Readonly<Record<string, string>> = {
  record_linked: 'linked',
  validation_failed: 'invalid',
}

export function judgeUndo(asked: Asked): JudgedUndo {
  const { world, now, who, log, operation } = asked
  if (!isTold(asked)) return 'no'
  const later = log.slice(log.indexOf(operation) + 1)
  const isTouched = (id: string): boolean =>
    later.some(({ actor, entries }) => actor !== who.userId && entries.some((e) => e.id === id))
  const isLast = (id: string): boolean =>
    !later.some(({ entries }) => entries.some((e) => e.id === id && e.did !== 'changed'))
  const own = new Set<string>()
  const stays = new Map<string, string>()
  for (const { id, did } of operation.entries) {
    const isDeleted = !live(now, id)
    if (did === 'opened' && isDeleted) stays.set(id, who.deletes ? 'record_deleted' : 'not_found')
    else if (did === 'opened' && isTouched(id)) stays.set(id, 'changed')
    else if (did === 'restored' && (!isLast(id) || isTouched(id))) stays.set(id, 'changed')
    else if (did === 'deleted' && !isLast(id)) stays.set(id, 'changed')
    else if (did === 'changed' && isDeleted)
      stays.set(id, who.deletes ? 'record_deleted' : 'not_found')
  }
  const may = operation.entries.every((entry) => {
    if (!sees(asked, who.us, entry.id)) return false
    if (entry.did === 'changed') return mayChange(asked, entry)
    if (who.deletes) return true
    own.add(entry.id)
    return entry.did === 'opened' && operation.actor === who.userId
  })
  if (!may) return 'no'

  for (;;) {
    const going = operation.entries.filter(({ id }) => !stays.has(id))
    const away = new Set(
      going.filter(({ did }) => did === 'opened' || did === 'restored').map(({ id }) => id),
    )
    const back = new Set(going.filter(({ did }) => did === 'deleted').map(({ id }) => id))
    const isThere = (id: string): boolean => back.has(id) || (live(now, id) && !away.has(id))
    const lost = [...back].filter((id) => {
      const r = now.get(id)?.r
      return [r?.box, r?.part].some((to) => typeof to === 'string' && !isThere(to))
    })
    if (lost.length > 0) {
      for (const id of lost) stays.set(id, 'target_deleted')
      continue
    }
    const partly = new Map<string, ReadonlyMap<string, ReadonlySet<string>>>()
    const next = new Map<string, Snapshot>()
    let taken: Taken[] = []
    for (const entry of going) {
      const { id } = entry
      const at = now.get(id) as Snapshot
      if (away.has(id) || back.has(id)) {
        const r = { ...at.r, deleted: away.has(id) }
        next.set(id, { ...at, r })
        const op = away.has(id) ? 'delete' : 'restore'
        taken.push({ row: { id, op }, after: r, isRenamed: op === 'restore' })
        continue
      }
      const changed = changedBack(asked, entry, isThere)
      partly.set(id, changed.stays)
      if (isSame(changed.after, at)) continue
      next.set(id, changed.after)
      const { r } = changed.after
      const isRenamed =
        entry.before?.r.name !== entry.after.r.name ||
        ['box', 'part'].some((name) => entry.before?.links[name] !== entry.after.links[name])
      taken.push({ row: { id, op: 'update' }, after: r, isRenamed })
    }
    const refused = new Map<string, string>()
    const drop = (gone: ReadonlyMap<string, string>): void => {
      for (const [id, why] of gone) refused.set(id, why)
      taken = taken.filter(({ after }) => !gone.has(after.id))
    }
    for (let gone = 1; gone > 0;) {
      for (let more = 1; more > 0;) {
        const broken = brokenRules(world, taken, new Set(), true)
        drop(broken)
        more = broken.size
      }
      const keys = takenKeys(world, taken)
      drop(keys)
      gone = keys.size
    }
    if (refused.size > 0) {
      for (const [id, why] of refused) {
        const [code = '', ...paths] = why.split(' ')
        stays.set(id, [TOLD[code] ?? code, ...paths].join(' '))
      }
      continue
    }
    const touched = [...own].filter((id) => /^(?:changed|linked)/u.test(stays.get(id) ?? ''))
    if (touched.length > 0)
      return touched.length === 1 && stays.get(touched[0] ?? '')?.startsWith('linked') === true
        ? 'linked'
        : 'no'
    const after = written(world, taken)
    const ids = taken.map(({ row: { id } }) => id)
    const moment = new Map(
      [...after].map(([id, r]) => {
        const links = next.get(id)?.links ?? now.get(id)?.links ?? {}
        const isWritten = ids.includes(id)
        return [id, { links, r: isWritten ? { ...r, version: r.version + 1 } : r }]
      }),
    )
    return {
      ...{ moment, written: ids, whole: [...stays.keys()].sort() },
      stays: [
        ...[...stays].map(([id, why]) => `${id} ${why}`),
        ...[...partly].flatMap(([id, codes]) =>
          [...codes].map(([code, paths]) => `${id} ${code} ${[...paths].sort().join(',')}`),
        ),
      ].sort(),
    }
  }
}
