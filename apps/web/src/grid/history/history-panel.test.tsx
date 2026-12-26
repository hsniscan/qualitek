import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import type { AskHistory, HistoryAnswer } from '../row-history.ts'
import { all, cellAt, click, hand, press, query, setupGrid } from '../test-support.tsx'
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
} from '../write/test-table.tsx'
import { change, field, operation, page, uuid } from './test-history.ts'

// The history of the row somebody stands on (decision 0029, section 5): where it is opened, what is read in it, and
// that they come back to the cell they were in, with everything they had typed.

setupGrid()
installDialogDouble()

const HEIGHT = field('height', 'Boy', { type: 'number', unit: 'm' })
const NOTE = field('note', 'Açıklama')
const FIRST = page(
  [
    operation(2, [change('height', 3, 7.5)], { kind: 'revert' }),
    operation(1, [change('@created', null, true), change('height', null, 3)], {
      ...{ opened: true, actor: { other: true }, at: '2026-12-21T08:05:00.000Z' },
    }),
  ],
  { fields: [HEIGHT] },
)

let asked: [record: string, before: string | undefined][] = []
let answers: (HistoryAnswer | Promise<HistoryAnswer>)[] = []
const ask: AskHistory = (record, before) => {
  asked.push([record, before])
  return Promise.resolve(answers.shift() ?? { kind: 'page', page: FIRST })
}
beforeEach(() => {
  asked = []
  answers = []
})

const history = { ask, timeZone: 'Europe/Istanbul' }
const open = async (options: WoodsOptions = {}): Promise<Woods> => {
  const woods = await openWoods({ ...options, panel: { history, ...options.panel } })
  return woods
}
const at = (row: number, name: string): HTMLElement => cellAt(row, placeOf(name))
const arrive = async (): Promise<void> => {
  await act(() => vi.dynamicImportSettled())
  await settle()
}
const opener = (): HTMLElement | undefined =>
  all('.grid-status button').find((one) => one.textContent === 'Geçmiş')
const pressOpener = async (): Promise<void> => {
  const button = opener()
  if (button === undefined) throw new Error('there is no history here')
  // As a mouse does it: the button may be pressed only where the press lets it.
  hand('mousedown', button)
  click(button)
  await arrive()
}
const panel = (): HTMLDialogElement | null => document.querySelector('dialog.is-aside[open]')
const text = (selector: string): string =>
  panel()?.querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim() ?? 'not there'
const button = (name: string): HTMLElement => {
  const found = [...(panel()?.querySelectorAll<HTMLElement>('button') ?? [])].find(
    (one) => (one.getAttribute('aria-label') ?? one.textContent) === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
const blocks = (): readonly string[] =>
  [...(panel()?.querySelectorAll('.history-block') ?? [])].map((one) =>
    one.textContent.replace(/\s+/g, ' ').trim(),
  )

describe('its button', () => {
  it('stands beside what the cell says, where a screen reader finds it', async () => {
    await open()
    expect(opener()).toBeUndefined()
    click(at(2, 'Boy'))
    expect(query('.grid-now').textContent).toBe('Boy: 3 mGeçmişSatır işlemleri')
    expect(opener()?.closest('[aria-hidden="true"]')).toBeNull()
    expect(opener()?.getAttribute('aria-haspopup')).toBe('dialog')
  })

  it('is not there over a heading, nor in a table that tells of no history', async () => {
    await open()
    click(at(0, 'Boy'))
    press('ArrowUp')
    expect(opener()).toBeUndefined()
    await openWoods()
    click(at(2, 'Boy'))
    expect(opener()).toBeUndefined()
  })

  it('is there for whoever only reads', async () => {
    await open({ panel: { history, writes: undefined } })
    click(at(2, 'Boy'))
    await pressOpener()
    expect(asked).toEqual([['tree-2', undefined]])
  })

  it('is not there in a row that is no record yet, and is there once it is saved', async () => {
    const create = { label: { tr: 'Ağaç' }, carry: [], preset: [] }
    await open({ view: { ...WOODS, create }, total: 3 })
    const add = all('.grid-actions button').find((one) => one.textContent === 'Yeni Ağaç')
    click(add ?? document.body)
    typeInto('T-1')
    expect(opener()).toBeUndefined()
    press('Tab')
    press('Escape')
    expect(opener()).toBeUndefined()
    click(at(2, 'Boy'))
    await settle()
    expect(opener()).toBeDefined()
    click(at(3, 'Boy'))
    expect(opener()).toBeDefined()
  })
})

describe('what is read in it', () => {
  it('who, when in the project, and what from what to what; the newest first', async () => {
    await open()
    click(at(2, 'Boy'))
    await pressOpener()
    expect(text('h2')).toBe('2 · Geçmiş')
    expect(text('h2 + p')).toBe('Koru 0')
    expect(blocks()).toEqual([
      'Ada ÖrnekGeri alma25.12.2026 14:32BoyEski değer: 3 m → Yeni değer: 7,5 mEski değeri yaz',
      'Başka firmadan bir kişi21.12.2026 11:05Kaydı açtı, 1 alanı doldurduGöster',
    ])
    click(button('Göster'))
    expect(blocks()[1]).toContain('GizleBoy3 m')
    // nothing in it is an id, not even for a screen reader
    expect(panel()?.outerHTML).not.toMatch(/[\da-f]{8}-[\da-f]{4}|tree-2|height|revert/)
  })

  it('what the program filled in by itself says so', async () => {
    const byIt = change('note', null, 'x', { byEngine: true })
    answers = [{ kind: 'page', page: page([operation(1, [byIt])], { fields: [NOTE] }) }]
    await open()
    click(at(2, 'Boy'))
    await pressOpener()
    expect(text('.history-field')).toBe('Açıklama')
    expect(text('.history-value')).toBe('Eski değer: boş → Yeni değer: x kendiliğinden')
  })

  it('the older ones come when they are asked for, and whoever asked stays in the list', async () => {
    const [one, two] = [
      page([operation(2, [change('height', 1, 2)])], { fields: [HEIGHT], next: uuid(5) }),
      page([operation(1, [change('note', null, 'x')])], { fields: [NOTE] }),
    ]
    answers = [
      { kind: 'page', page: one },
      { kind: 'page', page: two },
    ]
    await open()
    click(at(2, 'Boy'))
    await pressOpener()
    button('Daha eskiler').focus()
    click(button('Daha eskiler'))
    // asked once, however often it is pressed
    click(button('Okunuyor…'))
    await settle()
    expect(asked).toEqual([
      ['tree-2', undefined],
      ['tree-2', uuid(5)],
    ])
    expect(blocks()).toHaveLength(2)
    expect(panel()?.textContent).not.toContain('Daha eskiler')
    expect(document.activeElement?.className).toBe('history-list')
  })

  it('that it could not be read is said, and it can be tried again; what was read stays', async () => {
    const first = page([operation(2, [change('height', 1, 2)])], {
      fields: [HEIGHT],
      next: uuid(5),
    })
    answers = [{ kind: 'failed' }, { kind: 'page', page: first }, { kind: 'failed' }]
    await open()
    click(at(2, 'Boy'))
    await pressOpener()
    expect(text('[role="alert"]')).toBe('Geçmiş okunamadı.Yeniden dene')
    click(button('Yeniden dene'))
    await settle()
    expect(blocks()).toHaveLength(1)
    click(button('Daha eskiler'))
    await settle()
    expect(blocks()).toHaveLength(1)
    click(button('Yeniden dene'))
    await settle()
    expect(asked.map(([, before]) => before)).toEqual([undefined, undefined, uuid(5), uuid(5)])
  })

  it('from the top again when the last page has no end any more', async () => {
    const first = page([operation(2, [change('height', 1, 2)])], {
      fields: [HEIGHT],
      next: uuid(5),
    })
    answers = [{ kind: 'page', page: first }, { kind: 'again' }]
    await open()
    click(at(2, 'Boy'))
    await pressOpener()
    click(button('Daha eskiler'))
    await settle()
    expect(asked.map(([, before]) => before)).toEqual([undefined, uuid(5), undefined])
    expect(blocks()).toHaveLength(2)
  })

  it('of a record that is closed to them meanwhile nothing stays that was read before', async () => {
    const first = page([operation(2, [change('height', 1, 2)])], {
      fields: [HEIGHT],
      next: uuid(5),
    })
    answers = [{ kind: 'page', page: first }, { kind: 'gone' }]
    await open()
    click(at(2, 'Boy'))
    await pressOpener()
    expect(blocks()).toHaveLength(1)
    click(button('Daha eskiler'))
    await settle()
    expect(blocks()).toEqual([])
    expect(text('.history')).toBe('Bu kayıt silinmiş ya da artık size açık değil.')
  })

  it('of a record that is closed by now nothing, and the rows are read again', async () => {
    answers = [{ kind: 'gone' }]
    const woods = await open()
    click(at(2, 'Boy'))
    woods.byOther(5, { height: 99 })
    await pressOpener()
    await woods.answerRows()
    expect(text('[role="alert"]')).toBe('Bu kayıt silinmiş ya da artık size açık değil.')
    expect(at(5, 'Boy').textContent).toBe('99 m')
  })

  it('what was typed a moment before is in it as soon as it is saved', async () => {
    const woods = await open()
    woods.answer = { code: 'service_busy' }
    click(at(2, 'Boy'))
    press('8')
    await pressOpener()
    expect(asked).toHaveLength(1)
    expect(woods.sent).toHaveLength(1)
    woods.answer = null
    await act(() => woods.clock.pass(60_000))
    await settle()
    expect(at(2, 'Boy').textContent).toBe('8 m')
    expect(asked).toHaveLength(2)
  })

  describe('while what was typed a moment before is saved', () => {
    const [before, after] = [
      operation(1, [change('height', 1, 3)]),
      operation(2, [change('height', 3, 8)]),
    ]
    const pageOf = (...operations: Parameters<typeof page>[0]): HistoryAnswer => ({
      kind: 'page',
      page: page(operations, { fields: [HEIGHT], next: uuid(5) }),
    })
    const NEW = 'Eski değer: 3 m → Yeni değer: 8 m'
    /** The first page is read before it is saved; `again` is the answer once it is. */
    const save = async (again: HistoryAnswer | Promise<HistoryAnswer>): Promise<void> => {
      answers = [pageOf(before), again, pageOf(after, before)]
      const woods = await open()
      woods.answer = { code: 'service_busy' }
      click(at(2, 'Boy'))
      press('8')
      await pressOpener()
      woods.answer = null
      await act(() => woods.clock.pass(60_000))
      await settle()
      expect(asked).toHaveLength(2)
    }

    it('and could not be read again, it is tried again from the top: the newest stands first', async () => {
      await save({ kind: 'failed' })
      expect(blocks()).toHaveLength(1)
      click(button('Yeniden dene'))
      await settle()
      expect(asked.map(([, from]) => from)).toEqual([undefined, undefined, undefined])
      expect(blocks()).toHaveLength(2)
      expect(blocks()[0]).toContain(NEW)
    })

    it('no older ones are asked for: they would come in the place of what is newest', async () => {
      let give: (answer: HistoryAnswer) => void = () => undefined
      await save(
        new Promise((resolve) => {
          give = resolve
        }),
      )
      // what was read stays meanwhile
      expect(blocks()).toHaveLength(1)
      click(panel()?.querySelector('.history-older') ?? document.body)
      give(pageOf(after, before))
      await settle()
      expect(asked).toHaveLength(2)
      expect(blocks()).toHaveLength(2)
      expect(blocks()[0]).toContain(NEW)
      // and then they are
      click(button('Daha eskiler'))
      await settle()
      expect(asked.at(-1)).toEqual(['tree-2', uuid(5)])
    })
  })
})

describe('when it is closed', () => {
  const ways: readonly (readonly [string, () => void])[] = [
    [
      'with the cross',
      () => {
        click(button('Geçmişi kapat'))
      },
    ],
    [
      'with Escape',
      () => {
        act(() => {
          panel()?.dispatchEvent(new Event('cancel', { cancelable: true }))
        })
      },
    ],
    [
      'with a press beside it',
      () => {
        const beside = panel() ?? document.body
        hand('mousedown', beside)
        click(beside)
      },
    ],
  ]
  it.each(ways)('%s, they are on the cell they were on and type on there', async (_name, close) => {
    const woods = await open()
    click(at(2, 'Boy'))
    await pressOpener()
    expect(panel()?.contains(document.activeElement)).toBe(true)
    close()
    expect(panel()).toBeNull()
    expect(standsAt()).toBe('A2 · Boy')
    press('9')
    expect(box()?.value).toBe('9')
    press('Enter')
    await settle()
    expect(woods.sent.map(({ record, changes }) => [record, changes])).toEqual([
      ['tree-2', { height: 9 }],
    ])
  })

  it('it is not by marking a text in it, even when that ends beside it', async () => {
    await open()
    click(at(2, 'Boy'))
    await pressOpener()
    // Pressed in it and let go of beside it: a browser takes that for a click on what holds both.
    hand('mousedown', panel()?.querySelector('.history-who') ?? document.body)
    click(panel() ?? document.body)
    expect(panel()).not.toBeNull()
  })

  it('what stood in an open cell was written, and they are on that cell', async () => {
    const woods = await open()
    click(at(2, 'Boy'))
    press('8')
    await pressOpener()
    expect(box()).toBeNull()
    click(button('Geçmişi kapat'))
    expect(standsAt()).toBe('A2 · Boy')
    expect(woods.sent.map(({ changes }) => changes)).toEqual([{ height: 8 }])
  })

  it('what could not be read in an open cell is still there', async () => {
    const woods = await open()
    click(at(2, 'Boy'))
    press('x')
    await pressOpener()
    click(button('Geçmişi kapat'))
    expect(at(2, 'Boy').textContent).toContain('x')
    expect(standsAt()).toBe('A2 · Boy')
    expect(woods.sent).toEqual([])
    press('F2')
    expect(box()?.value).toBe('x')
  })

  it('a row that has left the list meanwhile is not taken for the one that came in its place', async () => {
    const woods = await open()
    click(at(2, 'Boy'))
    await pressOpener()
    await woods.list(500, (row) => row + 10)
    click(button('Geçmişi kapat'))
    expect(document.activeElement).toBe(query('[role="grid"]'))
    press('9')
    expect(box()).toBeNull()
    await settle()
    expect(woods.sent).toEqual([])
  })

  it('one that is still on its way does not come over what is typed meanwhile', async () => {
    const woods = await open()
    click(at(2, 'Boy'))
    click(opener() ?? document.body)
    press('1')
    await arrive()
    expect(panel()).toBeNull()
    typeInto('12')
    press('Enter')
    await settle()
    expect(woods.sent.map(({ changes }) => changes)).toEqual([{ height: 12 }])
    expect(asked).toEqual([])
  })

  it('nor does it take an open cell from whoever types on in it meanwhile', async () => {
    const woods = await open()
    click(at(2, 'Boy'))
    press('8')
    const typed = box()
    hand('mousedown', opener() ?? document.body)
    click(opener() ?? document.body)
    expect(box()).toBe(typed)
    expect(document.activeElement).toBe(typed)
    press('1')
    typeInto('81')
    await arrive()
    expect(panel()).toBeNull()
    expect(box()?.value).toBe('81')
    press('Enter')
    await settle()
    expect(woods.sent.map(({ changes }) => changes)).toEqual([{ height: 81 }])
  })

  it('an answer that comes later opens nothing, and nothing of it is kept', async () => {
    let give: (answer: HistoryAnswer) => void = () => undefined
    const slow: AskHistory = () =>
      new Promise((resolve) => {
        give = resolve
      })
    await open({ panel: { history: { ask: slow, timeZone: 'UTC' } } })
    click(at(2, 'Boy'))
    await pressOpener()
    expect(text('[role="status"]')).toBe('Geçmiş okunuyor…')
    click(button('Geçmişi kapat'))
    give({ kind: 'gone' })
    await settle()
    expect(panel()).toBeNull()
    expect(document.body.textContent).not.toContain('silinmiş')
  })
})

describe('on a phone', () => {
  const sheet = (): HTMLElement | null => document.querySelector('dialog.edit-sheet')
  const inSheet = (): HTMLElement | undefined =>
    [...(sheet()?.querySelectorAll<HTMLElement>('button') ?? [])].find(
      (one) => one.textContent === 'Geçmiş',
    )
  const tap = (element: Element): void => {
    hand('pointerdown', element, { by: 'touch' })
    click(element)
  }
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (query_: string) =>
      Object.assign(new EventTarget(), { matches: query_ === '(pointer: coarse)' }),
    )
  })

  it('it is opened from the sheet of a cell: what was typed there is written', async () => {
    const woods = await open()
    tap(at(2, 'Boy'))
    await arrive()
    tap(at(2, 'Boy'))
    typeInto('8')
    click(inSheet() ?? document.body)
    await arrive()
    expect(sheet()).toBeNull()
    expect(text('h2')).toBe('2 · Geçmiş')
    expect(woods.sent.map(({ changes }) => changes)).toEqual([{ height: 8 }])
    click(button('Geçmişi kapat'))
    expect(standsAt()).toBe('A2 · Boy')
  })

  it('closed again the focus stays in the table when the list changes: a key there is still answered', async () => {
    const woods = await open()
    tap(at(2, 'Boy'))
    await arrive()
    tap(at(2, 'Boy'))
    // It takes no press before that (use-quiet.ts).
    await vi.waitFor(() => {
      expect(inSheet()?.getAttribute('aria-disabled')).toBeNull()
    })
    click(inSheet() ?? document.body)
    await arrive()
    click(button('Geçmişi kapat'))
    expect(standsAt()).toBe('A2 · Boy')
    await woods.list(500, (row) => row + 10)
    expect(document.activeElement).toBe(query('[role="grid"]'))
    press('9')
    expect(query('.grid-lost').textContent).toContain('Hiçbir hücrede değilsiniz.')
  })

  it('a sheet in a table that tells of no history has no such button', async () => {
    await openWoods()
    tap(at(2, 'Boy'))
    tap(at(2, 'Boy'))
    expect(sheet()).not.toBeNull()
    expect(inSheet()).toBeUndefined()
  })
})
