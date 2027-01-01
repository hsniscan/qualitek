// What may stand and may be wrong (decision 0034 §4c, X45), against a real database. The rules and the types are made
// up. By hand first, then random: what the records say of themselves when they are read is what the filter finds.
import { randomUUID } from 'node:crypto'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AHEAD, clockAt, compileAccess, compileRecords, evaluate } from '../../src/index.ts'
import type { CompiledRecords } from '../../src/index.ts'
import { ownField } from '../../src/records/model/paths.ts'
import { storedValue } from '../../src/records/model/stored.ts'
import type { PartField } from '../../src/records/model/types.ts'
import { f } from '../records/made-up.ts'
import { change, role } from '../support.ts'
import { count, list, LIST_DEFINITION, listAccess, rowsOfPage } from './list-world.ts'
import type { Lister } from './list-world.ts'
import { random } from './random-world.ts'
import type { Random } from './random-world.ts'
import { openTestDatabase, record } from './world.ts'
import type { TestDatabase, TestRecord, World } from './world.ts'

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

const label = { tr: 'x', en: 'x' }
const things = (more: object): object =>
  role({ records: { thing: ['read', 'delete'], box: ['read'], part: ['read'] }, ...more })
const day = (name: string): object => ({
  at: ['record_types', 'thing', 'fields', name],
  set: f('date', { happened: true }),
})
const BASE = change(
  LIST_DEFINITION,
  ...(['begun', 'ended'].map(day) as { at: string[]; set: object }[]),
  {
    at: ['record_types', 'thing', 'field_groups', 'ends', 'fields', 'made'],
    set: f('date', { happened: true }),
  },
  { at: ['project', 'settings', 'most'], set: { label, type: 'number', value: 60 } },
  { at: ['roles', 'everybody'], set: things({}) },
  { at: ['roles', 'own_all'], set: things({ party_scope: 'own' }) },
  { at: ['roles', 'no_begun'], set: things({ hidden_fields: { thing: ['begun'] } }) },
  {
    at: ['roles', 'own_no_weight'],
    set: things({ party_scope: 'own', hidden_fields: { thing: ['weight'] } }),
  },
)

interface Rule {
  readonly id: string
  readonly check: object
  readonly when?: object
  readonly else?: string
  readonly on?: readonly string[]
}
const withRules = (rules: readonly Rule[]): JsonObject =>
  change(BASE, {
    at: ['rules'],
    set: rules.map((rule) => ({
      ...{ module: 'jobs', label, on: ['create', 'update'], record_type: 'thing', else: 'warn' },
      ...{ message: label, ...rule },
    })),
  })
interface Made {
  readonly models: CompiledRecords
  readonly who: (roles: readonly string[], partyId?: string) => Lister
}
function made(definition: JsonObject): Made {
  const [models, access] = [compileRecords(definition), compileAccess(definition)]
  return {
    models,
    who: (roles, partyId = randomUUID()) => ({
      ...{ access: listAccess(roles, { partyId }, access), userId: randomUUID(), models },
    }),
  }
}

const filled = (...fields: string[]): object => ({
  all: fields.map((field) => ({ field, is_not: null })),
})
const RULES: readonly Rule[] = [
  { id: 'in_turn', when: filled('begun', 'ended'), check: { field: 'ended', gte: 'this.begun' } },
  {
    id: 'weighs',
    when: filled('weight'),
    check: {
      all: [
        { field: 'weight', gt: 0 },
        { field: 'weight', lte: 'settings.most' },
      ],
    },
  },
]
const COLUMNS = ['begun', 'ended', 'weight', 'left.made']
/** Far from today whatever the zone. */
const [PAST, LATER, SOON] = ['2020-01-01', '2020-01-02', '2199-01-01']

const project = async (us: string, them: string): Promise<World> =>
  db.project([us, them].map((id) => ({ id, kind: 'subcontractor' })))

/** What the rows of the page say, and that each filter finds those rows and counts them. */
async function agreed(
  world: World,
  who: Lister,
  columns: readonly string[],
  { bin = false, paths = columns }: { bin?: boolean; paths?: readonly string[] } = {},
): Promise<ReadonlyMap<string, readonly string[]>> {
  return db.inScope(world, async (tx) => {
    const said = new Map(
      rowsOfPage(await list(tx, world, who, { columns, bin })).map(({ id, doubts = [] }) => [
        id,
        doubts.map(({ path, rule }) => `${path} ${rule}`).sort(),
      ]),
    )
    const doubtful = [...said].filter(([, all]) => all.length > 0).map(([id]) => id)
    const found = rowsOfPage(await list(tx, world, who, { filter: { has_doubt: true }, bin }))
    expect(found.map(({ id }) => id).sort()).toEqual(doubtful.sort())
    expect(await count(tx, world, who, { filter: { has_doubt: true }, bin })).toEqual({
      ok: true,
      count: doubtful.length,
    })
    for (const path of paths) {
      const page = await list(tx, world, who, { filter: { has_doubt: path }, bin })
      // not seen on every record: such a field is asked about by nobody
      if (!page.ok) {
        expect(page).toEqual(await list(tx, world, who, { filter: { has_doubt: 'gone' }, bin }))
        continue
      }
      const at = [...said].filter(([, all]) => all.some((one) => one.startsWith(`${path} `)))
      expect(page.rows.map(({ id }) => id).sort(), path).toEqual(at.map(([id]) => id).sort())
    }
    return said
  })
}

describe('a value that may be wrong', () => {
  const { who } = made(withRules(RULES))
  let [us, them] = ['', '']
  beforeEach(() => {
    ;[us, them] = [randomUUID(), randomUUID()]
  })
  const thing = (data: object, party = us): TestRecord =>
    record('thing', { party, data: data as TestRecord['data'] })

  it('is marked and found, and one that is right or empty is not (X45)', async () => {
    const world = await project(us, them)
    const all = [
      thing({ begun: LATER, ended: PAST }),
      thing({ begun: PAST, ended: LATER, weight: 60 }),
      thing({ begun: SOON }),
      thing({ weight: 600 }),
      thing({ weight: 0, left: 1, ends: { left: { made: SOON } } }),
      thing({ ended: LATER, $text: { begun: '32.13.2020' } }),
      // left from another definition: no value of the field, and so no doubt
      thing({ begun: 'x', ended: PAST, weight: '600' }),
    ]
    await db.add(world, all)
    const said = await agreed(world, who(['everybody']), COLUMNS)
    expect(all.map(({ id }) => said.get(id))).toEqual([
      ['ended in_turn'],
      [],
      [`begun ${AHEAD}`],
      ['weight weighs'],
      [`left.made ${AHEAD}`, 'weight weighs'],
      [],
      [],
    ])
    await db.inScope(world, async (tx) => {
      const keep = { not: { has_doubt: true } }
      const page = await list(tx, world, who(['everybody']), { filter: keep })
      expect(rowsOfPage(page)).toHaveLength(3)
      // only of the fields that were asked for
      const [first] = rowsOfPage(
        await list(tx, world, who(['everybody']), {
          ...{ columns: ['begun'], filter: { has_doubt: 'ended' } },
        }),
      )
      expect(first).toMatchObject({ id: all[0]?.id })
      expect(first).not.toHaveProperty('doubts')
    })
  })

  it('is told to nobody who does not see every field that is asked, nor found, nor counted', async () => {
    const world = await project(us, them)
    const [ours, theirs] = [
      thing({ begun: LATER, ended: PAST, weight: 600 }),
      thing({ begun: LATER, ended: PAST, weight: 600 }, them),
    ]
    await db.add(world, [ours, theirs, thing({ begun: LATER, ended: PAST }, them)])
    const asks = async (roles: string[]): Promise<readonly unknown[]> => {
      const said = await agreed(
        world,
        who(roles, us),
        COLUMNS.filter((c) => !hides(roles, c)),
      )
      return [said.get(ours.id), said.get(theirs.id)]
    }
    const hides = (roles: string[], column: string): boolean =>
      (roles.length === 1 && roles[0] === 'no_begun' && column === 'begun') ||
      (roles[0] === 'own_no_weight' && column === 'weight')
    const both = ['ended in_turn', 'weight weighs']
    expect(await asks(['everybody'])).toEqual([both, both])
    // of one company: the record of the others is not there
    expect(await asks(['own_all'])).toEqual([both, undefined])
    // the end is seen and the beginning is not
    expect(await asks(['no_begun'])).toEqual([['weight weighs'], ['weight weighs']])
    expect(await asks(['own_no_weight'])).toEqual([['ended in_turn'], undefined])
    // one role shows the beginning on their own records, the other everything else on every record
    expect(await asks(['own_all', 'no_begun'])).toEqual([both, ['weight weighs']])
    await db.inScope(world, async (tx) => {
      const blind = who(['no_begun'], us)
      const ask = (filter: object): Promise<unknown> => count(tx, world, blind, { filter })
      // a field they see answers that nothing is doubtful there, one they do not see as one that is none
      expect(await ask({ has_doubt: 'ended' })).toEqual({ ok: true, count: 0 })
      expect(await ask({ has_doubt: 'begun' })).toEqual({ ok: false, code: 'unknown_field' })
      expect(await ask({ has_doubt: 'gone' })).toEqual({ ok: false, code: 'unknown_field' })
    })
  })

  it('hangs on the day at the project, not on that of the server', async () => {
    // 25 hours apart: whatever time it is, there is a day that has come at one of them only
    const [east, west] = ['Pacific/Kiritimati', 'Pacific/Pago_Pago']
    const today = clockAt(new Date(), east).today
    const of = async (timezone: string): Promise<unknown> => {
      const world = await project(randomUUID(), randomUUID())
      await db.owner.query('update project set timezone = $2 where id = $1', [
        world.projectId,
        timezone,
      ])
      const one = record('thing', { data: { begun: today } })
      await db.add(world, [one])
      return (await agreed(world, who(['everybody']), COLUMNS)).get(one.id)
    }
    expect([await of(east), await of(west)]).toEqual([[], [`begun ${AHEAD}`]])
  })

  it('is what a rule for other times, or one that stops the writing, does not say', () => {
    const [first] = RULES as [Rule]
    const others: readonly Rule[] = [
      { ...first, id: 'stops', else: 'block' },
      { ...first, id: 'by_step', on: ['step:flow:submit'] },
      // of another record, and of a value nobody knows
      { id: 'past_link', check: { field: 'twin.weight', gt: 1 } },
      { id: 'no_setting', check: { field: 'weight', lt: 'settings.gone' } },
      // texts have no order, and a number is no text
      { id: 'texts', check: { field: 'mark', gt: 'a' } },
      { id: 'mixed', check: { field: 'weight', is: 'this.mark' } },
      { id: 'people', check: { field: 'by', is_not: null } },
    ]
    const { models } = made(withRules([first, ...others]))
    const rules = models.doubts.get('thing')?.map(({ rule }) => rule)
    expect([...new Set(rules)]).toEqual(['in_turn', AHEAD])
    expect(compileRecords(LIST_DEFINITION).doubts.size).toBe(0)
  })
})

// ----------------------------------------------------------------------------- at random
const picker =
  (next: Random) =>
  <T>(all: readonly T[]): T =>
    all[Math.floor(next() * all.length)] as T
const ZONES = ['Europe/Istanbul', 'Europe/Berlin', 'America/St_Johns']
const DAYS = ['2026-03-28', '2026-03-29', '2026-03-30', '1900-01-01', SOON]
const VALUES: Readonly<Record<string, readonly JsonValue[]>> = {
  ...{ begun: DAYS, ended: DAYS, day: DAYS },
  moment: ['2026-03-28T20:59:59.999Z', '2026-03-28T21:00:00.000Z', '2026-03-29T22:00:00.000Z'],
  ...{ weight: [0, 0.1, 5, 60, 99], any_number: [-3.5, 0, 5, 60], sure: [true, false] },
  ...{ colour: ['red', 'blue'], colours: [['red'], ['blue', 'red'], ['blue']] },
  ...{ mark: ['a', 'b', 'Çİ'], remark: ['a', 'b', 'ci'] },
}
const FIELDS = Object.keys(VALUES)
const STRANGE: readonly JsonValue[] = ['x', '', 7, true, null, ['red'], [], '2026-02-30', { a: 1 }]
const OPS = ['is', 'is_not', 'in', 'gt', 'gte', 'lt', 'lte', 'contains']
const ALIKE = [
  ['begun', 'ended', 'day', 'moment'],
  ['weight', 'any_number'],
  ['colour', 'colours'],
  ['mark', 'remark'],
  ['sure'],
]

function conditionOf(next: Random, depth = 1): object {
  const pick = picker(next)
  if (depth < 3 && next() < 0.4) {
    const inner = (): object => conditionOf(next, depth + 1)
    const op = pick(['all', 'any', 'not'])
    return op === 'not' ? { not: inner() } : { [op]: [inner(), inner()] }
  }
  const field = pick(FIELDS)
  const op = pick(OPS)
  const values = VALUES[field] ?? []
  const valueOf = (): JsonValue => {
    const n = next()
    if (n < 0.1) return null
    if (n < 0.65) return `this.${pick(ALIKE.find((all) => all.includes(field)) ?? [])}`
    if (n < 0.75 && ALIKE[0]?.includes(field) === true) return 'today'
    const value = pick(values)
    return Array.isArray(value) ? (value[0] as JsonValue) : value
  }
  return { field, [op]: op === 'in' ? [valueOf(), valueOf()] : valueOf() }
}

const fieldsIn = (c: unknown): readonly string[] => {
  if (typeof c === 'string') return c.startsWith('this.') ? [c.slice(5)] : []
  if (typeof c !== 'object' || c === null) return []
  return Object.entries(c).flatMap(([name, one]) =>
    name === 'field' ? [one as string] : fieldsIn(one),
  )
}

/** Which fields a person of `us` does not see of a record, by hand; null: the record itself. */
const PEOPLE: readonly {
  readonly roles: readonly string[]
  readonly hidden: (isOurs: boolean) => readonly string[] | null
}[] = [
  { roles: ['everybody'], hidden: () => [] },
  { roles: ['own_no_weight'], hidden: (isOurs) => (isOurs ? ['weight'] : null) },
  { roles: ['own_all', 'no_begun'], hidden: (isOurs) => (isOurs ? [] : ['begun']) },
]

const WORLDS = Number(process.env['DOUBT_WORLDS'] ?? 3)
it('of random rules the records say what evaluate says, and the filter finds the same', async () => {
  const totals = { rules: 0, doubts: 0, clean: 0, unseen: 0, approved: 0 }
  for (let seed = 1; seed <= WORLDS; seed += 1) {
    const next = random(seed * 6_151)
    const pick = picker(next)
    const [us, them] = [randomUUID(), randomUUID()]
    const world = await project(us, them)
    const timeZone = ZONES[seed % ZONES.length] ?? 'UTC'
    await db.owner.query('update project set timezone = $2 where id = $1', [
      world.projectId,
      timeZone,
    ])
    const some = (values: readonly JsonValue[]): JsonValue | undefined => {
      const n = next()
      if (n < 0.2) return undefined
      return n < 0.3 ? pick(STRANGE) : pick(values)
    }
    const all = Array.from({ length: 60 }, () => {
      const data = Object.fromEntries(FIELDS.map((name) => [name, some(VALUES[name] ?? [])]))
      const ends = { left: { made: some(DAYS) } }
      return record('thing', {
        party: pick([us, them]),
        data: JSON.parse(JSON.stringify({ ...data, ends })) as TestRecord['data'],
        deleted: next() < 0.15,
      })
    })
    await db.add(world, all)
    const clock = clockAt(new Date(), timeZone)
    for (let n = 0; n < 25; n += 1) {
      const rules = Array.from({ length: 3 }, (_v, i): Rule => ({
        ...{ id: `rule_${String(i)}`, check: conditionOf(next) },
        ...(next() < 0.5 ? { when: conditionOf(next) } : {}),
      }))
      const { models, who } = made(withRules(rules))
      const model = models.types.get('thing')
      const doubts = models.doubts.get('thing') ?? []
      totals.rules += new Set(doubts.map(({ rule }) => rule)).size - 1
      // approvals that hold, that are of another day, of another condition, or lack a value
      const isHeld = new Map<string, ReadonlySet<string>>()
      for (const r of all) {
        const given = doubts.flatMap((doubt) => {
          const n = next()
          if (n < 0.5) return []
          const data = r.data as JsonObject
          const copy = Object.fromEntries(
            doubt.asks.map(({ path }) => [
              path,
              (path === 'left.made'
                ? (data['ends'] as { left?: { made?: JsonValue } } | undefined)?.left?.made
                : data[path]) ?? null,
            ]),
          )
          const held = { ...copy, $when: doubt.digest }
          const [first = ''] = Object.keys(copy)
          if (n < 0.8) return [{ key: doubt.key, copy: held, holds: true }]
          if (n < 0.87) return [{ key: doubt.key, copy: { ...held, $when: 'x' }, holds: false }]
          if (n < 0.94) return [{ key: doubt.key, copy: { ...held, [first]: 'x y' }, holds: false }]
          const less = Object.fromEntries(Object.entries(held).filter(([name]) => name !== first))
          return [{ key: doubt.key, copy: less, holds: false }]
        })
        isHeld.set(r.id, new Set(given.flatMap(({ key, holds }) => (holds ? [key] : []))))
        const oks = Object.fromEntries(given.map(({ key, copy }) => [key, copy]))
        await db.owner.query(`update record set data = (data - '$ok') || $2::jsonb where id = $1`, [
          r.id,
          JSON.stringify(given.length === 0 ? {} : { $ok: oks }),
        ])
      }
      const asksOf = (rule: string, paths: readonly string[]): readonly string[] =>
        rule === AHEAD ? paths : fieldsIn(rules.find(({ id }) => id === rule))
      const person = pick(PEOPLE)
      const text = JSON.stringify([seed, person.roles, rules])
      const closed = person.hidden(true) ?? []
      const seen = FIELDS.filter((name) => !closed.includes(name))
      for (const bin of [false, true]) {
        const columns = [...seen, 'left.made']
        const paths = [pick(columns), pick(columns)]
        const said = await agreed(world, who(person.roles, us), columns, { bin, paths })
        for (const r of all.filter(({ deleted }) => deleted === bin)) {
          const hidden = person.hidden(r.party === us)
          if (hidden === null) {
            expect(said.has(r.id), text).toBe(false)
            continue
          }
          const read = (path: string): JsonValue | null => {
            const field = (model && ownField(model, path))?.field as PartField
            const data = r.data as Record<string, JsonValue>
            const ends = data['ends'] as { left?: { made?: JsonValue } } | undefined
            return storedValue(field, path === 'left.made' ? ends?.left?.made : data[path])
          }
          const expected = doubts.flatMap(({ rule, key, paths, when }) => {
            if (evaluate(when, { read, clock }) !== true) return []
            if (asksOf(rule, paths).some((path) => hidden.includes(path))) {
              totals.unseen += 1
              return []
            }
            if (isHeld.get(r.id)?.has(key) === true) {
              totals.approved += 1
              return []
            }
            return paths.map((path) => `${path} ${rule}`)
          })
          expect(said.get(r.id), text).toEqual(expected.sort())
          if (expected.some((one) => !one.endsWith(AHEAD))) totals.doubts += 1
          else totals.clean += 1
        }
      }
    }
  }
  expect(totals.rules).toBeGreaterThan(60)
  expect(totals.doubts).toBeGreaterThan(300)
  expect(totals.clean).toBeGreaterThan(300)
  expect(totals.unseen).toBeGreaterThan(50)
  expect(totals.approved).toBeGreaterThan(100)
})
