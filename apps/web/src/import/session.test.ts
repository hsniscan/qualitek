import { describe, expect, it, vi } from 'vitest'
import type { ImportRunView } from '../api/imports-schema.ts'
import {
  bookOf,
  FILE,
  fakeServer,
  HEADINGS,
  sessionOf,
  trees,
  workHere,
  type Trouble,
} from './test-import.ts'
import { WAITS_MS } from './repeat.ts'

/** What the trees are, without the ids that are made anew each time. */
const treesOf = (server: ReturnType<typeof fakeServer>): readonly unknown[] =>
  [...server.trees.values()]
    .map(({ data }) => data)
    .toSorted((a, b) => String(a.tree).localeCompare(String(b.tree)))
/** The trouble comes once, at the given part. */
const once = (what: string, part: number, trouble: Trouble) => {
  let isOver = false
  return (asked: string, at: number): Trouble | null => {
    if (isOver || asked !== what || at !== part) return null
    isOver = true
    return trouble
  }
}

describe('an upload from the file to the last part', () => {
  it('writes 5,000 rows in parts, and the numbers agree (X3); the same file again writes nothing (X15)', async () => {
    const server = fakeServer()
    const { session, waits, toCompared } = sessionOf([HEADINGS, ...trees(5000)], server)
    await toCompared()
    expect(session.state()).toMatchObject({
      ...{ phase: 'compared', compared: { toWrite: 5000, left: 0 } },
    })
    await session.write()
    expect(session.state()).toMatchObject({
      phase: 'done',
      run: { opened: 5000, changed: 0, planned: 5000, lastPart: 13 },
      written: { written: 5000 },
    })
    expect(server.trees.size).toBe(5000)
    expect(waits).toEqual(Array.from({ length: 12 }, () => 100))

    const again = sessionOf([HEADINGS, ...trees(5000)], server)
    await again.toCompared()
    expect(again.session.state().compared?.groups.same.count).toBe(5000)
    const before = server.asked.length
    await again.session.write()
    expect(again.session.state().phase).toBe('compared')
    expect(server.asked).toHaveLength(before)
  }, 20_000)

  it('writes only what is ticked, with the version that was compared (X18)', async () => {
    const server = fakeServer()
    const data = { forest: 'forest-1', planted: '2026-03-01', height: 9, kind: 'oak' }
    server.plant('a', { ...data, tree: 'T1' })
    server.plant('b', { ...data, tree: 'T2' })
    const { session, toCompared } = sessionOf([HEADINGS, ...trees(3)], server)
    await toCompared()
    expect(session.state().compared?.changes).toEqual([
      { group: 'differs', path: 'height', count: 2, empty: 0, ticked: 2 },
    ])
    const [first] = await session.list('differs', 0, 10)
    await session.tick({ index: first?.index ?? -1, path: 'height' }, false)
    server.change('b', { height: 7 })
    await session.write()
    expect(session.state().written).toMatchObject({
      written: 1,
      refused: [{ id: 'b', row: 3, code: 'version_conflict' }],
    })
    expect(server.trees.get('a')?.data.height).toBe(9)
    expect(server.trees.get('b')?.data.height).toBe(7)
  })

  it('halves what is too large, the comparison and the parts, under the same number', async () => {
    const server = fakeServer({ most: 150 })
    const { session, toCompared } = sessionOf([HEADINGS, ...trees(500)], server)
    await toCompared()
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(server.trees.size).toBe(500)
    expect(server.parts).toHaveLength(5)
  })

  it('opens another upload when the id is taken, and only then', async () => {
    const server = fakeServer({ trouble: once('open', 0, 'run_taken') })
    const { session, toCompared } = sessionOf([HEADINGS, ...trees(2)], server)
    await toCompared()
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(server.asked.filter((one) => one === 'open')).toHaveLength(2)
  })
})

describe('a break', () => {
  it('sends the very same bytes again when an answer is lost, and nothing is written twice', async () => {
    const server = fakeServer({ trouble: once('chunk', 2, 'lost') })
    const { session, waits, toCompared } = sessionOf([HEADINGS, ...trees(900)], server)
    await toCompared()
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(server.trees.size).toBe(900)
    expect(server.texts).toHaveLength(4)
    expect(server.texts[2]).toBe(server.texts[1])
    expect(waits).toContain(WAITS_MS[0])
  })

  it.each(['lost', 'cut', 'service_busy', 'rate_limited'] as const)(
    'after four waits is told as half done, and going on ends as if there had been none (X5): %s',
    async (trouble) => {
      const whole = fakeServer()
      const other = sessionOf([HEADINGS, ...trees(900)], whole)
      await other.toCompared()
      await other.session.write()
      for (const at of [1, 2, 3]) {
        let isBroken = true
        const server = fakeServer({
          trouble: (what, part) => (isBroken && what === 'chunk' && part === at ? trouble : null),
        })
        const { session, waits, toCompared } = sessionOf([HEADINGS, ...trees(900)], server)
        await toCompared()
        await session.write()
        expect(session.state().phase).toBe('interrupted')
        expect(waits.filter((ms) => ms !== 100)).toEqual([...WAITS_MS])
        isBroken = false
        await session.resume()
        // The last part was written, and only its answer was lost.
        if (session.state().phase === 'compared') await session.write()
        expect(session.state()).toMatchObject({ phase: 'done', reason: null })
        expect(server.run()).toMatchObject({ status: 'done', opened: 900 })
        expect(treesOf(server)).toEqual(treesOf(whole))
      }
    },
    20_000,
  )

  it('tells which rows were not taken, also when the answer to the last part was lost', async () => {
    let isBroken = true
    const server = fakeServer({
      trouble: (what) => (isBroken && what === 'chunk' ? 'lost' : null),
    })
    const { session, toCompared } = sessionOf([HEADINGS, ...trees(3)], server)
    differing(2, server)
    await toCompared()
    server.change('t2', { height: 7 })
    await session.write()
    expect(session.state()).toMatchObject({ phase: 'interrupted', run: { status: 'writing' } })
    // Not even now.
    await session.resume()
    expect(session.state()).toMatchObject({ phase: 'interrupted', reason: 'network_error' })
    isBroken = false
    await session.resume()
    expect(session.state()).toMatchObject({
      ...{ phase: 'done', reason: null, progress: null, run: { status: 'done', refused: 1 } },
      written: { written: 2, refused: [{ id: 't2', row: 3, code: 'version_conflict' }] },
    })
    expect(server.parts).toHaveLength(1)
  })

  it.each([
    ['undone', 'stopped'],
    ['stopped', 'stopped'],
    ['done', 'done'],
  ] as const)('does not say that it is done when it is not: %s', async (status, phase) => {
    const server = fakeServer({ trouble: once('chunk', 2, 'internal_error') })
    const { session, toCompared } = sessionOf([HEADINGS, ...trees(500)], server)
    await toCompared()
    await session.write()
    // Another tab went on with it, or took it back.
    const run = { ...(server.run() as ImportRunView), status, canResume: false }
    vi.spyOn(server.client, 'run').mockResolvedValue({ ok: true, data: run })
    await session.resume()
    expect(session.state()).toMatchObject({ phase, run: { status } })
  })

  it('does not say that it is done when a part comes back from an upload that was undone since', async () => {
    const server = fakeServer()
    const { session, toCompared } = sessionOf([HEADINGS, ...trees(2)], server)
    await toCompared()
    const write = server.client.writeChunk.bind(server.client)
    vi.spyOn(server.client, 'writeChunk').mockImplementation(async (...all) => {
      const answer = await write(...all)
      if (!answer.ok) return answer
      const run = { ...answer.data.run, status: 'undone' as const, canResume: false }
      return { ok: true, data: { ...answer.data, run } }
    })
    await session.write()
    expect(session.state()).toMatchObject({ phase: 'stopped', reason: 'not_resumable' })
  })

  it('goes on in another tab with the same file only; what others changed meanwhile is not ticked', async () => {
    let isBroken = true
    const server = fakeServer({
      trouble: (what, part) => (isBroken && what === 'chunk' && part === 2 ? 'cut' : null),
    })
    const first = sessionOf([HEADINGS, ...trees(500)], server)
    await first.toCompared()
    await first.session.write()
    first.session.close()
    isBroken = false
    const [touched = ''] = [...server.trees.keys()]
    server.change(touched, { height: 99 })

    const run = server.run() as ImportRunView
    const wrong = sessionOf([HEADINGS, ...trees(500)], server, {
      resume: { ...run, fileHash: 'another' },
    })
    await wrong.session.chooseFile(FILE)
    expect(wrong.session.state()).toMatchObject({ phase: 'refused', reason: 'other_file' })

    const next = sessionOf([HEADINGS, ...trees(500)], server, { resume: run })
    await next.toCompared()
    expect(next.session.state().compared?.groups).toMatchObject({
      ...{
        new: { count: 100, ticked: 100 },
        differs: { count: 1, ticked: 0 },
        same: { count: 399 },
      },
    })
    await next.session.write()
    expect(next.session.state()).toMatchObject({ phase: 'done', run: { opened: 500, changed: 0 } })
    expect(server.trees.get(touched)?.data.height).toBe(99)
    expect(server.asked.filter((one) => one === 'open')).toHaveLength(1)
  })

  it('ends with an empty part when no row is left', async () => {
    const server = fakeServer({ trouble: once('chunk', 2, 'internal_error') })
    const { session, toCompared } = sessionOf([HEADINGS, ...trees(500)], server)
    await toCompared()
    await session.write()
    expect(session.state()).toMatchObject({ phase: 'interrupted', reason: 'internal_error' })
    await session.resume()
    await session.tick({ group: 'new' }, false)
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(JSON.parse(server.texts.at(-1) ?? '')).toMatchObject({ rows: [], last: true })
  })

  it('compares again when another tab wrote the part, and sends no row a second time', async () => {
    const server = fakeServer()
    const one = sessionOf([HEADINGS, ...trees(900)], server)
    await one.toCompared()
    // The first part comes from the other tab, with other ids in it.
    const write = server.client.writeChunk.bind(server.client)
    const spy = vi.spyOn(server.client, 'writeChunk').mockImplementationOnce(async (...all) => {
      await write(
        all[0],
        all[1],
        all[2],
        all[3].replaceAll(/"id":"[\da-f]{4}(?=[\da-f]{4}-)/gu, '"id":"beef'),
      )
      return write(...all)
    })
    await one.session.write()
    spy.mockRestore()
    expect(one.session.state()).toMatchObject({ phase: 'compared', reason: 'chunk_taken' })
    expect(one.session.state().compared?.groups).toMatchObject({
      ...{ new: { count: 500 }, same: { count: 400 } },
    })
    await one.session.write()
    expect(one.session.state().phase).toBe('done')
    expect(server.trees.size).toBe(900)
  })

  it.each([
    'party_changed',
    'definition_changed',
    'not_resumable',
    'forbidden',
    'invalid_request',
  ] as const)('stops with the reason, and is left so: %s', async (code) => {
    const server = fakeServer({ trouble: once('chunk', 2, code) })
    const { session, toCompared } = sessionOf([HEADINGS, ...trees(500)], server)
    await toCompared()
    await session.write()
    expect(session.state()).toMatchObject({ phase: 'stopped', reason: code })
    expect(server.texts).toHaveLength(2)
    await session.leave()
    expect(session.state()).toMatchObject({ phase: 'left', run: { status: 'stopped' } })
  })

  it('compares again when an id was taken, and writes what is left with new ones', async () => {
    const server = fakeServer({ trouble: once('chunk', 2, 'id_taken') })
    const { session, toCompared } = sessionOf([HEADINGS, ...trees(900)], server)
    await toCompared()
    await session.write()
    expect(session.state()).toMatchObject({
      ...{ phase: 'compared', reason: 'id_taken' },
      compared: { groups: { new: { count: 500 }, same: { count: 400 } } },
    })
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(server.trees.size).toBe(900)
    const [refused = '', again = ''] = server.texts.slice(1, 3)
    const ids = (text: string): readonly string[] =>
      (JSON.parse(text) as { rows: { id: string }[] }).rows.map(({ id }) => id)
    expect(ids(again)).toHaveLength(400)
    expect(ids(again).filter((id) => ids(refused).includes(id))).toEqual([])
  })

  it('compares again when the taken ids are those of its own part, and never by itself', async () => {
    const own = fakeServer()
    const one = sessionOf([HEADINGS, ...trees(500)], own)
    await one.toCompared()
    const write = own.client.writeChunk.bind(own.client)
    const refusal = { code: 'id_taken', fields: [], retryAfterSeconds: null } as const
    vi.spyOn(own.client, 'writeChunk').mockImplementationOnce(async (...all) => {
      await write(...all)
      return { ok: false, error: refusal }
    })
    await one.session.write()
    expect(one.session.state()).toMatchObject({
      ...{ phase: 'compared', reason: 'id_taken' },
      compared: { groups: { new: { count: 100 }, same: { count: 400 } } },
    })
    await one.session.write()
    expect(own.trees.size).toBe(500)

    const never = fakeServer({ trouble: (what) => (what === 'chunk' ? 'id_taken' : null) })
    const other = sessionOf([HEADINGS, ...trees(2)], never)
    await other.toCompared()
    await other.session.write()
    expect(other.session.state()).toMatchObject({ phase: 'compared', reason: 'id_taken' })
    expect(never.texts).toHaveLength(1)
  })

  it('is made by the person after the part that is under way; a comparison ends at once', async () => {
    const server = fakeServer()
    const { session, toCompared } = sessionOf([HEADINGS, ...trees(900)], server)
    const end = session.subscribe(() => {
      const { phase, progress } = session.state()
      if (phase === 'comparing' && progress?.done === 400) session.cancel()
    })
    await toCompared()
    expect(session.state()).toMatchObject({ phase: 'questions', reason: null })
    end()
    await session.compare()
    session.subscribe(() => {
      if (session.state().progress?.done === 400) session.cancel()
    })
    await session.write()
    expect(session.state()).toMatchObject({ phase: 'interrupted', reason: 'paused' })
    expect(server.trees.size).toBe(400)
  })
})

/** Trees that are there with another height, and the file that says something else of each. */
const differing = (count: number, server: ReturnType<typeof fakeServer>): void => {
  for (let i = 1; i <= count; i += 1) {
    const data = { forest: 'forest-1', planted: '2026-03-01', height: 900, kind: 'oak' }
    server.plant(`t${String(i)}`, { ...data, tree: `T${String(i)}` })
  }
}

describe('what the person ticked', () => {
  it.each(['break', 'stop'])(
    'stands when the same window goes on, but not where the answer is another one: %s',
    async (how) => {
      let isBroken = how === 'break'
      const server = fakeServer({
        trouble: (what, part) => (isBroken && what === 'chunk' && part === 2 ? 'cut' : null),
      })
      differing(450, server)
      server.change('t450', { height: 901 })
      const { session, toCompared } = sessionOf([HEADINGS, ...trees(452)], server)
      await toCompared()
      const height = (row: number): { index: number; path: string } => ({
        ...{ index: row - 1, path: 'height' },
      })
      expect(session.state().compared?.ticksLost).toBe(false)
      await session.tick(height(1), false)
      await session.tick(height(449), false)
      // Changed by somebody before: ticked by itself.
      await session.tick(height(450), true)
      await session.tick({ index: 451 }, false)
      if (how === 'stop')
        session.subscribe(() => {
          if (session.state().phase === 'writing' && server.parts.length === 1) session.cancel()
        })
      await session.write()
      expect(session.state().phase).toBe('interrupted')
      isBroken = false
      // Of the rows that are left one is changed by somebody else, and one of those that were written.
      const other = { forest: 'forest-1', planted: '2026-03-01', height: 77, kind: 'oak' }
      server.plant('t448', { ...other, tree: 'T448' })
      server.change('t2', { height: 78 })
      await session.resume()
      const lines = [
        ...(await session.lines('changed', 0, 100)),
        ...(await session.lines('since', 0, 100)),
      ]
      const ticks = Object.fromEntries(lines.map(({ row, isTicked }) => [row - 1, isTicked]))
      expect(ticks).toMatchObject({ 1: false, 2: false, 447: true, 448: false, 449: false })
      expect(ticks[450]).toBe(true)
      expect(session.state().compared?.groups.new).toMatchObject({ count: 2, ticked: 1 })
      await session.write()
      expect(session.state().phase).toBe('done')
      const heightOf = (id: string): unknown => server.trees.get(id)?.data.height
      expect(['t1', 't2', 't448', 't449'].map(heightOf)).toEqual([900, 78, 77, 900])
      expect(heightOf('t450')).toBe(449 / 4)
      expect([...server.trees.values()].some(({ data }) => data.tree === 'T452')).toBe(false)
    },
    20_000,
  )

  it('stands when they go back and compare again, also when a comparison was ended between', async () => {
    const server = fakeServer()
    differing(500, server)
    const { session, toCompared } = sessionOf([HEADINGS, ...trees(500)], server)
    await toCompared()
    await session.tick({ group: 'differs' }, false)
    await session.tick({ index: 499, path: 'height' }, true)
    await session.toQuestions()
    const end = session.subscribe(() => {
      if (session.state().progress?.done === 400) session.cancel()
    })
    await session.acceptMarked()
    await session.compare()
    expect(session.state().phase).toBe('questions')
    end()
    await session.compare()
    expect(session.state().compared?.groups.differs).toMatchObject({ count: 500, ticked: 1 })
  })

  /** Three trees with a keeper; of the last two rows the text fits several, as long as `isOpen`. */
  const threeKept = (
    isOpen: () => boolean = () => true,
  ): ReturnType<typeof sessionOf> & { readonly server: ReturnType<typeof fakeServer> } => {
    const server = fakeServer({
      several: (path, _, row) => (path === 'keepers[0]' && row > 2 && isOpen() ? ['k1', 'k2'] : []),
    })
    for (const n of [1, 2, 3])
      server.plant(`t${String(n)}`, {
        ...{ forest: 'forest-1', tree: `T${String(n)}`, height: 1, kind: 'oak' },
        'keepers[0]': 'old',
      })
    const rows = [1, 2, 3].map((n) => ['F-1', `T${String(n)}`, null, 1, 'Oak', 'Ann'])
    return { server, ...sessionOf([[...HEADINGS, 'Keeper 1'], ...rows], server) }
  }
  const keepers = ({ trees: all }: ReturnType<typeof fakeServer>): readonly unknown[] =>
    [...all.values()].map(({ data }) => data['keepers[0]'])

  it.each([false, true])(
    'holds for a whole column, also for cells that are answered later; went back: %s',
    async (isBack) => {
      const { server, session, toCompared } = threeKept()
      await toCompared()
      await session.tick({ group: 'differs', path: 'keepers[0]' }, false)
      if (isBack) {
        await session.toQuestions()
        await session.compare()
      }
      await session.choose(session.state().compared?.many[0]?.key ?? '', 'k1')
      expect(session.state().compared).toMatchObject({
        ...{ toWrite: 0, changes: [{ path: 'keepers[0]', count: 3, ticked: 0 }] },
      })
      // One of them all the same.
      await session.tick({ index: 1, path: 'keepers[0]' }, true)
      await session.write()
      expect(keepers(server)).toEqual(['old', 'k1', 'old'])
    },
  )

  it.each([false, true])(
    'of a column holds for a cell that could not be written before, which is ticked else: %s',
    async (isUnticked) => {
      let isOpen = true
      const { server, session, toCompared } = threeKept(() => isOpen)
      await toCompared()
      if (isUnticked) await session.tick({ group: 'differs', path: 'keepers[0]' }, false)
      isOpen = false
      await session.toQuestions()
      await session.compare()
      expect(session.state().compared?.changes).toMatchObject([
        { path: 'keepers[0]', count: 3, ticked: isUnticked ? 0 : 3 },
      ])
      await session.write()
      const now = isUnticked ? 'old' : 'keeper-1'
      expect(keepers(server)).toEqual([now, now, now])
    },
  )

  it('of a column holds when an upload is ended and goes on', async () => {
    let isOpen = true
    const server = fakeServer({
      several: (path, _, row) =>
        path === 'keepers[0]' && row === 402 && isOpen ? ['k1', 'k2'] : [],
    })
    const at = Array.from({ length: 401 }, (_, i) => i + 1)
    for (const n of at)
      server.plant(`t${String(n)}`, {
        ...{ forest: 'forest-1', tree: `T${String(n)}`, height: 1, kind: 'oak' },
        'keepers[0]': 'old',
      })
    const rows = at.map((n) => ['F-1', `T${String(n)}`, null, 2, 'Oak', 'Ann'])
    const { session, toCompared } = sessionOf([[...HEADINGS, 'Keeper 1'], ...rows], server)
    await toCompared()
    await session.tick({ group: 'differs', path: 'keepers[0]' }, false)
    const end = session.subscribe(() => {
      if (session.state().phase === 'writing' && server.parts.length === 1) session.cancel()
    })
    await session.write()
    end()
    isOpen = false
    await session.resume()
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(server.trees.get('t401')?.data).toMatchObject({ height: 2, 'keepers[0]': 'old' })
  })

  it('stands in the rows that were being asked about when a comparison was ended', async () => {
    const { server, session, toCompared } = threeKept()
    await toCompared()
    server.change('t2', { height: 5 })
    server.change('t3', { height: 5 })
    await session.toQuestions()
    await session.compare()
    await session.tick({ group: 'differs', path: 'height' }, true)
    for (const index of [0, 1, 2]) await session.tick({ index, path: 'height' }, index !== 1)
    const end = session.subscribe(() => {
      if (session.state().phase === 'comparing') session.cancel()
    })
    await session.choose(session.state().compared?.many[0]?.key ?? '', 'k1')
    end()
    expect(session.state().phase).toBe('questions')
    // Of what is another one by now the person has said nothing.
    server.change('t3', { height: 6 })
    await session.compare()
    const lines = [
      ...(await session.lines('changed', 0, 10)),
      ...(await session.lines('since', 0, 10)),
    ].filter(({ cell }) => cell.path === 'height')
    expect(lines.map(({ index, isTicked }) => [index, isTicked])).toEqual([
      [1, false],
      [2, false],
    ])
  })

  it('is not known when the file is chosen anew: what differs comes unticked, and it is said', async () => {
    const server = fakeServer({ trouble: once('chunk', 2, 'internal_error') })
    differing(450, server)
    const first = sessionOf([HEADINGS, ...trees(451)], server)
    await first.toCompared()
    await first.session.write()
    const next = sessionOf([HEADINGS, ...trees(451)], server, {
      resume: server.run() as ImportRunView,
    })
    await next.toCompared()
    expect(next.session.state().compared).toMatchObject({
      ...{ ticksLost: true, toWrite: 1 },
      groups: { new: { count: 1, ticked: 1 }, differs: { count: 50, ticked: 0 } },
    })
    await next.session.tick({ group: 'differs' }, true)
    expect(next.session.state().compared?.toWrite).toBe(51)
    // From now on it is known what is ticked.
    await next.session.toQuestions()
    await next.session.compare()
    expect(next.session.state().compared).toMatchObject({ ticksLost: false, toWrite: 51 })
  })
})

describe('a text that fits several records', () => {
  const OWNED = [...HEADINGS, 'Keeper 1', 'Owner']
  const owned = (n: number, keeper: string, owner: string | null): (typeof HEADINGS)[number][] => [
    ...['F-1', `T${String(n)}`, null, 1, 'Oak', keeper, owner],
  ]
  const keeperOf = (server: ReturnType<typeof fakeServer>): readonly unknown[] =>
    [...server.trees.values()]
      .toSorted((a, b) => String(a.data.tree).localeCompare(String(b.data.tree)))
      .map(({ data }) => data['keepers[0]'])

  const twoKeepers = (path: string): readonly string[] =>
    path === 'keepers[0]' ? ['k1', 'k2'] : []
  const manyOf = (session: ReturnType<typeof sessionOf>['session']): readonly unknown[][] =>
    (session.state().compared?.many ?? []).map((one) => [
      ...[one.isUnsettled ? '?' : (one.company?.id ?? null), one.count, one.chosen],
    ])
  const keyIn = (session: ReturnType<typeof sessionOf>['session'], at: number): string =>
    session.state().compared?.many[at]?.key ?? ''

  it('is asked about once for each company, and the answer may be another one until it is written', async () => {
    const server = fakeServer({ several: twoKeepers })
    const { session, toCompared } = sessionOf(
      [
        OWNED,
        owned(1, 'Ann', 'North Co'),
        owned(2, 'Ann', 'South Co'),
        owned(3, 'ANN', 'south co'),
        // The server knows whose it is.
        owned(4, 'Ann', null),
      ],
      server,
    )
    await toCompared()
    expect(manyOf(session)).toEqual([
      ['owner-1', 2, null],
      ['owner-2', 2, null],
    ])
    expect(session.state().compared?.many[0]?.company?.text).toBe('North Co')
    await session.choose(keyIn(session, 0), 'k1')
    await session.choose(keyIn(session, 1), 'k1')
    expect(manyOf(session)).toEqual([
      ['owner-1', 2, 'k1'],
      ['owner-2', 2, 'k1'],
    ])
    await session.toQuestions()
    await session.acceptMarked()
    await session.compare()
    expect(manyOf(session).map(([, , chosen]) => chosen)).toEqual(['k1', 'k1'])
    await session.choose(keyIn(session, 1), 'k2')
    expect(session.state().compared?.left).toBe(0)
    await session.write()
    expect(keeperOf(server)).toEqual(['k1', 'k2', 'k2', 'k1'])
  })

  it('is asked about anew when the answer to whose the rows are becomes another one', async () => {
    const server = fakeServer({ several: twoKeepers, company: null })
    const rows = [1, 2].map((n) => owned(n, 'Ann', null).slice(0, 6))
    const { session, toCompared } = sessionOf([OWNED.slice(0, 6), ...rows], server)
    await toCompared()
    expect(session.state().compared).toMatchObject({ many: [], required: [{ path: 'owner' }] })
    await session.fillRequired('owner', 'North Co')
    expect(manyOf(session)).toEqual([[null, 2, null]])
    await session.choose(keyIn(session, 0), 'k1')
    await session.fillRequired('owner', 'South Co')
    expect(manyOf(session)).toEqual([[null, 2, null]])
    expect(session.state().compared).toMatchObject({ left: 0, red: 2 })
    await session.write()
    expect(keeperOf(server)).toEqual([undefined, undefined])
  })

  it('stands for the company it was chosen for only, whoever changes that of a record', async () => {
    const server = fakeServer({ several: twoKeepers })
    const tree = { forest: 'forest-1', height: 1, kind: 'oak' }
    server.plant('a', { ...tree, tree: 'T1', owner: 'owner-1' })
    server.plant('b', { ...tree, tree: 'T2', owner: 'owner-2' })
    const rows = [1, 2].map((n) => owned(n, 'Ann', null).slice(0, 6))
    const { session, toCompared } = sessionOf([OWNED.slice(0, 6), ...rows], server)
    await toCompared()
    // The file does not say whose they are: the server does.
    expect(manyOf(session)).toEqual([
      ['owner-1', 1, null],
      ['owner-2', 1, null],
    ])
    expect(session.state().compared?.many[0]?.company?.text).toBeNull()
    server.change('a', { owner: 'owner-2' })
    await session.choose(keyIn(session, 0), 'k1')
    expect(manyOf(session)).toEqual([[null, 2, null]])
    await session.choose(keyIn(session, 0), 'k2')
    await session.tick({ index: 0, path: 'keepers[0]' }, true)
    await session.write()
    expect(keeperOf(server)).toEqual(['k2', 'k2'])
  })

  it('cannot be answered where it is not known whose the rows are, or the file changes it', async () => {
    const server = fakeServer({ several: twoKeepers, company: null })
    const tree = { forest: 'forest-1', height: 1, kind: 'oak' }
    server.plant('a', { ...tree, tree: 'T1' })
    server.plant('b', { ...tree, tree: 'T2' })
    server.plant('c', { ...tree, tree: 'T3', owner: 'owner-1' })
    const { session, toCompared } = sessionOf(
      [
        OWNED,
        owned(1, 'Ann', null),
        owned(2, 'Ann', null),
        owned(3, 'Ann', 'South Co'),
        owned(4, 'Ann', 'North Co'),
      ],
      server,
    )
    await toCompared()
    expect(manyOf(session)).toEqual([
      ['?', 3, null],
      ['owner-1', 1, null],
    ])
    await session.choose(keyIn(session, 0), 'k1')
    expect(manyOf(session)[0]).toEqual(['?', 3, null])
    expect(session.state().compared).toMatchObject({ left: 3, red: 1 })
    expect((await session.leftCells(0, 1))[0]).toMatchObject({ row: 2, code: 'many' })
    await session.write()
    expect(keeperOf(server)).toEqual([undefined, undefined, undefined, undefined])
  })

  it('waits for the company where that is one of several itself, and follows it', async () => {
    const server = fakeServer({
      several: (path, text) =>
        path === 'owner' && text === 'Co' ? ['owner-1', 'owner-2'] : twoKeepers(path),
      company: null,
    })
    const { session, toCompared } = sessionOf([OWNED, owned(1, 'Ann', 'Co')], server)
    await toCompared()
    const keyOf = (path: string): string =>
      session.state().compared?.many.find((one) => one.path === path)?.key ?? ''
    expect(manyOf(session)).toEqual([
      ['?', 1, null],
      [null, 1, null],
    ])
    await session.choose(keyOf('owner'), 'owner-1')
    await session.choose(keyOf('keepers[0]'), 'k1')
    expect(session.state().compared?.left).toBe(0)
    await session.choose(keyOf('owner'), 'owner-2')
    expect(
      session
        .state()
        .compared?.many.map(({ chosen }) => chosen)
        .toSorted(),
    ).toEqual([null, 'owner-2'])
    await session.choose(keyOf('keepers[0]'), 'k2')
    // As before: what was chosen for the first company is applied to its rows again.
    await session.choose(keyOf('owner'), 'owner-1')
    expect(session.state().compared?.left).toBe(0)
    await session.write()
    expect(keeperOf(server)).toEqual(['k1'])
  })

  it('is asked about once for each list of records, and names no company where there is one only', async () => {
    const server = fakeServer({
      several: (path, _, row) =>
        path !== 'keepers[0]' ? [] : row === 2 ? ['a1', 'a2'] : ['b1', 'b2'],
    })
    const { session, toCompared } = sessionOf(
      [OWNED, owned(1, 'Ann', 'North Co'), owned(2, 'Ann', 'North Co')],
      server,
    )
    await toCompared()
    const [first, second] = session.state().compared?.many ?? []
    expect([first, second]).toMatchObject([
      { ids: ['a1', 'a2'], company: null },
      { ids: ['b1', 'b2'], company: null },
    ])
    await session.choose(second?.key ?? '', 'b1')
    await session.choose(first?.key ?? '', 'a2')
    await session.write()
    expect(keeperOf(server)).toEqual(['a2', 'b1'])
  })
})

describe('undoing', () => {
  it('asks first, says how many stay, and undoes the last part first, also after a break', async () => {
    let isBroken = true
    const server = fakeServer({
      trouble: (what, part) => (isBroken && what === 'undo' && part === 2 ? 'cut' : null),
    })
    const { session, toCompared } = sessionOf([HEADINGS, ...trees(900)], server)
    await toCompared()
    await session.write()
    await session.undo()
    expect(session.state().phase).toBe('done')
    server.change([...server.trees.keys()][0] ?? '', { height: 99 })
    await session.askUndo()
    expect(session.state().undo).toEqual({ changedSince: 1, partiesLeft: 0, ok: true, skipped: [] })
    expect(server.trees.size).toBe(900)
    await session.undo()
    expect(session.state()).toMatchObject({ phase: 'done', reason: 'network_error' })
    isBroken = false
    await session.undo()
    expect(session.state()).toMatchObject({ phase: 'undone', run: { status: 'undone' } })
    expect(server.trees.size).toBe(1)
  })

  it.each(['answer', 'refusal'])('does not begin without the right: %s', async (how) => {
    const server = fakeServer({
      trouble: (what) => (how === 'refusal' && what === 'check' ? 'forbidden' : null),
    })
    const { session, toCompared } = sessionOf([HEADINGS, ...trees(2)], server)
    await toCompared()
    await session.write()
    if (how === 'answer')
      vi.spyOn(server.client, 'checkUndo').mockResolvedValue({
        ok: true,
        data: { ok: false, next: null, changedSince: 0 },
      })
    await session.askUndo()
    await session.undo()
    expect(session.state()).toMatchObject({ phase: 'done', reason: 'undo_refused' })
    expect(server.trees.size).toBe(2)
  })
})

it('a file that is being read can be left, and another one chosen', async () => {
  const server = fakeServer()
  const here = workHere(bookOf([HEADINGS, ...trees(1)]))
  let leave: (reason: Error) => void = () => undefined
  const slow = {
    openFile: () =>
      new Promise((_, fail) => {
        leave = fail
      }),
    close: () => {
      leave(new DOMException('closed', 'AbortError'))
    },
  } as unknown as typeof here
  const works = [slow, here]
  const { session } = sessionOf([], server, { connect: () => works.shift() ?? here })
  const first = session.chooseFile(FILE)
  session.cancel()
  await first
  expect(session.state()).toMatchObject({ phase: 'choose', reason: null, fileName: null })
  await session.chooseFile(FILE)
  expect(session.state().phase).toBe('mapping')
})
