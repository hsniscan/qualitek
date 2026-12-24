// What somebody types into the cell of a link, a company or a person, and what it is (decision 0019 §1, "Metinden
// kayda"; decision 0024 §3); and a number looked up among the records of every type ("Numara araması"). A record the
// person does not see is one that is not there, whatever is asked, and nothing counts it.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  compileAccess,
  compileRecords,
  effectiveAccess,
  readGrants,
  resolveTexts,
  searchRecords,
} from '../../src/index.ts'
import type {
  FoundRecord,
  FoundRecords,
  OptionsRefused,
  Resolved,
  ResolvedTexts,
  TextAsked,
} from '../../src/index.ts'
import { READ_IN_ORDER } from '../../src/records/read/search-records.ts'
import { f } from '../records/made-up.ts'
import { change, person } from '../support.ts'
import {
  foundByHand,
  idAlone,
  keyOf,
  NUMBERS,
  numbered,
  readerOf,
  resolvedByHand,
} from './numbers-world.ts'
import type { Company, Numbered, Part, Who } from './numbers-world.ts'
import { random } from './random-world.ts'
import { addKeys, addPeople, nameParty } from './read-world.ts'
import { link, openTestDatabase } from './world.ts'
import type { TestDatabase, World } from './world.ts'

const MISSING = { missing: true }
const MANY = { many: true }
const ELSEWHERE = { elsewhere: true }

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

interface Place {
  readonly world: World
  readonly companies: readonly Company[]
  readonly people: Readonly<Record<'me' | 'mate' | 'twin' | 'left' | 'rival', string>>
}
async function newPlace(
  names: readonly string[] = ['Örnek İnşaat', 'Rakip / Yapı'],
): Promise<Place> {
  const companies = names.map((name, n) => ({ id: randomUUID(), key: `co_${String(n)}`, name }))
  const world = await db.project(companies.map(({ id }) => ({ id, kind: 'subcontractor' })))
  for (const { id, key, name } of companies) await nameParty(db.owner, id, key, name)
  const [us, them] = companies.map(({ id }) => id)
  const people = {
    ...{ me: randomUUID(), mate: randomUUID(), twin: randomUUID() },
    ...{ left: randomUUID(), rival: randomUUID() },
  }
  await addPeople(db.owner, world, [
    { id: people.me, name: 'Ben Kendim', party: us as string },
    { id: people.mate, name: 'Işıl  Bizden', party: us as string },
    { id: people.twin, name: 'Ben Kendim', party: them as string },
    { id: people.left, name: 'Giden Kişi', party: us as string, active: false },
    { id: people.rival, name: 'Rakip Kişi', party: them as string },
  ])
  return { world, companies, people }
}
async function add({ world, companies }: Place, records: readonly Numbered[]): Promise<void> {
  const links = records.flatMap((r) => (r.on === null ? [] : [link(r, 'plan', r.on)]))
  await db.add(world, records, links)
  for (const r of records)
    if (r.before.length > 0)
      await addKeys(
        db.owner,
        world,
        r,
        r.before.map((parts) => keyOf(parts, companies)),
      )
}
const personOf = ({ companies, people }: Place, role: Who['role'] = 'all'): Who => ({
  ...{ role, id: people.me, us: companies[0]?.id ?? '' },
})

function resolve(
  { world }: Place,
  who: Who,
  field: string,
  asked: readonly (TextAsked | string)[],
): Promise<ResolvedTexts | OptionsRefused> {
  const reader = readerOf(world, who)
  const grant = reader.access.record('joint', 'read')
  if (grant === null) throw new Error('no grant')
  const texts = asked.map((one) => (typeof one === 'string' ? { text: one } : one))
  return db.inScope(world, (tx) => resolveTexts(tx, reader, grant, { field, resolve: texts }))
}
async function named(...asked: Parameters<typeof resolve>): Promise<readonly Resolved[]> {
  const found = await resolve(...asked)
  if (!found.ok) throw new Error(found.code)
  return found.resolved
}
/** Which record each is, whatever it is called. */
const resolved = async (
  ...asked: Parameters<typeof resolve>
): Promise<readonly ReturnType<typeof idAlone>[]> => (await named(...asked)).map(idAlone)
const search = ({ world }: Place, who: Who, text: string, limit = 20): Promise<FoundRecords> => {
  const reader = readerOf(world, who)
  return db.inScope(world, (tx) =>
    searchRecords(tx, reader, readGrants(reader.access), { text, limit }),
  )
}
const idsOf = ({ rows }: FoundRecords): readonly string[] => rows.map(({ id }) => id)

describe('a text in the cell of a link', () => {
  let place: Place
  let us: string
  let them: string
  let all: Readonly<Record<string, Numbered>>
  beforeAll(async () => {
    place = await newPlace()
    ;[us, them] = place.companies.map(({ id }) => id) as [string, string]
    const { companies } = place
    const of = (type: string, parts: readonly Part[], more = {}): Numbered =>
      numbered(type, parts, companies, { party: us, ...more })
    const sheet = (no: string, party: string, more = {}): Numbered =>
      of('sheet', [no, { party }], { party, ...more })
    const [p1, p2, p10] = [of('plan', ['P-1']), of('plan', ['P-2']), of('plan', ['P-10'])]
    const [hidden, gone] = [
      of('plan', ['P-8'], { party: them }),
      of('plan', ['P-9'], { deleted: true }),
    ]
    all = {
      ...{ p1, p2, p10, hidden, gone },
      p1a: of('piece', ['A'], { on: p1 }),
      p1a4: of('piece', ['A4'], { on: p1 }),
      p2a: of('piece', ['A'], {
        on: p2,
        before: [
          ['P-2', 'OLD'],
          ['P-2', 'TWICE'],
        ],
      }),
      p2b: of('piece', ['B'], {
        on: p2,
        before: [
          ['P-2', 'TWICE'],
          ['P-1', 'A'],
        ],
      }),
      theirs: of('piece', ['Z'], { on: p1, party: them, before: [['P-1', 'YORE']] }),
      onHidden: of('piece', ['A'], { on: hidden }),
      binned: of('piece', ['BIN'], { on: p1, deleted: true }),
      s1us: sheet('S-1', us),
      s1them: sheet('S-1', them),
      s2them: sheet('S-2', them),
      moved: sheet('S-3', us, { before: [['S-3', { party: them }]] }),
    }
    await add(place, Object.values(all))
  })
  const id = (name: string): { readonly id: string } => ({ id: all[name]?.id ?? '' })

  it('is the record with that number, however it is written', async () => {
    const texts = ['P-1', 'p-1', '  P-1\n', 'P\u20131', 'P-1\u200d', 'P-10']
    const ids = [...texts.slice(0, 5).map(() => id('p1')), id('p10')]
    expect(await resolved(place, personOf(place), 'plan', texts)).toEqual(ids)
  })

  it('is never a part of a number, nor nothing', async () => {
    const texts = ['P', 'P-', '-1', '1', 'P-100', '', '   ', '/', '|', '%', 'P_1', 'P1']
    const found = await resolved(place, personOf(place), 'plan', texts)
    expect(found).toEqual(texts.map(() => MISSING))
  })

  it('is the whole number, or the short one beside what the row says it stands on', async () => {
    const [on1, on2] = [{ plan: all['p1']?.id ?? '' }, { plan: all['p2']?.id ?? '' }]
    const asked = [
      { text: 'P-1 / A' },
      { text: 'p-1 / a', with: on1 },
      { text: 'A', with: on1 },
      { text: 'A', with: on2 },
      { text: 'A4', with: on1 },
      // today it is the number of a piece on the other plan; that p2b had it once does not count
      { text: 'P-1 / A', with: on2 },
      { text: 'A' },
      { text: 'B', with: on1 },
      { text: 'BIN', with: on1 },
    ]
    expect(await resolved(place, personOf(place), 'piece', asked)).toEqual([
      ...[id('p1a'), id('p1a'), id('p1a'), id('p2a'), id('p1a4'), ELSEWHERE],
      ...[MISSING, MISSING, MISSING],
    ])
  })

  it('beside a record that is closed, deleted or not there is none', async () => {
    const own = personOf(place, 'own')
    for (const plan of [all['hidden'], all['gone'], all['p1a'], { id: randomUUID() }]) {
      const asked = ['A', 'P-8 / A', 'P-1 / A'].map((text) => ({
        ...{ text, with: { plan: plan?.id ?? '' } },
      }))
      expect(await resolved(place, own, 'piece', asked)).toEqual([MISSING, MISSING, MISSING])
    }
    // the piece itself is theirs to see
    expect(await resolved(place, own, 'piece', ['P-8 / A'])).toEqual([id('onHidden')])
    // what the row says of anything else says nothing of the piece
    const beside = { text: 'P-1 / A', with: { sheet: randomUUID(), nowhere: randomUUID() } }
    expect(await resolved(place, own, 'piece', [beside])).toEqual([id('p1a')])
  })

  it('with a company in it is also short beside the plan, with the company or without', async () => {
    const [on, companies] = [all['p1'] as Numbered, place.companies]
    const [mine, rival] = [us, them].map((party) =>
      numbered('tag', ['T-1', { party }], companies, { on, party }),
    ) as [Numbered, Numbered]
    await add(place, [mine, rival])
    const texts = ['T-1 / Örnek İnşaat', 'T-1 / Rakip / Yapı', 'T-1', 'P-1 / T-1', 'T']
    const asked = texts.map((text) => ({ text, with: { plan: on.id } }))
    expect(await resolved(place, personOf(place), 'tag', asked)).toEqual([
      ...[{ id: mine.id }, { id: rival.id }, MANY, MANY, MISSING],
    ])
    expect(await resolved(place, personOf(place, 'own'), 'tag', asked)).toEqual([
      ...[{ id: mine.id }, MISSING, { id: mine.id }, { id: mine.id }, MISSING],
    ])
  })

  it('may be an earlier number, whole and of one record alone', async () => {
    const plan = all['p2']?.id ?? ''
    const asked = ['P-2 / OLD', 'P-2 / TWICE', { text: 'OLD', with: { plan } }]
    const more = { text: 'P-2 / OLD', with: { plan: all['p1']?.id ?? '' } }
    expect(await resolved(place, personOf(place), 'piece', [...asked, more])).toEqual([
      ...[id('p2a'), MISSING, MISSING, MISSING],
    ])
  })

  it('with a company in the number is the whole name, or the number if only one is seen', async () => {
    const texts = [
      'S-1 / Örnek İnşaat',
      's-1 / rakip / yapı',
      'S-1',
      'S-2',
      'S-1 / Rakip',
      'S-1 / co_1',
    ]
    expect(await resolved(place, personOf(place), 'sheet', texts)).toEqual([
      ...[id('s1us'), id('s1them'), MANY, id('s2them'), MISSING, MISSING],
    ])
    expect(await resolved(place, personOf(place, 'own'), 'sheet', texts)).toEqual([
      ...[id('s1us'), MISSING, id('s1us'), MISSING, MISSING, MISSING],
    ])
  })

  it('does not say whose the record was: the person is not told of that company', async () => {
    const texts = ['S-3 / Rakip / Yapı', 'S-3 / co_1', 'S-3 / ?', 'S-3']
    const own = await resolved(place, personOf(place, 'own'), 'sheet', texts)
    expect(own).toEqual([MISSING, MISSING, MISSING, id('moved')])
    const wide = await resolved(place, personOf(place), 'sheet', texts)
    expect(wide).toEqual([id('moved'), MISSING, MISSING, id('moved')])
  })

  it('comes with what the record is called today, and says when the text is what it was called before', async () => {
    const plan = all['p2']?.id ?? ''
    const asked = ['p-2/old', { text: 'a', with: { plan } }]
    expect(await named(place, personOf(place), 'piece', asked)).toEqual([
      { ...id('p2a'), label: 'P-2 / A', old: true },
      { ...id('p2a'), label: 'P-2 / A' },
    ])
    expect(await named(place, personOf(place), 'sheet', ['s-3 / rakip / yapı'])).toEqual([
      { ...id('moved'), label: 'S-3 / Örnek İnşaat', old: true },
    ])
    expect(await named(place, personOf(place), 'tester', ['örnek inşaat'])).toEqual([
      { id: us, label: 'Örnek İnşaat' },
    ])
  })

  it('that is closed, deleted or never was has one answer, in whatever way it is asked', async () => {
    const own = personOf(place, 'own')
    const on = { plan: all['p1']?.id ?? '' }
    const asked = [
      ...['P-1 / Z', 'P-1 / YORE', 'P-1 / BIN', 'P-1 / NONE'].map((text) => ({ text })),
      ...['Z', 'BIN', 'NONE'].map((text) => ({ text, with: on })),
    ]
    expect(await resolved(place, own, 'piece', asked)).toEqual(asked.map(() => MISSING))
    expect(await resolved(place, personOf(place), 'piece', asked.slice(0, 2))).toEqual([
      ...[id('theirs'), id('theirs')],
    ])
  })

  it('is asked for many cells at once, each in its place', async () => {
    const texts = Array.from({ length: 1000 }, (_v, n) => ['P-1', 'none', 'P-2'][n % 3] ?? '')
    const found = await resolved(place, personOf(place), 'plan', texts)
    expect(found).toEqual(texts.map((_t, n) => [id('p1'), MISSING, id('p2')][n % 3]))
    expect(await resolved(place, personOf(place), 'plan', [])).toEqual([])
  })

  it('of a type without numbers is none', async () => {
    expect(await resolved(place, personOf(place), 'scrap', ['P-1'])).toEqual([MISSING])
  })

  it('is asked only of a field the person writes', async () => {
    const reader = personOf(place, 'reader')
    const readOnly = { ok: false, code: 'field_read_only', path: 'plan' }
    expect(await resolve(place, reader, 'plan', ['P-1'])).toEqual(readOnly)
    const me = personOf(place)
    expect(await resolve(place, me, 'nowhere', ['P-1'])).toEqual({
      ok: false,
      code: 'unknown_field',
    })
    expect(await resolve(place, me, 'size', ['1'])).toEqual({
      ...{ ok: false, code: 'not_filterable', path: 'size' },
    })
    expect(await resolve(place, me, 'plan.plan_no', ['P-1'])).toMatchObject({
      code: 'field_read_only',
    })
  })
})

describe('a text in the cell of a company or a person', () => {
  it('is the one of that name; two of one name are not chosen from', async () => {
    const place = await newPlace(['Örnek İnşaat', 'Rakip / Yapı'])
    const { people, companies } = place
    const names = ['örnek inşaat', 'Örnek', 'RAKİP / YAPI', '']
    expect(await resolved(place, personOf(place), 'tester', names)).toEqual([
      ...[{ id: companies[0]?.id }, MISSING, { id: companies[1]?.id }, MISSING],
    ])
    const called = ['IŞIL BİZDEN', 'Ben Kendim', 'Giden Kişi', 'Rakip Kişi', 'Rakip']
    expect(await resolved(place, personOf(place), 'boss', called)).toEqual([
      ...[{ id: people.mate }, MANY, MISSING, { id: people.rival }, MISSING],
    ])
    // who is of another company is not there, and not counted
    expect(await resolved(place, personOf(place, 'own'), 'boss', called)).toEqual([
      ...[{ id: people.mate }, { id: people.me }, MISSING, MISSING, MISSING],
    ])
  })
})

describe('a number looked up among all records', () => {
  let place: Place
  let us: string
  let them: string
  let all: Readonly<Record<string, Numbered>>
  beforeAll(async () => {
    place = await newPlace()
    ;[us, them] = place.companies.map(({ id }) => id) as [string, string]
    const of = (type: string, parts: readonly Part[], more = {}): Numbered =>
      numbered(type, parts, place.companies, { party: us, ...more })
    const plan = of('plan', ['ABC'])
    all = {
      plan,
      longer: of('plan', ['ABC-1']),
      piece: of('piece', ['X1'], { on: plan }),
      theirs: of('piece', ['X2'], { on: plan, party: them, before: [['QRS']] }),
      once: of('piece', ['X3'], { on: plan, before: [['OLD', 'ABCD'], ['XYZ-7']] }),
      sheet: of('sheet', ['ABC', { party: us }], { before: [['LMN', { party: them }]] }),
      gone: of('plan', ['ABC-2'], { deleted: true }),
      scrap: of('scrap', []),
    }
    await add(place, Object.values(all))
  })
  const row = (name: string, key: string, more = {}): FoundRecord => ({
    ...{ type: all[name]?.type ?? '', id: all[name]?.id ?? '', key },
    ...more,
  })

  it('gives those with the whole number first, then those it is a part of', async () => {
    const { rows, hasMore } = await search(place, personOf(place), 'abc')
    expect(hasMore).toBe(false)
    expect(rows).toEqual([row('plan', 'ABC'), row('sheet', 'ABC / Örnek İnşaat'), ...rows.slice(2)])
    expect(new Set(idsOf({ rows: rows.slice(2), hasMore }))).toEqual(
      new Set(['longer', 'piece', 'theirs', 'once'].map((name) => all[name]?.id)),
    )
  })

  it('says by which earlier number one was found, and whose it was only to whoever is told', async () => {
    expect((await search(place, personOf(place), 'xyz')).rows).toEqual([
      row('once', 'ABC / X3', { oldKey: ['XYZ-7'] }),
    ])
    const old = (last: unknown): FoundRecord =>
      row('sheet', 'ABC / Örnek İnşaat', { oldKey: ['LMN', last] })
    expect((await search(place, personOf(place), 'LMN')).rows).toEqual([old('Rakip / Yapı')])
    expect((await search(place, personOf(place, 'own'), 'LMN')).rows).toEqual([
      old({ other: true }),
    ])
    for (const name of ['Rakip', 'co_1', 'Örnek'])
      expect((await search(place, personOf(place), name)).rows).toEqual([])
  })

  it('does not find what the person does not see, by no number it has or had', async () => {
    const own = personOf(place, 'own')
    for (const text of ['ABC / X2', 'QRS', 'ABC-2', 'none'])
      expect(await search(place, own, text)).toEqual({ rows: [], hasMore: false })
    const found = await search(place, own, 'abc', 5)
    expect(found.hasMore).toBe(false)
    expect(found.rows).toHaveLength(5)
    expect(idsOf(found)).not.toContain(all['theirs']?.id)
    expect((await search(place, personOf(place), 'abc', 5)).hasMore).toBe(true)
  })

  it('of one or two letters is only a whole number, and of none is nothing', async () => {
    const more = numbered('plan', ['AB'], place.companies, { party: us })
    await add(place, [more])
    expect(idsOf(await search(place, personOf(place), 'ab'))).toEqual([more.id])
    for (const text of ['', '  ', 'x', '/'])
      expect(await search(place, personOf(place), text)).toEqual({ rows: [], hasMore: false })
  })

  it('that thousands have is found for whoever sees only the last of them', async () => {
    const crowd = await newPlace()
    const [mine, rival] = crowd.companies.map(({ id }) => id) as [string, string]
    const theirs = Array.from({ length: 5100 }, (_v, n) =>
      numbered('plan', [`N${String(n).padStart(5, '0')}-W01`], crowd.companies, { party: rival }),
    )
    const last = ['Z1-W01', 'Z2-W01'].map((no) =>
      numbered('plan', [no], crowd.companies, { party: mine }),
    )
    await add(crowd, [...theirs, ...last])
    const own = personOf(crowd, 'own')
    const ids = last.map(({ id }) => id)
    expect(await search(crowd, own, 'w01', 1)).toMatchObject({
      ...{ rows: [{ id: ids[0], key: 'Z1-W01' }], hasMore: true },
    })
    const both = await search(crowd, own, 'w01', 2)
    expect([idsOf(both), both.hasMore]).toEqual([ids, false])
    expect((await search(crowd, personOf(crowd), 'w01', 2)).hasMore).toBe(true)
  })
})

it('a long or odd text is answered as any other', async () => {
  const place = await newPlace()
  const no = '(a+)*[^x]{2}$ \\d ***:.'
  const odd = numbered('plan', [no], place.companies, { party: place.companies[0]?.id ?? null })
  await add(place, [odd])
  const texts = ['/ '.repeat(500), 'a|b\\'.repeat(250), `x${'\u0301'.repeat(999)}`, '('.repeat(999)]
  expect(await resolved(place, personOf(place), 'plan', [no, ...texts])).toEqual([
    ...[{ id: odd.id }, MISSING, MISSING, MISSING, MISSING],
  ])
  expect(idsOf(await search(place, personOf(place), no))).toEqual([odd.id])
  for (const text of texts)
    expect(await search(place, personOf(place), text)).toEqual({ rows: [], hasMore: false })
})

describe('in made-up projects', () => {
  const PLANS = ['A', 'P1', 'P1 / A', 'a|b', '@co_1', 'Us', 'B\\', '@', 'P1 B']
  const PIECES = ['A', 'a|b', 'A / B', 'B', '', '@co_0', 'x|@co_0', 'Us / Co', '\\', 'P1']
  const SHEETS = ['A', 'P1', 'B / A', '@co_0', '', 'Us', 'x|@co_1']

  it.each(Array.from({ length: 12 }, (_v, n) => n + 1))(
    'world %i: every text is what it is by hand',
    async (seed) => {
      const next = random(seed)
      const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T
      const place = await newPlace(['Us / Co', 'A', 'B / A'])
      const { companies, world } = place
      const party = (): string => pick(companies).id
      const of = (type: string, parts: readonly Part[], more = {}): Numbered =>
        numbered(type, parts, companies, { party: party(), deleted: next() < 0.1, ...more })
      const plans = PLANS.map((no) => of('plan', [no]))
      const oldPiece = (): readonly Part[] => [pick(PLANS), pick(PIECES)]
      const oldSheet = (): readonly Part[] => [pick(SHEETS), { party: party() }]
      const some = <T>(make: () => T): readonly T[] =>
        Array.from({ length: Math.floor(next() * 3) }, make)
      const drawn = [
        ...plans,
        ...Array.from({ length: 45 }, () =>
          of('piece', [pick(PIECES)], { on: pick(plans), before: some(oldPiece) }),
        ),
        ...Array.from({ length: 12 }, () => {
          const owner = party()
          const parts = [pick(SHEETS), { party: owner }]
          return of('sheet', parts, { party: owner, before: some(oldSheet) })
        }),
        ...Array.from({ length: 25 }, () => {
          const owner = party()
          return of('tag', [pick(SHEETS), { party: owner }], { on: pick(plans), party: owner })
        }),
      ]
      // two live records of a type have two numbers
      const taken = new Set<string>()
      const records = drawn.filter((r) => {
        const key = `${r.type} ${r.key.toLowerCase()}`
        return r.deleted || (!taken.has(key) && taken.add(key).size > 0)
      })
      await add(place, records)
      const known = { records, companies }
      const names = companies.map(({ name }) => name)
      const texts = [
        ...[...PLANS, ...PIECES, ...SHEETS, ...names, 'none', 'P1 / P1', 'A / A / A', '|', 'B/A'],
        ...PLANS.flatMap((plan) => PIECES.map((piece) => `${plan} / ${piece}`)),
        ...SHEETS.flatMap((sheet) => names.map((name) => `${sheet} / ${name}`)),
        ...SHEETS.map((sheet) => `P1 / ${sheet} / A`),
      ].map((text) => (next() < 0.5 ? text : text.toUpperCase()))
      const answers = { id: 0, many: 0, missing: 0 }
      for (const role of ['all', 'own'] as const) {
        const who = { ...personOf(place, role), us: party() }
        for (const field of ['plan', 'piece', 'sheet', 'tag']) {
          const asked = texts.map((text): TextAsked => {
            const plan = pick([...plans, { id: randomUUID() }]).id
            return next() < 0.4 ? { text } : { text, with: { plan } }
          })
          const reader = readerOf(world, who)
          const grant = reader.access.record('joint', 'read')
          if (grant === null) throw new Error('no grant')
          const found = await named(place, who, field, asked)
          const byHand = asked.map((one) => resolvedByHand(known, who, field, one))
          expect(asked.map((one, n) => [one, found[n]])).toEqual(
            asked.map((one, n) => [one, byHand[n]]),
          )
          for (const one of byHand) answers[Object.keys(one)[0] as keyof typeof answers] += 1
        }
      }
      // it was asked for something: all three answers were given
      expect(Math.min(answers.id, answers.missing)).toBeGreaterThan(20)
    },
  )

  const NUMBERS = [
    'W01',
    'W010',
    'W1',
    'ISO-1',
    'ISO-10',
    'w',
    'x|y',
    '0x|',
    'a.b',
    '@co_0',
    'b\\c',
    '50%',
    'q|@co_0',
  ]

  it.each(Array.from({ length: 12 }, (_v, n) => n + 101))(
    'world %i: every number finds what it finds by hand',
    async (seed) => {
      const next = random(seed)
      const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T
      const place = await newPlace(['Us', 'W01', 'Them'])
      const { companies } = place
      const party = (): string => pick(companies).id
      const some = (make: () => readonly Part[]): readonly (readonly Part[])[] =>
        Array.from({ length: Math.floor(next() * 3) }, make)
      const of = (type: string, parts: readonly Part[], more = {}): Numbered =>
        numbered(type, parts, companies, { party: party(), deleted: next() < 0.1, ...more })
      const plans = NUMBERS.map((no) => of('plan', [no], { before: some(() => [pick(NUMBERS)]) }))
      const pair = (): readonly Part[] => [pick(NUMBERS), pick([...NUMBERS, ''])]
      const owned = (): readonly Part[] => [pick(NUMBERS), { party: party() }]
      const drawn = [
        ...plans,
        ...Array.from({ length: 40 }, () =>
          of('piece', [pick(NUMBERS)], { on: pick(plans), before: some(pair) }),
        ),
        ...Array.from({ length: 12 }, () => of('sheet', owned(), { before: some(owned) })),
      ]
      const taken = new Set<string>()
      const records = drawn.filter((r) => {
        const key = `${r.type} ${r.key.toLowerCase()}`
        return r.deleted || (!taken.has(key) && taken.add(key).size > 0)
      })
      await add(place, records)
      let count = 0
      for (const role of ['all', 'own'] as const) {
        const who = { ...personOf(place, role), us: party() }
        const texts = [
          ...[...NUMBERS, 'ISO', '01', '010', 'Them', 'co_0', 'x|', '|y', '.', '%'],
          ...['iso-1 / w0', 'o-1 / W01', 'W01 / x|y', '1 / w', 'ISO-1 / ISO-1', 'W01 / Us'],
        ]
        for (const text of texts) {
          const { whole, part } = foundByHand({ records, companies }, who, text)
          const found = await search(place, who, text, 200)
          const ids = idsOf(found)
          expect([text, found.hasMore, ids.length]).toEqual([
            ...[text, false, whole.length + part.length],
          ])
          expect(new Set(ids.slice(0, whole.length))).toEqual(new Set(whole))
          expect(new Set(ids.slice(whole.length))).toEqual(new Set(part))
          count += ids.length
          const some = await search(place, who, text, 3)
          expect([text, idsOf(some), some.hasMore]).toEqual([
            ...[text, ids.slice(0, 3), ids.length > 3],
          ])
        }
      }
      expect(count).toBeGreaterThan(50)
    },
  )
})

it('the earlier number of two records, one of them of a company the person is not told of, is of neither', async () => {
  const place = await newPlace()
  const [us, them] = place.companies.map(({ id }) => id) as [string, string]
  const before = (party: string): object => ({ before: [['S-4', { party }]] })
  const [ours, sold] = [us, them].map((party, n) =>
    numbered('sheet', [`S-4${'xy'[n] ?? ''}`, { party: us }], place.companies, {
      ...{ party: us, ...before(party) },
    }),
  ) as [Numbered, Numbered]
  await add(place, [ours, sold])
  const texts = ['S-4', 'S-4 / Örnek İnşaat', 'S-4 / Rakip / Yapı']
  expect(await resolved(place, personOf(place, 'own'), 'sheet', texts)).toEqual([
    ...[MISSING, { id: ours.id }, MISSING],
  ])
  expect(await resolved(place, personOf(place), 'sheet', texts)).toEqual([
    ...[MISSING, { id: ours.id }, { id: sold.id }],
  ])
})

it('the Turkish letters of a number of today and of an earlier one are compared alike', async () => {
  const at = await newPlace()
  const today = numbered('plan', ['İŞ-1'], at.companies)
  // small and capital letters alone would not do: of these two each has a letter of its own
  const [dotted, dotless] = ['İŞ-3', 'ışık-2'].map((no, n) =>
    numbered('piece', [`X${String(n)}`], at.companies, { on: today, before: [[no]] }),
  ) as [Numbered, Numbered]
  await add(at, [today, dotted, dotless])
  const cases: readonly (readonly [Numbered, readonly string[]])[] = [
    [today, ['iş-1', 'İŞ-1', 'IŞ-1', 'ış-1']],
    [dotted, ['iş-3', 'İŞ-3', 'ış-3']],
    [dotless, ['ışık-2', 'IŞIK-2', 'işik-2', 'şık']],
  ]
  for (const [r, texts] of cases)
    for (const text of texts)
      expect([text, idsOf(await search(at, personOf(at), text))[0]]).toEqual([text, r.id])
  expect(await resolved(at, personOf(at), 'piece', ['iş-3', 'IŞIK-2'])).toEqual([
    ...[{ id: dotted.id }, { id: dotless.id }],
  ])
})

describe('of more records than are read in the order of their numbers', () => {
  it('one that is past those that were read comes before the later ones of another type', async () => {
    const place = await newPlace()
    const many = (type: string, letter: string): readonly Numbered[] =>
      Array.from({ length: READ_IN_ORDER }, (_v, n) =>
        numbered(type, [`${letter}${String(n).padStart(4, '0')}`], place.companies),
      )
    const last = numbered('plan', ['A9999-FIND'], place.companies)
    const others = ['B1', 'B2', 'B3'].map((no) =>
      numbered('sheet', [`${no}-FIND`], place.companies, { party: place.companies[0]?.id ?? null }),
    )
    // of two types not all were read: what is known ends where the first of them does
    await add(place, [...many('plan', 'A'), ...many('piece', 'C'), last, ...others])
    const ids = [last, ...others].map(({ id }) => id)
    expect(idsOf(await search(place, personOf(place), 'find', 2))).toEqual(ids.slice(0, 2))
    expect(idsOf(await search(place, personOf(place), 'find'))).toEqual(ids)
  })

  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']
  const four = (n: number): string => String(n).padStart(4, '0')

  it.each([1, 2, 3, 4])(
    'world %i: the first ones are those that are the first by hand',
    async (seed) => {
      const next = random(seed)
      const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T
      const place = await newPlace(['Us', 'Them', 'Few'])
      const { companies, world } = place
      const [us, them, few] = companies.map(({ id }) => id) as [string, string, string]
      const letter = (n: number): string => LETTERS[Math.floor((n * LETTERS.length) / 1300)] ?? 'Z'
      const party = (n: number): string => (n % 400 === 399 ? few : pick([us, them]))
      const made = (
        type: string,
        count: number,
        parts: (n: number) => readonly Part[],
      ): readonly Numbered[] =>
        Array.from({ length: count }, (_v, n) => {
          const old = [`${pick(LETTERS)}${four(n)}`, pick(['OLD-W01', 'OLD', 'W09'])]
          const before = type !== 'plan' && n % 9 === 0 ? [n % 90 === 0 ? ['W01'] : old] : []
          return numbered(type, parts(n), companies, { party: party(n), before })
        })
      const w = (): string => pick(['W01', 'W02', 'w01x', 'W3'])
      const records = [
        // more than are read of the first two types, and fewer of the last: all of them among one another
        ...made('plan', 1300, (n) => [`${letter(n)}${four(n)}-${w()}`]),
        ...made('piece', 1200, (n) => [`${letter(n)}${four(n)}`, w()]),
        ...made('sheet', 300, (n) => [
          `${pick(LETTERS)}${four(n)}-${w()}`,
          { party: pick([us, them]) },
        ]),
        // the whole number, after all others
        ...made('plan', 1, () => ['W01']),
        ...made('piece', 1, () => ['', 'W01']),
      ]
      await add(place, records)
      const { rows: inOrder } = await db.owner.query<{ id: string }>(
        'select id from record where project_id = $1 order by key, id',
        [world.projectId],
      )
      const placeOf = new Map(inOrder.map(({ id }, n) => [id, n]))
      const sorted = (ids: readonly string[]): readonly string[] =>
        ids.toSorted((a, b) => (placeOf.get(a) ?? 0) - (placeOf.get(b) ?? 0))
      for (const who of [
        personOf(place),
        ...[us, them, few].map((company) => ({ ...personOf(place, 'own'), us: company })),
      ])
        for (const text of ['w01', 'W0', 'old', 'old-w01', 'W09', 'F1', 'a00', 'E1000', 'none']) {
          const { whole, part } = foundByHand({ records, companies }, who, text)
          const byHand = [...sorted(whole), ...sorted(part)]
          for (const limit of [1, 20, 50]) {
            const found = await search(place, who, text, limit)
            expect([text, limit, idsOf(found), found.hasMore]).toEqual([
              ...[text, limit, byHand.slice(0, limit), byHand.length > limit],
            ])
          }
        }
    },
    60_000,
  )
})

// a type the narrow role reaches in another way than the others: by the plan it stands on, not by a firm of its own
const WITH_MEMO = change(
  NUMBERS,
  {
    at: ['record_types', 'memo'],
    set: {
      ...{ label: { tr: 'x', en: 'x' }, module: 'jobs', key: ['memo_no'] },
      party_access: { via: [{ link: ['plan'], party: 'firm', scopes: ['own'] }] },
      fields: { plan: f('link', { to: 'plan' }), memo_no: f('text') },
    },
  },
  { at: ['roles', 'own', 'records', 'memo'], set: ['read'] },
)

describe('a search across types that are reached in different ways', () => {
  it('asks of each type its own way', async () => {
    const place = await newPlace()
    const { companies, world } = place
    const [us, them] = companies.map(({ id }) => id) as [string, string]
    const [ours, theirs] = [us, them].map((party, n) =>
      numbered('plan', [`P-${String(n)}`], companies, { party }),
    ) as [Numbered, Numbered]
    const open = numbered('memo', ['W01-OURS'], companies)
    const closed = numbered('memo', ['W01-THEIRS'], companies)
    await db.add(
      world,
      [ours, theirs, open, closed],
      [link(open, 'plan', ours), link(closed, 'plan', theirs)],
    )
    const reader = {
      access: effectiveAccess(compileAccess(WITH_MEMO), person(['own'], { partyId: us })),
      ...{ models: compileRecords(WITH_MEMO), userId: place.people.me, at: world },
    }
    const found = await db.inScope(world, (tx) =>
      searchRecords(tx, reader, readGrants(reader.access), { text: 'W01', limit: 20 }),
    )
    expect(idsOf(found)).toEqual([open.id])
  })
})
