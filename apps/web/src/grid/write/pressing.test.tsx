import { describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import {
  all,
  cellAt,
  hand,
  heading,
  letGo,
  press,
  query,
  rowAt,
  scrollBy,
  setupGrid,
  text,
  type Hand,
} from '../test-support.tsx'
import {
  box,
  openWoods,
  placeOf,
  settle,
  standsAt,
  typeInto,
  WOODS,
  type Woods,
  type WoodsOptions,
} from './test-table.tsx'

// The cell that is pressed is the one that is chosen, whatever happens until the button is let go of; or none is,
// and never the one before (decision 0024, section 1). jsdom selects no text and hits nothing: what a browser
// makes of it is in e2e/tests/cell-writing-slow.spec.ts.

setupGrid()
installDialogDouble()
vi.setConfig({ testTimeout: 30_000 })

const NO_CELL = 'Hiçbir hücrede değilsiniz. Yazmak için önce bir hücre seçin.'
const COMING = 'Satır yükleniyordu, yazdığınız kaydedilmedi. Satır gelince hücreyi yeniden seçin.'
const at = (row: number, name: string): HTMLElement => cellAt(row, placeOf(name))
const keys = (...pressed: readonly string[]): void => {
  for (const key of pressed) {
    const element = box()
    if (element !== null && document.activeElement === element && key.length === 1)
      typeInto(element.value + key)
    else press(key)
  }
}
const changes = ({ sent }: Woods): readonly unknown[] =>
  sent.map((one) => [one.record, one.changes])
const lost = (): readonly string[] => all('.grid-lost').map((one) => one.textContent)
const select = (element: Element): void => window.getSelection()?.selectAllChildren(element)
const activeCells = (): number => all('[role="gridcell"][tabindex="0"]').length
/** A press and a release in one place. */
function pressAt(element: Element, how: Hand = {}): void {
  hand('pointerdown', element, how)
  letGo(element, element, how)
}
/** Somebody stands in the height of A2. */
async function standing(options: WoodsOptions = {}): Promise<Woods> {
  const woods = await openWoods(options)
  pressAt(at(2, 'Boy'))
  expect(standsAt()).toBe('A2 · Boy')
  return woods
}
/** What is typed now goes there and nowhere else; null: nowhere. */
async function typedGoesTo(woods: Woods, tree: number | null): Promise<void> {
  keys('9', 'Enter')
  press('Escape')
  await settle()
  expect(changes(woods)).toEqual(tree === null ? [] : [[`tree-${String(tree)}`, { height: 9 }]])
  if (tree === null) expect(lost()).toEqual([NO_CELL])
}

describe('a hand that slides while it presses', () => {
  it.each([0, 1, 2, 3, 4])('by %i pixels has chosen the cell', async (x) => {
    const woods = await standing()
    const cell = at(7, 'Boy')
    hand('pointerdown', cell, { x: 100, y: 5 })
    if (x > 0) select(cell)
    letGo(cell, cell, { x: 100 - x, y: 5 })
    expect([standsAt(), window.getSelection()?.toString()]).toEqual(['A7 · Boy', ''])
    await typedGoesTo(woods, 7)
  })

  it('further, but in the cell and over no text, has chosen it too', async () => {
    const woods = await standing()
    const cell = at(7, 'Boy')
    hand('pointerdown', cell)
    letGo(cell, cell, { x: 9 })
    await typedGoesTo(woods, 7)
  })

  it('out of the cell has chosen none, and has not stayed in the one before', async () => {
    const woods = await standing()
    const cell = at(7, 'Boy')
    hand('pointerdown', cell)
    letGo(cell, at(8, 'Boy'), { y: 28 })
    expect(activeCells()).toBe(0)
    await typedGoesTo(woods, null)
  })

  it('over a text has selected that, and is in no cell', async () => {
    const woods = await standing()
    const cell = at(7, 'Ağaç no')
    hand('pointerdown', cell)
    select(cell)
    letGo(cell, cell, { x: 20 })
    // That it stays selected only a browser can say: jsdom forgets it with the focus.
    expect(activeCells()).toBe(0)
    expect(document.activeElement).toBe(query('[role="grid"]'))
    await typedGoesTo(woods, null)
    // An arrow leads on from where they pressed.
    press('ArrowDown')
    expect(standsAt()).toBe('A7 · Ağaç no')
  })

  it('and that the browser takes for something else has chosen none', async () => {
    const woods = await standing()
    hand('pointerdown', at(7, 'Boy'))
    hand('pointercancel', at(7, 'Boy'))
    await typedGoesTo(woods, null)
  })
})

describe('the list changes while the button is down', () => {
  it('the cell that was pressed is chosen where it stands by now', async () => {
    const woods = await standing()
    const cell = at(7, 'Boy')
    hand('pointerdown', cell)
    await woods.list(300, (row) => (row + 297) % 300)
    expect(rowAt(10)?.textContent).toContain('A7')
    letGo(cell, at(7, 'Boy'))
    expect(standsAt()).toBe('A7 · Boy')
    await typedGoesTo(woods, 7)
  })

  it('none is when it is not there any more, and what comes back later does not count', async () => {
    const woods = await standing()
    const cell = at(7, 'Boy')
    hand('pointerdown', cell)
    await woods.list(300, (row) => row + 100)
    letGo(cell, at(7, 'Boy'))
    expect(activeCells()).toBe(0)
    await woods.list(300, (row) => row)
    await typedGoesTo(woods, null)
  })

  it('a row that comes meanwhile is still the one that was pressed', async () => {
    const woods = await standing()
    const { left, width } = at(2, 'Boy').style
    const how = { x: parseFloat(left) + parseFloat(width) / 2 }
    const height = parseFloat(query('.grid-scroller').style.getPropertyValue('--grid-row'))
    scrollBy({ top: 600 * height })
    const coming = rowAt(605)
    if (coming === null) throw new Error('no row')
    hand('pointerdown', coming, how)
    await woods.answerRows()
    letGo(coming, at(605, 'Boy'), how)
    await typedGoesTo(woods, 605)
  })
})

it('what is typed before the button is up goes into the cell under it', async () => {
  const woods = await standing()
  const cell = at(7, 'Boy')
  hand('pointerdown', cell)
  keys('9')
  letGo(cell, at(8, 'Boy'), { y: 28 })
  keys('5', 'Enter')
  press('Escape')
  await settle()
  expect(changes(woods)).toEqual([['tree-7', { height: 95 }]])
})

it('what stands open is written first, and is not opened by the press', async () => {
  const woods = await standing()
  keys('4')
  pressAt(at(7, 'Boy'))
  expect([box(), standsAt()]).toEqual([null, 'A7 · Boy'])
  await settle()
  expect(changes(woods)).toEqual([['tree-2', { height: 4 }]])
})

it('with Shift held it is the same choice, and no text stays selected', async () => {
  const woods = await standing()
  const cell = at(7, 'Boy')
  hand('pointerdown', cell, { shiftKey: true })
  select(query('.grid-body'))
  letGo(cell, cell, { shiftKey: true })
  expect(window.getSelection()?.toString()).toBe('')
  await typedGoesTo(woods, 7)
})

it('the other button chooses the cell its menu is opened on, and opens or sorts nothing', async () => {
  const woods = await standing()
  hand('pointerdown', at(7, 'Boy'), { button: 2 })
  hand('pointerup', at(7, 'Boy'), { button: 2, x: 50 })
  expect(standsAt()).toBe('A7 · Boy')
  expect(box()).toBeNull()
  await typedGoesTo(woods, 7)
})

it('in an open cell the other button is for its text: nothing is written or left', async () => {
  const woods = await standing()
  keys('9')
  const open = box()
  if (open === null) throw new Error('no box')
  hand('pointerdown', open, { button: 2 })
  hand('pointerup', open, { button: 2 })
  expect(box()).toBe(open)
  expect(changes(woods)).toEqual([])
})

it('a double click opens the cell, also by a hand that slides', async () => {
  await standing()
  const cell = at(7, 'Boy')
  for (const x of [1, 2]) {
    hand('pointerdown', cell)
    select(cell)
    letGo(cell, cell, { x })
  }
  hand('dblclick', cell, { x: 2 })
  expect([box()?.value, standsAt()]).toEqual(['3', 'A7 · Boy'])
})

it('the table does not move under the button: only once that is up', async () => {
  await standing()
  const scroller = query('.grid-scroller')
  scrollBy({ top: 10 })
  hand('pointerdown', at(0, 'Boy'))
  expect(scroller.scrollTop).toBe(10)
  letGo(at(0, 'Boy'), at(0, 'Boy'))
  expect(scroller.scrollTop).toBe(0)
})

describe('a pen', () => {
  it('chooses when it is lifted, also where the row was drawn anew', async () => {
    const woods = await standing()
    const cell = at(7, 'Boy')
    hand('pointerdown', cell, { by: 'pen' })
    expect(standsAt()).toBe('A2 · Boy')
    await woods.list(300, (row) => (row + 297) % 300)
    letGo(cell, at(7, 'Boy'), { by: 'pen' })
    expect(standsAt()).toBe('A7 · Boy')
    await typedGoesTo(woods, 7)
  })

  it('that moves the table chooses nothing: they stay where they are', async () => {
    const woods = await standing()
    hand('pointerdown', at(7, 'Boy'), { by: 'pen' })
    hand('pointercancel', at(7, 'Boy'), { by: 'pen' })
    await typedGoesTo(woods, 2)
  })
})

describe('a finger', () => {
  it('chooses the cell it was put on, though another record lies under it by then', async () => {
    const woods = await standing()
    const cell = at(7, 'Boy')
    hand('pointerdown', cell, { by: 'touch' })
    await woods.list(300, (row) => (row + 297) % 300)
    letGo(at(7, 'Boy'), at(7, 'Boy'), { by: 'touch' })
    expect(standsAt()).toBe('A7 · Boy')
    await typedGoesTo(woods, 7)
  })

  it.each(['touch', 'pen'] as const)('and none when that has left the list (%s)', async (by) => {
    const woods = await standing()
    hand('pointerdown', at(7, 'Boy'), { by })
    // The one they stood in is still there.
    await woods.list(300, (row) => (row === 7 ? 107 : row === 107 ? 307 : row))
    expect(standsAt()).toBe('A2 · Boy')
    letGo(at(7, 'Boy'), at(7, 'Boy'), { by })
    await typedGoesTo(woods, null)
  })

  it.each(['touch', 'pen'] as const)(
    'nor is a row that was on its way the one in its place in another list (%s)',
    async (by) => {
      const woods = await standing()
      const { left, width } = at(2, 'Boy').style
      const how = { by, x: parseFloat(left) + parseFloat(width) / 2 }
      const height = parseFloat(query('.grid-scroller').style.getPropertyValue('--grid-row'))
      scrollBy({ top: 600 * height })
      const coming = rowAt(605) ?? document.body
      hand('pointerdown', coming, how)
      await woods.list(1_000, (row) => row)
      // The browser tells that the table has gone to its top.
      scrollBy({})
      scrollBy({ top: 600 * height })
      await woods.answerRows()
      letGo(at(605, 'Boy'), at(605, 'Boy'), how)
      await typedGoesTo(woods, null)
    },
  )

  it('that moves the table chooses nothing: they stay where they are', async () => {
    const woods = await standing()
    hand('pointerdown', at(7, 'Boy'), { by: 'touch' })
    hand('pointercancel', at(7, 'Boy'), { by: 'touch' })
    await typedGoesTo(woods, 2)
  })

  it('opens the sheet when it is put on the same cell once more', async () => {
    await standing()
    pressAt(at(7, 'Boy'), { by: 'touch' })
    expect(document.querySelector('dialog.edit-sheet')).toBeNull()
    pressAt(at(7, 'Boy'), { by: 'touch' })
    expect(document.querySelector('dialog.edit-sheet')).not.toBeNull()
  })
})

describe('a heading', () => {
  it('puts the table in order by a click, and not when its name is selected', async () => {
    const onSort = vi.fn()
    const columns = WOODS.columns.map((one) => ({ ...one, sort: true }))
    await standing({ view: { ...WOODS, columns }, panel: { onSort } })
    const name = heading('Boy')
    hand('pointerdown', name)
    expect(onSort).not.toHaveBeenCalled()
    letGo(name, name, { x: 2 })
    expect(onSort).toHaveBeenCalledTimes(1)
    hand('pointerdown', name)
    select(name)
    letGo(name, name, { x: 20 })
    expect(onSort).toHaveBeenCalledTimes(1)
    keys('9')
    expect(text('.grid-lost')).toBe(NO_CELL)
  })
})

describe('Enter in a row that is far from what is on screen', () => {
  /** Three trees were planted above the one they stand in, and only what is on screen was read again. */
  async function away(insert: (woods: Woods) => void): Promise<Woods> {
    const woods = await standing()
    const height = parseFloat(query('.grid-scroller').style.getPropertyValue('--grid-row'))
    scrollBy({ top: 600 * height })
    await woods.answerRows()
    insert(woods)
    await woods.renew()
    return woods
  }
  const three = (woods: Woods): void => {
    for (const n of [2_001, 2_002, 2_003]) woods.insertAbove(n)
  }

  it('writes in that one; the next is still on its way, and is the one they see then', async () => {
    const woods = await away(three)
    keys('9', '1', 'Enter')
    await woods.answerRows()
    // Three have come in above, and this is what stands under their hands.
    expect(standsAt()).toBe('A0 · Boy')
    typeInto('8')
    keys('Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { height: 91 }],
      ['tree-0', { height: 8 }],
    ])
  })

  it('typed on without a look, nothing after that one goes anywhere, also when the rows have come', async () => {
    const woods = await away(three)
    keys('9', '1', 'Enter', '8', '8', 'Enter')
    expect(lost()).toEqual([`${COMING} ${NO_CELL}`])
    await woods.answerRows()
    keys('7', 'Enter', '6', 'Enter')
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { height: 91 }]])
    expect(lost()).toEqual([`${COMING} ${NO_CELL}`])
  })

  it.each([
    ['ArrowDown', 0],
    ['ArrowUp', 2_002],
  ])('the same with an arrow (%s)', async (key, tree) => {
    const woods = await away(three)
    keys(key)
    await woods.answerRows()
    expect(standsAt()).toBe(`A${String(tree)} · Boy`)
    keys('8', 'Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([[`tree-${String(tree)}`, { height: 8 }]])
  })

  it('writes in that one also where it has left the list, and nothing goes into another', async () => {
    const woods = await away((forest) => {
      for (let n = 0; n < 120; n += 1) forest.insertAbove(3_000 + n)
    })
    keys('9', '1', 'Enter', '8', '8')
    await woods.answerRows()
    keys('5', 'Enter')
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { height: 91 }]])
    expect(lost()).toEqual([`${COMING} ${NO_CELL}`])
  })

  it('also where the row that has its number is on the page after: that one is seen, with its own rights', async () => {
    const woods = await openWoods({ writable: (n) => (n === 103 ? ['note'] : ['height', 'note']) })
    const height = parseFloat(query('.grid-scroller').style.getPropertyValue('--grid-row'))
    scrollBy({ top: 95 * height })
    pressAt(at(99, 'Boy'))
    scrollBy({ top: 120 * height })
    woods.removeAbove(3)
    await woods.renew()
    expect(rowAt(120)?.textContent).toContain('A123')
    keys('9', '1', 'Enter')
    expect(standsAt()).toBe('A103 · Boy')
    keys('8', '8', 'Enter')
    expect(text('.write-hint')).toBe('Bu hücreye yazamazsınız.')
    await woods.answerRows()
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([['tree-99', { height: 91 }]])
  })

  it('and in another list they are in no cell', async () => {
    const woods = await away(three)
    keys('9', '1', 'Enter')
    await woods.list(300, (row) => row * 2)
    keys('8', '8', 'Enter')
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { height: 91 }]])
    expect(lost()).toEqual([NO_CELL])
  })

  it('pressed once more while letters wait, it is the record that is seen, and no other when that has left', async () => {
    const woods = await openWoods({ total: 300 })
    const height = parseFloat(query('.grid-scroller').style.getPropertyValue('--grid-row'))
    scrollBy({ top: 115 * height })
    await woods.answerRows()
    pressAt(at(120, 'Boy'))
    woods.kitGoes()
    keys('7', 'Enter')
    woods.listLater(300, (row) => row + 500)
    // Its first rows are there, and those around the 120th are still on their way.
    await woods.answerOne()
    expect(rowAt(120)?.textContent).toContain('A120')
    pressAt(at(120, 'Boy'))
    await woods.answerRows()
    expect(activeCells()).toBe(0)
    keys('9', 'Enter')
    woods.kitComes()
    await settle()
    expect(woods.sent).toEqual([])
    expect(lost().join()).toContain(NO_CELL)
  })

  it('and to the first row of the list by its own key', async () => {
    const woods = await away(three)
    press('Home', { ctrlKey: true })
    await woods.answerRows()
    expect(rowAt(0)?.querySelector('[tabindex="0"]')?.closest('[data-row]')?.textContent).toContain(
      'A2003',
    )
  })
})
