import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { column } from '../../test/grid-fixtures.ts'
import {
  all,
  cellAt,
  click,
  press,
  query,
  rowAt,
  scrollBy,
  setupGrid,
  text,
} from '../test-support.tsx'
import type { GridView } from '../types.ts'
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

// What is typed goes whole to its cell or nowhere (decision 0024, section 1): the same in a cell that names a
// record, in the sheet of a phone, and on the ways between the table and the list of what was not saved.

setupGrid()
installDialogDouble()
vi.setConfig({ testTimeout: 30_000 })

const VIEW: GridView = {
  ...WOODS,
  columns: [
    ...WOODS.columns,
    column('guard', 'Bekçi', 'link', { write: { field: 'guard', required: false, link: true } }),
  ],
}
const NO_CELL = 'Hiçbir hücrede değilsiniz. Yazmak için önce bir hücre seçin.'

interface Guarded {
  readonly woods: Woods
  /** Every text that was looked up. */
  readonly asked: readonly string[]
}
/** There is a guard for every text: half of one would find somebody too. */
async function openGuarded(options: WoodsOptions = {}): Promise<Guarded> {
  const asked: string[] = []
  const names: WoodsOptions['names'] = {
    resolve: (_project, _type, { resolve }) => {
      asked.push(...resolve.map((one) => one.text))
      const resolved = resolve.map((one) => ({ id: `guard ${one.text}` }))
      return Promise.resolve({ ok: true, data: { resolved, stamp: '' } })
    },
    options: () => Promise.resolve({ ok: true, data: { options: [], hasMore: false, stamp: '' } }),
  }
  const woods = await openWoods({ view: VIEW, names, applied: () => ({ guard: null }), ...options })
  return { woods, asked }
}

const at = (row: number, name: string): HTMLElement => cellAt(row, placeOf(name))
const changes = ({ sent }: Woods): readonly unknown[] =>
  sent.map((one) => [one.record, one.changes])
const listed = ({ writes }: Woods): readonly (string | undefined)[] =>
  writes.seen().problems.map(({ cells }) => cells[0]?.text)
const lost = (): readonly string[] => all('.grid-lost').map((one) => one.textContent)
const keys = (...pressed: readonly string[]): void => {
  for (const key of pressed) {
    const element = box()
    if (element !== null && document.activeElement === element && key.length === 1)
      typeInto(element.value + key)
    else press(key)
  }
}
const button = (name: string): HTMLElement => {
  const found = all('button').find((one) => (one.ariaLabel ?? one.textContent.trim()) === name)
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
/** As a browser does it: the press takes the focus unless it is told not to, and only then is it a click. */
function pressOn(element: HTMLElement): void {
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
  act(() => {
    element.dispatchEvent(down)
    if (!down.defaultPrevented) element.focus()
  })
  click(element)
}
const sheet = (): HTMLElement | null => document.querySelector('dialog.edit-sheet')
/** With a finger, where the column stands also while the row is on its way. */
function touch(row: number, name: string): void {
  const { left, width } = query(
    `.grid-body > :not(.is-coming) [data-column="${String(placeOf(name))}"]`,
  ).style
  const clientX = parseFloat(left) + parseFloat(width) / 2
  const target = rowAt(row)?.querySelector(`[data-column="${String(placeOf(name))}"]`) ?? rowAt(row)
  const event = { bubbles: true, cancelable: true, clientX }
  act(() => {
    const down = new MouseEvent('pointerdown', event)
    target?.dispatchEvent(Object.assign(down, { pointerType: 'touch' }))
  })
  act(() => {
    target?.dispatchEvent(new MouseEvent('click', event))
  })
}

/** To where the rows end that are there: the first of those that are still on their way. */
function toEdge(): number {
  const height = parseFloat(query('.grid-scroller').style.getPropertyValue('--grid-row'))
  scrollBy({ top: 195 * height })
  return Number(query('.grid-row.is-coming').dataset['row'])
}

describe('a number of another record', () => {
  it('typed before its row is there is looked up whole, and so is the one after it', async () => {
    const { woods, asked } = await openGuarded()
    const coming = toEdge()
    touch(coming, 'Bekçi')
    keys('K', '-', '1', 'Enter', 'K', '-', '2', 'Enter')
    expect(box()).toBeNull()
    await woods.answerRows()
    press('Escape')
    await settle()
    expect(asked).toEqual(['K-1', 'K-2'])
    expect(changes(woods)).toEqual([
      [`tree-${String(coming)}`, { guard: { id: 'guard K-1' } }],
      [`tree-${String(coming + 1)}`, { guard: { id: 'guard K-2' } }],
    ])
  })

  it('whose record leaves the list half typed is not looked up: it is listed, and no cell takes the rest', async () => {
    const { woods, asked } = await openGuarded()
    click(at(2, 'Bekçi'))
    keys('K', '-', '0')
    await woods.list(300, (row) => row + 100)
    expect(box()).toBeNull()
    keys('1', '4', 'Enter')
    await settle()
    expect([asked, woods.sent.length, listed(woods)]).toEqual([[], 0, ['K-0']])
    expect(lost()).toEqual([NO_CELL])
  })
})

it('what writing takes is made anew under an open cell: the box does not begin again with half of it', async () => {
  const { woods, asked } = await openGuarded()
  click(at(2, 'Bekçi'))
  keys('K', '-', '0')
  woods.kitGoes()
  keys('1')
  woods.kitComes()
  keys('4', 'Enter')
  await settle()
  expect([box(), asked, woods.sent.length, listed(woods)]).toEqual([null, [], 0, ['K-0']])
  expect(lost()).toEqual([NO_CELL])
})

describe('the sheet of a phone', () => {
  it('goes with its record: what was typed is listed, and no cell takes the rest', async () => {
    const { woods, asked } = await openGuarded()
    touch(2, 'Bekçi')
    touch(2, 'Bekçi')
    expect(sheet()).not.toBeNull()
    keys('K', '-', '0')
    await woods.list(300, (row) => row + 100)
    expect(sheet()).toBeNull()
    keys('1', '4', 'Enter')
    await settle()
    expect([asked, woods.sent.length, listed(woods)]).toEqual([[], 0, ['K-0']])
    expect(lost()).toEqual([NO_CELL])
  })

  it('is there again for the next row once that has come, with what was typed meanwhile', async () => {
    const { woods } = await openGuarded()
    const coming = toEdge()
    touch(coming - 1, 'Boy')
    touch(coming - 1, 'Boy')
    typeInto('7')
    keys('Enter')
    expect(sheet()).toBeNull()
    keys('8')
    await woods.answerRows()
    expect([sheet() !== null, box()?.value]).toEqual([true, '8'])
    click(button('Kaydet'))
    await settle()
    expect(changes(woods)).toEqual([
      [`tree-${String(coming - 1)}`, { height: 7 }],
      [`tree-${String(coming)}`, { height: 8 }],
    ])
  })

  it('opens for a row that was touched twice on its way; touching another one lets go of it', async () => {
    const { woods } = await openGuarded()
    const coming = toEdge()
    touch(coming, 'Bekçi')
    touch(coming, 'Bekçi')
    touch(coming + 1, 'Bekçi')
    touch(coming + 1, 'Bekçi')
    await woods.answerRows()
    expect(sheet()?.querySelector('h2')?.textContent).toContain(String(coming + 1))
  })
})

describe('the list of what was not saved', () => {
  /** A height that is no number, and letters that wait in a row that has not come. */
  const waiting = async (): Promise<Woods> => {
    const { woods } = await openGuarded()
    click(at(2, 'Boy'))
    press('u')
    typeInto('uzun')
    press('Enter')
    press('Escape')
    click(button('1 hücre kaydedilmedi'))
    const coming = toEdge()
    touch(coming, 'Bekçi')
    keys('K', '-', '9')
    expect(text('.grid-active')).toContain('K-9')
    return woods
  }
  const LOST = 'Bekçi sütununa yazdığınız “K-9” kaydedilmedi: hücre daha açılmamıştı.'

  it('the way to a cell lets go of what waits, and that is still said there', async () => {
    const woods = await waiting()
    pressOn(button('Hücreye git'))
    expect([standsAt(), box()?.value]).toEqual(['A2 · Boy', 'uzun'])
    expect(lost()).toEqual([LOST])
    await woods.answerRows()
    expect(woods.sent).toHaveLength(0)
    // Until they choose another one.
    click(at(3, 'Boy'))
    expect(lost()).toEqual([])
  })

  it('so does giving one up, and it leads into no cell', async () => {
    const woods = await waiting()
    pressOn(button('Vazgeç'))
    keys('7')
    await woods.answerRows()
    await settle()
    expect([box(), woods.sent.length]).toEqual([null, 0])
    expect(lost()).toEqual([`${LOST} ${NO_CELL}`])
  })

  it('the way there writes what is in the open box first', async () => {
    const { woods, asked } = await openGuarded()
    click(at(2, 'Boy'))
    press('u')
    typeInto('uzun')
    press('Enter')
    press('Escape')
    click(button('1 hücre kaydedilmedi'))
    click(at(4, 'Bekçi'))
    keys('K', '-', '5')
    pressOn(button('Hücreye git'))
    await settle()
    expect(asked).toEqual(['K-5'])
    expect(changes(woods)).toEqual([['tree-4', { guard: { id: 'guard K-5' } }]])
    expect([standsAt(), box()?.value]).toEqual(['A2 · Boy', 'uzun'])
  })

  it('whoever has chosen no cell yet is in none after the last of it is given up', async () => {
    const { woods } = await openGuarded()
    const { store, view } = woods.writes
    const row = { id: 'tree-2', version: 1, key: 'A2', closed: [], values: { height: 3 } }
    act(() => {
      store.refuse({ view, record: 'tree-2', spot: { field: 'height' }, row }, 'uzun', {
        code: 'wrong_type',
      })
    })
    click(button('1 hücre kaydedilmedi'))
    pressOn(button('Vazgeç'))
    expect(document.activeElement).toBe(query('[role="grid"]'))
    keys('7')
    expect([box(), lost()]).toEqual([null, [NO_CELL]])
    press('ArrowDown')
    keys('7')
    expect(lost()).toEqual([])
  })
})
