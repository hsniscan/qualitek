import { describe, expect, it } from 'vitest'
import type { DrawnCell } from './writes-seen.ts'
import { firstOf, problemsOf } from './test-held.ts'
import { namedRig, NAMED, type NamedRig } from './test-names.ts'
import { failure } from './test-writes.ts'

// One of the list was taken (decision 0024, sections 3 and 4): 'K-01' was typed to find K-015. The name is not kept
// in the tab, and what was typed may be the number of another one.

const SECOND = 1000
const cellOf = ({ store }: NamedRig): DrawnCell | undefined =>
  store.seen().cellAt('r1', NAMED.first)

describe('a record that was chosen, after the page is loaded again', () => {
  it('is known to be chosen, and the server is asked what it is called', async () => {
    const first = await namedRig()
    first.choose('r1', 'first', 'K-01', 'm15')
    first.choose('r2', 'second', 'K-0', 'm14')
    expect(cellOf(first)).toMatchObject({ shown: 'K-015', isChosen: true })
    expect(first.kinds).toHaveLength(0)
    const next = await first.again()
    expect(cellOf(next)).toMatchObject({ text: 'K-01', isChosen: true })
    expect(cellOf(next)?.shown).toBeUndefined()
    // What waits to be written does not wait for that.
    expect(next.writes).toHaveLength(2)
    expect(next.kinds[0]?.asked).toEqual({ field: 'makers[0]', for: 'write', ids: ['m15'] })
    await next.kinds[0]?.answer()
    expect(cellOf(next)?.shown).toBe('K-015')
    expect(next.kinds[1]?.asked).toMatchObject({ field: 'makers[1]', ids: ['m14'] })
    await next.answerAll()
    expect(next.records.get('r1')?.fields.makers).toEqual(['m15', null])
    expect(next.store.seen().unsaved).toBe(0)
  })

  it('is called by its name in the question too, when somebody else has written there', async () => {
    const first = await namedRig()
    first.choose('r1', 'first', 'K-01', 'm15')
    const next = await first.again()
    next.byOther('r1', { makers: ['m14', null] })
    next.refresh()
    await next.answerAll()
    expect(problemsOf(next.store)).toEqual([['r1', 'cell', 'K-01']])
    expect(next.store.seen().problems[0]?.cells[0]?.shown).toBe('K-015')
    next.store.insist(firstOf(next.store))
    await next.answerAll()
    expect(next.records.get('r1')?.fields.makers).toEqual(['m15', null])
  })

  it('a number that was typed is what it is: nobody is asked', async () => {
    const first = await namedRig()
    first.name('r1', 'first', 'K-01')
    await first.answerAll()
    const next = await first.again()
    expect(next.kinds).toHaveLength(0)
    expect(cellOf(next)?.isChosen).toBeUndefined()
  })
})

describe('what a chosen record is called, when the rights change', () => {
  it('is asked anew, and an answer from before is not taken', async () => {
    const all = await namedRig()
    all.choose('r1', 'first', 'K-01', 'm15')
    all.store.forgetRead()
    expect(cellOf(all)?.shown).toBeUndefined()
    all.store.forgetRead()
    await all.kinds[0]?.answer()
    expect(cellOf(all)?.shown).toBeUndefined()
    expect(all.kinds).toHaveLength(2)
    await all.kinds[1]?.answer()
    expect(cellOf(all)?.shown).toBe('K-015')
  })

  it('is not said to this person any more: asked once, and never in a circle', async () => {
    const all = await namedRig()
    all.choose('r1', 'first', 'K-01', 'm15')
    all.store.forgetRead()
    await all.kinds[0]?.answer({ ok: true, data: { options: [], hasMore: false, stamp: 's' } })
    expect(all.kinds).toHaveLength(1)
    all.store.forgetRead()
    await all.kinds[1]?.answer(failure('internal_error'))
    expect(all.kinds).toHaveLength(2)
    expect(cellOf(all)).toMatchObject({ text: 'K-01', isChosen: true })
  })

  it('without a connection it is asked again once there is one, also when nothing else waits', async () => {
    const all = await namedRig()
    all.choose('r1', 'first', 'K-01', 'm15')
    await all.writes[0]?.answer(failure('field_read_only'))
    all.store.forgetRead()
    await all.kinds[0]?.answer(failure('network_error'))
    expect(all.kinds).toHaveLength(1)
    await all.clock.pass(SECOND)
    expect(all.kinds).toHaveLength(2)
    await all.answerAll()
    expect(cellOf(all)?.shown).toBe('K-015')
  })
})
