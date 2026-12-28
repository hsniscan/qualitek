import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../test/dialog-double.ts'
import { treeId } from '../test/grid-fixtures.ts'
import './row-menu/RowMenu.tsx'
import { besides, followed, known, led, opened, show, step } from './test-card.tsx'
import {
  all,
  answer,
  cellAt,
  click,
  hand,
  openGrid,
  press,
  query,
  resizeGrid,
  rowAt,
  scrollBy,
  setupGrid,
} from './test-support.tsx'
import { box, openWoods, settle, typeInto } from './write/test-table.tsx'

// The table with a card beside it (decision 0032, section 3): what opens one, whom it follows, and that the person
// who goes through the rows from the card stays in it. The card here is a stand-in.

setupGrid()
installDialogDouble()

const cardButton = (row: number): HTMLElement => {
  const found = rowAt(row)?.querySelector<HTMLElement>('.grid-card-open')
  if (found == null) throw new Error(`no button in row ${String(row)}`)
  return found
}
const activeRow = (): string | undefined =>
  query('[role="gridcell"][tabindex="0"]').closest<HTMLElement>('[data-row]')?.dataset['row']

describe('a card is opened', () => {
  it('with the button of a row, which is chosen by the press', async () => {
    await openGrid(besides)
    const button = cardButton(3)
    expect(button.getAttribute('aria-label')).toBe('Kartı aç')
    hand('pointerdown', button)
    hand('pointerup', button)
    click(button)
    expect(opened).toEqual([treeId(3)])
    expect(activeRow()).toBe('3')
  })

  it('with Ctrl and Enter, from the menu, and at the history', async () => {
    await openGrid(besides)
    click(cellAt(2, 1))
    press('Enter', { ctrlKey: true })
    press('Enter')
    expect(opened).toEqual([treeId(2)])
    await act(() => vi.dynamicImportSettled())
    click(query('.row-acts'))
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    expect(items.map((one) => one.textContent)).toEqual(['Kartı aç', 'Geçmiş'])
    click(items[0] as HTMLElement)
    click(query('.row-history'))
    expect(opened).toEqual([treeId(2), treeId(2), `${treeId(2)} history`])
    // By its button alone they go on in the table.
    click(cardButton(2))
    expect(led).toEqual([true, true, true, false])
  })

  it('with a button that says what it is, and the key for it, while the mouse is on it', async () => {
    await openGrid(besides)
    const over = (type: string): void => {
      act(() => {
        // React hears of a pointer that enters by what it comes over.
        cardButton(3).dispatchEvent(new MouseEvent(type, { bubbles: true }))
      })
    }
    over('pointerover')
    expect(query('.grid-frame > .grid-card-tip').textContent).toBe('Kartı aç (Ctrl+Enter)')
    over('pointerout')
    expect(all('.grid-card-tip')).toEqual([])
    over('pointerover')
    click(cardButton(3))
    expect(all('.grid-card-tip')).toEqual([])
  })

  it('from nowhere without one: the table is what it was', async () => {
    await openGrid()
    expect(all('.grid-card-open')).toEqual([])
    click(cellAt(2, 1))
    press('Enter', { ctrlKey: true })
    expect(query('.grid-status').textContent).not.toContain('Kartı aç')
  })

  it('from an open cell, which is written first', async () => {
    const woods = await openWoods(besides)
    click(cellAt(1, 2))
    press('7')
    typeInto('71')
    press('Enter', { ctrlKey: true })
    expect(box()).toBeNull()
    await settle()
    expect(woods.sent).toHaveLength(1)
    expect(opened).toEqual([treeId(1)])
  })

  it('from no row that is still on its way', async () => {
    await openGrid(besides)
    scrollBy({ top: 40_000 })
    const row = Number(query('.grid-row.is-coming').dataset['row'])
    expect(rowAt(row)?.querySelector('.grid-card-open')).toBeNull()
  })
})

describe('the row somebody goes to', () => {
  it('is told once, and not when they go along it', async () => {
    await openGrid(besides)
    click(cellAt(2, 1))
    press('ArrowRight')
    press('ArrowDown')
    press('ArrowLeft')
    expect(followed).toEqual([treeId(2), treeId(3)])
  })

  it('is told again while the card is elsewhere: it may have gone back without them', async () => {
    await openGrid(besides)
    click(cellAt(2, 1))
    show(treeId(2))
    press('ArrowRight')
    expect(followed).toEqual([treeId(2)])
    show(treeId(7))
    expect(followed).toEqual([treeId(2)])
    click(cellAt(2, 2))
    expect(followed).toEqual([treeId(2), `${treeId(2)} again`])
    show(null)
    press('ArrowLeft')
    expect(followed).toHaveLength(2)
  })

  it('is told when it is there', async () => {
    const { rows } = await openGrid(besides)
    click(cellAt(2, 1))
    press('End', { ctrlKey: true })
    expect(followed).toEqual([treeId(2)])
    await answer(rows)
    expect(followed).toEqual([treeId(2), treeId(999)])
  })

  it('is told only when the cell they type in is closed', async () => {
    await openWoods(besides)
    click(cellAt(1, 2))
    press('7')
    press('Enter')
    expect(box()).not.toBeNull()
    expect(followed).toEqual([treeId(1)])
    press('Escape')
    expect(followed).toEqual([treeId(1), treeId(2)])
  })

  it('is not another one because the list is', async () => {
    const woods = await openWoods(besides)
    click(cellAt(4, 2))
    show(treeId(4))
    await woods.list(50, (row) => row + 1)
    expect(known()).toMatchObject({ id: treeId(4), place: 4 })
    await woods.list(3, (row) => row + 20)
    expect(known()).toBeNull()
    expect(followed).toEqual([treeId(4)])
  })
})

describe('the room it takes', () => {
  const isMerged = (): boolean => query('.grid-scroller').classList.contains('is-merged')

  it('leaves the frozen columns apart, also until the table has it back; without a card they are one there', async () => {
    await openGrid(besides)
    show(treeId(2))
    resizeGrid({ width: 480 })
    expect(isMerged()).toBe(false)
    show(null)
    expect(isMerged()).toBe(false)
    resizeGrid({ width: 1_000 })
    expect(isMerged()).toBe(false)
    resizeGrid({ width: 480 })
    expect(isMerged()).toBe(true)
  })
})

describe('from the card', () => {
  it('they go up and down in the same column, stay in it, and stop at the ends', async () => {
    await openGrid({ ...besides, total: 3 })
    click(cellAt(1, 1))
    show(treeId(1))
    expect(known()).toMatchObject({ place: 2, total: 3 })
    step('down')
    expect(followed.at(-1)).toBe(treeId(2))
    expect(document.activeElement).toBe(query('#down'))
    expect(activeRow()).toBe('2')
    expect(query('[role="gridcell"][tabindex="0"]').dataset['column']).toBe('1')
    expect(known()?.onDown).toBeNull()
    step('up')
    step('up')
    expect(followed.at(-1)).toBe(treeId(0))
    expect(known()).toMatchObject({ place: 1, onUp: null })
    expect(document.activeElement).toBe(query('#up'))
  })

  it('they go on over rows that are on their way, and the card follows when one is there', async () => {
    const { rows } = await openGrid({ ...besides, total: 1_000 })
    scrollBy({ top: 95 * 40 })
    click(cellAt(95, 1))
    show(treeId(95))
    let row = 95
    // Past the last that was read, and two more.
    while (row < 120 && followed.at(-1) === treeId(row)) {
      step('down')
      row += 1
    }
    step('down')
    step('down')
    expect(activeRow()).toBe(String(row + 2))
    await answer(rows)
    expect(followed.at(-1)).toBe(treeId(row + 2))
  })

  it('they come back to their cell when it closes, and stay where they went meanwhile', async () => {
    await openGrid(besides)
    click(cellAt(2, 1))
    show(treeId(2))
    act(() => {
      query('#up').focus()
    })
    show(null)
    expect(document.activeElement).toBe(query('[role="gridcell"][tabindex="0"]'))
    show(treeId(2))
    act(() => {
      query('#before').focus()
    })
    show(null)
    expect(document.activeElement).toBe(query('#before'))
  })

  it('a value of the past is written into any record of the table', async () => {
    const woods = await openWoods(besides)
    show(treeId(5))
    const version = known()?.version
    const past = { field: 'height', old: 9, now: 3 }
    expect(known()?.restoring?.use(past)).toBe('open')
    act(() => {
      known()?.restoring?.write(past)
    })
    expect(known()?.isSaving).toBe(true)
    await settle()
    expect(woods.sent).toHaveLength(1)
    expect(known()?.isSaving).toBe(false)
    expect(known()?.version).toBeGreaterThan(version ?? 0)
    expect(activeRow()).toBe('5')
  })
})
