import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cellAt, click, press, query, setupGrid } from '../test-support.tsx'
import { giving, GIVING, openGiving } from './test-given.ts'
import type { GridView } from '../types.ts'
import type { Grouped, Option } from './test-groups.tsx'
import { add, at, button, lines, says, typeAt, values } from './test-new-rows.ts'
import { box, placeOf, settle, typeInto, type WoodsOptions } from './test-table.tsx'
import { createLocks, createStorage } from './test-writes.ts'

// What the linked record gives to a new row (decision 0024, section 5.1, case by case): it stands in the row before
// that is saved, it goes with the record, and what the person has typed or emptied stays.

setupGrid()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})

const GIVEN = ['Bölge', 'Boy', 'Bakan'] as const
/** As the definition was before a drawing could give anything. */
const BEFORE: GridView = {
  ...GIVING,
  create: {
    ...{ label: {}, preset: [], next: 'tree_no' },
    carry: [{ path: 'species' }, { path: 'plot_of', with: ['plot', 'height', 'keeper'] }],
  },
}
const shown = (row = 0): readonly string[] => GIVEN.map((name) => says(row, name))
const isItalic = (row: number, name: string): boolean =>
  at(row, name).className.includes('is-carried')
const away = async (): Promise<void> => {
  click(cellAt(28, placeOf('Boy')))
  await settle()
}
const put = async (row: number, name: string, value: string): Promise<void> => {
  typeAt(row, name, value)
  press('Tab')
  press('Escape')
  await settle()
}
/** The first tree, T-1, of this grove; the person is still in it. */
async function first(grove: string, woods?: Promise<Grouped>): Promise<Grouped> {
  const all = await (woods ?? openGiving())
  add()
  typeInto('T-1')
  press('Tab')
  await put(0, 'Bölge', grove)
  return all
}
async function next(): Promise<void> {
  click(at(0, 'Ağaç no'))
  press('Enter')
  press('Enter')
  press('Escape')
  await settle()
}
const keeper = (id: string): object => ({ keeper: { id } })

/** Answers wait until they are let go. */
function slowly(): { readonly wait: () => Promise<void>; readonly go: () => Promise<void> } {
  const held: (() => void)[] = []
  return {
    wait: () =>
      new Promise((resolve) => {
        held.push(resolve)
      }),
    go: async () => {
      for (const one of held.splice(0)) one()
      await settle()
    },
  }
}

describe('a new row', () => {
  it('begins with what its drawing has, in italics, and is saved with it; nothing more is asked', async () => {
    const woods = await first('C-1')
    expect(shown()).toEqual(['C-1', '12 m', 'H-1'])
    expect(['Boy', 'Bakan'].map((name) => isItalic(0, name))).toEqual([true, true])
    await away()
    expect(values(woods)).toEqual([
      { tree_no: 'T-1', plot_of: { id: 'c1' }, height: 12, ...keeper('h1') },
    ])
    expect(woods.asked.names).toHaveLength(1)
    expect(woods.asked.lists).toEqual([])
  })

  it('takes it from the list as well, when the drawing is chosen there', async () => {
    const woods = await openGiving()
    add()
    typeAt(0, 'Bölge', 'C-')
    act(() => {
      vi.advanceTimersByTime(300)
    })
    await settle()
    const asked = woods.asked.lists.length
    press('ArrowDown')
    press('ArrowDown')
    press('Enter')
    await settle()
    press('Escape')
    expect(shown()).toEqual(['C-2', '30 m', ''])
    expect([woods.asked.names.length, woods.asked.lists.length]).toEqual([0, asked])
  })

  it('begins with that again after a row in which it was changed by hand', async () => {
    const woods = await first('C-1')
    await put(0, 'Boy', '7')
    typeAt(0, 'Bakan', 'H-2')
    click(at(0, 'Ağaç no'))
    await settle()
    await next()
    expect(shown(0)).toEqual(['C-1', '7 m', 'H-2'])
    expect(shown(1)).toEqual(['C-1', '12 m', 'H-1'])
    click(at(1, 'Ağaç no'))
    press('Enter')
    press('Enter')
    press('Escape')
    await settle()
    expect(shown(2)).toEqual(['C-1', '12 m', 'H-1'])
    expect(values(woods)).toMatchObject([
      { tree_no: 'T-1', height: 7, ...keeper('h2') },
      { tree_no: 'T-2', height: 12, ...keeper('h1') },
    ])
    // the drawing, and the keeper they have typed
    expect([woods.asked.names.length, woods.asked.lists]).toEqual([2, []])
  })

  it('has what the row before had where the drawing has nothing', async () => {
    await first('C-2')
    await put(0, 'Bakan', 'H-2')
    await next()
    expect(shown(1)).toEqual(['C-2', '30 m', 'H-2'])
    expect(isItalic(1, 'Bakan')).toBe(true)
  })

  it('has it instead of what was wrong there in the row before', async () => {
    const woods = await first('C-1')
    await put(0, 'Boy', 'uzun')
    typeAt(0, 'Bakan', 'H-9')
    click(at(0, 'Ağaç no'))
    await settle()
    await next()
    expect(shown(1)).toEqual(['C-1', '12 m', 'H-1'])
    expect(['Boy', 'Bakan'].map((name) => isItalic(1, name))).toEqual([true, true])
    click(at(1, 'Ağaç no'))
    press('Enter')
    press('Enter')
    press('Escape')
    await settle()
    expect(values(woods).at(-1)).toMatchObject({ tree_no: 'T-2', height: 12, ...keeper('h1') })
  })

  it('waits for it also where the drawing is no part of its number', async () => {
    const columns = GIVING.columns.map((one) =>
      one.path === 'plot_of' && one.write !== undefined
        ? { ...one, write: { field: 'plot_of', required: false, link: true as const } }
        : one,
    )
    const slow = slowly()
    const woods = await first(
      'C-1',
      openGiving({ view: { ...GIVING, columns }, beforeNames: slow.wait }),
    )
    await away()
    expect(woods.opened).toHaveLength(0)
    await slow.go()
    expect(values(woods)).toMatchObject([{ height: 12, ...keeper('h1') }])
  })

  it('gets it also after the row before is saved, without asking', async () => {
    const woods = await first('C-1')
    await away()
    expect(woods.opened).toHaveLength(1)
    add()
    await settle()
    expect(shown(1)).toEqual(['C-1', '12 m', 'H-1'])
    expect([woods.asked.names.length, woods.asked.lists]).toEqual([1, []])
  })

  it('of a drawing the table is filtered by asks once for it, and is not saved before', async () => {
    const slow = slowly()
    const woods = await openGiving({ given: { plot_of: 'c1' } })
    woods.asked.held = []
    add()
    await settle()
    typeInto('T-1')
    press('Tab')
    await away()
    expect(woods.asked.lists).toEqual([{ field: 'plot_of', for: 'write', ids: ['c1'] }])
    expect(woods.opened).toHaveLength(0)
    expect([says(0, 'Boy'), says(0, 'Bakan')]).toEqual(['', ''])
    for (const one of woods.asked.held) one()
    await slow.go()
    expect(shown()).toEqual(['C-1', '12 m', 'H-1'])
    expect(values(woods)).toMatchObject([{ height: 12, ...keeper('h1') }])
    // what it is called has come with it
    expect(woods.asked.lists).toHaveLength(1)
  })
})

it('keeps the parcel the table is filtered by, and does not look for it again', async () => {
  const added = giving()
  const [grove, parcel] = [
    { id: 'c1', label: 'C-1', gives: { tall: 12 } },
    { id: 'p1', label: 'P-1', of: 'c1' },
  ]
  added.set('plot_of', [grove]).set('plot', [parcel])
  const woods = await openGiving({ added, given: { plot_of: 'c1', plot: 'p1' } })
  add()
  // By now both are known by their names.
  await settle()
  expect([says(0, 'Bölge'), says(0, 'Parsel')]).toEqual(['C-1', 'P-1'])
  typeInto('T-1')
  press('Tab')
  await away()
  expect(values(woods)).toMatchObject([{ plot_of: { id: 'c1' }, plot: { id: 'p1' }, height: 12 }])
  expect(woods.asked.names).toEqual([])
})

describe.each([
  ['whose drawings give something', GIVING, ['12 m', 'H-1']],
  ['as it was before', BEFORE, ['7 m', '']],
] as const)('in a table filtered by a drawing, %s,', (_what, view, second) => {
  const PARCELS: readonly Option[] = [
    { id: 'p1', label: 'P-1', of: 'c1' },
    { id: 'p2', label: 'P-1', of: 'c2' },
  ]
  const filtered = (options: Partial<Parameters<typeof openGiving>[0]> = {}): Promise<Grouped> =>
    openGiving({
      ...{ view, given: { plot_of: 'c1' }, added: giving().set('plot', PARCELS) },
      ...options,
    })
  const firstOf = async (options?: Parameters<typeof filtered>[0]): Promise<Grouped> => {
    const woods = await filtered(options)
    add()
    await settle()
    typeInto('T-1')
    press('Tab')
    await put(0, 'Parsel', 'P-1')
    await put(0, 'Boy', '7')
    return woods
  }
  const accept = async (row: number): Promise<void> => {
    click(at(row, 'Ağaç no'))
    press('Enter')
    press('Enter')
    press('Escape')
    await settle()
  }
  const PLOT = { plot_of: { id: 'c1' }, plot: { id: 'p1' } }

  it.each(['is still open', 'is saved'])(
    'the button brings along what hangs on it, when the row before %s; nothing is asked again',
    async (how) => {
      const woods = await firstOf()
      if (how === 'is saved') await away()
      expect(woods.opened).toHaveLength(how === 'is saved' ? 1 : 0)
      const asked = woods.asked.lists.length
      add()
      // At once, and still when all answers are there.
      expect([says(1, 'Bölge'), says(1, 'Parsel')]).toEqual(['C-1', 'P-1'])
      await settle()
      expect([says(1, 'Parsel'), says(1, 'Boy'), says(1, 'Bakan')]).toEqual(['P-1', ...second])
      expect(isItalic(1, 'Parsel')).toBe(true)
      await accept(1)
      expect(values(woods)).toMatchObject([
        { tree_no: 'T-1', ...PLOT, height: 7 },
        { tree_no: 'T-2', ...PLOT, height: Number.parseInt(second[0]) },
      ])
      expect(woods.asked.lists).toHaveLength(asked)
    },
  )

  it('nothing of another drawing comes along with the button', async () => {
    const woods = await firstOf()
    await put(0, 'Bölge', 'C-2')
    await put(0, 'Parsel', 'P-1')
    add()
    await settle()
    expect([says(1, 'Bölge'), says(1, 'Parsel')]).toEqual(['C-1', ''])
    expect(says(1, 'Boy')).toBe(view === GIVING ? '12 m' : '')
    await accept(1)
    expect(values(woods).at(-1)).not.toHaveProperty('plot')
  })

  it('also while nobody knows yet what the drawing has', async () => {
    const woods = await filtered()
    woods.asked.held = []
    add()
    await settle()
    typeInto('T-1')
    press('Tab')
    await put(0, 'Parsel', 'P-1')
    add()
    await settle()
    for (const one of woods.asked.held.splice(0)) one()
    woods.asked.held = null
    await settle()
    expect(says(1, 'Parsel')).toBe('P-1')
    await accept(1)
    expect(values(woods)).toMatchObject([PLOT, PLOT])
  })
})

describe('while nobody knows yet what the drawing has', () => {
  it('nothing stands there, and the row waits; then it is there, and goes', async () => {
    const slow = slowly()
    const woods = await openGiving({ beforeNames: slow.wait, given: { height: 5 } })
    add()
    typeInto('T-1')
    press('Tab')
    // what the filter leaves is nothing they have typed
    expect(says(0, 'Boy')).toBe('5 m')
    await put(0, 'Bölge', 'C-1')
    await away()
    expect(shown()).toEqual(['C-1', '', ''])
    expect(woods.opened).toHaveLength(0)
    expect(document.querySelector('.write-problems')).toBeNull()
    await slow.go()
    expect(shown()).toEqual(['C-1', '12 m', 'H-1'])
    expect(values(woods)).toMatchObject([{ height: 12, ...keeper('h1') }])
  })

  it('what they type stays, before the answer and after it', async () => {
    const slow = slowly()
    const woods = await openGiving({ beforeNames: slow.wait })
    add()
    typeInto('T-1')
    press('Tab')
    await put(0, 'Bölge', 'C-1')
    await put(0, 'Boy', '7')
    click(at(0, 'Bakan'))
    await slow.go()
    expect(shown()).toEqual(['C-1', '7 m', 'H-1'])
    await put(0, 'Bölge', 'C-2')
    await slow.go()
    // what came with the first goes, what they have typed stays
    expect(shown()).toEqual(['C-2', '7 m', ''])
    await away()
    expect(values(woods)).toEqual([{ tree_no: 'T-1', plot_of: { id: 'c2' }, height: 7 }])
  })

  it('the text in an open box stays, and with Esc the value of the drawing is there', async () => {
    const slow = slowly()
    await openGiving({ beforeNames: slow.wait })
    add()
    typeInto('T-1')
    press('Tab')
    await put(0, 'Bölge', 'C-1')
    typeAt(0, 'Boy', '4')
    await slow.go()
    expect(box()?.value).toBe('4')
    press('Escape')
    expect(says(0, 'Boy')).toBe('12 m')
  })

  it('an open box in which nothing was typed shows it too, and the first letter goes over it', async () => {
    const slow = slowly()
    const woods = await openGiving({ beforeNames: slow.wait })
    add()
    typeInto('T-1')
    press('Tab')
    await put(0, 'Bölge', 'C-1')
    click(at(0, 'Tür'))
    press('Enter')
    press('Tab')
    expect(box()?.value).toBe('')
    expect(at(0, 'Boy').contains(box())).toBe(true)
    await slow.go()
    const open = box()
    expect(open?.value).toBe('12')
    expect([open?.selectionStart, open?.selectionEnd]).toEqual([0, 2])
    // only looked at, it is what the drawing says
    await away()
    expect(values(woods)).toMatchObject([{ height: 12 }])
  })

  it('a cell they have emptied stays empty, whatever the drawing becomes', async () => {
    const woods = await first('C-1')
    click(at(0, 'Boy'))
    press('Delete')
    expect(says(0, 'Boy')).toBe('')
    await put(0, 'Bölge', 'C-2')
    expect(shown()).toEqual(['C-2', '', ''])
    await away()
    expect(values(woods)).toMatchObject([{ height: null }])
  })
})

describe('Delete, while nobody knows yet what the drawing has,', () => {
  it('in a new row leaves the cell empty: it looks so, and that is what they want', async () => {
    const slow = slowly()
    const woods = await openGiving({ beforeNames: slow.wait })
    add()
    typeInto('T-1')
    press('Tab')
    await put(0, 'Bölge', 'C-1')
    click(at(0, 'Boy'))
    press('Delete')
    await slow.go()
    expect(shown()).toEqual(['C-1', '', 'H-1'])
    await away()
    expect(values(woods)).toMatchObject([{ height: null, ...keeper('h1') }])
  })

  it('in a row that is on its way does so too', async () => {
    const [slow, names] = [slowly(), slowly()]
    let isLate = false
    const woods = await first(
      'C-3',
      openGiving({
        beforeNew: slow.wait,
        beforeNames: () => (isLate ? names.wait() : Promise.resolve()),
      }),
    )
    await away()
    isLate = true
    await put(0, 'Bölge', 'C-1')
    click(at(0, 'Boy'))
    press('Delete')
    await names.go()
    await slow.go()
    await names.go()
    expect(shown()).toEqual(['C-1', '', 'H-1'])
    // whatever was sent with the drawing before it
    const last = woods.sent.findLast(({ changes }) => Object.hasOwn(changes, 'height'))
    expect(last?.changes).toEqual({ height: null })
  })

  it('in a cell the drawing says nothing of writes nothing', async () => {
    const slow = slowly()
    const woods = await openGiving({ beforeNames: slow.wait })
    add()
    typeInto('T-1')
    press('Tab')
    await put(0, 'Bölge', 'C-1')
    click(at(0, 'Tür'))
    press('Delete')
    await away()
    await slow.go()
    expect(woods.opened).toHaveLength(1)
    expect(values(woods)[0]).not.toHaveProperty('species')
  })
})

describe('another drawing', () => {
  it('gives what it has, and what the first gave goes where it has nothing', async () => {
    await first('C-1')
    await put(0, 'Bölge', 'C-2')
    expect(shown()).toEqual(['C-2', '30 m', ''])
    await put(0, 'Bölge', 'C-3')
    expect(shown()).toEqual(['C-3', '', ''])
    await put(0, 'Bölge', 'C-1')
    expect(shown()).toEqual(['C-1', '12 m', 'H-1'])
  })

  it('that is not there holds the row, and Esc brings the first back with all it gave', async () => {
    const woods = await first('C-1')
    await put(0, 'Bölge', 'C-9')
    await away()
    expect(shown()).toEqual(['C-9', '', ''])
    expect(woods.opened).toHaveLength(0)
    expect(lines()).toHaveLength(1)
    click(at(0, 'Bölge'))
    press('Escape')
    expect(shown()).toEqual(['C-1', '12 m', 'H-1'])
  })

  it('goes into a row that is on its way with what it has, in one request', async () => {
    const slow = slowly()
    const woods = await first('C-1', openGiving({ beforeNew: slow.wait }))
    await away()
    expect(woods.opened).toHaveLength(1)
    await put(0, 'Bölge', 'C-2')
    expect(shown()).toEqual(['C-2', '30 m', ''])
    await slow.go()
    expect(shown()).toEqual(['C-2', '30 m', ''])
    expect(woods.sent.map(({ changes }) => changes)).toEqual([
      { plot_of: { id: 'c2' }, height: 30, keeper: null },
    ])
  })

  it('does so also where the first had nothing, and leaves alone what they have typed since', async () => {
    const slow = slowly()
    const woods = await first('C-3', openGiving({ beforeNew: slow.wait }))
    await away()
    await put(0, 'Bölge', 'C-1')
    await put(0, 'Boy', '9')
    await slow.go()
    expect(shown()).toEqual(['C-1', '9 m', 'H-1'])
    expect(woods.sent.map(({ changes }) => changes)).toEqual([
      { plot_of: { id: 'c1' }, ...keeper('h1') },
      { height: 9 },
    ])
  })

  it('says nothing of a cell for which neither has anything', async () => {
    const slow = slowly()
    const woods = await first('C-3', openGiving({ beforeNew: slow.wait }))
    await away()
    await put(0, 'Bölge', 'C-2')
    await slow.go()
    expect(woods.sent.map(({ changes }) => changes)).toEqual([
      { plot_of: { id: 'c2' }, height: 30 },
    ])
  })

  /** The server when these columns are gone. */
  const without =
    (gone: ReadonlySet<string>): NonNullable<WoodsOptions['refuses']> =>
    (changes) => {
      const fields = Object.keys(changes)
        .filter((path) => gone.has(path))
        .map((path) => ({ path, code: 'unknown_field' }))
      return fields.length === 0 ? undefined : { code: 'unknown_field', recordRefusal: { fields } }
    }

  it.each([
    ['gives something to', 'C-1', { height: 12, ...keeper('h1') }, keeper('h1'), 'H-1'],
    ['empties', 'C-3', { height: null }, {}, ''],
  ])(
    'is written into a row that was on its way also when a column that it %s is taken away',
    async (_what, plot, more, rest, guard) => {
      const slow = slowly()
      const gone = new Set<string>()
      const woods = await first(
        'C-2',
        openGiving({
          beforeNew: slow.wait,
          refuses: without(gone),
        }),
      )
      await away()
      await put(0, 'Bölge', plot)
      gone.add('height')
      await slow.go()
      const own = { plot_of: { id: plot === 'C-1' ? 'c1' : 'c3' } }
      expect(woods.sent.map(({ changes }) => changes)).toEqual([
        { ...own, ...more },
        { ...own, ...rest },
      ])
      expect(new Set(woods.sent.map(({ requestId }) => requestId)).size).toBe(2)
      // They have typed nothing into it: nothing is listed, and the row shows what the record has.
      expect([lines(), shown()]).toEqual([[], [plot, '30 m', guard]])
    },
  )

  it('keeps in the list what they have typed into a column that is then taken away', async () => {
    const slow = slowly()
    const gone = new Set<string>()
    const woods = await first('C-2', openGiving({ beforeNew: slow.wait, refuses: without(gone) }))
    await away()
    await put(0, 'Bölge', 'C-1')
    await put(0, 'Boy', '9')
    gone.add('height')
    await slow.go()
    expect(woods.sent.map(({ changes }) => changes)).toEqual([
      { plot_of: { id: 'c1' }, ...keeper('h1') },
      { height: 9 },
    ])
    expect(lines()).toHaveLength(1)
    expect(lines()[0]).toContain('9')
  })

  it('changes nothing beside it once the row is saved', async () => {
    const woods = await first('C-1')
    await away()
    await put(0, 'Bölge', 'C-2')
    expect(woods.sent.map(({ changes }) => changes)).toEqual([{ plot_of: { id: 'c2' } }])
    expect(shown()).toEqual(['C-2', '12 m', 'H-1'])
    // the next one begins with the new drawing
    add()
    await settle()
    expect(shown(1)).toEqual(['C-2', '30 m', 'H-1'])
  })
})

describe('a page that is loaded again', () => {
  const again = async (woods: Grouped, tab: Pick<WoodsOptions, 'tab'>): Promise<Grouped> => {
    window.dispatchEvent(new Event('pagehide'))
    woods.stores.stop()
    tab.tab?.locks.releaseAll()
    const after = await openGiving(tab)
    await settle()
    return after
  }

  it('goes on waiting for what the drawing has, and saves the row with it', async () => {
    const tab = { tab: { storage: createStorage(), locks: createLocks() } }
    const never = (): Promise<void> => new Promise(() => undefined)
    const woods = await first('C-1', openGiving({ ...tab, beforeNames: never }))
    expect(woods.opened).toHaveLength(0)
    const after = await again(woods, tab)
    expect(values(after)).toMatchObject([{ height: 12, ...keeper('h1') }])
  })

  it('still writes what the new drawing has into a row that was on its way, and keeps no name', async () => {
    const tab = { tab: { storage: createStorage(), locks: createLocks() } }
    const slow = slowly()
    const woods = await first('C-3', openGiving({ ...tab, beforeNew: slow.wait }))
    await away()
    await put(0, 'Bölge', 'C-1')
    window.dispatchEvent(new Event('pagehide'))
    expect(
      JSON.stringify(
        [...Array(tab.tab.storage.length).keys()].map((n) =>
          tab.tab.storage.getItem(tab.tab.storage.key(n) ?? ''),
        ),
      ),
    ).not.toContain('H-1')
    const after = await again(woods, tab)
    expect(after.sent.map(({ changes }) => changes)).toEqual([
      { plot_of: { id: 'c1' }, height: 12, ...keeper('h1') },
    ])
  })
})

it.each(['saved', 'still open'])(
  'is asked anew after this person has changed the drawing itself, the row before being %s',
  async (how) => {
    const added = giving()
    const opened = await openGiving({ added })
    // any record they can write into will do
    const { id, version, key, values: was } = opened.rowAtServer(3)
    const has = (tall: number): void => {
      added.set('plot_of', [{ id, label: 'C-1', gives: { tall } }])
    }
    has(12)
    const woods = await first('C-1', Promise.resolve(opened))
    if (how === 'saved') await away()
    const view = { id: 'groves', type: 'grove', columns: ['height'], spots: [{ field: 'height' }] }
    const row = { id, version, key, closed: [], values: was }
    act(() => {
      woods.writes.store.write(
        { view, record: id, spot: { field: 'height' }, row },
        { text: '50', value: 50 },
      )
    })
    await settle()
    expect(woods.sent).toHaveLength(1)
    has(50)
    add()
    await settle()
    expect(woods.asked.lists).toEqual([{ field: 'plot_of', for: 'write', ids: [id] }])
    expect(says(1, 'Boy')).toBe('50 m')
    click(at(1, 'Ağaç no'))
    press('Enter')
    press('Enter')
    press('Escape')
    await settle()
    expect(says(2, 'Boy')).toBe('50 m')
    expect(woods.asked.lists).toHaveLength(1)
  },
)

it('is nothing in a table whose definition does not say so: as it was', async () => {
  const woods = await first('C-1', openGiving({ view: BEFORE }))
  expect(shown()).toEqual(['C-1', '', ''])
  await put(0, 'Boy', '7')
  await next()
  expect(shown(1)).toEqual(['C-1', '7 m', ''])
  expect(woods.asked.lists).toEqual([])
  expect(button('Yeni Ağaç')).toBeDefined()
  expect(query('.grid')).toBeDefined()
})

describe('an option that is turned off (decision 179)', () => {
  /** Pine can be chosen no more, and a drawing gives the kind of tree. */
  const TURNED_OFF: GridView = {
    ...GIVING,
    lists: {
      ...GIVING.lists,
      species: (GIVING.lists['species'] ?? []).map((one) => ({
        ...one,
        active: one.id !== 'pine',
      })),
    },
    create: {
      ...{ label: {}, preset: [], next: 'tree_no' },
      carry: [
        { path: 'plot_of', with: ['species'], gives: [{ path: 'species', from: 'kind' }] },
        { path: 'height' },
      ],
    },
  }
  const added = new Map([
    ...giving(),
    [
      'plot_of',
      [
        { id: 'c1', label: 'C-1', gives: { kind: 'oak' } },
        { id: 'c2', label: 'C-2', gives: { kind: 'pine' } },
      ],
    ],
  ])

  it('is not given by a drawing: the cell stays empty, and the row is saved without it', async () => {
    const woods = await first('C-2', openGiving({ view: TURNED_OFF, added }))
    expect(says(0, 'Tür')).toBe('')
    await away()
    expect(values(woods)).toEqual([{ tree_no: 'T-1', plot_of: { id: 'c2' } }])
  })

  it('takes nothing away that was typed there before the drawing', async () => {
    const woods = await openGiving({ view: TURNED_OFF, added })
    add()
    typeInto('T-1')
    press('Tab')
    await put(0, 'Tür', 'Meşe')
    await put(0, 'Bölge', 'C-2')
    expect(says(0, 'Tür')).toBe('Meşe')
    await away()
    expect(values(woods)).toEqual([{ tree_no: 'T-1', plot_of: { id: 'c2' }, species: 'oak' }])
  })

  it('is not given either when the page was loaded again meanwhile', async () => {
    const tab = { tab: { storage: createStorage(), locks: createLocks() } }
    const never = (): Promise<void> => new Promise(() => undefined)
    const woods = await first(
      'C-2',
      openGiving({ ...tab, view: TURNED_OFF, added, beforeNames: never }),
    )
    window.dispatchEvent(new Event('pagehide'))
    woods.stores.stop()
    tab.tab.locks.releaseAll()
    const after = await openGiving({ ...tab, view: TURNED_OFF, added })
    await settle()
    expect(values(after)).toEqual([{ tree_no: 'T-1', plot_of: { id: 'c2' } }])
  })

  it('nor is another left there that the row before had been given by hand', async () => {
    await first('C-2', openGiving({ view: TURNED_OFF, added }))
    await put(0, 'Tür', 'Meşe')
    await next()
    expect([says(0, 'Tür'), says(1, 'Tür')]).toEqual(['Meşe', ''])
  })

  it('does not come along from the row before, and one that is on does', async () => {
    const carry = [{ path: 'species' }, { path: 'height' }]
    const view = { ...TURNED_OFF, create: { ...TURNED_OFF.create, label: {}, preset: [], carry } }
    // The last row of the list was a pine.
    const woods = await openGiving({ view, values: () => ({ species: 'pine', height: 3 }) })
    add()
    expect([says(-1, 'Tür'), says(0, 'Tür')]).toEqual(['Çam', ''])
    typeInto('T-1')
    press('Tab')
    await put(0, 'Tür', 'Meşe')
    add()
    expect(says(1, 'Tür')).toBe('Meşe')
    expect(woods.sent.length).toBeLessThan(2)
  })
})
