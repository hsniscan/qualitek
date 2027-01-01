import { describe, expect, it } from 'vitest'
import type { ImportSession } from './session.ts'
import { FILE, OPENING, fakeServer, sessionOf } from './test-import.ts'

// Companies and cells with several numbers, from the file to the undoing (X15, X26, X27).

const ROWS = [
  ['Region', 'Forest', 'Grove', 'Tree no', 'Kind', 'Owner', 'Keeper 1'],
  ['R-1', 'F-1', 'G-1', 'T1', 'Oak', 'East Co', 'K-14 / K-27'],
  ['R-1', 'F-1', 'G-1', 'T2', 'Oak', 'East Co', 'K-14'],
]
type Server = ReturnType<typeof fakeServer>
const begin = (
  server: Server,
  rows = ROWS,
): {
  readonly session: ImportSession
  readonly start: () => Promise<void>
  readonly say: () => Promise<void>
} => {
  const { session } = sessionOf(rows, server, { setup: OPENING })
  const start = async (): Promise<void> => {
    await session.chooseFile(FILE)
    if (session.state().phase !== 'mapping') return
    await session.toQuestions()
    await session.compare()
  }
  const say = async (): Promise<void> => {
    const [one] = session.state().opens?.companies.shown ?? []
    await session.sayCompany(one?.id ?? '', { kind: 'subcontractor' })
  }
  return { session, start, say }
}
/** The answer of a request comes only once it is let go. */
function held(server: Server, name: 'openRun' | 'openCompany'): () => void {
  let release = (): void => undefined
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const send = server.client[name].bind(server.client) as (...all: unknown[]) => Promise<unknown>
  Object.assign(server.client, {
    [name]: async (...all: unknown[]) => {
      await gate
      return send(...all)
    },
  })
  return () => {
    release()
  }
}
const settled = async (): Promise<void> => {
  for (let i = 0; i < 50; i += 1) await Promise.resolve()
}

describe('a file of a company nobody has opened, with two keepers in a cell', () => {
  it('is uploaded in one go, is the same the second time, and is undone with its company', async () => {
    const server = fakeServer({ company: null })
    const { session, start, say } = begin(server)
    await start()
    expect(session.state()).toMatchObject({
      phase: 'opens',
      opens: {
        types: [],
        companies: { count: 1, canOpen: true },
        splits: [{ cells: 1, said: 'apart' }],
      },
    })
    expect(server.run()).toBeNull()
    await say()
    await session.continueOpens()
    expect(server.asked.filter((what) => what === 'company')).toHaveLength(1)
    expect(server.trees.size).toBe(0)
    expect(session.state()).toMatchObject({ phase: 'opens', opens: { companies: { count: 0 } } })
    await session.fillOpens('forest', 'survey', 'S')
    await session.continueOpens()
    expect(session.state()).toMatchObject({ phase: 'compared', compared: { left: 0 } })
    await session.write()
    expect(session.state().phase).toBe('done')
    const [company] = [...server.parties.values()]
    const keeperOf = (title: string): string | undefined =>
      [...server.things.values()].find((one) => one.type === 'keeper' && one.title === title)?.id
    expect(server.things.get(keeperOf('K-27') ?? '')?.data.firm).toBe(company?.id)
    expect([...server.trees.values()].find(({ data }) => data.tree === 'T1')?.data).toMatchObject({
      ...{ owner: company?.id, 'keepers[0]': keeperOf('K-14'), 'keepers[1]': keeperOf('K-27') },
    })

    const second = begin(server)
    await second.start()
    expect(second.session.state()).toMatchObject({
      phase: 'compared',
      compared: { toWrite: 0, left: 0, groups: { same: { count: 2 } } },
    })
    second.session.close()

    await session.askUndo()
    await session.undo()
    expect(session.state()).toMatchObject({ phase: 'undone', undo: { partiesLeft: 0 } })
    expect(server.things.size + server.trees.size).toBe(0)
    expect([...server.parties.values()]).toMatchObject([{ isClosed: true }])
  })

  it('closes the company again where the person gives up before anything is written', async () => {
    const server = fakeServer({ company: null })
    const { session, start, say } = begin(server)
    await start()
    await say()
    await session.continueOpens()
    expect([...server.parties.values()]).toMatchObject([{ isClosed: false }])
    session.close()
    await settled()
    expect(server.run()?.status).toBe('undone')
    expect([...server.parties.values()]).toMatchObject([{ isClosed: true }])

    // The next upload opens it again, under the id it had.
    const again = begin(server)
    await again.start()
    await again.say()
    await again.session.continueOpens()
    expect([...server.parties.values()]).toMatchObject([{ isClosed: false }])
    await again.session.fillOpens('forest', 'survey', 'S')
    await again.session.continueOpens()
    await again.session.write()
    expect(again.session.state().phase).toBe('done')
    expect(new Set([...server.trees.values()].map(({ data }) => data.owner))).toEqual(
      new Set(server.parties.keys()),
    )
  })

  const TWO = [
    ['Forest', 'Grove', 'Tree no', 'Kind', 'Owner'],
    ['F-1', 'G-1', 'T1', 'Oak', 'East Co'],
    ['F-1', 'G-1', 'T2', 'Oak', 'West Mill'],
  ]
  /** Both companies are opened, and the row of the second one is unticked. */
  const untick = async (server: Server): Promise<ImportSession> => {
    server.put('grove-1', 'grove', 'G-1', 'forest-1')
    const { session, start } = begin(server, TWO)
    await start()
    for (const { id } of session.state().opens?.companies.shown ?? [])
      await session.sayCompany(id, { kind: 'subcontractor' })
    await session.continueOpens()
    expect(session.state().phase).toBe('compared')
    await session.tick({ index: 1 }, false)
    return session
  }
  const openIn = ({ parties }: Server): readonly string[] =>
    [...parties.values()].flatMap(({ name, isClosed }) => (isClosed ? [] : [name]))

  it('leaves no company open that is only in rows that are not written', async () => {
    const server = fakeServer({ company: null })
    const session = await untick(server)
    expect(openIn(server)).toEqual(['East Co', 'West Mill'])
    await session.write()
    expect(session.state()).toMatchObject({ phase: 'done', isCompanyLeft: false })
    expect(openIn(server)).toEqual(['East Co'])
    const [east] = server.parties.keys()
    expect([...server.trees.values()].map(({ data }) => data.owner)).toEqual([east])
  })

  it('leaves none open whose column goes nowhere by now', async () => {
    const server = fakeServer()
    const session = await untick(server)
    await session.toQuestions()
    await session.setColumn(4, null)
    await session.toQuestions()
    await session.compare()
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(server.trees.size).toBeGreaterThan(0)
    expect(openIn(server)).toEqual([])
  })

  it('opens no second upload where every company is needed', async () => {
    const server = fakeServer({ company: null })
    const session = await untick(server)
    await session.tick({ index: 1 }, true)
    await session.write()
    expect(session.state().phase).toBe('done')
    expect(server.asked).not.toContain('undo')
    expect(server.asked.filter((what) => what === 'open')).toHaveLength(1)
  })

  it.each(['undo', 'company'])(
    'writes nothing while that fails at %s, and goes on from the same button',
    async (broken) => {
      let isBroken = false
      const server = fakeServer({
        company: null,
        trouble: (what) => (isBroken && what === broken ? 'internal_error' : null),
      })
      const session = await untick(server)
      isBroken = true
      await session.write()
      expect(session.state()).toMatchObject({
        ...{ phase: 'compared', reason: 'internal_error', isOpening: false },
      })
      expect(server.trees.size).toBe(0)
      isBroken = false
      await session.write()
      expect(session.state().phase).toBe('done')
      expect(openIn(server)).toEqual(['East Co'])
    },
  )

  it.each(['cut', 'lost', 'service_busy'] as const)(
    'undoes nothing that is written when a company needs no more rows after a break: %s',
    async (trouble) => {
      let isBroken = true
      const server = fakeServer({
        company: null,
        trouble: (what, part) => (isBroken && what === 'chunk' && part === 2 ? trouble : null),
      })
      server.put('grove-1', 'grove', 'G-1', 'forest-1')
      const rows = Array.from({ length: 900 }, (_, i) => [
        ...['F-1', 'G-1', `T${String(i)}`, 'Oak', i < 300 ? 'East Co' : 'West Mill'],
      ])
      const { session, start } = begin(server, [...TWO.slice(0, 1), ...rows])
      await start()
      for (const { id } of session.state().opens?.companies.shown ?? [])
        await session.sayCompany(id, { kind: 'subcontractor' })
      await session.continueOpens()
      await session.write()
      expect(session.state().phase).toBe('interrupted')
      const written = server.trees.size
      expect(written).toBeGreaterThan(300)
      isBroken = false
      await session.resume()
      await session.write()
      expect(session.state()).toMatchObject({ phase: 'done', reason: null })
      expect(server.asked).not.toContain('undo')
      expect(server.trees.size).toBe(900)
      expect(openIn(server)).toEqual(['East Co', 'West Mill'])
    },
  )

  it('opens nothing more once the window is closed while that is under way', async () => {
    const server = fakeServer({ company: null })
    const session = await untick(server)
    const release = held(server, 'openCompany')
    const going = session.write()
    await settled()
    await settled()
    expect(session.state().isOpening).toBe(true)
    session.close()
    release()
    await going
    await settled()
    expect(openIn(server)).toEqual([])
    expect(server.run()?.status).toBe('undone')
    expect(server.trees.size).toBe(0)
  })

  it.each(['openRun', 'openCompany'] as const)(
    'closes it as well where the window is closed while %s is under way, and not before',
    async (name) => {
      const server = fakeServer({ company: null })
      const release = held(server, name)
      const { session, start, say } = begin(server)
      await start()
      await say()
      const going = session.continueOpens()
      await settled()
      expect(session.state().isOpening).toBe(true)
      session.close()
      await settled()
      expect(server.asked).not.toContain('undo')
      release()
      await going
      await settled()
      expect(server.run()?.status).toBe('undone')
      expect([...server.parties.values()].filter(({ isClosed }) => !isClosed)).toEqual([])
      if (name === 'openRun') expect(server.asked).not.toContain('company')
    },
  )

  it('takes no answer while it opens them, and says until the first row that one is open', async () => {
    const server = fakeServer({ company: null })
    const release = held(server, 'openCompany')
    const { session, start, say } = begin(server)
    await start()
    await say()
    const going = session.continueOpens()
    await settled()
    const [one] = session.state().opens?.companies.shown ?? []
    await session.sayCompany(one?.id ?? '', { same: 'owner-1' })
    expect(session.state().opens?.companies.shown).toMatchObject([
      { said: { kind: 'subcontractor' } },
    ])
    release()
    await going
    expect(session.state()).toMatchObject({ isOpening: false, isCompanyLeft: true })
    await session.fillOpens('forest', 'survey', 'S')
    await session.continueOpens()
    expect(session.state().isCompanyLeft).toBe(true)
    await session.write()
    expect(session.state()).toMatchObject({ phase: 'done', isCompanyLeft: false })
    expect(server.parties.size).toBe(1)
    expect(new Set([...server.trees.values()].map(({ data }) => data.owner))).toEqual(
      new Set(server.parties.keys()),
    )
  })

  it('opens none for who has no right, and no upload', async () => {
    const server = fakeServer({ company: null, mayOpenCompanies: false })
    const { session, start } = begin(server)
    await start()
    expect(session.state().opens?.companies).toMatchObject({ count: 1, canOpen: false })
    await session.continueOpens()
    expect(server.run()).toBeNull()
  })

  it('stays on the page where the company is refused', async () => {
    let isCut = true
    const server = fakeServer({
      company: null,
      trouble: (what) => (what === 'company' && isCut ? 'limit_reached' : null),
    })
    const { session, start, say } = begin(server)
    await start()
    await say()
    await session.continueOpens()
    expect(session.state()).toMatchObject({ phase: 'opens', reason: 'limit_reached' })
    isCut = false
    await session.continueOpens()
    expect([...server.parties.values()]).toMatchObject([{ isClosed: false }])
    expect(server.asked.filter((what) => what === 'open')).toHaveLength(1)
  })

  it('takes a cell as one number once the person says so, and asks before it goes on', async () => {
    const server = fakeServer()
    const rows = ROWS.map((cells) => cells.filter((_, at) => at !== 5))
    const { session, start } = begin(server, rows)
    await start()
    const [split] = session.state().opens?.splits ?? []
    await session.saySplit(split?.id ?? '', 'whole')
    expect(session.state().phase).toBe('opens')
    const keepers = await session.openRows('keepers', 'all', 0, 10)
    expect(keepers.map(({ text, isSeveral }) => [text, isSeveral])).toEqual([
      ['K-14', false],
      ['K-14 / K-27', true],
    ])
    await session.saySplit(split?.id ?? '', 'apart')
    const apart = await session.openRows('keepers', 'all', 0, 10)
    expect(apart.map(({ text }) => text).toSorted()).toEqual(['K-14', 'K-27'])
    expect(session.state().phase).toBe('opens')
  })
})
