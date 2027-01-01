import { describe, expect, it } from 'vitest'
import type { CellValue } from './read/contract.ts'
import { fakeServer, OPENING, sessionOf, type FakeServer, type Trouble } from './test-import.ts'
import type { ImportSession } from './session.ts'

// An upload that opens what its rows name (decision 0034 §4; X25), from the file to the undoing.

type Cells = readonly CellValue[]
const HEAD: readonly string[] = [
  ...['Region', 'Forest', 'Grove', 'Tree no', 'Planted', 'Kind', 'Keeper 1', 'Owner', 'Seed'],
]
const tree = (number: number, more: Partial<Record<string, CellValue>> = {}): Cells => {
  const row: Partial<Record<string, CellValue>> = {
    ...{ Region: 'R-1', Forest: 'F-9', Grove: 'G1', 'Tree no': `T${String(number)}` },
    ...{ Planted: { date: '2026-03-01' }, Kind: 'Oak', 'Keeper 1': 'Ann', Owner: 'North Co' },
    ...more,
  }
  return HEAD.map((name) => row[name] ?? null)
}
const on = (rows: readonly Cells[], server: FakeServer): ReturnType<typeof sessionOf> =>
  sessionOf([HEAD, ...rows], server, { setup: OPENING })
const survey = (session: ImportSession): Promise<void> =>
  session.fillOpens('forest', 'survey', 'S-1')
const titlesOf = (server: FakeServer): readonly string[] =>
  [...server.things.values()].map(({ type, title }) => `${type} ${title}`)
const typesOf = (server: FakeServer): readonly string[] =>
  server.parts.map(({ text }) => {
    const { rows } = JSON.parse(text) as { rows: { type: string }[] }
    return `${String(rows.length)} ${rows[0]?.type ?? ''}`
  })

describe('what the file names and the program does not have', () => {
  it('is opened with one yes, in the first parts, and goes with the undoing (X25)', async () => {
    const server = fakeServer()
    const rows = [
      tree(1),
      tree(2, { Grove: 'G2', 'Keeper 1': 'K-1' }),
      tree(3, { 'Keeper 1': 'K-1', Planted: { date: '2026-04-02' } }),
    ]
    const { session, toCompared } = on(rows, server)
    await toCompared()
    expect(session.state().phase).toBe('opens')
    expect(server.trees.size + server.things.size).toBe(0)
    expect(await session.openRows('keepers', 'all', 0, 9)).toMatchObject([
      { text: 'K-1', rows: 2, days: ['2026-03-01', '2026-04-02'], isTicked: true },
    ])
    // Not without what a new one needs.
    await session.continueOpens()
    expect(session.state()).toMatchObject({ phase: 'opens', opens: { isReady: false } })
    await survey(session)
    await session.continueOpens()
    expect(session.state()).toMatchObject({
      phase: 'compared',
      compared: { toWrite: 8, left: 0, groups: { new: { count: 3 }, refused: { count: 0 } } },
    })
    await session.write()
    expect(typesOf(server)).toEqual(['1 region', '1 forest', '2 grove', '1 keeper', '3 tree'])
    expect(session.state()).toMatchObject({
      phase: 'done',
      run: { opened: 8, planned: 8, refused: 0 },
      written: { written: 8, besides: { opened: 5, refused: 0 } },
    })
    const [region, forest] = [...server.things.values()]
    expect(forest?.data).toEqual({
      ...{ title: 'F-9', survey: 'S-1', owner: 'owner-1', region: region?.id },
    })
    expect([...server.trees.values()].every(({ data }) => data.forest === forest?.id)).toBe(true)

    await session.askUndo()
    await session.undo()
    expect(session.state().phase).toBe('undone')
    expect(server.trees.size + server.things.size).toBe(0)
  })

  it('is opened only for the rows that are written, with what these stand on', async () => {
    const server = fakeServer()
    const rows = [
      tree(1),
      tree(2, { Region: 'R-2', Forest: 'F-8', Grove: 'G2', 'Keeper 1': 'K-1' }),
      tree(3, { Grove: 'G3', 'Keeper 1': 'K-2' }),
    ]
    const { session, toCompared } = on(rows, server)
    await toCompared()
    await survey(session)
    await session.continueOpens()
    const counts = (): readonly number[] =>
      session.state().compared?.openings.map(({ count }) => count) ?? []
    expect(counts()).toEqual([2, 2, 3, 2])
    await session.tick({ index: 1 }, false)
    expect(counts()).toEqual([1, 1, 2, 1])
    expect(session.state().compared?.toWrite).toBe(7)
    await session.tick({ index: 1 }, true)
    expect(counts()).toEqual([2, 2, 3, 2])
    await session.tick({ group: 'new' }, false)
    expect(session.state().compared).toMatchObject({ openings: [], toWrite: 0 })
    await session.tick({ index: 2 }, true)
    await session.write()
    expect(session.state()).toMatchObject({ phase: 'done', run: { opened: 5, refused: 0 } })
    expect(titlesOf(server)).toEqual(['region R-1', 'forest F-9', 'grove G3', 'keeper K-2'])
  })

  it('is not opened for a cell of a record that is there, where the cell is not written', async () => {
    const server = fakeServer()
    server.plant('t1', { forest: 'forest-1', tree: 'T1', kind: 'oak', owner: 'owner-1' })
    const row = tree(1, { Region: null, Forest: 'F-1', Grove: null, 'Keeper 1': 'K-1' })
    const { session, toCompared } = on([row], server)
    await toCompared()
    await session.continueOpens()
    expect(session.state().compared?.openings).toMatchObject([{ count: 1 }])
    await session.tick({ index: 0, path: 'keepers[0]' }, false)
    expect(session.state().compared).toMatchObject({ openings: [], toWrite: 1 })
    await session.write()
    expect(titlesOf(server)).toEqual([])
    expect(server.trees.get('t1')?.data).toMatchObject({ planted: '2026-03-01' })
  })

  it('is asked about again after the columns, until the person goes on from it', async () => {
    const { session, toCompared } = on([tree(1)], fakeServer())
    await toCompared()
    expect(session.state().phase).toBe('opens')
    // Back to the columns, and on without a change: what is needed is still not said.
    await session.toQuestions()
    await session.compare()
    expect(session.state()).toMatchObject({ phase: 'opens', opens: { isReady: false } })
    await survey(session)
    await session.toQuestions()
    await session.compare()
    expect(session.state()).toMatchObject({ phase: 'opens', opens: { isReady: true } })
    await session.continueOpens()
    expect(session.state().phase).toBe('compared')
    // Back from the comparison as well: it was asked for once more, and is not over before they go on again.
    await session.backToOpens()
    await session.toQuestions()
    await session.compare()
    expect(session.state().phase).toBe('opens')
  })

  it('is not asked about where there is none, or none that can be opened from here', async () => {
    const server = fakeServer()
    const { session, toCompared } = on(
      [tree(1, { Region: null, Forest: 'F-1', Grove: null })],
      server,
    )
    await toCompared()
    expect(session.state()).toMatchObject({ phase: 'compared', opens: null })
    const other = on(
      [tree(1, { Region: null, Forest: 'F-1', Grove: null, Seed: 'S-7' })],
      server,
    ).session
    await other.chooseFile(new File(['x'], 'x.xlsx'))
    await other.toQuestions()
    await other.compare()
    expect(other.state()).toMatchObject({
      phase: 'compared',
      compared: { left: 0, red: 1, toWrite: 1 },
    })
    expect(server.asked).not.toContain('opens')
  })

  it('is left: a row goes on without a keeper, and not without a part of its number', async () => {
    const server = fakeServer()
    const { session, toCompared } = on([tree(1, { 'Keeper 1': 'K-1' }), tree(2)], server)
    await toCompared()
    await survey(session)
    await session.tickOpens('keepers', false)
    await session.continueOpens()
    expect(session.state().compared).toMatchObject({
      ...{ left: 0, red: 1, groups: { new: { count: 2 } } },
    })
    // Another answer from the comparison: everything is compared with it.
    await session.backToOpens()
    await session.tickOpens('forest', false)
    await session.continueOpens()
    expect(session.state()).toMatchObject({
      phase: 'compared',
      compared: { groups: { new: { count: 0 }, refused: { count: 2 } } },
    })
    await session.backToOpens()
    await session.tickOpens('forest', true)
    await session.continueOpens()
    await session.write()
    expect(titlesOf(server)).toEqual(['region R-1', 'forest F-9', 'grove G1'])
    expect(server.trees.size).toBe(2)
    expect([...server.trees.values()].map(({ data }) => data['keepers[0]'])).toEqual([
      undefined,
      'keeper-1',
    ])
  })

  it('may be one that is there: its grove is then looked for in that forest', async () => {
    const server = fakeServer()
    server.put('there', 'forest', 'F9')
    server.put('grove', 'grove', 'G1', 'there')
    const rows = [tree(1), tree(2, { Grove: 'G2' })]
    const { session, toCompared } = on(rows, server)
    await toCompared()
    const [forest] = await session.openRows('forest', 'alike', 0, 9)
    expect(forest).toMatchObject({ isTicked: false, similar: [{ id: 'there', key: 'F9' }] })
    await session.sayOpen(forest?.id ?? '', { same: 'there' })
    await session.continueOpens()
    // One grove is there, the other one turns out not to be only now.
    expect(session.state().phase).toBe('opens')
    expect(server.opensAsked.at(-1)?.opens).toMatchObject([
      { type: 'grove', key: { forest: 'there', title: 'G2' } },
    ])
    await session.continueOpens()
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(titlesOf(server)).toEqual(['forest F9', 'grove G1', 'region R-1', 'grove G2'])
    expect([...server.trees.values()].map(({ data }) => data.forest)).toEqual(['there', 'there'])
    expect(server.trees.values().next().value?.data.grove).toBe('grove')
  })

  it('stays closed where the person has no right to it, and the others are opened all the same', async () => {
    const server = fakeServer({ closed: { keeper: [{ tr: 'Müdür', en: 'Manager' }] } })
    const { session, toCompared } = on([tree(1, { 'Keeper 1': 'K-1' })], server)
    await toCompared()
    await survey(session)
    await session.tickOpens('keepers', true)
    await session.continueOpens()
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(titlesOf(server)).toEqual(['region R-1', 'forest F-9', 'grove G1'])
    expect(server.trees.size).toBe(1)
  })

  it('that the server refuses is told at the end, with the rows that hang on it', async () => {
    const server = fakeServer({ refusesThing: (title) => (title === 'G2' ? 'key_taken' : null) })
    const { session, toCompared } = on([tree(1), tree(2, { Grove: 'G2' })], server)
    await toCompared()
    await survey(session)
    await session.continueOpens()
    await session.write()
    expect(session.state()).toMatchObject({
      phase: 'done',
      written: {
        refused: [
          { row: 3, code: 'key_taken', key: ['Grove tr', 'F-9', 'G2'] },
          { row: 3, key: ['F-9', 'G2', 'T2'] },
        ],
        besides: { opened: 3, refused: 1 },
      },
    })
    expect(server.trees.size).toBe(1)
  })

  it.each([1, 2, 3, 4, 5])(
    'is opened once also when the upload breaks off and goes on: part %i',
    async (at) => {
      for (const trouble of ['lost', 'cut'] as const satisfies readonly Trouble[]) {
        let isBroken = true
        const server = fakeServer({
          trouble: (what, part) => (isBroken && what === 'chunk' && part === at ? trouble : null),
        })
        const rows = Array.from({ length: 450 }, (_, i) =>
          tree(i, { Grove: `G${String(i % 7)}`, 'Keeper 1': `K-${String((i % 5) + 1)}` }),
        )
        const { session, toCompared } = on(rows, server)
        await toCompared()
        await survey(session)
        await session.continueOpens()
        await session.write()
        expect(session.state().phase).toBe('interrupted')
        isBroken = false
        await session.resume()
        // What was said stands: nothing is asked again.
        expect(session.state().phase).toBe('compared')
        await session.write()
        expect(session.state()).toMatchObject({ phase: 'done', reason: null })
        expect(server.things.size).toBe(14)
        expect(new Set(titlesOf(server)).size).toBe(14)
        expect(server.trees.size).toBe(450)
        expect(server.run()).toMatchObject({ opened: 464, refused: 0 })
        // Also of the part whose answer never came.
        expect(session.state().written?.besides).toEqual({ opened: 14, refused: 0 })
      }
    },
    20_000,
  )

  it('is asked about in smaller parts when it is too much at once, and a failure is told', async () => {
    const small = fakeServer({ most: 20 })
    const rows = Array.from({ length: 60 }, (_, i) => tree(i, { Grove: `G${String(i)}` }))
    const { session, toCompared } = on(rows, small)
    await toCompared()
    expect(session.state().opens?.types.find(({ path }) => path === 'grove')?.count).toBe(60)
    expect(small.opensAsked.length).toBeGreaterThan(2)
    const broken = fakeServer({ trouble: (what) => (what === 'opens' ? 'forbidden' : null) })
    const other = on(rows, broken)
    await other.toCompared()
    expect(other.session.state()).toMatchObject({ phase: 'questions', reason: 'forbidden' })
  })

  it('is not opened for rows whose company is not known: they are told of as before', async () => {
    const setup = {
      ...OPENING,
      table: {
        ...OPENING.table,
        columns: OPENING.table.columns.map((one) =>
          one.path === 'owner'
            ? { ...one, write: { field: 'owner', owner: true as const, required: true } }
            : one,
        ),
      },
    }
    const server = fakeServer()
    const { session, toCompared } = sessionOf([HEAD, tree(1, { Owner: 'Nobody' })], server, {
      setup,
    })
    await toCompared()
    // First it is asked whether the company is opened.
    expect(session.state()).toMatchObject({ phase: 'opens', opens: { types: [] } })
    await session.continueOpens()
    expect(session.state().phase).toBe('compared')
    expect(session.state().compared?.groups.refused.count).toBe(1)
  })
})
