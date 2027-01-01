// Whoever is not of the house is told nothing of an added column in any way (decision 0031 §4, K7): with roles drawn at
// random, everything the engine says to them is the same text as from a definition that never had it.
import type { JsonObject } from '@qualitek/definition'
import { get, keys, str } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import {
  columnPlaces,
  compileAccess,
  effectiveAccess,
  isOutdated,
  isOutsideRole,
  planAddGroupField,
  planEditOptions,
  planRenameColumn,
  writablePaths,
} from '../../src/index.ts'
import type { NewColumn, OutsideRole, WithoutPlace } from '../../src/index.ts'
import type { CardDefinition } from '../../src/cards/index.ts'
import { shuffled } from '../arrange/support.ts'
import { random } from '../db/random-world.ts'
import type { Random } from '../db/random-world.ts'
import { change, person, readRealDefinition, role, THEM, US, writeTarget } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  accessOf,
  added,
  COLUMN,
  compiled,
  everythingToldTo,
  FIELD,
  gone,
  idsOf,
  JOINTS,
  LIST,
  OTHER_FIELD,
  OWNER,
  returned,
  withoutField,
} from './support.ts'

const ROUNDS = Number(process.env['COLUMN_ROUNDS'] ?? 40)

/** Every other time the table is arranged for everybody, with some of it hidden (6b-6). */
function arranged(definition: JsonObject, next: Random): JsonObject {
  if (next() < 0.5) return definition
  const paths = compileAccess(definition)
    .tables.get('joints')
    ?.columns.map(({ path }) => path)
  const order = shuffled(next, paths ?? [])
  const set = { id: '0123456789ab', order, hidden: some(next, order, 0.2) }
  return change(definition, { at: ['views', 'joints', 'layout'], set })
}

const pick = <T>(next: Random, all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
const some = <T>(next: Random, all: readonly T[], share: number): readonly T[] =>
  all.filter(() => next() < share)

const COLUMNS: readonly (Partial<NewColumn> & { readonly type: NewColumn['type'] })[] = [
  { type: 'text' },
  { type: 'number', unit: 'mm', decimals: 1 },
  { type: 'date', happened: true },
  { type: 'boolean' },
  { type: 'choice', list: 'zones' },
  { type: 'choice', options: ['SECRET day', 'SECRET night'] },
  { type: 'user' },
  { type: 'party' },
]
/** The ready packages have lists of their own. */
const READY_COLUMNS = COLUMNS.filter((one) => !('list' in one))
const SOMEBODY = '00000000-0000-4000-8000-0000000000dd'
const VALUES: Readonly<Record<NewColumn['type'], unknown>> = {
  ...{ text: 'SECRET', number: 4.5, date: '2026-12-26', boolean: true },
  ...{ choice: 'option_1', user: SOMEBODY, party: THEM },
}
const OPTIONAL = ['tester', 'piece', 'zone', 'ways', 'size', 'span', 'made_on', 'remarks', 'gang']
const KINDS = ['client', 'subcontractor', 'third_party', 'any', 'main_contractor']

/** One that is not of the house: of another kind, or of a narrow scope; now and then it does not read the joints. */
function outsider(next: Random): object {
  const isNarrow = next() < 0.5
  const joint = ['read', ...some(next, ['create', 'update', 'export'], 0.5)]
  const reads = next() < 0.85 ? { joint } : {}
  const others = isNarrow ? { hand: ['read'] } : { plan: ['read'], piece: ['read'], hand: ['read'] }
  const names = next() < 0.3
  // a narrow role opens no joints: the plan, which each needs, is not open to it
  const records =
    isNarrow && 'joint' in reads ? { joint: joint.filter((a) => a !== 'create') } : reads
  const canAdd = 'joint' in records && (records.joint ?? []).includes('create')
  return role({
    label: named('somebody'),
    party_scope: isNarrow ? pick(next, ['own', 'assigned']) : 'all',
    party_kind: isNarrow ? pick(next, KINDS) : pick(next, KINDS.slice(0, 4)),
    records: { ...others, ...records },
    ...(names && !canAdd
      ? { visible_fields: { joint: some(next, OPTIONAL, 0.5) } }
      : { hidden_fields: { joint: some(next, OPTIONAL, 0.2) } }),
    readonly_fields: { joint: some(next, OPTIONAL, 0.2) },
  })
}

/**
 * A card without what an added column brings beside itself: the box of the added ones, which is there for it alone, and
 * a place among the first few fields under the number, which another one had.
 */
const besidesTheBox = (card: CardDefinition): object => ({
  ...{ ...card, header: null },
  tabs: card.tabs.map((tab) => ({ ...tab, boxes: tab.boxes.filter(({ id }) => id !== 'custom') })),
})

/**
 * What was said, without what is said of the added column: the column itself, its name in a list, its own options, and
 * that a day in it may be doubtful.
 */
function besidesTheField(text: string): unknown {
  // a column of a table and a field of a card by its path, one that a card is arranged with by its name
  const isOf = (node: unknown): boolean => {
    if (typeof node !== 'object' || node === null) return node === FIELD
    const { path, name } = node as { readonly path?: unknown; readonly name?: unknown }
    return path === FIELD || name === FIELD
  }
  const clean = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.filter((one) => !isOf(one)).map(clean)
    if (typeof node !== 'object' || node === null) return node
    return Object.fromEntries(
      Object.entries(node)
        .filter(([key]) => key !== FIELD && key !== LIST && key !== 'doubts')
        .map(([key, value]) => [key, clean(value)]),
    )
  }
  const told = clean(JSON.parse(text)) as { cards: readonly (CardDefinition | null)[] }
  return { ...told, cards: told.cards.map((card) => card && besidesTheBox(card)) }
}

describe('roles at random on the made-up table', () => {
  it('are told the same with the column and without it', () => {
    const [next, layouts] = [random(31), random(146)]
    let [compared, refused] = [0, 0]
    for (let round = 0; round < ROUNDS; round += 1) {
      const base = change(
        arranged(JOINTS, layouts),
        ...['one', 'two'].map((id) => ({ at: ['roles', id], set: outsider(next) })),
      )
      if (isOutdated(base)) {
        refused += 1
        continue
      }
      const at = `round ${String(round)}: ${JSON.stringify(get(base['roles'], 'one'))}`
      const place = (): string => pick(next, columnPlaces(base, 'joints') ?? []).after
      const column = pick(next, COLUMNS)
      const first = added(base, { ...column, after: place() }).definition
      const again = { ...pick(next, COLUMNS), label: 'Primer', field: OTHER_FIELD }
      const second = added(first, { ...again, after: FIELD }).definition
      const values = { zone: 'north', [FIELD]: VALUES[column.type], [OTHER_FIELD]: 'SECRET' }
      const other = planRenameColumn(second, { view: 'joints', field: FIELD, label: 'Varnish' })
      if (!other.ok) throw new Error(at)
      const away = gone(other.definition, FIELD)
      const [without, ...others] = [
        ...[base, first, second, other.definition],
        ...[away, returned(away, FIELD)],
      ].map(compiled)
      if (without === undefined) throw new Error(at)
      for (const roles of [['one'], ['two'], ['one', 'two']]) {
        const told = everythingToldTo(without, roles, 'joint', values)
        for (const one of others)
          expect(everythingToldTo(one, roles, 'joint', values), at).toBe(told)
        compared += 1
      }
    }
    expect(compared).toBeGreaterThan(ROUNDS)
    expect(refused).toBeLessThan(ROUNDS / 2)
  }, 120_000)

  it('are told nothing of a field that is added to a group (6b-5)', () => {
    const [next, layouts] = [random(650), random(651)]
    let compared = 0
    for (let round = 0; round < ROUNDS; round += 1) {
      // now and then the whole group stands in the lists of the role
      const withGroup = (one: object): object => {
        const list = pick(next, ['visible_fields', 'hidden_fields', 'readonly_fields', 'none'])
        const fields = (one as Record<string, { joint?: readonly string[] } | undefined>)[list]
        if (fields?.joint === undefined) return one
        return { ...one, [list]: { joint: [...fields.joint, 'sides'] } }
      }
      const base = change(
        arranged(JOINTS, layouts),
        ...['one', 'two'].map((id) => ({ at: ['roles', id], set: withGroup(outsider(next)) })),
      )
      if (isOutdated(base)) continue
      const at = `round ${String(round)}: ${JSON.stringify(get(base['roles'], 'one'))}`
      const { label } = COLUMN
      const column = { label, ...pick(next, COLUMNS) } as WithoutPlace
      const plan = planAddGroupField(
        base,
        { view: 'joints', group: 'sides', column },
        idsOf(FIELD),
        OWNER,
      )
      if (!plan.ok) throw new Error(`${at} ${plan.code}`)
      const [without, other] = [compiled(base), compiled(plan.definition)]
      const values = { zone: 'north', 'sides.heat': 'H1', [`sides.${FIELD}`]: 'SECRET' }
      const sides = { left: { heat: 'H1', [FIELD]: 'SECRET' } }
      /** The rights themselves, which nobody is sent, know the group as a whole too; what is sent of a row does not. */
      const say = (one: typeof without, roles: readonly string[]): readonly unknown[] => {
        const access = effectiveAccess(one.access, person(roles))
        const marks = (access.record('joint', 'read')?.permits ?? []).map(() => true as const)
        const parties = { owner: US, second: null, creator: US, assigned: true }
        const row =
          access.record('joint', 'update') &&
          writeTarget(access, ['joint', 'update'], { marks, parties })
        const told = everythingToldTo(one, roles, 'joint', values)
        const read = JSON.parse(everythingToldTo(one, roles, 'joint', { sides })) as JsonObject
        return [
          told.replaceAll(/(?<="writable":\[[^\]]*)"sides",/gu, ''),
          read['record'],
          row && writablePaths(access, 'joint', row),
        ]
      }
      for (const roles of [['one'], ['two'], ['one', 'two']]) {
        expect(say(other, roles), at).toEqual(say(without, roles))
        compared += 1
      }
    }
    expect(compared).toBeGreaterThan(ROUNDS)
  }, 120_000)

  it('are told nothing of the options of a column they do not see, whatever becomes of them', () => {
    const [next, layouts] = [random(631), random(632)]
    let compared = 0
    for (let round = 0; round < ROUNDS; round += 1) {
      const base = change(
        arranged(JOINTS, layouts),
        ...['one', 'two'].map((id) => ({ at: ['roles', id], set: outsider(next) })),
      )
      if (isOutdated(base)) continue
      const at = `round ${String(round)}: ${JSON.stringify(get(base['roles'], 'one'))}`
      const column = { type: 'choice' as const, options: ['SECRET day', 'SECRET night'] }
      const [first, id] = [added(base, column).definition, 'option_0123456789ab']
      const asked = {
        names: [{ option: 'option_1', label: 'SECRET dawn' }],
        added: ['SECRET dusk'],
      }
      const other = planEditOptions(
        first,
        { view: 'joints', field: FIELD, ...asked, closed: ['option_2'], opened: [] },
        [id],
      )
      if (!other.ok) throw new Error(at)
      const [without, edited] = [compiled(base), compiled(other.definition)]
      for (const roles of [['one'], ['two'], ['one', 'two']]) {
        const say = (one: typeof without): string =>
          everythingToldTo(one, roles, 'joint', { zone: 'north', [FIELD]: id })
        expect(say(edited), at).toBe(say(without))
        compared += 1
      }
    }
    expect(compared).toBeGreaterThan(ROUNDS)
  }, 120_000)

  it('are told of that column and of nothing else where it is opened to one of them', () => {
    const [next, layouts] = [random(612), random(613)]
    const rights = { see: 0, write: 0 }
    for (let round = 0; round < ROUNDS; round += 1) {
      const base = change(
        arranged(JOINTS, layouts),
        ...['one', 'two'].map((id) => ({ at: ['roles', id], set: outsider(next) })),
      )
      if (isOutdated(base)) continue
      const column = { ...pick(next, COLUMNS), label: 'Paint' }
      const { effect } = added(base, column)
      const isOne = ({ role: id }: OutsideRole): boolean => id === 'one'
      const offered = effect.outside.find(isOne)?.may ?? []
      // it does not read the joints
      if (offered.length === 0) continue
      const may = pick(next, offered)
      rights[may] += 1
      const at = `round ${String(round)}, ${may}: ${JSON.stringify(get(base['roles'], 'one'))}`
      const { definition } = added(base, { ...column, open: [{ role: 'one', may }] })
      const [without, opened] = [compiled(base), compiled(definition)]
      const values = { zone: 'north' }
      const say = (one: typeof without, roles: readonly string[], more: object = {}): string =>
        everythingToldTo(one, roles, 'joint', { ...values, ...more })
      const value = { [FIELD]: VALUES[column.type] }
      // the other one hears nothing, and whoever has both roles what the first gives
      expect(say(opened, ['two'], value), at).toBe(say(without, ['two'], value))
      const [is, was] = [opened, without].map((one) => besidesTheField(say(one, ['one'])))
      expect(is, at).toEqual(was)
      // with both roles the permit of the first is no longer contained in the other's, and is written beside it
      const both = [opened, without].map((one) => {
        const told = besidesTheField(say(one, ['one', 'two'])) as JsonObject
        return { ...told, rights: null }
      })
      expect(both[0], at).toEqual(both[1])
      for (const roles of [['one'], ['one', 'two']])
        expect(say(opened, roles), at).toMatch(/Paint/u)
      const update = accessOf(definition, 'one').record('joint', 'update')
      const create = accessOf(definition, 'one').record('joint', 'create')
      const isWritten = [update, create].some((grant) =>
        grant?.permits.some(({ writable }) => writable.has(FIELD)),
      )
      expect(isWritten, at).toBe(may === 'write')
    }
    expect(Math.min(rights.see, rights.write)).toBeGreaterThan(ROUNDS / 8)
  }, 120_000)

  it('are told nothing of a column that was open to them, once it is taken away', () => {
    const [next, layouts] = [random(143), random(147)]
    let told = 0
    for (let round = 0; round < ROUNDS; round += 1) {
      const base = change(arranged(JOINTS, layouts), { at: ['roles', 'one'], set: outsider(next) })
      if (isOutdated(base)) continue
      const values = { zone: 'north', span: 'SECRET' }
      const say = (definition: JsonObject): string =>
        everythingToldTo(compiled(definition), ['one'], 'joint', values)
      const away = gone(base, 'span')
      const at = `round ${String(round)}: ${JSON.stringify(get(base['roles'], 'one'))}`
      expect(say(away), at).toBe(say(withoutField(base, 'span') as JsonObject))
      expect(say(away)).not.toMatch(/SECRET|span en/u)
      expect(say(returned(away, 'span')), at).toBe(say(base))
      if (/span en/u.test(say(base))) told += 1
    }
    expect(told).toBeGreaterThan(ROUNDS / 8)
  }, 120_000)

  it('somebody of the house is told, so the comparison sees what there is to see', () => {
    const base = change(JOINTS, {
      at: ['roles', 'house'],
      set: role({
        label: named('house'),
        party_kind: 'main_contractor',
        records: { joint: ['read', 'update'] },
      }),
    })
    const values = { [FIELD]: 'SECRET' }
    const [without, one] = [base, added(base).definition].map((definition) =>
      everythingToldTo(compiled(definition), ['house'], 'joint', values),
    )
    expect(without).not.toMatch(/Paint|SECRET/u)
    expect(one).toMatch(/Paint/u)
    expect(one).toMatch(/SECRET/u)
  })
})

describe('the ready roles, on every table that is typed into', () => {
  const real = readRealDefinition()
  const outside = keys(real['roles']).filter((id) => isOutsideRole(get(real['roles'], id)))
  const tables = [...compileAccess(real).tables.values()].filter(({ edit }) => edit === 'inline')
  const without = compiled(real)
  const typeOf = (definition: JsonObject, view: string): string =>
    str(get(get(definition['views'], view), 'record_type')) ?? ''

  it.each([
    ['noi_no', 'NOI no'],
    ['noi_date', 'NOI date'],
  ])('%s of the weld log: gone as if it never was, and back as it was', (field, name) => {
    const view = 'weld_log_grid'
    const values = { [field]: 'SECRET' }
    const away = gone(real, field, view)
    const [is, never, back] = [
      ...[away, withoutField(real, field) as JsonObject, returned(away, field, view)],
    ].map(compiled)
    if (is === undefined || never === undefined || back === undefined) throw new Error(field)
    for (const roles of [...outside.map((id) => [id]), outside]) {
      const told = everythingToldTo(is, roles, 'weld', values)
      expect(told, roles.join(' ')).toBe(everythingToldTo(never, roles, 'weld', values))
      expect(told).not.toMatch(new RegExp(`SECRET|"${name}"`, 'u'))
      expect(everythingToldTo(back, roles, 'weld', values), roles.join(' ')).toBe(
        everythingToldTo(without, roles, 'weld', values),
      )
    }
    // they did see it, so there was something to take away
    expect(everythingToldTo(without, outside, 'weld', values)).toMatch(/SECRET/u)
  })

  it('there are six of them, and 25 tables', () => {
    expect([outside.length, tables.length]).toEqual([6, 25])
  })

  it.each(tables.map(({ id }) => id))('%s', (view) => {
    const next = random(view.length)
    const after = pick(next, columnPlaces(real, view, without.access) ?? []).after
    const column = pick(next, READY_COLUMNS)
    const one = compiled(added(real, { view, ...column, label: 'Zz paint', after }).definition)
    const values = { [FIELD]: VALUES[column.type] }
    const people = [...outside.map((id) => [id]), some(next, outside, 0.5), outside]
    for (const roles of people) {
      const type = typeOf(real, view)
      expect(everythingToldTo(one, roles, type, values), roles.join(' ')).toBe(
        everythingToldTo(without, roles, type, values),
      )
    }
  })
})
