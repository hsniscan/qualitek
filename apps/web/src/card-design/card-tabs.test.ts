import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { yes } from '../table-design/test-design.ts'
import { translator } from '../messages.ts'
import { named } from '../test/fixtures.ts'
import { draftOf, placesIn } from './card-draft.ts'
import { saidText } from './card-text.ts'
import { isChanged } from './card-state.ts'
import { MOTOR, nth, opened, saved, settle, TABS, world, type World } from './test-card-design.ts'

// The page of a tab in "Kartı düzenle", without its looks: what is done from there, and what going back takes back.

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

describe('the page of a tab', () => {
  const [POWER, MOTOR_IS] = [nth('box', 5), { name: 'Motor', called: 'Motor' }]
  const POWER_IS = { name: 'Güç', called: 'Güç' }
  const tabs = ({ run }: World): unknown =>
    run.seen().draft?.tabs.map(({ key, name }) => name ?? key)
  const boxesOf = ({ run }: World, n: number): unknown =>
    run.seen().draft?.tabs[n]?.boxes.map(({ key, name }) => name ?? key)
  const start = (): Promise<World> => opened(world(TABS))

  it('goes to a tab and back, and undoes on the way what was done to its boxes from there', async () => {
    const one = await start()
    const { run } = one
    run.editTab('general', MOTOR_IS)
    run.editTab('tab_that_is_gone', MOTOR_IS)
    expect(run.seen().stage).toBe('card')
    run.choose(['power', 'load'], true)
    run.editTab(MOTOR, MOTOR_IS)
    expect([run.seen().stage, isChanged(run.seen())]).toEqual(['tab', false])
    run.turnOff(POWER, true)
    expect([run.seen().stage, run.seen().chosen]).toEqual(['tab', ['load']])
    run.edit(POWER, POWER_IS)
    expect(run.seen().stage).toBe('box')
    run.change({ name: 'Elektrik' })
    run.keep()
    expect([run.seen().stage, run.seen().editing, boxesOf(one, 2)]).toEqual([
      ...['tab', null, ['Elektrik', nth('box', 6)]],
    ])
    run.edit(nth('box', 6), { name: 'Isı', called: 'Isı' })
    run.remove()
    expect([run.seen().stage, placeOf(one, 'heat')]).toEqual(['tab', 'rest'])
    run.changeTab({ name: 'Makine', after: 'general' })
    expect(isChanged(run.seen())).toBe(true)
    run.back()
    expect(run.seen()).toMatchObject({ stage: 'card', tab: null, chosen: ['load', 'power'] })
    expect(run.seen().draft).toEqual(draftOf(TABS))
    expect(isChanged(run.seen())).toBe(false)
  })
  it('goes back from a box without what was changed there, to the tab as it was left', async () => {
    const one = await start()
    const { run } = one
    run.editTab(MOTOR, MOTOR_IS)
    run.changeTab({ name: 'Makine' })
    expect(isChanged(run.seen())).toBe(true)
    run.edit(POWER, POWER_IS)
    // The page of the box says what the tab is called by now.
    expect(tabs(one)).toEqual(['general', nth('tab', 1), 'Makine', nth('tab', 3)])
    run.change({ name: 'Elektrik' })
    run.back()
    expect(run.seen()).toMatchObject({ stage: 'tab', editing: null, tab: { name: 'Makine' } })
    expect(boxesOf(one, 2)).toEqual([POWER, nth('box', 6)])
    run.changeTab({ name: ' ' })
    run.edit(POWER, POWER_IS)
    expect(tabs(one)).toEqual(['general', nth('tab', 1), 'Makine', nth('tab', 3)])
    run.back()
    run.changeTab({ name: 'Motor', after: 'general' })
    run.keepTab()
    expect([run.seen().stage, run.seen().tab, tabs(one)]).toEqual([
      ...['card', null, ['general', MOTOR, nth('tab', 1), nth('tab', 3)]],
    ])
    // A box that is opened from the card goes back there.
    run.edit(POWER, POWER_IS)
    run.back()
    expect(run.seen().stage).toBe('card')
  })
  it('makes a new one, which is not on the card before; what was chosen is in its first box', async () => {
    const one = await start()
    const { run } = one
    run.choose(['load', 'speed'], true)
    run.newTab()
    expect(run.seen()).toMatchObject({
      stage: 'tab',
      tab: { first: { fields: ['load', 'speed'] } },
    })
    expect([isChanged(run.seen()), run.seen().draft?.tabs]).toEqual([false, draftOf(TABS).tabs])
    run.removeTab()
    run.changeTab({ name: 'motor' })
    run.keepTab()
    expect(said(one)).toEqual({ is: 'wrong', wrong: { at: 'tab', rule: 'same' } })
    run.changeTab({ name: 'Yük' })
    expect(said(one)).toBeNull()
    run.addBox()
    expect([run.seen().stage, said(one)]).toEqual([
      ...['tab', { is: 'wrong', wrong: { at: 'box', rule: 'empty' } }],
    ])
    run.changeTab({ first: { name: 'Ölçüler', fields: [] } })
    run.keepTab()
    expect(said(one)).toEqual({ is: 'bare' })
    run.changeTab({ first: { fields: ['load', 'speed'] } })
    run.keepTab()
    expect([run.seen().stage, run.seen().chosen, made(one)]).toEqual([
      ...['card', [], ['load', 'speed']],
    ])
    run.next()
    await settle()
    expect(one.asked[0]?.tabs.at(-1)).toEqual({
      ...{ id: null, label: 'Yük' },
      boxes: [{ id: null, label: 'Ölçüler', fields: ['load', 'speed'] }],
    })
  })
  it('puts another box into a new one, and goes back to before all of it', async () => {
    const one = await start()
    const { run } = one
    run.choose(['load'], true)
    run.newTab()
    run.changeTab({ name: 'Yük', after: 'general', first: { name: 'Ölçüler' } })
    run.addBox()
    expect(run.seen()).toMatchObject({ stage: 'box', chosen: [], editing: { fields: [] } })
    run.change({ name: 'Hız', fields: ['speed'] })
    run.keep()
    expect([run.seen().stage, run.seen().tab?.first, boxesOf(one, 1)]).toEqual([
      ...['tab', null, ['Ölçüler', 'Hız']],
    ])
    // It is there to go back from, and not to be removed.
    run.removeTab()
    expect(run.seen().stage).toBe('tab')
    run.changeTab({ name: 'Yükler' })
    run.keepTab()
    expect(tabs(one)).toEqual(['general', 'Yükler', nth('tab', 1), MOTOR, nth('tab', 3)])

    const other = await start()
    other.run.choose(['load'], true)
    other.run.newTab()
    other.run.changeTab({ name: 'Yük', first: { name: 'Ölçüler' } })
    other.run.addBox()
    other.run.back()
    expect(isChanged(other.run.seen())).toBe(true)
    other.run.back()
    expect(other.run.seen()).toMatchObject({ stage: 'card', chosen: ['load'] })
    expect(other.run.seen().draft).toEqual(draftOf(TABS))
  })
  it('does not keep one that nothing is in', async () => {
    const one = await start()
    const { run } = one
    run.editTab(nth('tab', 3), { name: 'Belge', called: 'Belge' })
    run.edit(nth('box', 7), { name: 'Rapor', called: 'Rapor' })
    run.change({ fields: [] })
    run.keep()
    run.keepTab()
    expect([run.seen().stage, said(one)]).toEqual(['tab', { is: 'bare' }])
    run.removeTab()
    expect(tabs(one)).toEqual(['general', nth('tab', 1), MOTOR])
  })
  it('is left alone where all its boxes were put elsewhere from there: the card says that it goes', async () => {
    const one = await start()
    const { run } = one
    run.editTab(nth('tab', 3), { name: 'Belge', called: 'Belge' })
    run.edit(nth('box', 7), { name: 'Rapor', called: 'Rapor' })
    run.change({ tab: 'general' })
    run.keep()
    run.keepTab()
    expect([run.seen().stage, said(one)]).toEqual(['card', null])
    expect(isChanged(run.seen())).toBe(true)
    // Of a new one nothing would be left to see.
    run.newTab()
    run.changeTab({ name: 'Boş', first: { name: 'İlk', fields: ['load'] } })
    run.addBox()
    run.back()
    const first = run.seen().draft?.tabs.at(-1)?.boxes[0]?.key ?? ''
    run.edit(first, { name: 'İlk', called: '' })
    run.change({ tab: 'general' })
    run.keep()
    run.keepTab()
    expect([run.seen().stage, said(one)]).toEqual(['tab', { is: 'bare' }])
  })
  it('removes one, but not where a box of it would meet another of its name', async () => {
    const one = await start()
    const { run } = one
    run.editTab(MOTOR, MOTOR_IS)
    run.edit(POWER, POWER_IS)
    run.change({ name: 'Yeri' })
    run.keep()
    run.removeTab()
    expect([run.seen().stage, said(one)]).toEqual([
      ...['tab', { is: 'met', boxes: [{ key: POWER, label: { name: 'Yeri' } }] }],
    ])
    run.edit(POWER, { name: 'Yeri', called: 'Güç' })
    run.change({ name: 'Güç' })
    run.keep()
    run.removeTab()
    expect([run.seen().stage, tabs(one)]).toEqual([
      ...['card', ['general', nth('tab', 1), nth('tab', 3)]],
    ])
    expect(placeOf(one, 'power')).toBe(POWER)
  })
  it('does not read the card anew under them, but once they are back: what was done goes over', async () => {
    const one = await start()
    const { run } = one
    const [later, id] = [saved(TABS), (key: string): string => key.replace('_000', '_a1b')]
    one.server.design = later
    run.editTab(MOTOR, MOTOR_IS)
    run.renewed()
    run.open()
    run.edit(POWER, POWER_IS)
    run.change({ name: 'Elektrik' })
    run.keep()
    await settle()
    expect([one.counts.reads, run.seen().stage]).toEqual([1, 'tab'])
    run.changeTab({ name: 'Makine', after: 'general' })
    run.keepTab()
    await settle()
    expect([one.counts.reads, run.seen().design]).toEqual([2, later])
    expect(tabs(one)).toEqual(['general', 'Makine', id(nth('tab', 1)), id(nth('tab', 3))])
    expect(boxesOf(one, 1)).toEqual(['Elektrik', id(nth('box', 6))])
    expect(said(one)).toMatchObject({ is: 'carried', lostTabs: [] })
  })
  it('does not take the tab away from under them while an answer is on its way', async () => {
    const one = await start()
    let answer = (): void => undefined
    one.designs.push(
      new Promise((resolve) => {
        answer = () => {
          resolve(yes(saved(TABS)))
        }
      }),
    )
    one.run.renewed()
    await settle()
    one.run.newTab()
    answer()
    await settle()
    expect(one.run.seen()).toMatchObject({ stage: 'tab', design: { baseVersionId: 'version-1' } })
  })
})

describe('what is said of a tab', () => {
  const words = { t: translator('tr'), locale: 'tr' as const }
  it('names the boxes it cannot be removed for, and the tabs that were lost on the way', () => {
    const boxes = [{ key: 'box_a', label: named('Yeri') }]
    expect(saidText({ is: 'met', boxes }, words)).toContain('bu adda bir başlık var: Yeri.')
    const lostTabs = ['Motor', 'Motor', 'Belge'].map((name) => ({ key: name, label: named(name) }))
    const text = saidText(
      { is: 'carried', lost: [], lostBoxes: [], lostTabs, isAgain: false },
      words,
    )
    expect(text).toContain('Şu sekmelerde yaptığınız yeni karta taşınamadı: Motor, Belge.')
    expect(saidText({ is: 'bare' }, words)).toContain('Bu sekmede hiç bilgi yok.')
  })
})
