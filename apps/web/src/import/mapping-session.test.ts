import { describe, expect, it, vi } from 'vitest'
import type { ImportsClient } from '../api/imports-client.ts'
import type { SavedMapping } from '../api/imports-schema.ts'
import type * as Keeper from './mapping-keeper.ts'
import type { CellValue } from './read/contract.ts'
import { FILE, fakeServer, sessionOf, trees, type FakeServer } from './test-import.ts'

// The mapping from one upload to the next, over a server that keeps it (decision 0034 §6; X28).

type Cells = readonly CellValue[]
/** "Tall" is no name of the table: the person says once what it is. */
const HEAD: Cells = ['Forest', 'Tree no', 'Planted', 'Tall', 'Kind']
const HEIGHT = 3
const keptIn = (server: FakeServer): readonly SavedMapping[] => [...server.kept.values()]
const pathIn = (mapping: SavedMapping | undefined, name: string): string | null | undefined =>
  mapping?.document.columns.find((one) => one.name === name)?.path
/** Nobody in the page waits for a mapping to be kept: here it is known when that is done, however long it takes. */
const keeps = vi.hoisted((): Promise<unknown>[] => [])
vi.mock('./mapping-keeper.ts', async (load) => {
  const { createMappingKeeper } = await load<typeof Keeper>()
  const watched: typeof createMappingKeeper = (options) => {
    const own = createMappingKeeper(options)
    const keep: typeof own.keep = (...asked) => {
      const kept = own.keep(...asked)
      keeps.push(kept)
      return kept
    }
    return { ...own, keep }
  }
  return { createMappingKeeper: watched }
})
/** What goes on beside the comparison is done. */
const rest = async (): Promise<void> => {
  await Promise.all(keeps.splice(0))
}

/** The first upload, as far as the comparison. */
async function first(
  server: FakeServer,
  rows: readonly Cells[] = [HEAD, ...trees(3)],
  more: Parameters<typeof sessionOf>[2] = {},
): Promise<ReturnType<typeof sessionOf>> {
  const one = sessionOf(rows, server, more)
  await one.session.chooseFile(FILE)
  await one.session.setColumn(HEIGHT, 'height')
  await one.session.toQuestions()
  await one.session.compare()
  await rest()
  return one
}

describe('an upload whose file was here before', () => {
  it('keeps the mapping with the comparison, opens with it, and asks nothing the next time', async () => {
    const server = fakeServer()
    const { session } = await first(server)
    expect(session.state()).toMatchObject({ phase: 'compared', isMappingLost: false })
    const [kept] = keptIn(server)
    expect(kept).toMatchObject({ name: 'trees.xlsx', sheetName: 'Sheet 1', version: 1 })
    expect(pathIn(kept, 'Tall')).toBe('height')
    await session.write()
    expect(server.opening()?.mappingId).toBe(kept?.id)
    // Nothing has changed since the comparison: it is not sent once more.
    expect(keptIn(server)[0]?.version).toBe(1)

    const again = sessionOf([HEAD.toReversed(), ...trees(4).map((row) => row.toReversed())], server)
    const phases: string[] = []
    again.session.subscribe(() => phases.push(again.session.state().phase))
    await again.session.chooseFile(FILE)
    expect(again.session.state()).toMatchObject({
      phase: 'compared',
      mapping: { known: { kind: 'exact', name: 'trees.xlsx' } },
      compared: { groups: { new: { count: 1 }, same: { count: 3 } } },
    })
    expect(phases).not.toContain('mapping')
    expect(phases).not.toContain('questions')
    await rest()
    // Used again: the same one, and no second one.
    expect(keptIn(server)).toHaveLength(1)
    expect(keptIn(server)[0]?.id).toBe(kept?.id)
  })

  it('stops only at a question that was not answered before', async () => {
    const server = fakeServer()
    const days = (...all: readonly string[]): readonly Cells[] => [
      HEAD,
      ...all.map((day, at): Cells => ['F-1', `T${String(at + 1)}`, day, 1, 'Oak']),
    ]
    const one = sessionOf(days('03.04.2026', '05.06.2026'), server)
    await one.session.chooseFile(FILE)
    await one.session.setColumn(HEIGHT, 'height')
    await one.session.toQuestions()
    await one.session.answer(0, 'day')
    await one.session.compare()
    await rest()
    const same = sessionOf(days('04.04.2026', '05.06.2026', '07.08.2026'), server)
    await same.session.chooseFile(FILE)
    expect(same.session.state().phase).toBe('compared')
    const other = sessionOf(days('03.04.26', '05.06.2026'), server)
    await other.session.chooseFile(FILE)
    expect(other.session.state()).toMatchObject({
      phase: 'questions',
      questions: { isReady: false, before: [{ isKnown: false, last: 'day' }] },
    })
  })

  it('keeps which record a text means, which is chosen after the comparison', async () => {
    const several = (path: string): readonly string[] =>
      path === 'keepers[0]' ? ['keeper-2', 'keeper-3'] : []
    const server = fakeServer({ several })
    const rows = [[...HEAD, 'Keeper 1'], ...trees(3).map((row): Cells => [...row, 'Ann'])]
    const { session } = await first(server, rows)
    await session.choose(session.state().compared?.many[0]?.key ?? '', 'keeper-3')
    await session.write()
    expect(server.opening()?.mappingId).toBe(keptIn(server)[0]?.id)
    expect(keptIn(server)[0]?.document.values).toEqual([
      { path: 'keepers[0]', text: 'Ann', to: 'keeper-3', origin: 'person' },
    ])
    const next = sessionOf(
      [
        ...rows,
        ...trees(4)
          .slice(3)
          .map((row): Cells => [...row, 'Ann']),
      ],
      server,
    )
    await next.session.chooseFile(FILE)
    expect(next.session.state().compared).toMatchObject({
      ...{ many: [{ chosen: 'keeper-3', count: 4 }], toWrite: 1 },
    })
  })
})

describe('a mapping that somebody else has changed meanwhile', () => {
  it('keeps their change, where this person has said nothing else', async () => {
    const server = fakeServer()
    await first(server)
    const known = sessionOf([HEAD, ...trees(3)], server)
    await known.session.chooseFile(FILE)
    await rest()
    const [kept] = keptIn(server)
    if (kept === undefined) throw new Error('nothing kept')
    const theirs = {
      ...kept,
      version: 7,
      document: {
        ...kept.document,
        columns: kept.document.columns.map((one) =>
          one.name === 'Tall' ? { ...one, path: null } : one,
        ),
      },
    }
    // Read before their change, sent after it.
    const slow = sessionOf([HEAD, ...trees(4)], server, {
      client: readBefore(server.client, () => server.kept.set(kept.id, theirs)),
    })
    await slow.session.chooseFile(FILE)
    await rest()
    expect(slow.session.state()).toMatchObject({ phase: 'compared', isMappingLost: false })
    expect(keptIn(server)).toHaveLength(1)
    expect(keptIn(server)[0]?.version).toBeGreaterThanOrEqual(7)
    expect(pathIn(keptIn(server)[0], 'Tall')).toBeNull()
    // Nor when this person goes on with what they had.
    await slow.session.toQuestions()
    await slow.session.compare()
    await rest()
    expect(pathIn(keptIn(server)[0], 'Tall')).toBeNull()

    await slow.session.setColumn(HEIGHT, 'north.report')
    await slow.session.toQuestions()
    await slow.session.compare()
    await rest()
    expect(pathIn(keptIn(server)[0], 'Tall')).toBe('north.report')
  })
})
/** `then` comes right after the first reading. */
function readBefore(client: ImportsClient, then: () => void): ImportsClient {
  let isOver = false
  return {
    ...client,
    mappings: async (...all) => {
      const answer = await client.mappings(...all)
      if (!isOver) then()
      isOver = true
      return answer
    },
  }
}

describe('a mapping that cannot be kept', () => {
  it.each(['forbidden', 'payload_too_large', 'cut'] as const)(
    'does not stop the upload, and the person is told (%s)',
    async (code) => {
      const server = fakeServer({ trouble: (what) => (what === 'keep' ? code : null) })
      const { session } = await first(server)
      expect(session.state()).toMatchObject({ phase: 'compared', isMappingLost: true })
      await session.write()
      expect(session.state()).toMatchObject({ phase: 'done', run: { opened: 3 } })
      expect(server.opening()?.mappingId).toBeNull()
    },
  )

  it('is left out of the upload where the server does not know it as theirs', async () => {
    const server = fakeServer()
    const openings: (string | null)[] = []
    const client: ImportsClient = {
      ...server.client,
      openRun: (project, run, asked) => {
        openings.push(asked.mappingId)
        return asked.mappingId === null
          ? server.client.openRun(project, run, asked)
          : Promise.resolve({
              ok: false,
              error: { code: 'validation_failed', fields: [], retryAfterSeconds: null },
            })
      },
    }
    const { session } = await first(server, undefined, { client })
    await session.write()
    expect(session.state()).toMatchObject({ phase: 'done', run: { opened: 3 } })
    expect(openings).toEqual([keptIn(server)[0]?.id, null])
  })

  it('is not written over, nor given a double, where those there are could not be read', async () => {
    const server = fakeServer()
    await first(server)
    let isDown = true
    const down: ImportsClient = {
      ...server.client,
      mappings: (...all) =>
        isDown
          ? Promise.resolve({
              ok: false,
              error: { code: 'internal_error', fields: [], retryAfterSeconds: null },
            })
          : server.client.mappings(...all),
    }
    const { session } = sessionOf([HEAD, ...trees(3)], server, { client: down })
    await session.chooseFile(FILE)
    expect(session.state()).toMatchObject({ phase: 'mapping', mapping: { known: null } })
    await session.toQuestions()
    await session.compare()
    await rest()
    expect(session.state()).toMatchObject({ phase: 'compared', isMappingLost: true })
    expect(keptIn(server)).toHaveLength(1)
    isDown = false
    await session.chooseSheet(0)
    await rest()
    expect(session.state()).toMatchObject({ phase: 'compared', isMappingLost: false })
  })

  it('is not kept twice when only the answer was lost', async () => {
    let isLost = true
    const server = fakeServer({ trouble: (what) => (what === 'keep' && isLost ? 'lost' : null) })
    const { session } = await first(server)
    expect(session.state().isMappingLost).toBe(true)
    isLost = false
    await session.setColumn(HEIGHT, 'north.report')
    await session.toQuestions()
    await session.compare()
    await rest()
    expect(keptIn(server)).toHaveLength(1)
    expect(pathIn(keptIn(server)[0], 'Tall')).toBe('north.report')
    expect(session.state().isMappingLost).toBe(false)
  })

  it('is another one under another heading', async () => {
    const server = fakeServer()
    const { session } = await first(server, [['Trees', 'of the north'], HEAD, ...trees(3)])
    expect(session.state().phase).toBe('compared')
    await session.setHeading({ first: 0, rows: 2 })
    expect(session.state().mapping?.known).toBeNull()
    for (const [at, path] of ['forest', 'tree'].entries()) await session.setColumn(at, path)
    await session.toQuestions()
    await session.compare()
    await rest()
    expect(keptIn(server)).toHaveLength(2)
    // Back at the heading it had, it is known again.
    await session.setHeading({ first: 1, rows: 1 })
    expect(session.state()).toMatchObject({
      ...{ phase: 'mapping', mapping: { known: { kind: 'exact' } } },
    })
  })
})
