import { describe, expect, it } from 'vitest'
import type { OpensAnswer } from '../api/imports-schema.ts'
import { OpenWork, type NamedRow } from './open-work.ts'
import { importTargets } from './targets.ts'
import { OPENING } from './test-import.ts'

// What a file names and the program does not have, without a file (decision 0034 §4).

interface Listed {
  readonly id: string
  readonly type: string
  readonly key: Readonly<Record<string, string>>
  readonly values: Readonly<Record<string, string>>
}
const works = (): OpenWork => {
  let last = 0
  const newId = (): string => `new-${String((last += 1))}`
  return new OpenWork(
    OPENING.entry,
    importTargets(OPENING.table, OPENING.entry),
    newId as () => ReturnType<typeof crypto.randomUUID>,
  )
}
const row = (
  index: number,
  texts: Readonly<Record<string, string>>,
  more: Partial<NamedRow> = {},
): NamedRow => ({
  ...{ index, number: index + 2, links: {}, settled: new Set(), day: null },
  texts: new Map(Object.entries(texts)),
  ...more,
})
const listed = (work: OpenWork, most = Infinity): readonly Listed[] =>
  JSON.parse(work.nextRequest(most)?.text ?? '[]') as Listed[]
const TYPES = ['region', 'forest', 'grove', 'keeper'].map((type) => ({
  ...{ type, canOpen: true, roles: null },
}))
const plain = { similar: [], like: [], required: [], code: null }
const tell = (
  work: OpenWork,
  how: (one: Listed) => Partial<OpensAnswer['opens'][number]> = () => ({}),
): readonly Listed[] => {
  const asked = listed(work)
  work.told({ types: TYPES, opens: asked.map((one) => ({ id: one.id, ...plain, ...how(one) })) })
  return asked
}

describe('what a file names and is not there', () => {
  it('is found once for each number on what it stands on, with what all its rows say', () => {
    const work = works()
    const north = { owner: 'owner-1' }
    expect(
      work.collect([
        row(0, { forest: 'F-9', grove: 'G1', region: 'R1' }, { links: north }),
        row(1, { forest: 'f-9', grove: 'G2', region: 'R1' }, { links: north }),
        row(2, { forest: 'F-8', grove: 'G1', region: 'R1' }, { links: { owner: 'owner-2' } }),
        row(3, { forest: 'F-8', grove: 'G1' }, { links: north }),
      ]),
    ).toEqual({ isNews: true })
    const asked = listed(work)
    const idOf = (title: string): string | undefined =>
      asked.find((one) => one.key.title === title)?.id
    expect(asked.map(({ type, key, values }) => ({ type, key, values }))).toEqual([
      { type: 'region', key: { title: 'R1' }, values: {} },
      { type: 'forest', key: { title: 'F-9' }, values: { region: idOf('R1'), owner: 'owner-1' } },
      { type: 'grove', key: { forest: idOf('F-9'), title: 'G1' }, values: { owner: 'owner-1' } },
      { type: 'grove', key: { forest: idOf('F-9'), title: 'G2' }, values: { owner: 'owner-1' } },
      // Its rows do not agree: neither is said.
      { type: 'forest', key: { title: 'F-8' }, values: {} },
      { type: 'grove', key: { forest: idOf('F-8'), title: 'G1' }, values: {} },
    ])
  })

  it('is asked about in parts, each with what it stands on', () => {
    const work = works()
    work.collect([0, 1, 2].map((i) => row(i, { forest: 'F-9', grove: `G${String(i)}` })))
    const parts: string[][] = []
    for (let i = 0; i < 5; i += 1) {
      const asked = listed(work, 2)
      if (asked.length === 0) break
      parts.push(asked.map(({ key }) => key.title ?? ''))
      work.told({ types: TYPES, opens: asked.map(({ id }) => ({ id, ...plain })) })
    }
    expect(parts).toEqual([
      ['F-9', 'G0'],
      ['F-9', 'G1'],
      ['F-9', 'G2'],
    ])
  })

  it('counts a row once, the days of its rows, and nothing of a row that is not written anyway', () => {
    const work = works()
    const there = { forest: 'f', owner: 'owner-1' }
    work.collect([
      row(0, { 'keepers[0]': 'K1', 'keepers[1]': 'K1' }, { links: there, day: '2026-03-02' }),
      row(1, { 'keepers[1]': 'k1', seed: 'S1' }, { links: there, day: '2026-02-01' }),
      // Several forests are called so, and the grove has none to stand on.
      row(2, { forest: 'F', grove: 'G' }, { settled: new Set(['forest']) }),
    ])
    tell(work)
    expect(work.list('keepers', 'all', 0, 9)).toMatchObject([
      { text: 'K1', rows: 2, days: ['2026-02-01', '2026-03-02'], isTicked: true },
    ])
    const { types, others } = work.view()
    expect(types.map(({ path, isListed }) => [path, isListed])).toEqual([['keepers', true]])
    expect(others).toEqual([{ path: 'seed', count: 1, rows: 1, examples: ['S1'] }])
  })
})

describe('what is said of them', () => {
  it('leaves out what stands on one that is not opened, and says how many rows that costs', () => {
    const work = works()
    work.collect([row(0, { forest: 'F-9', grove: 'G1' }), row(1, { forest: 'F-8', grove: 'G1' })])
    const [forest] = tell(work)
    expect(work.startWriting()).toBe(4)
    work.say(forest?.id ?? '', 'leave')
    expect(work.startWriting()).toBe(2)
    expect(work.view().types.map(({ path, lostRows }) => [path, lostRows])).toEqual([
      ['forest', 1],
      ['grove', 1],
    ])
  })

  it('opens nothing that is alike before it is said, and binds the same one to the other', () => {
    const work = works()
    work.collect([row(0, { 'keepers[0]': 'K14' }), row(1, { 'keepers[0]': 'K-014' })])
    const [one, other] = tell(work, (own) => ({
      like: [own.key.title === 'K14' ? 'new-2' : 'new-1'],
    }))
    expect(work.apply()).toEqual([])
    expect(work.view().types).toMatchObject([{ alike: 2, tickable: 0 }])
    work.tickAll('keepers', true)
    expect(work.apply()).toEqual([])
    work.say(one?.id ?? '', { same: other?.id ?? '' })
    expect(work.apply()).toEqual([0, 1])
    expect([work.idFor(0, 'keepers[0]'), work.idFor(1, 'keepers[0]')]).toEqual([
      other?.id,
      other?.id,
    ])
    expect(work.startWriting()).toBe(1)
    // It is said once: the same rows are not asked about for ever.
    expect(work.apply()).toEqual([])
  })

  it('asks about a row once, in whatever order its columns name what stands on the other', () => {
    const work = works()
    const rows = [row(0, { grove: 'G1', forest: 'F-9' })]
    work.collect(rows)
    tell(work)
    expect(work.apply()).toEqual([0])
    work.collect(rows)
    expect(work.apply()).toEqual([])
    // The one it stands on stays: with one name fewer it is another question.
    const [grove] = work.list('grove', 'all', 0, 1)
    work.say(grove?.id ?? '', 'leave')
    expect(work.apply()).toEqual([0])
    expect([work.idFor(0, 'grove'), work.idFor(0, 'forest')]).toEqual([undefined, 'new-1'])
  })

  it('keeps what was said of one when another is said to be the same as it', () => {
    const work = works()
    work.collect(['F-9', 'F 9'].map((forest, i) => row(i, { forest })))
    const there = { id: 'there', key: 'F9' }
    const [one, other] = tell(work, ({ id }) => ({
      ...{ similar: [there], like: [id === 'new-1' ? 'new-2' : 'new-1'] },
    }))
    const [first, second] = [one?.id ?? '', other?.id ?? '']
    // Not asked itself yet: it is not opened by what is said of the other.
    work.say(second, { same: first })
    expect(work.startWriting()).toBe(0)
    work.say(first, { same: 'there' })
    work.say(second, { same: first })
    work.apply()
    expect([work.idFor(0, 'forest'), work.idFor(1, 'forest')]).toEqual(['there', 'there'])
    expect(work.startWriting()).toBe(0)
    // Each the same as the other: the last word counts, and one is opened for both.
    work.say(second, 'open')
    work.say(first, { same: second })
    work.say(second, { same: first })
    work.apply()
    expect([work.idFor(0, 'forest'), work.idFor(1, 'forest')]).toEqual([first, first])
    expect(work.startWriting()).toBe(1)
  })

  it('does not open once more what another one is the same as, when that is written by now', () => {
    const work = works()
    work.collect(['F-9', 'F 9'].map((forest, i) => row(i, { forest })))
    const [one, other] = tell(work, ({ id }) => ({ like: [id === 'new-1' ? 'new-2' : 'new-1'] }))
    const [first, second] = [one?.id ?? '', other?.id ?? '']
    work.say(second, { same: first })
    work.apply()
    expect([0, 1].map((at) => work.opensOf(at).map(({ id }) => id))).toEqual([[first], [first]])
    // Its part is written, and the upload goes on.
    work.restart()
    work.collect([row(0, {}, { links: { forest: first } }), row(1, { forest: 'F 9' })])
    work.apply()
    expect(work.idFor(1, 'forest')).toBe(first)
    expect(work.opensOf(1)).toEqual([])
    expect(work.startWriting()).toBe(0)
  })

  it('does not call rows lost whose grove is looked for in another forest first', () => {
    const work = works()
    work.collect([row(0, { forest: 'F-9', grove: 'G1' })])
    const [forest] = tell(work, ({ type }) =>
      type === 'forest' ? { similar: [{ id: 'there', key: 'F9' }] } : {},
    )
    expect(work.view().types.map(({ lostRows }) => lostRows)).toEqual([1, 1])
    work.say(forest?.id ?? '', { same: 'there' })
    expect(work.view().types.map(({ lostRows }) => lostRows)).toEqual([0, 0])
  })

  it('does not give one of several companies what is filled in for the others', () => {
    const work = works()
    const of = (owner?: string): Partial<NamedRow> => ({
      links: { forest: 'f', ...(owner === undefined ? {} : { owner }) },
    })
    work.collect([
      row(0, { 'keepers[0]': 'K1', owner: 'North' }, of('owner-1')),
      row(1, { 'keepers[0]': 'K1', owner: 'South' }, of('owner-2')),
      row(2, { 'keepers[0]': 'K2' }, of()),
    ])
    tell(work, () => ({ required: ['firm'] }))
    work.fill('keeper', 'firm', 'owner-3')
    expect(work.view().isReady).toBe(false)
    const [keeper] = work.list('keepers', 'all', 0, 1)
    expect(keeper).toMatchObject({ text: 'K1', isOpen: true })
    work.chooseCompany(keeper?.id ?? '', 'owner-2')
    expect(work.view().isReady).toBe(true)
    work.startWriting()
    const rows = work.nextRows(400).rows.map((text) => JSON.parse(text) as object)
    expect(rows).toMatchObject([
      { values: { title: 'K1', firm: 'owner-2' } },
      { values: { title: 'K2', firm: 'owner-3' } },
    ])
  })

  it('opens a text that may be several numbers only when that one is ticked', () => {
    const work = works()
    const texts = ['K-014 / K-027', 'K1,K2', 'K1\nK2', 'A/014', 'N/A', 'K-3 /', 'K-4']
    work.collect([
      ...texts.map((text, i) => row(i, { 'keepers[1]': text })),
      // no place of several: a number may be written so
      row(9, { forest: 'F-1/2' }),
    ])
    tell(work)
    const seen = (path: string): unknown =>
      work.list(path, 'all', 0, 9).map((one) => [one.text, one.isSeveral, one.isTicked])
    const expected = texts.map((text, i) => [text, i < 3, i > 2])
    expect(seen('keepers')).toEqual(expected)
    expect(seen('forest')).toEqual([['F-1/2', false, true]])
    expect(work.view().types).toMatchObject([
      { path: 'forest' },
      { path: 'keepers', count: 7, tickable: 4, ticked: 4 },
    ])
    work.tickAll('keepers', true)
    expect(seen('keepers')).toEqual(expected)
    const [first] = work.list('keepers', 'all', 0, 1)
    work.say(first?.id ?? '', 'open')
    expect(work.idFor(0, 'keepers[1]')).toBeUndefined()
    expect(work.apply()).toContain(0)
    expect(work.idFor(0, 'keepers[1]')).toBe(first?.id)
    work.tickAll('keepers', false)
    expect(work.startWriting()).toBe(1)
  })

  it('asks for what they need, the company of one of several by itself', () => {
    const work = works()
    const of = (owner: string): Partial<NamedRow> => ({ links: { forest: 'f', owner } })
    work.collect([
      row(0, { 'keepers[0]': 'K1', owner: 'North' }, of('owner-1')),
      row(1, { 'keepers[0]': 'K1', owner: 'South' }, of('owner-2')),
      row(2, { forest: 'F-9' }),
    ])
    tell(work, ({ type }) => ({ required: type === 'keeper' ? ['firm'] : ['survey'] }))
    expect(work.view().isReady).toBe(false)
    const [keeper] = work.list('keepers', 'all', 0, 1)
    expect(keeper).toMatchObject({
      isOpen: true,
      companies: [
        { id: 'owner-1', text: 'North' },
        { id: 'owner-2', text: 'South' },
      ],
    })
    work.chooseCompany(keeper?.id ?? '', 'owner-2')
    expect(work.view().isReady).toBe(false)
    expect(work.view().types.find(({ path }) => path === 'forest')?.asks).toMatchObject([
      { field: 'survey', count: 1, given: null },
    ])
    work.fill('forest', 'survey', ' S-1 ')
    expect(work.view().isReady).toBe(true)
    work.startWriting()
    const parts = [work.nextRows(400).rows.map((text) => JSON.parse(text) as object)]
    work.chunkWritten({ written: [], refused: [] } as never)
    parts.push(work.nextRows(400).rows.map((text) => JSON.parse(text) as object))
    expect(parts).toMatchObject([
      [{ op: 'create', type: 'forest', row: 4, values: { title: 'F-9', survey: 'S-1' } }],
      [{ op: 'create', type: 'keeper', row: 2, values: { title: 'K1', firm: 'owner-2' } }],
    ])
  })

  it('cannot open what the server says cannot be, nor what the page has no question for', () => {
    const work = works()
    work.collect([row(0, { forest: 'F-9' }), row(1, { forest: 'F-8' })])
    tell(work, ({ key }) => (key.title === 'F-9' ? { code: 'forbidden' } : { required: ['depth'] }))
    work.tickAll('forest', true)
    expect(work.startWriting()).toBe(0)
    expect(work.view().types[0]?.failed).toEqual([
      { code: 'forbidden', count: 1 },
      { code: 'required', count: 1 },
    ])
  })
})
