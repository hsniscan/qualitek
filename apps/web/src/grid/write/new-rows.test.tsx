import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  all,
  cellAt,
  click,
  hand,
  press,
  query,
  resizeGrid,
  scrollBy,
  setupGrid,
  text,
} from '../test-support.tsx'
import { PLANTING } from './test-groups.tsx'
import {
  TOTAL,
  add,
  at,
  button,
  first,
  lines,
  news,
  open,
  pressIn,
  says,
  type,
  typeAt,
  values,
} from './test-new-rows.ts'
import { box, placeOf, settle, standsAt, typeInto } from './test-table.tsx'
import { createLocks, createStorage } from './test-writes.ts'

// Rows that are typed under the list (decision 0024, section 5), key by key: when they are saved, what comes along
// from the one before, and what becomes of one that cannot be saved.

setupGrid()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the button', () => {
  it('leads to an empty row under the list, open where its number is typed', async () => {
    await open()
    expect(news()).toBe(0)
    add()
    expect(news()).toBe(1)
    expect(document.activeElement).toBe(box())
    expect(box()?.closest('[data-row]')?.getAttribute('data-row')).toBe(String(TOTAL))
    expect(standsAt()).toContain('Ağaç no')
    expect(text('.grid-new-band')).toContain('Yeni satırlar Satırdan çıkınca kaydolur.')
    // The band stands between the list and the row.
    expect(query('.grid-new-band').style.top).toBe(`${String(TOTAL * 40)}px`)
    expect(at(0, 'Boy').closest<HTMLElement>('.grid-row')?.style.top).toBe(
      `${String((TOTAL + 1) * 40)}px`,
    )
    expect(text('.grid-count')).toBe('30 kayıt')
  })

  it('is not there for whoever adds none', async () => {
    await open({ view: { ...PLANTING, create: undefined } })
    expect(button('Yeni Ağaç')).toBeUndefined()
  })

  it('leads to the row that is there for as long as nothing was typed into it', async () => {
    await open()
    add()
    press('Escape')
    add()
    expect(news()).toBe(1)
    typeInto('W1')
    press('Escape')
    // Esc: it was not meant.
    add()
    expect(news()).toBe(1)
  })

  it('stands in a table without rows as well, and there is nothing to be said of none then', async () => {
    await open({ total: 0 })
    expect(all('button').filter((one) => one.textContent === 'Yeni Ağaç')).toHaveLength(2)
    add()
    expect(document.querySelector('.grid-message')).toBeNull()
    typeInto('W1')
    press('Tab')
    expect(all('.grid-row.is-new')).toHaveLength(1)
  })
})

describe('a new row', () => {
  it('is saved once the person has left it, and stays where it is until the list is read again', async () => {
    const woods = await open()
    await first(woods)
    expect(woods.opened).toHaveLength(0)
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(values(woods)).toEqual([
      {
        ...{ tree_no: 'W07', species: 'oak', height: 8, felled: false },
        ...{ plot_of: { id: 'b1' }, plot: { id: 'p11' } },
      },
    ])
    expect(at(0, 'Ağaç no').textContent).toContain('Kaydedildi')
    expect(says(0, 'Ağaç no')).toContain('W07')
    expect(text('.grid-count')).toBe('31 kayıt (1 yeni)')
    // From now on it is written like any other.
    typeAt(0, 'Boy', '9')
    press('Tab')
    press('Escape')
    await settle()
    expect(woods.sent.at(-1)).toMatchObject({ record: woods.opened[0]?.id, changes: { height: 9 } })
    expect(woods.opened).toHaveLength(1)

    const id = woods.opened[0]?.id ?? ''
    await woods.list(TOTAL + 1, (row) => (row === 0 ? woods.numberOf(id) : row - 1))
    scrollBy({ top: 0 })
    expect(news()).toBe(0)
    expect(cellAt(0, placeOf('Ağaç no')).textContent).toBe('W07')
    expect(all('.grid-row').filter((one) => one.textContent.includes('W07'))).toHaveLength(1)
  })

  it('goes again without a word when nothing was typed into it', async () => {
    const woods = await open()
    add()
    press('Tab')
    press('Escape')
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(news()).toBe(0)
    expect(document.querySelector('.write-problems')).toBeNull()
    expect([woods.opened, woods.stores.unsaved()]).toEqual([[], 0])
  })

  it('that lacks something stays, says what is missing, and can be left', async () => {
    const woods = await open()
    add()
    typeInto('W07')
    press('Enter')
    press('Escape')
    // The one under it was opened, though this one is not whole.
    expect(news()).toBe(2)
    await settle()
    expect(woods.opened).toHaveLength(0)
    expect(says(0, 'Bölge')).toBe('zorunlu')
    expect(at(0, 'Bölge').getAttribute('aria-invalid')).toBe('true')
    expect(text('.write-problems')).toBe('1 satır kaydedilmedi')
    expect(lines()).toEqual([
      expect.stringMatching(/Yeni satır W07Bölge.*boş bırakılamaz.*Satırdan vazgeç/),
    ])
    expect(woods.stores.unsaved()).toBe(1)
    pressIn(0, 'Hücreye git')
    expect(standsAt()).toContain('Bölge')
    typeInto('B-1')
    press('Enter')
    await settle()
    expect(values(woods)).toEqual([{ tree_no: 'W07', felled: false, plot_of: { id: 'b1' } }])
  })

  it('is thrown away whole, with the button under the table', async () => {
    const woods = await open()
    add()
    typeInto('W07')
    press('Tab')
    press('Escape')
    const discard = button('Satırdan vazgeç')
    if (discard === undefined) throw new Error('no button')
    click(discard)
    expect(news()).toBe(0)
    press('x')
    // In no cell: what is typed now goes nowhere, and that is said.
    expect(text('.grid-lost')).toContain('Hiçbir hücrede')
    await settle()
    expect([woods.opened, woods.stores.unsaved()]).toEqual([[], 0])
  })

  it('is not opened while a part of its number is looked for or is not there', async () => {
    const woods = await open()
    add()
    typeInto('W07')
    press('Tab')
    typeAt(0, 'Bölge', 'B-1')
    press('Tab')
    typeInto('P-9')
    press('Escape')
    typeAt(0, 'Parsel', 'P-9')
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(woods.opened).toHaveLength(0)
    expect(says(0, 'Parsel')).toBe('P-9')
    expect(lines()).toEqual([expect.stringContaining('bu numarada kayıt yok')])
    typeAt(0, 'Parsel', 'P-2')
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(values(woods)).toMatchObject([{ plot: { id: 'p12' }, tree_no: 'W07' }])
    // Looked for beside what is in the row, though that is no record yet.
    expect(woods.asked.names.at(-1)?.resolve).toEqual([{ text: 'P-2', with: { plot_of: 'b1' } }])
  })

  it('has the list of a cell beside what is typed in the row, though that is no record yet', async () => {
    const woods = await open()
    add()
    typeInto('W07')
    press('Tab')
    typeAt(0, 'Bölge', 'B-2')
    press('Tab')
    await settle()
    typeInto('P')
    act(() => {
      vi.advanceTimersByTime(200)
    })
    await settle()
    expect(all('.cell-list li b').map((one) => one.textContent)).toEqual(['P-1', 'P-3'])
    expect(woods.asked.lists.at(-1)).toMatchObject({ field: 'plot', with: { plot_of: 'b2' } })
  })

  it('is not opened while what it cannot do without is only looked for', async () => {
    const held: (() => void)[] = []
    const columns = PLANTING.columns.map(({ write, ...column }) =>
      column.path === 'owner'
        ? { ...column, write: { field: 'owner', required: true } }
        : { ...column, write },
    )
    const woods = await open({
      view: { ...PLANTING, columns },
      beforeNames: () =>
        new Promise((resolve) => {
          held.push(resolve)
        }),
    })
    add()
    typeInto('W07')
    press('Tab')
    typeAt(0, 'Bölge', 'B-1')
    typeAt(0, 'Sahibi', 'Orman A')
    click(cellAt(28, placeOf('Boy')))
    await settle()
    // One question after the other, and the row waits for both; the last is no part of its number.
    for (let i = 0; i < 2; i += 1) {
      expect([held.length, woods.opened.length]).toEqual([1, 0])
      held.pop()?.()
      await settle()
    }
    expect(values(woods)).toEqual([
      { tree_no: 'W07', felled: false, plot_of: { id: 'b1' }, owner: 'o1' },
    ])
  })

  it('is opened though another cell of it cannot be read; that one stays wrong', async () => {
    const woods = await open()
    add()
    typeInto('W07')
    press('Tab')
    typeAt(0, 'Bölge', 'B-1')
    press('Enter')
    press('Escape')
    typeAt(0, 'Boy', 'uzun')
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(values(woods)).toEqual([{ tree_no: 'W07', felled: false, plot_of: { id: 'b1' } }])
    expect(says(0, 'Boy')).toBe('uzun')
    expect(text('.write-problems')).toBe('1 hücre kaydedilmedi')
    typeAt(0, 'Boy', '7')
    press('Enter')
    press('Escape')
    await settle()
    expect(woods.sent.at(-1)).toMatchObject({ record: woods.opened[0]?.id, changes: { height: 7 } })
  })

  it('with a number that is taken stays, and goes when it has another one', async () => {
    const woods = await open({
      refusesNew: ({ tree_no: no }) =>
        no === 'W07'
          ? {
              code: 'key_taken',
              recordRefusal: {
                fields: [{ path: 'tree_no', code: 'duplicate' }],
                holder: { id: 'tree-4', key: 'B-1 / W07' },
              },
            }
          : undefined,
    })
    await first(woods)
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(woods.opened).toHaveLength(1)
    expect(says(0, 'Ağaç no')).toBe('W07')
    expect(at(0, 'Ağaç no').className).toContain('is-refused')
    expect(lines()).toEqual([expect.stringContaining('Bu numara kullanılıyor: B-1 / W07.')])
    // Left with one key it would be saved with what came along: the whole row is, or the person goes there.
    expect(lines()[0]).not.toContain('Vazgeç')
    pressIn(0, 'O kayda git')
    expect(box()?.closest('[data-row]')?.getAttribute('data-row')).toBe('4')
    press('Escape')
    // Esc on it leaves what was typed there alone.
    scrollBy({ top: TOTAL * 40 })
    click(at(0, 'Ağaç no'))
    expect(text('.cell-tip')).toContain('Bu satır henüz kaydedilmedi')
    press('Escape')
    expect(says(0, 'Boy')).toBe('8 m')
    type('W08')
    press('Enter')
    await settle()
    expect(values(woods).at(-1)).toMatchObject({ tree_no: 'W08', height: 8 })
    expect(woods.opened[1]?.requestId).not.toBe(woods.opened[0]?.requestId)
    expect(document.querySelector('.write-problems')).toBeNull()
  })
})

describe('the row after it', () => {
  it('has what belongs to the drawing, and the next number: Enter on that is enough', async () => {
    const woods = await open()
    await first(woods)
    click(at(0, 'Ağaç no'))
    press('Enter')
    press('Enter')
    for (let i = 0; i < 4; i += 1) press('Enter')
    press('Escape')
    await settle()
    expect(woods.opened.map((one) => one.values['tree_no'])).toEqual([
      ...['W07', 'W08', 'W09', 'W10', 'W11'],
    ])
    for (const one of values(woods))
      expect(one).toMatchObject({ plot: { id: 'p11' }, height: 8, species: 'oak' })
    expect(new Set(woods.opened.map(({ id }) => id)).size).toBe(5)
    // The last one was not said to be meant.
    expect(says(5, 'Ağaç no')).toBe('W12')
    expect(at(5, 'Ağaç no').className).toContain('is-carried')
    click(cellAt(28, placeOf('Boy')))
    expect(news()).toBe(5)
  })

  it('loses what came along with the drawing when that is another one, and keeps what was typed', async () => {
    const woods = await open()
    await first(woods)
    click(at(0, 'Ağaç no'))
    press('Enter')
    press('Enter')
    await settle()
    press('Escape')
    typeAt(1, 'Bölge', 'B-2')
    press('Enter')
    press('Escape')
    // At once, before anybody knows which one it is.
    expect([says(1, 'Parsel'), says(1, 'Boy'), says(1, 'Tür')]).toEqual(['', '', 'Meşe'])
    typeAt(1, 'Boy', '3')
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(values(woods).at(-1)).toEqual({
      ...{ tree_no: 'W08', species: 'oak', height: 3, felled: false, plot_of: { id: 'b2' } },
    })
  })

  it('keeps it when the same drawing is typed once more', async () => {
    const woods = await open()
    await first(woods)
    click(at(0, 'Ağaç no'))
    press('Enter')
    press('Enter')
    press('Escape')
    typeAt(1, 'Bölge', 'B-1')
    press('Tab')
    press('Escape')
    expect([says(1, 'Parsel'), says(1, 'Boy')]).toEqual(['P-1', '8 m'])
    await settle()
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(values(woods).at(-1)).toMatchObject({ tree_no: 'W08', plot: { id: 'p11' }, height: 8 })
  })

  it('has it back when the other drawing is not there and is taken back', async () => {
    const woods = await open()
    await first(woods)
    click(at(0, 'Ağaç no'))
    press('Enter')
    press('Enter')
    press('Escape')
    typeAt(1, 'Bölge', 'B-7')
    press('Tab')
    press('Escape')
    await settle()
    expect(says(1, 'Parsel')).toBe('')
    click(at(1, 'Bölge'))
    press('Escape')
    expect([says(1, 'Bölge'), says(1, 'Parsel'), says(1, 'Boy')]).toEqual(['B-1', 'P-1', '8 m'])
    expect(woods.opened).toHaveLength(1)
  })

  it('has no number after one that looks like a repair', async () => {
    const woods = await open()
    await first(woods)
    typeAt(0, 'Ağaç no', 'W04R1')
    press('Enter')
    await settle()
    expect(standsAt()).toContain('Ağaç no')
    expect(box()?.value).toBe('')
    expect(woods.opened.map((one) => one.values['tree_no'])).toEqual(['W04R1'])
    // Nothing is meant yet: Enter leads nowhere, and no row is made of it.
    press('Enter')
    expect(news()).toBe(2)
  })

  it('gets what is still looked for once it is known', async () => {
    const woods = await open()
    add()
    typeInto('W07')
    press('Tab')
    typeAt(0, 'Bölge', 'B-1')
    press('Tab')
    typeInto('P-1')
    press('Tab')
    press('Escape')
    click(at(0, 'Ağaç no'))
    for (let i = 0; i < 3; i += 1) press('Enter')
    press('Escape')
    await settle()
    expect(values(woods)).toEqual([
      { tree_no: 'W07', felled: false, plot_of: { id: 'b1' }, plot: { id: 'p11' } },
      { tree_no: 'W08', felled: false, plot_of: { id: 'b1' }, plot: { id: 'p11' } },
    ])
  })

  it('is begun at its number by whoever began in a part of it, and else in the same column', async () => {
    const woods = await open()
    await first(woods)
    typeAt(0, 'Bölge', 'B-1')
    press('Tab')
    press('Enter')
    expect(standsAt()).toContain('Ağaç no')
    expect(box()?.value).toBe('W08')
    press('Escape')
    typeAt(1, 'Boy', '9')
    press('Enter')
    expect(standsAt()).toBe('W09 · Boy')
    expect(box()?.value).toBe('9')
  })

  it('is not meant by Enter on a number that cannot be read', async () => {
    const woods = await open()
    await first(woods)
    click(at(0, 'Ağaç no'))
    press('Enter')
    press('Enter')
    typeInto('W0800000000000')
    press('Enter')
    press('Escape')
    expect(at(1, 'Ağaç no').className).toContain('is-refused')
    click(at(1, 'Ağaç no'))
    press('Escape')
    expect(says(1, 'Ağaç no')).toBe('W08')
    click(cellAt(28, placeOf('Boy')))
    await settle()
    // Nobody has said that W08 is what they want.
    expect(woods.opened.map((one) => one.values['tree_no'])).toEqual(['W07'])
    expect(news()).toBe(1)
  })

  it('begins with the filter of the table where that leaves one value', async () => {
    const woods = await open({ given: { plot_of: 'b2', height: 4 } })
    add()
    await settle()
    expect([says(0, 'Bölge'), says(0, 'Boy')]).toEqual(['B-2', '4 m'])
    typeInto('W1')
    press('Enter')
    press('Escape')
    await settle()
    expect(values(woods)).toEqual([
      { tree_no: 'W1', height: 4, felled: false, plot_of: { id: 'b2' } },
    ])
  })

  it('is opened by Tab behind the last cell as well', async () => {
    const woods = await open()
    await first(woods)
    click(at(0, 'Sahibi'))
    press('Enter')
    press('Tab')
    expect(news()).toBe(2)
    expect(box()?.value).toBe('W08')
    await settle()
    expect(woods.opened).toHaveLength(1)
  })
})

describe('the firm of whoever adds only for their own', () => {
  it('is shown from the beginning, cannot be changed and is not sent', async () => {
    const view = {
      ...PLANTING,
      columns: PLANTING.columns.map(({ write, ...column }) =>
        column.path === 'owner' || write === undefined ? column : { ...column, write },
      ),
      create: {
        ...PLANTING.create,
        label: {},
        carry: [],
        preset: [{ path: 'owner', value: 'o1', locked: true as const }],
      },
    }
    const woods = await open({ view })
    add()
    await settle()
    expect(says(0, 'Sahibi')).toBe('Orman A')
    expect(at(0, 'Sahibi').className).toContain('is-locked')
    // Nobody writes there: its name is asked for as a filter does.
    expect(woods.asked.lists.filter(({ field }) => field === 'owner')).toEqual([
      { field: 'owner', ids: ['o1'] },
    ])
    typeInto('W1')
    press('Tab')
    typeAt(0, 'Bölge', 'B-1')
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(values(woods)).toEqual([{ tree_no: 'W1', plot_of: { id: 'b1' } }])
  })
})

describe('a company with which others see the record', () => {
  it('is asked about before the row is opened', async () => {
    const woods = await open()
    await first(woods)
    typeAt(0, 'Sahibi', 'Orman B')
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(woods.opened).toHaveLength(0)
    expect(lines()).toEqual([expect.stringContaining('Bütün taraflar görsün')])
    pressIn(0, 'Bütün taraflar görsün')
    await settle()
    expect(values(woods)).toMatchObject([{ owner: 'o2' }])
  })

  it('is asked about too when it comes from the filter of the table', async () => {
    const woods = await open({ given: { owner: 'o2' } })
    add()
    typeInto('W07')
    press('Tab')
    typeAt(0, 'Bölge', 'B-1')
    await settle()
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(says(0, 'Sahibi')).toBe('Orman B')
    expect(woods.opened).toHaveLength(0)
    expect(lines()).toEqual([expect.stringContaining('Bütün taraflar görsün')])
    pressIn(0, 'Bütün taraflar görsün')
    await settle()
    expect(values(woods)).toMatchObject([{ owner: 'o2', plot_of: { id: 'b1' } }])
  })

  it('is not asked about when nobody else sees the record with it', async () => {
    const woods = await open({ given: { owner: 'o1' } })
    add()
    typeInto('W07')
    press('Tab')
    typeAt(0, 'Bölge', 'B-1')
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(values(woods)).toMatchObject([{ owner: 'o1' }])
  })
})

describe('a new row is not lost', () => {
  it('nor moved, when the list is counted late, read anew or filtered', async () => {
    let count: (n: number) => void = () => undefined
    const woods = await open({
      total: 1_000,
      count: () =>
        new Promise((resolve) => {
          count = resolve
        }),
    })
    add()
    typeInto('W0')
    const cell = box()
    expect(cell?.closest('[data-row]')?.getAttribute('data-row')).not.toBe('1000')
    const before = Number(cell?.closest('[data-row]')?.getAttribute('data-row'))
    const top = query('.grid-scroller').scrollTop
    await act(async () => {
      count(1_000)
      await Promise.resolve()
    })
    await woods.answerRows()
    // The same box, with what was typed in it, under a list that is longer now, and where it was on the screen.
    const lines = Number(cell?.closest('[data-row]')?.getAttribute('data-row')) - before
    expect(query('.grid-scroller').scrollTop - top).toBe(lines * 40)
    expect(box()).toBe(cell)
    expect(cell?.closest('[data-row]')?.getAttribute('data-row')).toBe('1000')
    typeInto('W07')
    press('Tab')
    press('Escape')
    await woods.list(12, (row) => row + 40)
    expect(all('.grid-row.is-new')).toHaveLength(1)
    expect(cellAt(12, placeOf('Ağaç no')).textContent).toBe('W07')
    expect(woods.opened).toHaveLength(0)
  })

  it('with the page: what was typed is there again, a row nobody has begun is not', async () => {
    const tab = { storage: createStorage(), locks: createLocks() }
    const before = await open({ tab })
    add()
    typeInto('W07')
    press('Tab')
    typeAt(0, 'Bölge', 'B-7')
    press('Enter')
    await settle()
    expect(news()).toBe(2)
    // The names of what is linked are not left in the tab.
    window.dispatchEvent(new Event('pagehide'))
    const kept = tab.storage.getItem(tab.storage.key(0) ?? '') ?? ''
    expect(kept).toContain('W07')
    before.stores.stop()
    tab.locks.releaseAll()
    const woods = await open({ tab })
    await settle()
    expect(text('.write-problems')).toBe('1 satır kaydedilmedi')
    scrollBy({ top: TOTAL * 40 })
    expect(news()).toBe(1)
    expect([says(0, 'Ağaç no'), says(0, 'Bölge')]).toEqual(['W07', 'B-7'])
    typeAt(0, 'Bölge', 'B-1')
    press('Enter')
    press('Escape')
    await settle()
    expect(values(woods)).toEqual([{ tree_no: 'W07', felled: false, plot_of: { id: 'b1' } }])
  })

  it('with the page when only Enter was pressed on its number', async () => {
    const tab = { storage: createStorage(), locks: createLocks() }
    const before = await open({ tab })
    await first(before)
    before.answer = { code: 'network_error' }
    click(at(0, 'Ağaç no'))
    for (let i = 0; i < 4; i += 1) press('Enter')
    press('Escape')
    await settle()
    window.dispatchEvent(new Event('pagehide'))
    before.stores.stop()
    tab.locks.releaseAll()
    const woods = await open({ tab })
    await settle()
    expect(woods.opened.map((one) => one.values['tree_no'])).toEqual(['W07', 'W08', 'W09'])
  })

  it('without a connection: it goes once, when that is back', async () => {
    const woods = await open()
    await first(woods)
    woods.answer = { code: 'network_error' }
    click(cellAt(28, placeOf('Boy')))
    await settle()
    // What is typed while it is on its way is written after it.
    typeAt(0, 'Boy', '9')
    press('Enter')
    press('Escape')
    woods.answer = null
    await act(() => woods.clock.pass(60_000))
    await settle()
    expect(new Set(woods.opened.map(({ requestId }) => requestId)).size).toBe(1)
    expect(new Set(woods.opened.map((one) => one.values['height']))).toEqual(new Set([8]))
    expect(woods.sent).toMatchObject([{ changes: { height: 9 } }])
    expect(woods.stores.unsaved()).toBe(0)
  })
})

describe('the list of what is not saved', () => {
  it('says of a row without an answer that it may be saved', async () => {
    const woods = await open()
    await first(woods)
    woods.answer = { code: 'internal_error' }
    click(cellAt(28, placeOf('Boy')))
    for (let i = 0; i < 6; i += 1) {
      await settle()
      await act(() => woods.clock.pass(20_000))
    }
    expect(text('.write-problems')).toBe('1 satır kaydedilmedi')
    expect(lines()).toEqual([
      expect.stringMatching(/bu satır kaydedilmiş olabilir.*Yeniden dene.*Satırdan vazgeç/),
    ])
  })

  it('opens under the row somebody is in, and not over it', async () => {
    await open()
    add()
    typeInto('W07')
    press('Tab')
    press('Escape')
    const scroller = query('.grid-scroller')
    const before = scroller.scrollTop
    resizeGrid({ height: 372 })
    expect(scroller.scrollTop).toBe(before + 100)
    // Whoever looks at the list goes on seeing that.
    scrollBy({ top: 0 })
    resizeGrid({ height: 272 })
    expect(scroller.scrollTop).toBe(0)
  })
})

describe('a press', () => {
  it.each(['mouse', 'touch'] as const)(
    'on a row of the list that turns out not to be there is not one on the new row in its place (%s)',
    async (by) => {
      let length = 1_000
      const woods = await open({
        total: 1_000,
        length: () => length,
        count: () => (length === 200 ? 200 : new Promise<number>(() => undefined)),
      })
      add()
      typeInto('W07')
      press('Tab')
      press('Escape')
      // Two pages are read, and there is said to be more.
      const coming = query('.grid-row.is-coming')
      expect(coming.dataset['row']).toBe('200')
      length = 200
      hand('pointerdown', coming, { by })
      await woods.answerRows()
      expect(cellAt(200, placeOf('Ağaç no')).textContent).toBe('W07')
      hand('pointerup', cellAt(200, placeOf('Boy')), { by })
      hand('click', cellAt(200, placeOf('Boy')), { by })
      press('5')
      expect(box()).toBeNull()
      expect(text('.grid-lost')).toContain('Hiçbir hücrede')
    },
  )

  it('on a cell of a new row while the list grows is that cell', async () => {
    const woods = await open({ total: 250 })
    add()
    typeInto('W07')
    press('Tab')
    press('Escape')
    const target = cellAt(250, placeOf('Boy'))
    hand('pointerdown', target)
    await woods.list(270, (row) => row)
    hand('pointerup', cellAt(270, placeOf('Boy')))
    press('5')
    expect(box()?.closest('[data-row]')?.getAttribute('data-row')).toBe('270')
    press('Tab')
    press('Escape')
    expect(cellAt(270, placeOf('Boy')).textContent).toBe('5 m')
  })
})
