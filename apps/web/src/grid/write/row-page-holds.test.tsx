import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { query, resizeGrid, setupGrid, text } from '../test-support.tsx'
import type { GridColumn } from '../types.ts'
import { giving, GIVING } from './test-given.ts'
import { PLANTING } from './test-groups.tsx'
import { openingView, type OpeningTable } from './test-opening.tsx'
import {
  add,
  BACK,
  clockOfPage,
  field,
  fill,
  fillFirst,
  numberCell,
  onPage,
  openField,
  openPhone,
  page,
  question,
  says,
  sheet,
  tap,
  touch,
  values,
} from './test-page.ts'
import { settle, typeInto, type WoodsOptions } from './test-table.tsx'
import { createLocks, createStorage, failure } from './test-writes.ts'

// What keeps a row that was filled in on its page (decision 0024, section 10.14): nothing that is wrong on it is
// dropped without a word, and no press is swallowed by a button that looks as if it had taken it.

setupGrid()
installDialogDouble()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  clockOfPage.begin((now) => vi.spyOn(performance, 'now').mockImplementation(now))
})
afterEach(() => {
  vi.useRealTimers()
})

const W07 = { tree_no: 'W07', species: 'oak', plot_of: { id: 'b1' } } as const
const sign = (row: number): string | undefined =>
  numberCell(row).querySelector('.grid-sign')?.textContent
const foot = (name: string): HTMLButtonElement => {
  const found = [...onPage().querySelectorAll('button')].find((one) => one.textContent === name)
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
/** The page is put away, and thrown out of the memory of the phone. */
async function loadedAgain(
  before: OpeningTable,
  tab: { readonly storage: Storage; readonly locks: ReturnType<typeof createLocks> },
): Promise<OpeningTable> {
  window.dispatchEvent(new Event('pagehide'))
  before.stores.stop()
  tab.locks.releaseAll()
  const woods = await openPhone({ tab })
  await settle()
  return woods
}

describe('a field that is wrong keeps the row, though the record could do without it', () => {
  it('"Tabloda dursun": nothing is sent, and the table says which field it waits for', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    fill('Boy', 'geniş')
    tap(page(), 'Kapat')
    tap(question(), 'Tabloda dursun')
    await settle()
    expect(woods.opened).toHaveLength(0)
    expect(text('.write-problems')).toBe('1 satır kaydedilmedi')
    expect(sign(0)).toBe('Bekliyor: Boy')
    resizeGrid({ width: 1_400 })
    await woods.renew()
    await settle()
    expect(woods.opened).toHaveLength(0)
  })

  it.each([
    ['put right', '8', { ...W07, height: 8 }],
    ['emptied', '', { ...W07, height: null }],
  ])('it is saved as any other once the field is %s', async (_, typed, saved) => {
    const woods = await openPhone()
    add()
    await fillFirst()
    fill('Boy', 'geniş')
    tap(page(), 'Kapat')
    tap(question(), 'Tabloda dursun')
    await settle()
    touch(numberCell(0))
    fill('Boy', typed)
    tap(page(), 'Kaydet')
    await settle()
    expect(values(woods)).toEqual([saved])
    expect(sign(0)).toBeUndefined()
  })

  it('dropped, what they had typed there before stands again, not what the drawing gives, and is saved', async () => {
    const woods = await openPhone({ view: GIVING, added: giving() })
    add()
    fill('Bölge', 'C-1')
    await settle()
    fill('Ağaç no', 'W07')
    expect(says('Boy')).toBe('12 m')
    fill('Boy', '7')
    fill('Boy', 'geniş')
    openField('Boy')
    expect(sheet()?.textContent).toContain('Eski değer duruyor: 7 m. “Vazgeç” ona döner.')
    tap(sheet(), 'Vazgeç')
    expect(says('Boy')).toBe('7 m')
    tap(page(), 'Kaydet')
    await settle()
    expect(values(woods)).toMatchObject([{ plot_of: { id: 'c1' }, height: 7 }])
  })

  it.each(['with the page open', 'after "Kaydet"', 'after "Tabloda dursun"'])(
    'the page is loaded again %s: the row is there, unsent, with the text',
    async (when) => {
      const tab = { storage: createStorage(), locks: createLocks() }
      const before = await openPhone({ tab })
      add()
      await fillFirst()
      fill('Boy', 'geniş')
      if (when === 'after "Kaydet"') tap(page(), 'Kaydet')
      if (when === 'after "Tabloda dursun"') {
        tap(page(), 'Kapat')
        tap(question(), 'Tabloda dursun')
      }
      const woods = await loadedAgain(before, tab)
      expect([...before.opened, ...woods.opened]).toHaveLength(0)
      expect(sign(0)).toBe('Bekliyor: Boy')
      touch(numberCell(0))
      expect(says('Boy')).toBe('geniş')
    },
  )

  it('a name nobody has, as well: known to be wrong only after they have gone on', async () => {
    let answer = (): void => undefined
    const woods = await openPhone({
      beforeNames: () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    })
    const answered = async (): Promise<void> => {
      answer()
      await settle()
    }
    add()
    fill('Bölge', 'B-1')
    await settle()
    await answered()
    fill('Ağaç no', 'W07')
    tap(page(), 'Öteki alanlar')
    fill('1. bekçi', 'K-404')
    await settle()
    tap(page(), 'Kaydet')
    await settle()
    expect(woods.opened).toHaveLength(0)
    await answered()
    expect(woods.opened).toHaveLength(0)
    expect(sign(0)).toBe('Bekliyor: 1. bekçi')
  })

  it('a number no record has: its field is named, or the question mark stands beside the number', async () => {
    const leaveIt = async (): Promise<void> => {
      add()
      fill('Ağaç no', 'W07')
      fill('Bölge', 'B-9')
      await settle()
      tap(page(), 'Kaydet')
      await settle()
    }
    const asks = (): string | undefined => numberCell(0).querySelector('.grid-asks')?.textContent
    await openPhone()
    await leaveIt()
    expect([sign(0), asks()]).toEqual(['Bekliyor: Bölge', undefined])
    const columns = PLANTING.columns.map((column) =>
      column.path === 'plot_of' ? { ...column, frozen: true } : column,
    )
    await openPhone({ view: openingView({ view: { ...PLANTING, columns } }) })
    await leaveIt()
    expect([sign(0), asks()]).toEqual([undefined, '?'])
  })

  it('a row that was begun under the table is one of the page from when it is opened there', async () => {
    const woods = await openPhone()
    resizeGrid({ width: 4_000 })
    add()
    typeInto('W07')
    act(() => {
      woods.writes.leave()
    })
    resizeGrid({ width: 390 })
    await settle()
    touch(numberCell(0))
    fill('Ağaç no', 'W07')
    fill('Bölge', 'B-1')
    await settle()
    fill('Boy', 'geniş')
    tap(page(), 'Kapat')
    tap(question(), 'Tabloda dursun')
    await settle()
    expect(woods.opened).toHaveLength(0)
  })
})

describe('the buttons at the foot', () => {
  const isDim = (): readonly (string | null)[] =>
    ['Kaydet', 'Kaydet ve sıradaki'].map((name) => foot(name).getAttribute('aria-disabled'))

  it('take no press for a third of a second after a field is closed, and look so', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    openField('Boy')
    typeInto('8')
    tap(sheet(), 'Tamam')
    expect(isDim()).toEqual(['true', 'true'])
    clockOfPage.later(300)
    expect(isDim()).toEqual(['true', 'true'])
    touch(foot('Kaydet ve sıradaki'))
    await settle()
    expect(woods.opened).toHaveLength(0)
    expect(says('Ağaç no')).toBe('W07')
    clockOfPage.later(60)
    expect(isDim()).toEqual([null, null])
    touch(foot('Kaydet ve sıradaki'))
    await settle()
    expect(values(woods)).toEqual([{ ...W07, height: 8 }])
    expect(says('Ağaç no')).toBe('W08')
  })

  it('look so with a new row as well, for as long as they take none', async () => {
    const woods = await openPhone()
    add()
    expect(isDim()).toEqual(['true', 'true'])
    await fillFirst()
    tap(page(), 'Kaydet ve sıradaki')
    expect(isDim()).toEqual(['true', 'true'])
    clockOfPage.later(600)
    expect(isDim()).toEqual(['true', 'true'])
    clockOfPage.later(150)
    expect(isDim()).toEqual([null, null])
    await settle()
    expect(woods.opened).toHaveLength(1)
  })

  it('a key that is held down presses none of them', async () => {
    await openPhone()
    add()
    const held = (target: Element, repeat: boolean): boolean => {
      const event = new KeyboardEvent('keydown', {
        ...{ key: 'Enter', repeat, bubbles: true, cancelable: true },
      })
      act(() => {
        target.dispatchEvent(event)
      })
      return event.defaultPrevented
    }
    expect(held(foot('Kaydet ve sıradaki'), true)).toBe(true)
    expect(held(foot('Kaydet ve sıradaki'), false)).toBe(false)
  })
})

describe('the rows that were not saved, from the page of another one', () => {
  const refusedOnce = (code: 'forbidden' | 'key_taken'): Pick<WoodsOptions, 'refusesNew'> => {
    const refusal = failure(code, { recordRefusal: {} })
    let isRefused = false
    return {
      refusesNew: () => {
        if (isRefused || refusal.ok) return undefined
        isRefused = true
        return refusal.error
      },
    }
  }

  it('"Göster" asks first what becomes of a row that is begun', async () => {
    const woods = await openPhone(refusedOnce('key_taken'))
    add()
    await fillFirst()
    tap(page(), 'Kaydet ve sıradaki')
    await settle()
    fill('Boy', '9')
    tap(page(), 'Göster')
    expect(question()).not.toBeNull()
    expect(says('Ağaç no')).toBe('W08')
    tap(question(), 'Kaydet')
    await settle()
    expect(says('Ağaç no')).toBe('W07')
    expect(values(woods).at(-1)).toEqual({ ...W07, tree_no: 'W08', height: 9 })
  })

  it('what the server had against the row may be over: "Kaydet" tries once more', async () => {
    const woods = await openPhone(refusedOnce('forbidden'))
    add()
    await fillFirst()
    tap(page(), 'Kaydet')
    await settle()
    expect(woods.opened).toHaveLength(1)
    touch(numberCell(0))
    tap(page(), 'Kaydet')
    await settle()
    expect(page()).toBeNull()
    expect(values(woods)).toEqual([W07, W07])
  })

  it('one of another table is not spoken of: there is no way to it from here', async () => {
    const woods = await openPhone()
    add()
    fill('Ağaç no', 'W07')
    const { store, view } = woods.writes
    const at = { view: { ...view, id: 'another' }, record: 'other-1' }
    act(() => {
      const [spot] = view.spots
      if (spot === undefined) throw new Error('nothing to write in')
      const info = { place: 9, needs: [{ field: 'plot_of' }], number: null }
      const cell = { spot: { field: 'note' }, text: 'x', value: 'x' }
      store.begin(at, { cells: [cell], waits: [], info })
      store.stand(null)
    })
    expect(store.seen().stuckRows.has('other-1')).toBe(true)
    expect(onPage().textContent).not.toContain('kaydedilmedi')
  })
})

describe('a field and the table under it', () => {
  it('the second touch of two on a field presses nothing in the sheet over it', async () => {
    await openPhone()
    add()
    clockOfPage.later()
    const line = field('Tür').querySelector('.row-field-line')
    if (line === null) throw new Error('no field')
    touch(line)
    // The field lies where the button of the sheet is by now.
    const place = { left: 0, right: 390, top: 700, bottom: 760, width: 390, height: 60 }
    vi.spyOn(field('Tür'), 'getBoundingClientRect').mockReturnValue(place as DOMRect)
    const drop = [...(sheet()?.querySelectorAll('button') ?? [])].find(
      (one) => one.textContent === 'Vazgeç',
    )
    const second = (): void => {
      act(() => {
        drop?.dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 90, clientY: 720 }),
        )
      })
    }
    clockOfPage.later(150)
    second()
    expect(sheet()).not.toBeNull()
    clockOfPage.later()
    second()
    expect(sheet()).toBeNull()
  })

  it('nor does a button that lies elsewhere take it; the arrow after that is as fast as one likes', async () => {
    await openPhone()
    add()
    openField('Tür')
    const title = (): string | undefined => sheet()?.querySelector('h2')?.textContent
    const arrow = (): HTMLElement => {
      const found = sheet()?.querySelector<HTMLElement>('[aria-label="Sonraki alan"]')
      if (found == null) throw new Error('no arrow')
      return found
    }
    const before = title()
    clockOfPage.later(150)
    touch(arrow())
    expect(title()).toBe(before)
    clockOfPage.later(200)
    touch(arrow())
    const next = title()
    expect(next).not.toBe(before)
    touch(arrow())
    expect(title()).not.toBe(next)
  })

  it('the table goes with the page on it: they are in none of its rows, and the row is saved', async () => {
    let isGone = false
    const woods = await openPhone({ aroundWrites: (panel) => (isGone ? <p /> : panel) })
    add()
    await fillFirst()
    isGone = true
    woods.kitComes()
    await settle()
    expect(page()).toBeNull()
    expect(values(woods)).toEqual([W07])
  })

  it('with a field open as well: what is in it is listed, and the row is not saved without it', async () => {
    let isGone = false
    const woods = await openPhone({ aroundWrites: (panel) => (isGone ? <p /> : panel) })
    add()
    await fillFirst()
    openField('Boy')
    typeInto('8')
    isGone = true
    woods.kitComes()
    await settle()
    expect(page()).toBeNull()
    expect(values(woods)).toEqual([])
    const [problem, ...more] = woods.writes.seen().problems
    expect(more).toEqual([])
    expect(problem?.cells.map(({ text: typed }) => typed)).toEqual(['8'])
  })

  it('what came along is told in words as well, and only that', async () => {
    await openPhone()
    add()
    await fillFirst()
    tap(page(), 'Kaydet ve sıradaki')
    await settle()
    const told = (name: string): string =>
      field(name).querySelector('.row-field-line .visually-hidden')?.textContent ?? ''
    expect(told('Bölge')).toBe('hazır geldi')
    fill('Tür', 'Çam')
    expect(told('Tür')).toBe('')
    expect(told('Boy')).toBe('')
  })

  it('where the number is one cell, what a name begins with is not said twice', async () => {
    const isPlot = ({ path }: GridColumn): boolean => path === 'plot_of' || path === 'plot'
    const columns = [
      ...PLANTING.columns.filter(isPlot).map((column) => ({ ...column, frozen: true })),
      ...PLANTING.columns.filter((column) => !isPlot(column)),
    ]
    const woods = await openPhone({ view: openingView({ view: { ...PLANTING, columns } }) })
    add()
    fill('Ağaç no', 'W07')
    fill('Bölge', 'B-1')
    await settle()
    const [plot] = woods.under()
    if (plot === undefined) throw new Error('no row')
    act(() => {
      const spot = { field: 'plot', link: true, within: ['plot_of'] } as const
      const look = {
        ...{ path: 'plot', of: 'link' as const, isChosen: true as const },
        parts: [{ text: '', id: 'p11' }],
      }
      const at = { view: woods.writes.view, record: plot.id, spot }
      woods.writes.store.write(at, { text: '', value: 'p11', look, shown: 'B-1 / P-1' })
    })
    fill('Boy', 'geniş')
    BACK.cancel()
    tap(question(), 'Tabloda dursun')
    await settle()
    expect(query('.is-new .grid-key-detail').textContent).toBe('Bekliyor: Boy · B-1 / P-1')
  })
})
