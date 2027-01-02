import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { translator } from '../../messages.ts'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { tree } from '../../test/grid-fixtures.ts'
import { all, cellAt, click, press, query, scrollBy, setupGrid, text } from '../test-support.tsx'
import { NOTHING_TYPED } from '../typing.ts'
import type { EditStart } from '../writing.ts'
import { CellEditor } from './CellEditor.tsx'
import { guardAt, openGroups } from './test-groups.tsx'
import {
  add,
  at as newAt,
  lines as newLines,
  open as openRows,
  says as newSays,
  values,
} from './test-new-rows.ts'
import {
  box,
  openWoods,
  placeOf,
  settle,
  standsAt,
  typeInto,
  WOODS,
  type Woods,
} from './test-table.tsx'

// "Hücreye git" for a cell that is open already, as with a double click (decision 0024, section 1). The button leaves
// the focus in the box, so the box stays what it is: with the text in it, not written in part, and it takes the keys.

setupGrid()
installDialogDouble()
afterEach(() => {
  vi.unstubAllGlobals()
})

const at = (row: number, name: string): HTMLElement => cellAt(row, placeOf(name))
const changes = ({ sent }: Woods): readonly unknown[] =>
  sent.map((one) => [one.record, one.changes])
const named = (name: string, within = '.grid-panel'): HTMLElement => {
  const found = all(`${within} button`).find((one) => one.textContent.trim() === name)
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
/** With the mouse, as the browser tells of it: the focus goes to the button unless that lets it be. */
const pressOn = (element: HTMLElement): void => {
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
  act(() => {
    element.dispatchEvent(down)
  })
  if (!down.defaultPrevented)
    act(() => {
      element.focus()
    })
  click(element)
}
const goTwice = (): void => {
  pressOn(named('Hücreye git'))
  pressOn(named('Hücreye git'))
}
const type = (value: string): void => {
  press(value.slice(0, 1))
  if (value.length > 1) typeInto(value)
}
/** What cannot be read there is in the list, which is open. */
const refused = async (row: number, name: string, value: string): Promise<void> => {
  click(at(row, name))
  type(value)
  press('Enter')
  press('Escape')
  await settle()
  pressOn(query('.write-problems'))
}
const isInBox = (): boolean => box() !== null && document.activeElement === box()

describe('"Hücreye git", pressed twice', () => {
  it('leaves a box that writes: two values that are typed then go to two rows', async () => {
    const woods = await openWoods()
    await refused(2, 'Boy', 'abc')
    goTwice()
    expect([standsAt(), box()?.value, isInBox()]).toEqual(['A2 · Boy', 'abc', true])
    typeInto('12')
    press('Enter')
    expect([standsAt(), box()?.value]).toEqual(['A3 · Boy', '3'])
    typeInto('14')
    press('Enter')
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { height: 12 }],
      ['tree-3', { height: 14 }],
    ])
    expect(document.querySelector('.write-problems')).toBeNull()
  })

  it('loses nothing to whoever presses another cell then', async () => {
    const woods = await openWoods()
    await refused(2, 'Boy', 'abc')
    goTwice()
    typeInto('12')
    act(() => {
      query('[role="grid"]').focus()
    })
    click(at(5, 'Boy'))
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { height: 12 }]])
  })

  it('does not write half of what is being typed: it stays in the box, and goes on there', async () => {
    const woods = await openWoods()
    await refused(2, 'Boy', 'abc')
    pressOn(named('Hücreye git'))
    typeInto('1')
    pressOn(named('Hücreye git'))
    await settle()
    expect([standsAt(), box()?.value, isInBox()]).toEqual(['A2 · Boy', '1', true])
    expect(woods.sent).toHaveLength(0)
    expect(text('.problem-line')).toContain('abc')
    typeInto('12')
    press('Enter')
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { height: 12 }]])
  })

  describe('while another list is on its way (writing-random, 1573)', () => {
    const halfTyped = async (): Promise<Woods> => {
      const woods = await openWoods()
      await refused(2, 'Boy', 'abc')
      pressOn(named('Hücreye git'))
      typeInto('1')
      return woods
    }

    it('the box stays as well, and half of a value is not written', async () => {
      const woods = await halfTyped()
      woods.listLater(1_000, (row) => (row === 0 ? 1_000 : row - 1))
      expect(query('[role="grid"]').classList.contains('is-stale')).toBe(true)
      pressOn(named('Hücreye git'))
      expect([standsAt(), box()?.value, isInBox()]).toEqual(['A2 · Boy', '1', true])
      await woods.answerRows()
      await settle()
      expect(woods.sent).toHaveLength(0)
      // It is the same record, in its new place.
      expect([standsAt(), box()?.value, isInBox()]).toEqual(['A2 · Boy', '1', true])
      typeInto('12')
      press('Enter')
      await settle()
      expect(changes(woods)).toEqual([['tree-2', { height: 12 }]])
    })

    it('and where the row is not in that list, it is listed and not written', async () => {
      const woods = await halfTyped()
      woods.listLater(500, (row) => row + 100)
      pressOn(named('Hücreye git'))
      await woods.answerRows()
      await settle()
      expect(box()).toBeNull()
      expect(woods.sent).toHaveLength(0)
      expect(text('.problem-line')).toContain('1')
    })
  })

  it('and Esc closes it, for good', async () => {
    const woods = await openWoods()
    await refused(2, 'Boy', 'abc')
    goTwice()
    typeInto('12')
    press('Escape')
    expect([box(), standsAt()]).toEqual([null, 'A2 · Boy'])
    await settle()
    expect(woods.sent).toHaveLength(0)
  })

  it('brings a box into sight again that was scrolled away from', async () => {
    await openWoods()
    await refused(2, 'Boy', 'abc')
    pressOn(named('Hücreye git'))
    typeInto('12')
    scrollBy({ top: 9_000 })
    pressOn(named('Hücreye git'))
    expect(query('.grid-scroller').scrollTop).toBeLessThan(200)
    expect([standsAt(), box()?.value, isInBox()]).toEqual(['A2 · Boy', '12', true])
  })

  it('to one cell and then to another writes the first and opens the other', async () => {
    const woods = await openWoods()
    await refused(2, 'Boy', 'abc')
    click(at(4, 'Boy'))
    type('def')
    press('Enter')
    press('Escape')
    const ways = (): readonly HTMLElement[] =>
      all('.problem-actions button').filter((one) => one.textContent === 'Hücreye git')
    pressOn(ways()[0] ?? document.body)
    typeInto('12')
    pressOn(ways().at(-1) ?? document.body)
    expect([standsAt(), box()?.value]).toEqual(['A4 · Boy', 'def'])
    typeInto('14')
    press('Enter')
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { height: 12 }],
      ['tree-4', { height: 14 }],
    ])
  })

  it('to one cell and then to another of its row: what is in the first is not written into that', async () => {
    const woods = await openWoods()
    await refused(2, 'Boy', 'abc')
    click(at(2, 'Dikim tarihi'))
    type('def')
    press('Enter')
    press('Escape')
    await settle()
    const wayTo = (name: string): HTMLElement => {
      const line = all('.problem-line').find((one) => one.textContent.includes(name))
      const way = [...(line?.querySelectorAll('button') ?? [])].find(
        (one) => one.textContent === 'Hücreye git',
      )
      if (way === undefined) throw new Error(`no way to ${name}`)
      return way
    }
    pressOn(wayTo('Boy'))
    typeInto('12')
    pressOn(wayTo('Dikim tarihi'))
    expect([standsAt(), box()?.value, isInBox()]).toEqual(['A2 · Dikim tarihi', 'def', true])
    typeInto('01.02.2026')
    press('Enter')
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { height: 12 }],
      ['tree-2', { planted: '2026-02-01' }],
    ])
  })

  it('also where the cell was lost in the middle of a text (writing-random, 70014)', async () => {
    const woods = await openWoods()
    click(at(2, 'Açıklama'))
    type('M0')
    await woods.list(500, (row) => row + 100)
    expect(box()).toBeNull()
    await woods.list(1_000, (row) => row)
    pressOn(query('.write-problems'))
    goTwice()
    expect(box()?.value).toBe('M0')
    typeInto('M025Z')
    press('Enter')
    expect(standsAt()).toBe('A3 · Açıklama')
    await settle()
    expect(changes(woods)).toEqual([['tree-2', { note: 'M025Z' }]])
  })

  it('in a cell that is chosen from a list as well', async () => {
    const woods = await openWoods()
    await refused(2, 'Tür', 'yok böyle')
    goTwice()
    typeInto('Çam')
    press('Enter')
    typeInto('Meşe')
    press('Enter')
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { species: 'pine' }],
      ['tree-3', { species: 'oak' }],
    ])
  })

  it('and in one that names a record', async () => {
    const woods = await openGroups()
    await refused(2, '1. bekçi', 'K-01')
    goTwice()
    typeInto('K-014')
    press('Enter')
    typeInto('K-015')
    press('Enter')
    await settle()
    expect(changes(woods)).toEqual([
      ['tree-2', { guards: { set: [guardAt(0, 'g14')] } }],
      ['tree-3', { guards: { set: [guardAt(0, 'g15')] } }],
    ])
  })

  it('and in the sheet of a phone', async () => {
    const woods = await openWoods()
    await refused(2, 'Boy', 'abc')
    vi.stubGlobal('matchMedia', (asked: string) =>
      Object.assign(new EventTarget(), { matches: asked === '(pointer: coarse)' }),
    )
    goTwice()
    expect(document.querySelectorAll('dialog.edit-sheet')).toHaveLength(1)
    typeInto('12')
    pressOn(named('Kaydet', 'dialog.edit-sheet'))
    await settle()
    expect(document.querySelector('dialog.edit-sheet')).toBeNull()
    expect(changes(woods)).toEqual([['tree-2', { height: 12 }]])
  })

  it('and in a row under the list', async () => {
    const woods = await openRows()
    add()
    typeInto('W07')
    press('Enter')
    press('Escape')
    await settle()
    expect(newLines()).toHaveLength(1)
    goTwice()
    expect(standsAt()).toContain('Bölge')
    typeInto('B-1')
    press('Enter')
    press('Escape')
    await settle()
    expect(values(woods)).toEqual([{ tree_no: 'W07', plot_of: { id: 'b1' } }])
  })
})

it('"Hücreye git" of what was undone, pressed twice, leaves a box that writes as well', async () => {
  const woods = await openWoods({ total: 400 })
  click(at(2, 'Boy'))
  type('7')
  press('Enter')
  await settle()
  press('Escape')
  for (let i = 0; i < 3; i += 1) press('PageDown')
  press('z', { ctrlKey: true })
  await settle()
  // Twice before anything is drawn anew: it goes away with the first press.
  const way = named('Hücreye git', '.write-status')
  act(() => {
    way.click()
    way.click()
  })
  expect(standsAt()).toBe('A2 · Boy')
  typeInto('12')
  press('Enter')
  typeInto('14')
  press('Enter')
  await settle()
  expect(changes(woods).slice(1)).toEqual([
    ['tree-2', { height: 12 }],
    ['tree-3', { height: 14 }],
  ])
})

it('the button for a new row, pressed twice, leaves the box of its number open', async () => {
  await openRows()
  add()
  add()
  expect([newSays(0, 'Ağaç no'), isInBox()]).toEqual(['', true])
  typeInto('W07')
  press('Tab')
  expect(newAt(0, 'Ağaç no').textContent).toBe('W07')
  expect(standsAt()).not.toContain('Ağaç no')
})

it('another edit has a box of its own wherever it is drawn: it begins anew, and it writes', async () => {
  const { writes } = await openWoods()
  const column = WOODS.columns.find(({ path }) => path === 'height')
  if (column === undefined) throw new Error('no column')
  const place = document.body.appendChild(document.createElement('div'))
  const root = createRoot(place)
  const ended: unknown[] = []
  const show = (typed: string | null): void => {
    const start: EditStart = { ...NOTHING_TYPED, typed, mode: 'type', run: 'height' }
    act(() => {
      root.render(
        <CellEditor
          {...{ writes, column, start }}
          context={{ t: translator('tr'), locale: 'tr', lists: {} }}
          record={tree(2, { height: 3 })}
          onEnd={(way) => ended.push(way)}
          onHint={() => undefined}
        />,
      )
    })
  }
  const input = (): HTMLInputElement | null => place.querySelector('input')
  show('7')
  // It is over, and the next is there before anything was drawn without a box.
  input()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  show('8')
  expect([input()?.value, document.activeElement === input()]).toEqual(['8', true])
  input()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  expect(ended).toEqual(['below', 'below'])
  act(() => {
    root.unmount()
  })
  place.remove()
})
