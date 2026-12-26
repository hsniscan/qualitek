import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { cellAt, click, press, setupGrid, text } from '../test-support.tsx'
import { LISTS, openGroups, type GroupsOptions } from './test-groups.tsx'
import { add, at, button, lines, open, says, TOTAL, typeAt, values } from './test-new-rows.ts'
import { openTable } from './test-opening.tsx'
import * as phone from './test-page.ts'
import { placeOf, settle, typeInto, type Woods } from './test-table.tsx'
import { createLocks, createStorage } from './test-writes.ts'

// A parcel is typed over the one that stands in the row while the plot of the row is still looked for (decision 0024,
// sections 5 and 10.13). What the person has typed last is what is looked for in the new plot, seen in the cell and
// saved. P-1 is in both plots, P-2 only in B-1, P-3 only in B-2.

setupGrid()
installDialogDouble()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  phone.clockOfPage.begin((now) => vi.spyOn(performance, 'now').mockImplementation(now))
})
afterEach(() => {
  vi.useRealTimers()
})

/** The server is asked for names, and says nothing until it is let. */
function doors(): {
  readonly beforeNames: () => Promise<void>
  close: () => void
  open: () => Promise<void>
} {
  const held: (() => void)[] = []
  let isShut = false
  return {
    beforeNames: () =>
      isShut
        ? new Promise((resolve) => {
            held.push(resolve)
          })
        : Promise.resolve(),
    close: () => {
      isShut = true
    },
    open: async () => {
      isShut = false
      for (const one of held.splice(0)) one()
      await settle()
    },
  }
}
/** As the server has it: a parcel stands on its plot. */
const misfit = (asked: Readonly<Record<string, unknown>>): object | undefined => {
  const [plot, ground] = ['plot', 'plot_of'].map(
    (name) => (asked[name] as { readonly id?: string } | undefined)?.id,
  )
  const of = LISTS['plot']?.find(({ id }) => id === plot)?.of
  const fields = ['plot', 'plot_of'].map((path) => ({ path, code: 'link_mismatch' }))
  return of === undefined || of === ground
    ? undefined
    : { code: 'validation_failed', recordRefusal: { fields } }
}
const type = (row: number, name: string, value: string): void => {
  typeAt(row, name, value)
  press('Tab')
  press('Escape')
}
const elsewhere = async (): Promise<void> => {
  click(cellAt(TOTAL - 1, placeOf('Boy')))
  await settle()
}
const isRed = (row: number, name: string): boolean => at(row, name).className.includes('is-refused')
const asked = (woods: {
  readonly asked: { readonly names: readonly object[] }
}): readonly object[] =>
  woods.asked.names.flatMap((one) => (one as { readonly resolve: readonly object[] }).resolve)

type Doors = ReturnType<typeof doors>
/** W1 with B-1 and this parcel, both known; nobody has left it. */
async function w1(
  parcel: string,
  more: GroupsOptions = {},
): Promise<{ readonly woods: Awaited<ReturnType<typeof openTable>>; readonly names: Doors }> {
  const names = doors()
  const woods = await openTable({ refusesNew: misfit, beforeNames: names.beforeNames, ...more })
  add()
  typeInto('W1')
  press('Tab')
  press('Escape')
  type(0, 'Tür', 'Meşe')
  type(0, 'Bölge', 'B-1')
  type(0, 'Parsel', parcel)
  await settle()
  return { woods, names }
}

describe('a parcel that is typed over another while the plot is looked for', () => {
  /** The plot becomes B-2, and before anybody knows that one this is typed as its parcel. */
  async function hurried(parcel: string): Promise<Awaited<ReturnType<typeof w1>>> {
    const made = await w1('P-2')
    made.names.close()
    type(0, 'Bölge', 'B-2')
    type(0, 'Parsel', parcel)
    expect(says(0, 'Parsel')).toBe(parcel)
    await made.names.open()
    return made
  }

  it('is looked for in the new plot, and the row is saved with it', async () => {
    const { woods } = await hurried('P-3')
    expect([says(0, 'Bölge'), says(0, 'Parsel'), isRed(0, 'Parsel')]).toEqual(['B-2', 'P-3', false])
    // The one before was never asked for beside the new plot.
    expect(asked(woods).slice(-2)).toEqual([
      { text: 'B-2', with: {} },
      { text: 'P-3', with: { plot_of: 'b2' } },
    ])
    await elsewhere()
    expect(values(woods)).toMatchObject([{ plot_of: { id: 'b2' }, plot: { id: 'p23' } }])
    expect(lines()).toEqual([])
  })

  it('and is saved with it also when they have left the row before anything was known', async () => {
    const { woods, names } = await w1('P-2')
    names.close()
    type(0, 'Bölge', 'B-2')
    type(0, 'Parsel', 'P-3')
    await elsewhere()
    expect(values(woods)).toEqual([])
    await names.open()
    expect(values(woods)).toMatchObject([{ plot_of: { id: 'b2' }, plot: { id: 'p23' } }])
  })

  it('and also when the parcel was typed before the plot', async () => {
    const { woods, names } = await w1('P-2')
    names.close()
    type(0, 'Parsel', 'P-3')
    type(0, 'Bölge', 'B-2')
    await names.open()
    expect([says(0, 'Parsel'), isRed(0, 'Parsel')]).toEqual(['P-3', false])
    await elsewhere()
    expect(values(woods)).toMatchObject([{ plot_of: { id: 'b2' }, plot: { id: 'p23' } }])
  })

  it('is what is asked about where the new plot has none of that number, not the one before', async () => {
    const { woods } = await hurried('P-7')
    expect(says(0, 'Parsel')).toBe('P-7?')
    expect(text('.grid-status')).toContain('P-7 bulunamadı.')
    expect(button('Yeni Parsel aç')).toBeDefined()
    await elsewhere()
    expect(values(woods)).toEqual([])
    expect(text('.grid-status')).toContain('P-7 bulunamadı.')
    expect(text('.grid-status')).not.toContain('P-2')
  })

  it('taken back, the one before is there again and is looked for in the new plot', async () => {
    const { woods, names } = await w1('P-1')
    names.close()
    type(0, 'Bölge', 'B-2')
    type(0, 'Parsel', 'P-7')
    await names.open()
    click(at(0, 'Parsel'))
    press('Escape')
    await settle()
    expect([says(0, 'Parsel'), isRed(0, 'Parsel')]).toEqual(['P-1', false])
    await elsewhere()
    // P-1 of B-2: not the one of B-1 that stood there.
    expect(values(woods)).toMatchObject([{ plot_of: { id: 'b2' }, plot: { id: 'p21' } }])
  })

  it('taken back, one the new plot does not have is asked about, and keeps the row', async () => {
    const { woods } = await hurried('P-7')
    click(at(0, 'Parsel'))
    press('Escape')
    await settle()
    expect(says(0, 'Parsel')).toBe('P-2?')
    await elsewhere()
    expect(values(woods)).toEqual([])
  })

  it('emptied, nothing comes back: the row is saved without a parcel', async () => {
    const { woods } = await hurried('P-7')
    click(at(0, 'Parsel'))
    press('Delete')
    await settle()
    expect(says(0, 'Parsel')).toBe('')
    await elsewhere()
    expect(values(woods)).toHaveLength(1)
    expect(values(woods)[0]).not.toMatchObject({ plot: { id: expect.anything() as string } })
  })

  it('waits while the plot is not there, and is looked for in the right one', async () => {
    const { woods, names } = await w1('P-2')
    names.close()
    type(0, 'Bölge', 'B-9')
    type(0, 'Parsel', 'P-3')
    await names.open()
    expect([says(0, 'Bölge'), says(0, 'Parsel')]).toEqual(['B-9?', 'P-3'])
    await elsewhere()
    expect(values(woods)).toEqual([])
    type(0, 'Bölge', 'B-2')
    await settle()
    expect([says(0, 'Parsel'), isRed(0, 'Parsel')]).toEqual(['P-3', false])
    await elsewhere()
    expect(values(woods)).toMatchObject([{ plot_of: { id: 'b2' }, plot: { id: 'p23' } }])
  })

  it('is what goes on when the page is loaded again before the plot was known', async () => {
    const tab = { storage: createStorage(), locks: createLocks() }
    const { woods, names } = await w1('P-2', { tab })
    names.close()
    type(0, 'Bölge', 'B-2')
    type(0, 'Parsel', 'P-3')
    window.dispatchEvent(new Event('pagehide'))
    woods.stores.stop()
    tab.locks.releaseAll()
    const after = await open({ tab, refusesNew: misfit })
    await settle()
    expect(values(after)).toMatchObject([{ plot_of: { id: 'b2' }, plot: { id: 'p23' } }])
  })
})

describe('a parcel that came along from the row before', () => {
  /** W2 under W1, with what came along from it. */
  const next = async (): Promise<void> => {
    click(at(0, 'Ağaç no'))
    press('Enter')
    press('Enter')
    press('Escape')
    await settle()
  }

  it('gives way to the one that is typed while the plot of this row is looked for', async () => {
    const { woods, names } = await w1('P-2')
    await next()
    expect([says(1, 'Bölge'), says(1, 'Parsel')]).toEqual(['B-1', 'P-2'])
    names.close()
    type(1, 'Bölge', 'B-2')
    type(1, 'Parsel', 'P-3')
    await names.open()
    expect([says(1, 'Parsel'), isRed(1, 'Parsel')]).toEqual(['P-3', false])
    await elsewhere()
    expect(values(woods)[1]).toMatchObject({ plot_of: { id: 'b2' }, plot: { id: 'p23' } })
  })

  it('and while the plot is looked for that has come along itself', async () => {
    const { woods, names } = await w1('P-2')
    await elsewhere()
    expect(values(woods)).toHaveLength(1)
    // W1 is a record: its other plot is not known yet, and goes along by its name.
    names.close()
    type(0, 'Bölge', 'B-2')
    await next()
    expect([says(1, 'Bölge'), says(1, 'Parsel')]).toEqual(['B-2', 'P-2'])
    type(1, 'Parsel', 'P-3')
    await names.open()
    expect([says(1, 'Parsel'), isRed(1, 'Parsel')]).toEqual(['P-3', false])
    await elsewhere()
    expect(values(woods)[1]).toMatchObject({ plot_of: { id: 'b2' }, plot: { id: 'p23' } })
  })
})

it('on the page of a phone what was typed last is looked for and saved as well', async () => {
  const names = doors()
  const woods = await phone.openPhone({ beforeNames: names.beforeNames, refusesNew: misfit })
  phone.add()
  await phone.fillFirst()
  phone.fill('Parsel', 'P-2')
  await settle()
  names.close()
  phone.fill('Bölge', 'B-2')
  phone.fill('Parsel', 'P-3')
  await names.open()
  expect([phone.says('Bölge'), phone.says('Parsel')]).toEqual(['B-2', 'P-3'])
  phone.tap(phone.page(), 'Kaydet')
  await settle()
  expect(phone.values(woods)).toMatchObject([{ plot_of: { id: 'b2' }, plot: { id: 'p23' } }])
  expect(phone.page()).toBeNull()
})

it('in a row of the list the one that was typed last is looked for and written, too', async () => {
  const names = doors()
  const woods: Woods = await openGroups({ beforeNames: names.beforeNames })
  const cell = (name: string): HTMLElement => cellAt(2, placeOf(name))
  const typeHere = (name: string, value: string): void => {
    click(cell(name))
    press(value.slice(0, 1))
    typeInto(value)
    press('Tab')
    press('Escape')
  }
  typeHere('Parsel', 'P-2')
  await settle()
  names.close()
  typeHere('Bölge', 'B-2')
  typeHere('Parsel', 'P-3')
  await names.open()
  await act(() => woods.clock.pass(1_000))
  await settle()
  expect(cell('Parsel').textContent.trim()).toBe('P-3')
  expect(woods.sent.map(({ changes }) => changes)).toEqual([
    { plot: { id: 'p12' } },
    { plot_of: { id: 'b2' } },
    { plot: { id: 'p23' } },
  ])
})
