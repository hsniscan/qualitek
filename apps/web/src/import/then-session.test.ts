import { describe, expect, it } from 'vitest'
import { shownText } from './file-cell.ts'
import { thenSetup, type ImportThen } from './entry.ts'
import type { ImportSession } from './session.ts'
import type { ComparedView } from './sheet-work.ts'
import type { CellValue } from './read/contract.ts'
import { rowsOf } from './problems/test-problems.ts'
import { THEN, TOP, TWICE, twoServer, twoSession, UNTIL, type TwoServer } from './test-then.ts'

// A file whose rows are trees, each with a permit that is linked to it (decision 0034 §6; 227, 228, 236).

const tree = (
  server: TwoServer,
  id: string,
  no: string,
  more: object = {},
  former?: string[],
): void => {
  server.plant('tree', id, { tree: no, owner: 'owner-1', height: 1, ...more }, former)
}
const second = (session: ImportSession): ComparedView | null | undefined =>
  session.state().then?.compared
const waiting = async (session: ImportSession): Promise<readonly number[]> =>
  (await session.second.waitingRows(0, 99)).map(({ row }) => row)
const typesOf = (server: TwoServer): readonly string[] =>
  [...server.runs.values()].map(({ view }) => view.type)

describe('a file of records that each have a second one', () => {
  it('is written at once: a new tree with the id its permit was compared with', async () => {
    const server = twoServer()
    const session = await twoSession(server, [
      TOP,
      ['T1', 'North', 2, 'P1', UNTIL],
      ['T2', 'South', 3, null, null],
    ])
    expect(session.state()).toMatchObject({ phase: 'compared', compared: { toWrite: 2 } })
    expect(second(session)).toMatchObject({ toWrite: 1, waiting: 0, groups: { new: { count: 1 } } })
    const asked = JSON.parse(server.compares[1]?.text ?? '') as {
      importId: string
      opens: { type: string; id: string; key: object }[]
      rows: { cells: { of: { value: string } } }[]
    }
    expect(asked).toMatchObject({
      importId: 'permit_list',
      opens: [{ type: 'tree', key: { tree: 'T1' } }],
    })
    const id = asked.rows[0]?.cells.of.value ?? ''
    expect(asked.opens[0]?.id).toBe(id)
    await session.write()
    expect(session.state()).toMatchObject({
      ...{ phase: 'done', written: { written: 2 }, run: { type: 'tree', status: 'done' } },
      then: { written: { written: 1 }, run: { type: 'permit', status: 'done' } },
    })
    expect(server.all.get(id)?.data.tree).toBe('T1')
    expect(server.links()).toEqual({ P1: 'T1' })

    const again = await twoSession(server, [TOP, ['T1', 'North', 2, 'P1', UNTIL]])
    expect(again.state().compared).toMatchObject({ toWrite: 0, groups: { same: { count: 1 } } })
    expect(second(again)).toMatchObject({ toWrite: 0, groups: { same: { count: 1 } } })
  })

  it('opens only the upload that has something to write', async () => {
    const server = twoServer()
    tree(server, 'a', 'T1')
    await (await twoSession(server, [TOP, ['T1', 'North', 1, 'P1', UNTIL]])).write()
    expect([typesOf(server), server.links()]).toEqual([['permit'], { P1: 'T1' }])
    const other = twoServer()
    await (await twoSession(other, [TOP, ['T1', 'North', 1, null, null]])).write()
    expect(typesOf(other)).toEqual(['tree'])
  })

  it('goes as ever without the column of their number, and asks the server nothing of them', async () => {
    const server = twoServer()
    const rows = [
      ['Tree no', 'Owner', 'Height', 'Valid until'],
      ['T1', 'North', 1, UNTIL],
      ['T1', 'North', null, UNTIL],
    ]
    const session = await twoSession(server, rows)
    expect(session.state().then).toMatchObject({ mapping: { status: 'no_number' }, compared: null })
    // Rows of one number that do not say the same are none of them written, as in every other list.
    expect(session.state().compared?.groups.refused.count).toBe(2)
    expect(server.compares).toEqual([])
    const plain = await twoSession(twoServer(), [
      ['Tree no', 'Owner'],
      ['T1', 'North'],
    ])
    expect(plain.state().then).toMatchObject({ mapping: { status: 'none' }, questions: null })
    const without = await twoSession(twoServer(), rows, { setup: { ...TWICE, then: undefined } })
    expect(without.state().then).toBeNull()
  })

  it('has each column in one of the two, as the person says', async () => {
    const server = twoServer()
    const session = await twoSession(server, [
      ['Tree no', 'Owner', 'Paper', 'Valid until'],
      ['T1', 'North', 'P1', UNTIL],
    ])
    await session.second.setColumn(2, 'permit')
    expect(session.state()).toMatchObject({
      phase: 'mapping',
      then: { mapping: { status: 'ready' } },
    })
    await session.setColumn(2, 'north.report')
    expect(session.state().mapping?.columns[2]?.path).toBe('north.report')
    expect(session.state().then?.mapping?.columns[2]?.path).toBeNull()
    await session.second.setColumn(2, 'permit')
    expect(session.state().mapping?.columns[2]?.path).toBeNull()
    await session.toQuestions()
    await session.compare()
    await session.write()
    expect(server.links()).toEqual({ P1: 'T1' })
  })
})

describe('a second record waits for that of its row', () => {
  const ROW: readonly CellValue[] = ['T1', 'South', 1, 'P1', UNTIL]

  it('while it is another company’s, also where something else of it is ticked', async () => {
    const server = twoServer()
    tree(server, 'a', 'T1')
    const session = await twoSession(server, [TOP, ['T1', 'South', 5, 'P1', UNTIL]])
    expect(second(session)).toMatchObject({ waiting: 1, toWrite: 0 })
    await session.tick({ index: 0, path: 'height' }, true)
    expect(session.state().compared?.toWrite).toBe(1)
    expect(second(session)).toMatchObject({ waiting: 1, toWrite: 0 })
    const asked = server.compares.length
    await session.tick({ index: 0, path: 'owner' }, true)
    expect(second(session)).toMatchObject({ waiting: 0, toWrite: 1 })
    expect(server.compares).toHaveLength(asked)
    await session.write()
    expect(server.links()).toEqual({ P1: 'T1' })
    expect(server.all.get('a')?.data.owner).toBe('owner-2')
  })

  it.each([
    ['closed to the person', 'South', true],
    ['the name of several', 'Both', false],
  ])('where the company is %s', async (_, owner, isOwnerLocked) => {
    const server = twoServer({ isOwnerLocked })
    tree(server, 'a', 'T1')
    for (const height of [1, 7]) {
      const session = await twoSession(server, [TOP, ['T1', owner, height, 'P1', UNTIL]])
      await session.tick({ index: 0 }, true)
      expect(second(session)).toMatchObject({ waiting: 1, toWrite: 0 })
      expect(await session.second.waitingRows(0, 9)).toEqual([
        { row: 2, key: ['P1'], hostKey: ['T1'] },
      ])
    }
  })

  it('found by a number it had before, until the number is ticked', async () => {
    const server = twoServer()
    tree(server, 'a', 'T20', {}, ['T1'])
    const session = await twoSession(server, [TOP, ['T1', 'North', 5, 'P1', UNTIL]])
    await session.tick({ index: 0, path: 'height' }, true)
    expect(second(session)?.waiting).toBe(1)
    await session.tick({ index: 0, path: 'tree' }, true)
    expect(second(session)?.waiting).toBe(0)
  })

  it('where the server does not say whose it is, or what its number is now', async () => {
    const server = twoServer({ isOwnerLocked: true, tellsWho: false })
    tree(server, 'a', 'T1')
    tree(server, 'b', 'T20', {}, ['T2'])
    const session = await twoSession(server, [
      TOP,
      ['T1', 'South', 5, 'P1', UNTIL],
      ['T2', 'North', 5, 'P2', UNTIL],
    ])
    for (const index of [0, 1]) await session.tick({ index }, true)
    expect(session.state().compared?.toWrite).toBe(2)
    expect(second(session)).toMatchObject({ waiting: 2, toWrite: 0 })
  })

  it.each([[false], [true]])(
    'and a number that went to somebody else is not its own',
    async (is) => {
      const server = twoServer()
      tree(server, 'a', 'T20', {}, ['T1'])
      const rows = [
        ['T20', 'North', 1, 'P11', UNTIL],
        ['T1', 'North', null, 'P12', UNTIL],
      ]
      const session = await twoSession(server, [TOP, ...(is ? rows.toReversed() : rows)])
      await session.write()
      expect(server.links()).toEqual({})
      expect(session.state().compared?.groups).toMatchObject({
        ...{ refused: { count: 2 }, repeated: { count: 0 } },
      })
      expect(await waiting(session)).toEqual([2, 3])
    },
  )

  it('but not for what else differs: number and company say who it is', async () => {
    const server = twoServer()
    tree(server, 'a', 'T1')
    const session = await twoSession(server, [TOP, ['T1', 'North', 9, 'P1', UNTIL]])
    await session.tick({ group: 'differs' }, false)
    expect(session.state().compared?.toWrite).toBe(0)
    await session.write()
    expect(server.links()).toEqual({ P1: 'T1' })
    expect(server.all.get('a')?.data.height).toBe(1)
  })

  it('that is unticked, or refused while it is written', async () => {
    const server = twoServer({ refuses: (type, row) => type === 'tree' && row === 3 })
    tree(server, 'b', 'T2')
    const session = await twoSession(server, [
      TOP,
      ROW,
      ['T2', 'North', 9, 'P2', UNTIL],
      ['T3', 'North', 1, 'P3', UNTIL],
    ])
    await session.tick({ index: 0 }, false)
    expect(second(session)).toMatchObject({ waiting: 1, toWrite: 2 })
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(server.links()).toEqual({ P3: 'T3' })
    expect(await waiting(session)).toEqual([2, 3])
  })
})

describe('the numbers of second records', () => {
  it('that are another record’s today are ticked as a whole, and not at first', async () => {
    const server = twoServer()
    tree(server, 'a', 'T1')
    tree(server, 'b', 'T2')
    server.plant('permit', 'p', { permit: 'P1', until: '2027-01-01', of: 'b' })
    const session = await twoSession(server, [TOP, ['T1', 'North', 1, 'P1', UNTIL]])
    expect(second(session)).toMatchObject({ toWrite: 0, groups: { elsewhere: { count: 1 } } })
    await session.second.tick({ index: 0, path: 'until' }, true)
    await session.write()
    expect(server.all.get('p')?.data).toEqual({ permit: 'P1', until: '2029-05-01', of: 'a' })
  })

  it('are written of none where two rows have one, also where one of them waits', async () => {
    const server = twoServer()
    const session = await twoSession(server, [
      TOP,
      ['T1', 'North', 1, 'P1', UNTIL],
      ['T2', 'North', 1, 'P1', UNTIL],
      ['T3', 'North', 1, 'P3', UNTIL],
      ['T4', 'Nobody', 1, 'P3', UNTIL],
      ['T5', 'Nobody', 1, 'P5', UNTIL],
      ['T6', 'Nobody', 1, 'P5', UNTIL],
    ])
    expect(second(session)).toMatchObject({
      toWrite: 0,
      waiting: 0,
      groups: { refused: { count: 6 } },
    })
    await session.write()
    expect(server.links()).toEqual({})
  })

  it('may be several of one tree, whose other cells stand in one row only', async () => {
    const server = twoServer()
    const session = await twoSession(server, [
      TOP,
      ['T1', null, null, 'P1', UNTIL],
      ['T1', 'North', 4, 'P2', UNTIL],
      ['T1', 'North', null, 'P3', UNTIL],
      ['T2', 'North', 1, 'P4', UNTIL],
      ['T2', 'North', 2, 'P5', UNTIL],
    ])
    expect(session.state().compared?.groups).toMatchObject({
      ...{ new: { count: 1 }, repeated: { count: 2 }, refused: { count: 2 } },
    })
    await session.write()
    expect(server.links()).toEqual({ P1: 'T1', P2: 'T1', P3: 'T1' })
    expect([...server.all.values()].find(({ type }) => type === 'tree')?.data.height).toBe(4)
  })

  it('are missing, or the day a new one needs is', async () => {
    const server = twoServer()
    tree(server, 'a', 'T1')
    server.plant('permit', 'p', { permit: 'P9', until: '2027-01-01', of: 'a' })
    const session = await twoSession(server, [
      [...TOP, 'Way'],
      ['T1', 'North', 1, 'P9', null, 'Saw'],
      ['T2', 'North', 1, null, UNTIL, null],
      ['T3', 'North', 1, 'P3', null, null],
      ['T4', 'North', 1, null, null, null],
    ])
    expect(session.state().questions?.questions).toEqual([])
    expect(session.state().then?.questions?.questions).toEqual([])
    expect(second(session)).toMatchObject({
      ...{ toWrite: 1, required: [], groups: { refused: { count: 2 }, differs: { count: 1 } } },
    })
    await session.write()
    expect(server.all.get('p')?.data).toMatchObject({ until: '2027-01-01', way: 'saw' })
    expect(server.links()).toEqual({ P9: 'T1' })
  })

  it('of new ones are not written by whoever may only change them, and that is known before', async () => {
    const { entry, link, columns, label, type } = THEN
    const rights = { canCreate: true, canUpdate: true }
    const offered = (of: typeof columns): ImportThen => ({
      ...{ label, type, entry, link, rights, columns: of },
    })
    expect(thenSetup(offered(columns), TWICE.table)).toEqual(THEN)
    expect(thenSetup({ label, isClosed: true }, TWICE.table)).toBeUndefined()
    const shut = columns.map((one) =>
      one.path === 'until'
        ? { ...one, write: { field: 'until', required: true, only: 'update' as const } }
        : one,
    )
    const then = thenSetup(offered(shut), TWICE.table)
    expect(then).toMatchObject({ canCreate: false, closed: ['until'] })
    const server = twoServer()
    const session = await twoSession(server, [TOP, ['T1', 'North', 1, 'P1', UNTIL]], {
      setup: { ...TWICE, then },
    })
    expect(session.state().then?.canCreate).toBe(false)
    await session.write()
    expect(typesOf(server)).toEqual(['tree'])
  })
})

describe('an upload of both that is interrupted', () => {
  const ROWS: readonly (readonly CellValue[])[] = [
    TOP,
    ['T1', 'North', 1, 'P1', UNTIL],
    ['T2', 'North', 1, 'P2', UNTIL],
  ]
  const DONE = { P1: 'T1', P2: 'T2' }

  it('compares both again with new ids where one was taken', async () => {
    let isFirst = true
    const server = twoServer({
      trouble: (what) => {
        const is = what === 'chunk' && isFirst
        if (is) isFirst = false
        return is ? 'id_taken' : null
      },
    })
    const session = await twoSession(server, ROWS)
    await session.write()
    expect(session.state()).toMatchObject({ phase: 'compared', reason: 'id_taken' })
    await session.write()
    const ids = server.sent.slice(0, 2).map(({ text }) => text.match(/"id":"[^"]+"/u)?.[0])
    expect(ids[0]).not.toBe(ids[1])
    expect([session.state().phase, server.links()]).toEqual(['done', DONE])
  })

  it('goes on with the second ones after the last answer of the first was lost', async () => {
    let [left, isSeen] = [5, false]
    const server = twoServer({
      trouble: (what, type) => {
        if (what !== 'chunk' || type !== 'tree' || left === 0) return null
        left -= 1
        isSeen = true
        return 'lost'
      },
    })
    const session = await twoSession(server, ROWS)
    await session.write()
    expect([isSeen, session.state().phase, server.links()]).toEqual([true, 'interrupted', {}])
    await session.resume()
    expect([session.state().phase, server.links()]).toEqual(['done', DONE])
  })

  it('looks for the first ones once more where nobody can say which were written', async () => {
    let asked = 0
    const server = twoServer({
      trouble: (what, type) => {
        if (what !== 'chunk' || type !== 'tree') return null
        asked += 1
        return asked <= 5 ? 'lost' : 'chunk_taken'
      },
    })
    const session = await twoSession(server, ROWS)
    await session.write()
    await session.resume()
    expect(session.state()).toMatchObject({ phase: 'compared', compared: { toWrite: 0 } })
    expect(server.links()).toEqual({})
    await session.write()
    expect([session.state().phase, server.links()]).toEqual(['done', DONE])
  })

  it('writes no more of the first ones once their upload has ended', async () => {
    let isDown = true
    const server = twoServer({
      refuses: (type, row) => isDown && type === 'tree' && row === 3,
      trouble: (what, type) =>
        isDown && what === 'open' && type === 'permit' ? 'forbidden' : null,
    })
    const session = await twoSession(server, ROWS)
    await session.write()
    isDown = false
    await session.resume()
    expect(session.state().compared).toMatchObject({ toWrite: 0, groups: { new: { count: 1 } } })
    expect(second(session)).toMatchObject({ toWrite: 1, waiting: 1 })
    await session.write()
    expect([session.state().phase, server.links()]).toEqual(['done', { P1: 'T1' }])
  })

  it.each([['open'], ['chunk']])('resumes the second upload alone: %s', async (at) => {
    let isDown = true
    const server = twoServer({
      trouble: (what, type) => (isDown && what === at && type === 'permit' ? 'service_busy' : null),
    })
    const session = await twoSession(server, ROWS)
    await session.write()
    expect(session.state()).toMatchObject({ phase: 'interrupted', run: { status: 'done' } })
    isDown = false
    await session.resume()
    expect(session.state().phase).toBe('compared')
    await session.write()
    expect([session.state().phase, server.links()]).toEqual(['done', DONE])
    expect(typesOf(server)).toEqual(['tree', 'permit'])
  })
})

/** The same numbers every time. */
function dice(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (state * 1103515245 + 12345) % 2147483648
    return Math.floor((state / 2147483648) * below)
  }
}
const OWNER_IDS: Readonly<Record<string, string>> = { North: 'owner-1', South: 'owner-2' }

describe('a made-up world', () => {
  it('never links a permit to a tree of another number or company that nobody has ticked', async () => {
    let [linked, held] = [0, 0]
    for (let seed = 1; seed <= 400; seed += 1) {
      const roll = dice(seed * 7919)
      const pick = <T>(all: readonly T[]): T => all[roll(all.length)] as T
      const server = twoServer({
        isOwnerLocked: roll(4) === 0,
        refuses: (type, row) => type === 'tree' && (row * seed) % 7 === 0,
      })
      const numbers = ['T1', 'T2', 'T3', 'T4', 'T5']
      // Some trees had a number that is free again, or is another one's by now.
      for (const no of numbers.slice(0, 1 + roll(4)))
        tree(server, `id ${no}`, no, { owner: pick(['owner-1', 'owner-2']) }, [pick(numbers), 'T6'])
      for (const no of ['P1', 'P2'])
        if (roll(2) === 0)
          server.plant('permit', no, { permit: no, until: '2027-01-01', of: 'id T1' })
      const before = server.links()
      const rows = Array.from({ length: 2 + roll(5) }, (): readonly CellValue[] => [
        pick([...numbers, 'T6', 't1']),
        pick(['North', 'North', 'South', 'Both', 'Nobody', null]),
        pick([1, 1, 2, null]),
        pick(['P1', 'P2', 'P3', 'P4', 'P5', null]),
        pick([UNTIL, UNTIL, null]),
      ])
      const session = await twoSession(server, [TOP, ...rows])
      // What the person ticks is never who it is, only what else differs.
      for (const index of rows.keys())
        if (roll(3) === 0) await session.tick({ index, path: 'height' }, roll(2) === 0)
      held += second(session)?.waiting ?? 0
      await session.write()
      for (const { type, data } of server.all.values()) {
        if (type !== 'permit' || before[String(data.permit)] !== undefined) continue
        linked += 1
        const host = server.all.get(String(data.of))?.data
        const own = rows.filter((row) => row[3] === data.permit)
        const fits = own.some(
          ([no, owner]) =>
            shownText(no).toLowerCase() === String(host?.tree).toLowerCase() &&
            (owner === null || OWNER_IDS[shownText(owner)] === host?.owner),
        )
        expect(fits, `seed ${String(seed)}`).toBe(true)
      }
      for (const [no, now] of Object.entries(before)) expect(server.links()[no]).toBe(now)
    }
    expect(Math.min(linked, held)).toBeGreaterThan(50)
  }, 60_000)
})

describe('a person who sees whose a tree is and does not write it', () => {
  // the server says that the second ones are closed then; this is the lock behind it
  const TREES = {
    ...TWICE.table,
    columns: TWICE.table.columns.map((one) => {
      if (one.path !== 'owner') return one
      const { path, label, name } = one
      return { path, label, name, type: 'party' }
    }),
  }
  const offered: ImportThen = {
    ...{ label: THEN.label, type: THEN.type, entry: THEN.entry, link: THEN.link },
    ...{ columns: THEN.columns, rights: { canCreate: true, canUpdate: true } },
  }

  it('is offered no second ones, and who writes it is', () => {
    expect(thenSetup(offered, TREES)).toBeUndefined()
    expect(thenSetup(offered, TWICE.table)).toMatchObject({ type: 'permit' })
    const ofNobody = TREES.columns.filter(({ path }) => path !== 'owner')
    expect(thenSetup(offered, { ...TREES, columns: ofNobody })).toMatchObject({ type: 'permit' })
  })

  it.each<[string, CellValue, CellValue]>([
    ['under its heading', 'Owner', 'South'],
    ['under another one', 'FIRM', 'South'],
    ['not at all', null, null],
  ])('has none of them ready, where the file says it %s', async (_name, heading, owner) => {
    const server = twoServer()
    tree(server, 'a', 'T1')
    const session = await twoSession(
      server,
      [
        ['Tree no', heading, 'Permit no', 'Valid until'],
        ['T1', owner, 'P1', UNTIL],
      ],
      { setup: { ...TWICE, table: TREES } },
    )
    if (session.state().phase !== 'compared') {
      await session.setColumn(1, null)
      await session.toQuestions()
      await session.compare()
    }
    expect(session.state().then?.mapping?.status).toBe('no_number')
    await session.write()
    expect(server.links()).toEqual({})
  })
})

it('does not let another company through where its cell alone says so', async () => {
  // the server tells of both today: that the company differs, and whose the record is
  const server = twoServer()
  tree(server, 'a', 'T1', { owner: 'owner-2' })
  const silent: TwoServer = {
    ...server,
    client: {
      ...server.client,
      compare: async (...asked) => {
        const answer = await server.client.compare(...asked)
        if (!answer.ok || asked[1] !== 'tree') return answer
        const rows = answer.data.rows.map((row) =>
          row.is === 'differs'
            ? { ...row, cells: row.cells.filter(({ path }) => path !== 'owner') }
            : row,
        )
        return { ok: true, data: { rows } }
      },
    },
  }
  const session = await twoSession(silent, [TOP, ['T1', 'North', 1, 'P1', UNTIL]])
  expect(second(session)).toMatchObject({ toWrite: 0, waiting: 1 })
})

it('ends without the reason of what went wrong on the way', async () => {
  let isLost = true
  const server = twoServer({
    trouble: (what, type) => (what === 'chunk' && type === 'tree' && isLost ? 'lost' : null),
  })
  const session = await twoSession(server, [TOP, ['T1', 'North', 1, 'P1', UNTIL]])
  await session.write()
  expect(session.state()).toMatchObject({ phase: 'interrupted', reason: 'network_error' })
  isLost = false
  await session.resume()
  expect(session.state()).toMatchObject({ phase: 'done', reason: null })
  expect(server.links()).toEqual({ P1: 'T1' })
})

it('says of two numbers of one tree that they are one in the program, and links neither permit', async () => {
  const server = twoServer()
  tree(server, 'a', 'T2', {}, ['T1'])
  const session = await twoSession(server, [
    TOP,
    ['T2', 'North', 1, 'P1', UNTIL],
    ['T1', 'North', 1, 'P2', UNTIL],
  ])
  expect(session.state().compared?.refusals).toMatchObject([{ code: 'key_same', count: 2 }])
  expect(second(session)).toMatchObject({ toWrite: 0, waiting: 2 })
})

it('gives a row that is not written with the number that stands above it in the file', async () => {
  const rows = [TOP, ['T1', 'North', 1, 'P1', UNTIL], [null, null, null, 'P2', null]]
  const session = await twoSession(twoServer(), rows)
  for (const at of session.state().questions?.questions.keys() ?? [])
    await session.answer(at, 'above')
  if (session.state().phase === 'questions') await session.compare()
  expect(second(session)).toMatchObject({ toWrite: 1, refusals: [{ code: 'required' }] })
  const file = await rowsOf(await session.problemFile(new Map(), new Map()))
  expect(file.map(({ cells }) => cells[0])).toEqual(['Tree no', 'T1'])
  expect(file[1]?.cells[3]).toBe('P2')
})

it('counts at the end only the permits whose tree was not written', async () => {
  const server = twoServer({ refuses: (type, row) => type === 'tree' && row === 2 })
  const rows = Array.from({ length: 450 }, (_, i) => [
    ...[`T${String(i)}`, 'North', 1, `P${String(i)}`, UNTIL],
  ])
  const session = await twoSession(server, [TOP, ...rows])
  await session.write()
  expect(session.state()).toMatchObject({
    ...{ phase: 'done', then: { compared: { waiting: 1 }, written: { written: 449 } } },
  })
})

describe('of a first record that is only asked for (decision 0034 §7)', () => {
  /** What the file says of the trees waits for a yes: a part writes none of it. */
  const asking = (server: TwoServer): TwoServer => {
    const { client } = server
    const compare: typeof client.compare = async (...asked) => {
      const answer = await client.compare(...asked)
      if (!answer.ok || asked[1] !== 'tree') return answer
      const rows = answer.data.rows.map((row) =>
        row.is !== 'differs'
          ? row
          : { ...row, cells: row.cells.map((cell) => ({ ...cell, approval: 'replace' as const })) },
      )
      return { ok: true, data: { rows } }
    }
    const writeChunk: typeof client.writeChunk = async (...sent) => {
      const answer = await client.writeChunk(...sent)
      return answer.ok && answer.data.run.type === 'tree'
        ? { ok: true, data: { ...answer.data, written: [], unchanged: [], proposed: 1 } }
        : answer
    }
    return { ...server, client: { ...client, compare, writeChunk } }
  }
  it('the second is written: the first is there all the same', async () => {
    const server = twoServer()
    tree(server, 't1', 'T1')
    const session = await twoSession(asking(server), [TOP, ['T1', 'North', 2, 'P1', UNTIL]])
    expect(session.state().compared).toMatchObject({ toWrite: 0, toAsk: 1 })
    await session.write()
    expect(session.state()).toMatchObject({
      ...{ phase: 'done', written: { onlyAsked: 1, proposed: 1 } },
      then: { written: { written: 1 } },
    })
    expect(server.links()).toEqual({ P1: 'T1' })
  })
})
