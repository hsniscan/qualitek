import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  currentLocation,
  currentState,
  guardLeaving,
  holdBack,
  keepInEntry,
  onEntryChange,
  stepBack,
  writeCard,
} from './routing.ts'

// The entry of the history a card writes (decision 0032, section 4): two keep something in it, and neither takes away
// what is the other's.

const CARD = { depth: 1 }
const TABLE = { search: 'A-7' }
let stops: readonly (() => void)[] = []
beforeEach(() => {
  window.history.replaceState({ table: TABLE }, '', '/table?sort=x')
})
afterEach(() => {
  for (const stop of stops) stop()
  stops = []
})
const popped = (): Promise<void> =>
  new Promise((resolve) => {
    window.addEventListener('popstate', () => setTimeout(resolve), { once: true, capture: true })
  })

describe('writeCard', () => {
  it('adds an entry with the query and what the table kept, and asks nobody', () => {
    const guard = vi.fn(() => true)
    const told: string[] = []
    stops = [guardLeaving(guard), onEntryChange((how) => told.push(how))]
    const { length } = window.history
    writeCard('/table/r/1', CARD, { replace: false })
    expect(window.history.length).toBe(length + 1)
    expect(currentLocation()).toBe('/table/r/1?sort=x')
    expect(currentState()).toEqual({ table: TABLE, card: CARD })
    expect(guard).not.toHaveBeenCalled()
    expect(told).toEqual(['card'])
  })

  it('writes over the entry it is at, and takes only its own away', () => {
    writeCard('/table/r/1', CARD, { replace: false })
    const { length } = window.history
    writeCard('/table/r/2', { depth: 2 }, { replace: true })
    expect(currentState()).toEqual({ table: TABLE, card: { depth: 2 } })
    writeCard('/table', null, { replace: true })
    expect(currentState()).toEqual({ table: TABLE })
    expect(window.history.length).toBe(length)
  })
})

describe('keepInEntry', () => {
  it('leaves the card where it is, also when the table has nothing to keep any more', () => {
    writeCard('/table/r/1', CARD, { replace: false })
    keepInEntry('?sort=y', { table: { search: 'B' } })
    expect(currentState()).toEqual({ table: { search: 'B' }, card: CARD })
    keepInEntry('', null)
    expect(currentState()).toEqual({ card: CARD })
    expect(currentLocation()).toBe('/table/r/1')
  })
})

describe('while something holds the page', () => {
  it('a step back leaves the page at the card that was opened meanwhile', async () => {
    let isBack: () => void = () => undefined
    const heard = new Promise<void>((resolve) => {
      isBack = resolve
    })
    stops = [
      holdBack(() => {
        isBack()
      }),
    ]
    writeCard('/table/r/1', CARD, { replace: false })
    window.history.back()
    await heard
    expect(currentLocation()).toBe('/table/r/1?sort=x')
    expect(currentState()).toEqual({ table: TABLE, card: CARD })
  })

  it('a step of the program is not taken back, and pressed twice it is one', async () => {
    const back = vi.fn()
    writeCard('/table/r/1', CARD, { replace: false })
    writeCard('/table/r/2', CARD, { replace: false })
    stops = [holdBack(back)]
    const heard = popped()
    stepBack(1)
    stepBack(1)
    await heard
    expect(currentLocation()).toBe('/table/r/1?sort=x')
    expect(back).not.toHaveBeenCalled()
  })
})
