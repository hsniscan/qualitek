import { afterEach, describe, expect, it, vi } from 'vitest'
import { messages, translator } from '../../messages.ts'
import { TREE_COLUMNS, TREES } from '../../test/grid-fixtures.ts'
import {
  all,
  click,
  heading,
  openGrid,
  press,
  query,
  rowAt,
  scrollBy,
  setupGrid,
  text,
  type OpenOptions,
} from '../test-support.tsx'
import type { GridColumn, GridView } from '../types.ts'
import { AS_DEFINED, type Arrangement } from './arrangement.ts'

// "Sütunlar" over a table (decision 0021, section 2), on the made-up trees. That a row that moves keeps
// the focus is seen in a real browser as well (e2e/tests/table-columns.spec.ts).

const tr = messages.tr
const t = translator('tr')
setupGrid()
afterEach(() => {
  vi.unstubAllGlobals()
})

interface Opened {
  /** What the table asked to be kept, the newest last. */
  readonly kept: readonly Arrangement[]
}

async function open(
  arrangement: Partial<Arrangement> = {},
  { panel, ...options }: OpenOptions = {},
): Promise<Opened> {
  const kept: Arrangement[] = []
  const start = { ...AS_DEFINED, ...arrangement }
  const onArrange = (next: Arrangement): void => {
    kept.push(next)
  }
  // Wide enough for every column to be drawn.
  const room = { width: 4_000 }
  await openGrid({ room, ...options, panel: { arrangement: start, onArrange, ...panel } })
  return { kept }
}

const button = (name: string): HTMLButtonElement => {
  const found = all('button').find(
    (one) => (one.getAttribute('aria-label') ?? one.textContent) === name,
  )
  if (found === undefined) throw new Error(`no button "${name}"`)
  return found as HTMLButtonElement
}
const showPanel = (): void => {
  click(button(tr.columns))
}
const up = (name: string): HTMLButtonElement => button(t('columns_up', { name }))
const down = (name: string): HTMLButtonElement => button(t('columns_down', { name }))
const inside = (name: string): HTMLButtonElement => button(t('columns_inside', { name }))
const boxes = (): readonly HTMLInputElement[] =>
  all('.columns-list input') as readonly HTMLInputElement[]
const names = (): readonly (string | null)[] => boxes().map((one) => one.getAttribute('aria-label'))
const box = (name: string): HTMLInputElement => {
  const found = boxes().find((one) => one.getAttribute('aria-label') === name)
  if (found === undefined) throw new Error(`no box "${name}"`)
  return found
}
const headings = (): readonly (string | null)[] =>
  all('[role="columnheader"]').map((one) => one.getAttribute('aria-label'))
const said = (): string => text('.grid-columns [role="status"]')

/** What the panel offers of the trees: a group is one line. */
const OFFERED = [
  ...['Sahibi', 'Tür', 'Boy', 'Dikim tarihi', 'Koru toprağı', 'Açıklama'],
  ...['Budama', 'Sulama', 'Alt', 'Üst', 'Son sütun'],
]

describe('the panel', () => {
  it('offers every column that can be moved, a group as one, and says which stay', async () => {
    await open()
    expect(button(tr.columns).getAttribute('aria-expanded')).toBe('false')
    showPanel()
    expect(query('[role="dialog"]').getAttribute('aria-label')).toBe(tr.columns)
    expect(names()).toEqual(OFFERED)
    expect(boxes().every(({ checked }) => checked)).toBe(true)
    expect(text('.columns-fixed')).toBe('Her zaman solda duranlar: Koru, Sıra, Ağaç no')
    click(inside('Budama'))
    expect(inside('Budama').getAttribute('aria-expanded')).toBe('true')
    // beside their group a short name will do; read out they have the whole one
    expect(names().slice(6, 10)).toEqual([
      'Budama',
      'Budama, Oran',
      'Budama, Tarih',
      'Budama, Sonuç',
    ])
    expect(all('.columns-inside .columns-name').map((one) => one.textContent)).toEqual([
      ...['Oran', 'Tarih', 'Sonuç'],
    ])
  })

  it('is closed with Escape, and the focus is on its button again', async () => {
    await open()
    showPanel()
    expect(document.activeElement).toBe(boxes()[0])
    press('Escape')
    expect(all('[role="dialog"]')).toEqual([])
    expect(document.activeElement).toBe(button(tr.columns))
  })
})

describe('hiding', () => {
  it('takes the column out of the table at once, says how many are hidden and asks to keep it', async () => {
    const { kept } = await open()
    expect(all('.grid-hidden')).toEqual([])
    showPanel()
    click(box('Boy'))
    expect(headings()).not.toContain('Boy')
    expect(headings()).toContain('Tür')
    expect(box('Boy').checked).toBe(false)
    expect(text('.grid-hidden')).toBe('1 sütun gizli')
    expect(kept).toEqual([{ ...AS_DEFINED, hidden: ['height'] }])
    click(box('Boy'))
    expect(headings()).toContain('Boy')
    expect(all('.grid-hidden')).toEqual([])
    expect(kept.at(-1)).toEqual(AS_DEFINED)
  })

  it('a group goes as a whole; one with some of it hidden is neither, and is shown when pressed', async () => {
    const { kept } = await open()
    showPanel()
    click(inside('Alt'))
    click(box('Alt, 2. bakıcı'))
    const some = box('Alt 1 / 2')
    expect([some.checked, some.indeterminate]).toEqual([false, true])
    expect(text('.columns-some')).toBe('1 / 2')
    click(some)
    expect([box('Alt').checked, box('Alt').indeterminate]).toEqual([true, false])
    click(box('Alt'))
    expect(headings().filter((name) => name?.startsWith('Alt'))).toEqual([])
    expect(kept.at(-1)?.hidden).toEqual(['keepers[0].no', 'keepers[1].no'])
    expect(text('.grid-hidden')).toBe('2 sütun gizli')
  })

  it('counts what is missing beside the columns there are, not what a folded group keeps back', async () => {
    await open()
    const there = (): number => Number(/ (\d+) sütun$/.exec(text('.grid-aside'))?.[1])
    const all = there()
    showPanel()
    click(box('Budama'))
    expect(text('.grid-hidden')).toBe('2 sütun gizli')
    expect(there()).toBe(all - 2)
  })

  it('the cell somebody stands on goes to a neighbour, and the table keeps its rows', async () => {
    const { kept } = await open()
    click(heading('Alt, 1. bakıcı'))
    showPanel()
    click(inside('Alt'))
    click(box('Alt, 1. bakıcı'))
    press('Escape')
    expect(kept).toHaveLength(1)
    expect(query('[role="columnheader"][tabindex="0"]').getAttribute('aria-label')).toBe(
      'Alt, 2. bakıcı',
    )
    expect(rowAt(0)?.textContent).toContain('Koru')
  })

  it('of every column the status row says only how many there are: there is no range of none', async () => {
    await open()
    showPanel()
    for (const name of OFFERED) click(box(name))
    expect(query('.grid-aside').textContent).toBe(text('.grid-hidden'))
    expect(all('.grid-step')).toEqual([])
    click(box('Boy'))
    expect(all('.grid-step')).toHaveLength(2)
  })

  it('opens no other column: a folded group with none of its main columns left goes', async () => {
    await open()
    const there = (): number => Number(/ (\d+) sütun$/.exec(text('.grid-aside'))?.[1])
    const before = there()
    showPanel()
    click(inside('Budama'))
    click(box('Budama, Oran'))
    click(box('Budama, Sonuç'))
    expect(headings().filter((name) => name?.startsWith('Budama'))).toEqual([])
    expect(there()).toBe(before - 2)
    expect(text('.grid-hidden')).toBe('2 sütun gizli')
    // still offered, and back as it was
    click(box('Budama 1 / 3'))
    expect(there()).toBe(before)
  })

  it('leaves such a group to be opened by "Sütuna git"', async () => {
    const { kept } = await open({ hidden: ['prune.share', 'prune.result'] })
    expect(headings()).not.toContain('Budama, Tarih')
    click(button(tr.grid_jump))
    const option = all('[role="option"]').find((one) =>
      one.textContent.includes(tr.grid_jump_folded),
    )
    if (option === undefined) throw new Error('not offered')
    click(option)
    expect(headings()).toContain('Budama, Tarih')
    expect(kept.at(-1)?.open).toEqual(['care.prune'])
  })

  it('draws what such a group keeps back where nothing else would be left', async () => {
    const columns = TREE_COLUMNS.filter(({ top }) => top?.id === 'care.prune')
    await open({ hidden: ['prune.share', 'prune.result'] }, { view: { ...TREES, columns } })
    expect(headings()).toEqual(['Budama, Tarih'])
  })

  it('a hidden column is not offered by "Sütuna git", which leads to what is seen', async () => {
    await open({ hidden: ['height'] })
    click(button(tr.grid_jump))
    const offered = all('[role="option"]').map((one) => one.textContent)
    expect(offered).toContain('Tür')
    expect(offered).not.toContain('Boy')
  })
})

describe('moving', () => {
  it('goes one place at a time, says where the column is now and leaves the focus on the button', async () => {
    const { kept } = await open()
    showPanel()
    expect(up('Sahibi').getAttribute('aria-disabled')).toBe('true')
    expect(down('Son sütun').getAttribute('aria-disabled')).toBe('true')
    click(up('Sahibi'))
    expect(kept).toEqual([])

    up('Tür').focus()
    click(up('Tür'))
    expect(names().slice(0, 3)).toEqual(['Tür', 'Sahibi', 'Boy'])
    expect(headings().slice(0, 5)).toEqual(['Koru', 'Sıra', 'Ağaç no', 'Tür', 'Sahibi'])
    expect(document.activeElement).toBe(up('Tür'))
    expect(said()).toBe('Tür: 11 içinde 1. sırada')
    expect(kept.at(-1)?.order.slice(0, 2)).toEqual(['species', 'owner'])
  })

  it('a group goes in one piece, and its columns only inside it', async () => {
    await open()
    showPanel()
    click(up('Budama'))
    expect(names().slice(5, 7)).toEqual(['Budama', 'Açıklama'])
    click(inside('Budama'))
    expect(up('Budama, Oran').getAttribute('aria-disabled')).toBe('true')
    expect(down('Budama, Sonuç').getAttribute('aria-disabled')).toBe('true')
    click(down('Budama, Oran'))
    expect(said()).toBe('Budama, Oran: 3 içinde 2. sırada')
    const group = headings().filter((name) => name?.startsWith('Budama'))
    expect(group).toEqual(['Budama, Oran', 'Budama, Sonuç'])
    click(down('Budama, Oran'))
    expect(headings().filter((name) => name?.startsWith('Budama'))).toEqual([
      ...['Budama, Sonuç', 'Budama, Oran'],
    ])
  })

  it('up and down of the keyboard lead to the same control of the next column', async () => {
    await open()
    showPanel()
    press('ArrowDown')
    expect(document.activeElement).toBe(box('Tür'))
    down('Tür').focus()
    press('ArrowDown')
    expect(document.activeElement).toBe(down('Boy'))
    press('ArrowUp')
    press('ArrowUp')
    press('ArrowUp')
    expect(document.activeElement).toBe(down('Sahibi'))
  })
})

describe('what was kept', () => {
  it('is how the table opens', async () => {
    const { kept } = await open({
      hidden: ['owner', 'gone'],
      order: ['last', ...TREE_COLUMNS.slice(3, -1).map(({ path }) => path)],
      open: ['care.prune'],
    })
    expect(headings().slice(3, 5)).toEqual(['Son sütun', 'Tür'])
    expect(headings()).toContain('Budama, Tarih')
    expect(headings()).not.toContain('Sulama, Tarih')
    expect(text('.grid-hidden')).toBe('1 sütun gizli')
    expect(kept).toEqual([])
  })

  it('a group that is opened or folded over the table is kept too', async () => {
    const { kept } = await open()
    click(heading('Budama, Oran'))
    press(' ')
    expect(kept).toEqual([{ ...AS_DEFINED, open: ['care.prune'] }])
    press(' ')
    expect(kept.at(-1)).toEqual(AS_DEFINED)
  })

  it('goes back to the first arrangement with one button', async () => {
    const { kept } = await open({ hidden: ['height'], open: ['care.prune'], dense: true })
    showPanel()
    click(button(tr.columns_reset))
    expect(kept).toEqual([AS_DEFINED])
    expect(headings()).toContain('Boy')
    expect(headings()).not.toContain('Budama, Tarih')
    expect(query('.grid-scroller').style.getPropertyValue('--grid-row')).toBe('40px')
    expect(said()).toBe(tr.columns_was_reset)
  })

  it('that it was not is said over the table, which stays as it is, and is tried again', async () => {
    const onKeepAgain = vi.fn()
    await open({ hidden: ['height'] }, { panel: { onKeepAgain } })
    expect(text('.columns-unsaved p')).toBe(tr.columns_not_saved)
    expect(query('.columns-unsaved').getAttribute('role')).toBe('alert')
    expect(headings()).not.toContain('Boy')
    click(button(tr.retry))
    expect(onKeepAgain).toHaveBeenCalledOnce()
  })

  it('once it is kept, whoever pressed "Yeniden dene" is on "Sütunlar"', async () => {
    const keep = await openUnsaved()
    button(tr.retry).focus()
    keep()
    expect(all('.columns-unsaved')).toEqual([])
    expect(document.activeElement).toBe(button(tr.columns))
  })
})

/** A table with a change that was not kept; what is given back keeps it. */
async function openUnsaved(): Promise<() => void> {
  let isKept = false
  const panel = {
    get onKeepAgain() {
      return isKept ? null : () => undefined
    },
  }
  const { rows, show } = await openGrid({ panel })
  return () => {
    isKept = true
    show(rows)
  }
}

describe('low rows', () => {
  const rowHeight = (): string => query('.grid-scroller').style.getPropertyValue('--grid-row')
  const dense = (): HTMLInputElement | undefined =>
    all('.columns-dense input')[0] as HTMLInputElement | undefined

  it('are chosen in the panel; the first row in sight stays the first', async () => {
    const { kept } = await open()
    scrollBy({ top: 200 * 40 })
    showPanel()
    const choice = dense()
    if (choice === undefined) throw new Error('not offered')
    click(choice)
    expect(rowHeight()).toBe('32px')
    expect(query('.grid-scroller').scrollTop).toBe(200 * 32)
    expect(kept).toEqual([{ ...AS_DEFINED, dense: true }])
    click(choice)
    expect(query('.grid-scroller').scrollTop).toBe(200 * 40)
  })

  const media = (...matching: readonly string[]): void => {
    vi.stubGlobal('matchMedia', (asked: string) => ({
      matches: matching.includes(asked),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
  }

  it('are not offered under a finger, whatever was chosen elsewhere', async () => {
    media('(pointer: coarse)')
    await open({ dense: true })
    expect(rowHeight()).toBe('44px')
    showPanel()
    expect(dense()).toBeUndefined()
  })

  it('nor where a row has two lines', async () => {
    await open({ dense: true }, { room: { width: 390 } })
    expect(rowHeight()).toBe('56px')
    showPanel()
    expect(dense()).toBeUndefined()
  })

  it('on a small screen the panel takes the whole of it', async () => {
    media('(width < 700px)')
    // jsdom has no dialogs.
    HTMLDialogElement.prototype.showModal = vi.fn()
    HTMLDialogElement.prototype.close = vi.fn()
    const onKeepAgain = vi.fn()
    await open({}, { panel: { onKeepAgain } })
    showPanel()
    const dialog = query('dialog')
    expect(dialog.querySelector('h2')?.textContent).toBe(tr.columns)
    expect(names()).toEqual(OFFERED)
    // the rest of the page is under it: what went wrong is said in here as well
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain(tr.columns_not_saved)
    click(button(tr.columns_done))
    expect(all('dialog')).toEqual([])
  })
})

it('on a small screen, once it is kept, the focus stays in the panel', async () => {
  vi.stubGlobal('matchMedia', (asked: string) => ({
    matches: asked === '(width < 700px)',
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
  // What is in a dialog that is not open takes no focus.
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true
  }
  HTMLDialogElement.prototype.close = vi.fn()
  const keep = await openUnsaved()
  showPanel()
  query('dialog .columns-unsaved button').focus()
  keep()
  expect(all('.columns-unsaved')).toEqual([])
  expect(document.activeElement).toBe(query('dialog .button-primary'))
})

it('a table that keeps nothing at the left cannot lose its last column', async () => {
  const columns: readonly GridColumn[] = TREE_COLUMNS.slice(3, 5)
  const view: GridView = { ...TREES, columns }
  await open({}, { view })
  showPanel()
  expect(all('.columns-fixed')).toEqual([])
  click(box('Sahibi'))
  click(box('Tür'))
  expect(headings()).toEqual(['Tür'])
  expect(box('Tür').checked).toBe(true)
})
