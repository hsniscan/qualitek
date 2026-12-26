import { describe, expect, it } from 'vitest'
import { firstOf, problemsOf } from './test-held.ts'
import { namedRig, NAMED } from './test-names.ts'
import { failure } from './test-writes.ts'

// Names that are typed into cells (decision 0024, section 3): asked for behind the person's back, and as safe
// meanwhile as any other value.

const SECOND = 1000
const HOUR = 3600 * SECOND

describe('a name', () => {
  it('is looked up on behalf of the person, and whom it means is written', async () => {
    const { name, names, writes, state, store } = await namedRig()
    name('r1', 'first', 'K-014')
    expect(names[0]?.asked).toMatchObject({
      ...{ field: 'makers[0]', person: 'person-1', resolve: [{ text: 'K-014' }] },
    })
    expect(state('r1', 'first')).toBe('saving')
    expect(store.seen()).toMatchObject({ waiting: 1, unsaved: 1 })
    expect(writes).toHaveLength(0)
    await names[0]?.answer()
    expect(writes[0]?.asked.changes).toEqual({ makers: { set: [{ slot: 0, id: 'm14' }] } })
    await writes[0]?.answer()
    expect(state('r1', 'first')).toBeUndefined()
    expect(store.seen()).toMatchObject({ waiting: 0, unsaved: 0 })
  })

  it.each([
    ['K-01', 'link_not_found'],
    ['K-9', 'several_found'],
  ])('%s: %s; the text stays and nothing is written', async (text, code) => {
    const { name, answerAll, writes, store } = await namedRig()
    name('r1', 'first', text)
    await answerAll()
    expect(writes).toHaveLength(0)
    expect(problemsOf(store)).toEqual([['r1', code, text]])
  })

  it('that stands there already is not written again', async () => {
    const { name, answerAll, writes, store } = await namedRig({ makers: ['m14', null] })
    name('r1', 'first', 'k-014')
    await answerAll()
    expect(writes).toHaveLength(0)
    expect(store.seen().unsaved).toBe(0)
  })

  it('known already is not asked for', async () => {
    const { name, names, writes } = await namedRig()
    name('r1', 'first', 'K', ['m15'])
    expect(names).toHaveLength(0)
    expect(writes[0]?.asked.changes).toEqual({ makers: { set: [{ slot: 0, id: 'm15' }] } })
  })

  it('typed again while the first is looked up: only the last one counts', async () => {
    const { name, value, names, answerAll, commits, state } = await namedRig()
    name('r1', 'first', 'K-014')
    name('r1', 'first', 'K-015')
    name('r2', 'first', 'K-014')
    value('r2', 'first', null)
    await names[0]?.answer()
    expect(state('r1', 'first')).toBe('saving')
    await answerAll()
    expect(commits.map(({ record, changes }) => [record, changes])).toEqual([
      ['r1', { makers: { set: [{ slot: 0, id: 'm15' }] } }],
    ])
  })

  it('after a value on its way: compared with that one, and after a refusal it takes its place', async () => {
    const { name, answerAll, writes, commits, store } = await namedRig()
    name('r1', 'first', 'K', ['m14'])
    name('r1', 'first', 'K-015')
    await writes[0]?.answer(failure('field_read_only'))
    expect(store.seen().problems).toHaveLength(0)
    await answerAll()
    expect(commits.at(-1)?.fields.makers).toEqual(['m15', null])
  })

  it('all of one column go in one question, one question at a time', async () => {
    const { name, names, answerAll, commits } = await namedRig()
    name('r1', 'first', 'K-014')
    name('r1', 'second', 'K-015')
    name('r2', 'first', 'K-014')
    name('r3', 'drawing', 'DR-1')
    expect(names).toHaveLength(1)
    await names[0]?.answer()
    expect(names[1]?.asked.resolve.map(({ text }) => text)).toEqual(['K-015', 'K-014'])
    await answerAll()
    expect(names).toHaveLength(3)
    expect(commits).toHaveLength(4)
  })
})

describe('a name that is looked for beside another cell', () => {
  it('waits until that is saved, and is looked for there: not on what stood there before', async () => {
    const { name, names, writes, state, answerAll, commits } = await namedRig({ drawing: 'd1' })
    name('r1', 'drawing', 'DR-2')
    name('r1', 'part', 'P-01')
    expect(names.map(({ asked }) => asked.field)).toEqual(['drawing'])
    await names[0]?.answer()
    // It is known by now, and not saved.
    expect(writes).toHaveLength(1)
    expect(names).toHaveLength(1)
    expect(state('r1', 'part')).toBe('saving')
    await writes[0]?.answer()
    expect(names[1]?.asked.resolve).toEqual([{ text: 'P-01', with: { drawing: 'd2' } }])
    await answerAll()
    expect(commits.at(-1)?.fields).toMatchObject({ drawing: 'd2', part: 'p21' })
  })

  it('goes on waiting when that is refused, says so, and is looked for once it is right', async () => {
    const { name, names, answerAll, state, store, commits } = await namedRig({ drawing: 'd1' })
    name('r1', 'drawing', 'DR-7')
    name('r1', 'part', 'P-01')
    await answerAll()
    expect(names).toHaveLength(1)
    expect(state('r1', 'part')).toBe('waiting')
    expect(store.seen()).toMatchObject({ waiting: 0, heldUp: 1, unsaved: 2 })
    expect(store.seen().cellAt('r1', NAMED.part)?.isHeldUp).toBe(true)
    // Put right it stands behind the part in the line, and is waited for all the same.
    name('r1', 'drawing', 'DR-2')
    expect(store.seen().heldUp).toBe(0)
    await answerAll()
    expect(commits.at(-1)?.fields).toMatchObject({ drawing: 'd2', part: 'p21' })
  })

  it('is not looked for on the old one when the new one is given up: that is said', async () => {
    const { name, names, answerAll, store, commits } = await namedRig({ drawing: 'd1' })
    name('r1', 'drawing', 'DR-7')
    name('r1', 'part', 'P-01')
    await answerAll()
    store.drop(firstOf(store))
    await answerAll()
    expect(names).toHaveLength(1)
    expect(commits).toHaveLength(0)
    expect(problemsOf(store)).toEqual([['r1', 'ground_left', 'P-01']])
    // The person says that the one in the row is meant.
    store.retry(firstOf(store))
    await answerAll()
    expect(commits.at(-1)?.fields).toMatchObject({ drawing: 'd1', part: 'p11' })
  })

  it('an answer that comes after the other cell was typed is not taken: it is asked anew', async () => {
    const { name, names, answerAll, commits } = await namedRig({ drawing: 'd1' })
    name('r1', 'part', 'P-01')
    name('r1', 'drawing', 'DR-2')
    await names[0]?.answer()
    await answerAll()
    expect(names.at(-1)?.asked.resolve[0]?.with).toEqual({ drawing: 'd2' })
    expect(commits.at(-1)?.fields).toMatchObject({ drawing: 'd2', part: 'p21' })
  })

  it('nor one that comes after the other cell is saved: it was asked beside what stood there before', async () => {
    const { name, names, writes, answerAll, commits, store } = await namedRig({ drawing: 'd1' })
    name('r1', 'part', 'P-01')
    // Chosen from the list: it is written while the part is still looked for.
    name('r1', 'drawing', 'DR', ['d2'])
    await writes[0]?.answer()
    expect(commits.at(-1)?.fields.drawing).toBe('d2')
    await names[0]?.answer()
    await answerAll()
    expect(commits.at(-1)?.fields).toMatchObject({ drawing: 'd2', part: 'p21' })
    expect(store.seen().unsaved).toBe(0)
  })

  it('somebody else has moved the row meanwhile: asked, not written', async () => {
    const { name, byOther, refresh, answerAll, commits, store } = await namedRig({ drawing: 'd1' })
    name('r1', 'part', 'P-01')
    byOther('r1', { drawing: 'd2' })
    refresh()
    await answerAll()
    expect(commits).toHaveLength(0)
    expect(problemsOf(store)).toEqual([['r1', 'beside', 'P-01']])
  })

  it('looked for once more it is beside what the row shows now, not beside what it showed then', async () => {
    const { name, names, byOther, refresh, store, answerAll, commits } = await namedRig({
      drawing: 'd1',
    })
    name('r1', 'part', 'P-01')
    await names[0]?.answer(failure('forbidden'))
    expect(problemsOf(store)).toEqual([['r1', 'lookup_closed', 'P-01']])
    byOther('r1', { drawing: 'd2' })
    refresh()
    store.retry(firstOf(store))
    await answerAll()
    expect(names.at(-1)?.asked.resolve).toEqual([{ text: 'P-01', with: { drawing: 'd2' } }])
    expect(commits.at(-1)?.fields).toMatchObject({ drawing: 'd2', part: 'p21' })
  })

  it('somebody else was faster with the same drawing: the part is looked for on that one', async () => {
    const { name, names, byOther, answerAll, commits, store } = await namedRig({ drawing: 'd1' })
    name('r1', 'drawing', 'DR-2')
    name('r1', 'part', 'P-01')
    byOther('r1', { drawing: 'd2' })
    await answerAll()
    expect(names.at(-1)?.asked.resolve).toEqual([{ text: 'P-01', with: { drawing: 'd2' } }])
    // They have changed a part of the number: that is asked, and the answer is one that can be written.
    expect(problemsOf(store)).toEqual([['r1', 'beside', 'P-01']])
    store.insist(firstOf(store))
    await answerAll()
    expect(commits.map(({ changes }) => changes)).toEqual([{ part: { id: 'p21' } }])
    expect(store.seen().unsaved).toBe(0)
  })

  it('the whole number of one that stands elsewhere is said to be so', async () => {
    const { name, answerAll, store } = await namedRig({ drawing: 'd1' })
    name('r1', 'part', 'DR-2/P-01')
    await answerAll()
    expect(problemsOf(store)).toEqual([['r1', 'elsewhere', 'DR-2/P-01']])
  })

  it('a chosen one waits for it as well', async () => {
    const { name, writes, answerAll, commits } = await namedRig({ drawing: 'd1' })
    name('r1', 'drawing', 'DR-2')
    name('r1', 'part', 'P', ['p21'])
    expect(writes).toHaveLength(0)
    await answerAll()
    expect(commits.map(({ changes }) => changes)).toEqual([
      { drawing: { id: 'd2' } },
      { part: { id: 'p21' } },
    ])
  })
})

// Of the other cells each goes by itself, for a rule goes by their order (decision 0030, 4a): not by a name.
describe('a name that is typed over before it is sent, with something typed in between', () => {
  it.each(['first', 'owner'] as const)('never goes (%s)', async (spot) => {
    const { value, name, answerAll, commits } = await namedRig({ makers: ['m14', null] })
    const [before, after] = spot === 'owner' ? ['o1', 'o3'] : ['m15', 'm9a']
    value('r1', 'note', 'on its way')
    name('r1', spot, 'before', [before])
    name('r1', 'drawing', 'DR-2', ['d2'])
    name('r1', spot, 'after', [after])
    await answerAll()
    expect(commits).toHaveLength(3)
    expect(JSON.stringify(commits)).toContain(after)
    expect(JSON.stringify(commits.map(({ changes }) => changes))).not.toContain(before)
  })

  it('nor does a company that is emptied again', async () => {
    const { value, name, answerAll, commits } = await namedRig({ owner: null })
    value('r1', 'note', 'on its way')
    name('r1', 'owner', 'Firma A', ['o1'])
    name('r1', 'drawing', 'DR-2', ['d2'])
    value('r1', 'owner', null)
    await answerAll()
    expect(commits.map(({ changes }) => changes)).toEqual([
      { note: 'on its way' },
      { drawing: { id: 'd2' } },
    ])
  })
})

describe('a drawing the part of the row does not belong to', () => {
  const FIELDS = { drawing: 'd1', part: 'p11' }

  it('the part is emptied with it, in one request; what was typed since is looked for after it', async () => {
    const { name, answerAll, writes, store, commits, state } = await namedRig(FIELDS)
    name('r1', 'drawing', 'DR-2')
    name('r1', 'part', 'P-03')
    await answerAll()
    expect(problemsOf(store)).toEqual([['r1', 'link_mismatch', 'DR-2']])
    expect(state('r1', 'part')).toBe('waiting')
    store.emptyBeside(firstOf(store), [NAMED.part])
    expect(writes.at(-1)?.asked.changes).toEqual({ drawing: { id: 'd2' }, part: null })
    await answerAll()
    expect(commits.map(({ fields }) => [fields.drawing, fields.part])).toEqual([
      ['d2', null],
      ['d2', 'p23'],
    ])
    expect(store.seen().unsaved).toBe(0)
  })

  it('nor is what was typed there before the drawing lost with it', async () => {
    const { name, writes, answerAll, store, commits } = await namedRig(FIELDS)
    name('r1', 'part', 'P-03')
    name('r1', 'drawing', 'DR-2')
    await answerAll()
    store.emptyBeside(firstOf(store), [NAMED.part])
    expect(store.seen().cellAt('r1', NAMED.part)?.text).toBe('P-03')
    await writes.at(-1)?.answer()
    await answerAll()
    expect(commits.at(-1)?.fields).toMatchObject({ drawing: 'd2', part: 'p23' })
  })

  it('left as it is: nothing is written', async () => {
    const { name, answerAll, store, commits } = await namedRig(FIELDS)
    name('r1', 'drawing', 'DR-2')
    await answerAll()
    store.drop(firstOf(store))
    await answerAll()
    expect(commits).toHaveLength(0)
    expect(store.seen().unsaved).toBe(0)
  })

  it('somebody else has put another part there: asked before it is emptied', async () => {
    const { name, answerAll, store, commits, byOther, refresh } = await namedRig(FIELDS)
    name('r1', 'drawing', 'DR-2')
    await answerAll()
    store.emptyBeside(firstOf(store), [NAMED.part])
    byOther('r1', { part: 'p12' })
    refresh()
    await answerAll()
    expect(commits).toHaveLength(0)
    const [problem] = store.seen().problems
    expect(problem?.trouble?.asks).toBe('cell')
    // Nobody has touched the drawing, and it is not said to have been.
    expect(problem?.cells.map(({ spot, isAsBefore }) => [spot.field, isAsBefore])).toEqual([
      ...[
        ['drawing', true],
        ['part', undefined],
      ],
    ])
  })
})

it('a part that is emptied after its drawing was typed does not hold the drawing up', async () => {
  const one = await namedRig({ drawing: 'd1', part: 'p11' })
  one.value('r1', 'note', 'x')
  one.name('r1', 'part', 'P-02', ['p12'])
  one.name('r1', 'drawing', 'DR-2', ['d2'])
  one.value('r1', 'part', null)
  await one.answerAll()
  expect(problemsOf(one.store)).toEqual([])
  expect(one.records.get('r1')?.fields).toMatchObject({ drawing: 'd2', part: null })
})

describe('several in one cell', () => {
  it('those that come and those that go are said, not all of them', async () => {
    const { name, answerAll, writes, commits } = await namedRig({ tags: ['t1', 't2'] })
    name('r1', 'tags', 'T1; T3', ['t1', null])
    await answerAll()
    expect(writes[0]?.asked.changes).toEqual({ tags: { add: [{ id: 't3' }], remove: ['tags>t2'] } })
    expect(commits.at(-1)?.fields.tags).toEqual(['t1', 't3'])
  })

  it('one that is not found keeps all of them from being written; another order is no change', async () => {
    const { name, answerAll, writes, store } = await namedRig({ tags: ['t1', 't2'] })
    name('r1', 'tags', 'T1; T9; T3')
    name('r2', 'tags', 'T2; T1')
    await answerAll()
    expect(writes).toHaveLength(0)
    expect(problemsOf(store)).toEqual([['r1', 'link_not_found', 'T1; T9; T3']])
  })

  it('sent again it says the same, whatever has become of the row since', async () => {
    const { name, names, writes, byOther, refresh, clock } = await namedRig({ tags: ['t1'] })
    name('r1', 'tags', 'T3')
    await names[0]?.answer()
    await writes[0]?.answer(failure('network_error'))
    byOther('r1', { tags: ['t2'] })
    refresh()
    await clock.pass(2 * SECOND)
    expect(writes).toHaveLength(2)
    expect(writes[1]?.asked).toEqual(writes[0]?.asked)
  })
})

describe('a company with which others see the record', () => {
  it('is asked about, and written once the person has said so', async () => {
    const { name, kinds, answerAll, commits, store } = await namedRig()
    name('r1', 'owner', 'Ana Firma')
    name('r2', 'owner', 'Firma A')
    await answerAll()
    expect(kinds[0]?.asked).toMatchObject({ field: 'owner', for: 'write' })
    expect(commits.map(({ record }) => record)).toEqual(['r2'])
    expect(problemsOf(store)).toEqual([['r1', 'shares', 'Ana Firma']])
    store.insist(firstOf(store))
    await answerAll()
    expect(commits.at(-1)).toMatchObject({ record: 'r1', fields: { owner: 'o2' } })
  })

  it.each(['after', 'before'])(
    'somebody else writes another one %s the question comes: that is asked too, and nothing is written over unasked',
    async (when) => {
      const { name, names, kinds, byOther, refresh, answerAll, commits, store } = await namedRig({
        owner: 'o1',
      })
      const theirs = (): void => {
        byOther('r1', { owner: 'o3' })
        refresh()
      }
      name('r1', 'owner', 'Ana Firma')
      await names[0]?.answer()
      if (when === 'before') theirs()
      await kinds[0]?.answer()
      expect(problemsOf(store)).toEqual([['r1', 'shares', 'Ana Firma']])
      if (when === 'after') theirs()
      store.insist(firstOf(store))
      await answerAll()
      expect(commits).toHaveLength(0)
      expect(problemsOf(store)).toEqual([['r1', 'cell', 'Ana Firma']])
      // Once it is said that theirs goes, others may see the record without another word.
      store.insist(firstOf(store))
      await answerAll()
      expect(commits.map(({ fields }) => fields.owner)).toEqual(['o2'])
      expect(store.seen().unsaved).toBe(0)
    },
  )

  it('and nobody has read the table since: the server says that it has changed', async () => {
    const { name, byOther, answerAll, commits, store } = await namedRig({ owner: 'o1' })
    name('r1', 'owner', 'Ana Firma')
    await answerAll()
    byOther('r1', { owner: 'o3' })
    store.insist(firstOf(store))
    await answerAll()
    expect(commits).toHaveLength(0)
    expect(problemsOf(store)).toEqual([['r1', 'cell', 'Ana Firma']])
  })

  it('that stands there already is not', async () => {
    const { name, answerAll, store } = await namedRig({ owner: 'o2' })
    name('r1', 'owner', 'ana firma')
    await answerAll()
    expect(store.seen().unsaved).toBe(0)
  })
})

describe('what waits to be looked up', () => {
  it("answers that are not as many as the questions are nobody's: none of them is taken", async () => {
    const { name, names, writes, store } = await namedRig()
    name('r1', 'first', 'K-014')
    await names[0]?.answer(failure('service_busy', { retryAfterSeconds: 0 }))
    name('r2', 'first', 'K-015')
    store.wake()
    const data = { resolved: [{ id: 'm15' }], stamp: 's' }
    await names[1]?.answer({ ok: true, data })
    expect(writes).toHaveLength(0)
    expect(problemsOf(store)).toEqual([
      ['r1', 'program_error', 'K-014'],
      ['r2', 'program_error', 'K-015'],
    ])
  })

  it.each(['not_found', 'forbidden'] as const)(
    '%s: it is not the record that is gone; it can be tried again',
    async (code) => {
      const { name, names, answerAll, commits, store } = await namedRig()
      name('r1', 'first', 'K-014')
      await names[0]?.answer(failure(code))
      expect(problemsOf(store)).toEqual([['r1', 'lookup_closed', 'K-014']])
      store.retry(firstOf(store))
      await answerAll()
      expect(commits).toHaveLength(1)
    },
  )

  it('without a connection it waits, and goes on by itself', async () => {
    const { name, names, answerAll, state, store, clock, commits } = await namedRig()
    name('r1', 'first', 'K-014')
    name('r2', 'first', 'K-015')
    await names[0]?.answer(failure('network_error'))
    expect(state('r1', 'first')).toBe('waiting')
    expect(store.seen()).toMatchObject({ isOffline: true, waiting: 2 })
    await clock.pass(SECOND)
    await answerAll()
    expect(store.seen()).toMatchObject({ isOffline: false, unsaved: 0 })
    expect(commits).toHaveLength(2)
  })

  it('a busy server is asked again when it says so; one that fails five times is told of', async () => {
    const { name, names, clock, store, answerAll, commits } = await namedRig()
    name('r1', 'first', 'K-014')
    await names[0]?.answer(failure('service_busy', { retryAfterSeconds: 3 }))
    await clock.pass(2 * SECOND)
    expect(names).toHaveLength(1)
    await clock.pass(SECOND)
    for (let i = 1; i <= 5; i += 1) {
      await names.at(-1)?.answer(failure('internal_error'))
      await clock.pass(15 * SECOND)
    }
    expect(names).toHaveLength(6)
    expect(problemsOf(store)).toEqual([['r1', 'server_error', 'K-014']])
    store.retry(firstOf(store))
    await answerAll()
    expect(commits).toHaveLength(1)
  })

  it('a page that is loaded again goes on with it, beside what was typed beside it', async () => {
    const first = await namedRig({ drawing: 'd1' })
    first.name('r1', 'drawing', 'DR-2')
    first.name('r1', 'part', 'P-01')
    first.name('r2', 'part', 'P-02')
    first.name('r3', 'tags', 'T1; T2', [null, 't2'])
    const next = await first.again()
    // Nobody has read the table yet.
    expect(next.store.seen().unsaved).toBe(4)
    await next.answerAll()
    expect(next.records.get('r1')?.fields).toMatchObject({ drawing: 'd2', part: 'p21' })
    expect(next.records.get('r2')?.fields).toMatchObject({ drawing: 'd1', part: 'p12' })
    expect(next.records.get('r3')?.fields.tags?.toSorted()).toEqual(['t1', 't2'])
    expect(next.store.seen().unsaved).toBe(0)
  })

  it('no name of a record is kept in the tab, only what was typed and ids', async () => {
    const { store, storage } = await namedRig()
    store.lookUp(
      { record: 'r1', view: { id: 'v', type: 't', columns: [], spots: [] }, spot: NAMED.part },
      {
        text: 'P',
        shown: 'P-01',
        look: { path: 'part', of: 'link', parts: [{ text: 'P', id: 'p11' }] },
      },
    )
    const kept = Array.from({ length: storage.length }, (_, i) =>
      storage.getItem(storage.key(i) ?? ''),
    )
    expect(kept.join()).toContain('p11')
    expect(kept.join()).not.toContain('P-01')
  })

  it('half a day later it is asked first; somebody else signed in: nothing is said of it', async () => {
    const { name, names, clock, store, session, answerAll, commits } = await namedRig()
    session.person = 'person-2'
    name('r1', 'first', 'K-01')
    await names[0]?.answer()
    expect(store.seen()).toMatchObject({ halted: 'person_changed', problems: [], unsaved: 1 })
    session.person = 'person-1'
    await clock.pass(13 * HOUR)
    store.resume()
    expect(store.seen().halted).toBe('left_over')
    store.resume()
    await answerAll()
    expect(commits).toHaveLength(0)
    expect(problemsOf(store)).toEqual([['r1', 'link_not_found', 'K-01']])
  })
})
