// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { ApiResult } from '../api/contract.ts'
import type { OpenedMarks, OpenMarksAsked } from '../api/export-schema.ts'
import { bad, good } from '../export/test-export.ts'
import { openHere } from './problems/test-problems.ts'
import type { ImportSession, SessionOptions } from './session.ts'
import {
  fakeServer,
  FILE,
  OPENING,
  sessionOf,
  SETUP,
  workHere,
  type FakeServer,
} from './test-import.ts'
import {
  edited,
  openedMarks,
  ownServer,
  PATHS,
  pathsOf,
  type Cells,
  type OwnServer,
} from './test-own.ts'
import { TWICE, twoServer, twoSession } from './test-then.ts'

// A file of the table itself, from the choosing of it to the undoing (decision 0035 §5, §8a).

const at = (path: string): number => PATHS.indexOf(path) + 1
const COUNT = 5
type Opens = (asked: OpenMarksAsked, time: number) => ApiResult<OpenedMarks>
type Options = Parameters<typeof fakeServer>[0]
interface World {
  readonly server: FakeServer
  readonly own: OwnServer
  readonly session: ImportSession
  readonly waits: readonly number[]
  /** How often the marks were asked for. */
  readonly times: () => number
}
async function chosen(
  change: (rows: Cells[]) => Cells[],
  {
    opens = (asked) => good(openedMarks(asked)),
    before = () => undefined,
    server: options,
    made = {},
    ...more
  }: Partial<SessionOptions> & {
    readonly opens?: Opens
    readonly before?: (server: FakeServer) => void
    readonly server?: Options
    readonly made?: Parameters<typeof edited>[2]
    readonly projectId?: string
  } = {},
): Promise<World> {
  const file = await edited(COUNT, change, made)
  // As the real one: a mark says itself what has changed since.
  const server = fakeServer(options)
  const own = ownServer(server, COUNT)
  before(server)
  let asked = 0
  const { session, waits } = sessionOf([], server, {
    ...{ client: own.client, projectId: 'p1', connect: () => workHere(() => openHere(file)) },
    openMarks: (_, _type, marks) => {
      asked += 1
      return Promise.resolve(opens(marks, asked))
    },
    ...more,
  })
  await session.chooseFile(FILE)
  return { server, own, session, waits, times: () => asked }
}
async function compared(...given: Parameters<typeof chosen>): Promise<World> {
  const world = await chosen(...given)
  await world.session.toQuestions()
  if (world.session.state().phase === 'questions') await world.session.compare()
  return world
}
const put =
  (...changes: readonly (readonly [number, string, Cells[number]])[]) =>
  (rows: Cells[]): Cells[] => {
    for (const [row, path, value] of changes) rows[row]?.splice(at(path), 1, value)
    return rows
  }
const dataOf = ({ server }: World, i: number): Record<string, unknown> =>
  server.trees.get(`tree-${String(i)}`)?.data ?? {}
const sentRows = ({ server }: World): readonly { readonly changes?: object }[] =>
  server.parts.flatMap(({ text }) => (JSON.parse(text) as { rows: { changes?: object }[] }).rows)

describe('the marks of a file', () => {
  it('are asked for again while the network is down, and the upload goes on', async () => {
    const world = await compared(put([1, 'height', 90]), {
      opens: (asked, time) => (time < 3 ? bad('network_error') : good(openedMarks(asked))),
    })
    expect(world.waits).toEqual([500, 1000])
    expect(world.session.state().compared?.own).toMatchObject({ cells: 1, untouched: 4 })
  })

  it('that cannot be opened stop it before anything is compared: without them every row would count as touched', async () => {
    for (const code of ['network_error', 'service_busy'] as const) {
      const world = await chosen(put([1, 'height', 90]), { opens: () => bad(code) })
      expect(world.times()).toBe(5)
      expect(world.session.state()).toMatchObject({ phase: 'refused', reason: code })
      expect(world.own.asked).toEqual([])
    }
  })

  it('that are refused stop it at once', async () => {
    const world = await chosen((rows) => rows, { opens: () => bad('unknown_field') })
    expect(world.times()).toBe(1)
    expect(world.session.state()).toMatchObject({ phase: 'refused', reason: 'unknown_field' })
  })

  it('are not asked for once the person has given up', async () => {
    let giveUp: () => void = () => undefined
    const file = await edited(COUNT, (rows) => rows)
    const server = fakeServer()
    const { session } = sessionOf([], server, {
      ...{ projectId: 'p1', connect: () => workHere(() => openHere(file)) },
      openMarks: () => {
        giveUp()
        return Promise.resolve(bad('network_error'))
      },
    })
    giveUp = () => {
      session.cancel()
    }
    await session.chooseFile(FILE)
    expect(session.state()).toMatchObject({ phase: 'choose', reason: null })
    expect(server.asked).toEqual([])
  })

  it('are not asked for where the file is that of another project or of another table', async () => {
    const other = await chosen((rows) => rows, { projectId: 'p2' })
    expect(other.times()).toBe(0)
    expect(other.session.state()).toMatchObject({
      ...{ phase: 'mapping', mapping: { madeFor: 'project' } },
    })
    const bushes = { ...SETUP, table: { ...SETUP.table, recordType: 'bush' } }
    const table = await chosen((rows) => rows, { setup: bushes })
    expect(table.times()).toBe(0)
    expect(table.session.state()).toMatchObject({ phase: 'refused', reason: 'other_table' })
  })
})

describe('what was touched', () => {
  it('is all that is written, and of a file nobody touched nothing is asked or written', async () => {
    const world = await compared(put([1, 'height', 90]))
    await world.session.write()
    expect(world.session.state().phase).toBe('done')
    expect(sentRows(world)).toMatchObject([{ changes: { height: 90 } }])
    expect(Object.keys(sentRows(world)[0]?.changes ?? {})).toEqual(['height'])

    const still = await compared((rows) => rows.toReversed())
    expect(still.own.asked).toEqual([])
    await still.session.write()
    expect(still.server.opening()).toBeNull()
  })

  it('comes unticked where somebody has changed it since, and is written with a yes', async () => {
    const world = await compared(put([1, 'height', 90], [2, 'height', 91]), {
      before: (server) => {
        server.change('tree-1', { height: 55 })
      },
    })
    expect(world.session.state().compared).toMatchObject({ since: 1, toWrite: 1 })
    const [line] = await world.session.lines('since', 0, 9)
    expect(line).toMatchObject({
      isTicked: false,
      cell: { now: { value: 55 }, next: { value: 90 } },
    })
    await world.session.tick({ index: line?.index ?? -1, path: 'height' }, true)
    await world.session.write()
    expect([dataOf(world, 1).height, dataOf(world, 2).height]).toEqual([90, 91])
  })

  it('is asked for where the person may only propose; what they proposed before and did not touch stays as it is', async () => {
    const world = await compared(put([1, 'height', 90]), {
      server: {
        turns: (answer) =>
          answer.is !== 'differs'
            ? answer
            : { ...answer, cells: answer.cells.map((one) => ({ ...one, approval: 'replace' })) },
        tells: () => ({ proposed: 1 }),
      },
    })
    expect(world.session.state().compared).toMatchObject({ toAsk: 1, toSend: 1, withdraws: 0 })
    expect(world.own.asked.flat().map(({ row }) => row)).toEqual([5])
    await world.session.write()
    expect(world.session.state().written).toMatchObject({ proposed: 1 })
    expect(sentRows(world)).toMatchObject([{ changes: { height: 90 } }])
  })

  it('that is a deleted value stays until it is ticked, and only the ticked one goes', async () => {
    const deleted = put([1, 'height', null], [2, 'height', null], [3, 'north.report', null])
    const world = await compared(deleted)
    const { compared: first } = world.session.state()
    expect(first).toMatchObject({ toSend: 0, clears: { count: 3, together: 3, ticked: 0 } })
    await world.session.write()
    expect(world.server.opening()).toBeNull()
    const [line] = await world.session.lines('clears', 0, 9)
    await world.session.tick({ index: line?.index ?? -1, path: 'height' }, true)
    await world.session.write()
    expect(world.session.state()).toMatchObject({ phase: 'done', written: { cleared: 1 } })
    expect([1, 2].map((i) => dataOf(world, i).height)).toEqual([undefined, 3])
    expect(dataOf(world, 3)['north.report']).toBe('N-3')
  })

  it('that is deleted and was changed since is not deleted with all the others', async () => {
    const world = await compared(put([1, 'height', null], [2, 'height', null]), {
      before: (server) => {
        server.change('tree-1', { height: 55 })
      },
    })
    await world.session.tick({ group: 'clears' }, true)
    await world.session.write()
    expect([1, 2].map((i) => dataOf(world, i).height)).toEqual([55, undefined])
  })

  it('goes on after the upload was cut off, and nothing of it is written twice', async () => {
    let isDown = true
    const world = await compared(put([1, 'height', 90], [3, 'height', 93]), {
      server: { trouble: (what) => (what === 'chunk' && isDown ? 'lost' : null) },
    })
    await world.session.write()
    expect(world.session.state().phase).toBe('interrupted')
    isDown = false
    await world.session.resume()
    expect(world.session.state().phase).toBe('done')
    expect(world.server.parts).toHaveLength(1)
    expect([dataOf(world, 1).height, dataOf(world, 3).height]).toEqual([90, 93])
    expect(world.server.trees.get('tree-1')?.version).toBe(2)
  })

  it('is taken up from "Son işlemler" with the file once more, whose marks are opened again', async () => {
    const change = put([1, 'height', 90], [3, 'height', 93])
    let isDown = true
    const world = await compared(change, {
      server: { trouble: (what) => (what === 'chunk' && isDown ? 'cut' : null) },
    })
    await world.session.write()
    isDown = false
    const run = world.server.run()
    if (run === null) throw new Error('nothing was begun')
    const file = await edited(COUNT, change)
    const next = sessionOf([], world.server, {
      ...{ projectId: 'p1', resume: run, connect: () => workHere(() => openHere(file)) },
      client: world.own.client,
      openMarks: (_, _type, marks) => Promise.resolve(good(openedMarks(marks))),
    })
    await next.toCompared()
    expect(next.session.state().compared?.own).toMatchObject({ rows: 2, untouched: 3 })
    // Taken up again nothing is ticked that the person has not looked at.
    await next.session.tick({ group: 'differs' }, true)
    await next.session.write()
    expect(next.session.state().phase).toBe('done')
    expect([dataOf(world, 1).height, dataOf(world, 3).height]).toEqual([90, 93])
  })
})

describe('a row with another number', () => {
  const copies = (rows: Cells[]): Cells[] => [
    ...rows,
    (rows[0] ?? []).with(at('tree'), 'T-8'),
    (rows[1] ?? []).with(at('tree'), 'T-9'),
  ]

  it('is the same record with a new number once the person says so, and nothing before that', async () => {
    const world = await compared(put([1, 'tree', 'T-21'], [2, 'tree', 'T-22']))
    const { compared: first } = world.session.state()
    expect(first).toMatchObject({ toWrite: 0, groups: { renumbered: { count: 2 } } })
    await world.session.sayMoved({ group: 'renumbered' }, { do: 'renumber' })
    expect(world.own.asked.at(-1)?.map(({ own }) => own?.answer)).toEqual([
      ...[{ do: 'renumber' }, { do: 'renumber' }],
    ])
    await world.session.write()
    expect([dataOf(world, 1).tree, dataOf(world, 2).tree]).toEqual(['T-21', 'T-22'])
    expect(world.server.trees.size).toBe(COUNT)
  })

  it('and its old one still in the file is a copy: opened with all its cells', async () => {
    const world = await compared(copies)
    expect(world.session.state().compared).toMatchObject({
      ...{ toWrite: 0, groups: { copied: { count: 2 } } },
    })
    await world.session.sayMoved({ group: 'copied' }, { do: 'new' })
    await world.session.write()
    const made = [...world.server.trees.values()].filter(({ by }) => by === 'upload')
    expect(made.map(({ data }) => data)).toEqual([
      { ...dataOf(world, 0), tree: 'T-8' },
      { ...dataOf(world, 1), tree: 'T-9' },
    ])
  })

  it('that another record has changes that one only with a yes', async () => {
    const world = await compared(put([1, 'tree', 'T-3'], [1, 'height', 90]))
    const { compared: first } = world.session.state()
    expect(first).toMatchObject({ toWrite: 0, groups: { taken: { count: 1 } } })
    const [row] = await world.session.list('taken', 0, 9)
    await world.session.sayMoved({ index: row?.index ?? -1 }, { do: 'other', id: 'tree-3' })
    await world.session.write()
    expect(dataOf(world, 1).height).toBe(2)
    expect(dataOf(world, 3).height).toBe(90)
  })

  it('of which nothing is said is told of at the end', async () => {
    const world = await compared(put([1, 'tree', 'T-21'], [2, 'height', 90]))
    await world.session.write()
    expect(dataOf(world, 1).tree).toBe('T-1')
    expect(world.session.state()).toMatchObject({ phase: 'done', written: { written: 1 } })
  })
})

it('reads the second record of a row also where the first was not touched, and leaves out the other rows', async () => {
  const server = twoServer()
  const paths = TWICE.table.columns.map(({ path }) => path)
  for (const i of [0, 1, 2])
    server.plant('tree', `tree-${String(i)}`, {
      ...{ tree: `T-${String(i)}`, height: i + 1, owner: 'owner-1' },
      ...{ kind: i === 1 ? 'pine' : 'oak', 'north.report': `N-${String(i)}` },
    })
  const file = await edited(
    3,
    (rows) => rows.map((row, i) => (i === 1 ? [...row, 'P-1', { date: '2029-05-01' }] : row)),
    { setup: TWICE, owner: 'North', added: ['Permit no', 'Valid until'] },
  )
  const session = await twoSession(server, [], {
    ...{ projectId: 'p1', connect: () => workHere(() => openHere(file)) },
    openMarks: (_, _type, marks) => Promise.resolve(good(openedMarks(marks, { paths }))),
  })
  expect(server.compares.map(({ type, rows }) => [type, rows])).toEqual([
    ['tree', 1],
    ['permit', 1],
  ])
  await session.write()
  expect(session.state().phase).toBe('done')
  expect(server.links()).toEqual({ 'P-1': 'T-1' })
  expect(server.all.get('tree-1')?.version).toBe(1)
})

describe('a row without a mark', () => {
  it('that has the number of a row nobody touched is never written over its record', async () => {
    const world = await compared((rows) => [
      ...rows,
      (rows[1] ?? []).with(0, null).with(at('height'), 77),
    ])
    expect(world.session.state().compared).toMatchObject({
      ...{ toWrite: 0, refusals: [{ code: 'key_twice', count: 2 }] },
      own: { added: 1, untouched: 5 },
    })
    await world.session.write()
    expect(dataOf(world, 1).height).toBe(2)
  })
})

describe('a row that goes to what is not in the program yet', () => {
  const paths = pathsOf(OPENING)
  const place = (path: string): number => paths.indexOf(path) + 1
  /** As far as the comparison, with what is new agreed to. */
  async function agreed(change: (rows: Cells[]) => Cells[]): Promise<World> {
    const world = await compared(change, {
      ...{ setup: OPENING, made: { setup: OPENING, owner: 'South co' } },
      opens: (asked) => good(openedMarks(asked, { paths })),
      before: (server) => {
        for (const tree of server.trees.values()) tree.data.owner = 'owner-2'
      },
    })
    const { session } = world
    expect(session.state().phase).toBe('opens')
    await session.fillOpens('forest', 'survey', 'S-1')
    await session.continueOpens()
    expect(session.state().phase).toBe('compared')
    return world
  }
  /** An id the page has made is known to the server by `opens` alone. */
  const areAllTold = ({ server }: World): boolean =>
    server.compares.every((text) => {
      const body = JSON.parse(text) as {
        rows: { cells: { forest?: { value?: string } } }[]
        opens: { id: string }[]
      }
      const told = new Set(['forest-1', ...body.opens.map(({ id }) => id)])
      return body.rows.every(({ cells: { forest } }) => told.has(forest?.value ?? 'forest-1'))
    })
  const forestOf = ({ server }: World): object | undefined =>
    [...server.things.values()].find(({ type }) => type === 'forest')?.data

  it('is opened there as a copy, without a second round', async () => {
    const world = await agreed((rows) => [
      ...rows,
      ...[0, 1].map((i) => (rows[i] ?? []).with(place('forest'), 'F-9')),
    ])
    const { session } = world
    expect(session.state().compared).toMatchObject({ groups: { copied: { count: 2 } }, toWrite: 0 })
    await session.sayMoved({ group: 'copied' }, { do: 'new' })
    expect(session.state()).toMatchObject({
      ...{ phase: 'compared', compared: { toWrite: 3, groups: { new: { count: 2 } } } },
    })
    expect(areAllTold(world)).toBe(true)
    await session.write()
    expect(session.state()).toMatchObject({ phase: 'done', run: { opened: 3, refused: 0 } })
    expect(forestOf(world)).toMatchObject({ title: 'F-9', owner: 'owner-2' })
  })

  it('goes there as the same record, and what is opened has the values of the whole row', async () => {
    const world = await agreed((rows) => [
      (rows[0] ?? []).with(place('forest'), 'F-9'),
      ...rows.slice(1),
    ])
    const { session } = world
    await session.sayMoved({ group: 'renumbered' }, { do: 'renumber' })
    expect(session.state()).toMatchObject({ phase: 'compared', compared: { toWrite: 2 } })
    expect(areAllTold(world)).toBe(true)
    await session.write()
    const forest = [...world.server.things.values()][0]?.id
    expect(dataOf(world, 0).forest).toBe(forest)
    expect(forestOf(world)).toMatchObject({ title: 'F-9', owner: 'owner-2' })
    expect(world.server.trees.size).toBe(COUNT)
  })
})

it('stops where a file of another project is known by its columns', async () => {
  const first = await compared(put([1, 'height', 90]), { projectId: 'p2' })
  expect(first.session.state().phase).toBe('compared')
  await first.session.write()
  expect(first.server.kept.size).toBe(1)
  const file = await edited(COUNT, put([1, 'height', 91]))
  const { session } = sessionOf([], first.server, {
    ...{ projectId: 'p2', connect: () => workHere(() => openHere(file)) },
  })
  await session.chooseFile(FILE)
  expect(session.state()).toMatchObject({ phase: 'mapping', mapping: { madeFor: 'project' } })
  expect(session.state().mapping?.known).not.toBeNull()
})

it('opens a copy without the text Excel has cut', async () => {
  const world = await compared(
    (rows) => [...rows, (rows[0] ?? []).with(at('tree'), 'T-8').with(at('north.report'), 'kisa')],
    {
      made: { reports: ['x'.repeat(40_000)] },
    },
  )
  await world.session.sayMoved({ group: 'copied' }, { do: 'new' })
  await world.session.write()
  expect(world.session.state().phase).toBe('done')
  const made = [...world.server.trees.values()].filter(({ by }) => by === 'upload')
  expect(made).toMatchObject([{ data: { tree: 'T-8', height: 1 } }])
  expect(made[0]?.data).not.toHaveProperty(['north.report'])
})

it('writes the second record of a copied row beside the one of its source', async () => {
  for (const height of [1, 9]) {
    const server = twoServer()
    const paths = TWICE.table.columns.map(({ path }) => path)
    server.plant('tree', 'tree-0', {
      ...{ tree: 'T-0', height: 1, owner: 'owner-1', kind: 'oak', 'north.report': 'N-0' },
    })
    const file = await edited(
      1,
      (rows) => {
        const row = (rows[0] ?? []).with(paths.indexOf('height') + 1, height)
        return ['P-1', 'P-2'].map((no) => [...row, no, { date: '2029-05-01' }])
      },
      { setup: TWICE, owner: 'North', added: ['Permit no', 'Valid until'] },
    )
    const session = await twoSession(server, [], {
      ...{ projectId: 'p1', connect: () => workHere(() => openHere(file)) },
      openMarks: (_, _type, marks) => Promise.resolve(good(openedMarks(marks, { paths }))),
    })
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(server.links()).toEqual({ 'P-1': 'T-0', 'P-2': 'T-0' })
    expect(server.all.get('tree-0')?.data.height).toBe(height)
  }
})
