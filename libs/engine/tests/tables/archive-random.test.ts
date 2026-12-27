// Columns go and come back while everything else goes on (decision 0031 §9, K24, K25): columns are added and called
// something else, roles are made, copied, changed and removed. What is expected is worked out by hand (archive-by-hand.ts).
// A long run: ARCHIVE_ROUNDS=400.
import { validateDefinition } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import {
  columnPlaces,
  compileAccess,
  planArchiveColumn,
  planRenameColumn,
  planRestoreColumn,
  planRoleChange,
} from '../../src/index.ts'
import type { RoleChange, RoleGrants } from '../../src/index.ts'
import { random } from '../db/random-world.ts'
import { change, person, role } from '../support.ts'
import { named } from '../view-fixture.ts'
import {
  afterGoing,
  afterReturn,
  dayOf,
  finds,
  isOfTheHouse,
  listsOf,
  rolesOf,
  whereAdded,
} from './archive-by-hand.ts'
import type { Day, Role, Three, Whole } from './archive-by-hand.ts'
import { added, JOINTS } from './support.ts'

const ROUNDS = Number(process.env['ARCHIVE_ROUNDS'] ?? 25)
const STEPS = 14
const OWNER = person([], { accountOwner: true, isMember: false, partyId: null, people: 'owner' })

/** Of the package, and used by nothing. */
const FREE = ['ways', 'span', 'made_on', 'remarks', 'boss', 'photo', 'volume', 'serial']
const NAMED = [...FREE, 'size', 'zone', 'tester']
const LISTS = {
  'joints columns': ['views', 'joints', 'columns'],
  'joints filters': ['views', 'joints', 'filters'],
  'other columns': ['views', 'other', 'columns'],
  'form fields': ['views', 'form', 'sections', 1, 'fields'],
} as const
type ListName = keyof typeof LISTS
const NAMES = Object.keys(LISTS) as ListName[]

const jobs = { module: 'jobs', record_type: 'joint' }
const BASE = change(
  JOINTS,
  { at: ['views', 'joints', 'filters'], set: ['span', 'zone', 'made_on', 'ways'] },
  {
    at: ['views', 'other'],
    set: {
      ...{ ...jobs, type: 'grid', label: named('other'), edit: 'inline' },
      columns: ['volume', 'span', 'joint_no', 'remarks', 'group:sides', 'ways', 'made_on'],
    },
  },
  { at: ['modules', 'jobs', 'menu'], set: ['joints', 'other'] },
  {
    at: ['views', 'form'],
    set: {
      ...{ ...jobs, type: 'form', label: named('form') },
      sections: [
        { label: named('a'), fields: ['joint_no'] },
        { label: named('b'), fields: ['made_on', 'span', 'grade', 'remarks'] },
      ],
    },
  },
  {
    at: ['roles', 'chief'],
    set: role({
      ...{ label: named('chief'), party_kind: 'main_contractor', definition: 'edit' },
      ...{ manage_users: true, records: { joint: ['read', 'update'], plan: ['read'] } },
    }),
  },
)

interface World {
  readonly definition: JsonObject
  /** Every list with all that ever stood in it. */
  readonly whole: Readonly<Record<ListName, Whole>>
  readonly away: Readonly<Record<string, { readonly roles: Readonly<Record<string, Day>> }>>
}

const listIn = (definition: JsonObject, name: ListName): readonly string[] =>
  LISTS[name].reduce<unknown>(
    (node, key) => (node as Record<string | number, unknown>)[key],
    definition,
  ) as readonly string[]

const isAdded = (field: string): boolean => field.startsWith('field_')
const settled = (three: Three): unknown =>
  Object.fromEntries(
    Object.entries(three).map(([key, list]: [string, readonly string[] | null]) => [
      key,
      list?.toSorted() ?? null,
    ]),
  )
/** What each role sees and writes of everything but the field. */
const othersOf = (definition: JsonObject, field: string): unknown =>
  [...compileAccess(definition).roles].map(([id, one]) => [
    id,
    [...(one?.records ?? [])].map(([type, { visible, writable }]) => [
      type,
      ...[visible, writable].map((all) =>
        [...all].filter((path) => type !== 'joint' || path !== field).toSorted(),
      ),
    ]),
  ])

const withoutLists = (one: Role): unknown =>
  Object.fromEntries(
    Object.entries(one).filter(
      ([key]) => !['hidden_fields', 'readonly_fields', 'visible_fields'].includes(key),
    ),
  )

function expectLists({ definition, whole, away }: World, at: string): void {
  for (const name of NAMES)
    expect(listIn(definition, name), `${at}: ${name}`).toEqual(
      whole[name].filter((entry) => !Object.hasOwn(away, entry)),
    )
}
function expectRoles(
  { before, after }: { readonly before: JsonObject; readonly after: JsonObject },
  field: string,
  expected: (role: Role, id: string) => Three,
  at: string,
): void {
  expect(Object.keys(rolesOf(after)), at).toEqual(Object.keys(rolesOf(before)))
  for (const [id, one] of Object.entries(rolesOf(before))) {
    const now = rolesOf(after)[id] as Role
    expect(settled(listsOf(now)), `${at}: ${id} ${JSON.stringify(one)}`).toEqual(
      settled(expected(one, id)),
    )
    expect(withoutLists(now), at).toEqual(withoutLists(one))
  }
  expect(othersOf(after, field), at).toEqual(othersOf(before, field))
}

function goes(world: World, field: string, at: string): World {
  const { definition: before } = world
  const plan = planArchiveColumn(before, { view: 'joints', field })
  if (!plan.ok) throw new Error(`${at}: ${JSON.stringify(plan)}`)
  const after = plan.definition
  const next = {
    ...world,
    definition: after,
    away: { ...world.away, [field]: { roles: dayOf(before, field) } },
  }
  expectLists(next, at)
  expectRoles({ before, after }, field, (one) => afterGoing(one, field), at)
  return next
}

function comesBack(world: World, field: string, at: string): World {
  const { definition: before, away } = world
  const { [field]: day, ...others } = away
  const plan = planRestoreColumn(before, { view: 'joints', field })
  if (!plan.ok || day === undefined) throw new Error(`${at}: ${JSON.stringify(plan)}`)
  const after = plan.definition
  const next = { ...world, definition: after, away: others }
  expectLists(next, at)
  expectRoles(
    { before, after },
    field,
    (one, id) => afterReturn(one, day.roles[id], field, isAdded(field)),
    at,
  )
  const access = compileAccess(after)
  for (const [id, one] of Object.entries(rolesOf(after))) {
    const was = day.roles[id]
    const finds_ = finds(one, listsOf(one), field)
    // the two sentences everything here is about, asked of the rights themselves
    const record = access.roles.get(id)?.records.get('joint')
    const isSeen = record?.actions.has('read') === true && record.visible.has(field)
    if (!isOfTheHouse(one) && was?.found !== true)
      expect(isSeen && record.hasModule, `${at}: ${id} is given it`).toBe(false)
    const wasClosed =
      was?.had.hidden?.includes(field) === true ||
      (was !== undefined && was.had.shown !== null && !was.had.shown.includes(field))
    const reads = one.modules.includes('jobs') && (one.records['joint'] ?? []).includes('read')
    if (isOfTheHouse(one) && !wasClosed && reads && field !== 'volume')
      expect(finds_ && isSeen, `${at}: ${id} is kept from it`).toBe(true)
  }
  return next
}

describe('columns that go and come back at random', () => {
  it('are where they stood and seen by whom they were seen', () => {
    const next = random(143)
    const chance = (share: number): boolean => next() < share
    const pick = <T>(all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
    const some = <T>(all: readonly T[], share: number): readonly T[] =>
      all.filter(() => chance(share))
    const counts: Record<string, number> = {}
    let [names, ids] = [0, 0]

    const liveFields = ({ definition }: World): readonly string[] =>
      Object.keys(
        (definition['record_types'] as Record<string, { fields: object }>)['joint']?.fields ?? {},
      )
    const goingOf = (world: World): readonly string[] =>
      liveFields(world).filter((field) => FREE.includes(field) || isAdded(field))

    function grantsOf(world: World): RoleGrants {
      const fields = liveFields(world).filter((one) => NAMED.includes(one) || isAdded(one))
      const joint = chance(0.7) ? ['read', ...some(['update', 'export'], 0.4)] : []
      const isNarrow = chance(0.25)
      const shown = some(fields, 0.6)
      return {
        party_scope: isNarrow ? pick(['own', 'assigned']) : 'all',
        modules: chance(0.85) ? ['jobs', 'papers', 'site'] : ['papers'],
        records: {
          ...(isNarrow ? {} : { plan: ['read'] }),
          ...(joint.length > 0 ? { joint } : {}),
        },
        ...(chance(0.6) ? { hidden_fields: { joint: some(fields, 0.25) } } : {}),
        ...(chance(0.4) ? { readonly_fields: { joint: some(fields, 0.3) } } : {}),
        // what is worked out from a hidden field is in no list of those that are shown
        ...(chance(0.4)
          ? { visible_fields: { joint: shown.filter((one) => one !== 'volume') } }
          : {}),
        ...{ definition: 'none', ai_spend: false, manage_users: false },
      } as RoleGrants
    }
    function roleChange(world: World): RoleChange {
      const others = Object.keys(rolesOf(world.definition)).filter((id) => id !== 'chief')
      const made = others.filter((id) => id.startsWith('role_'))
      const text = `Role ${String((names += 1))}`
      const label = { tr: text, en: text }
      const kind = next()
      if (kind < 0.35 || made.length === 0)
        return {
          ...{ kind: 'create', label, grants: grantsOf(world) },
          party_kind: chance(0.4) ? 'main_contractor' : pick(['client', 'any', 'subcontractor']),
        }
      if (kind < 0.55) return { kind: 'copy', from: pick(others), label }
      if (kind < 0.9) return { kind: 'grants', role: pick(made), grants: grantsOf(world) }
      return { kind: 'remove', role: pick(made) }
    }

    function step(world: World, at: string): World {
      const [going, coming] = [goingOf(world), Object.keys(world.away)]
      const count = (what: string): void => {
        counts[what] = (counts[what] ?? 0) + 1
      }
      const kind = next()
      if (kind < 0.25 && going.length > 0) {
        count('gone')
        return goes(world, pick(going), at)
      }
      if (kind < 0.45 && coming.length > 0) {
        count('back')
        return comesBack(world, pick(coming), at)
      }
      if (kind < 0.55) {
        const after = pick(columnPlaces(world.definition, 'joints') ?? []).after
        const field = `field_${(ids += 1).toString(16).padStart(12, '0')}`
        const { definition } = added(world.definition, {
          ...{ after, field, label: `Column ${String((names += 1))}` },
        })
        count('added')
        const away = new Set(Object.keys(world.away))
        const columns = world.whole['joints columns']
        const whole = {
          ...world.whole,
          'joints columns': columns.toSpliced(whereAdded(columns, after, away), 0, field),
          'joints filters': [...world.whole['joints filters'], field],
        }
        const made = { ...world, definition, whole }
        expectLists(made, at)
        return made
      }
      if (kind < 0.62 && going.length > 0) {
        const label = `Column ${String((names += 1))}`
        const plan = planRenameColumn(world.definition, {
          ...{ view: 'joints', field: pick(going), label },
        })
        if (!plan.ok) throw new Error(`${at}: ${JSON.stringify(plan)}`)
        count('renamed')
        return { ...world, definition: plan.definition }
      }
      const asked = roleChange(world)
      const newRole = `role_${String((ids += 1))}`
      const plan = planRoleChange(world.definition, asked, { person: OWNER, newRole })
      count(plan.ok ? asked.kind : 'refused')
      return plan.ok ? { ...world, definition: plan.definition } : world
    }

    expect(validateDefinition(BASE)).toEqual([])
    for (let round = 0; round < ROUNDS; round += 1) {
      const at = (i: number | string): string => `round ${String(round)}, step ${String(i)}`
      let world: World = {
        definition: BASE,
        whole: Object.fromEntries(NAMES.map((name) => [name, listIn(BASE, name)])) as never,
        away: {},
      }
      for (let i = 0; i < STEPS; i += 1) world = step(world, at(i))
      while (Object.keys(world.away).length > 0)
        world = comesBack(world, pick(Object.keys(world.away)), at('end'))
      expect(get(get(world.definition['record_types'], 'joint'), 'archived_fields')).toBeUndefined()
    }
    expect(Math.min(...Object.values(counts))).toBeGreaterThan(0)
    expect(Object.keys(counts).toSorted()).toEqual(
      expect.arrayContaining([
        'added',
        'back',
        'copy',
        'create',
        'gone',
        'grants',
        'remove',
        'renamed',
      ]),
    )
    expect(counts['refused'] ?? 0).toBeLessThan((counts['create'] ?? 0) + (counts['grants'] ?? 0))
  }, 1_800_000)
})
