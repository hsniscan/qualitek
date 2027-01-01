/**
 * Small made-up writes for the keys: records that stand, what hangs on them, and a request that opens, renames, moves,
 * deletes and brings back some of them, as prepare.ts puts it before the rules and the keys. In memory, so that
 * thousands of them can be tried.
 */
import type { JsonObject } from '@qualitek/definition'
import { compileRecords } from '../../src/index.ts'
import type { RecordModel } from '../../src/index.ts'
import type { Beside, Keyed as Dependent } from '../../src/records/write/chain.ts'
import { baseOf } from '../../src/records/model/ground.ts'
import type { KnownRecord } from '../../src/records/write/facts.ts'
import { matchOf } from '../../src/records/write/keys.ts'
import type { Holder, TypedKey } from '../../src/records/write/keys.ts'
import type { KeysAsked } from '../../src/records/write/rekey.ts'
import type { AcceptedRow } from '../../src/records/write/settled-row.ts'
import { change, DEFINITION } from '../support.ts'
import { f, id } from './made-up.ts'
import { pick } from './random.ts'
import type { Random } from './random.ts'

const type = (key: readonly string[], fields: object): object => ({
  ...{ label: { tr: 'x', en: 'x' }, module: 'jobs' },
  ...{ key, fields },
})
const TYPES = {
  asset: type(['no'], { no: f('text'), buddy: f('link', { to: 'asset' }) }),
  node: type(['asset', 'name'], {
    ...{ asset: f('link', { to: 'asset' }), name: f('text') },
    buddy: f('link', { to: 'node' }),
  }),
  leaf: type(['node', 'tag'], {
    ...{ node: f('link', { to: 'node' }), tag: f('text') },
    asset: f('link', { to: 'asset' }),
  }),
  pair: type(['left', 'right'], {
    left: f('link', { to: 'asset' }),
    right: f('link', { to: 'node' }),
  }),
  slip: type(['asset', 'slip_no'], {
    ...{ asset: f('link', { to: 'asset' }), slip_no: f('sequence', { pattern: 'S{0}' }) },
    after: f('link', { to: 'slip' }),
  }),
  tick: type(['tick_no'], { tick_no: f('sequence', { pattern: 'T{0}' }) }),
  page: type(['tick', 'name'], { tick: f('link', { to: 'tick' }), name: f('text') }),
}
export type Name = keyof typeof TYPES
const NAMES = Object.keys(TYPES) as readonly Name[]
export const MODELS = compileRecords(
  change(
    DEFINITION,
    ...Object.entries(TYPES).map(([name, set]) => ({ at: ['record_types', name], set })),
  ),
)
const modelOf = (name: string): RecordModel => {
  const model = MODELS.types.get(name)
  if (model?.ready !== true) throw new Error(`no type ${name}`)
  return model
}

/** The text of a type that somebody types, its number, and its links with the types they go to. */
const TEXT: Partial<Record<Name, string>> = { asset: 'no', node: 'name', leaf: 'tag', page: 'name' }
const NUMBER: Partial<Record<Name, string>> = { slip: 'slip_no', tick: 'tick_no' }
const linksOf = (name: Name): readonly (readonly [string, Name])[] =>
  [...modelOf(name).fields].flatMap(([field, def]) =>
    def.type === 'link' ? [[field, def.to as Name] as const] : [],
  )
const isKeyField = (name: Name, field: string): boolean =>
  modelOf(name).key.some((part) => part.field === field)

export type Links = Readonly<Record<string, string>>
/** A record that stands, or did. */
export interface Stood {
  readonly id: string
  readonly type: Name
  readonly data: JsonObject
  readonly links: Links
  readonly key: string
  readonly inBin: boolean
}
/** What the request says of a record; of a change only what it names. Null: the field is emptied. */
export interface Said {
  readonly op: AcceptedRow['op']
  readonly id: string
  readonly type: Name
  readonly data?: Readonly<Record<string, string | null>>
  readonly links?: Readonly<Record<string, string | null>>
}

const listed = (links: Links): { field: string; target: string }[] =>
  Object.entries(links).map(([field, target]) => ({ field, target }))
const filled = <T>(all: Readonly<Record<string, T | null>>): Record<string, T> =>
  Object.fromEntries(Object.entries(all).filter((e): e is [string, T] => e[1] !== null))

/** A key as the engine builds it, for records whose parts have no bar. */
function keyIn(
  records: ReadonlyMap<string, Stood>,
  name: Name,
  data: JsonObject,
  links: Links,
): string {
  const keyOf = (field: string): string => records.get(links[field] ?? '')?.key ?? ''
  const node = keyOf('right') === '' ? '|' : keyOf('right')
  const head = keyOf('left')
  if (name === 'pair')
    return `${head}|${node !== '|' && node.startsWith(`${head}|`) ? node.slice(head.length + 1) : node}`
  return modelOf(name)
    .key.map(({ field, as, empties }) =>
      as === 'link'
        ? keyOf(field) || '|'.repeat(empties - 1)
        : ((data[field] as string | undefined) ?? ''),
    )
    .join('|')
}

/** The record with the key it has; null: another one has that. */
export function standing(
  records: ReadonlyMap<string, Stood>,
  one: Omit<Stood, 'key'>,
): Stood | null {
  const key = keyIn(records, one.type, one.data, one.links)
  const match = matchOf(one.type, key)
  const isTaken = [...records.values()].some((r) => !r.inBin && matchOf(r.type, r.key) === match)
  return (isTaken && !one.inBin) || !/[^|]/u.test(key) ? null : { ...one, key }
}

function accepted(row: Said, there: Stood | undefined): AcceptedRow {
  const { op, data = {}, links = {} } = row
  const base = { op, id: row.id, model: modelOf(row.type), sees: () => true }
  if (op === 'create') {
    const own = Object.entries(filled(links))
    const said = new Map(own.map(([field, target]) => [field, { form: 'one', to: { target } }]))
    return { ...base, write: { data: filled(data), links: said } } as unknown as AcceptedRow
  }
  const now = { data: there?.data ?? {}, key: there?.key, links: listed(there?.links ?? {}) }
  if (op === 'delete') return { ...base, now } as unknown as AcceptedRow
  if (op === 'restore') return { ...base, now, links: now.links } as unknown as AcceptedRow
  const names = [...Object.keys(data), ...Object.keys(links)]
  const isRead = Object.keys(links).length > 0 || names.some((name) => isKeyField(row.type, name))
  const after = { ...there?.links, ...links }
  const plans = Object.entries(links).map(([field, target]) => {
    const old = there?.links[field] ?? null
    const added = target === null || target === old ? [] : [{ field, to: target }]
    return [
      field,
      { added, ended: old === null || target === old ? [] : [{ field }], back: [] },
    ] as const
  })
  return {
    ...{ ...base, now: { ...now, links: isRead ? now.links : null } },
    after: filled({ ...now.data, ...data }),
    write: { data, links: new Map(Object.entries(links)) },
    links: {
      ...{ byField: new Map(plans), after: isRead ? listed(filled(after)) : [] },
      added: plans.flatMap(([, { added }]) => added),
    },
  } as unknown as AcceptedRow
}

/** Whether a change gives its record another key, and whether it puts it on another one. */
function movesOf(row: Said, there: Stood | undefined): { isRenamed: boolean; isMoved: boolean } {
  if (row.op !== 'update' || there === undefined) return { isRenamed: false, isMoved: false }
  const isOther = (field: string): boolean =>
    (row.data !== undefined && Object.hasOwn(row.data, field)
      ? row.data[field] !== (there.data[field] ?? null)
      : false) ||
    (row.links !== undefined && Object.hasOwn(row.links, field)
      ? row.links[field] !== (there.links[field] ?? null)
      : false)
  const base = baseOf(modelOf(row.type))
  return {
    isRenamed: modelOf(row.type).key.some(({ field }) => isOther(field)),
    isMoved: base !== null && isOther(base.field),
  }
}

/** Everything whose key goes through one of these, however far. */
function hangingOn(records: readonly Stood[], roots: readonly string[]): readonly Dependent[] {
  const users = Map.groupBy(
    records.flatMap((r) =>
      listed(r.links).flatMap(({ field, target }) =>
        isKeyField(r.type, field) ? [{ r, target }] : [],
      ),
    ),
    ({ target }) => target,
  )
  const found = new Map<string, Stood>()
  const walked = new Set(roots)
  for (const one of walked)
    for (const { r } of users.get(one) ?? []) {
      found.set(r.id, r)
      walked.add(r.id)
    }
  return [...found.values()]
    .toSorted((a, b) => (a.id < b.id ? -1 : 1))
    .map(({ links, ...r }) => ({
      ...r,
      links: listed(links).filter(({ field }) => isKeyField(r.type, field)),
    }))
}

/** Records that point to one that is moved, and to what it stands on as well (chain.ts). */
const besideOf = (records: readonly Stood[], moved: ReadonlySet<string>): readonly Beside[] =>
  records.flatMap((r) => {
    const [to, asset] = [
      r.links[r.type === 'leaf' ? 'node' : 'right'],
      r.links[r.type === 'leaf' ? 'asset' : 'left'],
    ]
    if ((r.type !== 'leaf' && r.type !== 'pair') || to === undefined || !moved.has(to)) return []
    const field = r.type === 'leaf' ? 'node' : 'right'
    return [{ id: r.id, field, target: to, beside: asset === undefined ? [] : [asset] }]
  })

export interface World {
  readonly rows: readonly AcceptedRow[]
  readonly asked: KeysAsked
  /** Every key the database was asked for, and how often it was asked. */
  readonly looked: { readonly keys: readonly string[]; readonly times: number }
}

/** `early`: records of the request that are refused for themselves already. */
export function worldOf(
  records: ReadonlyMap<string, Stood>,
  said: readonly Said[],
  early: ReadonlySet<string> = new Set(),
): World {
  const all = [...records.values()]
  const live = all.filter(({ inBin }) => !inBin)
  const moves = said.map((row) => ({ id: row.id, ...movesOf(row, records.get(row.id)) }))
  const renamed = moves.filter(({ isRenamed }) => isRenamed).map((row) => row.id)
  const deleted = new Set(said.filter(({ op }) => op === 'delete').map((row) => row.id))
  const holders = new Map(
    live.map((r, i): [string, Holder] => [matchOf(r.type, r.key), { id: r.id, isSeen: i % 3 > 0 }]),
  )
  const linkers = Map.groupBy(
    live.flatMap((r) => listed(r.links).map(({ target }) => ({ from: r.id, target }))),
    ({ target }) => target,
  )
  const known = live.map((r): [string, KnownRecord] => [
    r.id,
    {
      ...{ type: r.type, key: r.key, isSeen: true },
      standsOn: r.links[baseOf(modelOf(r.type))?.field ?? ''] ?? null,
    },
  ])
  const looked = { keys: [] as string[], times: 0 }
  const isMoved = new Set(moves.filter((one) => one.isMoved).map((row) => row.id))
  return {
    rows: said.filter((row) => !early.has(row.id)).map((row) => accepted(row, records.get(row.id))),
    looked,
    asked: {
      writer: { models: MODELS },
      around: {
        facts: {
          records: new Map(known),
          parties: new Map(),
          openParties: new Set(),
          people: new Map(),
        },
        linkers: new Map(
          [...deleted].flatMap((one) => {
            const from = linkers.get(one)?.map((link) => link.from)
            if (from === undefined) return []
            const among = from.filter((other) => deleted.has(other))
            return [[one, { others: among.length < from.length, among }]]
          }),
        ),
        beside: Map.groupBy(besideOf(live, isMoved), ({ target }) => target),
      },
      chain: hangingOn(live, renamed),
      counters: new Map([
        ['slip.slip_no', 5],
        ['tick.tick_no', 5],
      ]),
      keyNow: new Map(all.map((r) => [r.id, r.key])),
      renamed: new Set(renamed),
      lost: new Set(said.filter((r) => r.op === 'create' && early.has(r.id)).map((row) => row.id)),
      holdersOf: (keys: readonly TypedKey[]) => {
        const matches = keys.map((one) => matchOf(one.type, one.key))
        looked.keys.push(...matches)
        looked.times += keys.length > 0 ? 1 : 0
        return Promise.resolve(
          new Map(
            matches.flatMap((match) => [
              ...(holders.has(match) ? [[match, holders.get(match) as Holder] as const] : []),
            ]),
          ),
        )
      },
    },
  }
}

const LONG = 'x'.repeat(260)
const WORDS = ['a', 'A', 'b', 'b', 'c', 'd', 'D', 'e', LONG, `${LONG}y`, null] as const

/** A request of up to `size` records in a project of some forty. */
export function randomWorld(random: Random, size: number): World {
  const chance = (of: number): boolean => random() < of
  let next = 0
  const newId = (): string => id((next += 1))
  const records = new Map<string, Stood>()
  const some = (name: Name, fresh: readonly Said[]): string | null => {
    const live = [...records.values()].filter((r) => r.type === name && !r.inBin)
    const opened = fresh.filter((row) => row.type === name && row.op === 'create')
    const from: readonly { readonly id: string }[] =
      opened.length > 0 && chance(0.6) ? opened : live
    return from.length === 0 || chance(0.1) ? null : pick(random, from).id
  }
  /** What stands on both of two records stands on the same more often than not. */
  const linksFor = (name: Name, fresh: readonly Said[]): Record<string, string | null> => {
    const links = Object.fromEntries(linksOf(name).map(([field, to]) => [field, some(to, fresh)]))
    const [to, own] = name === 'leaf' ? ['node', 'asset'] : ['right', 'left']
    const target = links[to] ?? ''
    const ground =
      records.get(target)?.links['asset'] ?? fresh.find((r) => r.id === target)?.links?.['asset']
    return (name === 'leaf' || name === 'pair') && chance(0.8)
      ? { ...links, [own]: ground ?? null }
      : links
  }
  const textFor = (name: Name): Record<string, string | null> => {
    const field = TEXT[name]
    return field === undefined ? {} : { [field]: pick(random, WORDS) }
  }
  /** What an upload brings of the numbers the program gives: mostly of its pattern, in every way it may be written. */
  const broughtFor = (name: Name): Record<string, string> => {
    const number = NUMBER[name]
    if (number === undefined || !chance(0.5)) return {}
    const letter = name[0] ?? ''
    const n = String(Math.floor(random() * 16))
    const how = [`${letter.toUpperCase()}${n}`, `${letter}0${n}`, `X-${n}`] as const
    return { [number]: pick(random, how) }
  }
  for (let i = 0; i < 60; i += 1) {
    const name = NAMES[i % 2 === 0 ? 0 : i % NAMES.length] ?? 'asset'
    const number = NUMBER[name]
    const data = {
      ...filled(textFor(name)),
      ...(number === undefined
        ? {}
        : { [number]: `${name[0]?.toUpperCase() ?? ''}${String(Math.floor(random() * 12))}` }),
    }
    const links = filled(linksFor(name, []))
    const one = standing(records, { id: newId(), type: name, data, links, inBin: chance(0.15) })
    if (one !== null) records.set(one.id, one)
  }
  const said: Said[] = []
  const count = 1 + Math.floor(random() * size)
  for (let i = 0; i < count; i += 1) {
    const kind = random()
    const free = [...records.values()].filter((r) => !said.some((row) => row.id === r.id))
    const live = free.filter(({ inBin }) => !inBin)
    const bin = free.filter(({ inBin }) => inBin)
    if (kind < 0.35 || live.length === 0) {
      const name = pick(random, NAMES)
      said.push({
        op: 'create',
        id: newId(),
        type: name,
        data: { ...textFor(name), ...broughtFor(name) },
        links: linksFor(name, said),
      })
      continue
    }
    const { id: one, type: name } = pick(random, kind > 0.93 && bin.length > 0 ? bin : live)
    if (records.get(one)?.inBin === true) said.push({ op: 'restore', id: one, type: name })
    else if (kind > 0.85) said.push({ op: 'delete', id: one, type: name })
    else {
      const [data, links] = [textFor(name), linksFor(name, said)]
      const isNamed = (): boolean => chance(0.6)
      said.push({
        ...{ op: 'update', id: one, type: name },
        data: Object.fromEntries(Object.entries(data).filter(isNamed)),
        links: Object.fromEntries(Object.entries(links).filter(isNamed)),
      })
    }
  }
  const mixed = said.map((row) => ({ row, at: random() })).sort((a, b) => a.at - b.at)
  const early = new Set(said.filter(() => chance(0.05)).map((row) => row.id))
  return worldOf(
    records,
    mixed.map(({ row }) => row),
    early,
  )
}
