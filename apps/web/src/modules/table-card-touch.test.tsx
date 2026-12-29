import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { layOutGrids } from '../grid/test-support.tsx'
import { typeInto } from '../grid/write/test-table.tsx'
import { click, goBack, ok, setupDom } from '../test/harness.tsx'
import { installDialogDouble } from '../test/dialog-double.ts'
import { onScreen, WIDE } from '../test/screen.ts'
import {
  asked,
  box,
  card,
  dataOf,
  later,
  openCard,
  press,
  step,
  updateOf,
  value,
  writable,
} from './test-card-writes.ts'
import { cardAddress, cardOf, liftId, liftServer, TABLE, type LiftServer } from './test-lifts.ts'

// A value of the card pressed with a finger (decision 0032, "Parça T": Y10): the sheet of the table, over the card.

vi.setConfig({ testTimeout: 30_000 })
setupDom()
layOutGrids()
installDialogDouble()
let server: LiftServer
beforeEach(() => {
  onScreen(375, true)
  server = liftServer()
})

const sheet = (): HTMLDialogElement | null => document.querySelector('dialog.edit-sheet')
const title = (): string | null | undefined => sheet()?.querySelector('h2')?.textContent
const button = (name: string): HTMLElement => {
  const found = [...(sheet()?.querySelectorAll<HTMLElement>('button') ?? [])].find(
    (one) => (one.getAttribute('aria-label') ?? one.textContent) === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
const down = (element: Element, pointerType: string): void => {
  act(() => {
    const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true })
    element.dispatchEvent(Object.assign(event, { pointerType }))
  })
}
const tap = async (element: Element | null, pointerType = 'touch'): Promise<void> => {
  if (element === null) throw new Error('nothing to touch')
  down(element, pointerType)
  await click(element as HTMLElement)
}
const cancel = (): void => {
  act(() => {
    sheet()?.dispatchEvent(new Event('cancel', { cancelable: true }))
  })
}

describe('a value of the card touched with a finger (Y10)', () => {
  it('opens the sheet of the table over the card, which has the whole screen', async () => {
    await openCard(server)
    expect(card().className).toContain('is-full')
    await tap(value('note'))
    expect(title()).toBe('A0 · Not')
    expect(card().contains(sheet())).toBe(true)
    expect(box().value).toBe('not 0')
    expect(document.activeElement).toBe(box())
  })

  it('"Kaydet" writes; "Vazgeç" writes nothing; both lead back to the value', async () => {
    const api = await openCard(server)
    await tap(value('note'))
    typeInto('yeni')
    // The keyboard of the phone was put away: the focus is in the box no more.
    act(() => {
      box().blur()
    })
    await click(button('Kaydet'))
    await later()
    expect(sheet()).toBeNull()
    expect(server.lifts[0]?.note).toBe('yeni')
    expect(document.activeElement).toBe(value('note'))
    await tap(value('note'))
    typeInto('olmaz')
    await click(button('Vazgeç'))
    await later()
    expect(document.activeElement).toBe(value('note'))
    expect(asked(api, updateOf('lift', liftId(0)))).toBe(1)
  })

  it('a mouse on the same screen opens the box in its place, a finger on a wide one the sheet', async () => {
    onScreen(WIDE)
    await openCard(server)
    expect(card().className).not.toContain('is-full')
    await tap(value('note'), 'mouse')
    expect(sheet()).toBeNull()
    await press('Escape')
    await tap(value('note'))
    expect(title()).toBe('A0 · Not')
  })

  it('a program that reads the screen aloud presses without a finger: on a phone it is the sheet too', async () => {
    await openCard(server)
    await click(value('note') as HTMLElement)
    expect(title()).toBe('A0 · Not')
    await press('Escape')
    // A key of a keyboard is no finger.
    act(() => {
      value('note')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await click(value('note') as HTMLElement)
    expect(sheet()).toBeNull()
    expect(box().value).toBe('not 0')
  })

  it('its arrows go through the values of the card in their order, and it stays open', async () => {
    await openCard(server)
    await tap(value('note'))
    typeInto('bir')
    await click(button('Sonraki alan'))
    await later()
    expect(title()).toBe('A0 · Sır')
    expect(server.lifts[0]?.note).toBe('bir')
    // Come to with an arrow: its buttons are not held again.
    expect(button('Önceki alan').getAttribute('aria-disabled')).not.toBe('true')
    typeInto('iki')
    await click(button('Önceki alan'))
    await later()
    expect(title()).toBe('A0 · Not')
    expect(server.lifts[0]?.secret).toBe('iki')
    await click(button('Sonraki alan'))
    await click(button('Sonraki alan'))
    await later()
    expect(sheet()).toBeNull()
    expect(document.activeElement).toBe(value('secret'))
  })

  it('back closes the sheet and writes what is in it, and only then the card', async () => {
    window.history.pushState(null, '', TABLE)
    window.history.pushState(null, '', TABLE)
    await openCard(server)
    const address = window.location.pathname
    await tap(value('note'))
    typeInto('geri')
    // The page takes the step back before anybody hears of it.
    act(() => {
      window.history.back()
    })
    await later()
    expect(sheet()).toBeNull()
    expect(server.lifts[0]?.note).toBe('geri')
    expect(window.location.pathname).toBe(address)
    expect(address).toBe(cardAddress('lift', liftId(0)))
    expect(document.activeElement).toBe(value('note'))
    await step(goBack)
    expect(window.location.pathname).toBe(TABLE)
    expect(document.querySelector('.record-card')).toBeNull()
  })

  it('said to the window itself it is the same; Esc drops the box and leaves the card', async () => {
    const api = await openCard(server)
    await tap(value('note'))
    typeInto('geri')
    cancel()
    await later()
    expect(sheet()).toBeNull()
    expect(server.lifts[0]?.note).toBe('geri')
    await tap(value('note'))
    typeInto('olmaz')
    await press('Escape')
    expect(sheet()).toBeNull()
    expect(card().querySelector('h2')?.textContent).toBe('A0')
    expect(asked(api, updateOf('lift', liftId(0)))).toBe(1)
  })

  it('the second of two quick touches presses nothing that has come to lie there', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    await openCard(server)
    await tap(value('note'))
    const place = sheet()?.closest('[data-value]') as HTMLElement
    place.getBoundingClientRect = () => new DOMRect(20, 600, 300, 40)
    vi.spyOn(performance, 'now').mockReturnValue(1_450)
    // Longer than its buttons are held: it is still where the value was.
    await later()
    await later()
    const touch = (clientX: number, clientY: number): void => {
      act(() => {
        const at = { bubbles: true, cancelable: true, clientX, clientY }
        button('Vazgeç').dispatchEvent(new MouseEvent('click', at))
      })
    }
    touch(150, 620)
    expect(sheet()).not.toBeNull()
    touch(150, 400)
    expect(sheet()).toBeNull()
    vi.restoreAllMocks()
  })

  it('"Geçmiş" writes what is in the box and opens the history of the card', async () => {
    await openCard(server)
    await tap(value('note'))
    typeInto('önce')
    await click(button('Geçmiş'))
    await later()
    expect(sheet()).toBeNull()
    expect(server.lifts[0]?.note).toBe('önce')
    expect(card().querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('Geçmiş')
    expect(card().contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(card())
  })

  it('has no such button where the card has no history', async () => {
    const own = writable(server)[cardOf('lift')]
    await openCard(server, {
      [cardOf('lift')]: async (body) => {
        const data = await dataOf(own, body)
        const tabs = (data['tabs'] as { readonly id: string }[]).filter(
          ({ id }) => id !== 'history',
        )
        return ok({ ...data, tabs })(undefined)
      },
    })
    await tap(value('note'))
    expect(button('Kaydet')).toBeDefined()
    expect(sheet()?.textContent).not.toContain('Geçmiş')
  })
})
