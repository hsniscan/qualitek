import { describe, expect, it } from 'vitest'
import type { CellValue } from '../read/contract.ts'
import type { ImportSession } from '../session.ts'
import { fakeServer, FILE, sessionOf, type FakeServer } from '../test-import.ts'
import { DAY, good, GOOD, LATER, rowsOf, WIDE, type Cells } from './test-fixes.ts'

// An upload of a file with values in wrong columns, from the file to the second upload (decision 0034 §4b; X15, X43).

const SWAPPED: Cells = [DAY, 'Ann', LATER, ...GOOD.slice(3)]
const server = (): FakeServer => {
  const made = fakeServer()
  made.put('seed-1', 'seed', 'S-7')
  return made
}
const open = (rows: readonly (readonly CellValue[])[], at: FakeServer, more = {}): ImportSession =>
  sessionOf(rows, at, { setup: WIDE, ...more }).session
const idOf = (session: ImportSession, at = 0): string =>
  session.state().fixes?.proposals[at]?.id ?? ''
const treesOf = ({ trees }: FakeServer): Readonly<Record<string, unknown>> =>
  Object.fromEntries([...trees.values()].map(({ data }) => [String(data.tree), data]))

describe('an upload with values in wrong columns', () => {
  it('asks before the comparison, moves what was ticked, and is the same the second time', async () => {
    const rows = rowsOf(...good(4), SWAPPED, SWAPPED)
    const at = server()
    const session = open(rows, at)
    await session.chooseFile(FILE)
    await session.toQuestions()
    expect(session.state()).toMatchObject({
      ...{ phase: 'fixes', compared: null, fixes: { isSeen: false } },
    })
    expect(at.compares).toEqual([])
    await session.sayFix({ id: idOf(session), do: 'move' })
    await session.continueFixes()
    expect(session.state()).toMatchObject({
      ...{ phase: 'compared', compared: { groups: { new: { count: 6 } }, red: 0, left: 0 } },
    })
    const [first] = await session.list('new', 4, 1)
    expect(first).toMatchObject({ row: 6, isMoved: true })
    await session.write()
    expect(treesOf(at)).toMatchObject({
      T5: { planted: '2026-05-12', felled: '2026-06-20', 'keepers[0]': 'keeper-1' },
    })
    expect([...at.kept.values()][0]?.document.fixes).toMatchObject([{ answer: 'move' }])

    // Its columns are known, and the page of the proposals comes all the same: the answer stands beside it, unticked.
    const again = open(rows, at)
    await again.chooseFile(FILE)
    expect(again.state()).toMatchObject({
      phase: 'fixes',
      fixes: { proposals: [{ said: null, last: 'move', count: 2 }] },
    })
    await again.sayFix({ id: idOf(again), do: 'move' })
    await again.continueFixes()
    expect(again.state()).toMatchObject({
      ...{ phase: 'compared', compared: { toWrite: 0, groups: { same: { count: 6 } } } },
    })
  })

  it('without a yes writes nothing of it into the other column', async () => {
    const at = server()
    const session = open(rowsOf(...good(4), SWAPPED), at)
    await session.chooseFile(FILE)
    await session.toQuestions()
    await session.continueFixes()
    expect(session.state().phase).toBe('compared')
    expect(at.compares.join('')).toContain('"felled":{"text":"Ann"}')
    await session.write()
    expect(treesOf(at)).not.toMatchObject({ T5: { 'keepers[0]': 'keeper-1' } })
  })

  it('asks what is left of the spellings only after it', async () => {
    const at = server()
    const session = open(
      rowsOf(
        ...good(5),
        [DAY, LATER, null, 'Ann', ...GOOD.slice(4)],
        [DAY, LATER, 'Ann', 'R', ...GOOD.slice(4)],
      ),
      at,
    )
    await session.chooseFile(FILE)
    await session.toQuestions()
    expect(session.state()).toMatchObject({ phase: 'fixes', questions: null })
    await session.sayFix({ id: idOf(session), do: 'move' })
    await session.continueFixes()
    const asked = session.state().questions?.spellings.lists[0]?.asked ?? []
    expect(session.state().phase).toBe('questions')
    expect(asked.map(({ text }) => text)).toEqual(['R'])
    await session.saySpelling(asked[0]?.id ?? '', 'oak')
    await session.compare()
    expect(session.state()).toMatchObject({ phase: 'compared', compared: { red: 0 } })
  })

  it('goes back from the comparison to the proposals, and from them to the columns', async () => {
    const at = server()
    const session = open(rowsOf(...good(4), SWAPPED), at)
    await session.chooseFile(FILE)
    await session.toQuestions()
    await session.sayFix({ id: idOf(session), do: 'move' })
    await session.continueFixes()
    await session.backToFixes()
    expect(session.state()).toMatchObject({
      ...{ phase: 'fixes', fixes: { proposals: [{ said: { do: 'move' } }] } },
    })
    await session.sayFix({ id: idOf(session), do: 'leave' })
    await session.continueFixes()
    expect(session.state()).toMatchObject({ phase: 'compared', compared: { red: 2 } })
    await session.backToFixes()
    await session.backToColumns()
    expect(session.state()).toMatchObject({ phase: 'mapping' })
    // Another place for a column: what was said of the proposals is gone with it.
    await session.setColumn(3, null)
    await session.toQuestions()
    expect(session.state().fixes).toBeNull()
  })

  it('is asked anew once any other column goes somewhere else', async () => {
    const session = open(rowsOf(...good(4), SWAPPED), server())
    await session.chooseFile(FILE)
    await session.toQuestions()
    await session.sayFix({ id: idOf(session), do: 'move' })
    await session.continueFixes()
    expect(session.state().phase).toBe('compared')
    await session.toQuestions()
    // The note has nothing to do with the two that changed places.
    await session.setColumn(9, null)
    await session.toQuestions()
    expect(session.state()).toMatchObject({
      phase: 'fixes',
      fixes: { isSeen: false, proposals: [{ said: null, count: 1 }] },
    })
  })

  it('asks for another yes when a tick is changed after going back, and not without one', async () => {
    const session = open(rowsOf(...good(4), SWAPPED), server())
    await session.chooseFile(FILE)
    await session.toQuestions()
    await session.sayFix({ id: idOf(session), do: 'move' })
    await session.continueFixes()
    await session.backToFixes()
    await session.sayFix({ id: idOf(session), do: 'leave' })
    expect(session.state().fixes?.isSeen).toBe(false)
    await session.continueFixes()
    expect(session.state()).toMatchObject({ phase: 'compared', fixes: { isSeen: true } })
  })

  it('says that the columns are wrong where most of one does not fit, and goes on if the person does', async () => {
    const at = server()
    const session = open(rowsOf(SWAPPED, SWAPPED, GOOD), at)
    await session.chooseFile(FILE)
    await session.toQuestions()
    expect(session.state()).toMatchObject({
      phase: 'fixes',
      fixes: { proposals: [], wrong: ['felled', 'keepers[0]'] },
    })
    await session.continueFixes()
    expect(session.state().phase).toBe('compared')
  })

  it('does not go on without what the server would have said, and knows nothing by a link it may not ask', async () => {
    const at = server()
    let code: 'internal_error' | 'forbidden' = 'internal_error'
    const resolve: FakeServer['resolve'] = () =>
      Promise.resolve({ ok: false, error: { code, fields: [], retryAfterSeconds: null } })
    const session = open(rowsOf(...good(4), SWAPPED), at, { resolve })
    await session.chooseFile(FILE)
    await session.toQuestions()
    expect(session.state()).toMatchObject({ phase: 'mapping', reason: 'internal_error' })
    code = 'forbidden'
    await session.toQuestions()
    // "Ann" is the number of nobody then, and its cell not free.
    expect(session.state()).toMatchObject({ phase: 'questions', fixes: null })
  })

  it('is stopped while the server is asked', async () => {
    const at = server()
    const holder: { stop?: () => void } = {}
    const resolve: FakeServer['resolve'] = (...all) => {
      holder.stop?.()
      return at.resolve(...all)
    }
    const session = open(rowsOf(...good(4), SWAPPED), at, { resolve })
    holder.stop = () => {
      session.cancel()
    }
    await session.chooseFile(FILE)
    await session.toQuestions()
    expect(session.state()).toMatchObject({ phase: 'mapping', reason: null })
  })
})
