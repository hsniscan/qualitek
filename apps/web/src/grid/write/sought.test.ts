import { describe, expect, it } from 'vitest'
import type { Linking, Seeking } from './sought.ts'
import { NAMED, NAMED_VIEW, namedRig, type NamedRig, type NamedSpot } from './test-names.ts'
import { isSameText } from './openings.ts'

// Numbers no record has, in the queue (decision 0024, section 10.5): whoever waits for one is looked up again once
// there is such a record, but only beside what the number was typed beside. By the letters the audits gave them.

const LABEL = { tr: 'Çizim' }
const seekingOf = (
  spot: NamedSpot,
  text: string,
  beside: Seeking['beside'] = {},
  chosen?: Seeking['chosen'],
): Seeking => ({
  ...{ type: 'thing', spot: NAMED[spot], beside },
  isSame: (other) => isSameText(other, text),
  ...(chosen === undefined ? {} : { chosen }),
})
const toldOf = (number: string, how: Linking['how'] = 'opened'): Omit<Linking, 'id' | 'cells'> => ({
  ...{ view: NAMED_VIEW.id, how, number, label: LABEL, unused: [] },
})
/** The record is opened in a window: its step first, then all that wait for it. */
function opened(
  page: NamedRig,
  spot: 'drawing' | 'part',
  one: { readonly id: string; readonly name: string; readonly on?: string },
): void {
  page.there(spot, one)
  page.store.added({
    ...{ record: one.id, operation: `op-${one.id}`, name: one.name, view: NAMED_VIEW.id },
    of: { type: spot, label: LABEL },
  })
  const beside = one.on === undefined ? {} : { drawing: one.on }
  page.store.seek(seekingOf(spot, one.name, beside), toldOf(one.name))
}
const told = ({ store }: NamedRig): readonly unknown[] => {
  const { linking } = store.seen()
  return linking === null ? [] : [linking.linked, linking.left, linking.isOpen]
}
const fieldsOf = (page: NamedRig, record: string): readonly unknown[] => {
  const { drawing, part } = page.records.get(record)?.fields ?? {}
  return [drawing, part]
}
const codes = ({ store }: NamedRig): readonly unknown[] =>
  store.seen().problems.map(({ record, trouble }) => [record, trouble?.code, trouble?.asks])
const questions = (page: NamedRig, spot: NamedSpot): readonly unknown[] =>
  ['r1', 'r2', 'r3'].flatMap((record) => {
    const found = page.store.seen().cellAt(record, NAMED[spot])?.notFound
    return found === undefined ? [] : [[record, found.beside, found.isStill]]
  })

describe('a drawing that is opened', () => {
  it('is linked to all that wait for it, each once, by the word of the server', async () => {
    const page = await namedRig({ drawing: null })
    for (const record of ['r1', 'r2', 'r3']) page.name(record, 'drawing', 'DR-7')
    page.name('r1', 'note', 'x')
    await page.answerAll()
    page.name('r2', 'drawing', 'dr-7')
    await page.answerAll()
    expect(questions(page, 'drawing')).toHaveLength(3)
    opened(page, 'drawing', { id: 'd7', name: 'DR-7' })
    // nothing is said before the server has
    expect(told(page)).toEqual([0, 0, true])
    await page.answerAll()
    expect(['r1', 'r2', 'r3'].map((one) => fieldsOf(page, one)[0])).toEqual(['d7', 'd7', 'd7'])
    expect(page.commits.filter(({ changes }) => 'drawing' in changes)).toHaveLength(3)
    expect(told(page)).toEqual([3, 0, false])
  })

  it('while it is still asked for: the answer that it is not there is not believed (S3)', async () => {
    const page = await namedRig({ drawing: null })
    page.name('r1', 'drawing', 'DR-7')
    expect(page.names).toHaveLength(1)
    // the server has looked before the drawing was there
    const late = page.names[0]
    opened(page, 'drawing', { id: 'd7', name: 'DR-7' })
    await late?.answer({ ok: true, data: { resolved: [{ missing: true }], stamp: 's' } })
    expect(codes(page)).toEqual([])
    await page.answerAll()
    expect(fieldsOf(page, 'r1')[0]).toBe('d7')
    expect(told(page)).toEqual([1, 0, false])
  })

  it('leaves another number alone, and one that was chosen from a list', async () => {
    const page = await namedRig({ drawing: null })
    page.name('r1', 'drawing', 'DR-7')
    page.name('r2', 'drawing', 'DR-8')
    await page.answerAll()
    opened(page, 'drawing', { id: 'd7', name: 'DR-7' })
    await page.answerAll()
    expect(codes(page)).toEqual([['r2', 'link_not_found', undefined]])
    expect(told(page)).toEqual([1, 0, false])
  })
})

describe('a part, which stands on a drawing', () => {
  it('goes into no row whose drawing somebody else has changed meanwhile, and that is said (E1)', async () => {
    const page = await namedRig({ drawing: 'd1', part: null })
    page.name('r1', 'part', 'P-03')
    page.name('r2', 'part', 'P-03')
    await page.answerAll()
    // that drawing has a P-03 of its own
    page.byOther('r2', { drawing: 'd2' })
    page.refresh()
    expect(questions(page, 'part')).toEqual([
      ['r1', { drawing: 'd1' }, true],
      ['r2', { drawing: 'd1' }, false],
    ])
    opened(page, 'part', { id: 'p13', name: 'P-03', on: 'd1' })
    await page.answerAll()
    expect(fieldsOf(page, 'r1')).toEqual(['d1', 'p13'])
    expect(fieldsOf(page, 'r2')).toEqual(['d2', null])
    expect(told(page)).toEqual([1, 1, false])
    expect(codes(page)).toEqual([['r2', 'link_not_found', undefined]])
    // looked at by the person, it is looked for as the row is now
    page.store.retry(page.store.seen().problems[0]?.id ?? '')
    await page.answerAll()
    expect(fieldsOf(page, 'r2')).toEqual(['d2', 'p23'])
  })

  it('is asked about where the page does not know of that change yet, and nothing is written', async () => {
    const page = await namedRig({ drawing: 'd1', part: null })
    page.name('r1', 'part', 'P-03')
    await page.answerAll()
    page.byOther('r1', { drawing: 'd2' })
    opened(page, 'part', { id: 'p13', name: 'P-03', on: 'd1' })
    await page.answerAll()
    expect(fieldsOf(page, 'r1')).toEqual(['d2', null])
    expect(codes(page)).toEqual([['r1', 'version_conflict', 'beside']])
    expect(told(page)).toEqual([0, 1, false])
  })

  it('is asked about where something else that goes with it was changed: nobody has looked at that row', async () => {
    const page = await namedRig({ drawing: 'd1', part: null, owner: 'o1' })
    page.name('r1', 'part', 'P-03')
    await page.answerAll()
    page.byOther('r1', { owner: 'o3' })
    page.refresh()
    opened(page, 'part', { id: 'p13', name: 'P-03', on: 'd1' })
    await page.answerAll()
    expect(fieldsOf(page, 'r1')).toEqual(['d1', null])
    expect(codes(page)).toEqual([['r1', 'version_conflict', 'beside']])
    page.store.insist(page.store.seen().problems[0]?.id ?? '')
    await page.answerAll()
    expect(fieldsOf(page, 'r1')).toEqual(['d1', 'p13'])
  })

  it('with the same number on another drawing is another part', async () => {
    const page = await namedRig({ drawing: 'd1', part: null })
    page.byOther('r2', { drawing: 'd3' })
    page.refresh()
    page.name('r1', 'part', 'P-03')
    page.name('r2', 'part', 'P-03')
    await page.answerAll()
    opened(page, 'part', { id: 'p13', name: 'P-03', on: 'd1' })
    await page.answerAll()
    expect([fieldsOf(page, 'r1'), fieldsOf(page, 'r2')]).toEqual([
      ['d1', 'p13'],
      ['d3', null],
    ])
    expect(told(page)).toEqual([1, 0, false])
  })

  it('is looked for by itself once the person types another drawing (O6)', async () => {
    const page = await namedRig({ drawing: 'd1', part: null })
    page.name('r1', 'part', 'P-03')
    await page.answerAll()
    expect(questions(page, 'part')).toEqual([['r1', { drawing: 'd1' }, true]])
    page.name('r1', 'drawing', 'DR-2')
    // until that is saved nobody can say beside what it stands
    expect(questions(page, 'part')).toEqual([['r1', { drawing: 'd1' }, null]])
    await page.answerAll()
    expect(fieldsOf(page, 'r1')).toEqual(['d2', 'p23'])
    expect(codes(page)).toEqual([])
    // undone, the part goes before the drawing it stands on
    page.store.undo(NAMED_VIEW)
    await page.answerAll()
    expect(fieldsOf(page, 'r1')).toEqual(['d2', null])
    page.store.undo(NAMED_VIEW)
    await page.answerAll()
    expect(fieldsOf(page, 'r1')).toEqual(['d1', null])
  })
})

describe('the one that is there and was meant', () => {
  it('is written into all that wait, under its own number, and nobody is asked', async () => {
    const page = await namedRig({ drawing: null })
    page.name('r1', 'drawing', 'DR7')
    page.name('r2', 'drawing', 'DR7')
    await page.answerAll()
    const asked = page.names.length
    page.store.seek(
      seekingOf('drawing', 'DR7', {}, { id: 'd3', name: 'DR-3' }),
      toldOf('DR-3', 'chosen'),
    )
    expect(page.store.seen().cellAt('r2', NAMED.drawing)?.shown).toBe('DR-3')
    await page.answerAll()
    expect(page.names).toHaveLength(asked)
    expect([fieldsOf(page, 'r1')[0], fieldsOf(page, 'r2')[0]]).toEqual(['d3', 'd3'])
    expect(told(page)).toEqual([2, 0, false])
  })

  it('goes into no row either whose drawing is another one by now', async () => {
    const page = await namedRig({ drawing: 'd1', part: null })
    page.name('r1', 'part', 'P02')
    await page.answerAll()
    page.byOther('r1', { drawing: 'd2' })
    page.refresh()
    page.store.seek(
      seekingOf('part', 'P02', { drawing: 'd1' }, { id: 'p12', name: 'P-02' }),
      toldOf('P-02', 'chosen'),
    )
    await page.answerAll()
    expect(fieldsOf(page, 'r1')).toEqual(['d2', null])
    expect(told(page)).toEqual([0, 1, false])
  })
})

describe('undoing after a drawing was opened', () => {
  it('begins with what was linked to it, and says it is no row of the table', async () => {
    const page = await namedRig({ drawing: null })
    page.name('r1', 'drawing', 'DR-7')
    await page.answerAll()
    page.value('r3', 'note', 'later')
    await page.answerAll()
    opened(page, 'drawing', { id: 'd7', name: 'DR-7' })
    await page.answerAll()
    page.store.undo(NAMED_VIEW)
    await page.answerAll()
    expect(fieldsOf(page, 'r1')[0]).toBeNull()
    expect(page.store.seen().undoIn(NAMED_VIEW.id).question).toBeNull()
    page.store.undo(NAMED_VIEW)
    const { question } = page.store.seen().undoIn(NAMED_VIEW.id)
    expect(question).toMatchObject({ record: 'd7', name: 'DR-7', of: { type: 'drawing' } })
    page.store.answer(question?.id ?? '', true)
    // the request is about a record of its own type
    expect(page.undos.at(-1)?.asked).toMatchObject({
      ...{ operation: 'op-d7', record: { type: 'drawing', id: 'd7', columns: [] } },
    })
    await page.undos
      .at(-1)
      ?.answer({ ok: true, data: { operationId: 'u1', reverted: 1, skipped: [], record: null } })
    const seen = page.store.seen()
    expect(seen.undoIn(NAMED_VIEW.id).notice).toMatchObject({
      ...{ opening: { isDone: true }, of: { type: 'drawing' }, name: 'DR-7' },
    })
    // nothing of the table is said to be deleted or closed by it
    expect([seen.deleted.size, seen.closed.size, seen.newRows.length]).toEqual([0, 0, 0])
    // and it comes back
    page.store.redo(NAMED_VIEW)
    expect(page.undos.at(-1)?.asked).toMatchObject({ operation: 'u1' })
    await page.undos.at(-1)?.answer({
      ok: true,
      data: {
        ...{ operationId: 'u2', reverted: 1, skipped: [] },
        record: { id: 'd7', version: 3, key: 'DR-7', values: {}, closed: [] },
      },
    })
    expect(page.store.seen().newRows).toEqual([])
    expect(page.store.seen().undoIn(NAMED_VIEW.id).notice).toMatchObject({ way: 'redo' })
  })

  it('stays with the drawing when others are linked to it', async () => {
    const page = await namedRig({ drawing: null })
    opened(page, 'drawing', { id: 'd7', name: 'DR-7' })
    page.store.undo(NAMED_VIEW)
    page.store.answer(page.store.seen().undoIn(NAMED_VIEW.id).question?.id ?? '', true)
    const skip = { type: 'drawing', id: 'd7', key: 'DR-7', code: 'linked', whole: true, fields: [] }
    await page.undos.at(-1)?.answer({
      ok: true,
      data: {
        ...{ operationId: null, reverted: 0, skipped: [skip] },
        record: { id: 'd7', version: 1, key: 'DR-7', values: {}, closed: [] },
      },
    })
    expect(page.store.seen().undoIn(NAMED_VIEW.id).notice?.stayed).toMatchObject({ code: 'linked' })
  })
})

it('what they have opened and do not see is not looked for, and not offered again', async () => {
  const page = await namedRig({ drawing: null })
  page.name('r1', 'drawing', 'DR-7')
  await page.answerAll()
  const asked = page.names.length
  page.store.openedUnseen('the key', toldOf('DR-7', 'unseen'))
  await page.answerAll()
  expect(page.names).toHaveLength(asked)
  expect([...page.store.seen().unopened]).toEqual(['the key'])
  expect(page.store.seen().linking).toMatchObject({ how: 'unseen', isOpen: false })
  // said until something else is typed
  page.value('r2', 'note', 'x')
  expect(page.store.seen().linking).toBeNull()
})

// Decision 0029, section 1: what was done last is undone first, whatever an answer has set going meanwhile.
describe('a part of a new row whose drawing is another one', () => {
  /** The row has another drawing, which the server is still asked for; its note is missing, so it is not saved. */
  const moved = async (part: string): Promise<NamedRig> => {
    const page = await namedRig({ drawing: null })
    page.store.begin(
      { view: NAMED_VIEW, record: 'n1' },
      { cells: [], waits: [], info: { place: 1, needs: [NAMED.note], number: NAMED.part } },
    )
    page.store.stand('n1')
    for (const [spot, text] of [
      ['drawing', 'DR-1'],
      ['part', part],
    ] as const) {
      page.name('n1', spot, text)
      await page.answerAll()
    }
    page.name('n1', 'drawing', 'DR-2')
    return page
  }
  const undone = async (page: NamedRig): Promise<unknown> => {
    page.store.undo(NAMED_VIEW)
    await page.answerAll()
    const { notice } = page.store.seen().undoIn(NAMED_VIEW.id)
    const cells = notice?.stayed?.cells.map(({ spot }) => spot.field)
    return [notice?.record, notice?.done.map(({ spot }) => spot.field), notice?.stayed?.code, cells]
  }

  it.each([
    ['is still looked for there', 'P-01', 'saving'],
    ['is not found there', 'P-02', 'refused'],
  ])('%s: what was typed into another row meanwhile is undone', async (_, part, state) => {
    const page = await moved(part)
    page.store.stand(null)
    page.value('r2', 'note', 'typed last')
    await page.writes.at(-1)?.answer()
    expect(page.records.get('r2')?.fields.note).toBe('typed last')
    await page.names.at(-1)?.answer()
    if (state === 'refused') await page.answerAll()
    expect(page.state('n1', 'part')).toBe(state)
    expect(await undone(page)).toEqual(['r2', ['note'], undefined, undefined])
    expect(page.records.get('r2')?.fields.note).toBeNull()
    // found by then, it is a part of the row again
    const cells = state === 'refused' ? ['part'] : []
    expect(await undone(page)).toEqual(['n1', [], 'row_unsaved', cells])
  })

  it('stands before its drawing: it is what the next press is for', async () => {
    const page = await moved('P-02')
    await page.answerAll()
    expect(await undone(page)).toEqual(['n1', [], 'row_unsaved', ['part']])
  })
})
