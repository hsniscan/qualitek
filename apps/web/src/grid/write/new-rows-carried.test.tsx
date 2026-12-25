import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cellAt, click, press, setupGrid, text } from '../test-support.tsx'
import type { Grouped } from './test-groups.tsx'
import { add, at, first, lines, NAMES, news, open, says, typeAt, values } from './test-new-rows.ts'
import { box, placeOf, settle, standsAt, typeInto, type WoodsOptions } from './test-table.tsx'
import { createLocks, createStorage } from './test-writes.ts'

// What comes along from the row before (decision 0024, section 5): a row is saved with what the person sees in it, and
// not before what came along is known and right.

setupGrid()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the row after one in which something is wrong', () => {
  it('gets what is wrong as well, says so, and is not opened before it is put right', async () => {
    const woods = await open()
    add()
    typeInto('W07')
    press('Tab')
    typeAt(0, 'Bölge', 'B-1')
    press('Tab')
    press('Escape')
    typeAt(0, 'Boy', 'uzun')
    press('Tab')
    press('Escape')
    await settle()
    click(at(0, 'Ağaç no'))
    for (let i = 0; i < 4; i += 1) press('Enter')
    press('Escape')
    await settle()
    // Only the first of them: there it was typed, and is told of.
    expect(woods.opened.map((one) => one.values['tree_no'])).toEqual(['W07'])
    expect([1, 2, 3].map((row) => says(row, 'Boy'))).toEqual(['uzun', 'uzun', 'uzun'])
    expect(at(1, 'Boy').className).toContain('is-refused')
    expect(text('.write-problems')).toBe('2 satır ve 1 hücre kaydedilmedi')
    expect(lines()).toContainEqual(
      expect.stringMatching(/Yeni satır W08Boy.*uzun.*Satırdan vazgeç/),
    )
    typeAt(1, 'Boy', '7')
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(values(woods).at(-1)).toMatchObject({ tree_no: 'W08', height: 7 })
    expect(woods.opened).toHaveLength(2)
  })

  /** W07 with a parcel that is not there; the server says so before the next row is opened, or after it. */
  async function afterWrongParcel(when: 'before' | 'after'): Promise<Grouped> {
    const held: (() => void)[] = []
    let isSlow = false
    const woods = await open({
      beforeNames: () =>
        isSlow
          ? new Promise((resolve) => {
              held.push(resolve)
            })
          : Promise.resolve(),
    })
    await first(woods)
    isSlow = when === 'after'
    typeAt(0, 'Parsel', 'P-9')
    press('Enter')
    press('Escape')
    await settle()
    click(at(0, 'Ağaç no'))
    press('Enter')
    press('Enter')
    if (when === 'before') expect(standsAt()).toBe('W08 · Parsel')
    press('Escape')
    click(at(1, 'Ağaç no'))
    for (let i = 0; i < 4; i += 1) press('Enter')
    press('Escape')
    isSlow = false
    for (const one of held) one()
    await settle()
    return woods
  }
  // Once it is known they are led to the wrong cell of the next row, and not from number to number.
  it.each([
    ['before', 2],
    ['after', 4],
  ] as const)(
    'is not opened without the parcel of the row before when that is not there (known %s the row)',
    async (when, rows) => {
      const woods = await afterWrongParcel(when)
      expect(woods.opened).toHaveLength(0)
      expect([0, 1, 2].map((row) => says(row, 'Parsel'))).toEqual(['P-9', 'P-9', 'P-9'])
      expect(at(1, 'Parsel').className).toContain('is-refused')
      expect(text('.write-problems')).toBe(`${String(rows)} satır kaydedilmedi`)
      for (const line of lines()) expect(line).toContain('bu numarada kayıt yok')
      typeAt(1, 'Parsel', 'P-2')
      click(cellAt(28, placeOf('Boy')))
      await settle()
      expect(values(woods)).toMatchObject([{ tree_no: 'W08', plot: { id: 'p12' }, height: 8 }])
    },
  )

  it('gets a value that is only asked about without that question, and is opened with it', async () => {
    const woods = await open()
    await first(woods)
    click(at(0, 'Ağaç no'))
    press('Enter')
    press('Enter')
    press('Escape')
    await settle()
    const id = woods.opened[0]?.id ?? ''
    // Somebody else has changed the height of W07 meanwhile.
    woods.byOther(woods.numberOf(id), { height: 55 })
    typeAt(0, 'Boy', '9')
    press('Tab')
    press('Escape')
    await settle()
    expect(lines()).toHaveLength(1)
    expect(lines()[0]).toContain('W07')
    click(at(0, 'Ağaç no'))
    press('Enter')
    press('Enter')
    expect(says(1, 'Boy')).toBe('9 m')
    expect(at(1, 'Boy').className).not.toContain('is-refused')
    press('Enter')
    press('Escape')
    await settle()
    expect(values(woods).at(-1)).toMatchObject({ tree_no: 'W08', height: 9 })
    expect(lines()).toHaveLength(1)
  })

  it('goes again without a word when all there is of it is wrong and came along', async () => {
    const woods = await open()
    await first(woods)
    typeAt(0, 'Parsel', 'P-9')
    press('Enter')
    press('Escape')
    await settle()
    click(at(0, 'Ağaç no'))
    press('Enter')
    press('Enter')
    press('Escape')
    expect([news(), text('.write-problems')]).toEqual([2, '1 satır kaydedilmedi'])
    expect(lines()).toHaveLength(1)
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect([news(), woods.opened.length]).toEqual([1, 0])
  })

  it('has the drawing that is not there, and loses what came with it when that is another one', async () => {
    const woods = await open()
    await first(woods)
    typeAt(0, 'Bölge', 'B-9')
    press('Tab')
    press('Escape')
    typeAt(0, 'Boy', '6')
    press('Tab')
    press('Escape')
    await settle()
    click(at(0, 'Ağaç no'))
    press('Enter')
    press('Enter')
    press('Escape')
    await settle()
    expect(NAMES.map((name) => says(1, name))).toEqual(['W08', 'Meşe', '6 m', 'B-9', 'P-1'])
    expect(at(1, 'Bölge').className).toContain('is-refused')
    expect(woods.opened).toHaveLength(0)
    typeAt(1, 'Bölge', 'B-2')
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(values(woods)).toEqual([
      { tree_no: 'W08', species: 'oak', felled: false, plot_of: { id: 'b2' } },
    ])
  })
})

describe('a row that is added in a table with a filter', () => {
  it('begins with the filter also over what came along: what belonged to the other drawing goes', async () => {
    const woods = await open({ given: { plot_of: 'b2' } })
    add()
    await settle()
    typeInto('W07')
    press('Tab')
    typeAt(0, 'Bölge', 'B-1')
    press('Tab')
    typeInto('P-1')
    press('Tab')
    press('Escape')
    typeAt(0, 'Boy', '8')
    press('Tab')
    press('Escape')
    typeAt(0, 'Tür', 'Meşe')
    press('Tab')
    press('Escape')
    await settle()
    add()
    await settle()
    expect(NAMES.map((name) => says(1, name))).toEqual(['', 'Meşe', '', 'B-2', ''])
    expect(box()?.value).toBe('W08')
    press('Enter')
    press('Escape')
    await settle()
    expect(values(woods).at(-1)).toEqual({
      ...{ tree_no: 'W08', species: 'oak', felled: false, plot_of: { id: 'b2' } },
    })
  })
})

describe('another drawing in a row that is on its way', () => {
  /** W08, with what came along from W07, was sent and has no answer; then its plot becomes another one. */
  async function redrawn(
    name: string,
    more: WoodsOptions = {},
  ): Promise<{
    readonly woods: Grouped
    readonly answer: () => Promise<void>
  }> {
    const held: (() => void)[] = []
    const woods = await open({
      ...more,
      beforeNew: () =>
        new Promise((resolve) => {
          held.push(resolve)
        }),
    })
    const answer = async (): Promise<void> => {
      for (const one of held.splice(0)) one()
      await settle()
    }
    await first(woods)
    click(at(0, 'Ağaç no'))
    press('Enter')
    press('Enter')
    await settle()
    await answer()
    press('Enter')
    press('Escape')
    await settle()
    expect(values(woods).at(-1)).toMatchObject({ tree_no: 'W08', plot: { id: 'p11' }, height: 8 })
    typeAt(1, 'Bölge', name)
    press('Tab')
    press('Escape')
    await settle()
    return { woods, answer }
  }
  const shown = (): readonly string[] =>
    ['Bölge', 'Parsel', 'Boy', 'Tür'].map((one) => says(1, one))

  it('empties what came with the one before, on the screen and in the record, in one request', async () => {
    const { woods, answer } = await redrawn('B-2')
    expect(shown()).toEqual(['B-2', '', '', 'Meşe'])
    await answer()
    expect(shown()).toEqual(['B-2', '', '', 'Meşe'])
    expect(woods.sent.map(({ changes }) => changes)).toEqual([
      { plot_of: { id: 'b2' }, plot: null, height: null },
    ])
    expect(document.querySelector('.write-problems')).toBeNull()
  })

  it('leaves alone what was typed since, the same value too', async () => {
    const { woods, answer } = await redrawn('B-2')
    typeAt(1, 'Boy', '8')
    press('Tab')
    press('Escape')
    expect(shown()).toEqual(['B-2', '', '8 m', 'Meşe'])
    // And another drawing after that.
    typeAt(1, 'Bölge', 'B-1')
    typeInto('B-2 ')
    typeInto('B-2')
    press('Tab')
    press('Escape')
    await settle()
    await answer()
    expect(shown()).toEqual(['B-2', '', '8 m', 'Meşe'])
    const id = woods.opened.at(-1)?.id ?? ''
    expect(woods.rowAtServer(woods.numberOf(id)).values['height']).toBe(8)
  })

  /** The other drawing goes first and empties the spool of the one before; the one that was typed comes after it. */
  const INTO_THE_OTHER = [
    { plot_of: { id: 'b2' }, plot: null, height: null },
    { plot: { id: 'p23' } },
  ]
  it('goes with a spool of its own that is typed after it', async () => {
    const { woods, answer } = await redrawn('B-2')
    typeAt(1, 'Parsel', 'P-3')
    press('Tab')
    press('Escape')
    await settle()
    expect(shown()).toEqual(['B-2', 'P-3', '', 'Meşe'])
    await answer()
    expect(woods.sent.map(({ changes }) => changes)).toEqual(INTO_THE_OTHER)
    expect(shown()).toEqual(['B-2', 'P-3', '', 'Meşe'])
    expect(document.querySelector('.write-problems')).toBeNull()
  })

  it('goes with that spool also when the drawing was wrong first and is put right after it', async () => {
    const { woods, answer } = await redrawn('B-9')
    typeAt(1, 'Parsel', 'P-3')
    press('Tab')
    press('Escape')
    await answer()
    expect(woods.sent).toHaveLength(0)
    typeAt(1, 'Bölge', 'B-2')
    press('Tab')
    press('Escape')
    await settle()
    expect(woods.sent.map(({ changes }) => changes)).toEqual(INTO_THE_OTHER)
    expect(document.querySelector('.write-problems')).toBeNull()
  })

  it('goes with that spool also when they had typed the one before themselves', async () => {
    const held: (() => void)[] = []
    const woods = await open({
      beforeNew: () =>
        new Promise((resolve) => {
          held.push(resolve)
        }),
    })
    await first(woods)
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(values(woods)).toMatchObject([{ plot: { id: 'p11' }, height: 8 }])
    typeAt(0, 'Bölge', 'B-2')
    press('Tab')
    press('Escape')
    typeAt(0, 'Parsel', 'P-3')
    press('Tab')
    press('Escape')
    for (const one of held.splice(0)) one()
    await settle()
    // The height was typed, and nothing else was typed over it.
    expect(woods.sent.map(({ changes }) => changes)).toEqual([
      { plot_of: { id: 'b2' }, plot: null },
      { plot: { id: 'p23' } },
    ])
    expect([says(0, 'Bölge'), says(0, 'Parsel'), says(0, 'Boy')]).toEqual(['B-2', 'P-3', '8 m'])
    expect(document.querySelector('.write-problems')).toBeNull()
  })

  it('leaves a spool they had typed themselves where nothing is typed over it', async () => {
    const held: (() => void)[] = []
    const woods = await open({
      beforeNew: () =>
        new Promise((resolve) => {
          held.push(resolve)
        }),
    })
    await first(woods)
    click(cellAt(28, placeOf('Boy')))
    await settle()
    expect(values(woods)).toMatchObject([{ plot: { id: 'p11' }, height: 8 }])
    typeAt(0, 'Bölge', 'B-2')
    press('Tab')
    press('Escape')
    for (const one of held.splice(0)) one()
    await settle()
    // Not emptied unsaid: the spool is the person's own, and what becomes of it is theirs to say.
    expect(woods.sent[0]?.changes).toEqual({ plot_of: { id: 'b2' } })
    expect([says(0, 'Bölge'), says(0, 'Parsel'), says(0, 'Boy')]).toEqual(['B-2', 'P-1', '8 m'])
  })

  it('goes with that spool also when it is typed before the drawing', async () => {
    const { woods, answer } = await redrawn('B-1')
    typeAt(1, 'Parsel', 'P-3')
    press('Tab')
    press('Escape')
    typeAt(1, 'Bölge', 'B-2')
    press('Tab')
    press('Escape')
    await settle()
    expect(shown()).toEqual(['B-2', 'P-3', '', 'Meşe'])
    await answer()
    expect(woods.sent.map(({ changes }) => changes)).toEqual(INTO_THE_OTHER)
    expect(document.querySelector('.write-problems')).toBeNull()
  })

  it('goes with that spool also when the write was refused and the drawing is typed once more', async () => {
    let isRefused = true
    const { woods, answer } = await redrawn('B-2', {
      refuses: () =>
        isRefused ? { fields: [{ path: 'plot_of', code: 'invalid_value' }] } : undefined,
    } as WoodsOptions)
    typeAt(1, 'Parsel', 'P-3')
    press('Tab')
    press('Escape')
    await answer()
    expect(shown()).toEqual(['B-2', 'P-3', '', 'Meşe'])
    isRefused = false
    typeAt(1, 'Bölge', 'B-2')
    press('Tab')
    press('Escape')
    await settle()
    expect(woods.sent.slice(-2).map(({ changes }) => changes)).toEqual(INTO_THE_OTHER)
    expect(document.querySelector('.write-problems')).toBeNull()
  })

  it('goes without a spool when that is emptied after it', async () => {
    const { woods, answer } = await redrawn('B-2')
    click(at(1, 'Parsel'))
    press('Delete')
    await settle()
    await answer()
    expect(shown()).toEqual(['B-2', '', '', 'Meşe'])
    expect(woods.sent[0]?.changes).toEqual({ plot_of: { id: 'b2' }, plot: null, height: null })
    expect(document.querySelector('.write-problems')).toBeNull()
  })

  it('that is not there empties nothing, until the right one is typed', async () => {
    const { woods, answer } = await redrawn('B-9')
    await answer()
    // The record is opened, and what is wrong with its plot is said.
    expect(shown()).toEqual(['B-9', '', '', 'Meşe'])
    expect(woods.sent).toHaveLength(0)
    typeAt(1, 'Bölge', 'B-2')
    press('Tab')
    press('Escape')
    await settle()
    expect(shown()).toEqual(['B-2', '', '', 'Meşe'])
    expect(woods.sent.map(({ changes }) => changes)).toEqual([
      { plot_of: { id: 'b2' }, plot: null, height: null },
    ])
  })

  it('that is taken back brings back what came with the first', async () => {
    const { woods, answer } = await redrawn('B-9')
    await answer()
    click(at(1, 'Bölge'))
    press('Escape')
    expect(shown()).toEqual(['B-1', 'P-1', '8 m', 'Meşe'])
    expect(woods.sent).toHaveLength(0)
  })

  it('goes on emptying it when the page is loaded again before it is saved', async () => {
    const tab = { storage: createStorage(), locks: createLocks() }
    const { woods } = await redrawn('B-2', { tab })
    window.dispatchEvent(new Event('pagehide'))
    woods.stores.stop()
    tab.locks.releaseAll()
    const after = await open({ tab })
    await settle()
    expect(after.sent.map(({ changes }) => changes)).toEqual([
      { plot_of: { id: 'b2' }, plot: null, height: null },
    ])
  })

  it('is not lost with a write that was refused: the next one empties it', async () => {
    let isRefused = true
    const { woods, answer } = await redrawn('B-2', {
      refuses: () =>
        isRefused ? { fields: [{ path: 'plot_of', code: 'invalid_value' }] } : undefined,
    } as WoodsOptions)
    await answer()
    expect(shown()).toEqual(['B-2', '', '', 'Meşe'])
    expect(lines()).toHaveLength(1)
    isRefused = false
    typeAt(1, 'Bölge', 'B-2')
    press('Tab')
    press('Escape')
    await settle()
    expect(woods.sent.at(-1)?.changes).toEqual({ plot_of: { id: 'b2' }, plot: null, height: null })
    expect(document.querySelector('.write-problems')).toBeNull()
  })
})
