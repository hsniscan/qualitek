import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AddedColumn, ColumnEffect, TableDesign } from '../api/views-client.ts'
import type { ApiResult } from '../api/contract.ts'
import type { ColumnDraft } from './column-draft.ts'
import { isKept } from './design-state.ts'
import { DESIGN, no, OPENABLE, READY_LISTS, yes } from './test-design.ts'
import { at, LONG, opened, settle, world, type World } from './test-run.ts'

// What is chosen in a new column, and to whom outside the house it is opened (decision 0031, "6b-3'ün tarifi"), without
// its looks: a role gets nothing nobody has chosen, and whatever becomes of the answers there is one column.

const WITH_LISTS: TableDesign = { ...DESIGN, lists: READY_LISTS }
const summary = (part: Partial<ColumnEffect> = {}): ApiResult<AddedColumn> =>
  yes({ result: 'effect', effect: { ...OPENABLE, ...part } })
function byRole(role: string): NonNullable<ColumnEffect['outside']>[number] {
  const one = OPENABLE.outside?.find((of) => of.role === role)
  if (one === undefined) throw new Error(role)
  return one
}

async function typed(part: Partial<ColumnDraft> = {}): Promise<World> {
  const one = world()
  one.designs.push(yes(WITH_LISTS))
  await opened(one)
  one.run.begin()
  one.run.write({ label: 'Boya', type: 'text', ...part })
  return one
}
async function shown(part: Partial<ColumnDraft> = {}): Promise<World> {
  const one = await typed(part)
  one.adds.push(summary())
  one.run.next()
  await settle()
  return one
}
const openIn = ({ run }: World): readonly string[] =>
  run.seen().open.map(({ role, may }) => `${role} ${may}`)

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('a ready list', () => {
  it('is chosen on a page of its own, and what was typed is there afterwards', async () => {
    const one = await typed({ type: 'choice' })
    one.run.showLists()
    expect(one.run.seen()).toMatchObject({ stage: 'lists', picking: null })
    one.run.next()
    expect(at(one)).toMatchObject({ stage: 'lists', said: { wrong: { at: 'list' } } })
    one.run.pickList('answers')
    expect(one.run.seen().draft.list).toBeNull()
    one.run.next()
    expect(one.run.seen()).toMatchObject({
      ...{ stage: 'form', picking: null },
      draft: { label: 'Boya', type: 'choice', list: 'answers' },
    })
    one.adds.push(summary())
    one.run.next()
    await settle()
    expect(one.added.map(({ column }) => column)).toEqual([
      { label: 'Boya', type: 'choice', after: 'load', list: 'answers' },
    ])
  })

  it('is left as it was when they go back without one', async () => {
    const one = await typed({ type: 'choice', list: 'answers' })
    one.run.showLists()
    expect(one.run.seen().picking).toBe('answers')
    one.run.pickList('wear')
    one.run.back()
    expect(one.run.seen()).toMatchObject({ stage: 'form', draft: { list: 'answers' } })
  })

  it('that is gone by the time it is asked for is to be chosen again, and nothing is sent with it', async () => {
    const one = await typed({ type: 'choice', list: 'answers' })
    one.adds.push(no('definition_changed'))
    const lists = READY_LISTS.filter(({ id }) => id !== 'answers')
    one.designs.push(yes({ ...WITH_LISTS, baseVersionId: 'version-9', lists }))
    one.run.next()
    await settle()
    expect(one.added).toHaveLength(1)
    expect(at(one)).toMatchObject({ stage: 'form', said: { wrong: { at: 'list', rule: 'lost' } } })
    expect(one.run.seen().draft).toMatchObject({ label: 'Boya', list: null })
  })

  it.each([
    [{ list: 'answers' }, { at: 'list', rule: 'lost' }],
    [
      { source: 'own', options: ['Day', 'Night'].map((name) => ({ id: name, name })) },
      { at: 'options', rule: 'refused' },
    ],
  ] as const)('what the server refuses is said beside it: %o', async (part, wrong) => {
    const one = await typed({ type: 'choice', ...part })
    one.adds.push(no('validation_failed'))
    one.run.next()
    await settle()
    expect(at(one)).toMatchObject({ stage: 'form', said: { is: 'wrong', wrong } })
  })

  it('is not read anew under them while the table is', async () => {
    const one = await typed({ type: 'choice' })
    one.run.showLists()
    const before = one.reads()
    one.run.renewed()
    await settle()
    expect(one.reads()).toBe(before)
  })
})

describe('what is chosen would be missed', () => {
  it.each([
    ['a list', { label: '', list: 'answers' }],
    ['an option', { label: '', options: [{ id: 'a', name: 'Day' }] }],
  ])('%s', async (_, part) => {
    const one = await typed({ type: 'choice', label: '' })
    expect(isKept(one.run.seen())).toBe(false)
    one.run.write(part)
    expect(isKept(one.run.seen())).toBe(true)
    one.run.drop()
    expect(isKept(one.run.seen())).toBe(false)
  })
})

describe('a role outside the house', () => {
  it('has nothing of a column that was let go of when another one is added', async () => {
    const one = await shown()
    one.run.openTo('e', 'see')
    expect(openIn(one)).toHaveLength(1)
    one.run.drop()
    expect(openIn(one)).toEqual([])
    one.run.begin()
    one.run.write({ label: 'Kaplama', type: 'text' })
    one.adds.push(summary())
    one.run.next()
    await settle()
    expect(openIn(one)).toEqual([])
    one.run.agree()
    await settle()
    expect(one.added.at(-1)).not.toHaveProperty('open')
  })

  it('gets nothing nobody has chosen', async () => {
    const one = await shown()
    one.run.agree()
    await settle()
    expect(one.added.map((asked) => 'open' in asked)).toEqual([false, false])
  })

  it('gets what was chosen, which goes with the agreement and never with the question', async () => {
    const one = await shown()
    one.run.openTo('e', 'see')
    one.run.openTo('d', 'write')
    expect(one.added).toHaveLength(1)
    one.run.agree()
    await settle()
    const [asked, agreed, ...more] = one.added
    expect(more).toEqual([])
    expect(asked).not.toHaveProperty('open')
    expect(agreed).toMatchObject({
      ...{ confirmed: true, column: asked?.column },
      open: [
        { role: 'd', may: 'write' },
        { role: 'e', may: 'see' },
      ],
    })
    // The next column begins closed.
    expect([openIn(one), isKept(one.run.seen())]).toEqual([[], false])
  })

  it('is given only what this person can give', async () => {
    const one = await shown()
    one.run.openTo('e', 'write')
    one.run.openTo('f', 'see')
    one.run.openTo('nobody', 'see')
    expect(openIn(one)).toEqual([])
    one.run.openTo('e', 'see')
    one.run.openTo('e', null)
    expect(openIn(one)).toEqual([])
  })

  it('each choice is another request', async () => {
    const one = await shown()
    const [first] = one.added
    one.run.openTo('d', 'write')
    one.adds.push(no('table_change_limit_reached'))
    one.run.agree()
    await settle()
    one.run.openTo('d', 'see')
    one.adds.push(no('table_change_limit_reached'))
    one.run.agree()
    await settle()
    // The same once more is the same request.
    one.run.agree()
    await settle()
    const ids = one.added.map(({ id }) => id)
    expect(ids).toHaveLength(4)
    expect(new Set([first?.id, ids[1], ids[2]]).size).toBe(3)
    expect(ids[3]).toBe(ids[2])
  })

  it('and it stays while they go back to the form and come again', async () => {
    const one = await shown()
    one.run.openTo('d', 'write')
    one.run.back()
    expect(isKept(one.run.seen())).toBe(true)
    one.run.write({ label: 'Boya 2' })
    one.adds.push(summary())
    one.run.next()
    await settle()
    expect(openIn(one)).toEqual(['d write'])
    expect(one.added.at(-1)).not.toHaveProperty('open')
  })

  it('cannot be chosen while the column is on its way, nor while nobody knows what became of it', async () => {
    const one = await shown()
    one.run.openTo('d', 'write')
    one.adds.push(no('network_error'), no('network_error'))
    one.run.agree()
    one.run.openTo('d', 'see')
    expect(openIn(one)).toEqual(['d write'])
    await settle(LONG)
    expect(one.run.seen()).toMatchObject({ isUnsettled: true, work: null })
    one.run.openTo('d', null)
    expect(openIn(one)).toEqual(['d write'])
    one.run.agree()
    await settle(LONG)
    const agreed = one.added.filter(({ confirmed }) => confirmed)
    expect(agreed).toHaveLength(3)
    for (const again of agreed) expect(again).toEqual(agreed[0])
    expect(one.run.seen()).toMatchObject({ stage: 'list', done: { was: 'added' } })
  })
})

describe('the definition has become another one after they have chosen', () => {
  async function agreed(outside: ColumnEffect['outside']): Promise<World> {
    const one = await shown()
    one.run.openTo('d', 'write')
    one.run.openTo('e', 'see')
    one.adds.push(no('definition_changed'), summary({ outside }))
    one.designs.push(yes({ ...WITH_LISTS, baseVersionId: 'version-9' }))
    one.run.agree()
    await settle()
    return one
  }

  it('what can still be given stays, and is agreed to again', async () => {
    const one = await agreed(OPENABLE.outside)
    expect(at(one)).toEqual({ stage: 'effect', work: null, said: { is: 'again' } })
    expect(openIn(one)).toEqual(['d write', 'e see'])
    expect(one.added.map((asked) => 'open' in asked)).toEqual([false, true, false])
    one.run.agree()
    await settle()
    expect(one.added.at(-1)).toMatchObject({ baseVersionId: 'version-9', confirmed: true })
    expect(one.added.at(-1)?.open).toHaveLength(2)
  })

  it('what cannot goes, which is said, and is no part of what is agreed to then', async () => {
    const one = await agreed([{ ...byRole('d'), may: ['see'] }])
    expect(at(one).said).toMatchObject({
      ...{ is: 'unopened', isAgain: true },
      roles: [{ role: 'd' }, { role: 'e', label: { tr: 'İşveren' } }],
    })
    expect(openIn(one)).toEqual([])
    const before = one.added.at(-1)?.id
    one.run.agree()
    await settle()
    expect(one.added.at(-1)).not.toHaveProperty('open')
    expect(one.added.at(-1)?.id).not.toBe(before)
  })

  it('nor what the person themselves may not give any more: the summary is read anew', async () => {
    const one = await shown()
    one.run.openTo('d', 'write')
    one.adds.push(no('validation_failed'), summary({ outside: [{ ...byRole('d'), may: [] }] }))
    one.run.agree()
    await settle()
    expect(one.added.map(({ confirmed }) => confirmed)).toEqual([false, true, false])
    expect(at(one)).toMatchObject({ stage: 'effect', said: { is: 'unopened' } })
    expect([openIn(one), one.changes()]).toEqual([[], 0])
  })

  it('and nothing of it is left once they may change the table no more', async () => {
    const one = await shown()
    one.run.openTo('d', 'write')
    one.adds.push(no('forbidden'))
    one.run.agree()
    await settle()
    expect(one.run.seen()).toMatchObject({ isShut: true, open: [], effect: null })
  })
})
