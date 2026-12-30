import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardDesign } from '../api/card-design-client.ts'
import { MOST_AGAIN } from '../table-design/agreed-change.ts'
import { no, yes } from '../table-design/test-design.ts'
import { placesIn } from './card-draft.ts'
import { isChanged } from './card-state.ts'
import {
  arrangeSome,
  CHECKS,
  box,
  DESIGN,
  EFFECT,
  LONG,
  MOTOR,
  nth,
  opened,
  PAPERS,
  saved,
  settle,
  summed,
  TABS,
  world,
  type World,
} from './test-card-design.ts'

// "Kartı düzenle" without its looks: which request goes when, and what becomes of what was arranged.

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

const said = ({ run }: World): unknown => run.seen().said
const placeOf = ({ run }: World, name: string): string | null | undefined => {
  const { draft } = run.seen()
  return draft === null ? undefined : placesIn(draft).get(name)
}
/** What the new box "Ölçüler" of the draft holds; undefined: there is none. */
const made = ({ run }: World): readonly string[] | undefined =>
  run
    .seen()
    .draft?.tabs.flatMap(({ boxes }) => boxes)
    .find(({ name }) => name === 'Ölçüler')?.fields
const ids = ({ asked }: World): number => new Set(asked.map(({ id }) => id)).size
const agree = async (one: World, ms = 0): Promise<void> => {
  one.run.agree()
  await settle(ms)
}
/** Without this field: it was closed to them, or taken away. */
const without = (design: CardDesign, name: string): CardDesign => ({
  ...design,
  tabs: design.tabs.map((tab) => ({
    ...tab,
    boxes: tab.boxes.map((one) => ({
      ...one,
      fields: one.fields.filter((field) => field.name !== name),
    })),
  })),
})
const LATER = saved(DESIGN)

describe('arranging', () => {
  it('begins with the card as everybody has it, and nothing to lose', async () => {
    const one = world()
    expect([one.run.seen().isReading, one.run.seen().draft]).toEqual([true, null])
    await opened(one)
    expect(one.run.seen()).toMatchObject({ stage: 'card', isReading: false, design: DESIGN })
    expect(isChanged(one.run.seen())).toBe(false)
  })

  it('goes from what is chosen to where it goes, to a name, and back to the card', async () => {
    const one = await opened()
    const { run } = one
    run.where()
    expect(run.seen().stage).toBe('card')
    run.choose(['load', 'doors'], true)
    expect(run.seen().chosen).toEqual(['load'])
    expect(isChanged(run.seen())).toBe(false)
    run.where()
    run.move('box_that_is_gone')
    run.nameNew('tab_that_is_gone')
    expect(run.seen().stage).toBe('where')
    run.nameNew('general')
    run.write({ boxName: 'Yeri' })
    expect(isChanged(run.seen())).toBe(true)
    run.make()
    expect([run.seen().stage, said(one)]).toEqual([
      'name',
      { is: 'wrong', wrong: { at: 'box', rule: 'same' } },
    ])
    run.write({ boxName: 'Ölçüler' })
    expect(said(one)).toBeNull()
    run.back()
    expect(run.seen()).toMatchObject({ stage: 'where', naming: null, chosen: ['load'] })
    run.move(nth('box', 1))
    expect(run.seen()).toMatchObject({ stage: 'card', chosen: [] })
    expect([placeOf(one, 'load'), isChanged(run.seen())]).toEqual([nth('box', 1), true])
    run.choose(['load', 'hall'], true)
    run.choose(['hall'], false)
    run.hide()
    expect([placeOf(one, 'load'), placeOf(one, 'hall')]).toEqual([null, nth('box', 1)])
    expect(one.asked).toEqual([])
  })

  it('puts a tab beside another one, and says of a box that cannot be in one where it is not', async () => {
    const one = await opened(world(TABS))
    const { run } = one
    const keys = (): readonly string[] => run.seen().draft?.tabs.map(({ key }) => key) ?? []
    run.putTab(PAPERS, 'general')
    expect(keys()).toEqual(['general', PAPERS, CHECKS, MOTOR])
    run.putTab('general', MOTOR)
    run.putTab(PAPERS, 'tab_that_is_gone')
    expect(keys()).toEqual(['general', PAPERS, CHECKS, MOTOR])
    run.edit(nth('box', 7), { name: 'Rapor', called: 'Rapor' })
    run.change({ name: 'Yeri' })
    run.keep()
    run.put(nth('box', 7), { tab: 'general', at: 0 })
    expect(said(one)).toMatchObject({
      ...{ is: 'not_put', box: { label: { name: 'Yeri' } }, tab: { label: null } },
    })
    run.putTab(PAPERS, MOTOR)
    expect([said(one), isChanged(run.seen())]).toEqual([null, true])
    // Not while it is asked what it would do.
    run.next()
    run.putTab(PAPERS, 'general')
    expect(keys()).toEqual(['general', CHECKS, MOTOR, PAPERS])
  })

  it('closes a box, and lets go of what was chosen in it', async () => {
    const one = await opened()
    one.run.choose(['hall', 'load'], true)
    one.run.turnOff(nth('box', 1), true)
    expect(one.run.seen().chosen).toEqual(['load'])
    expect(isChanged(one.run.seen())).toBe(true)
    one.run.turnOff(nth('box', 1), false)
    one.run.turnOff('custom', true)
    expect(isChanged(one.run.seen())).toBe(false)
  })

  it('goes to the page of a box and back: with what was changed there, or without it', async () => {
    const one = await opened()
    const { run } = one
    const [PLACE, was] = [nth('box', 1), { name: 'Yeri', called: 'Yeri' }]
    run.edit('rest', was)
    run.edit('box_that_is_gone', was)
    run.editNew('tab_that_is_gone')
    expect(run.seen().stage).toBe('card')
    run.edit(PLACE, was)
    expect(run.seen()).toMatchObject({
      stage: 'box',
      editing: { fields: ['hall', 'shaft', 'floor'] },
    })
    expect(isChanged(run.seen())).toBe(false)
    run.change({ name: 'Yapım' })
    expect(isChanged(run.seen())).toBe(true)
    run.keep()
    expect([run.seen().stage, said(one)]).toEqual([
      'box',
      { is: 'wrong', wrong: { at: 'box', rule: 'same' } },
    ])
    run.back()
    expect([run.seen().editing, isChanged(run.seen())]).toEqual([null, false])
    run.edit(PLACE, was)
    run.change({ isOff: true })
    run.keep()
    run.next()
    await settle()
    expect(one.asked[0]?.tabs[0]?.boxes[0]).toEqual({
      ...{ id: PLACE, off: true, fields: ['hall', 'shaft', 'floor'] },
    })
  })

  it('removes a box, but neither a table nor one that is always there', async () => {
    const one = await opened()
    const { run } = one
    run.edit(nth('box', 3), { name: 'Alan doors', called: 'Alan doors' })
    run.remove()
    expect(run.seen().stage).toBe('box')
    run.back()
    run.edit(nth('box', 1), { name: 'Yeri', called: 'Yeri' })
    run.remove()
    expect([run.seen().stage, placeOf(one, 'hall')]).toEqual(['card', 'rest'])
  })

  it('lets go of what is chosen and comes to stand in a closed box, whatever was done', async () => {
    const [PLACE, was] = [nth('box', 1), { name: 'Yeri', called: 'Yeri' }]
    const kept = await opened()
    kept.run.choose(['hall', 'load', 'colour'], true)
    kept.run.edit(PLACE, was)
    kept.run.change({ isOff: true, fields: ['hall', 'shaft', 'floor', 'load'] })
    kept.run.keep()
    expect(kept.run.seen().chosen).toEqual(['colour'])
    const removed = await opened()
    removed.run.turnOff('rest', true)
    removed.run.choose(['hall', 'built'], true)
    removed.run.edit(PLACE, was)
    removed.run.remove()
    expect(removed.run.seen().chosen).toEqual(['built'])
    const read = await opened()
    read.run.choose(['hall', 'built'], true)
    read.server.design = {
      ...LATER,
      tabs: LATER.tabs.map((tab) => ({
        ...tab,
        boxes: tab.boxes.map((one, n) =>
          tab.id === 'general' && n === 0 ? { ...one, off: true as const } : one,
        ),
      })),
    }
    read.run.renewed()
    await settle()
    expect(read.run.seen().chosen).toEqual(['built'])
  })

  it('does not take the box away from under them while an answer is on its way', async () => {
    const one = await opened()
    let answer = (): void => undefined
    one.designs.push(
      new Promise((resolve) => {
        answer = () => {
          resolve(yes(LATER))
        }
      }),
    )
    one.run.renewed()
    await settle()
    one.run.edit(nth('box', 1), { name: 'Yeri', called: 'Yeri' })
    answer()
    await settle()
    expect(one.run.seen()).toMatchObject({ stage: 'box', design: { baseVersionId: 'version-1' } })
    one.server.design = LATER
    one.run.back()
    await settle()
    expect(one.run.seen().design).toBe(LATER)
  })

  it('reads nothing again at the page of a box, though it could not be read before', async () => {
    const one = await opened()
    one.designs.push(no('internal_error'))
    one.run.renewed()
    await settle()
    expect(one.run.seen().unread).toMatchObject({ code: 'internal_error' })
    one.server.design = LATER
    one.run.edit(nth('box', 2), { name: 'Yapım', called: 'Yapım' })
    one.run.change({ fields: ['built', 'maker', 'speed'] })
    one.run.open()
    await settle()
    expect([one.counts.reads, one.run.seen().design]).toEqual([2, DESIGN])
    one.run.keep()
    expect(placeOf(one, 'speed')).toBe(nth('box', 2))
    one.run.open()
    await settle()
    expect([one.run.seen().design, placeOf(one, 'speed')]).toEqual([
      LATER,
      LATER.tabs[0]?.boxes[1]?.id,
    ])
  })

  it('does not read the card anew under the page of a box, but once that is left', async () => {
    const one = await opened()
    one.run.edit(nth('box', 1), { name: 'Yeri', called: 'Yeri' })
    one.run.renewed()
    await settle()
    expect(one.counts.reads).toBe(1)
    one.run.back()
    await settle()
    expect(one.counts.reads).toBe(2)
  })

  it('is left alone where the project is of before the rules of today', async () => {
    const one = await opened(world({ ...DESIGN, isOutdated: true }))
    one.run.choose(['load'], true)
    one.run.next()
    await settle()
    expect([one.run.seen().chosen, one.asked]).toEqual([[], []])
  })

  it('asks for nothing where nothing would be another', async () => {
    const one = await opened()
    one.run.next()
    await settle()
    expect([said(one), one.asked]).toEqual([{ is: 'as_it_is' }, []])
  })

  it('says why the card could not be read, and reads it once more', async () => {
    const one = world()
    one.designs.push(no('internal_error'))
    await opened(one)
    expect(one.run.seen()).toMatchObject({ design: null, unread: { code: 'internal_error' } })
    await opened(one)
    expect(one.run.seen()).toMatchObject({ design: DESIGN, unread: null })
  })
})

describe('saving', () => {
  it('goes only once the summary was shown, and as it was asked for', async () => {
    const one = await opened()
    arrangeSome(one)
    await agree(one)
    expect(one.asked).toEqual([])
    one.run.next()
    await agree(one)
    expect(one.asked.map(({ confirmed }) => confirmed)).toEqual([false])
    expect(one.run.seen()).toMatchObject({ stage: 'effect', effect: EFFECT, said: null })
    await agree(one)
    expect(one.asked[1]).toEqual({ ...one.asked[0], confirmed: true })
    const patchId = one.asked[0]?.id
    expect(one.run.seen()).toMatchObject({
      ...{ stage: 'done', draft: null, effect: null },
      done: { was: 'arranged', patchId, effect: EFFECT, newTab: null },
    })
    expect([isChanged(one.run.seen()), one.counts.changes]).toEqual([false, 1])
  })

  it('leads to the new tab by its name', async () => {
    const one = await opened()
    one.run.choose(['load'], true)
    one.run.where()
    one.run.nameNew(null)
    one.run.write({ tabName: 'Ölçü ', boxName: 'Ölçüler' })
    one.run.make()
    one.run.next()
    await settle()
    await agree(one)
    expect(one.run.seen().done?.newTab).toBe('Ölçü')
  })

  it('keeps the draft while they go back, and is the same request as long as it is the same card', async () => {
    const one = await summed()
    one.run.back()
    expect([one.run.seen().stage, made(one)]).toEqual(['card', ['load', 'speed']])
    one.run.next()
    await settle()
    expect(ids(one)).toBe(1)
    one.run.back()
    one.run.choose(['colour'], true)
    one.run.hide()
    one.run.next()
    await settle()
    expect(ids(one)).toBe(2)
  })

  it('says why it was refused, and keeps the draft', async () => {
    const one = await opened()
    arrangeSome(one)
    one.answers.push(no('definition_outdated'))
    one.run.next()
    await settle()
    expect(one.run.seen()).toMatchObject({ stage: 'card', said: { is: 'refused', by: 'asking' } })
    one.run.next()
    await settle()
    one.answers.push(no('table_change_limit_reached'))
    await agree(one)
    expect(one.run.seen()).toMatchObject({ stage: 'effect', said: { is: 'refused', by: 'saving' } })
    expect(made(one)).toEqual(['load', 'speed'])
  })
})

describe('an answer that is lost', () => {
  it('is said, and the same request is sent again: it is done once', async () => {
    const one = await summed()
    one.answers.push(no('network_error'), no('network_error'))
    await agree(one, LONG)
    expect(one.run.seen()).toMatchObject({
      ...{ stage: 'effect', isUnsettled: true, work: null },
      said: { is: 'unknown', by: 'saving' },
    })
    one.run.back()
    expect(one.run.seen().stage).toBe('effect')
    await agree(one)
    expect([ids(one), one.run.seen().stage, one.run.seen().isUnsettled]).toEqual([1, 'done', false])
  })
})

describe('a card that somebody else has changed meanwhile', () => {
  it('two arrange it for the first time: the draft goes over to the other ids, and the summary is shown again', async () => {
    const one = await summed()
    one.server.design = LATER
    one.answers.push(no('definition_changed'))
    await agree(one)
    expect(one.asked.map(({ confirmed }) => confirmed)).toEqual([false, true, false])
    expect(one.run.seen()).toMatchObject({
      ...{ stage: 'effect', work: null },
      said: { is: 'carried', lost: [], lostBoxes: [], lostTabs: [], isAgain: true },
    })
    const [first, , last] = one.asked
    expect(last?.baseVersionId).toBe('version-2')
    expect(last?.id).not.toBe(first?.id)
    expect(last?.tabs[0]?.boxes.map(({ id, fields }) => [id, fields.length])).toEqual([
      ...(LATER.tabs[0]?.boxes ?? []).slice(0, 3).map(({ id, fields }) => [id, fields.length]),
      ...[
        [null, 2],
        ['rest', 1],
        ['custom', 1],
      ],
    ])
    await agree(one)
    expect(one.run.seen().stage).toBe('done')
  })

  it('and it is the same card: the summary is shown again for all that', async () => {
    const one = await summed()
    one.server.design = { ...DESIGN, baseVersionId: 'version-2' }
    one.answers.push(no('definition_changed'))
    await agree(one)
    expect([one.run.seen().stage, said(one)]).toEqual(['effect', { is: 'again' }])
    expect(one.asked.at(-1)).toMatchObject({ confirmed: false, baseVersionId: 'version-2' })
  })

  it('says what could not be put where they wanted it', async () => {
    const one = await opened()
    one.run.choose(['load'], true)
    one.run.where()
    one.run.move(nth('box', 2))
    one.run.choose(['hall'], true)
    one.run.hide()
    const [general, checks] = LATER.tabs
    if (general === undefined || checks === undefined) throw new Error('no tabs')
    const [place, , doors] = general.boxes
    if (place === undefined || doors === undefined) throw new Error('no boxes')
    const rest = box('rest', null, ['load', 'speed', 'colour', 'built', 'maker'])
    const boxes = [place, doors, rest, { id: 'custom', label: null, fields: [] }]
    one.server.design = { ...LATER, tabs: [{ ...general, boxes }, checks] }
    one.answers.push(no('definition_changed'))
    one.run.next()
    await settle()
    const lost = [DESIGN.tabs[0]?.boxes[3]?.fields[0]]
    expect(said(one)).toEqual({ is: 'carried', lost, lostBoxes: [], lostTabs: [], isAgain: false })
    expect([placeOf(one, 'load'), placeOf(one, 'hall')]).toEqual(['rest', null])
  })

  it('is told on the card itself where that is read anew', async () => {
    const one = await opened()
    arrangeSome(one)
    one.run.choose(['colour'], true)
    one.server.design = LATER
    one.run.renewed()
    await settle()
    expect(said(one)).toEqual({
      is: 'carried',
      lost: [],
      lostBoxes: [],
      lostTabs: [],
      isAgain: false,
    })
    expect([made(one), one.run.seen().chosen]).toEqual([['load', 'speed'], ['colour']])
  })

  it('is not read while they say where, but once they are back', async () => {
    const one = await opened()
    one.run.choose(['load'], true)
    one.run.where()
    one.server.design = LATER
    one.run.renewed()
    await settle()
    expect(one.counts.reads).toBe(1)
    one.run.move(nth('box', 2))
    await settle()
    expect([one.counts.reads, placeOf(one, 'load')]).toEqual([2, LATER.tabs[0]?.boxes[1]?.id])
  })

  it('does not take the boxes away from under them while an answer is on its way', async () => {
    const one = await opened()
    let answer = (): void => undefined
    one.designs.push(
      new Promise((resolve) => {
        answer = () => {
          resolve(yes(LATER))
        }
      }),
    )
    one.run.renewed()
    await settle()
    one.run.choose(['load'], true)
    one.run.where()
    answer()
    await settle()
    expect(one.run.seen().design).toBe(DESIGN)
    one.server.design = LATER
    one.run.move(nth('box', 2))
    await settle()
    expect(placeOf(one, 'load')).toBe(LATER.tabs[0]?.boxes[1]?.id)
  })

  it('and they have done the same: there is nothing left to ask for', async () => {
    const one = await opened()
    one.run.choose(['load'], true)
    one.run.hide()
    const later = without(LATER, 'load')
    one.server.design = { ...later, hidden: [...later.hidden, { name: 'load', label: {} }] }
    one.answers.push(no('definition_changed'))
    one.run.next()
    await settle()
    expect(one.run.seen()).toMatchObject({ stage: 'card', work: null, said: { is: 'as_it_is' } })
  })

  it('again and again: that is said in the end, and the draft is still there', async () => {
    const one = await opened()
    arrangeSome(one)
    one.answers.push(...Array.from({ length: 9 }, () => no('definition_changed')))
    one.run.next()
    await settle(LONG)
    expect(one.asked).toHaveLength(MOST_AGAIN + 1)
    expect(one.run.seen()).toMatchObject({
      ...{ stage: 'card', work: null },
      said: { is: 'refused', error: { code: 'definition_changed' } },
    })
    expect(made(one)).toEqual(['load', 'speed'])
  })
})

describe('rights that have become others', () => {
  it.each(['asking', 'saving'])('are read anew while %s, and the draft stays', async (work) => {
    const one = await opened()
    arrangeSome(one)
    one.server.design = without(DESIGN, 'load')
    if (work === 'saving') {
      one.run.next()
      await settle()
    }
    one.answers.push(no('validation_failed'))
    if (work === 'saving') one.run.agree()
    else one.run.next()
    await settle()
    expect(one.asked.at(-1)).toMatchObject({ confirmed: false, baseVersionId: 'version-1' })
    expect(made(one)).toEqual(['speed'])
    expect(one.run.seen()).toMatchObject({
      ...{ stage: 'effect', work: null },
      said: { is: 'carried', lost: [], lostBoxes: [], lostTabs: [], isAgain: work === 'saving' },
    })
  })

  it('and the server refuses it for good: that is said, and not asked for ever', async () => {
    const one = await summed()
    one.answers.push(...Array.from({ length: 9 }, () => no('validation_failed')))
    await agree(one, LONG)
    expect(one.asked).toHaveLength(MOST_AGAIN + 3)
    expect(one.run.seen()).toMatchObject({
      ...{ stage: 'card', work: null },
      said: { is: 'refused', error: { code: 'validation_failed' } },
    })
    expect(made(one)).toEqual(['load', 'speed'])
  })

  it.each(['forbidden', 'not_found'] as const)(
    '%s: everything that was read goes',
    async (code) => {
      const one = await summed()
      one.answers.push(no(code))
      await agree(one)
      expect(one.run.seen()).toMatchObject({
        ...{ isShut: true, design: null, draft: null, effect: null, work: null, chosen: [] },
      })
      expect(one.counts.changes).toBe(1)
      one.run.open()
      await settle()
      expect(one.counts.reads).toBe(1)
    },
  )

  it('somebody else is here by now: the page goes', async () => {
    const one = await summed()
    one.answers.push(no('person_changed'))
    await agree(one)
    expect([one.counts.others, one.run.seen().draft, one.run.seen().effect]).toEqual([
      1,
      null,
      null,
    ])
    const other = world()
    other.designs.push(no('person_changed'))
    await opened(other)
    expect(other.counts.others).toBe(1)
  })
})

describe('taking the last change back', () => {
  const done = async (): Promise<World> => {
    const one = await summed()
    await agree(one)
    return one
  }
  const last = ({ asked }: World): string => asked.at(-1)?.id ?? ''

  it('is of the change that was just saved, and of no other', async () => {
    const one = await done()
    one.run.undo('another')
    await settle()
    expect(one.reverted).toEqual([])
    one.run.undo(last(one))
    await settle()
    expect(one.reverted).toMatchObject([{ patchId: last(one) }])
    expect(one.run.seen()).toMatchObject({ stage: 'done', done: { was: 'undone' }, work: null })
    expect([one.counts.changes, one.counts.reads]).toEqual([2, 1])
    one.run.undo(last(one))
    await settle()
    expect(one.reverted).toHaveLength(1)
  })

  it('is on the page as well, where it is the last one still; what was arranged stays', async () => {
    const undo = { patchId: 'patch-1', at: '2026-12-29T18:00:00.000Z' }
    const one = await opened(world({ ...LATER, undo }))
    arrangeSome(one)
    one.server.design = { ...DESIGN, baseVersionId: 'version-3' }
    one.run.undo('patch-1')
    await settle()
    expect(one.run.seen()).toMatchObject({ stage: 'card', done: { was: 'undone' }, work: null })
    expect([made(one), one.run.seen().design?.undo]).toEqual([['load', 'speed'], null])
  })

  it('is one request, however often its answer is lost', async () => {
    const one = await done()
    one.reverts.push(no('network_error'), no('network_error'))
    one.run.undo(last(one))
    await settle(LONG)
    expect(one.run.seen()).toMatchObject({
      ...{ isUnsettled: true, said: { is: 'unknown', by: 'undoing' } },
    })
    one.run.undo(last(one))
    await settle()
    expect(new Set(one.reverted.map(({ id }) => id)).size).toBe(1)
    expect(one.run.seen()).toMatchObject({ done: { was: 'undone' }, isUnsettled: false })
  })

  it('is refused for now: the card is read that was on its way when it was asked for', async () => {
    const undo = { patchId: 'patch-1', at: '2026-12-29T18:00:00.000Z' }
    const one = await opened(world({ ...DESIGN, undo }))
    one.designs.push(new Promise(() => undefined))
    one.run.renewed()
    await settle()
    one.server.design = { ...LATER, undo }
    one.reverts.push(no('table_change_limit_reached'))
    one.run.undo('patch-1')
    await settle()
    expect(one.run.seen()).toMatchObject({
      ...{ design: { baseVersionId: 'version-2' }, isReading: false },
      said: { is: 'refused', by: 'undoing' },
    })
  })

  it('and it is not the last one any more: it is not offered again', async () => {
    const one = await done()
    one.reverts.push(no('not_latest'))
    one.run.undo(last(one))
    await settle()
    expect(one.run.seen()).toMatchObject({
      ...{ done: null, said: { is: 'refused', by: 'undoing', error: { code: 'not_latest' } } },
    })
    one.run.undo(last(one))
    await settle()
    expect(one.reverted).toHaveLength(1)
  })

  it('and the page is opened again: it begins with the card as it is by now', async () => {
    const one = await done()
    one.server.design = LATER
    one.run.open()
    await settle()
    expect(one.run.seen()).toMatchObject({ stage: 'card', design: LATER, done: null })
  })
})

it('hears nothing any more once it is stopped', async () => {
  const one = await opened()
  arrangeSome(one)
  one.run.next()
  one.run.stop()
  await settle()
  expect([one.run.seen().stage, one.run.seen().effect]).toEqual(['card', null])
})
