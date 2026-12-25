import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cellAt, click, press, scrollBy, setupGrid, text } from '../test-support.tsx'
import type { GridCreate, GridView } from '../types.ts'
import { openGroups, PLANTING, type Grouped } from './test-groups.tsx'
import { cellWrites } from './cell-writes.ts'
import { add, at, news, says, TOTAL, typeAt, values } from './test-new-rows.ts'
import { box, placeOf, settle, typeInto, type WoodsOptions } from './test-table.tsx'
import { createLocks, createStorage } from './test-writes.ts'

// What the server writes into a new record when nothing is said is shown in the row, and is the person's only when they
// have typed it: a rule never writes over what somebody has said (decision 0030, section 2; decision 0024, section 5).
// Here every new tree is 100 high unless somebody says otherwise, and a rule makes those of the plot B-1 50.

setupGrid()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})

const planting = (create: Partial<GridCreate>, required: readonly string[] = []): GridView => ({
  ...PLANTING,
  columns: PLANTING.columns.map(({ write, ...column }) =>
    write === undefined
      ? column
      : {
          ...column,
          write: { ...write, required: write.required || required.includes(write.field) },
        },
  ),
  create: {
    ...{ label: {}, next: 'tree_no', carry: [{ path: 'species' }, { path: 'plot_of' }] },
    ...{ preset: [{ path: 'height', value: 100 }], byRule: ['height'], ...create },
  },
})
const ruled: WoodsOptions['ruled'] = (all, said) =>
  said['height'] === undefined &&
  (said['plot_of'] as { readonly id?: string } | undefined)?.id === 'b1'
    ? { ...all, height: 50 }
    : all
const open = (options: WoodsOptions = {}): Promise<Grouped> =>
  openGroups({ view: planting({}), total: TOTAL, ruled, ...options })

/** 'W07' in the plot, all but left. */
function begin(plot = 'B-1', number = 'W07'): void {
  add()
  typeInto(number)
  press('Tab')
  press('Escape')
  typeAt(0, 'Bölge', plot)
  press('Tab')
  press('Escape')
}
const leave = async (): Promise<void> => {
  click(cellAt(28, placeOf('Boy')))
  await settle()
}
const B1 = { plot_of: { id: 'b1' } }

it('of a value is known whether a rule has put it there: not of the default, nor of another column', async () => {
  const { writes } = await open()
  const { columns, isOfRule } = cellWrites(writes)
  const isOf = (path: string, value: unknown): boolean => {
    const column = columns.find((one) => one.path === path)
    if (column === undefined) throw new Error(`no column ${path}`)
    return isOfRule(column, { value })
  }
  expect([isOf('height', 50), isOf('height', null)]).toEqual([true, true])
  expect([isOf('height', 100), isOf('species', 'oak')]).toEqual([false, false])
})

describe('a default nobody has typed', () => {
  it('is shown and not sent; the row shows what the rule has made of it', async () => {
    const woods = await open()
    begin()
    expect(says(0, 'Boy')).toBe('100 m')
    expect(at(0, 'Boy').className).toContain('is-carried')
    await leave()
    expect(values(woods)).toEqual([{ tree_no: 'W07', ...B1 }])
    expect([says(0, 'Boy'), woods.sent]).toEqual(['50 m', []])
  })

  it('is as it was shown where no rule says anything', async () => {
    const woods = await open()
    begin('B-2')
    await leave()
    expect(values(woods)).toEqual([{ tree_no: 'W07', plot_of: { id: 'b2' } }])
    expect(says(0, 'Boy')).toBe('100 m')
  })

  it('is nothing the row lacks, when it cannot be empty', async () => {
    const woods = await open({ view: planting({}, ['height']) })
    begin()
    await leave()
    expect(values(woods)).toEqual([{ tree_no: 'W07', ...B1 }])
    expect(document.querySelector('.write-problems')).toBeNull()
  })

  it('makes no row somebody has begun', async () => {
    const woods = await open()
    add()
    press('Escape')
    await leave()
    expect([news(), woods.opened]).toEqual([0, []])
  })

  it('stays so when its cell is only looked into', async () => {
    const woods = await open()
    begin()
    click(at(0, 'Boy'))
    press('Enter')
    expect(box()?.value).toBe('100')
    press('Tab')
    await leave()
    expect(values(woods)).toEqual([{ tree_no: 'W07', ...B1 }])
  })

  it('stays so in the next row, whatever the one before became', async () => {
    const carry = [{ path: 'plot_of' }, { path: 'species' }]
    const preset = [
      { path: 'height', value: 100 },
      { path: 'species', value: 'pine' },
    ]
    const woods = await open({ view: planting({ carry, preset }) })
    begin()
    click(at(0, 'Ağaç no'))
    for (let i = 0; i < 3; i += 1) press('Enter')
    press('Escape')
    await leave()
    expect(says(1, 'Tür')).toBe('Çam')
    expect(values(woods)).toEqual([
      { tree_no: 'W07', ...B1 },
      { tree_no: 'W08', ...B1 },
    ])
  })

  it('gives way to another value of the row before, which is sent', async () => {
    const preset = [{ path: 'species', value: 'pine' }]
    const woods = await open({ view: planting({ preset }) })
    begin()
    typeAt(0, 'Tür', 'Meşe')
    press('Tab')
    press('Escape')
    click(at(0, 'Ağaç no'))
    for (let i = 0; i < 3; i += 1) press('Enter')
    press('Escape')
    expect(says(1, 'Tür')).toBe('Meşe')
    await leave()
    expect(values(woods)).toEqual([
      { tree_no: 'W07', species: 'oak', ...B1 },
      { tree_no: 'W08', species: 'oak', ...B1 },
    ])
  })
})

describe('what the person says there', () => {
  it('is sent, the same value as well', async () => {
    const woods = await open()
    begin()
    typeAt(0, 'Boy', '100')
    press('Tab')
    press('Escape')
    expect(at(0, 'Boy').className).not.toContain('is-carried')
    await leave()
    expect(values(woods)).toEqual([{ tree_no: 'W07', height: 100, ...B1 }])
    expect(says(0, 'Boy')).toBe('100 m')
  })

  it('is sent when it is that there is nothing', async () => {
    const woods = await open()
    begin()
    click(at(0, 'Boy'))
    press('Delete')
    expect(says(0, 'Boy')).toBe('')
    await leave()
    expect(values(woods)).toEqual([{ tree_no: 'W07', height: null, ...B1 }])
    expect(says(0, 'Boy')).toBe('')
  })

  it('is missing when the cell cannot be empty', async () => {
    const woods = await open({ view: planting({}, ['height']) })
    begin()
    click(at(0, 'Boy'))
    press('Delete')
    await leave()
    expect([says(0, 'Boy'), woods.opened]).toEqual(['zorunlu', []])
    expect(text('.write-problems')).toBe('1 satır kaydedilmedi')
  })
})

describe('while the row is on its way', () => {
  async function going(options: WoodsOptions = {}): Promise<{
    readonly woods: Grouped
    readonly answer: () => Promise<void>
  }> {
    const held: (() => void)[] = []
    const beforeNew = (): Promise<void> =>
      new Promise((resolve) => {
        held.push(resolve)
      })
    const woods = await open({ ...options, beforeNew })
    begin()
    await leave()
    expect(woods.opened).toHaveLength(1)
    return {
      woods,
      answer: async () => {
        for (const one of held.splice(0)) one()
        await settle()
      },
    }
  }

  it('the same value typed there is written over that of the rule', async () => {
    const { woods, answer } = await going()
    typeAt(0, 'Boy', '100')
    press('Tab')
    press('Escape')
    await answer()
    expect(woods.sent.map(({ changes }) => changes)).toEqual([{ height: 100 }])
    expect([says(0, 'Boy'), woods.stores.unsaved()]).toEqual(['100 m', 0])
    expect(document.querySelector('.write-problems')).toBeNull()
  })

  it('and is not sent where it stands there already', async () => {
    const { woods, answer } = await going({ ruled: (all) => all })
    typeAt(0, 'Boy', '100')
    press('Tab')
    press('Escape')
    await answer()
    expect([says(0, 'Boy'), woods.sent, woods.stores.unsaved()]).toEqual(['100 m', [], 0])
  })

  it('a cell that is open meanwhile is compared with what the rule has written', async () => {
    const { woods, answer } = await going()
    typeAt(0, 'Boy', '7')
    await answer()
    press('Tab')
    press('Escape')
    await settle()
    expect(woods.sent.map(({ changes }) => changes)).toEqual([{ height: 7 }])
    expect(says(0, 'Boy')).toBe('7 m')
  })
})

describe('a page that is loaded again', () => {
  /** What is there goes to another page. */
  async function again(before: Grouped, tab: NonNullable<WoodsOptions['tab']>): Promise<Grouped> {
    window.dispatchEvent(new Event('pagehide'))
    before.stores.stop()
    tab.locks.releaseAll()
    const woods = await open({ tab })
    await settle()
    scrollBy({ top: TOTAL * 40 })
    return woods
  }

  it('has it still as a default', async () => {
    const tab = { storage: createStorage(), locks: createLocks() }
    const before = await open({ tab })
    begin('B-9')
    await leave()
    const woods = await again(before, tab)
    expect(says(0, 'Boy')).toBe('100 m')
    typeAt(0, 'Bölge', 'B-1')
    press('Tab')
    press('Escape')
    await leave()
    expect(values(woods)).toEqual([{ tree_no: 'W07', ...B1 }])
    expect(says(0, 'Boy')).toBe('50 m')
  })

  it('sends the same once more, whatever was typed there since', async () => {
    const tab = { storage: createStorage(), locks: createLocks() }
    const before = await open({ tab })
    begin()
    before.answer = 'hold'
    await leave()
    typeAt(0, 'Boy', '100')
    press('Tab')
    press('Escape')
    await settle()
    const woods = await again(before, tab)
    expect(woods.opened).toEqual(before.opened)
    expect(woods.sent.map(({ changes }) => changes)).toEqual([{ height: 100 }])
  })
})

describe('a table with a filter', () => {
  it('gives a row no value that a rule fills in', async () => {
    const given = { height: 10, species: 'oak' }
    const woods = await open({ given })
    begin()
    expect([says(0, 'Boy'), says(0, 'Tür')]).toEqual(['100 m', 'Meşe'])
    await leave()
    expect(values(woods)).toEqual([{ tree_no: 'W07', species: 'oak', ...B1 }])
  })
})
