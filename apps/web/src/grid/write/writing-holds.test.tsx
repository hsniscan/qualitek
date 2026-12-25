import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  all,
  cellAt,
  click,
  focusIn,
  press,
  query,
  resizeGrid,
  rowAt,
  scrollBy,
  setupGrid,
  text,
} from '../test-support.tsx'
import { box, openWoods, placeOf, settle, standsAt, typeInto, type Woods } from './test-table.tsx'

// One edit is one thing (decision 0024, section 1): the record, the column and the text in it. Whatever
// happens to the elements on the page meanwhile, it neither loses a letter nor goes to another cell.

setupGrid()
// A whole table is drawn with every key: on a computer that is busy that takes its time.
vi.setConfig({ testTimeout: 30_000 })

const at = (row: number, name: string): HTMLElement => cellAt(row, placeOf(name))
const changes = ({ sent }: Woods): readonly unknown[] =>
  sent.map((one) => [one.record, one.changes])
const type = (value: string): void => {
  press(value.slice(0, 1))
  if (value.length > 1) typeInto(value)
}
/** Key by key, wherever the focus is: into the box once there is one. */
const keys = (...pressed: readonly string[]): void => {
  for (const key of pressed) {
    const element = box()
    if (element !== null && document.activeElement === element && key.length === 1) {
      const { selectionStart: from, selectionEnd: to, value } = element
      typeInto(value.slice(0, from ?? 0) + key + value.slice(to ?? 0))
    } else press(key)
  }
}
const rowHeight = (): number =>
  parseFloat(query('.grid-scroller').style.getPropertyValue('--grid-row'))
/** Where a column stands on screen; nothing is scrolled to the side. */
function xOf(name: string): number {
  const { left, width } = at(2, name).style
  return parseFloat(left) + parseFloat(width) / 2
}
const pressOn = (element: Element | null, kind: string, clientX: number): void => {
  if (element === null) throw new Error('no row')
  act(() => {
    element.dispatchEvent(new MouseEvent(kind, { bubbles: true, cancelable: true, clientX }))
  })
}
/** To a row far beyond what was read ahead, in the column of the heights. */
function goFar(): number {
  const x = xOf('Boy')
  scrollBy({ top: 600 * rowHeight() })
  pressOn(rowAt(605), 'click', x)
  return 605
}
const COMING =
  "Satır yükleniyordu, yazdığınız kaydedilmedi. Esc'e basın ya da hücreyi yeniden seçin."
const LOST = 'Satır yükleniyordu, yazdığınız kaydedilmedi. Hücreyi yeniden seçin.'
const button = (name: string): HTMLElement => {
  const found = all('button').find((one) => one.textContent.trim() === name)
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
const NARROW = 300
const WIDE = 4_000
const NO_CELL = 'Hiçbir hücrede değilsiniz. Yazmak için önce bir hücre seçin.'
/** The columns with the number of the record become one, and the cell another element. */
const isMerged = (): boolean => query('.grid-scroller').classList.contains('is-merged')

describe('an open cell when the table becomes narrow and wide again', () => {
  it('has the whole text, and Enter writes that', async () => {
    const woods = await openWoods()
    click(at(2, 'Ağaç no'))
    type('A2-B')
    resizeGrid({ width: NARROW })
    expect(isMerged()).toBe(true)
    expect(box()?.value).toBe('A2-B')
    resizeGrid({ width: WIDE })
    expect(box()?.value).toBe('A2-B')
    expect(document.activeElement).toBe(box())
    expect(all('.write-problems')).toHaveLength(0)
    keys('C', 'Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { tree_no: 'A2-BC' }]])
    expect(woods.stores.unsaved()).toBe(0)
  })

  it('goes on narrow too: another letter, the caret where it was, F2 and Esc', async () => {
    const woods = await openWoods()
    click(at(2, 'Ağaç no'))
    type('XYZ')
    press('F2')
    box()?.setSelectionRange(1, 1)
    resizeGrid({ width: NARROW })
    expect(box()?.selectionStart).toBe(1)
    // Still a text that is being changed: the arrow moves in it.
    expect(press('ArrowLeft').defaultPrevented).toBe(false)
    press('Escape')
    expect([box(), isMerged()]).toEqual([null, true])
    resizeGrid({ width: WIDE })
    await settle()
    expect([box(), at(2, 'Ağaç no').textContent, woods.sent.length]).toEqual([null, 'A2', 0])
    expect(woods.stores.unsaved()).toBe(0)
  })

  it('is still compared with what stood there when it was opened', async () => {
    const woods = await openWoods()
    click(at(2, 'Ağaç no'))
    type('A2-B')
    woods.byOther(2, { tree_no: 'A2-X' })
    await woods.renew()
    resizeGrid({ width: NARROW })
    resizeGrid({ width: WIDE })
    press('Enter')
    press('Escape')
    await settle()
    expect(woods.rowAtServer(2).values).toMatchObject({ tree_no: 'A2-X' })
    expect(text('.write-problems')).toBe('1 hücre kaydedilmedi')
  })

  it('that nobody typed into writes nothing', async () => {
    const woods = await openWoods()
    click(at(2, 'Ağaç no'))
    press('F2')
    resizeGrid({ width: NARROW })
    press('Enter')
    await settle()
    expect([box(), woods.sent.length, woods.stores.unsaved()]).toEqual([null, 0, 0])
  })
})

it('an open cell that is closed to this person meanwhile goes to the list with all of its text', async () => {
  let isClosed = false
  const woods = await openWoods({ writable: () => (isClosed ? ['note'] : ['height', 'note']) })
  click(at(2, 'Boy'))
  type('75')
  isClosed = true
  await woods.renew()
  expect(box()).toBeNull()
  expect(woods.writes.seen().problems.map(({ cells }) => cells[0]?.text)).toEqual(['75'])
  // And it stays there when the cell is open to them again.
  isClosed = false
  await woods.renew()
  expect([box(), at(2, 'Boy').textContent, woods.sent.length]).toEqual([null, '75', 0])
})

describe('keys that are pressed before the cell can be opened', () => {
  it('what writing takes is on its way: all of them count, in their order', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(2, 'Boy'))
    keys('1', '2')
    expect(box()).toBeNull()
    // It is seen that they were heard.
    expect(at(2, 'Boy').textContent).toBe('12')
    woods.kitComes()
    expect(box()?.value).toBe('12')
    keys(',', '5', 'Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { height: 12.5 }]])
  })

  it('also those that lead on to the next cells, and the letters after them', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(2, 'Boy'))
    keys('1', '3', 'Backspace', '2', 'Tab', '5', '.', '1', '2', 'Enter', '1', '4', 'Enter', '1')
    woods.kitComes()
    expect(standsAt()).toBe('A4 · Boy')
    expect(box()?.value).toBe('1')
    keys('6', 'Enter')
    press('Escape')
    await settle()
    const written = Object.fromEntries([2, 3, 4].map((n) => [n, woods.rowAtServer(n).values]))
    expect(written).toMatchObject({
      2: { height: 12, planted: '2026-12-05' },
      3: { height: 14 },
      4: { height: 16 },
    })
  })

  it.each([
    ['moved on', (row: number) => (row < 3 ? 900 + row : row - 3), 3],
    ['moved up', (row: number) => (row < 3 ? row : row + 1), null],
  ] as const)(
    'every value goes to the tree that stood there when it was typed, though the list has %s',
    async (_name, order, tree) => {
      const woods = await openWoods({ kitLater: true })
      click(at(2, 'Boy'))
      keys('1', '2', 'Enter', '1', '3', 'Enter', '1', '4')
      await woods.list(1_000, order)
      woods.kitComes()
      keys('Enter')
      press('Escape')
      await settle()
      if (tree === null) {
        // The one the second was for is there no more: it goes nowhere, nor does what comes after it.
        expect(changes(woods)).toEqual([['tree-2', { height: 12 }]])
        expect(text('.grid-lost')).toContain('“13 ↵ 14” kaydedilmedi')
      } else
        expect(changes(woods)).toEqual([
          ['tree-2', { height: 12 }],
          ['tree-3', { height: 13 }],
          ['tree-4', { height: 14 }],
        ])
    },
  )

  it('Enter to a row that is not read: what is typed behind it is taken by none, and that is said', async () => {
    const woods = await openWoods({ kitLater: true })
    scrollBy({ top: 195 * rowHeight() })
    click(at(198, 'Boy'))
    keys('1', '2', 'Enter', '1', '3', 'Enter')
    expect(text('.grid-lost')).toContain('Bundan sonra yazdıklarınız alınmıyor')
    keys('1', '4', 'Enter')
    // Nor do these two lead back into the cell before, where the next value would come behind the first.
    keys('Escape')
    press('z', { ctrlKey: true })
    await woods.answerRows()
    keys('1', '5', 'Enter')
    woods.kitComes()
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-198', { height: 12 }],
      ['tree-199', { height: 13 }],
    ])
    expect(box()).toBeNull()
  })

  it('taken back with Esc, a value is still for the row it was typed for', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(2, 'Boy'))
    keys('1', '2', 'Enter', '1', '3', 'Escape', '9')
    await woods.list(1_000, (row) => (row < 3 ? 900 + row : row - 3))
    woods.kitComes()
    keys('Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { height: 12 }],
      ['tree-3', { height: 9 }],
    ])
  })

  it('pressed again after Enter has led on from it: what is typed now is for that one', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(2, 'Boy'))
    keys('7', 'Enter')
    click(at(2, 'Boy'))
    expect(text('.grid-lost')).toContain('“7” kaydedilmedi')
    keys('5', 'Enter')
    woods.kitComes()
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { height: 5 }]])
  })

  it('Esc takes them back, and so does nothing else in silence', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(2, 'Boy'))
    keys('1', '2')
    press('Escape')
    expect(at(2, 'Boy').textContent).toBe('3 m')
    keys('7')
    click(at(5, 'Boy'))
    const lost = 'Boy sütununa yazdığınız “7” kaydedilmedi: hücre daha açılmamıştı.'
    expect(text('.grid-lost')).toBe(lost)
    woods.kitComes()
    await settle()
    expect([box(), standsAt(), woods.sent.length]).toEqual([null, 'A5 · Boy', 0])
    // Said until another cell is chosen, not until something is typed.
    keys('4', 'Enter')
    expect(text('.grid-lost')).toBe(lost)
    press('ArrowDown')
    expect(all('.grid-lost')).toHaveLength(0)
  })

  it('a person who has gone to another field is not brought back by them', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(2, 'Boy'))
    keys('7')
    act(() => {
      query('#before').focus()
    })
    woods.kitComes()
    expect([box(), document.activeElement]).toEqual([null, query('#before')])
    expect(text('.grid-lost')).toContain('“7”')
    // Back in the table they are on no cell: the rest does not go where the first of it was meant for.
    act(() => {
      query('[role="grid"]').focus()
    })
    keys('5', 'Enter')
    await settle()
    expect([box(), woods.sent.length]).toEqual([null, 0])
  })

  it('an arrow leaves the cell for another one: what waited is not written, and said', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(2, 'Boy'))
    keys('7', 'ArrowLeft')
    expect(focusIn()).toBe('A2 · Tür')
    expect(text('.grid-lost')).toContain('“7”')
    woods.kitComes()
    await settle()
    expect([box(), woods.sent.length]).toEqual([null, 0])
  })

  it.each([
    ['Backspace in a text nobody has read yet', ['F2', 'Backspace'], 'daha hazır değil'],
    ['Delete', ['7', 'Delete'], '“7”'],
  ])('%s: nothing after it is written either', async (_name, typed, said) => {
    const woods = await openWoods({ kitLater: true })
    click(at(2, 'Boy'))
    keys(...typed, '9', 'Enter')
    expect(text('.grid-lost')).toContain(said)
    expect(text('.grid-lost')).toContain('Hiçbir hücrede değilsiniz.')
    woods.kitComes()
    await settle()
    expect([box(), woods.sent.length]).toEqual([null, 0])
  })

  it('Shift+Enter leads up, as it does in an open cell', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(4, 'Boy'))
    keys('7')
    press('Enter', { shiftKey: true })
    keys('8')
    woods.kitComes()
    expect([standsAt(), box()?.value]).toEqual(['A3 · Boy', '8'])
  })

  it('pressed twice, the cell that waits is still that cell with its letters', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(2, 'Boy'))
    keys('7')
    click(at(2, 'Boy'))
    act(() => {
      at(2, 'Boy').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    })
    woods.kitComes()
    expect(box()?.value).toBe('7')
    expect(all('.grid-lost')).toHaveLength(0)
  })

  it('its record leaves the list meanwhile: said, and nothing takes the rest', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(2, 'Boy'))
    keys('7')
    await woods.list(900, (row) => row + 50)
    woods.kitComes()
    keys('8', 'Enter')
    expect(text('.grid-lost')).toContain('“7” kaydedilmedi')
    await settle()
    expect([box(), woods.sent.length]).toEqual([null, 0])
  })

  it('twenty cells after the first are written; what comes behind them is not taken, and that is said', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(0, 'Boy'))
    for (let n = 0; n < 25; n += 1) keys(...Array.from(String(n + 10)), 'Enter')
    const full = 'Bundan sonra yazdıklarınız alınmıyor'
    expect(text('.grid-lost')).toContain(full)
    // An arrow does not throw them away.
    press('ArrowDown')
    woods.kitComes()
    await settle()
    expect(woods.sent.map((one) => one.changes)).toEqual(
      Array.from({ length: 21 }, (_, n) => ({ height: n + 10 })),
    )
    keys('9')
    expect(box()).toBeNull()
    expect(text('.grid-lost')).toContain(full)
  })

  it('a cell nobody may write takes none of them', async () => {
    const woods = await openWoods({ kitLater: true, writable: () => ['note'] })
    click(at(2, 'Boy'))
    keys('7')
    woods.kitComes()
    expect([box(), at(2, 'Boy').textContent]).toEqual([null, '3 m'])
    expect(text('.write-hint')).toBe('Bu hücreye yazamazsınız.')
  })

  it('nor does the next one when the first is closed, or the one behind it', async () => {
    const woods = await openWoods({
      ...{ kitLater: true, writable: (n) => (n === 3 ? ['note'] : ['height', 'note']) },
    })
    click(at(2, 'Boy'))
    keys('1', '2', 'Enter', '1', '3', 'Enter', '1', '4')
    woods.kitComes()
    keys('5', 'Enter', '6', 'Enter')
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { height: 12 }]])
    expect(text('.grid-lost')).toContain('“13 ↵ 14” kaydedilmedi: bu hücreye yazamazsınız.')
  })

  it('what was typed for a row behind the last one is said, and does not go into the last one', async () => {
    const woods = await openWoods({ kitLater: true, total: 4 })
    click(at(3, 'Boy'))
    keys('1', '2', 'Enter', '1')
    woods.kitComes()
    keys('3', 'Enter')
    await settle()
    expect(changes(woods)).toEqual([['tree-3', { height: 12 }]])
    expect(text('.grid-lost')).toContain('“1” kaydedilmedi')
  })

  it('nor into one that has come behind it by then', async () => {
    let length = 4
    const woods = await openWoods({ kitLater: true, total: 4, length: () => length })
    click(at(3, 'Boy'))
    keys('1', '2', 'Enter', '1')
    length = 6
    await woods.renew()
    expect(rowAt(4)?.textContent).toContain('A4')
    woods.kitComes()
    keys('3', 'Enter')
    await settle()
    expect(changes(woods)).toEqual([['tree-3', { height: 12 }]])
    expect(text('.grid-lost')).toContain('“1” kaydedilmedi')
  })

  it('nor does any cell when what writing takes cannot be loaded', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(2, 'Boy'))
    keys('7')
    woods.kitComes(null)
    expect(at(2, 'Boy').textContent).toBe('3 m')
    expect(text('.grid-lost')).toContain('“7”')
    keys('8')
    expect(at(2, 'Boy').textContent).toBe('3 m')
    expect(text('.grid-lost')).toContain('“7”')
    // Also when it is there after all: the rest of what they type is no value of its own.
    woods.kitComes()
    keys('5', 'Enter')
    await settle()
    expect([box(), woods.sent.length]).toEqual([null, 0])
  })
})

describe('a cell that is lost', () => {
  it('is not taken up again when its record comes back: what follows goes nowhere', async () => {
    const woods = await openWoods({ total: 1_000 })
    scrollBy({ top: 80 * rowHeight() })
    click(at(87, 'Boy'))
    keys('1', '2')
    // Somebody else stands in its place on the first page; its own is further on.
    woods.listLater(1_000, (row) => (row + 987) % 1_000)
    await woods.answerOne()
    expect(box()).toBeNull()
    keys('.')
    await woods.answerRows()
    scrollBy({ top: 95 * rowHeight() })
    await woods.answerRows()
    expect(rowAt(100)?.textContent).toContain('A87')
    keys('7', '5', 'Enter')
    press('Escape')
    await settle()
    expect([box(), woods.sent.length]).toEqual([null, 0])
    expect(woods.writes.seen().problems.map(({ cells }) => cells[0]?.text)).toEqual(['12'])
    expect(text('.grid-lost')).toContain('Hiçbir hücrede değilsiniz.')
  })

  it('nor is one they only stood in, with nothing typed yet', async () => {
    const woods = await openWoods({ total: 1_000 })
    scrollBy({ top: 80 * rowHeight() })
    click(at(87, 'Boy'))
    woods.listLater(1_000, (row) => (row + 987) % 1_000)
    await woods.answerOne()
    keys('1', '2')
    await woods.answerRows()
    scrollBy({ top: 95 * rowHeight() })
    await woods.answerRows()
    expect(rowAt(100)?.textContent).toContain('A87')
    keys('7', '5', 'Enter')
    press('Escape')
    await settle()
    expect([box(), woods.sent.length]).toEqual([null, 0])
  })

  it('nor does its record come with an arrow along the row where it stood', async () => {
    const woods = await openWoods({ total: 1_000 })
    goFar()
    await woods.answerRows()
    expect(standsAt()).toBe('A605 · Boy')
    await woods.list(1_000, (row) => (row + 300) % 1_000)
    // The browser tells that the table has gone to its top.
    scrollBy({})
    scrollBy({ top: 600 * rowHeight() })
    await woods.answerRows()
    // Its page is let go of, and with it who stands there now.
    scrollBy({ top: 0 })
    click(button('Yenile'))
    await woods.answerRows()
    act(() => {
      query('[role="grid"]').focus()
    })
    press('ArrowRight')
    press('ArrowLeft')
    expect(rowAt(605)?.classList).toContain('is-coming')
    await woods.answerRows()
    keys('8', 'Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([['tree-905', { height: 8 }]])
  })

  it('nor is a place one any more when the list ends before it', async () => {
    let length = 1_000
    const woods = await openWoods({ total: 1_000, length: () => length })
    goFar()
    keys('7')
    length = 300
    await woods.answerRows()
    keys('8', 'Enter')
    expect(text('.grid-lost')).toBe(COMING)
    await settle()
    expect([box(), woods.sent.length]).toEqual([null, 0])
    // There is no such row any more: into the last one.
    press('Escape')
    expect(standsAt()).toBe('A299 · Boy')
  })

  it('nor when it was open and is closed to them: the next letter goes into no cell', async () => {
    let isClosed = false
    const woods = await openWoods({ writable: () => (isClosed ? ['note'] : ['height', 'note']) })
    click(at(2, 'Boy'))
    type('75')
    isClosed = true
    await woods.renew()
    isClosed = false
    await woods.renew()
    keys('8', 'Enter')
    await settle()
    expect([box(), woods.sent.length]).toEqual([null, 0])
    expect(text('.grid-lost')).toBe('Hiçbir hücrede değilsiniz. Yazmak için önce bir hücre seçin.')
  })
})

describe('a row that is still on its way', () => {
  const loading = async (): Promise<{ woods: Woods; row: number; x: number }> => {
    const woods = await openWoods({ total: 1_000 })
    const x = xOf('Boy')
    return { woods, x, row: goFar() }
  }
  const isInCell = (): boolean => all('[role="gridcell"][tabindex="0"]').length > 0
  const nothing = async (woods: Woods): Promise<void> => {
    press('Escape')
    await settle()
    expect([box(), woods.sent.length, woods.stores.unsaved()]).toEqual([null, 0, 0])
  }

  it.each([['7'], [' '], ['Enter'], ['F2'], ['Delete'], ['Backspace']])(
    'takes no key of a text (%j): that is said, and they are in no cell',
    async (key) => {
      const { woods } = await loading()
      expect(press(key).defaultPrevented).toBe(true)
      expect(text('.grid-lost')).toBe(COMING)
      expect(isInCell()).toBe(false)
      await woods.answerRows()
      expect([isInCell(), text('.grid-lost')]).toEqual([false, COMING])
      await nothing(woods)
    },
  )

  it('is typed in once it is there', async () => {
    const { woods } = await loading()
    await woods.answerRows()
    keys('8', '5', 'Enter')
    press('Escape')
    await settle()
    expect(all('.grid-lost')).toHaveLength(0)
    expect(changes(woods)).toEqual([['tree-605', { height: 85 }]])
  })

  it('that comes after the first key takes nothing of what follows, however long they wait, until Esc', async () => {
    const { woods } = await loading()
    keys('7')
    await woods.answerRows()
    keys('5', 'Enter')
    // A minute later.
    for (const key of ['8', 'Enter', '9', 'Enter']) press(key, {}, -60_000)
    expect(text('.grid-lost')).toBe(COMING)
    await nothing(woods)
    // With that they are back, in the record that is seen there.
    expect([standsAt(), all('.grid-lost').length]).toEqual(['A605 · Boy', 0])
    keys('7', '5', 'Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([['tree-605', { height: 75 }]])
  })

  /** Each of them does something in a table where nothing was refused. */
  const KEYS: readonly (readonly [string, KeyboardEventInit?])[] = [
    ...['8', ' ', 'Enter', 'Tab', 'Delete', 'Backspace', 'F2'].map((key) => [key] as const),
    ...['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].map((key) => [key] as const),
    ...['PageDown', 'PageUp', 'Home', 'End'].map((key) => [key] as const),
    ...['Tab', 'Enter'].map((key) => [key, { shiftKey: true }] as const),
    ...['z', 'y', 'g', 'Home', 'End'].map((key) => [key, { ctrlKey: true }] as const),
    ['Z', { ctrlKey: true, shiftKey: true }],
    ['PageDown', { altKey: true }],
  ]
  /** The first letter was refused, after something was saved that could be undone. */
  const refused = async (): Promise<Woods> => {
    const woods = await openWoods({ total: 1_000 })
    click(at(2, 'Boy'))
    keys('9', 'Enter')
    press('Escape')
    await settle()
    goFar()
    keys('7')
    return woods
  }

  it('no key does anything after one that was refused, before the row has come and after', async () => {
    const woods = await refused()
    for (const isThere of [false, true]) {
      if (isThere) await woods.answerRows()
      const top = query('.grid-scroller').scrollTop
      for (const [key, held] of KEYS) {
        expect([key, press(key, held).defaultPrevented]).toEqual([key, true])
        expect([key, isInCell(), box(), text('.grid-lost')]).toEqual([key, false, null, COMING])
        expect(document.activeElement).toBe(query('[role="grid"]'))
      }
      expect(query('.grid-scroller').scrollTop).toBe(top)
    }
    await settle()
    expect(all('dialog[open], .columns-panel')).toHaveLength(0)
    expect(changes(woods)).toEqual([['tree-2', { height: 9 }]])
    // They are where they were, and it is as it always was.
    press('Escape')
    expect([standsAt(), all('.grid-lost').length]).toEqual(['A605 · Boy', 0])
    press('ArrowDown')
    keys('8', 'Enter')
    press('Escape')
    await settle()
    expect(changes(woods).slice(1)).toEqual([['tree-606', { height: 8 }]])
  })

  it('those of the browser do what they do, and nothing in the table', async () => {
    await refused()
    const theirs: readonly (readonly [string, KeyboardEventInit?])[] = [
      ...['F5', 'F12', 'Shift', 'Control', 'Alt'].map((key) => [key] as const),
      ...['r', 't', 'w', 'c'].map((key) => [key, { ctrlKey: true }] as const),
      ...['Tab', 'ArrowLeft'].map((key) => [key, { altKey: true }] as const),
    ]
    for (const [key, held] of theirs) {
      expect([key, press(key, held).defaultPrevented]).toEqual([key, false])
      expect([isInCell(), text('.grid-lost')]).toEqual([false, COMING])
    }
  })

  it('Esc leads back also before it has come: they wait in it', async () => {
    const woods = await refused()
    press('Escape')
    expect([isInCell(), all('.grid-lost').length]).toEqual([true, 0])
    expect(rowAt(605)?.contains(document.activeElement)).toBe(true)
    await woods.answerRows()
    expect(standsAt()).toBe('A605 · Boy')
    keys('8')
    expect(box()?.value).toBe('8')
  })

  it('a cell that is pressed is theirs at once, and what is typed is for that', async () => {
    const woods = await refused()
    await woods.answerRows()
    click(at(606, 'Boy'))
    expect([standsAt(), all('.grid-lost').length]).toEqual(['A606 · Boy', 0])
    keys('8')
    expect(box()?.value).toBe('8')
  })

  it('a press beside the table ends it: they are in no cell, and it is still said that nothing was saved', async () => {
    const woods = await refused()
    await woods.answerRows()
    const down = (element: Element): void => {
      act(() => {
        element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
      })
    }
    // The bar at its side is of the table.
    down(query('.grid-scroller'))
    expect(text('.grid-lost')).toBe(COMING)
    down(query('.grid-status'))
    expect([isInCell(), text('.grid-lost')]).toEqual([false, LOST])
    keys('8')
    expect([isInCell(), text('.grid-lost')]).toEqual([false, `${LOST} ${NO_CELL}`])
    press('ArrowUp')
    expect([standsAt(), all('.grid-lost').length]).toEqual(['A604 · Boy', 0])
  })

  it('in another field of the page every key is that of the field', async () => {
    await refused()
    act(() => {
      query('#before').focus()
    })
    expect(text('.grid-lost')).toBe(LOST)
    for (const [key, held] of KEYS) expect(press(key, held).defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(query('#before'))
  })

  it('takes no key that was pressed before it was drawn, though it is heard only then', async () => {
    const { woods } = await loading()
    await woods.answerRows()
    press('7', {}, 5_000)
    expect(text('.grid-lost')).toBe(COMING)
    await nothing(woods)
  })

  it('is the one that is seen, wherever others have moved the list by then', async () => {
    const { woods } = await loading()
    woods.insertAbove(2_001)
    await woods.answerRows()
    expect(standsAt()).toBe('A604 · Boy')
    keys('7', 'Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([['tree-604', { height: 7 }]])
  })

  it('read anew it is still waited for', async () => {
    const { woods } = await loading()
    click(button('Yenile'))
    await woods.answerRows()
    expect(standsAt()).toBe('A605 · Boy')
    await nothing(woods)
  })

  it('in another list nobody waits for it: they are in no cell', async () => {
    const { woods } = await loading()
    await woods.list(900, (row) => row + 50)
    keys('7', 'Enter')
    expect(text('.grid-lost')).toContain('Hiçbir hücrede değilsiniz.')
    await nothing(woods)
  })

  it('that comes and is closed to them says so, and takes nothing', async () => {
    const woods = await openWoods({ writable: (n) => (n > 200 ? ['note'] : ['height']) })
    click(at(2, 'Boy'))
    goFar()
    await woods.answerRows()
    keys('8', 'Enter')
    expect(text('.write-hint')).toBe('Bu hücreye yazamazsınız.')
    await nothing(woods)
  })

  /** Row for row down to the last that is read, and on. */
  const enterInto = async (): Promise<Woods> => {
    const woods = await openWoods({ total: 1_000 })
    scrollBy({ top: 195 * rowHeight() })
    click(at(199, 'Boy'))
    keys('7', '5', 'Enter')
    expect([box(), rowAt(200)?.contains(document.activeElement)]).toEqual([null, true])
    return woods
  }

  it('opened under a key that was pressed before, it does not take that either', async () => {
    const woods = await enterInto()
    await woods.answerRows()
    press('8', {}, 5_000)
    expect([isInCell(), box(), text('.grid-lost')]).toEqual([false, null, COMING])
    await settle()
    expect(changes(woods)).toEqual([['tree-199', { height: 75 }]])
  })

  it('Enter leads into it: it is opened when it is there, and typed in', async () => {
    const woods = await enterInto()
    expect(all('.grid-lost')).toHaveLength(0)
    await woods.answerRows()
    // What stands there is marked, to be written over.
    expect([standsAt(), box()?.value, box()?.selectionEnd]).toEqual(['A200 · Boy', '3', 1])
    keys('8', 'Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-199', { height: 75 }],
      ['tree-200', { height: 8 }],
    ])
  })

  it('but not once a letter was typed too early: nothing goes anywhere from then on', async () => {
    const woods = await enterInto()
    keys('8')
    await woods.answerRows()
    keys('0', 'Enter', '8', '5', 'Enter')
    expect([isInCell(), box()]).toEqual([false, null])
    await settle()
    expect(changes(woods)).toEqual([['tree-199', { height: 75 }]])
  })

  it.each([
    ['Esc', () => press('Escape')],
    [
      'going to another field',
      () => {
        act(() => {
          query('#before').focus()
        })
      },
    ],
  ])('%s, and it is not opened when it comes', async (_name, leave) => {
    const woods = await enterInto()
    leave()
    const { activeElement } = document
    await woods.answerRows()
    expect([rowAt(200)?.textContent.includes('A200'), box()]).toEqual([true, null])
    // Nobody is brought back to the table by it.
    if (activeElement === query('#before')) expect(document.activeElement).toBe(activeElement)
    else expect(standsAt()).toBe('A200 · Boy')
  })

  it('gone from there to one that has long been read, that one takes a key of any time', async () => {
    const woods = await enterInto()
    press('ArrowUp')
    press('9', {}, 5_000)
    expect([standsAt(), box()?.value]).toEqual(['A199 · Boy', '9'])
    press('Escape')
    await settle()
    expect(woods.sent).toHaveLength(1)
  })

  it('Tab of who only looks around leads out of the table', async () => {
    await loading()
    expect(press('Tab').defaultPrevented).toBe(false)
    expect([isInCell(), all('.grid-lost').length]).toEqual([true, 0])
  })

  it('Tab in the middle of typing does not lead out of the table', async () => {
    const woods = await enterInto()
    expect(press('Tab').defaultPrevented).toBe(true)
    expect([isInCell(), text('.grid-lost')]).toEqual([false, COMING])
    await settle()
    expect(woods.sent).toHaveLength(1)
  })

  // Drawn anew between the two, it tells of no click.
  it.each([[['click']], [['pointerdown']], [['pointerdown', 'click']]])(
    'is gone to with a press, in the column under it (%j)',
    async (events) => {
      const { woods, row, x } = await loading()
      for (const kind of events) pressOn(rowAt(row - 1), kind, x)
      await woods.answerRows()
      keys('9', 'Enter')
      press('Escape')
      await settle()
      expect(changes(woods)).toEqual([[`tree-${String(row - 1)}`, { height: 9 }]])
    },
  )

  it('pressed beside an open cell: what is in its box is written', async () => {
    const woods = await openWoods({ total: 1_000 })
    const x = xOf('Boy')
    // The first of the rows after it are still on their way.
    scrollBy({ top: 195 * rowHeight() })
    click(at(199, 'Boy'))
    type('75')
    pressOn(query('.grid-row.is-coming'), 'pointerdown', x)
    expect(box()).toBeNull()
    keys('9')
    await woods.answerRows()
    keys('9', 'Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([['tree-199', { height: 75 }]])
    expect(woods.stores.unsaved()).toBe(0)
  })

  it('could not be read: asked for again, they are still in it', async () => {
    let isDown = false
    const woods = await openWoods({ total: 1_000, isDown: () => isDown })
    click(at(2, 'Boy'))
    isDown = true
    goFar()
    await woods.answerRows()
    const again = button('Yeniden dene')
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => {
      again.dispatchEvent(down)
    })
    // So the focus stays in the table.
    expect(down.defaultPrevented).toBe(true)
    isDown = false
    click(again)
    await woods.answerRows()
    keys('7', '5')
    expect([standsAt(), box()?.value]).toEqual(['A605 · Boy', '75'])
  })
})

it('in a heading no letter is taken, and that is said', async () => {
  await openWoods()
  click(query('[role="columnheader"][aria-label="Boy"]'))
  keys('7')
  expect(text('.grid-lost')).toBe('Hiçbir hücrede değilsiniz. Yazmak için önce bir hücre seçin.')
  press('ArrowDown')
  expect(all('.grid-lost')).toHaveLength(0)
})

describe('the way to a cell of the list', () => {
  /** Its record is in another list, which is read only once it is looked for. */
  const away = async (): Promise<{ woods: Woods; onFind: ReturnType<typeof vi.fn> }> => {
    const onFind = vi.fn()
    const woods = await openWoods({ panel: { onFind } })
    click(at(2, 'Boy'))
    type('uzun')
    press('ArrowRight')
    await settle()
    click(button('1 hücre kaydedilmedi'))
    await woods.list(500, (row) => row + 100)
    click(button('Hücreye git'))
    expect(onFind).toHaveBeenCalledWith('Koru 0 / 2')
    return { woods, onFind }
  }

  it('leads there once the row has come', async () => {
    const { woods } = await away()
    expect(text('.grid-status')).toContain('Hücreye gidiliyor.')
    expect(document.activeElement).toBe(query('[role="grid"]'))
    await woods.list(5, (row) => row)
    expect([standsAt(), box()?.value]).toEqual(['A2 · Boy', 'uzun'])
    expect(text('.grid-status')).not.toContain('gidiliyor')
  })

  it('what is typed on the way is taken by no cell, and that is said', async () => {
    const { woods } = await away()
    keys('8')
    await woods.list(5, (row) => row)
    keys('8', 'Enter')
    expect(box()).toBeNull()
    expect(text('.grid-lost')).toBe('Hiçbir hücrede değilsiniz. Yazmak için önce bir hücre seçin.')
    expect(text('.grid-status')).not.toContain('gidiliyor')
    await settle()
    expect(woods.sent).toHaveLength(0)
  })

  it('is taken also by whoever has just been refused a letter: from then on it is as from any cell', async () => {
    const { woods } = await away()
    const x = xOf('Boy')
    scrollBy({ top: 300 * rowHeight() })
    pressOn(query('.grid-row.is-coming'), 'click', x)
    keys('7')
    expect(text('.grid-lost')).toBe(COMING)
    // Told of by a click alone, as by a program that reads the page aloud.
    click(button('Hücreye git'))
    expect(all('.grid-lost')).toHaveLength(0)
    keys('8')
    expect(text('.grid-lost')).toBe(NO_CELL)
    await settle()
    expect(woods.sent).toHaveLength(0)
  })

  it('takes them from the cell they were in at once', async () => {
    const { woods } = await away()
    click(at(3, 'Boy'))
    click(button('Hücreye git'))
    keys('8', 'Enter')
    expect(box()).toBeNull()
    await settle()
    expect(woods.sent).toHaveLength(0)
  })

  it('does not lead away whoever has only pressed another cell', async () => {
    const { woods } = await away()
    act(() => {
      at(3, 'Boy').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    })
    click(at(3, 'Boy'))
    await woods.list(1_000, (row) => (row === 3 ? 103 : row === 103 ? 3 : row))
    expect([box(), standsAt()]).toEqual([null, 'A103 · Boy'])
  })

  it('that is not in the list that came is said', async () => {
    const { woods } = await away()
    await woods.list(5, (row) => row + 200)
    expect(text('.grid-lost')).toBe('Aranan satır gelen listede yok. Satırı bulup hücresini seçin.')
    expect(text('.grid-status')).not.toContain('gidiliyor')
  })

  it('is given up when the person goes on elsewhere: what they type stays where they are', async () => {
    const { woods } = await away()
    act(() => {
      at(3, 'Boy').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    })
    click(at(3, 'Boy'))
    keys('1', '4')
    const element = box()
    // Now the row it leads to is there.
    await woods.list(1_000, (row) => (row === 3 ? 103 : row === 103 ? 3 : row))
    expect(at(2, 'Boy').textContent).toBe('uzun')
    expect(box()).toBe(element)
    keys('5', 'Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([['tree-103', { height: 145 }]])
    expect(at(2, 'Boy').textContent).toBe('uzun')
  })

  it('the list it leads to has not the row they went on in: that text is listed, and no cell takes the rest', async () => {
    const { woods } = await away()
    click(at(3, 'Boy'))
    act(() => {
      at(3, 'Boy').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    })
    keys('3', '4')
    await woods.list(5, (row) => row)
    expect(box()).toBeNull()
    keys('5', '6')
    expect(text('.grid-lost')).toBe('Hiçbir hücrede değilsiniz. Yazmak için önce bir hücre seçin.')
    await settle()
    expect(woods.sent).toHaveLength(0)
    expect(woods.writes.seen().problems.map(({ cells }) => cells[0]?.text)).toEqual(['uzun', '34'])
    // Gone once they stand on a cell.
    press('ArrowDown')
    expect(all('.grid-lost')).toHaveLength(0)
    expect(standsAt()).toBe('A3 · Boy')
  })

  it('is given up for a key alone, also outside the table', async () => {
    const { woods } = await away()
    act(() => {
      query('#before').focus()
    })
    press('x')
    await woods.list(1_000, (row) => row)
    expect([box(), document.activeElement]).toEqual([null, query('#before')])
  })
})

describe('leaving no trace is not enough', () => {
  it('the same problem in another cell is said again', async () => {
    await openWoods()
    const said: (Element | null)[] = []
    for (const row of [2, 3, 4]) {
      click(at(row, 'Boy'))
      type('uzun')
      press('ArrowRight')
      await settle()
      said.push(query('.write-status [role="alert"]'))
    }
    expect(new Set(said).size).toBe(3)
  })

  it('OK leads back to the cell somebody stands on', async () => {
    const woods = await openWoods()
    woods.byOther(2, { last: 'başka' })
    click(at(2, 'Boy'))
    type('7')
    press('ArrowRight')
    await settle()
    act(() => {
      button('Tamam').focus()
    })
    click(button('Tamam'))
    expect(focusIn()).toBe('A2 · Dikim tarihi')
  })

  it('the words under a list are a part of it: a press there leaves the cell open', async () => {
    await openWoods()
    click(at(2, 'Tür'))
    press('m')
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    act(() => {
      query('.cell-list-foot p').dispatchEvent(down)
    })
    expect(down.defaultPrevented).toBe(true)
  })
})

describe('what is pasted into the box', () => {
  const paste = (pasted: string): Event => {
    const event = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), {
      clipboardData: { getData: () => pasted },
    })
    act(() => {
      box()?.dispatchEvent(event)
    })
    return event
  }

  it.each([
    ['two rows', 'a\r\nb\r\n'],
    ['two cells', 'a\tb'],
  ])('%s are not made one text: nothing is taken, and it is said', async (_name, pasted) => {
    const woods = await openWoods()
    click(at(2, 'Son sütun'))
    press('F2')
    expect(paste(pasted).defaultPrevented).toBe(true)
    expect(text('.write-hint')).toBe(
      'Buraya tek hücre yapıştırılabilir. Kopyaladığınızda birden çok hücre ya da satır var.',
    )
    press('Enter')
    press('Escape')
    await settle()
    expect([woods.sent.length, woods.stores.unsaved()]).toEqual([0, 0])
  })

  it('one cell is, with the end of its line; and a long text has lines', async () => {
    await openWoods()
    click(at(2, 'Son sütun'))
    press('F2')
    expect(paste('a b\r\n').defaultPrevented).toBe(false)
    press('Escape')
    click(at(2, 'Açıklama'))
    press('F2')
    expect(paste('a\r\nb').defaultPrevented).toBe(false)
  })
})

it('Enter that ends a composed letter writes nothing yet', async () => {
  const woods = await openWoods()
  click(at(2, 'Son sütun'))
  type('ê')
  const event = press('Enter', { isComposing: true })
  expect([event.defaultPrevented, box()?.value]).toEqual([false, 'ê'])
  await settle()
  expect(woods.sent).toHaveLength(0)
  press('Enter')
  await settle()
  expect(changes(woods)).toEqual([['tree-2', { last: 'ê' }]])
})

it('the end of an edit that is over does not close the one that is open by now', async () => {
  const woods = await openWoods()
  click(at(2, 'Boy'))
  type('75')
  woods.writes.leave({ typed: '7', onward: null, mode: 'type', run: 'height' })
  expect(woods.writes.isOpen()).toBe(true)
  press('Enter')
  press('Escape')
  await settle()
  expect(changes(woods)).toEqual([['tree-2', { height: 75 }]])
})
