import { act } from 'react'
import { describe, expect, it } from 'vitest'
import {
  both,
  fakeRows,
  tree,
  TREES,
  type FakeRows,
  type FakeRowsOptions,
} from '../test/grid-fixtures.ts'
import {
  all,
  answer,
  cellAt,
  click,
  focusIn,
  hand,
  heading,
  letGo,
  openGrid,
  press,
  query,
  resizeGrid,
  rowAt,
  scrollBy,
  setupGrid,
  text,
  typeIn,
} from './test-support.tsx'
import type { GridView } from './types.ts'

setupGrid()

const drawnRows = (): readonly number[] =>
  all('.grid-body > [data-row]').map((row) => Number(row.dataset['row']))

describe('the table', () => {
  it('shows the rows under their headings, the frozen ones in their own part', async () => {
    const { rows } = await openGrid()
    expect(all('.grid-row .grid-frozen')[0]?.textContent).toBe('Koru 0S1A0')
    expect(cellAt(3, 2).textContent).toBe('A3')
    expect(rows.asked).toEqual([0, 100])
    expect(text('.grid-count')).toBe('1.000 kayıt')
  })

  it('draws what is in sight and a little more, not a thousand rows', async () => {
    await openGrid()
    // 400 pixels of rows and eight beyond the edge.
    expect(drawnRows()).toHaveLength(18)
    scrollBy({ top: 10_000 })
    expect(Math.min(...drawnRows())).toBe(242)
    expect(drawnRows()).toHaveLength(26)
    expect(query('.grid-body').style.height).toBe('40000px')
  })

  it('draws one thing for a row that is on its way, and its cells once it is there', async () => {
    const { rows } = await openGrid()
    scrollBy({ top: 20_000 })
    expect(rowAt(505)?.querySelectorAll('[role="gridcell"]')).toHaveLength(1)
    expect(rowAt(505)?.textContent).toBe('Satır yükleniyor')
    await answer(rows)
    expect(cellAt(505, 2).textContent).toBe('A505')
    expect(rows.asked).toEqual([0, 100, 500, 600])
  })

  it('says that there are no rows only when it knows', async () => {
    const { rows } = await openGrid({ total: 0, unanswered: true })
    expect(query('.grid-panel').textContent).not.toContain('henüz kayıt yok')
    expect(text('.grid-count')).toBe('sayılıyor…')
    // Its empty lines, over the whole table.
    expect(query('.grid-body').style.height).toBe('400px')
    await answer(rows)
    expect(query('.grid-body').style.height).toBe('0px')
    expect(text('.grid-message')).toBe('Bu tabloda henüz kayıt yok.')
    expect(text('.grid-count')).toBe('0 kayıt')
  })

  it('says that the rows could not be read, and reads them when asked to', async () => {
    let isDown = true
    const { rows } = await openGrid({
      rows: () => (isDown ? null : { rows: [tree(0)], hasMore: false }),
    })
    expect(text('[role="alert"] p')).toBe('Satırlar okunamadı.')
    isDown = false
    click(query('[role="alert"] button'))
    await answer(rows)
    expect(all('[role="alert"]')).toHaveLength(0)
    expect(cellAt(0, 2).textContent).toBe('A0')
  })

  it('works without the count, and says so', async () => {
    await openGrid({ count: () => null })
    expect(text('.grid-count')).toBe('Kayıt sayısı alınamadı')
    expect(cellAt(0, 2).textContent).toBe('A0')
    expect(query('[role="grid"]').getAttribute('aria-rowcount')).toBe('-1')
  })

  it('keeps the rows before in place, faded, until those of another list are there', async () => {
    const { rows, show } = await openGrid()
    scrollBy({ top: 10_000 })
    await answer(rows)
    const other = fakeRows({ total: 3, at: (n) => tree(7_000 + n) })
    show(other)
    expect(cellAt(255, 2).textContent).toBe('A255')
    expect(query('.grid').classList.contains('is-stale')).toBe(true)
    expect(query('.grid').getAttribute('aria-busy')).toBe('true')
    await answer(other)
    expect(query('.grid-scroller').scrollTop).toBe(0)
    expect(cellAt(0, 2).textContent).toBe('A7000')
    expect(query('.grid').classList.contains('is-stale')).toBe(false)
    expect(text('.grid-count')).toBe('3 kayıt')
  })

  it('does not mix up empty, closed and partly closed', async () => {
    await openGrid({
      at: (n) => (n === 1 ? { ...tree(n), closed: ['height', 'note'] } : tree(n, { height: 4 })),
    })
    const height = all('[role="columnheader"]').findIndex(
      (one) => one.getAttribute('aria-label') === 'Boy',
    )
    expect(cellAt(0, height).textContent).toBe('4 m')
    expect(cellAt(1, height).textContent).toContain('Görmeye yetkiniz yok')
    expect(cellAt(1, height).querySelector('[aria-hidden]')?.textContent).toBe('Kapalı')
    expect(cellAt(2, height + 3).textContent).toBe('')
  })
})

describe('the cell somebody stands on', () => {
  it('belongs to a record: scrolling leaves the focus in it, however far', async () => {
    const { rows } = await openGrid()
    click(cellAt(5, 4))
    expect(focusIn()).toBe('A5 · Tür')
    for (const top of [2_560, 4_000, 8_000, 39_000, 0]) {
      scrollBy({ top })
      await answer(rows)
      expect(focusIn(), String(top)).toBe('A5 · Tür')
      expect(rowAt(5)?.style.top).toBe('200px')
    }
  })

  it('is let go of by the pages and still drawn as it was', async () => {
    // A low window: it is drawn anew for every one of the thirty pages it takes.
    const { rows } = await openGrid({ total: 100_000, room: { width: 700, height: 272 } })
    click(cellAt(5, 4))
    for (let row = 400; row < 4_000; row += 200) {
      scrollBy({ top: row * 40 })
      await answer(rows)
    }
    expect(focusIn()).toBe('A5 · Tür')
    press('ArrowRight')
    expect(focusIn()).toBe('A5 · Boy')
    expect(query('.grid-scroller').scrollTop).toBe(200)
  })

  it('moves with its record when others come in above it', async () => {
    let added = 0
    const at = (n: number): ReturnType<typeof tree> => tree(n < added ? 5_000 + n : n - added)
    const { rows, show } = await openGrid({ at })
    const cell = cellAt(5, 4)
    click(cell)
    // The same element: a word half typed or selected in it is not lost (6-3).
    expect(document.activeElement).toBe(cell)
    added = 3
    const again = { ...rows }
    show(again)
    await answer(rows)
    expect(focusIn()).toBe('A5 · Tür')
    expect(document.activeElement).toBe(cell)
    expect(rowAt(8)?.contains(cell)).toBe(true)
    expect(rowAt(5)?.textContent).toContain('A2')
    press('ArrowDown')
    expect(focusIn()).toBe('A6 · Tür')
  })

  it('does not pass to another record when its own is gone: the focus stays on the table', async () => {
    const { show } = await openGrid({ total: 50 })
    click(cellAt(5, 4))
    const without = fakeRows({ total: 49, at: (n) => tree(n < 5 ? n : n + 1) })
    show(without)
    await answer(without)
    expect(document.activeElement).toBe(query('[role="grid"]'))
    expect(all('[role="gridcell"][tabindex="0"]')).toHaveLength(0)
  })

  it('is not left hanging under a list that became shorter', async () => {
    const { rows, show } = await openGrid()
    scrollBy({ top: 20_000 })
    await answer(rows)
    click(cellAt(505, 4))
    const few = fakeRows({ total: 3, at: (n) => tree(7_000 + n) })
    show(few)
    await answer(few)
    scrollBy({})
    expect(drawnRows()).toEqual([0, 1, 2])
    expect(document.activeElement).toBe(query('[role="grid"]'))
    press('ArrowDown')
    expect(focusIn()).toBe('A7000 · Koru')
  })

  it('takes the focus to a row that is still on its way, and keeps it when that comes', async () => {
    const { rows } = await openGrid()
    click(cellAt(0, 4))
    press('End', { ctrlKey: true })
    expect(document.activeElement?.textContent).toBe('Satır yükleniyor')
    scrollBy({})
    await answer(rows)
    expect(focusIn()).toBe('A999 · Son sütun')
  })

  it.each(['pointerdown', 'keydown', null])(
    'does not go away under somebody when the count comes: the place that was kept waits for nobody (%s)',
    async (kind) => {
      const { promise: counted, resolve: say } = Promise.withResolvers<number>()
      await openGrid({ count: () => counted, panel: { place: { row: 600, left: 0 } } })
      expect(query('.grid-scroller').scrollTop).toBe(0)
      if (kind === 'keydown') {
        query('[role="grid"]').focus()
        press('ArrowDown')
      } else if (kind !== null) hand(kind, cellAt(1, 4))
      await act(async () => {
        say(1_000)
        await counted
      })
      expect(query('.grid-scroller').scrollTop > 0).toBe(kind === null)
    },
  )

  it('waits for the number where the rows that are read end within the screen it was left at', async () => {
    const { promise: counted, resolve: say } = Promise.withResolvers<number>()
    // The first hundred are read, and that there is one more: the browser could not go as far down as row 95.
    const { rows } = await openGrid({
      ...{ total: 110, count: () => counted, panel: { place: { row: 95, left: 30 } } },
      unanswered: true,
    })
    await act(() => rows.answerOne())
    expect(rowAt(0)).not.toBeNull()
    const scroller = query('.grid-scroller')
    expect([scroller.scrollTop, scroller.scrollLeft]).toEqual([0, 0])
    await act(async () => {
      say(110)
      await counted
    })
    expect([scroller.scrollTop, scroller.scrollLeft]).toEqual([95 * 40, 30])
  })

  it('does not wait for the number of a list that is read to its end', async () => {
    const { rows } = await openGrid({
      ...{ total: 60, panel: { place: { row: 55, left: 30 } } },
      ...{ count: () => new Promise<number>(() => undefined), unanswered: true },
    })
    await act(() => rows.answerOne())
    const scroller = query('.grid-scroller')
    expect([scroller.scrollTop, scroller.scrollLeft]).toEqual([55 * 40, 30])
  })

  it('is the one that is pressed, and none when a text is selected there', async () => {
    await openGrid()
    click(cellAt(1, 2))
    const cell = cellAt(4, 2)
    hand('pointerdown', cell)
    window.getSelection()?.selectAllChildren(cell)
    letGo(cell, cell, { x: 30 })
    expect(all('[role="gridcell"][tabindex="0"]')).toHaveLength(0)
    expect(document.activeElement).toBe(query('[role="grid"]'))
    hand('pointerdown', cell)
    letGo(cell, cell)
    expect(focusIn()).toBe('A4 · Ağaç no')
  })

  it('gives the focus up when somebody goes elsewhere, and does not take it back', async () => {
    const { rows, show } = await openGrid()
    click(cellAt(5, 4))
    act(() => {
      query('button').focus()
    })
    scrollBy({ top: 20_000 })
    await answer(rows)
    // Also where the row goes to another place.
    const shifted = fakeRows({ total: 1_000, at: (n) => tree(n === 0 ? 5_000 : n - 1) })
    show(shifted)
    await answer(shifted)
    expect(rowAt(6)?.querySelector('[tabindex="0"]')).toBeTruthy()
    expect(document.activeElement).toBe(query('button'))
  })
})

describe('when the list changes', () => {
  it('the person goes on looking where they look, not where the cell is', async () => {
    // The record of row 5 stands in row 450 by the time that page is read.
    const { rows } = await openGrid({ at: (n) => tree(n === 450 ? 5 : n) })
    click(cellAt(5, 4))
    scrollBy({ top: 16_000 })
    await answer(rows)
    expect(rowAt(450)?.querySelector('[tabindex="0"]')).toBeTruthy()
    expect(focusIn()).toBe('A5 · Tür')
    expect(query('.grid-scroller').scrollTop).toBe(16_000)
  })

  it.each([
    ['ArrowDown', 'A21'],
    ['ArrowUp', 'A19'],
  ])('%s leads on from the place of a record that has gone', async (key, record) => {
    const { rows, show } = await openGrid({ total: 50 })
    scrollBy({ top: 600 })
    await answer(rows)
    click(cellAt(20, 4))
    const shorter: FakeRows = fakeRows({ total: 49, at: (n) => tree(n < 20 ? n : n + 1) })
    show(shorter)
    await answer(shorter)
    press(key)
    expect(focusIn()).toBe(`${record} · Tür`)
  })
})

describe('when rows could not be read', () => {
  const upTo = (end: number): FakeRowsOptions => ({
    total: 1_000,
    rows: (offset, limit) =>
      offset >= end
        ? null
        : { rows: Array.from({ length: limit }, (_, i) => tree(offset + i)), hasMore: true },
  })

  it('nothing covers the rows that are there: the line under the table says it', async () => {
    const { rows } = await openGrid(upTo(100))
    expect(all('.grid-message')).toHaveLength(0)
    expect(text('.grid-further')).toContain('Sonraki satırlar okunamadı.')
    // Come to where they are missing, it is said there.
    scrollBy({ top: 3_800 })
    await answer(rows)
    expect(text('.grid-message p')).toBe('Satırlar okunamadı.')
    expect(all('.grid-further')).toHaveLength(0)
    scrollBy({ top: 0 })
    expect(all('.grid-message')).toHaveLength(0)
    expect(cellAt(0, 2).textContent).toBe('A0')
  })

  it('it can be tried again from the line too', async () => {
    const { rows } = await openGrid(upTo(100))
    const before = rows.asked.length
    click(query('.grid-further button'))
    await answer(rows)
    expect(rows.asked).toHaveLength(before + 1)
  })
})

describe('with the keyboard', () => {
  it('is one stop of Tab', async () => {
    await openGrid()
    const stops = (): readonly HTMLElement[] =>
      [...query('.grid-scroller').querySelectorAll<HTMLElement>('*')].filter(
        ({ tabIndex }) => tabIndex === 0,
      )
    expect(stops()).toEqual([query('[role="grid"]')])
    click(cellAt(3, 3))
    expect(stops()).toEqual([cellAt(3, 3)])
    expect(press('Tab').defaultPrevented).toBe(false)
  })

  it('leads from the grid to the first row in sight, and over it into the headings', async () => {
    await openGrid()
    act(() => {
      query('[role="grid"]').focus()
    })
    if (document.activeElement === query('[role="grid"]')) press('ArrowDown')
    expect(focusIn()).toBe('A0 · Koru')
    press('ArrowRight')
    expect(press('ArrowUp').defaultPrevented).toBe(true)
    expect(focusIn()).toBe('heading · Sıra')
  })

  it('brings the cell into sight, not under the frozen columns', async () => {
    await openGrid({ room: { width: 700 } })
    click(cellAt(0, 3))
    press('End')
    expect(focusIn()).toBe('A0 · Son sütun')
    expect(query('.grid-scroller').scrollLeft).toBeGreaterThan(500)
    for (let i = 0; i < 9; i += 1) press('ArrowLeft')
    const cell = document.activeElement as HTMLElement
    const frozen = parseFloat(query('.grid-row .grid-frozen').style.width)
    expect(parseFloat(cell.style.left) - query('.grid-scroller').scrollLeft).toBeGreaterThanOrEqual(
      frozen,
    )
  })

  it('goes one screen to the side, and every column is seen on the way', async () => {
    await openGrid({ room: { width: 700 } })
    const seenColumns = new Set<number>()
    const look = (): void => {
      const [first = 0, last = 0] = text('.grid-aside span').match(/\d+/g)?.map(Number) ?? []
      for (let at = first; at <= last; at += 1) seenColumns.add(at)
    }
    look()
    // At the far side of the screen: a screen counted from there would pass over columns.
    click(cellAt(0, 7))
    look()
    for (let i = 0; i < 6; i += 1) {
      expect(press('PageDown', { altKey: true }).defaultPrevented).toBe(true)
      look()
    }
    expect([...seenColumns].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 15 }, (_, i) => i + 4),
    )
    expect(focusIn()).toMatch(/^A0 · /)
    for (let i = 0; i < 6; i += 1) press('PageUp', { altKey: true })
    expect(query('.grid-scroller').scrollLeft).toBe(0)
  })

  it('Home brings the beginning of the row into sight; an arrow into a frozen column does not', async () => {
    await openGrid({ room: { width: 700 } })
    click(cellAt(0, 3))
    press('End')
    const far = query('.grid-scroller').scrollLeft
    expect(far).toBeGreaterThan(500)
    press('Home')
    expect(query('.grid-scroller').scrollLeft).toBe(0)
    press('End')
    press('Home', { ctrlKey: true })
    expect(query('.grid-scroller').scrollLeft).toBe(0)
    press('End')
    click(cellAt(0, 1))
    expect(query('.grid-scroller').scrollLeft).toBe(far)
  })

  it('draws the active cell also when the table is scrolled away from its column', async () => {
    await openGrid({ room: { width: 700 } })
    click(cellAt(0, 1))
    click(cellAt(0, 4))
    const cell = document.activeElement
    scrollBy({ left: 1_300 })
    expect(cell?.isConnected).toBe(true)
    expect(document.activeElement).toBe(cell)
    expect(cellAt(1, 17).textContent).toBe('')
    expect(() => cellAt(1, 4)).toThrow()
  })
})

describe('the upper headings', () => {
  it('are called by their short name where the whole one has no room, and tell it all the same', async () => {
    const LONG = 'Sulama (damla ve yağmurlama)'
    const long: GridView = {
      ...TREES,
      columns: TREES.columns.map((column) =>
        column.top?.id !== 'care.water'
          ? column
          : {
              ...column,
              name: both(`${LONG}, ${column.label['tr'] ?? ''}`),
              top: { id: column.top.id, label: both(LONG), short: both('Su') },
            },
      ),
    }
    await openGrid({ view: long, room: { width: 3_000 } })
    const names = (): readonly string[] => all('.grid-band-name').map((one) => one.textContent)
    const nameOf = (what: string): HTMLElement | undefined =>
      all('.grid-band-name').find((one) => one.textContent === what)
    expect(names()).toEqual(['Budama', 'Su', 'Alt', 'Üst'])
    expect(nameOf('Su')?.title).toBe(LONG)
    expect(nameOf('Budama')?.title).toBe('')
    expect(heading(`${LONG}, Oran`).textContent).toBe('Oran')
    const button = nameOf('Su')?.querySelector('button')
    expect(button?.title).toBe(`${LONG}: bütün sütunları göster`)
    // Opened it has the room.
    if (button != null) click(button)
    expect(names()).toEqual(['Budama', LONG, 'Alt', 'Üst'])
    expect(nameOf(LONG)?.title).toBe('')
  })

  it('are for the eye; a screen reader has the group in the name of each column', async () => {
    await openGrid({ room: { width: 3_000 } })
    expect(heading('Budama, Oran').textContent).toBe('Oran')
    expect(all('.grid-band').every((band) => band.getAttribute('aria-hidden') === 'true')).toBe(
      true,
    )
    expect(all('[role="columnheader"]').map((one) => one.getAttribute('aria-label'))).toContain(
      'Üst, 1. bakıcı',
    )
    expect(query('[role="grid"]').getAttribute('aria-colcount')).toBe('18')
    expect(rowAt(4)?.getAttribute('aria-rowindex')).toBe('6')
  })

  it('open and fold a group, with the mouse and with the keyboard', async () => {
    await openGrid()
    const button = query('.grid-band-button')
    expect(button.title).toBe('Budama: bütün sütunları göster')
    click(button)
    expect(heading('Budama, Tarih')).toBeTruthy()
    click(query('.grid-band-button'))
    expect(() => heading('Budama, Tarih')).toThrow()

    click(heading('Budama, Sonuç'))
    expect(heading('Budama, Sonuç').getAttribute('aria-expanded')).toBe('false')
    expect(text('.grid-active')).toBe('Budama, Sonuç (boşluk tuşu: bütün sütunlar)')
    expect(press(' ').defaultPrevented).toBe(true)
    expect(heading('Budama, Sonuç').getAttribute('aria-expanded')).toBe('true')
    expect(focusIn()).toBe('heading · Budama, Sonuç')
    press('ArrowLeft')
    expect(focusIn()).toBe('heading · Budama, Tarih')
    // Folded over the column one stands on: what is left of the group.
    press(' ')
    expect(focusIn()).toBe('heading · Budama, Oran')
  })

  it('say why a column is empty, to the eye and to a screen reader', async () => {
    await openGrid()
    const late = heading('Budama, Sonuç')
    const described = document.getElementById(late.getAttribute('aria-describedby') ?? '')
    expect(described?.textContent).toContain('boş olması iş yapılmadığı anlamına gelmez')
    expect(all('.grid-later')).toHaveLength(1)
    expect(all('.grid-note')).toHaveLength(0)
    click(late)
    expect(text('.grid-note')).toContain('Hesabı henüz programda yok')
    press('ArrowRight')
    expect(all('.grid-note')).toHaveLength(0)
  })
})

describe('the way to a column', () => {
  const field = (): HTMLInputElement => query('.columns-search input') as HTMLInputElement

  it('is typed: Ctrl+G, a few letters, Enter; the row stays', async () => {
    await openGrid({ room: { width: 700 } })
    click(cellAt(7, 3))
    expect(press('g', { ctrlKey: true }).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(field())
    typeIn(field(), 'ust 2')
    press('Enter')
    expect(focusIn()).toBe('A7 · Üst, 2. bakıcı')
    expect(all('[role="dialog"]')).toHaveLength(0)
    expect(query('.grid-scroller').scrollLeft).toBeGreaterThan(0)
  })

  it('opens the group of a column that is folded away', async () => {
    await openGrid()
    click(query('.grid-columns button'))
    typeIn(field(), 'sulama tarih')
    // "Tarih" alone stands under more than one heading.
    expect(text('.is-next .columns-name')).toBe('Sulama, Tarihkapalı grupta')
    press('Enter')
    expect(focusIn()).toBe('A0 · Sulama, Tarih')
  })
})

describe('under the table', () => {
  it('stands what the cell says in full, with its column', async () => {
    await openGrid({ at: (n) => tree(n, { height: 7.5 }) })
    click(cellAt(2, 5))
    expect(text('.grid-active')).toBe('Boy: 7,5 m')
    press('ArrowRight')
    expect(text('.grid-active')).toBe('Dikim tarihi: boş')
    expect(document.activeElement?.getAttribute('aria-label')).toBe('boş')
  })

  it('stand the columns in sight, and the way one screen on', async () => {
    await openGrid({ room: { width: 700 } })
    const line = (): string => text('.grid-aside span')
    const [before, after] = all('.grid-step')
    if (before === undefined || after === undefined) throw new Error('no steps')
    expect(line()).toMatch(/^4–\d+ \/ 18 sütun$/)
    expect(before.getAttribute('aria-disabled')).toBe('true')
    const first = line()
    click(after)
    scrollBy({})
    expect(line()).not.toBe(first)
    click(before)
    scrollBy({})
    expect(line()).toBe(first)
  })
})

describe('on a phone', () => {
  it('the frozen columns are one: which record, and under it where', async () => {
    await openGrid({ room: { width: 360 } })
    const key = cellAt(3, 0)
    expect(key.querySelector('.grid-key')?.textContent).toBe('A3')
    expect(key.querySelector('.grid-key-detail')?.textContent).toBe('Koru 0 / S1')
    expect(rowAt(3)?.style.top).toBe('168px')
    expect(all('[role="columnheader"]')[0]?.getAttribute('aria-label')).toBe(
      'Koru / Sıra / Ağaç no',
    )
    click(key)
    expect(text('.grid-active')).toBe('Koru: Koru 0, Sıra: S1, Ağaç no: A3')
  })

  it('the focus stays in the table when the frozen columns become one', async () => {
    await openGrid()
    click(cellAt(3, 0))
    resizeGrid({ width: 360 })
    expect(query('.grid-scroller').classList.contains('is-merged')).toBe(true)
    expect(document.activeElement).toBe(cellAt(3, 0))
    press('ArrowDown')
    expect(document.activeElement).toBe(cellAt(4, 0))
  })
})

it('speaks English', async () => {
  await openGrid({ locale: 'en', view: TREES })
  expect(text('.grid-count')).toBe('1,000 records')
  expect(query('[role="grid"]').getAttribute('aria-label')).toBe('Tree list')
  expect(text('.grid-columns button')).toBe('Columns')
  expect(text('.grid-aside span')).toMatch(/^4–\d+ of 18 columns$/)
  click(cellAt(0, 5))
  expect(text('.grid-active')).toBe('Boy: empty')
})
