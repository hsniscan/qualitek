import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { all, cellAt, click, press, query, setupGrid } from '../test-support.tsx'
import { box, openWoods, placeOf, settle, standsAt, typeInto, type Woods } from './test-table.tsx'

// An open cell on a screen that is touched (decision 0024, section 1): a sheet at the foot of it, with the same
// box and the same rules as in the table.

setupGrid()
installDialogDouble()
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const at = (row: number, name: string): HTMLElement => cellAt(row, placeOf(name))
const changes = ({ sent }: Woods): readonly unknown[] =>
  sent.map((one) => [one.record, one.changes])
const sheet = (): HTMLDialogElement | null => document.querySelector('dialog.edit-sheet')
const inSheet = (selector: string): string =>
  sheet()?.querySelector(selector)?.textContent.trim() ?? 'not there'
const button = (name: string): HTMLElement => {
  const found = [...(sheet()?.querySelectorAll<HTMLElement>('button') ?? [])].find(
    (one) => (one.getAttribute('aria-label') ?? one.textContent) === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
function tap(element: Element): void {
  act(() => {
    const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true })
    element.dispatchEvent(Object.assign(event, { pointerType: 'touch' }))
  })
  click(element)
}
const open = (row: number, name: string): void => {
  tap(at(row, name))
  tap(at(row, name))
}

/** A screen without a mouse. */
const withFinger = (): void => {
  vi.stubGlobal('matchMedia', (asked: string) =>
    Object.assign(new EventTarget(), { matches: asked === '(pointer: coarse)' }),
  )
}

describe('the sheet', () => {
  it('opens at the second touch and says of which record and column it is', async () => {
    await openWoods({ values: () => ({ height: 3, tree_no: 'A2' }) })
    tap(at(2, 'Boy'))
    expect(sheet()).toBeNull()
    tap(at(2, 'Boy'))
    expect(inSheet('h2')).toBe('2 · Boy')
    expect(inSheet('.edit-sheet-head + p')).toBe('Koru 0')
    expect(box()?.value).toBe('3')
    expect(document.activeElement).toBe(box())
    // A browser says of two quick touches that they were a double click.
    act(() => {
      at(2, 'Boy').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    expect(sheet()).not.toBeNull()
    expect(box()?.getAttribute('inputmode')).toBe('decimal')
  })

  it('"Kaydet" writes and stays on the cell, "Vazgeç" writes nothing', async () => {
    const woods = await openWoods()
    open(2, 'Boy')
    typeInto('7,5')
    click(button('Kaydet'))
    expect(sheet()).toBeNull()
    expect(standsAt()).toBe('A2 · Boy')
    await settle()
    open(3, 'Boy')
    typeInto('9')
    click(button('Vazgeç'))
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { height: 7.5 }]])
    expect(sheet()).toBeNull()
  })

  it('its arrows write and go to the next cell that can be written, and it stays open', async () => {
    const woods = await openWoods({ writable: () => ['height', 'note', 'last'] })
    open(2, 'Boy')
    typeInto('7')
    click(button('Sonraki hücre'))
    expect(inSheet('h2')).toBe('2 · Açıklama')
    typeInto('bir')
    click(button('Önceki hücre'))
    expect(inSheet('h2')).toBe('2 · Boy')
    press('Enter')
    expect(inSheet('h2')).toBe('3 · Boy')
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { height: 7 }],
      ['tree-2', { note: 'bir' }],
    ])
  })

  it('an option that is begun is written with "Kaydet", and one that is touched at once', async () => {
    const woods = await openWoods()
    open(2, 'Tür')
    typeInto('me')
    click(button('Kaydet'))
    open(3, 'Tür')
    const pine = [...(sheet()?.querySelectorAll('li') ?? [])].find((li) => li.textContent === 'Çam')
    tap(pine ?? document.body)
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { species: 'oak' }],
      ['tree-3', { species: 'pine' }],
    ])
  })

  it('what is wrong stands in it, and not a second time beside the cell', async () => {
    await openWoods()
    open(2, 'Boy')
    typeInto('geniş')
    click(button('Kaydet'))
    expect(query('.cell-tip').textContent).toContain('Bu bir sayı değil.')
    tap(at(2, 'Boy'))
    expect(inSheet('.edit-sheet-problem')).toContain('Bu bir sayı değil.')
    expect(document.querySelector('.cell-tip')).toBeNull()
    expect(document.getElementById(box()?.getAttribute('aria-describedby') ?? '')).not.toBeNull()
  })

  it('stays when the keyboard is put away; beside it is written, and so it is with the way back; Esc is not', async () => {
    const woods = await openWoods()
    open(2, 'Boy')
    typeInto('7')
    act(() => {
      box()?.blur()
    })
    expect(box()?.value).toBe('7')
    const cancel = (): void => {
      act(() => {
        sheet()?.dispatchEvent(new Event('cancel', { cancelable: true }))
      })
    }
    cancel()
    expect(sheet()).toBeNull()
    await settle()
    open(2, 'Boy')
    typeInto('8')
    click(sheet() ?? document.body)
    expect(sheet()).toBeNull()
    await settle()
    open(2, 'Boy')
    typeInto('9')
    // On one of its buttons: the browser says the same after the key.
    button('Vazgeç').focus()
    press('Escape')
    cancel()
    expect(sheet()).toBeNull()
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { height: 7 }],
      ['tree-2', { height: 8 }],
    ])
  })

  it('says how to go back without a key that a phone has not', async () => {
    withFinger()
    await openWoods()
    open(2, 'Boy')
    typeInto('geniş')
    click(button('Kaydet'))
    expect(query('.cell-tip').textContent).toContain('hücreyi açıp “Vazgeç” deyin.')
    tap(at(2, 'Boy'))
    expect(inSheet('.edit-sheet-problem')).toContain('Eski değer duruyor: 3 m. “Vazgeç” ona döner.')
    expect(document.body.textContent).not.toContain('Esc')
  })

  it('is what the way from the list of problems opens for a finger, and not the box in the table', async () => {
    withFinger()
    await openWoods()
    open(2, 'Boy')
    typeInto('geniş')
    click(button('Kaydet'))
    click(query('.write-problems'))
    click(all('.problem-actions button')[0] ?? document.body)
    expect(inSheet('h2')).toBe('2 · Boy')
    expect(box()?.value).toBe('geniş')
  })

  it('stands on the keyboard of the phone, and is no higher than the room above it', async () => {
    const view = Object.assign(new EventTarget(), { height: 700, offsetTop: 0, scale: 1 })
    vi.stubGlobal('visualViewport', view)
    vi.stubGlobal('innerHeight', 700)
    await openWoods()
    open(2, 'Boy')
    const room = (): readonly string[] =>
      ['--sheet-room', '--sheet-under'].map((name) => sheet()?.style.getPropertyValue(name) ?? '')
    expect(room()).toEqual(['700px', '0px'])
    act(() => {
      view.height = 380
      view.dispatchEvent(new Event('resize'))
    })
    expect(room()).toEqual(['380px', '320px'])
  })
})

describe('two quick touches on the cell somebody stands on', () => {
  /** The cell lies under the sheet: what is touched there now is a part of that. */
  function laidOut(): (target: Element | null, type?: string) => MouseEvent {
    const cell = at(2, 'Tür')
    cell.getBoundingClientRect = () => new DOMRect(100, 600, 120, 40)
    return (target, type_ = 'click') => {
      const event = new MouseEvent(type_, {
        ...{ bubbles: true, cancelable: true, clientX: 150, clientY: 620 },
      })
      act(() => {
        target?.dispatchEvent(event)
      })
      return event
    }
  }
  const oak = (): Element | null => sheet()?.querySelector('li') ?? null

  it('open the sheet and leave it open: the second presses nothing that has come to lie there', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    const woods = await openWoods()
    tap(at(2, 'Tür'))
    const touch = laidOut()
    tap(at(2, 'Tür'))
    vi.spyOn(performance, 'now').mockReturnValue(1_250)
    expect(touch(sheet(), 'mousedown').defaultPrevented).toBe(true)
    touch(sheet())
    expect(sheet()).not.toBeNull()
    touch(oak())
    touch(button('Vazgeç'))
    expect(sheet()).not.toBeNull()
    // Later it is meant.
    vi.spyOn(performance, 'now').mockReturnValue(1_600)
    touch(oak())
    expect(sheet()).toBeNull()
    await settle()
    expect(changes(woods)).toHaveLength(1)
  })

  it('elsewhere, or once something is typed, a touch is what it is', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
    await openWoods()
    tap(at(2, 'Tür'))
    const touch = laidOut()
    tap(at(2, 'Tür'))
    typeInto('me')
    touch(sheet())
    expect(sheet()).toBeNull()
    tap(at(2, 'Tür'))
    click(button('Vazgeç'))
    expect(sheet()).toBeNull()
  })
})
