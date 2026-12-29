// Cards of definitions drawn at random (decision 0032: K1, K2). Whatever a `detail` view and the first table name:
// every field that is seen stands on the card once, the order of the keys changes nothing, and with closed fields the
// card is, letter by letter, the one of a definition that never had them.
import { expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/definition'
import { random } from '../db/random-world.ts'
import type { Random } from '../db/random-world.ts'
import { change } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  accessTo,
  card,
  cellsOn,
  hidingFields,
  ofTable,
  placeOf,
  PLAIN,
  readsAll,
  turned,
  typedCard,
  unwritten,
  writesOn,
} from './card-fixture.ts'
import { compileRecords, viewDefinition } from '../../src/index.ts'

const ROUNDS = 200
const FIELDS = {
  asset: ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'],
  big: ['b1', 'b2', 'b3'],
  few: ['c1', 'c2'],
  letter: ['l1', 'l2'],
  slip: ['m1', 'm2'],
  job: ['j1', 'j2'],
} as const
type Holder = keyof typeof FIELDS
const HOLDERS = Object.keys(FIELDS) as readonly Holder[]
const GROUPS = { big: 'large', few: 'small' } as const
const ITEMS = { big: ['t1', 't2', 't3', 't4', 't5'], few: ['s1', 's2'] } as const
const isGroup = (holder: Holder): holder is keyof typeof GROUPS => holder in GROUPS

const pick = <T>(next: Random, all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
const shuffled = <T>(next: Random, all: readonly T[]): readonly T[] =>
  all
    .map((one) => [next(), one] as const)
    .toSorted(([a], [b]) => a - b)
    .map(([, one]) => one)

/** `holder.name` of each field there is; `ref` says what it links to. */
interface Field {
  readonly holder: Holder
  readonly name: string
  readonly set: Record<string, unknown>
}

function fieldsOf(next: Random): readonly Field[] {
  const plain = [
    { type: 'text' },
    { type: 'number' },
    { type: 'date' },
    { type: 'file' },
    { type: 'choice', options: 'moods' },
    { type: 'choice', options: 'paces' },
  ]
  const own = [
    ...plain,
    { type: 'link', to: 'job' },
    { type: 'link', to: 'person', many: true },
    { type: 'link', to: 'person', many: true, max: 2, slots: true },
    { type: 'text', custom: true },
    { type: 'party' },
  ]
  const others = [
    { type: 'link', to: 'asset' },
    { type: 'link', to: 'asset', many: true },
    ...plain,
  ]
  const kinds = (holder: Holder): readonly object[] =>
    holder === 'asset' ? own : holder === 'letter' || holder === 'slip' ? others : plain
  return HOLDERS.flatMap((holder) =>
    FIELDS[holder].map((name) => ({
      ...{ holder, name },
      set: { ...pick(next, kinds(holder)), label: named(name) },
    })),
  )
}

/** What a column can name of these fields. */
function pathsOf(fields: readonly Field[]): readonly string[] {
  return fields.flatMap(({ holder, name, set }) => {
    if (isGroup(holder)) return ITEMS[holder].map((item) => `${item}.${name}`)
    if (holder === 'asset') {
      if (set['slots'] === true) return [name, `${name}[0]`, `${name}[1]`]
      return [name, ...(set['to'] === 'job' ? FIELDS.job.map((past) => `${name}.${past}`) : [])]
    }
    return set['to'] === 'asset' ? [`${holder}.${name}`] : []
  })
}

interface Written {
  readonly header: readonly string[] | null
  readonly sections: readonly (readonly string[])[] | null
  readonly table: readonly string[]
}

function writtenAt(next: Random, fields: readonly Field[]): Written {
  const all = [
    ...pathsOf(fields),
    'group:big',
    'group:few',
    'group:few:s1',
    'group:big:t2',
    'job',
    'note',
    'keeper',
  ]
  const some = (most: number): readonly string[] =>
    shuffled(next, all).slice(0, Math.floor(next() * most))
  const isColumn = (path: string): boolean => !/^(?:letter|slip|group:)/u.test(path)
  return {
    header: next() < 0.5 ? null : some(7).filter(isColumn),
    sections: next() < 0.3 ? null : [some(7), some(7), some(7)],
    table: some(12).filter(isColumn),
  }
}

/** The definition with these fields, and views that name nothing else. */
function definitionWith(fields: readonly Field[], written: Written): JsonObject {
  const names = new Set(fields.map(({ name }) => name))
  const isThere = (path: string): boolean => {
    const named = path.match(/[fbclmj]\d/gu) ?? []
    return named.every((name) => names.has(name))
  }
  const there = (paths: readonly string[]): readonly string[] => paths.filter(isThere)
  const groups = (['big', 'few'] as const).filter((group) =>
    fields.some(({ holder }) => holder === group),
  )
  const { header, sections, table } = written
  return change(
    PLAIN,
    { at: ['record_types', 'asset', 'field_groups'], remove: true },
    ...groups.map((group) => ({
      at: ['record_types', 'asset', 'field_groups', group],
      set: { label: named(group), repeat_over: GROUPS[group], fields: {} },
    })),
    ...fields.map(({ holder, name, set }) => ({
      at: isGroup(holder)
        ? ['record_types', 'asset', 'field_groups', holder, 'fields', name]
        : ['record_types', holder, 'fields', name],
      set,
    })),
    { at: ['views', 'asset_table', 'columns'], set: there(table) },
    { at: ['views', 'asset_table', 'edit'], set: 'inline' },
    ...(header === null && sections === null
      ? []
      : [
          {
            at: ['views', 'asset_card'],
            set: {
              ...{ type: 'detail', module: 'jobs', label: named('card'), record_type: 'asset' },
              ...(header === null ? {} : { header: there(header) }),
              sections: (sections ?? []).map((paths, n) => ({
                label: named(`part ${String(n)}`),
                fields: there(paths),
              })),
            },
          },
        ]),
  )
}

/** What a card has to show of these fields: worked out from the drawing above. */
const shownOf = (fields: readonly Field[]): readonly string[] =>
  fields.flatMap(({ holder, name, set }) => {
    if (set['type'] === 'file') return []
    if (isGroup(holder)) return ITEMS[holder].map((item) => `${item}.${name}`)
    if (holder !== 'asset') return []
    return set['slots'] === true ? [`${name}[0]`, `${name}[1]`] : [name]
  })

/** The names a role has for these fields, by the type they are in. */
const inRole = (fields: readonly Field[]): Readonly<Record<string, readonly string[]>> =>
  Object.fromEntries(
    [...Map.groupBy(fields, ({ holder }) => (isGroup(holder) ? 'asset' : holder))].map(
      ([type, some]) => [
        type,
        some.map(({ holder, name }) => (isGroup(holder) ? `${holder}.${name}` : name)),
      ],
    ),
  )

it('a card with fields closed at random is the one of a definition without them, each field once', () => {
  const next = random(732)
  const count = { cells: 0, closed: 0, linked: 0 }
  for (let round = 0; round < ROUNDS; round += 1) {
    const fields = fieldsOf(next)
    const written = writtenAt(next, fields)
    const closed = fields.filter(() => next() < 0.3)
    const open = fields.filter((field) => !closed.includes(field))
    const hidden = inRole(closed)
    const whole = definitionWith(fields, written)
    const seen = card(change(whole, hidingFields(hidden)))
    expect(seen, `round ${String(round)}`).toEqual(card(definitionWith(open, written)))
    const stored = card(turned(change(whole, hidingFields(hidden))) as JsonObject)
    expect(stored, `round ${String(round)}, turned`).toEqual(seen)
    // the other fields of the made-up type stand on it too; a value past a link comes beside
    const cells = cellsOn(seen).filter((path) => /^(?:f\d(?:\[\d\])?|[ts]\d\.[bc]\d)$/u.test(path))
    expect(cells.toSorted(), `round ${String(round)}, once`).toEqual(shownOf(open).toSorted())
    count.cells += cells.length
    count.closed += closed.length
    count.linked += seen.tabs
      .flatMap(({ boxes }) => boxes)
      .filter(({ kind }) => kind === 'linked').length
  }
  expect(count.cells).toBeGreaterThan(2000)
  expect(count.closed).toBeGreaterThan(500)
  expect(count.linked).toBeGreaterThan(400)
})

const OPEN = { job: ['read'], person: ['read'], doc: ['read'], piece: ['read'], slip: ['read'] }
/** Its other fields, which no round changes; the two groups have others here. */
const DRAWN_ANEW = /^(?:f\d(?:\[\d\])?|[ts]\d\.[bc]\d)$/u

it('says of every place what its table says, once, and only where the person changes it', () => {
  const next = random(734)
  const count = { typed: 0, kept: 0, inTable: 0 }
  for (let round = 0; round < ROUNDS; round += 1) {
    const at = `round ${String(round)}`
    const fields = fieldsOf(next)
    const written = writtenAt(next, fields)
    const closed = fields.filter(() => next() < 0.2)
    const open = fields.filter((field) => !closed.includes(field))
    const kept = open.filter(() => next() < 0.3)
    const actions = ['read', ...(next() < 0.5 ? ['create'] : []), 'update']
    const rights = {
      records: { ...OPEN, letter: ['read'], asset: actions },
      readonly_fields: inRole(kept),
    }
    const whole = change(
      definitionWith(fields, written),
      readsAll({ ...rights, hidden_fields: inRole(closed) }),
    )
    const seen = typedCard(whole)
    expect(seen, at).toEqual(typedCard(change(definitionWith(open, written), readsAll(rights))))

    const writes = writesOn(seen)
    const places = writes.map(([, write]) => placeOf(write))
    expect(places, at).toEqual(writes.map(([path]) => path))
    expect(new Set(places).size, at).toBe(places.length)
    const mine = open.filter((field) => !kept.includes(field))
    expect(places.filter((path) => DRAWN_ANEW.test(path)).toSorted(), at).toEqual(
      shownOf(mine).toSorted(),
    )
    expect(JSON.stringify(unwritten(seen)), at).not.toContain('"write"')

    const on = new Map(writes)
    const table = viewDefinition(accessTo(whole), 'asset_table', { models: compileRecords(whole) })
    for (const { path, write } of table?.view.columns ?? []) {
      if (write === undefined || write.only === 'create') continue
      expect([path, on.get(path)], at).toEqual([path, ofTable(write)])
      count.inTable += 1
    }
    count.typed += places.length
    count.kept += kept.length
  }
  expect(count.typed).toBeGreaterThan(2000)
  expect(count.kept).toBeGreaterThan(500)
  expect(count.inTable).toBeGreaterThan(400)
})
