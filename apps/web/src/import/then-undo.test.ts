import { describe, expect, it } from 'vitest'
import { THEN, TOP, twoServer, twoSession, UNTIL, type TwoServer } from './test-then.ts'

// The undoing of an upload that wrote two records of a row (decision 0034 §6): first what is linked, then what it is
// linked to, from one button.

const FILE = [TOP, ['T1', 'North', 2, 'P1', UNTIL], ['T2', 'South', 3, 'P2', UNTIL]] as const
const typesIn = (server: TwoServer): readonly string[] =>
  [...server.all.values()].map(({ type }) => type).toSorted()

describe('an upload with second records is undone', () => {
  it('as a whole, what is linked before what it is linked to', async () => {
    const server = twoServer()
    const session = await twoSession(server, FILE)
    await session.write()
    expect(typesIn(server)).toEqual(['permit', 'permit', 'tree', 'tree'])
    await session.askUndo()
    expect(session.state()).toMatchObject({ undo: { changedSince: 0 } })
    await session.undo()
    expect(server.undone).toEqual(['permit', 'tree'])
    expect(server.all.size).toBe(0)
    expect(session.state()).toMatchObject({
      ...{ phase: 'undone', run: { status: 'undone' }, undo: { skipped: [] } },
      then: { run: { status: 'undone' } },
    })
  })

  it('also where only second ones were written', async () => {
    const server = twoServer()
    server.plant('tree', 'a', { tree: 'T1', owner: 'owner-1', height: 2 })
    const session = await twoSession(server, [TOP, ['T1', 'North', 2, 'P1', UNTIL]])
    await session.write()
    expect(session.state().run).toBeNull()
    await session.askUndo()
    await session.undo()
    expect([session.state().phase, typesIn(server)]).toEqual(['undone', ['tree']])
  })

  it('leaves what was changed since, with what it is linked to, and counts both', async () => {
    const server = twoServer()
    const session = await twoSession(server, FILE)
    await session.write()
    const one = [...server.all.values()].find(({ data }) => data.permit === 'P1')
    if (one !== undefined) one.version += 1
    await session.askUndo()
    expect(session.state().undo?.changedSince).toBe(1)
    await session.undo()
    expect(server.links()).toEqual({ P1: 'T1' })
    expect(session.state().undo?.skipped).toHaveLength(2)
  })

  it.each(['permit', 'tree'])('not at all with a no to a %s', async (closed) => {
    const server = twoServer({
      trouble: (what, type) => (what === 'check' && type === closed ? 'forbidden' : null),
    })
    const session = await twoSession(server, FILE)
    await session.write()
    await session.askUndo()
    await session.undo()
    expect(session.state()).toMatchObject({ phase: 'done', reason: 'undo_refused', undo: null })
    expect(server.undone).toEqual([])
  })

  it.each(['permit', 'tree'])('goes on from the same button after it broke at a %s', async (at) => {
    let isBroken = true
    const server = twoServer({
      trouble: (what, type) =>
        what === 'undo' && type === at && isBroken ? 'internal_error' : null,
    })
    const session = await twoSession(server, FILE)
    await session.write()
    await session.askUndo()
    await session.undo()
    expect(session.state()).toMatchObject({ phase: 'done', reason: 'internal_error' })
    // Nothing of the trees goes before all of the permits are gone.
    expect(server.undone).toEqual(at === 'permit' ? [] : ['permit'])
    isBroken = false
    await session.askUndo()
    await session.undo()
    expect([session.state().phase, server.all.size]).toEqual(['undone', 0])
    expect(server.undone).toEqual(['permit', 'tree'])
  })

  it('goes on with the other one when the first was undone meanwhile, or its last answer was lost', async () => {
    const server = twoServer()
    const session = await twoSession(server, FILE)
    await session.write()
    const run = session.state().then?.run
    if (run == null) throw new Error('no second upload')
    await server.client.undoPart('p', run.id, { person: 'me', part: run.lastPart ?? 0 })
    expect(typesIn(server)).toEqual(['tree', 'tree'])
    await session.askUndo()
    expect(session.state()).toMatchObject({
      ...{ phase: 'done', reason: null, undo: { changedSince: 0 } },
      then: { run: { status: 'undone' } },
    })
    await session.undo()
    expect([session.state().phase, server.all.size]).toEqual(['undone', 0])
  })

  it('is undone when both were meanwhile: nothing is left to ask about', async () => {
    const server = twoServer()
    const session = await twoSession(server, FILE)
    await session.write()
    const { run, then } = session.state()
    for (const one of [then?.run, run])
      if (one != null)
        await server.client.undoPart('p', one.id, { person: 'me', part: one.lastPart ?? 0 })
    await session.askUndo()
    expect(session.state()).toMatchObject({ phase: 'undone', reason: null })
  })

  it('half written as well', async () => {
    const server = twoServer({
      trouble: (what, type) => (what === 'open' && type === THEN.type ? 'internal_error' : null),
    })
    const session = await twoSession(server, FILE)
    await session.write()
    expect(session.state()).toMatchObject({ phase: 'interrupted', then: { run: null } })
    await session.askUndo()
    await session.undo()
    expect([session.state().phase, server.all.size]).toEqual(['undone', 0])
  })
})
