import { describe, expect, it } from 'vitest'
import type { CompareAnswer } from '../api/imports-schema.ts'
import type { Answer } from './groups.ts'
import type { ImportSession } from './session.ts'
import { ENTRY, fakeServer, HEADINGS, SETUP, sessionOf, type FakeServer } from './test-import.ts'

// What an upload brings that waits for the yes of the main company (decision 0034 §7): what is ticked, what is sent, and
// what is counted. The day, the height and the kind of a tree are decided together.

type Differs = Answer<'differs'>
type Cells = NonNullable<Parameters<typeof sessionOf>[0][number]>
const NEW_DAY = { date: '2026-02-02' }
const GROUP = ['planted', 'height', 'kind']
const setup = {
  ...SETUP,
  entry: ENTRY,
  table: {
    ...SETUP.table,
    columns: SETUP.table.columns.map((column) =>
      GROUP.includes(column.path) ? { ...column, together: GROUP } : column,
    ),
  },
}
const FULL = { forest: 'forest-1', planted: '2026-01-01', height: 3, kind: 'oak' }
const asks = (answer: CompareAnswer, more: Partial<Differs> = {}): CompareAnswer =>
  answer.is !== 'differs'
    ? answer
    : {
        ...answer,
        cells: answer.cells.map((cell) => ({
          ...cell,
          approval: GROUP.includes(cell.path) ? (cell.wasEmpty ? 'fill' : 'replace') : null,
        })),
        ...more,
      }
interface Sent {
  readonly proposes: boolean
  readonly planned: number
  readonly rows: readonly { readonly row: number; readonly changes?: Record<string, unknown> }[]
}
const sentBy = (server: FakeServer): readonly Sent[] =>
  server.parts.map(({ text }) => JSON.parse(text) as Sent)
const begun = async (
  rows: readonly Cells[],
  more: Parameters<typeof fakeServer>[0],
  trees: readonly Record<string, unknown>[],
  headings: Cells = HEADINGS,
): Promise<{ readonly server: FakeServer; readonly session: ImportSession }> => {
  const server = fakeServer(more)
  trees.forEach((data, i) => {
    server.plant(`t${String(i + 1)}`, { tree: `T${String(i + 1)}`, ...data })
  })
  const told = sessionOf([headings, ...rows], server, { setup })
  await told.toCompared()
  return { server, session: told.session }
}

describe('values that wait for a yes', () => {
  const ROWS = [
    ['F-1', 'T1', NEW_DAY, '4', 'Oak'],
    ['F-1', 'T2', NEW_DAY, '3', 'Oak'],
  ]

  it('are asked for in the comparison and in the part, and counted apart from what is written', async () => {
    const { server, session } = await begun(
      [...ROWS, ['F-1', 'T3', NEW_DAY, '3', 'Oak']],
      {
        turns: (answer) => (answer.row === 4 ? answer : asks(answer)),
        tells: (rows) => ({
          ...{ proposed: 3, written: [{ id: 't3', version: 2 }] },
          rows,
        }),
      },
      [FULL, FULL, FULL],
    )
    expect(JSON.parse(server.compares[0] ?? '')).toMatchObject({ proposes: true })
    expect(session.state().compared).toMatchObject({
      ...{ toWrite: 1, toSend: 3, toAsk: 3, atOnce: 1 },
      changes: [
        { group: 'approval', path: 'planted', count: 2, ticked: 2 },
        { group: 'approval', path: 'height', count: 1, ticked: 1 },
        { group: 'differs', path: 'planted', count: 1, ticked: 1 },
      ],
    })
    expect(await session.lines('approval', 0, 10)).toHaveLength(3)
    expect(await session.lines('changed', 0, 10)).toHaveLength(1)
    await session.write()
    expect(sentBy(server)[0]).toMatchObject({ proposes: true, planned: 3 })
    expect(session.state().written).toMatchObject({ written: 1, proposed: 3, onlyAsked: 2 })
  })

  it('that are decided together have one tick, whichever of them is ticked', async () => {
    const { server, session } = await begun(ROWS, { turns: (answer) => asks(answer) }, [FULL, FULL])
    await session.tick({ index: 0, path: 'height' }, false)
    const ticked = async (): Promise<readonly boolean[]> =>
      (await session.lines('approval', 0, 10)).map(({ isTicked }) => isTicked)
    expect(await ticked()).toEqual([false, false, true])
    await session.tick({ group: 'approval' }, false)
    expect(session.state().compared).toMatchObject({ toAsk: 0, toSend: 0 })
    await session.tick({ group: 'approval', path: 'planted' }, true)
    expect(await ticked()).toEqual([true, true, true])
    await session.tick({ index: 0, path: 'planted' }, false)
    await session.write()
    expect(sentBy(server)[0]?.rows).toMatchObject([{ row: 3, changes: { planted: '2026-02-02' } }])
  })

  it('are ticked neither by the box of what is written at once, nor untick it', async () => {
    const { session } = await begun(
      ROWS,
      { turns: (answer) => (answer.row === 2 ? asks(answer) : answer) },
      [FULL, FULL],
    )
    await session.tick({ group: 'differs' }, false)
    expect(session.state().compared).toMatchObject({ toWrite: 0, toAsk: 2 })
    await session.tick({ group: 'approval' }, false)
    await session.tick({ group: 'differs' }, true)
    expect(session.state().compared).toMatchObject({ toWrite: 1, toAsk: 0 })
  })
})

describe('what waits already', () => {
  it('is sent again beside what is decided with it, and told of', async () => {
    const { server, session } = await begun(
      [['F-1', 'T1', NEW_DAY, '4', 'Oak']],
      {
        turns: (answer) =>
          answer.is === 'differs'
            ? asks(
                { ...answer, cells: answer.cells.filter(({ path }) => path !== 'height') },
                { waits: ['height'] },
              )
            : answer,
      },
      [FULL],
    )
    expect(session.state().compared).toMatchObject({ toAsk: 1, waits: 1 })
    expect(await session.told('waits', 0, 10)).toMatchObject([{ row: 2, path: 'height' }])
    await session.write()
    expect(sentBy(server)[0]?.rows[0]?.changes).toEqual({ planted: '2026-02-02', height: 4 })
  })

  it('is nothing to write where nothing else is there', async () => {
    const { session } = await begun(
      [['F-1', 'T1', NEW_DAY, '3', 'Oak']],
      { turns: (answer) => asks(answer, { cells: [], waits: ['planted'] }) },
      [FULL],
    )
    expect(session.state().compared).toMatchObject({
      ...{ toSend: 0, waits: 1, left: 0 },
      groups: { same: { count: 1 } },
    })
  })
})

describe('what is taken back', () => {
  const back = (next: number, more: Partial<Differs> = {}): Partial<Differs> => ({
    cells: [],
    withdraws: [
      {
        ...{ path: 'height', now: { value: 3 }, asked: { value: 9 } },
        ...{ next: { value: next }, by: null },
      },
    ],
    ...more,
  })

  it('is sent with what stands there, unless it is unticked', async () => {
    const begin = (): ReturnType<typeof begun> =>
      begun([['F-1', 'T1', NEW_DAY, '3', 'Oak']], { turns: (answer) => asks(answer, back(3)) }, [
        FULL,
      ])
    const { server, session } = await begin()
    expect(session.state().compared).toMatchObject({
      ...{ toSend: 1, toWrite: 0, toAsk: 0, toTakeBack: 1, withdraws: 1 },
    })
    await session.write()
    expect(sentBy(server)[0]?.rows[0]?.changes).toEqual({ height: 3 })
    const other = (await begin()).session
    await other.tick({ index: 0, path: 'height' }, false)
    expect(other.state().compared).toMatchObject({ toSend: 0, toTakeBack: 0 })
  })

  it('goes with what it is decided with, of which the file says something', async () => {
    const { session } = await begun(
      [['F-1', 'T1', NEW_DAY, '3', 'Oak']],
      {
        turns: (answer) =>
          answer.is === 'differs' ? asks(answer, back(3, { cells: answer.cells })) : answer,
      },
      [FULL],
    )
    expect(session.state().compared).toMatchObject({ toTakeBack: 1, toWrite: 1, atOnce: 1 })
    await session.tick({ index: 0, path: 'height' }, false)
    expect(session.state().compared).toMatchObject({ toTakeBack: 0, toWrite: 0, toSend: 0 })
  })
})

describe('what stands and stays', () => {
  it('is told of, and is in the file of what is not written', async () => {
    const { session } = await begun(
      [['F-1', 'T1', NEW_DAY, '3', 'Oak']],
      {
        turns: (answer) =>
          asks(answer, {
            cells: [],
            stands: [{ path: 'planted', now: { value: '2026-01-01' }, next: null }],
          }),
      },
      [FULL],
    )
    expect(session.state().compared).toMatchObject({ stands: 1, left: 0, toSend: 0 })
    expect(await session.told('stands', 0, 10)).toMatchObject([
      { row: 2, path: 'planted', now: { value: '2026-01-01' } },
    ])
    expect([...(await session.problemReasons()).left.values()]).toMatchObject([
      { code: 'stands', path: 'planted' },
    ])
  })
})

describe('the answer to a part', () => {
  const ROW = ['F-1', 'T1', NEW_DAY, '4', 'Oak']
  it('of a row that was refused counts nothing as asked for', async () => {
    const no = { id: 't1', row: 2, code: 'version_conflict' as const, fields: [] }
    const { session } = await begun(
      [ROW],
      {
        turns: (answer) => asks(answer),
        tells: (rows) => ({ ...{ refused: [no], written: [], unchanged: [] }, rows }),
      },
      [FULL],
    )
    await session.write()
    expect(session.state().written).toMatchObject({ onlyAsked: 0, proposed: 0 })
    expect(session.state().written?.refused).toHaveLength(1)
  })
  it('tells of a value that stands there by now, and the file of what is not written has it', async () => {
    const late = { id: 't1', row: 2, path: 'height', why: 'stands' as const }
    const { session } = await begun(
      [ROW],
      {
        turns: (answer) => asks(answer),
        tells: (rows) => ({ ...{ proposed: 1, left: [late] }, rows }),
      },
      [FULL],
    )
    expect(session.state().compared).toMatchObject({ left: 0 })
    await session.write()
    expect(session.state().compared).toMatchObject({ left: 1 })
    expect([...(await session.problemReasons()).left.values()]).toMatchObject([
      { code: 'stands', path: 'height' },
    ])
  })
})

it('tells what an undoing takes back and what it leaves', async () => {
  const { session } = await begun(
    [['F-1', 'T1', NEW_DAY, '3', 'Oak']],
    { proposals: { open: 4, accepted: 2, closed: 3 } },
    [FULL],
  )
  await session.write()
  await session.askUndo()
  expect(session.state().undo).toMatchObject({ proposals: { open: 4, accepted: 2, closed: 3 } })
})
