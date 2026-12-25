// What a number that is not there may have been meant to be (decision 0024 §10.4, §7 S10). What the person does not see
// is not there: the answer is the one of a project that never had it, whatever stands between the numbers they see.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { nearNumbers } from '../../src/index.ts'
import type { FieldOption, NearNumbers, OptionsRefused, TextAsked } from '../../src/index.ts'
import { nearByHand, nearReader, numberOf, seesNear, textsOf } from './near-by-hand.ts'
import type { Near, NearAnswer } from './near-by-hand.ts'
import { numbered } from './numbers-world.ts'
import type { Numbered } from './numbers-world.ts'
import { random } from './random-world.ts'
import type { Random } from './random-world.ts'
import { addPeople, nameParty } from './read-world.ts'
import { link, openTestDatabase } from './world.ts'
import type { TestDatabase, World } from './world.ts'

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

interface Place {
  readonly world: World
  readonly us: string
  readonly them: string
  readonly who: (name: Near['role']) => Near
}
async function newPlace(): Promise<Place> {
  const [us, them, me] = [randomUUID(), randomUUID(), randomUUID()]
  const world = await db.project([us, them].map((id) => ({ id, kind: 'subcontractor' })))
  await nameParty(db.owner, us, 'us_co', 'Örnek İnşaat')
  await nameParty(db.owner, them, 'them_co', 'Rakip Yapı')
  await addPeople(db.owner, world, [{ id: me, name: 'Ben Kendim', party: us }])
  return { world, us, them, who: (role) => ({ role, us, me }) }
}
const add = ({ world }: Place, records: readonly Numbered[]): Promise<void> =>
  db.add(
    world,
    records,
    records.flatMap((r) => (r.on === null ? [] : [link(r, 'plan', r.on)])),
  )
const plan = (no: string, party: string, more = {}): Numbered =>
  numbered('plan', [no], [], { party, ...more })
const piece = (on: Numbered, no: string, party: string, more = {}): Numbered =>
  numbered('piece', [no], [], { on, party, ...more })

function near(
  { world }: Place,
  who: Near,
  field: string,
  asked: TextAsked | string,
): Promise<NearNumbers | OptionsRefused> {
  const reader = nearReader(world, who)
  const grant = reader.access.record('joint', 'read')
  if (grant === null) throw new Error('no grant')
  const request = { field, near: typeof asked === 'string' ? { text: asked } : asked }
  return db.inScope(world, (tx) => nearNumbers(tx, reader, grant, request))
}
async function told(...asked: Parameters<typeof near>): Promise<NearNumbers> {
  const found = await near(...asked)
  if (!found.ok) throw new Error(found.code)
  return found
}
const labels = (options: readonly FieldOption[]): readonly string[] =>
  options.map(({ label }) => label)
/** Without the ids: two projects have none in common. */
const saidIn = ({ same, meant, like }: NearNumbers): readonly unknown[] => [
  ...[labels(same), labels(meant), like],
]

describe('a number of a plan', () => {
  let place: Place
  beforeAll(async () => {
    place = await newPlace()
    const { us, them } = place
    await add(place, [
      ...['ISO-01012', 'ISO-01013', 'ISO-01014', 'L|1-20'].map((no) => plan(no, us)),
      plan('ISO-02000', them),
      plan('ISO-03000', us, { deleted: true }),
    ])
  })

  it.each([
    ['ISO-1013', [['ISO-01013'], [], null]],
    ['İSO–1013', [['ISO-01013'], [], null]],
    ['  iso 01013 ', [['ISO-01013'], [], null]],
    ['1013', [[], ['ISO-01013'], null]],
    ['IOS-01013', [[], ['ISO-01013'], null]],
    ['ISO-01031', [[], [], null]],
    ['L 1-20', [[], ['L|1-20'], null]],
    ['l|1 - 020', [['L|1-20'], [], null]],
    ['', [[], [], null]],
    [' . ', [[], [], null]],
  ])('%j is told of what the person sees', async (text, answer) => {
    expect(saidIn(await told(place, place.who('all'), 'plan', text))).toEqual(answer)
  })

  it('shows one that is near where it looks like none', async () => {
    const { like } = await told(place, place.who('all'), 'plan', 'ISO-010133')
    expect(['ISO-01012', 'ISO-01013', 'ISO-01014']).toContain(like)
  })

  it('of somebody else is not told, nor one that is deleted', async () => {
    const all = await told(place, place.who('all'), 'plan', 'ISO-2000')
    expect(labels(all.same)).toEqual(['ISO-02000'])
    // told as ISO-2001 is, which is nobody's
    const own = place.who('own')
    expect(saidIn(await told(place, own, 'plan', 'ISO-2000'))).toEqual(
      saidIn(await told(place, own, 'plan', 'ISO-2001')),
    )
    const gone = await told(place, place.who('all'), 'plan', 'ISO-3000')
    expect([gone.same, gone.meant]).toEqual([[], []])
  })

  it('comes with what tells it apart, as a list to choose from does', async () => {
    const { same, describe: columns } = await told(place, place.who('all'), 'plan', 'ISO-1013')
    expect(columns?.columns.map(({ path }) => path)).toEqual(['firm'])
    expect(same[0]?.values).toBeUndefined()
    expect(await told(place, place.who('all'), 'plan', 'ISO-01031')).not.toHaveProperty('describe')
  })

  it('in a project without one is nothing', async () => {
    const empty = await newPlace()
    expect(saidIn(await told(empty, empty.who('all'), 'plan', 'x'))).toEqual([[], [], null])
    // and so it is where all there are belong to others
    await add(empty, [plan('ISO-01013', empty.them)])
    for (const text of ['ISO-1013', 'ISO-01013', '1013', 'x'])
      expect(saidIn(await told(empty, empty.who('own'), 'plan', text))).toEqual([[], [], null])
  })

  it('without two to nine is not looked for among those that have no digit', async () => {
    const other = await newPlace()
    await add(other, [...['A-10', 'A-1', 'SP ARE', 'NONE'].map((no) => plan(no, other.us))])
    expect(saidIn(await told(other, other.who('all'), 'plan', 'A-010'))).toEqual([
      ['A-10'],
      [],
      null,
    ])
    expect(saidIn(await told(other, other.who('all'), 'plan', '01'))).toEqual([[], ['A-1'], null])
    expect(saidIn(await told(other, other.who('all'), 'plan', 'sp-are'))).toEqual([
      ...[['SP ARE'], [], null],
    ])
  })
})

describe('the hundred on each side', () => {
  it('are those the person sees: what stands between them is not counted', async () => {
    const place = await newPlace()
    const { us, them } = place
    const no = (n: number): string => `P-${String(n).padStart(5, '0')}`
    await add(place, [
      plan(no(100), us),
      ...Array.from({ length: 150 }, (_v, n) => plan(`${no(200 + n)}-X`, them)),
      ...Array.from({ length: 150 }, (_v, n) => plan(`${no(600 + n)}-X`, them)),
      plan(no(900), us),
    ])
    // for them a number like the only two there are; whoever sees all has a hundred others on each side
    const own = await told(place, place.who('own'), 'plan', no(500))
    expect(saidIn(own)).toEqual([[], [], null])
    const all = await told(place, place.who('all'), 'plan', no(500))
    expect(all.like).toMatch(/-X$/u)
    const odd = await told(place, place.who('own'), 'plan', `${no(500)}-X`)
    expect(odd.like).toBe(no(100))
  })

  it('are a hundred and no more', async () => {
    const place = await newPlace()
    const { us } = place
    const no = (n: number): string => `P-${String(n).padStart(5, '0')}`
    const others = (from: number, count: number): readonly Numbered[] =>
      Array.from({ length: count }, (_v, n) => plan(`${no(from + n)}-X`, us))
    await add(place, [plan(no(100), us), ...others(200, 99)])
    expect((await told(place, place.who('all'), 'plan', no(500))).like).toBeNull()
    await add(place, others(300, 1))
    expect((await told(place, place.who('all'), 'plan', no(500))).like).toBe(`${no(300)}-X`)
  })
})

describe('a number that stands on another record', () => {
  let place: Place
  let plans: Readonly<Record<'mine' | 'next' | 'theirs' | 'gone', Numbered>>
  beforeAll(async () => {
    place = await newPlace()
    const { us, them } = place
    plans = {
      ...{ mine: plan('P-1', us), next: plan('P-2', us), theirs: plan('P-3', them) },
      gone: plan('P-4', us, { deleted: true }),
    }
    const { mine, next, theirs, gone } = plans
    await add(place, [
      ...[mine, next, theirs, gone],
      ...[piece(mine, 'SP-01', us), piece(mine, 'SP-02', us), piece(mine, 'SP-07', them)],
      ...[piece(next, 'SP-05', us), piece(theirs, 'SP-06', us), piece(gone, 'SP-08', us)],
    ])
  })
  const ask = async (role: Near['role'], text: string, on?: string): Promise<readonly unknown[]> =>
    saidIn(
      await told(place, place.who(role), 'piece', {
        text,
        ...(on === undefined ? {} : { with: { plan: on } }),
      }),
    )

  it('is compared with those of the same one alone', async () => {
    expect(await ask('all', 'SP2', plans.mine.id)).toEqual([['P-1 / SP-02'], [], null])
    expect(await ask('all', '2', plans.mine.id)).toEqual([[], ['P-1 / SP-02'], null])
    // SP-05 is of another plan, whose numbers only say how one looks
    expect(await ask('all', 'SP-05', plans.mine.id)).toEqual([[], [], null])
    expect(await ask('all', 'SP5', plans.mine.id)).toEqual([[], [], 'SP-07'])
    expect(await ask('all', 'SP7', plans.mine.id)).toEqual([['P-1 / SP-07'], [], null])
  })

  it('is not compared with one that stood on it before', async () => {
    const moved = piece(plans.next, 'SP-09', place.us)
    await db.add(
      place.world,
      [moved],
      [link(moved, 'plan', plans.next), link(moved, 'plan', plans.mine, { deleted: true })],
    )
    expect((await ask('all', 'SP9', plans.mine.id))[0]).toEqual([])
    expect((await ask('all', 'SP9', plans.next.id))[0]).toEqual(['P-2 / SP-09'])
  })

  it('is told nothing where the row names two of them, and as beside one where both are the same', async () => {
    const { mine, next } = plans
    const beside = (one: Numbered, other: Numbered): Promise<NearNumbers> =>
      told(place, place.who('all'), 'piece', {
        text: 'SP1',
        with: { plan: one.id, plan_too: other.id },
      })
    expect(saidIn(await beside(mine, mine))).toEqual([['P-1 / SP-01'], [], null])
    expect(saidIn(await beside(mine, next))).toEqual([[], [], null])
    expect(saidIn(await beside(next, mine))).toEqual([[], [], null])
  })

  it('is told of none that the person does not see beside it', async () => {
    expect(await ask('own', 'SP7', plans.mine.id)).toEqual(await ask('own', 'SP9', plans.mine.id))
  })

  it('is told nothing beside one the person does not see, as beside one that is not there', async () => {
    for (const on of [plans.theirs.id, plans.gone.id, randomUUID()])
      for (const text of ['SP6', '6', 'x', 'SP-06'])
        expect(await ask('own', text, on)).toEqual([[], [], null])
    expect(await ask('all', 'SP6', plans.theirs.id)).toEqual([['P-3 / SP-06'], [], null])
    expect(await ask('own', 'x')).toEqual([[], [], null])
  })
})

describe('who may not open a record is told nothing of its number', () => {
  it.each([
    ['filler', 'plan', { ok: false, code: 'forbidden' }],
    ['filler', 'piece', { ok: false, code: 'forbidden' }],
    // what the row would have to say is closed to them, and is not named
    ['blind', 'plan', { ok: false, code: 'unknown_field' }],
    ['blind', 'piece', { ok: false, code: 'not_filterable', path: 'piece' }],
    // not part of the number of a joint
    ['all', 'sheet', { ok: false, code: 'not_filterable', path: 'sheet' }],
    ['all', 'scrap', { ok: false, code: 'forbidden' }],
    ['all', 'size', { ok: false, code: 'not_filterable', path: 'size' }],
    ['all', 'joint_no', { ok: false, code: 'not_filterable', path: 'joint_no' }],
    ['all', 'nowhere', { ok: false, code: 'unknown_field' }],
  ] as const)('%s, by %s', async (role, field, refusal) => {
    const place = await newPlace()
    await add(place, [plan('ISO-01013', place.us)])
    expect(await near(place, place.who(role), field, 'ISO-1013')).toEqual(refusal)
  })
})

/** Records of two companies whose numbers are close to each other, and texts that are close to them. */
function randomRecords(next: Random, { us, them }: Place): readonly Numbered[] {
  const pick = <T>(all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
  const no = (): string => {
    const [n, width] = [1 + Math.floor(next() * 30), pick([1, 2, 3])]
    const digits = String(n).padStart(width, '0')
    return `${pick(['P', 'P', 'P', 'Q', 'p', ''])}${pick(['-', '-', ' ', '', '.'])}${digits}${pick(['', '', '', 'A', '-1', '-01'])}`
  }
  const unique = <T>(all: readonly T[], by: (one: T) => string): readonly T[] => [
    ...new Map(all.map((one) => [by(one).trim().toLowerCase(), one])).values(),
  ]
  const more = (): object => ({ deleted: next() < 0.1 })
  const party = (): string => pick([us, them])
  const numbers = (count: number): readonly string[] =>
    unique(
      Array.from({ length: count }, no).map((one) => one.trim()),
      (one) => one,
    )
  const plans = numbers(30).map((one) => plan(one, party(), more()))
  const pieces = plans
    .slice(0, 8)
    .flatMap((on) => numbers(12).map((one) => piece(on, one, party(), more())))
  return [...plans, ...pieces]
}
const keyOf = (r: Numbered): string => textsOf(r).join('|')

/** The order is the database's own: how it sorts is no part of what is tested. */
async function ranksOf(names: readonly string[]): Promise<ReadonlyMap<string, number>> {
  const { rows } = await db.owner.query<{ name: string }>(
    'select distinct name from unnest($1::text[]) x (name) order by name',
    [names],
  )
  return new Map(rows.map(({ name }, rank) => [name, rank]))
}

describe('in made-up projects', () => {
  const SEEDS = Array.from({ length: Number(process.env['NEAR_WORLDS'] ?? 12) }, (_v, n) => n + 1)
  it.each(SEEDS)('%i: the answer is the one worked out by hand', async (seed) => {
    const next = random(seed)
    const place = await newPlace()
    const all = randomRecords(next, place)
    await add(place, all)
    // the same project, as if it had never had what the person does not see
    const bare = await newPlace()
    const own = place.who('own')
    const copies = new Map<string, Numbered>()
    for (const r of all.filter((one) => seesNear(own, one)).toSorted((a) => (a.on ? 1 : -1))) {
      const on = r.on === null ? null : copies.get(r.on.id)
      // of a plan that is hidden its pieces stay, on a plan of others
      if (on === undefined && r.on !== null && !copies.has(r.on.id))
        copies.set(r.on.id, plan(keyOf(r.on), bare.them, { deleted: r.on.deleted }))
      const base = r.on === null ? null : (copies.get(r.on.id) as Numbered)
      const number = numberOf(r)
      copies.set(r.id, base === null ? plan(number, bare.us) : piece(base, number, bare.us))
    }
    await add(bare, [...copies.values()])

    const some = randomRecords(next, place).map((r) => numberOf(r))
    const plans = all.filter(({ type }) => type === 'plan')
    const texts = [...some.slice(0, 25), '7', 'P-O7', 'P 1I', 'I2', 'zz', 'A']
    const tally = { same: 0, meant: 0, like: 0, none: 0 }
    for (const [n, text] of texts.entries()) {
      const on = plans[n % 9]
      const targets = [
        { target: 'plan' as const, plan: undefined },
        { target: 'piece' as const, plan: on?.id },
      ]
      for (const { target, plan: at } of targets) {
        const names = [...all.map(keyOf), text, `${on === undefined ? '' : keyOf(on)}|${text}`]
        const ranks = await ranksOf(names)
        for (const role of ['all', 'own'] as const) {
          const asked = { text, ...(at === undefined ? {} : { with: { plan: at } }) }
          const found = await told(place, place.who(role), target, asked)
          const { same, meant, like } = found
          const got: NearAnswer = {
            ...{ same: same.map(({ id }) => id), meant: meant.map(({ id }) => id), like },
          }
          const byHand = nearByHand(all, place.who(role), target, { text, plan: at }, ranks)
          expect([seed, role, target, text, got]).toEqual([seed, role, target, text, byHand])
          const kind = same.length ? 'same' : meant.length ? 'meant' : like ? 'like' : 'none'
          tally[kind] += 1
          if (role !== 'own') continue
          const copy = at === undefined ? undefined : (copies.get(at)?.id ?? randomUUID())
          const there = await told(bare, bare.who('own'), target, {
            ...{ text, ...(copy === undefined ? {} : { with: { plan: copy } }) },
          })
          expect([text, saidIn(there)]).toEqual([text, saidIn(found)])
        }
      }
    }
    // a run that never says one of them tests nothing of it
    expect(Object.values(tally).every((count) => count > 0)).toBe(true)
  })
})
