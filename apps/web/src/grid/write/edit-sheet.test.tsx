import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { all, cellAt, click, press, query, scrollBy, setupGrid } from '../test-support.tsx'
import { add, open as openRows } from './test-new-rows.ts'
import { box, openWoods, placeOf, settle, standsAt, typeInto, type Woods } from './test-table.tsx'

// An open cell on a screen that is touched (decision 0024, section 1): a sheet at the foot of it, with the same
// box and the same rules as in the table.

setupGrid()
installDialogDouble()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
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
/** Longer than the two touches of one finger are apart. */
const LATER_MS = 350
const pass = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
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
    pass(LATER_MS)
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
    // Longer than its buttons are held: it is still where the cell was.
    vi.spyOn(performance, 'now').mockReturnValue(1_400)
    pass(400)
    expect(touch(sheet(), 'mousedown').defaultPrevented).toBe(true)
    touch(sheet())
    expect(sheet()).not.toBeNull()
    touch(oak())
    touch(button('Vazgeç'))
    expect(sheet()).not.toBeNull()
    // Later it is meant.
    vi.spyOn(performance, 'now').mockReturnValue(1_600)
    pass(200)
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
  })
})

describe('a sheet that has just come under the finger', () => {
  const BUTTONS = ['Önceki hücre', 'Sonraki hücre', 'Vazgeç', 'Kaydet'] as const
  const dimmed = (): readonly string[] =>
    BUTTONS.filter((name) => button(name).getAttribute('aria-disabled') === 'true')

  /** Every way a finger opens one, onto the title that is returned. */
  const WAYS: Readonly<Record<string, () => Promise<string>>> = {
    '"Hücreye git"': async () => {
      withFinger()
      await openWoods()
      open(2, 'Boy')
      typeInto('geniş')
      click(button('Kaydet'))
      click(query('.write-problems'))
      click(all('.problem-actions button')[0] ?? document.body)
      return '2 · Boy'
    },
    'a cell': async () => {
      await openWoods()
      open(2, 'Boy')
      return '2 · Boy'
    },
    'the button for a new row, where the table is wide': async () => {
      withFinger()
      await openRows()
      add()
      return 'Ağaç no'
    },
  }
  for (const [name, way] of Object.entries(WAYS))
    it(`by ${name}: none of its buttons takes the second touch, nor what is beside it`, async () => {
      const title = await way()
      expect(inSheet('h2')).toContain(title)
      const stands = inSheet('h2')
      pass(LATER_MS - 1)
      expect(dimmed()).toEqual(BUTTONS)
      for (const one of BUTTONS) {
        tap(button(one))
        expect(inSheet('h2')).toBe(stands)
      }
      tap(sheet() ?? document.body)
      expect(inSheet('h2')).toBe(stands)
      expect(document.activeElement).toBe(box())
      pass(1)
      expect(dimmed()).toEqual([])
      tap(button('Vazgeç'))
      expect(sheet()).toBeNull()
    })

  const pine = (): Element => {
    const found = [...(sheet()?.querySelectorAll('li') ?? [])].find(
      (one) => one.textContent === 'Çam',
    )
    if (found === undefined) throw new Error('not in the list')
    return found
  }
  it('nor does what is in its list: that would write a value', async () => {
    const woods = await openWoods()
    open(2, 'Tür')
    pass(LATER_MS - 1)
    tap(pine())
    await settle()
    expect([inSheet('h2'), woods.sent.length]).toEqual(['2 · Tür', 0])
    pass(1)
    tap(pine())
    await settle()
    expect(sheet()).toBeNull()
    expect(changes(woods)).toEqual([['tree-2', { species: 'pine' }]])
  })

  it('a touch on what is wrong there leaves the focus in the box', async () => {
    await openWoods()
    open(2, 'Boy')
    typeInto('geniş')
    click(button('Kaydet'))
    tap(at(2, 'Boy'))
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => {
      sheet()?.querySelector('.edit-sheet-problem')?.dispatchEvent(event)
    })
    expect(event.defaultPrevented).toBe(true)
  })

  it('the way back closes it at once: that is no second touch', async () => {
    const woods = await openWoods()
    open(2, 'Boy')
    act(() => {
      sheet()?.dispatchEvent(new Event('cancel', { cancelable: true }))
    })
    expect([sheet(), standsAt()]).toEqual([null, 'A2 · Boy'])
    await settle()
    expect(woods.sent).toHaveLength(0)
  })

  it('it is held as well where Enter has led to a row that came later: it opens by itself then', async () => {
    const woods = await openWoods()
    const height = parseFloat(query('.grid-scroller').style.getPropertyValue('--grid-row'))
    scrollBy({ top: 195 * height })
    const coming = Number(query('.grid-row.is-coming').dataset['row'])
    open(coming - 1, 'Tür')
    press('Enter')
    expect(sheet()).toBeNull()
    await woods.answerRows()
    expect([inSheet('h2'), dimmed()]).toEqual([`${String(coming)} · Tür`, BUTTONS])
    tap(pine())
    await settle()
    expect(woods.sent).toHaveLength(0)
    pass(LATER_MS)
    tap(pine())
    await settle()
    expect(changes(woods)).toEqual([[`tree-${String(coming)}`, { species: 'pine' }]])
  })

  it('its arrows are not held again: they are pressed one after the other, as fast as one likes', async () => {
    await openWoods({ writable: () => ['height', 'note', 'last'] })
    open(2, 'Boy')
    pass(LATER_MS)
    tap(button('Sonraki hücre'))
    expect([inSheet('h2'), dimmed()]).toEqual(['2 · Açıklama', []])
    tap(button('Sonraki hücre'))
    expect(inSheet('h2')).not.toBe('2 · Açıklama')
    tap(button('Önceki hücre'))
    tap(button('Önceki hücre'))
    expect(inSheet('h2')).toBe('2 · Boy')
    // Nor is the sheet that Enter leads to.
    press('Enter')
    expect([inSheet('h2'), dimmed()]).toEqual(['3 · Boy', []])
    tap(button('Vazgeç'))
    expect(sheet()).toBeNull()
  })

  it('whoever types has seen it: what they press then is done at once', async () => {
    const woods = await openWoods({ writable: () => ['height', 'note'] })
    open(2, 'Boy')
    typeInto('7')
    expect(dimmed()).toEqual([])
    tap(button('Sonraki hücre'))
    expect(inSheet('h2')).toBe('2 · Açıklama')
    tap(button('Vazgeç'))
    open(3, 'Boy')
    typeInto('8')
    tap(button('Kaydet'))
    expect(sheet()).toBeNull()
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { height: 7 }],
      ['tree-3', { height: 8 }],
    ])
  })

  it('its box is open from the first moment, with the focus, and a touch in it is one', async () => {
    await openWoods()
    open(2, 'Boy')
    expect(document.activeElement).toBe(box())
    const down = (target: Element | null): boolean => {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      act(() => {
        target?.dispatchEvent(event)
      })
      return event.defaultPrevented
    }
    // Beside it the focus would go away, and with it the keyboard of the phone.
    expect([down(box()), down(sheet())]).toEqual([false, true])
    pass(LATER_MS)
    expect(down(sheet())).toBe(false)
  })
})
