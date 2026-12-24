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
  setupGrid,
  text,
} from '../test-support.tsx'
import { box, openWoods, placeOf, settle, standsAt, typeInto, type Woods } from './test-table.tsx'

// One edit is one thing (decision 0024, section 1): the record, the column and the text in it. Whatever
// happens to the elements on the page meanwhile, it neither loses a letter nor goes to another cell.

setupGrid()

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
const button = (name: string): HTMLElement => {
  const found = all('button').find((one) => one.textContent.trim() === name)
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
const NARROW = 300
const WIDE = 4_000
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

  it('the row is on its way: the same', async () => {
    const woods = await openWoods({ total: 1_000 })
    click(at(2, 'Boy'))
    // Far beyond what was read ahead.
    for (let i = 0; i < 60; i += 1) press('PageDown')
    keys('1')
    expect(box()).toBeNull()
    keys('4')
    expect(text('.grid-active')).toContain('14')
    await woods.answerRows()
    expect(box()?.value).toBe('14')
    const row = standsAt()
    keys('Enter')
    press('Escape')
    await settle()
    expect(woods.sent.map((one) => one.changes)).toEqual([{ height: 14 }])
    expect(row).toBe(`A${woods.sent[0]?.record.slice('tree-'.length) ?? ''} · Boy`)
  })

  it('a list that is read anew meanwhile has another row there: it is not opened, and said', async () => {
    const woods = await openWoods({ total: 1_000 })
    click(at(2, 'Boy'))
    for (let i = 0; i < 60; i += 1) press('PageDown')
    keys('7')
    click(button('Yenile'))
    await woods.answerRows()
    expect(box()).toBeNull()
    expect(text('.grid-lost')).toContain('“7”')
    // The row that is there now can be written in.
    act(() => {
      query('[role="gridcell"][tabindex="0"]').focus()
    })
    keys('8')
    expect(box()?.value).toBe('8')
    expect(woods.sent).toHaveLength(0)
  })

  it('Esc takes them back, and so does nothing else in silence', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(2, 'Boy'))
    keys('1', '2')
    press('Escape')
    expect(at(2, 'Boy').textContent).toBe('3 m')
    keys('7')
    click(at(5, 'Boy'))
    expect(text('.grid-lost')).toBe('“7” kaydedilmedi: hücre daha açılmamıştı.')
    woods.kitComes()
    await settle()
    expect([box(), standsAt(), woods.sent.length]).toEqual([null, 'A5 · Boy', 0])
    // Said until something is typed again.
    keys('4')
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
  })

  it('what cannot be done over again ends them, and it is said', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(2, 'Boy'))
    keys('7', 'ArrowLeft', '9', 'Enter')
    woods.kitComes()
    expect([standsAt(), box()?.value]).toEqual(['A2 · Boy', '7'])
    expect(text('.write-hint')).toBe(
      'Hücre geç açıldı. Buradan sonra yazdıklarınız alınmadı; kaldığınız yerden sürdürün.',
    )
    press('Escape')
    expect(woods.sent).toHaveLength(0)
  })

  it('twenty cells that were filled in before it are all written', async () => {
    const woods = await openWoods({ kitLater: true })
    click(at(0, 'Boy'))
    for (let n = 0; n < 25; n += 1) keys(...Array.from(String(n + 10)), 'Enter')
    woods.kitComes()
    await settle()
    expect(woods.sent.map((one) => one.changes)).toEqual(
      Array.from({ length: 20 }, (_, n) => ({ height: n + 10 })),
    )
    expect([standsAt(), box()?.value]).toEqual(['A20 · Boy', '30'])
    expect(text('.write-hint')).toContain('kaldığınız yerden')
  })

  it('a cell nobody may write takes none of them', async () => {
    const woods = await openWoods({ kitLater: true, writable: () => ['note'] })
    click(at(2, 'Boy'))
    keys('7')
    woods.kitComes()
    expect([box(), at(2, 'Boy').textContent]).toEqual([null, '3 m'])
    expect(text('.write-hint')).toBe('Bu hücreye yazamazsınız.')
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
    woods.kitComes()
    expect(box()).toBeNull()
  })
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
    await woods.list(5, (row) => row)
    expect([standsAt(), box()?.value]).toEqual(['A2 · Boy', 'uzun'])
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
