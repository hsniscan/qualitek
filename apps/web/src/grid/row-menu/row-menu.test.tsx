import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
// Loaded with the test: their first press need not wait for them.
import '../history/HistoryPanel.tsx'
import type { RowActs } from '../row-acts.ts'
import {
  all,
  cellAt,
  click,
  focusIn,
  hand,
  heading,
  press,
  query,
  scrollBy,
  setupGrid,
} from '../test-support.tsx'
import {
  box,
  openWoods,
  placeOf,
  settle,
  typeInto,
  WOODS,
  type Woods,
  type WoodsOptions,
} from '../write/test-table.tsx'
import './RowMenu.tsx'

// The menu of a row (decision 0023, NK-3 §1): three ways to it, of the row they chose and of no other, once; and what is
// typed while it is open goes into no cell.

setupGrid()
installDialogDouble()

const done: string[] = []
const one =
  (id: string, label: string, isApart?: true): RowActs =>
  (row) => [{ id, label, ...(isApart ? { isApart } : {}), run: () => done.push(`${id} ${row.id}`) }]
const history = {
  ask: (record: string) => {
    done.push(`history ${record}`)
    return Promise.resolve({ kind: 'failed' } as const)
  },
  timeZone: 'UTC',
}
const acts: RowActs = (row) => (row.can?.delete === true ? one('delete', 'Sil', true)(row) : [])
beforeEach(() => {
  done.length = 0
})

async function open(options: WoodsOptions = {}): Promise<Woods> {
  const woods = await openWoods({ ...options, panel: { history, rowActs: acts, ...options.panel } })
  await act(() => vi.dynamicImportSettled())
  await settle()
  return woods
}
const at = (row: number, name = 'Boy'): HTMLElement => cellAt(row, placeOf(name))
const menu = (): HTMLElement | null => document.querySelector('[role="menu"]')
const items = (): readonly HTMLElement[] => [...(menu()?.querySelectorAll('button') ?? [])]
const names = (): readonly string[] => items().map((one) => one.textContent)
const number = (): string | undefined =>
  menu()?.querySelector('.row-menu-number')?.textContent.split(' / ').at(-1)
/** With the other button of the mouse. Whether the browser is left to show its own menu. */
function other(element: Element): boolean {
  hand('pointerdown', element, { button: 2 })
  hand('pointerup', element, { button: 2 })
  return asked(element, { pointerType: 'mouse', button: 2 })
}
function asked(
  element: Element,
  { pointerType, ...init }: MouseEventInit & { readonly pointerType?: string },
): boolean {
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ...init })
  act(() => {
    element.dispatchEvent(Object.assign(event, pointerType === undefined ? {} : { pointerType }))
  })
  return !event.defaultPrevented
}
const opener = (): HTMLElement | undefined => all('.row-acts')[0]
const key = (name: string, held: KeyboardEventInit = {}): KeyboardEvent => press(name, held)

describe('the ways to it', () => {
  it('the other button of the mouse: the cell is chosen, and the menu is of its row', async () => {
    await open()
    click(at(1))
    expect(other(at(3))).toBe(false)
    expect([number(), names()]).toEqual(['3', ['Geçmiş', 'Sil']])
    expect(document.activeElement).toBe(items()[0])
    expect(query('.grid-row[data-row="3"] [tabindex="0"]')).toBe(at(3))
  })

  it.each([
    ['Shift+F10', 'F10', { shiftKey: true }],
    ['the key for menus', 'ContextMenu', {}],
  ])(
    '%s: at the cell they are in, once though the browser asks for its own as well',
    async (_n, name, held) => {
      await open()
      click(at(2))
      expect(key(name, held).defaultPrevented).toBe(true)
      expect(number()).toBe('2')
      const first = menu()
      // told of where the focus is by now
      expect(asked(document.activeElement ?? document.body, { pointerType: '' })).toBe(false)
      expect(all('[role="menu"]')).toEqual([first])
    },
  )

  it('a browser that tells only of the menu and not of the key opens it as well', async () => {
    await open()
    click(at(2))
    expect(asked(at(2), { pointerType: '' })).toBe(false)
    expect(number()).toBe('2')
  })

  it('the button under the table, which closes it too', async () => {
    await open()
    expect(opener()).toBeUndefined()
    click(at(4))
    const press_ = (): void => {
      hand('pointerdown', opener() ?? document.body)
      click(opener() ?? document.body)
    }
    press_()
    expect([number(), opener()?.getAttribute('aria-expanded')]).toEqual(['4', 'true'])
    press_()
    expect([menu(), focusIn()]).toEqual([null, 'A4 · Boy'])
  })

  it('has what this person may do with that row, and nothing grey', async () => {
    await open({ canDelete: false })
    other(at(3))
    expect(names()).toEqual(['Geçmiş'])
    expect(menu()?.querySelector('hr')).toBeNull()
  })

  it('others stand before the history, and what cannot be mistaken stands apart', async () => {
    const both: RowActs = (row) => [
      ...one('change', 'Değiştir')(row),
      ...one('delete', 'Sil', true)(row),
    ]
    await open({ panel: { rowActs: both } })
    other(at(3))
    expect(names()).toEqual(['Değiştir', 'Geçmiş', 'Sil'])
    expect(menu()?.querySelector('hr')?.nextElementSibling?.textContent).toBe('Sil')
  })
})

describe('where there is none', () => {
  it('a heading, an open cell, beside the rows: the menu of the browser stays', async () => {
    await open()
    click(at(2))
    expect(other(heading('Boy'))).toBe(true)
    click(at(2))
    press('F2')
    expect(other(box() ?? document.body)).toBe(true)
    // with the key, of which the browser alone tells
    press('Shift')
    expect(asked(box() ?? document.body, { pointerType: '' })).toBe(true)
    expect(key('F10', { shiftKey: true }).defaultPrevented).toBe(false)
    expect(box()).not.toBeNull()
    press('Escape')
    expect(other(query('.grid-scroller'))).toBe(true)
    expect(menu()).toBeNull()
  })

  it('a table in which nothing can be done with a row', async () => {
    await openWoods()
    expect(other(at(2))).toBe(true)
    expect([menu(), opener()]).toEqual([null, undefined])
  })

  it('a finger that rests on the table, or a pen: nothing comes of it', async () => {
    await open()
    click(at(2))
    for (const by of ['touch', 'pen'] as const) {
      hand('pointerdown', at(3), { by })
      expect(asked(at(3), { pointerType: by })).toBe(true)
      hand('pointercancel', at(3), { by })
    }
    // one that does not say what it is by
    hand('pointerdown', at(3), { by: 'touch' })
    expect(asked(at(3), {})).toBe(true)
    expect(menu()).toBeNull()
  })

  it('a row that is deleted, on its way, or no record yet: no menu at all', async () => {
    const woods = await open({
      view: {
        ...WOODS,
        create: { label: { tr: 'Ağaç' }, carry: [], preset: [] },
      },
    })
    woods.deletedInWindow(3)
    expect([other(at(3)), menu(), opener()]).toEqual([false, null, undefined])
    scrollBy({ top: 400 * 28 })
    const coming = query('.grid-row.is-coming')
    expect([other(coming), menu()]).toEqual([false, null])
    await woods.answerRows()
    click(all('button').find((one) => one.textContent === 'Yeni Ağaç') ?? document.body)
    typeInto('N1')
    press('Escape')
    const draft = query('.grid-row.is-new [tabindex="0"]')
    expect([other(draft), menu(), opener()]).toEqual([false, null, undefined])
  })
})

describe('while it is open', () => {
  it('no letter goes into a cell; Escape and Tab lead back to it, and typing goes on there', async () => {
    const woods = await open()
    for (const way of ['Escape', 'Tab']) {
      other(at(3))
      press('9')
      press('Delete')
      expect(box()).toBeNull()
      press(way)
      expect([menu(), focusIn()]).toEqual([null, 'A3 · Boy'])
    }
    press('9')
    expect(box()?.value).toBe('9')
    press('Escape')
    expect(woods.sent).toEqual([])
  })

  it('what was typed into an open cell is written when the menu takes the focus', async () => {
    const woods = await open()
    click(at(2))
    press('7')
    act(() => {
      box()?.blur()
    })
    other(at(3))
    await settle()
    expect(woods.sent.map(({ record, changes }) => [record, changes])).toEqual([
      ['tree-2', { height: 7 }],
    ])
    expect(number()).toBe('3')
  })

  it('a press on another row chooses that one, and one beside the table leads back', async () => {
    await open()
    other(at(3))
    hand('pointerdown', at(5))
    hand('pointerup', at(5))
    hand('click', at(5))
    expect([menu(), focusIn()]).toEqual([null, 'A5 · Boy'])
    other(at(3))
    hand('pointerdown', document.body)
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    document.body.dispatchEvent(down)
    expect([menu(), focusIn(), down.defaultPrevented]).toEqual([null, 'A3 · Boy', true])
    // onto something that takes the focus itself it goes
    other(at(3))
    hand('pointerdown', query('#before'))
    const onto = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    query('#before').dispatchEvent(onto)
    expect([menu(), onto.defaultPrevented]).toEqual([null, false])
  })

  it('the other button on another row opens it there', async () => {
    await open()
    other(at(3))
    other(at(5))
    expect([number(), all('[role="menu"]').length]).toEqual(['5', 1])
  })

  it('goes with the arrows from one to the next, and a key that is held down does it once', async () => {
    await open()
    other(at(3))
    const now = (): string | null | undefined => document.activeElement?.textContent
    press('ArrowDown')
    expect(now()).toBe('Sil')
    press('ArrowDown')
    expect(now()).toBe('Geçmiş')
    press('ArrowUp')
    expect(now()).toBe('Sil')
    press('Home')
    expect(now()).toBe('Geçmiş')
    press('End')
    expect(now()).toBe('Sil')
    expect(press('Enter', { repeat: true }).defaultPrevented).toBe(true)
    expect(press('Enter').defaultPrevented).toBe(false)
  })
})

describe('it is of the record it was opened on', () => {
  it('also when the list is read again under it and that stands elsewhere', async () => {
    const woods = await open()
    other(at(3))
    woods.insertAbove(900)
    await woods.renew()
    expect(number()).toBe('3')
    click(items()[1] ?? document.body)
    expect(done).toEqual(['delete tree-3'])
    expect(menu()).toBeNull()
  })

  it('goes when that has left the list, and nothing is done with the one in its place', async () => {
    const woods = await open()
    other(at(3))
    await woods.list(500, (row) => row + 100)
    await settle()
    expect([menu(), done]).toEqual([null, []])
    expect(document.activeElement).toBe(query('[role="grid"]'))
  })

  it('goes when it was deleted meanwhile', async () => {
    const woods = await open()
    other(at(3))
    woods.deletedInWindow(3)
    expect(menu()).toBeNull()
    expect(focusIn()).toBe('A3 Silindi · Boy')
  })

  it('goes when the window has another size: it would stand beside nothing', async () => {
    await open()
    other(at(3))
    expect(menu()).not.toBeNull()
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(menu()).toBeNull()
  })

  it('says what may be done as it is known by now', async () => {
    await open()
    other(at(3))
    click(items()[0] ?? document.body)
    await settle()
    expect(done).toEqual(['history tree-3'])
    expect(document.querySelector('dialog[open]')).not.toBeNull()
  })
})

describe('where it stands', () => {
  const box_ = (left: number, top: number, width: number, height: number): DOMRect =>
    DOMRect.fromRect({ x: left, y: top, width, height })
  it('at the pointer, and never over the edge of the window', async () => {
    await open()
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(400)
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(600)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(150)
    const place = (x: number, y: number): readonly string[] => {
      press('Escape')
      hand('pointerdown', at(3), { button: 2 })
      asked(at(3), { pointerType: 'mouse', button: 2, clientX: x, clientY: y })
      const { left = '', top = '' } = menu()?.style ?? {}
      return [left, top]
    }
    expect(place(100, 100)).toEqual(['100px', '100px'])
    expect(place(390, 590)).toEqual(['192px', '440px'])
    press('Escape')
    // over its button
    const button = opener()
    if (button === undefined) throw new Error('no button')
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(box_(20, 300, 120, 44))
    click(button)
    expect([menu()?.style.left, menu()?.style.top]).toEqual(['20px', '150px'])
  })
})
