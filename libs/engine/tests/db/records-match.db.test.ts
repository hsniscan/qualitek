// The rows of a sheet and the records their numbers name (decision 0027 §2, §3, Y1). The worst that can happen is a
// value on the wrong record, which nothing notices later: so whatever is not the whole number is said to be near, and
// never taken for it. What the person does not see is not there, and nothing says that it is.
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { sql } from '@qualitek/db/query'
import { matchRecords } from '../../src/index.ts'
import type { Matched, MatchedRow, MatchRefused, MatchRequest } from '../../src/index.ts'
import { endsAs } from '../../src/records/model/alike.ts'
import { endsInSql } from '../../src/records/read/match-sql.ts'
import { NEAREST } from '../../src/records/read/match-records.ts'
import { joint, linksOf, matchedByHand, matchReader } from './match-world.ts'
import type { Asker } from './match-world.ts'
import { keyOf, numbered } from './numbers-world.ts'
import type { Company, Numbered, Part } from './numbers-world.ts'
import { random } from './random-world.ts'
import { addKeys, nameParty } from './read-world.ts'
import { openTestDatabase, record } from './world.ts'
import type { TestDatabase, World } from './world.ts'

let db: TestDatabase
beforeAll(async () => {
  db = await openTestDatabase()
})
afterAll(() => db.close())

interface Place {
  readonly world: World
  readonly companies: readonly Company[]
  readonly us: string
  readonly them: string
}
async function newPlace(names: readonly string[] = ['Örnek İnşaat', 'Rakip Yapı']): Promise<Place> {
  const companies = names.map((name, n) => ({ id: randomUUID(), key: `co_${String(n)}`, name }))
  const world = await db.project(companies.map(({ id }) => ({ id, kind: 'subcontractor' })))
  for (const { id, key, name } of companies) await nameParty(db.owner, id, key, name)
  return { world, companies, us: companies[0]?.id ?? '', them: companies[1]?.id ?? '' }
}
async function add({ world, companies }: Place, records: readonly Numbered[]): Promise<void> {
  await db.add(world, records, linksOf(records))
  for (const r of records)
    if (r.before.length > 0)
      await addKeys(
        db.owner,
        world,
        r,
        r.before.map((parts) => keyOf(parts, companies)),
      )
}
const as = ({ us }: Place, role: Asker['role'] = 'all'): Asker => ({ role, id: randomUUID(), us })

const FIELDS = ['plan', 'piece', 'joint_no']
type Asked = Partial<Pick<MatchRequest, 'fields' | 'columns'>> & { readonly type?: string }
function match(
  { world }: Place,
  who: Asker,
  rows: readonly (readonly string[])[],
  { type = 'joint', fields = FIELDS, columns = [] }: Asked = {},
): Promise<Matched | MatchRefused> {
  const reader = matchReader(world, who)
  const grant = reader.access.record(type, 'read')
  if (grant === null) throw new Error('no grant')
  return db.inScope(world, (tx) => matchRecords(tx, reader, grant, { fields, rows, columns }))
}
async function matched(...asked: Parameters<typeof match>): Promise<Matched> {
  const found = await match(...asked)
  if (!found.ok) throw new Error(found.code)
  return found
}
/** Each row without its near ones. */
const answers = ({ matches }: Matched): readonly object[] =>
  matches.map((one) => Object.fromEntries(Object.entries(one).filter(([name]) => name !== 'near')))
const nearOf = ({ matches }: Matched): readonly (readonly (readonly [string, string])[])[] =>
  matches.map(({ near }) => near.map(({ id, why }) => [id, why] as const))

describe('a row with the whole of a number', () => {
  let place: Place
  let all: Readonly<Record<string, Numbered>>
  beforeAll(async () => {
    place = await newPlace()
    const { companies, us, them } = place
    const of = (type: string, parts: readonly Part[], more = {}): Numbered =>
      numbered(type, parts, companies, { party: us, ...more })
    const [p1, p2] = [of('plan', ['P-1']), of('plan', ['P-2'])]
    const hidden = of('plan', ['P-8'], { party: them })
    const [a1, a2] = [of('piece', ['A'], { on: p1 }), of('piece', ['A'], { on: p2 })]
    const renamed = of('piece', ['B'], { on: p1, before: [['P-1', 'B-OLD']] })
    const on = (parts: readonly [Numbered, Numbered | null, string], more: object = {}): Numbered =>
      joint(parts, companies, { party: us, ...more })
    all = {
      ...{ p1, p2, hidden, a1, a2, renamed },
      w1: on([p1, a1, 'W01']),
      w2: on([p1, a1, 'W02'], { before: [['P-1', 'A', 'W07']] }),
      other: on([p2, a2, 'W01']),
      bare: on([p2, null, 'W05']),
      theirs: on([p1, a1, 'W03'], { party: them }),
      gone: on([p1, a1, 'W04'], { deleted: true, before: [['P-1', 'A', 'W44']] }),
      onHidden: on([hidden, null, 'W01']),
      onRenamed: on([p1, renamed, 'W01']),
      // two had one number, one after the other
      ...{
        first: on([p2, a2, 'W11'], { before: [['P-2', 'A', 'W10']] }),
        second: on([p2, a2, 'W12'], { before: [['P-2', 'A', 'W10']] }),
      },
      // of the rival, whose number of today one of ours had
      ...{
        taken: on([p2, a2, 'W20'], { party: them }),
        had: on([p2, a2, 'W21'], { before: [['P-2', 'A', 'W20']] }),
      },
    }
    await add(place, Object.values(all))
  })
  const id = (name: string): { readonly id: string } => ({ id: all[name]?.id ?? '' })
  const link = (name: string, label: string): object => ({ ...id(name), label })
  const [onP1, onP2] = [
    (): object => ({ plan: link('p1', 'P-1'), piece: link('a1', 'P-1 / A') }),
    (): object => ({ plan: link('p2', 'P-2'), piece: link('a2', 'P-2 / A') }),
  ]

  it('is that record, however the texts are written, and the same number elsewhere is another one', async () => {
    const found = await matched(place, as(place), [
      ['P-1', 'A', 'W01'],
      ['p-1', ' a ', 'w01\n'],
      ['P\u20131', 'P-1 / A', 'W01'],
      ['P-1', 'P-1/A', 'W01'],
      ['P-2', 'A', 'W01'],
      ['P-2', '', 'W05'],
    ])
    expect(answers(found)).toEqual([
      ...[id('w1'), id('w1'), id('w1'), id('w1')],
      ...[id('other'), id('bare')],
    ])
    // each record once, whatever the number of its rows
    expect(found.records.map((one) => one.id).toSorted()).toEqual(
      ['w1', 'other', 'bare'].map((name) => id(name).id).toSorted(),
    )
  })

  it('comes as a row of a list does: its values, its version and what the person may do with it', async () => {
    const columns = ['joint_no', 'remark', 'piece']
    const { records } = await matched(place, as(place), [['P-1', 'A', 'W01']], { columns })
    expect(records).toEqual([
      {
        ...id('w1'),
        ...{ version: 1, key: 'P-1 / A / W01', closed: [] },
        values: {
          ...{ joint_no: 'W01', remark: 'of W01' },
          piece: expect.objectContaining({ hasHidden: false }) as object,
        },
        can: {
          ...{ delete: false, assign: false },
          writable: expect.arrayContaining(['joint_no', 'remark']) as unknown,
        },
      },
    ])
    const reader = await matched(place, as(place, 'reader'), [['P-1', 'A', 'W01']], { columns })
    // the number is found by whoever does not write it, and nothing is open to them
    expect(answers(reader)).toEqual([id('w1')])
    expect(reader.records[0]?.can).toEqual({ delete: false, assign: false, writable: [] })
  })

  it('that is not all there is none, and it says which part', async () => {
    const rows = [
      ['P-1', 'A', ''],
      ['', 'A', 'W01'],
      ['', '', ''],
      ['P-1', 'A', ' \u00a0 '],
      ['P-9', 'A', 'W01'],
      ['P-1', 'Z', 'W01'],
      ['P-1', 'P-2 / A', 'W01'],
      ['P-1', 'A', 'W99'],
    ]
    const found = await matched(place, as(place), rows)
    const missing = (part?: string, links: object = {}, more: object = {}): object => ({
      ...{ missing: true, links, ...more },
      ...(part === undefined ? {} : { part }),
    })
    expect(answers(found)).toEqual([
      ...[missing('joint_no'), missing('plan'), missing('plan'), missing('joint_no')],
      missing('plan'),
      missing('piece', { plan: link('p1', 'P-1') }),
      missing('piece', { plan: link('p1', 'P-1') }, { elsewhere: true }),
      missing(undefined, onP1()),
    ])
    expect(found.records).toEqual([])
    // a part that is not among the fields is empty in every row
    const short = await matched(place, as(place), [['P-1', 'W01']], {
      fields: ['plan', 'joint_no'],
    })
    expect(answers(short)).toEqual([missing(undefined, { plan: link('p1', 'P-1') })])
    const less = await matched(place, as(place), [['P-1']], { fields: ['plan'] })
    expect(answers(less)).toEqual([missing('joint_no')])
  })

  it('that is closed, deleted or never was has one answer', async () => {
    const rows = ['W03', 'W04', 'W44', 'W99'].map((no) => ['P-1', 'A', no])
    const own = await matched(place, as(place, 'own'), rows)
    const none = { missing: true, links: onP1(), near: [] }
    expect(own.matches).toEqual([none, none, none, none])
    expect(own.records).toEqual([])
    expect(answers(await matched(place, as(place), rows))[0]).toEqual(id('theirs'))
  })

  it('on a plan the person does not see has no plan; the number of a record they see is near it', async () => {
    const rows = [
      ['P-8', '', 'W01'],
      ['P-8', '', 'W02'],
      ['P-9', '', 'W02'],
    ]
    const own = await matched(place, as(place, 'own'), rows)
    const noPlan = { missing: true, part: 'plan', links: {} }
    expect(answers(own)).toEqual([noPlan, noPlan, noPlan])
    expect(nearOf(own)).toEqual([[[id('onHidden').id, 'spelling']], [], []])
    expect(answers(await matched(place, as(place), rows))[0]).toEqual(id('onHidden'))
  })

  it('it had before is said to be an old one, also when only what it stands on was renamed', async () => {
    const found = await matched(place, as(place), [
      ['P-1', 'A', 'W07'],
      ['P-1', 'P-1 / B-OLD', 'W01'],
      // both had it, and nobody has it now
      ['P-2', 'A', 'W10'],
      ['P-2', 'A', 'W20'],
    ])
    expect(answers(found)).toEqual([
      { ...id('w2'), old: true },
      { ...id('onRenamed'), old: true },
      { many: true, old: true, links: onP2() },
      // today it is the number of another one
      id('taken'),
    ])
    expect(found.records.find((one) => one.id === id('w2').id)?.key).toBe('P-1 / A / W02')
    // for whoever does not see whose it is today it is the old one, as if there were no other
    expect(answers(await matched(place, as(place, 'own'), [['P-2', 'A', 'W20']]))).toEqual([
      { ...id('had'), old: true },
    ])
  })

  it('is answered in its place, a thousand at once, and the same as one by one', async () => {
    const some = [
      ...[
        ['P-1', 'A', 'W01'],
        ['P-1', 'A', 'W1'],
        ['P-2', '', 'W01'],
      ],
      ...[
        ['P-9', '', 'W01'],
        ['P-1', 'A', 'W07'],
        ['', '', ''],
        ['P-2', 'A', 'W10'],
      ],
    ]
    const single: MatchedRow[] = []
    for (const row of some) single.push(...(await matched(place, as(place), [row])).matches)
    const rows = Array.from({ length: 1000 }, (_v, n) => some[(n * 3) % 7] ?? [])
    const { matches } = await matched(place, as(place), rows)
    expect(matches).toEqual(rows.map((_row, n) => single[(n * 3) % 7]))
  })

  it('is not asked by a field the person does not see, nor by one that is no part of it', async () => {
    const refused = { ok: false, code: 'unknown_field' }
    const row = [['1']]
    for (const [who, asked] of [
      ['all', { fields: ['nowhere'] }],
      ['all', { fields: ['remark'] }],
      ['all', { fields: ['plan.plan_no'] }],
      ['all', { fields: ['joint_no'], columns: ['nowhere'] }],
      // closed to them: the number itself, and what is asked of the records
      ['blind', { fields: ['joint_no'] }],
      ['blind', { fields: ['plan'], columns: ['remark'] }],
    ] as const)
      expect(await match(place, as(place, who), row, asked)).toEqual(refused)
    expect(await match(place, as(place), row, { type: 'scrap', fields: ['firm'] })).toEqual(refused)
  })
})

describe('a number that may mean another record', () => {
  let place: Place
  let on: (parts: readonly [Numbered, Numbered | null, string], more?: object) => Numbered
  let p1: Numbered
  let pieces: Readonly<Record<'a' | 'b', Numbered>>
  const nearTo = async (
    records: readonly Numbered[],
    row: readonly string[],
    role: Asker['role'] = 'all',
  ): Promise<{
    readonly answer: object
    readonly near: readonly (readonly [string, string])[]
  }> => {
    const at = await newPlace()
    // the records of a test are its own: each has a project
    const parties = new Map(place.companies.map(({ id }, n) => [id, at.companies[n]?.id ?? '']))
    const moved = records.map((r) => ({ ...r, party: parties.get(r.party ?? '') ?? null }))
    await db.add(at.world, moved, linksOf(records))
    const found = await matched(at, as(at, role), [row])
    return { answer: answers(found)[0] ?? {}, near: nearOf(found)[0] ?? [] }
  }
  const fresh = (): void => {
    const { companies, us } = place
    const of = (type: string, parts: readonly Part[], more = {}): Numbered =>
      numbered(type, parts, companies, { party: us, ...more })
    p1 = of('plan', ['P-1'])
    pieces = { a: of('piece', ['A'], { on: p1 }), b: of('piece', ['B'], { on: p1 }) }
    on = (parts, more = {}) => joint(parts, companies, { party: us, ...more })
  }
  beforeAll(async () => {
    place = await newPlace()
  })

  it.each(['W1', 'W-01', 'W 01', '01', '1', 'w001'])(
    'W01 is never %s, and is near it',
    async (no) => {
      fresh()
      const w01 = on([p1, pieces.a, 'W01'])
      const { answer, near } = await nearTo([p1, pieces.a, w01], ['P-1', 'A', no])
      expect(answer).toMatchObject({ missing: true })
      expect(near).toEqual([[w01.id, 'spelling']])
    },
  )

  it.each(['W10', 'W1A', 'V01', 'W0'])('W01 is not near %s', async (no) => {
    fresh()
    const w01 = on([p1, pieces.a, 'W01'])
    expect((await nearTo([p1, pieces.a, w01], ['P-1', 'A', no])).near).toEqual([])
  })

  it('one of a piece is near the row without one, and the other way round', async () => {
    fresh()
    const [ofA, ofNone] = [on([p1, pieces.a, 'W01']), on([p1, null, 'W01'])]
    expect(await nearTo([p1, pieces.a, ofA], ['P-1', '', 'W01'])).toMatchObject({
      ...{ answer: { missing: true }, near: [[ofA.id, 'empty']] },
    })
    fresh()
    const alone = on([p1, null, 'W01'])
    expect(await nearTo([p1, pieces.a, alone], ['P-1', 'A', 'W01'])).toMatchObject({
      ...{ answer: { missing: true }, near: [[alone.id, 'empty']] },
    })
    // also when the row itself is found
    fresh()
    const both = [on([p1, pieces.a, 'W01']), on([p1, null, 'W01'])]
    expect(await nearTo([p1, pieces.a, ...both], ['P-1', '', 'W01'])).toEqual({
      ...{ answer: { id: both[1]?.id }, near: [[both[0]?.id, 'empty']] },
    })
    expect(ofNone.id).not.toBe(alone.id)
  })

  it('of two pieces that are both filled in is two', async () => {
    fresh()
    const ofB = on([p1, pieces.b, 'W01'])
    expect((await nearTo([p1, pieces.a, pieces.b, ofB], ['P-1', 'A', 'W01'])).near).toEqual([])
  })

  it('is near by its plan and its piece as well, though neither is found by its text', async () => {
    fresh()
    const w01 = on([p1, pieces.a, 'W01'])
    const { answer, near } = await nearTo([p1, pieces.a, w01], ['P 1', 'a', 'W1'])
    expect(answer).toEqual({ missing: true, part: 'plan', links: {} })
    expect(near).toEqual([[w01.id, 'spelling']])
  })

  it('of a record that is closed or deleted is said by nothing', async () => {
    fresh()
    const all = [
      on([p1, pieces.a, 'W01'], { party: place.them }),
      on([p1, pieces.a, 'W-01'], { deleted: true }),
      on([p1, null, 'W1'], { party: place.them }),
    ]
    const own = await nearTo([p1, pieces.a, ...all], ['P-1', 'A', 'W1'], 'own')
    expect(own.near).toEqual([])
    expect(own.answer).toMatchObject({ missing: true })
  })

  it('is one of five at most, those that are only spelled otherwise first', async () => {
    fresh()
    const many = Array.from({ length: 7 }, (_v, n) =>
      numbered('piece', [`N${String(n)}`], place.companies, { on: p1, party: place.us }),
    )
    const ofEach = many.map((piece) => on([p1, piece, 'W01']))
    const spelled = on([p1, null, 'W1'])
    const { near } = await nearTo([p1, ...many, ...ofEach, spelled], ['P-1', '', 'W01'])
    expect(NEAREST).toBe(5)
    expect(near).toEqual([
      [spelled.id, 'spelling'],
      ...ofEach.slice(0, 4).map(({ id }) => [id, 'empty']),
    ])
  })

  it('comes as a record where it is the only one, so that the row can be written to it', async () => {
    const at = await newPlace()
    const { companies, us } = at
    const plan = numbered('plan', ['P-1'], companies, { party: us })
    const [w1, w2a, w2b] = ['W1', 'W2', 'W-2'].map((no) =>
      joint([plan, null, no], companies, { party: us }),
    ) as unknown as [Numbered, Numbered, Numbered]
    await add(at, [plan, w1, w2a, w2b])
    const rows = [
      ['P-1', '', 'W01'],
      ['P-1', '', 'W02'],
    ]
    const found = await matched(at, as(at), rows, { columns: ['joint_no'] })
    expect(found.matches.map(({ near }) => near.length)).toEqual([1, 2])
    expect(found.records.map(({ id, values }) => [id, values])).toEqual([
      [w1.id, { joint_no: 'W1' }],
    ])
  })
})

describe('a number with a company, a day or an amount in it', () => {
  it('is that of the company that is named, and says nothing of one the person does not see', async () => {
    const at = await newPlace()
    const { companies, us, them } = at
    const sheet = (no: string, party: string, more: object = {}): Numbered =>
      numbered('sheet', [no, { party }], companies, { party, ...more })
    const [ours, theirs] = [sheet('S-1', us), sheet('S-1', them)]
    // ours today, and theirs before
    const moved = sheet('S-3', us, { before: [['S-2', { party: them }]] })
    await add(at, [ours, theirs, moved])
    const asked = { type: 'sheet', fields: ['sheet_no', 'firm'] }
    const rows = [
      ['s-1', 'örnek inşaat'],
      ['S-1', 'Rakip Yapı'],
      ['S-1', 'Kimse'],
      ['S-1', ''],
      ['S-2', 'Rakip Yapı'],
      ['S-01', 'Rakip Yapı'],
    ]
    const none = { missing: true, links: {} }
    const wide = await matched(at, as(at), rows, asked)
    expect(answers(wide)).toEqual([
      ...[{ id: ours.id }, { id: theirs.id }, none, { ...none, part: 'firm' }],
      ...[{ id: moved.id, old: true }, none],
    ])
    expect(nearOf(wide)).toEqual([[], [], [], [], [], [[theirs.id, 'spelling']]])
    const own = await matched(at, as(at, 'own'), rows, asked)
    // the rival, and a company that never was: one answer
    expect(own.matches[1]).toEqual({ ...none, near: [] })
    expect(own.matches).toEqual([
      ...[
        { id: ours.id, near: [] },
        { ...none, near: [] },
        { ...none, near: [] },
      ],
      ...[
        { ...none, part: 'firm', near: [] },
        { ...none, near: [] },
        { ...none, near: [] },
      ],
    ])
  })

  it('of two companies that are called the same but for a capital letter is not chosen from', async () => {
    const at = await newPlace(['İki Kardeş', 'iki kardeş'])
    const { companies, us, them } = at
    const [one, two] = [us, them].map((party) =>
      numbered('sheet', ['S-1', { party }], companies, { party }),
    ) as [Numbered, Numbered]
    await add(at, [one, two])
    const asked = { type: 'sheet', fields: ['sheet_no', 'firm'] }
    const rows = [['S-1', 'İKİ KARDEŞ']]
    const wide = await matched(at, as(at), rows, asked)
    expect(answers(wide)).toEqual([{ many: true, links: {} }])
    // whoever sees one of them has no choice to make
    expect(answers(await matched(at, as(at, 'own'), rows, asked))).toEqual([{ id: one.id }])
  })

  it('is compared as it is stored: a day is never near another one', async () => {
    const at = await newPlace()
    const { companies, us } = at
    const visit = (day: string, round: string): Numbered => ({
      ...numbered('visit', [day, round], companies, { party: us }),
      data: { day, round: Number(round) },
    })
    const all = [visit('2026-01-12', '1'), visit('2026-11-02', '1'), visit('2026-01-12', '10')]
    await add(at, all)
    const asked = { type: 'visit', fields: ['round', 'day'] }
    const rows = [
      ['1', '2026-01-12'],
      ['1.0', '2026-11-02'],
      ['01', '2026-01-12'],
      ['1', '2026-01-02'],
      ['x', '2026-01-12'],
    ]
    const found = await matched(at, as(at), rows, asked)
    const none = { missing: true, links: {} }
    expect(answers(found)).toEqual([
      ...[{ id: all[0]?.id }, { id: all[1]?.id }, { id: all[0]?.id }, none, none],
    ])
    expect(found.matches.flatMap(({ near }) => near)).toEqual([])
  })
})

describe('worlds made of the same few numbers', () => {
  const PLANS = ['P-1', 'P1', 'P-01', 'P-2', 'ISO-1', '1']
  const PIECES = ['A', 'A1', 'A-01', 'a 1', 'B']
  const NOS = ['W1', 'W01', 'W-01', 'W 1', '01', '1', 'W10', 'W1A', 'W2', 'V1']

  interface Drawn {
    readonly place: Place
    readonly records: readonly Numbered[]
  }
  async function draw(seed: number): Promise<Drawn & { readonly next: () => number }> {
    const next = random(seed)
    const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T
    const place = await newPlace()
    const { companies, us, them } = place
    const more = (before: () => readonly Part[], often = 0.3): object => ({
      ...{ party: pick([us, them]), deleted: next() < 0.12 },
      before: next() < often ? [before()] : [],
    })
    const plans = PLANS.map((no) =>
      numbered('plan', [no], companies, { ...more(() => []), before: [] }),
    )
    const pieces = plans.flatMap((on) =>
      PIECES.filter(() => next() < 0.5).map((no) =>
        numbered('piece', [no], companies, {
          ...{ on, ...more(() => [pick(PLANS), pick(PIECES)]) },
        }),
      ),
    )
    const joints = Array.from({ length: 90 }, () => {
      const on = pick(plans)
      const own = pieces.filter((piece) => piece.on === on)
      const piece = next() < 0.35 || own.length === 0 ? null : pick(own)
      const old = (): readonly Part[] => [pick(PLANS), pick([...PIECES, '']), pick(NOS)]
      return joint([on, piece, pick(NOS)], companies, more(old))
    })
    const taken = new Set<string>()
    const records = [...plans, ...pieces, ...joints].filter((r) => {
      const key = `${r.type} ${r.key.toLowerCase()}`
      return r.deleted || (!taken.has(key) && taken.add(key).size > 0)
    })
    await add(place, records)
    return { place, records, next }
  }
  const rowsOf = (next: () => number): readonly (readonly [string, string, string])[] => {
    const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T
    return Array.from({ length: 250 }, () => {
      const plan = pick([...PLANS, ...PLANS, 'p-1', 'P-3', ''])
      const piece = pick(['', '', ...PIECES, `${pick(PLANS)} / ${pick(PIECES)}`])
      return [plan, piece, pick([...NOS, ...NOS, 'w01', ''])]
    })
  }

  it.each(Array.from({ length: 16 }, (_v, n) => n + 1))(
    'world %i: every row is what it is by hand',
    async (seed) => {
      const { place, records, next } = await draw(seed)
      const rows = rowsOf(next)
      const counts = { record: 0, old: 0, missing: 0, near: 0 }
      for (const role of ['all', 'own'] as const) {
        const who = { ...as(place), role }
        const { matches, records: read } = await matched(place, who, rows, {
          columns: ['joint_no'],
        })
        const byHand = rows.map((row) => matchedByHand({ records, ...place }, who, row))
        expect(matches.map(({ near, ...is }, n) => ({ row: rows[n], is, near }))).toEqual(
          byHand.map(({ is, near }, n) => ({ row: rows[n], is, near: near.slice(0, NEAREST) })),
        )
        const wanted = byHand.flatMap(({ is, near }) => [
          ...('id' in is ? [is.id as string] : []),
          ...(near.length === 1 ? near.map(({ id }) => id) : []),
        ])
        expect(new Set(read.map(({ id }) => id))).toEqual(new Set(wanted))
        expect(read).toHaveLength(new Set(wanted).size)
        for (const { is, near } of byHand) {
          if ('id' in is) counts['old' in is ? 'old' : 'record'] += 1
          else counts.missing += 1
          if (near.length > 0) counts.near += 1
        }
      }
      expect(Math.min(counts.record, counts.missing, counts.near)).toBeGreaterThan(15)
      expect(counts.old).toBeGreaterThan(0)
    },
  )

  it.each(Array.from({ length: 8 }, (_v, n) => n + 101))(
    'world %i: what is closed to a person may as well never have been',
    async (seed) => {
      const { place, records, next } = await draw(seed)
      const rows = rowsOf(next)
      const isOpen = (r: Numbered): boolean => !r.deleted && r.party === place.us
      // the same project with only what they see. A piece keeps its number and stands on a plan that is closed to them
      // here too, but on one with nothing in common with the first
      const twin = await newPlace(['Örnek İnşaat', 'Başka Firma'])
      const twins = new Map(records.map((r) => [r.id, randomUUID()]))
      const again = records.map((r): Numbered => {
        const id = twins.get(r.id) ?? ''
        const known = (one: Numbered | null): Numbered | null =>
          one === null ? null : { ...one, id: twins.get(one.id) ?? '' }
        const piece = 'piece' in r ? { piece: known(r.piece as Numbered | null) } : {}
        const same = { ...r, ...{ id, party: twin.us, on: known(r.on) }, ...piece }
        return isOpen(r)
          ? same
          : { ...same, party: twin.them, key: `Z ${id}`, before: [], data: {} }
      })
      await add(twin, again)
      const [here, there] = [
        await matched(place, as(place, 'own'), rows, { columns: ['joint_no', 'remark'] }),
        await matched(twin, as(twin, 'own'), rows, { columns: ['joint_no', 'remark'] }),
      ]
      const inTwin = (one: unknown): unknown => {
        const text = JSON.stringify(one)
        return JSON.parse(text.replace(/[0-9a-f-]{36}/gu, (id) => twins.get(id) ?? id))
      }
      expect(inTwin(here.matches)).toEqual(there.matches)
      expect(inTwin(here.records)).toEqual(there.records)
      expect(here.records.length).toBeGreaterThan(5)
      expect(here.matches.some(({ near }) => near.length > 0)).toBe(true)
    },
  )
})

describe('what the statements ask', () => {
  it('the ends of a number are cut alike in the database', async () => {
    const next = random(3)
    const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T
    const LETTERS = [
      'w',
      'ş',
      'i',
      '0',
      '0',
      '1',
      '2',
      '-',
      ' ',
      '.',
      '\\\\',
      '\\|',
      '@',
      '|',
      '|',
      'ж',
    ]
    const keys = Array.from({ length: 400 }, () =>
      Array.from({ length: Math.floor(next() * 12) }, () => pick(LETTERS)).join(''),
    )
    const flags = [true, false]
    const { world } = await newPlace()
    for (const first of flags)
      for (const last of flags)
        for (const ends of [
          { first: true, last: true },
          { first: true, last: false },
          { first: false, last: true },
        ]) {
          const found = await db.inScope(world, async (tx) => {
            const { rows } = await sql<{ ends: string }>`
              select ${endsInSql(sql.ref('k.key'), ends, { first, last })} as ends
                from unnest(${keys}::text[]) with ordinality k (key, n) order by k.n`.execute(tx)
            return rows.map((row) => row.ends)
          })
          expect(found).toEqual(keys.map((key) => endsAs(key, ends, { first, last })))
        }
  })

  it('no more of them for a thousand rows, and whether a record is seen is asked of the few that are found', async () => {
    const place = await newPlace()
    const { companies, us, world } = place
    const plans = Array.from({ length: 30 }, (_v, n) =>
      numbered('plan', [`P-${String(n)}`], companies, { party: us }),
    )
    const joints = plans.flatMap((plan) =>
      Array.from({ length: 60 }, (_v, n) =>
        joint([plan, null, `W${String(n).padStart(3, '0')}`], companies, { party: us }),
      ),
    )
    const noise = Array.from({ length: 3000 }, () => record('scrap', { party: us }))
    await db.add(world, [...plans, ...joints, ...noise], linksOf([...plans, ...joints]))
    await db.owner.query('analyze')
    const sent = async (rows: readonly (readonly string[])[]): Promise<readonly string[]> => {
      const query = vi.spyOn(pg.Client.prototype, 'query')
      try {
        const { matches } = await matched(place, as(place, 'own'), rows, { columns: ['joint_no'] })
        expect(matches.filter((one) => 'id' in one)).toHaveLength(rows.length)
        return query.mock.calls.map(([one]: readonly unknown[]) =>
          typeof one === 'string' ? one : (one as { text: string }).text,
        )
      } finally {
        query.mockRestore()
      }
    }
    const rows = joints.slice(0, 1000).map(({ on, no }) => [on.parts[0] as string, '', no])
    const [one, many] = [await sent(rows.slice(0, 1)), await sent(rows)]
    expect(many).toHaveLength(one.length)
    // the one that looks through all numbers asks neither who sees them nor for their values
    const [scan, ...more] = many.filter((text) => text.includes('split_part'))
    expect(more).toEqual([])
    expect(scan).not.toMatch(/party_id|data|exists/u)
    // and the one that asks it is given the ids
    const seen = many.filter(
      (text) => /f as materialized/u.test(text) && text.includes('r.id = any'),
    )
    expect(seen).toHaveLength(1)
  })
})
