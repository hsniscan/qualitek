// The number of a record typed whole into the cell of a link, with the strokes as people type them: "ISO-1/SP-1"
// (decision 0024, "İki karar daha"). A plan that is typed has to be the plan of the row.
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resolveTexts } from '../../src/index.ts'
import type { Resolved, TextAsked } from '../../src/index.ts'
import { random } from './random-world.ts'
import { keyOf, numbered, readerOf, resolvedByHand } from './numbers-world.ts'
import type { Company, Numbered, Part, Who } from './numbers-world.ts'
import { addKeys, nameParty } from './read-world.ts'
import { link, openTestDatabase } from './world.ts'
import type { TestDatabase, World } from './world.ts'

const MISSING: Resolved = { missing: true }
const MANY: Resolved = { many: true }
const ELSEWHERE: Resolved = { elsewhere: true }

let db: TestDatabase
let world: World
const companies: readonly Company[] = [
  { id: randomUUID(), key: 'co_0', name: 'Örnek İnşaat' },
  { id: randomUUID(), key: 'co_1', name: 'Rakip / Yapı' },
]
const [us, them] = companies.map(({ id }) => id) as [string, string]
const of = (type: string, parts: readonly Part[], more = {}): Numbered =>
  numbered(type, parts, companies, { party: us, ...more })

const [p1, p2] = [of('plan', ['P-1']), of('plan', ['P-2'])]
const hidden = of('plan', ['P-8'], { party: them })
const p1a = of('piece', ['A'], { on: p1 })
const p2a = of('piece', ['A'], { on: p2, before: [['P-2', 'OLD']] })
const p1b = of('piece', ['B'], { on: p1 })
const theirs = of('piece', ['Z'], { on: p1, party: them })
const onHidden = of('piece', ['A'], { on: hidden })
const binned = of('piece', ['BIN'], { on: p1, deleted: true })
// the same letters, with the stroke inside a number
const stroke = of('piece', ['C/1'], { on: p1 })
const inner = of('piece', ['1'], { on: of('plan', ['P-3/C']) })
const outer = of('piece', ['C/1'], { on: of('plan', ['P-3']) })
// its name is that of a piece on no plan at all
const loose = of('piece', ['ALONE'])
const [tagUs, tagThem] = [us, them].map((party) => of('tag', ['T-1', { party }], { on: p1, party }))
const records = [
  ...[p1, p2, hidden, p1a, p2a, p1b, theirs, onHidden, binned, stroke, loose],
  ...[inner.on, inner, outer.on, outer, tagUs, tagThem],
].filter((one) => one !== null && one !== undefined)

beforeAll(async () => {
  db = await openTestDatabase()
  world = await db.project(companies.map(({ id }) => ({ id, kind: 'subcontractor' })))
  for (const { id, key, name } of companies) await nameParty(db.owner, id, key, name)
  const links = records.flatMap((r) => (r.on === null ? [] : [link(r, 'plan', r.on)]))
  await db.add(world, records, links)
  await addKeys(db.owner, world, p2a, [keyOf(['P-2', 'OLD'], companies)])
})
afterAll(() => db.close())

type Asked = readonly [text: string, plan: Numbered | string | null, answer: Resolved]

/** The answers, each held against the one worked out by hand as well. */
async function check(role: Who['role'], field: string, asked: readonly Asked[]): Promise<void> {
  const who: Who = { role, id: randomUUID(), us }
  const reader = readerOf(world, who)
  const grant = reader.access.record('joint', 'read')
  if (grant === null) throw new Error('no grant')
  const resolve = asked.map(([text, on]): TextAsked => {
    if (on === null) return { text }
    return { text, with: { plan: typeof on === 'string' ? on : on.id } }
  })
  const found = await db.inScope(world, (tx) => resolveTexts(tx, reader, grant, { field, resolve }))
  if (!found.ok) throw new Error(found.code)
  const shown = (answers: readonly Resolved[]): readonly unknown[] =>
    asked.map(([text, on], n) => [text, typeof on === 'string' ? on : on?.key, answers[n]])
  expect(shown(found.resolved)).toEqual(shown(asked.map(([, , answer]) => answer)))
  const byHand = resolve.map((one) => resolvedByHand({ records, companies }, who, field, one))
  expect(shown(byHand)).toEqual(shown(asked.map(([, , answer]) => answer)))
}
const is = ({ id }: Numbered): Resolved => ({ id })

describe('a whole number with its strokes typed as people type them', () => {
  it('is the record, with the plan of the row beside it or none', async () => {
    const ways = ['P-1 / A', 'P-1/A', 'p-1/a', 'P-1 /A', 'P-1/ A', '  P-1  /  A ']
    await check('all', 'piece', [
      ...ways.map((text): Asked => [text, p1, is(p1a)]),
      ...ways.map((text): Asked => [text, null, is(p1a)]),
      // the short one is as it was
      ['A', p1, is(p1a)],
      ['A', p2, is(p2a)],
      ['A', null, MISSING],
    ])
  })

  it('may have a company in it, whose name has a stroke of its own', async () => {
    await check('all', 'tag', [
      ['P-1/T-1/Örnek İnşaat', p1, is(tagUs as Numbered)],
      ['P-1/T-1/Rakip/Yapı', p1, is(tagThem as Numbered)],
      ['T-1/Rakip / Yapı', p1, is(tagThem as Numbered)],
      // one of each company
      ['P-1/T-1', p1, MANY],
      ['P-1/T-1', null, MANY],
    ])
    await check('own', 'tag', [['P-1/T-1', p1, is(tagUs as Numbered)]])
  })

  it('may be one it had before', async () => {
    await check('all', 'piece', [
      ['P-2/OLD', p2, is(p2a)],
      ['P-2/OLD', null, is(p2a)],
    ])
  })

  it('that several have is not chosen from, unless one of them is called just so', async () => {
    await check('all', 'piece', [
      // a number with a stroke in it is found as it is written
      ['C/1', p1, is(stroke)],
      ['P-1/C/1', p1, is(stroke)],
      // 'P-3/C / 1' and 'P-3 / C/1'
      ['P-3/C/1', null, MANY],
      ['P-3/C / 1', null, is(inner)],
      ['P-3 / C/1', null, is(outer)],
      ['P-3/C/1', outer.on, is(outer)],
    ])
  })

  it('is never a part of one, nor one without its strokes', async () => {
    const texts = ['P-1/', '/A', 'P-1A', 'P-1 A', 'P-1//A', 'P-1|A', 'P-/1/A', '/', 'P-1/A/']
    await check(
      'all',
      'piece',
      texts.map((text): Asked => [text, p1, MISSING]),
    )
  })
})

describe('a whole number with another plan than the one of the row', () => {
  it('is not taken, and the person is told why', async () => {
    await check('all', 'piece', [
      ['P-1/A', p2, ELSEWHERE],
      ['P-1 / A', p2, ELSEWHERE],
      ['P-2/A', p1, ELSEWHERE],
      // also when there is no such piece on the plan of the row
      ['P-1/B', p2, ELSEWHERE],
    ])
    await check('all', 'tag', [
      ['P-1/T-1', p2, ELSEWHERE],
      ['P-1/T-1/Örnek İnşaat', p2, ELSEWHERE],
    ])
  })

  it('says nothing of what is closed, deleted or never was: that is just not there', async () => {
    await check('own', 'piece', [
      ['P-1/Z', p2, MISSING],
      ['P-1/BIN', p2, MISSING],
      ['P-1/NONE', p2, MISSING],
      // the piece is theirs to see, and by its number it is found without the row too
      ['P-8/A', null, is(onHidden)],
      ['P-8/A', p1, ELSEWHERE],
    ])
    await check('all', 'piece', [['P-1/Z', p2, ELSEWHERE]])
  })

  it('is just not there beside a plan that is not there for this person', async () => {
    await check('own', 'piece', [
      ['P-1/A', hidden, MISSING],
      ['P-8/A', hidden, MISSING],
      ['P-1/A', randomUUID(), MISSING],
    ])
  })

  it('is said only of a number that names its plan', async () => {
    await check('all', 'piece', [
      // short, it is a number this plan does not have
      ['B', p2, MISSING],
      ['ALONE', p2, MISSING],
      ['ALONE', null, is(loose)],
      // and an earlier number is looked for beside its own plan only
      ['P-2/OLD', p1, MISSING],
    ])
  })
})

describe('numbers made of the same few letters and strokes', () => {
  const LETTERS = ['A', 'B', 'A/B', 'A / B', 'B/A', '/A']

  it.each([1, 2, 3, 4])('world %i: every text is what it is by hand', async (seed) => {
    const next = random(seed)
    const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T
    const pair = [randomUUID(), randomUUID()] as const
    const party = (): string => pick(pair)
    const plans = LETTERS.map((no) => of('plan', [no], { party: party() }))
    const drawn = Array.from({ length: 25 }, () => {
      const on = next() < 0.1 ? null : pick(plans)
      return of('piece', [pick(LETTERS)], { on, party: party(), deleted: next() < 0.1 })
    })
    const keys = new Set<string>()
    const pieces = drawn.filter(({ key, deleted }) => {
      const isNew = deleted || !keys.has(key)
      keys.add(key)
      return isNew
    })
    const all = [...plans, ...pieces]
    const place = await db.project(pair.map((id) => ({ id, kind: 'subcontractor' })))
    const links = pieces.flatMap((r) => (r.on === null ? [] : [link(r, 'plan', r.on)]))
    await db.add(place, all, links)
    const counts = new Map<string, number>()
    for (const role of ['all', 'own'] as const) {
      const who: Who = { role, id: randomUUID(), us: pair[0] }
      const reader = readerOf(place, who)
      const grant = reader.access.record('joint', 'read')
      if (grant === null) throw new Error('no grant')
      const texts = LETTERS.flatMap((a) =>
        LETTERS.flatMap((b) => [`${a} / ${b}`, `${a}/${b}`, `${a} /${b}`]),
      )
      const resolve = [...LETTERS, ...texts].flatMap((text): readonly TextAsked[] => [
        { text },
        { text, with: { plan: pick(plans).id } },
      ])
      const field = 'piece'
      const found = await db.inScope(place, (tx) =>
        resolveTexts(tx, reader, grant, { field, resolve }),
      )
      if (!found.ok) throw new Error(found.code)
      const byHand = resolve.map((one) =>
        resolvedByHand({ records: all, companies }, who, field, one),
      )
      expect(resolve.map((one, n) => [one, found.resolved[n]])).toEqual(
        resolve.map((one, n) => [one, byHand[n]]),
      )
      for (const [kind = ''] of byHand.map(Object.keys))
        counts.set(kind, (counts.get(kind) ?? 0) + 1)
    }
    // every kind of answer was given
    expect([...counts.keys()].sort()).toEqual(['elsewhere', 'id', 'many', 'missing'])
  })
})
