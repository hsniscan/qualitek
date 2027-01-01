import { describe, expect, it } from 'vitest'
import type { AlreadyRowView } from './sheet-work.ts'
import type { ImportSession } from './session.ts'
import { fakeServer, FILE, sessionOf, STANDING, type FakeServer } from './test-import.ts'

// A list without the link that says where a record is, and the same list with it (decision 0034 §4, X27): in both orders
// no record is there twice. Here a region stands in for the forest.

type Rows = Parameters<typeof sessionOf>[0]
const BARE = ['Region', 'Tree no', 'Kind', 'Height']
const WHOLE = ['Region', 'Forest', 'Tree no', 'Kind', 'Height']
const world = (more: Parameters<typeof fakeServer>[0] = {}): FakeServer => {
  const server = fakeServer(more)
  server.put('region-9', 'region', 'R-9')
  return server
}
const start = async (rows: Rows, server: FakeServer): Promise<ImportSession> => {
  const { session } = sessionOf(rows, server, { setup: STANDING })
  await session.chooseFile(FILE)
  if (session.state().phase === 'mapping') {
    await session.setPartMissing('grove', true)
    await session.toQuestions()
  }
  if (session.state().phase === 'questions') await session.compare()
  return session
}
/** Everything that is asked on the way is answered with yes. */
const through = async (session: ImportSession): Promise<ImportSession> => {
  if (session.state().phase === 'opens') {
    await session.fillOpens('forest', 'survey', '1')
    await session.continueOpens()
  }
  expect(session.state().phase).toBe('compared')
  return session
}
const alone = (session: ImportSession): Promise<readonly AlreadyRowView[]> =>
  session.alreadyRows('alone', 0, 50)
const groups = (session: ImportSession): unknown => session.state().compared?.groups
/** What an upload of the first list has left. */
const uploaded = async (rows: Rows): Promise<FakeServer> => {
  const server = world()
  const session = await through(await start(rows, server))
  await session.write()
  expect(session.state().phase).toBe('done')
  return server
}
/** Another upload into the same project. */
const next = (server: FakeServer, more: Parameters<typeof fakeServer>[0] = {}): FakeServer => {
  const other = fakeServer(more)
  for (const { id, type, title, on } of server.things.values()) other.put(id, type, title, on)
  for (const { id, data, former } of server.trees.values()) {
    other.plant(id, data)
    Object.assign(other.trees.get(id) ?? {}, { former })
  }
  return other
}

describe('a file without the link', () => {
  it('is matched, says so, and opens it with the number of the one that stands in', async () => {
    const server = world()
    const session = await start([BARE, ['R-9', 'T1', 'Oak', 1], ['R-9', 'T2', 'Oak', 2]], server)
    const { mapping, opens, phase } = session.state()
    expect(mapping).toMatchObject({
      isReady: true,
      standIns: [{ holder: 'forest', by: 'region' }],
    })
    expect(phase).toBe('opens')
    expect(opens?.types).toMatchObject([{ path: 'forest', count: 1, examples: ['R-9'] }])
    expect(JSON.parse(server.compares[0] ?? '')).toMatchObject({
      standIn: { forest: 'region' },
      rows: [{ cells: { region: { ref: 'R-9' } } }, {}],
    })
    expect(server.compares[0]).not.toContain('"forest":{')
    await through(session)
    await session.write()
    const forest = [...server.things.values()].find(({ type }) => type === 'forest')
    expect(forest).toMatchObject({ title: 'R-9', data: { region: 'region-9' } })
    expect([...server.trees.values()].map(({ data }) => data.forest)).toEqual([
      forest?.id,
      forest?.id,
    ])
  })

  it('is one too where the column is there and wholly empty; one that is half filled is not', async () => {
    const empty: Rows = [WHOLE, ['R-9', null, 'T1', 'Oak', 1], ['R-9', '-', 'T2', 'Oak', 2]]
    const session = await start(empty, world())
    expect(session.state()).toMatchObject({
      phase: 'opens',
      mapping: { standIns: [{ holder: 'forest', by: 'region' }] },
    })
    const half: Rows = [WHOLE, ['R-9', 'F-1', 'T1', 'Oak', 1], ['R-9', null, 'T2', 'Oak', 2]]
    const { session: other } = sessionOf(half, world(), { setup: STANDING })
    await other.chooseFile(FILE)
    await other.setPartMissing('grove', true)
    await other.toQuestions()
    expect(other.state().mapping?.standIns).toEqual([])
    // As ever: it is asked what an empty one means.
    expect(other.state().questions?.isReady).toBe(false)
    expect(other.state().questions?.questions).toMatchObject([
      { doubt: { kind: 'empty_part', columns: ['forest'] } },
    ])
  })

  it('is not put on a forest that has the number already before that is said, and asked once', async () => {
    const server = world()
    server.put('forest-9', 'forest', 'R-9')
    const rows: Rows = [BARE, ['R-9', 'T1', 'Oak', 1], ['R-9', 'T2', 'Oak', 2]]
    const session = await start(rows, server)
    const bound = {
      ...{ holder: 'forest', by: 'region', rows: 2, count: 1, examples: ['R-9'] },
      said: null,
    }
    expect(session.state().compared).toMatchObject({ bound: [bound], toWrite: 0 })
    expect(groups(session)).toMatchObject({ new: { count: 2, ticked: 0, held: 2 } })
    await session.tick({ group: 'new' }, true)
    expect(session.state().compared?.toWrite).toBe(0)
    await session.sayBound(false)
    expect(session.state().compared?.toWrite).toBe(0)
    await session.sayBound(true)
    expect(session.state().compared).toMatchObject({
      toWrite: 2,
      bound: [{ ...bound, said: true }],
    })
    await session.write()
    // They are there by now: nothing is put anywhere.
    const again = await start(rows, next(server))
    expect(again.state().compared).toMatchObject({ bound: [], groups: { same: { count: 2 } } })
  })
})

describe('first without it, then with it', () => {
  const first: Rows = [BARE, ['R-9', 'T1', 'Oak', 1], ['R-9', 'T2', 'Oak', 2]]
  const second: Rows = [WHOLE, ['R-9', 'F-1', 'T1', 'Oak', 1], ['R-9', 'F-1', 'T2', 'Oak', 3]]

  it('asks once for all, shows what changes, and leaves as many records', async () => {
    const server = next(await uploaded(first))
    const ids = [...server.trees.keys()]
    const session = await start(second, server)
    expect(session.state().compared).toMatchObject({
      already: { together: { count: 2, said: null }, alone: { count: 0 } },
      groups: { similar: { count: 2, ticked: 0 } },
      toWrite: 0,
    })
    // No tick of the whole group opens anything.
    await session.tick({ group: 'similar' }, true)
    expect(session.state().compared?.toWrite).toBe(0)
    await session.sayAllAlready(true)
    expect(session.state()).toMatchObject({
      phase: 'compared',
      compared: { already: { together: { count: 2, said: 'yes' } }, toWrite: 2 },
    })
    const lines = await session.lines('changed', 0, 9)
    expect(lines.map(({ row, cell }) => [row, cell.path])).toEqual([
      ...[
        [2, 'forest'],
        [3, 'forest'],
        [3, 'height'],
      ],
    ])
    await session.write()
    expect([...server.trees.keys()]).toEqual(ids)
    expect([...server.trees.values()].map(({ data }) => data.forest)).toEqual([
      ...['forest-1', 'forest-1'],
    ])
    // The first list once more: the forest is not turned back.
    const old = await start(first, next(server))
    expect(old.state().compared?.groups).toMatchObject({ new: { count: 0 }, similar: { count: 0 } })
    const cells = [...(await old.lines('changed', 0, 9)), ...(await old.lines('former', 0, 9))].map(
      ({ cell }) => cell.path,
    )
    expect(cells).toEqual(['height'])
  })

  it('keeps what was said when the person goes back and compares again, and takes it back', async () => {
    const server = next(await uploaded(first))
    const session = await start(second, server)
    await session.sayAllAlready(true)
    await session.toQuestions()
    await session.compare()
    expect(session.state().compared).toMatchObject({
      already: { together: { count: 2, said: 'yes' } },
      toWrite: 2,
    })
    await session.sayAllAlready(false)
    expect(session.state().compared).toMatchObject({
      already: { together: { count: 2, said: 'no' } },
      groups: { differs: { count: 0 }, similar: { count: 2, ticked: 0 } },
      toWrite: 0,
    })
    await session.write()
    expect(session.state().phase).toBe('compared')
  })

  it('asks one by one where two rows want one record, and writes only one of them into it', async () => {
    const server = next(await uploaded([BARE, ['R-9', 'T1', 'Oak', 1]]))
    const [id = ''] = [...server.trees.keys()]
    const rows: Rows = [WHOLE, ['R-9', 'F-1', 'T1', 'Oak', 1], ['R-9', 'F-2', 'T1', 'Oak', 1]]
    const session = await start(rows, server)
    expect(session.state().compared?.already).toMatchObject({
      together: { count: 0 },
      alone: { count: 2, open: 2 },
    })
    // One after the other without waiting: none is lost, and the second one is not taken.
    const phases = new Set<string>()
    session.subscribe(() => phases.add(session.state().phase))
    await Promise.all([session.sayAlready(0, { as: id }), session.sayAlready(1, { as: id })])
    expect([...phases]).toEqual(['compared'])
    expect(await alone(session)).toMatchObject([
      { row: 2, said: { as: id }, takenByRow: [null] },
      { row: 3, said: null, takenByRow: [2] },
    ])
    expect(session.state().compared?.toWrite).toBe(1)
    await session.sayAlready(1, 'apart')
    expect(session.state().compared?.toWrite).toBe(2)
    await session.write()
    expect(server.trees.size).toBe(2)
    expect(server.trees.get(id)?.data.forest).toBe('forest-1')
  })

  it('offers nothing to write into to whoever may not change the number', async () => {
    const server = next(await uploaded(first), { mayRenumber: false })
    const session = await start(second, server)
    expect(session.state().compared?.already).toMatchObject({
      together: { count: 0 },
      alone: { count: 2 },
    })
    const [row] = await alone(session)
    expect(row?.similar[0]?.canWrite).toBe(false)
    await session.sayAlready(0, { as: row?.similar[0]?.id ?? '' })
    expect(session.state().compared?.toWrite).toBe(0)
  })
})

describe('a record that somebody changes while it is asked about', () => {
  const first: Rows = [BARE, ['R-9', 'T1', 'Oak', 1], ['R-9', 'T2', 'Oak', 2]]
  const second: Rows = [WHOLE, ['R-9', 'F-1', 'T1', 'Oak', 1], ['R-9', 'F-1', 'T2', 'Oak', 3]]
  const idOf = (server: FakeServer, tree: string): string =>
    [...server.trees.values()].find(({ data }) => data.tree === tree)?.id ?? ''

  it.each(['together', 'alone'])(
    'keeps the forest they gave it: two forests are two trees (212), said %s',
    async (how) => {
      const server = next(await uploaded(first), { tellsSince: false })
      const session = await start(second, server)
      const id = idOf(server, 'T1')
      server.change(id, { forest: 'forest-2' })
      if (how === 'together') await session.sayAllAlready(true)
      else await session.sayAlready(0, { as: id })
      expect(session.state().compared).toMatchObject({
        already: { together: { count: 1 }, alone: { count: 0 }, moved: 1 },
        groups: { new: { count: 1 } },
      })
      await session.write()
      expect(session.state().phase).toBe('done')
      expect(server.trees.get(id)?.data.forest).toBe('forest-2')
      expect(server.trees.size).toBe(3)
    },
  )

  it('asks again where it may still be that one, and writes nothing unanswered', async () => {
    const server = next(await uploaded([WHOLE, ['R-9', 'F-1', 'T1', 'Oak', 1]]), {
      tellsSince: false,
    })
    const id = idOf(server, 'T1')
    const session = await through(await start([BARE, ['R-9', 'T1', 'Oak', 5]], server))
    server.change(id, { forest: 'forest-2' })
    await session.sayAlready(0, { as: id })
    expect(session.state().compared).toMatchObject({
      already: { alone: { count: 1, open: 1 }, moved: 1 },
      toWrite: 0,
    })
    expect(await alone(session)).toMatchObject([{ said: null, similar: [{ key: 'f-2 / T1' }] }])
    await session.sayAlready(0, { as: id })
    expect(session.state().compared).toMatchObject({ already: { moved: 0 }, toWrite: 1 })
  })

  it('is refused by its version where that happens after the answer', async () => {
    const server = next(await uploaded(first), { tellsSince: false })
    const session = await start(second, server)
    await session.sayAllAlready(true)
    const id = idOf(server, 'T1')
    server.change(id, { forest: 'forest-2' })
    await session.write()
    expect(session.state()).toMatchObject({
      phase: 'done',
      written: { refused: [{ code: 'version_conflict' }] },
    })
    expect(server.trees.get(id)?.data.forest).toBe('forest-2')
  })
})

describe('first with it, then without it', () => {
  it('is asked one by one, keeps the real one, and opens nothing for rows that are there', async () => {
    const server = next(await uploaded([WHOLE, ['R-9', 'F-1', 'T1', 'Oak', 1]]))
    const [id = ''] = [...server.trees.keys()]
    const session = await through(await start([BARE, ['R-9', 'T1', 'Oak', 5]], server))
    expect(session.state().compared).toMatchObject({
      already: { together: { count: 0 }, alone: { count: 1, open: 1 } },
      ...{ openings: [], toWrite: 0 },
    })
    await session.sayAlready(0, { as: id })
    expect(session.state().compared).toMatchObject({ openings: [], toWrite: 1 })
    expect((await session.lines('changed', 0, 9)).map(({ cell }) => cell.path)).toEqual(['height'])
    // One of its own needs the forest it stands on.
    await session.sayAlready(0, 'apart')
    expect(session.state().compared).toMatchObject({ openings: [{ count: 1 }], toWrite: 2 })
    await session.sayAlready(0, { as: id })
    await session.write()
    expect(server.trees.size).toBe(1)
    expect(server.trees.get(id)?.data).toMatchObject({ forest: 'forest-1', height: 5 })
    expect([...server.things.values()].map(({ type }) => type)).toEqual(['region'])
  })
})

/** Without a nought: the made-up server takes T10 and T100 for one another. */
const numberOf = (i: number): string =>
  `T${i.toString(9).replace(/\d/gu, (digit) => String(Number(digit) + 1))}`

it('a thousand rows are answered with a few requests', async () => {
  const rows = (head: Rows[number], forest: string[]): Rows => [
    head,
    ...Array.from({ length: 1000 }, (_, i) => ['R-9', ...forest, numberOf(i), 'Oak', 1]),
  ]
  const server = next(await uploaded(rows(BARE, [])))
  const session = await start(rows(WHOLE, ['F-1']), server)
  const before = server.compares.length
  await session.sayAllAlready(true)
  expect(server.compares.length - before).toBe(3)
  expect(session.state().compared?.toWrite).toBe(1000)
})
