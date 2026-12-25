import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currentState, holdBack, keepInEntry, onEntryChange } from './routing.ts'

// The back button while something lies over the page (decision 0024, section 10.7): the page stays where it is.

/** The browser is at the entry before by now, and tells of it. */
function stepBack(): void {
  window.history.replaceState({ of: 'the page before' }, '', '/before')
  window.dispatchEvent(new PopStateEvent('popstate'))
}
beforeEach(() => {
  window.history.replaceState({ place: 1 }, '', '/table?sort=x')
})
let stops: readonly (() => void)[] = []
const until = (stop: () => void): (() => void) => {
  stops = [...stops, stop]
  return stop
}
afterEach(() => {
  for (const stop of stops) stop()
  stops = []
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('holdBack', () => {
  it('takes the step back, before those hear of it that were there before', () => {
    const told: string[] = []
    until(onEntryChange(() => told.push(window.location.pathname)))
    until(holdBack(() => told.push('back')))
    stepBack()
    expect(told).toEqual(['back'])
    expect(`${window.location.pathname}${window.location.search}`).toBe('/table?sort=x')
    expect(currentState()).toEqual({ place: 1 })
  })

  it('keeps what the page has left in its entry since', () => {
    until(holdBack(() => undefined))
    keepInEntry('?sort=y', { place: 2 })
    stepBack()
    expect(window.location.search).toBe('?sort=y')
    expect(currentState()).toEqual({ place: 2 })
  })

  it('tells only the last one that holds it, and nobody once all have let go', () => {
    const told: string[] = []
    until(onEntryChange(() => told.push('left')))
    const page = until(holdBack(() => told.push('page')))
    const sheet = until(holdBack(() => told.push('sheet')))
    stepBack()
    sheet()
    stepBack()
    page()
    stepBack()
    expect(told).toEqual(['sheet', 'page', 'left'])
    expect(window.location.pathname).toBe('/before')
  })

  it('hears of it first where a window tells its listeners in the order they came in', async () => {
    // As Chrome does, whatever `capture` says.
    const add = window.addEventListener.bind(window)
    vi.spyOn(window, 'addEventListener').mockImplementation(
      (kind: string, heard: EventListenerOrEventListenerObject) => {
        add(kind, heard)
      },
    )
    vi.resetModules()
    const fresh = await import('./routing.ts')
    const told: string[] = []
    until(fresh.onEntryChange(() => told.push('the page')))
    until(fresh.holdBack(() => told.push('back')))
    stepBack()
    expect(told).toEqual(['back'])
  })

  it.each([
    ['', { place: 1 }],
    [', also when the page has left something in its own since', { place: 2 }],
  ])(
    'two steps that the browser makes one of leave the entry in between where it was%s',
    (_, state) => {
      const entries = ['/', '/projects', '/table?sort=x'].map((path) => ({
        url: `${window.location.origin}${path}`,
      }))
      let index = 2
      vi.stubGlobal('navigation', {
        entries: () => entries.map((one, i) => ({ ...one, index: i })),
        get currentEntry() {
          return { index }
        },
      })
      const pushed: (readonly [unknown, unknown])[] = []
      vi.spyOn(window.history, 'pushState').mockImplementation((state, _, address) => {
        pushed.push([state, address])
        index += 1
      })
      const told: string[] = []
      until(holdBack(() => told.push('back')))
      if (state.place === 2) keepInEntry('?sort=x', state)
      index = 0
      stepBack()
      index = 1
      stepBack()
      expect(pushed).toEqual([
        [null, '/projects'],
        [state, '/table?sort=x'],
        [state, '/table?sort=x'],
      ])
      expect(told).toEqual(['back', 'back'])
    },
  )
})
