import { describe, expect, it } from 'vitest'
import type { ImportSession } from './session.ts'
import type { WorkSetup } from './sheet-work.ts'
import {
  bookOf,
  FILE,
  fakeServer,
  HEADINGS,
  mergedBookOf,
  NUMBERED,
  OWNED,
  sessionOf,
  SETUP,
  workHere,
  type FakeServer,
} from './test-import.ts'

// Whose the records of a file are, and records that are another company's (decision 0034 §3, §4; 0020 §3).

type Rows = Parameters<typeof sessionOf>[0]
type Options = NonNullable<Parameters<typeof fakeServer>[0]>
const NORTH = { id: 'owner-1', name: 'North Co' }
const SOUTH = { id: 'owner-2', name: 'South Co' }
const WITH_OWNER: Rows[number] = [...HEADINGS, 'Owner']
const tree = (n: number, height: number, ...owner: (string | null)[]): Rows[number] => [
  ...['F-1', `T${String(n)}`, null, height, 'Oak'],
  ...owner,
]
const owned = (more: Options = {}): FakeServer =>
  fakeServer({ company: null, isOwnerInKey: true, shares: ['owner-1'], ...more })
const dataOf = (server: FakeServer, id: string): unknown => server.trees.get(id)?.data
const ownersIn = (server: FakeServer): readonly unknown[] =>
  [...server.trees.values()].map(({ data }) => data.owner)
const compareOn = async (session: ImportSession): Promise<void> => {
  await session.toQuestions()
  await session.compare()
}
const chosen = async (
  server: FakeServer,
  rows: Rows,
  setup: WorkSetup = OWNED,
): Promise<ImportSession> => {
  const { session } = sessionOf(rows, server, { setup })
  await session.chooseFile(FILE)
  return session
}

describe('a file that does not say whose its records are', () => {
  it('is not compared before the person has said it, and then goes as if the file had it', async () => {
    const server = owned()
    const there = { forest: 'forest-1', tree: 'T1', kind: 'oak', height: 9, owner: 'owner-1' }
    server.plant('a', there)
    const session = await chosen(server, [HEADINGS, tree(1, 1), tree(2, 2)])
    expect(session.state().mapping).toMatchObject({
      ...{ isReady: false, key: { kind: 'ready' } },
      owner: { path: 'owner', isInNumber: true, kind: 'all', count: 2, chosen: null },
    })
    await compareOn(session)
    expect(session.state().phase).toBe('mapping')
    expect(server.compares).toEqual([])

    await session.setOwner(SOUTH)
    expect(session.state().mapping).toMatchObject({ isReady: true, owner: { chosen: 'owner-2' } })
    await compareOn(session)
    // The tree of that number that is North Co's is another one.
    expect(session.state().compared).toMatchObject({
      ...{ sharing: null, groups: { new: { count: 2, ticked: 2 }, similar: { count: 0 } } },
    })
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(dataOf(server, 'a')).toEqual(there)
    expect(ownersIn(server)).toEqual(['owner-1', 'owner-2', 'owner-2'])
  })

  it('goes with the answer in every comparison, also after another question was answered', async () => {
    const server = owned()
    const days: Rows[number] = ['F-1', 'T1', '03.04.2026', 1, 'Oak']
    const other: Rows[number] = ['F-1', 'T2', '05/04/2026', 1, 'Oak']
    const session = await chosen(server, [HEADINGS, days, other])
    await session.setOwner(SOUTH)
    await session.toQuestions()
    for (const [at, { doubt }] of (session.state().questions?.questions ?? []).entries())
      if (doubt.kind === 'date_order') await session.answer(at, 'dmy')
    await session.acceptMarked()
    await session.compare()
    await session.compare()
    expect(server.compares.length).toBe(2)
    for (const text of server.compares)
      for (const { cells } of (JSON.parse(text) as { rows: { cells: object }[] }).rows)
        expect(cells).toMatchObject({ owner: { value: 'owner-2' } })
  })

  it('asks it of the next file once more, though its columns are known', async () => {
    const server = owned()
    const rows = [HEADINGS, tree(1, 1)]
    const first = await chosen(server, rows)
    await first.setOwner(SOUTH)
    await compareOn(first)
    await first.write()
    const next = await chosen(server, rows)
    expect(next.state()).toMatchObject({
      phase: 'mapping',
      mapping: { known: { kind: 'exact', goesOn: false }, owner: { chosen: null } },
    })
    await next.setOwner(SOUTH)
    await compareOn(next)
    expect(next.state().compared?.groups.same.count).toBe(1)
  })

  it('has a column that says nothing in every row: it is the same question', async () => {
    const server = owned()
    const session = await chosen(server, [
      ...[WITH_OWNER, tree(1, 1, null), tree(2, 2, ' '), tree(3, 3, '-')],
    ])
    expect(session.state().mapping).toMatchObject({
      isReady: false,
      owner: { kind: 'all', count: 3 },
    })
    await session.setOwner(SOUTH)
    await compareOn(session)
    await session.write()
    expect(ownersIn(server)).toEqual(['owner-2', 'owner-2', 'owner-2'])
  })

  describe('in some rows', () => {
    const rows = [
      ...[WITH_OWNER, tree(1, 1, 'North Co'), tree(2, 2, null)],
      // With the answer it is the row above.
      ...[tree(2, 2, 'South Co'), tree(3, 3, null)],
    ]
    it('is asked for these only, and the others keep what the file says', async () => {
      const server = owned({ shares: [] })
      const session = await chosen(server, rows)
      expect(session.state().mapping).toMatchObject({
        isReady: true,
        owner: { kind: 'empty', count: 2, chosen: null },
      })
      await session.setOwner(SOUTH)
      await compareOn(session)
      expect(session.state().compared?.groups).toMatchObject({
        ...{ new: { count: 3 }, repeated: { count: 1 }, refused: { count: 0 } },
      })
      await session.write()
      expect(
        [...server.trees.values()].map(({ data }) => [String(data.tree), data.owner as unknown]),
      ).toEqual([
        ['T1', 'owner-1'],
        ['T2', 'owner-2'],
        ['T3', 'owner-2'],
      ])
    })
    it('is asked of the next file as well, though nothing else is', async () => {
      const server = owned({ shares: [] })
      const first = await chosen(server, rows)
      await first.setOwner(SOUTH)
      await compareOn(first)
      await first.write()
      const next = await chosen(server, rows)
      expect(next.state()).toMatchObject({
        phase: 'mapping',
        mapping: { isReady: true, known: { kind: 'exact' }, owner: { chosen: null } },
      })
    })
    it('may be left: then those rows are not written, and are listed', async () => {
      const session = await chosen(owned({ shares: [] }), rows)
      await session.toQuestions()
      await session.answer(0, 'leave_rows')
      await session.compare()
      expect(session.state().compared?.groups).toMatchObject({
        ...{ new: { count: 2 }, refused: { count: 2 } },
      })
    })
  })
})

describe('a list whose number hangs on nothing, and whose records all have a company', () => {
  const planted = (): FakeServer => {
    const server = fakeServer({ company: null })
    server.plant('a', { tree: 'T1', kind: 'oak', height: 9, owner: 'owner-1' })
    return server
  }
  const headings = ['Tree no', 'Height', 'Kind']

  it('asks it first: the one another company has under the number is not ticked', async () => {
    const server = planted()
    const session = await chosen(server, [headings, ['T1', 1, 'Oak'], ['T2', 1, 'Oak']], NUMBERED)
    expect(session.state().mapping).toMatchObject({
      isReady: false,
      owner: { isInNumber: false, kind: 'all' },
    })
    await compareOn(session)
    expect(server.compares).toEqual([])
    await session.setOwner(SOUTH)
    await compareOn(session)
    expect(session.state().compared).toMatchObject({
      toWrite: 1,
      groups: { new: { ticked: 1 }, elsewhere: { count: 1, ticked: 0 }, differs: { count: 0 } },
    })
    await session.write()
    expect(dataOf(server, 'a')).toMatchObject({ height: 9, owner: 'owner-1' })
  })
  it('writes no row that does not say it while the others do', async () => {
    const rows: Rows = [
      [...headings, 'Owner'],
      ['T1', 1, 'Oak', null],
      ['T2', 1, 'Oak', 'South Co'],
    ]
    const session = await chosen(planted(), rows, NUMBERED)
    await compareOn(session)
    expect(session.state().compared).toMatchObject({
      toWrite: 1,
      refusals: [{ code: 'owner_empty', count: 1 }],
    })
    await session.setOwner(NORTH)
    await compareOn(session)
    expect(session.state().compared).toMatchObject({
      toWrite: 2,
      groups: { differs: { count: 1, ticked: 1 }, elsewhere: { count: 0 } },
    })
  })
  it('asks nothing where the number hangs on another record, or nobody has to be named', async () => {
    const { table } = SETUP
    const columns = table.columns.map((one) =>
      one.path === 'owner'
        ? { ...one, write: { field: 'owner', owner: true as const, required: true } }
        : one,
    )
    const hanging = { ...SETUP, table: { ...table, columns } }
    const free = {
      ...NUMBERED,
      table: { ...table, columns: table.columns.filter(({ path }) => path !== 'forest') },
    }
    for (const [setup, row] of [
      [hanging, [HEADINGS, tree(1, 1)]],
      [free, [headings, ['T1', 1, 'Oak']]],
    ] as const)
      expect((await chosen(planted(), row, setup)).state().mapping).toMatchObject({
        isReady: true,
        owner: null,
      })
  })
})

describe('a company that is one merged cell over all its rows', () => {
  // Column F of rows 2 and 3 is North Co's, that of 4 to 6 South Co's; the last row stands outside of both.
  const merges = [
    { fromRow: 2, fromColumn: 6, toRow: 3, toColumn: 6 },
    { fromRow: 4, fromColumn: 6, toRow: 6, toColumn: 6 },
  ]
  const rows: Rows = [
    ...[WITH_OWNER, tree(1, 1, 'North Co'), tree(2, 1), tree(3, 1, 'South Co'), tree(4, 1)],
    ...[tree(5, 1), tree(6, 1)],
  ]
  const owners = (server: FakeServer): Record<string, unknown> =>
    Object.fromEntries(
      [...server.trees.values()].map(({ data }) => [String(data.tree), data.owner as unknown]),
    )
  const opened = async (
    server: FakeServer,
    setup: WorkSetup,
    all: Rows = rows,
  ): Promise<ImportSession> => {
    const connect = (): ReturnType<typeof workHere> => workHere(mergedBookOf(merges, all))
    const { session } = sessionOf(all, server, { setup, connect })
    await session.chooseFile(FILE)
    return session
  }

  it.each([
    ['in the number', OWNED],
    ['beside it', NUMBERED],
  ])('is that of each of them, %s; only the row outside is asked about', async (_name, setup) => {
    const server = owned({ shares: [], isOwnerInKey: setup === OWNED })
    const session = await opened(server, setup)
    expect(session.state().mapping?.owner).toMatchObject({ kind: 'empty', count: 1 })
    await session.setOwner(NORTH)
    await compareOn(session)
    await session.write()
    const [north, south] = ['owner-1', 'owner-2']
    expect(owners(server)).toEqual({
      ...{ T1: north, T2: north, T3: south, T4: south, T5: south, T6: north },
    })
  })

  it('asks nothing where every row is under one', async () => {
    const session = await opened(owned({ shares: [] }), OWNED, rows.slice(0, -1))
    expect(session.state().mapping).toMatchObject({ isReady: true, owner: null })
  })
})

describe('what every company will see', () => {
  const open = async (server: FakeServer, owner = NORTH): Promise<ImportSession> => {
    const session = await chosen(server, [HEADINGS, tree(1, 1), tree(2, 2)])
    await session.setOwner(owner)
    await compareOn(session)
    return session
  }

  it('is not written before the person agrees, and a change of the ticks takes that back', async () => {
    const server = owned()
    const session = await open(server)
    const sharing = (): unknown => session.state().compared?.sharing
    expect(sharing()).toEqual({ fresh: 2, moved: 0, isAgreed: false })
    await session.write()
    expect(session.state().phase).toBe('compared')
    expect(server.run()).toBeNull()

    await session.agreeSharing(true)
    expect(sharing()).toEqual({ fresh: 2, moved: 0, isAgreed: true })
    const [row] = await session.list('new', 0, 1)
    await session.tick({ index: row?.index ?? -1 }, false)
    expect(sharing()).toEqual({ fresh: 1, moved: 0, isAgreed: false })
    await session.tick({ index: row?.index ?? -1 }, true)
    expect(sharing()).toEqual({ fresh: 2, moved: 0, isAgreed: false })
    await session.agreeSharing(true)
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(server.trees.size).toBe(2)
  })

  it('is asked anew once a column of the file means something else, though the rows are as many', async () => {
    const session = await open(owned())
    await session.agreeSharing(true)
    await session.setColumn(3, null)
    await compareOn(session)
    expect(session.state().compared?.sharing).toEqual({ fresh: 2, moved: 0, isAgreed: false })
  })

  it('is told by what the server says of the company', async () => {
    const session = await open(owned({ shares: ['owner-2'] }))
    expect(session.state().compared?.sharing).toBeNull()
    const other = await open(owned({ shares: ['owner-2'] }), SOUTH)
    expect(other.state().compared?.sharing).toMatchObject({ fresh: 2 })
  })

  it('is not compared to the end where nobody says who would see it', async () => {
    const trouble: Options['trouble'] = (what) => (what === 'options' ? 'forbidden' : null)
    const session = await open(owned({ trouble }))
    expect(session.state()).toMatchObject({
      ...{ phase: 'questions', reason: 'forbidden', compared: null },
    })
  })

  it('counts by themselves those that go over to such a company, once they are ticked', async () => {
    // Found by the rest of its number, as one that was found by an earlier number.
    const server = owned({ isOwnerInKey: false })
    server.plant('a', { forest: 'forest-1', tree: 'T1', kind: 'oak', height: 1, owner: 'owner-2' })
    const session = await open(server)
    expect(session.state().compared?.sharing).toEqual({ fresh: 1, moved: 0, isAgreed: false })
    await session.tick({ group: 'elsewhere' }, true)
    expect(session.state().compared?.sharing).toEqual({ fresh: 1, moved: 1, isAgreed: false })
  })
})

describe('a record that is of another company in the program', () => {
  const rows = [
    ...[WITH_OWNER, tree(1, 5, 'South Co'), tree(2, 5, 'South Co'), tree(3, 5, 'South Co')],
  ]
  const planted = (): FakeServer => {
    const server = fakeServer()
    const there = { forest: 'forest-1', kind: 'oak', height: 1 }
    server.plant('other', { ...there, tree: 'T1', owner: 'owner-1' })
    server.plant('own', { ...there, tree: 'T2', owner: 'owner-2' })
    return server
  }

  it('stands by itself with nothing ticked, and nothing of it is written', async () => {
    const server = planted()
    const { session, toCompared } = sessionOf(rows, server)
    await toCompared()
    expect(session.state().compared).toMatchObject({
      toWrite: 2,
      groups: { elsewhere: { count: 1, ticked: 0 }, differs: { count: 1, ticked: 1 } },
    })
    const lines = await session.lines('elsewhere', 0, 9)
    const company = { now: 'owner-1', text: 'South Co' }
    expect(lines.map((one) => [one.cell.path, one.isTicked, one.company])).toEqual([
      ['height', false, company],
      ['owner', false, company],
    ])
    // What is ticked of the others says nothing of it.
    await session.tick({ group: 'differs' }, true)
    await session.tick({ group: 'differs', path: 'height' }, true)
    expect(session.state().compared?.groups.elsewhere.ticked).toBe(0)
    await session.write()
    expect(dataOf(server, 'other')).toMatchObject({ height: 1, owner: 'owner-1' })
    expect(dataOf(server, 'own')).toMatchObject({ height: 5 })
  })

  it('is written once it is ticked', async () => {
    const server = planted()
    const { session, toCompared } = sessionOf(rows, server)
    await toCompared()
    await session.tick({ group: 'elsewhere' }, true)
    expect(session.state().compared).toMatchObject({ toWrite: 3 })
    await session.write()
    expect(dataOf(server, 'other')).toMatchObject({ height: 5, owner: 'owner-2' })
  })

  it('only by the time of the next comparison is ticked neither with the others nor as it was', async () => {
    const server = planted()
    const { session, toCompared } = sessionOf(rows, server)
    await toCompared()
    await session.tick({ group: 'elsewhere' }, true)
    const [own] = await session.lines('changed', 0, 1)
    await session.tick({ index: own?.index ?? -1, path: 'height' }, true)
    const moved = server.trees.get('own')
    if (moved !== undefined) moved.data.owner = 'owner-1'
    await session.compare()
    expect(session.state().compared?.groups).toMatchObject({
      elsewhere: { count: 2, ticked: 1 },
      differs: { count: 0 },
    })
    const ticked = (await session.lines('elsewhere', 0, 9)).filter(({ isTicked }) => isTicked)
    expect(new Set(ticked.map(({ row }) => row))).toEqual(new Set([2]))
  })
})

it('what was said of a file holds while its columns change, and for no other sheet', async () => {
  const work = workHere(bookOf([HEADINGS, tree(1, 1)]))
  await work.openFile(FILE, OWNED)
  await work.readSheet(0)
  expect((await work.setOwner(SOUTH)).owner?.chosen).toBe('owner-2')
  expect((await work.setColumn(3, null)).owner?.chosen).toBe('owner-2')
  expect((await work.readSheet(0)).owner?.chosen).toBeNull()
})
