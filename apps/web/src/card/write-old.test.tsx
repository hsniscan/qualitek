import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PastChange, PastField } from '../api/records-client.ts'
import { change, field, operation, page, uuid } from '../grid/history/test-history.ts'
import type { AskHistory, HistoryAnswer } from '../grid/row-history.ts'
import {
  all,
  cellAt,
  click,
  hand,
  press,
  query,
  scrollBy,
  setupGrid,
} from '../grid/test-support.tsx'
import { GROUPS, guardAt, openGroups } from '../grid/write/test-groups.tsx'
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
} from '../grid/write/test-table.tsx'
import { installDialogDouble } from '../test/dialog-double.ts'
import { onScreen } from '../test/screen.ts'
import { card, cardBeside, closes, pressHistory } from './test-beside.tsx'

// "Write the old value" in the history of a row, on its card (decision 0029, section 5): where the button stands, and that what it
// writes is written like anything that was typed.

setupGrid()
installDialogDouble()

const HEIGHT = field('height', 'Boy', { type: 'number', unit: 'm' })
const PLANTED = field('planted', 'Dikim tarihi', { type: 'date' })
const NOTE = field('note', 'Açıklama')
const NUMBER = field('tree_no', 'Ağaç no')
const SPECIES = field('species', 'Tür', { type: 'choice', list: 'species' })
const { lists } = WOODS

/** Each change by itself, the newest first. */
const history = (fields: PastField[], ...changes: PastChange[]): HistoryAnswer => ({
  kind: 'page',
  page: page(
    changes.map((one, i) => operation(changes.length - i, [one])),
    { fields, lists: lists as never },
  ),
})
let answer: HistoryAnswer
let asked = 0
/** Another answer than `answer` for the next question; one that never comes is a promise. */
let next: (HistoryAnswer | Promise<HistoryAnswer>)[] = []
const ask: AskHistory = () => {
  asked += 1
  return Promise.resolve(next.shift() ?? answer)
}
beforeEach(() => {
  asked = 0
  next = []
  // 4 → 3, and before that 9 → 4
  answer = history([HEIGHT], change('height', 4, 3), change('height', 9, 4))
})
const BESIDE = cardBeside({ ask })
const open = (options: WoodsOptions = {}): Promise<Woods> => openWoods({ ...options, ...BESIDE })

const at = (row: number, name: string): HTMLElement => cellAt(row, placeOf(name))
const says = (row: number, name: string): string => at(row, name).textContent.trim()
const openHistory = async (row = 2, name = 'Boy'): Promise<void> => {
  click(at(row, name))
  await pressHistory()
}
const buttons = (): readonly HTMLElement[] => [
  ...(card()?.querySelectorAll<HTMLElement>('.history-write') ?? []),
]
const names = (): readonly (string | null)[] =>
  buttons().map((one) => one.ariaLabel?.replace('Eski değeri yaz: ', '') ?? null)
const pressOld = async (name: string): Promise<void> => {
  const found = buttons().find((one) => one.ariaLabel === `Eski değeri yaz: ${name}`)
  if (found === undefined) throw new Error(`no ${name} among ${names().join('; ')}`)
  click(found)
  await settle()
}
const changes = ({ sent }: Woods): readonly unknown[] => sent.map((one) => one.changes)
const lines = (): readonly HTMLElement[] => {
  const button = document.querySelector<HTMLElement>('.write-problems')
  if (button?.getAttribute('aria-expanded') === 'false') click(button)
  return all('.problem-line')
}

describe('the button', () => {
  it('stands beside each old value that is another than the one there now', async () => {
    answer = history(
      [HEIGHT, NOTE],
      change('height', 4, 3),
      change('height', 3, 4),
      change('note', null, 'x'),
      change('height', 9, 3),
    )
    await open({ values: () => ({ height: 3, note: 'x' }) })
    await openHistory()
    expect(names()).toEqual(['Boy, 4 m', 'Açıklama, boş', 'Boy, 9 m'])
    expect(buttons()[0]?.textContent).toBe('Eski değeri yaz')
  })

  it.each<[string, PastField, PastChange]>([
    ['the number of the record', NUMBER, change('tree_no', 'A9', 'A2')],
    ['a field that is no column here', field('crown', 'Taç'), change('crown', 'x', 'y')],
    ['a column nobody writes in', field('water.share', 'Sulama'), change('water.share', 1, 2)],
    ['what is not said', NOTE, change('note', { unshown: true }, null)],
    ['an option that is in no list any more', SPECIES, change('species', 'elm', null)],
  ])('is not there for %s', async (_name, one, past) => {
    answer = history([one, HEIGHT], past, change('height', 4, 3))
    await open()
    await openHistory()
    expect(names()).toEqual(['Boy, 4 m'])
  })

  it('is not there where this person does not write, in this row or at all', async () => {
    await open({ writable: () => ['note'] })
    await openHistory()
    expect(card()?.querySelectorAll('.history-line')).toHaveLength(2)
    expect(names()).toEqual([])
    await open({ panel: { writes: undefined } })
    await openHistory()
    expect(names()).toEqual([])
  })

  it('is not there beside what the record was opened with', async () => {
    const opened = operation(1, [change('@created', null, true), change('height', null, 9)], {
      opened: true,
    })
    answer = {
      kind: 'page',
      page: page([operation(2, [change('height', 9, 3)]), opened], { fields: [HEIGHT] }),
    }
    await open()
    await openHistory()
    const show = [...(card()?.querySelectorAll('button') ?? [])].find(
      (one) => one.textContent === 'Göster',
    )
    click(show ?? document.body)
    expect(names()).toEqual(['Boy, 9 m'])
  })

  it('is not there beside an operation of which half is still on the next page', async () => {
    const half = page([operation(1, [change('height', null, 3)])], {
      ...{ fields: [HEIGHT], next: uuid(5) },
    })
    answer = { kind: 'page', page: half }
    await open()
    await openHistory()
    expect(names()).toEqual([])
  })
})

describe('pressed', () => {
  it('it writes like any typing: the card stays, they are in the cell, and Ctrl+Z takes it back', async () => {
    const woods = await open()
    await openHistory(2, 'Açıklama')
    await pressOld('Boy, 9 m')
    expect(card()).not.toBeNull()
    expect(standsAt()).toBe('A2 · Boy')
    expect(box()).toBeNull()
    expect(woods.sent.map(({ record, version, changes: own }) => [record, version, own])).toEqual([
      ['tree-2', 1, { height: 9 }],
    ])
    expect(says(2, 'Boy')).toBe('9 m')
    press('z', { ctrlKey: true })
    await settle()
    expect(says(2, 'Boy')).toBe('3 m')
    expect(query('.undo-done').textContent).toBe('Geri alındı. 2, Boy: 9 m → 3 m')
    // and what they type goes there
    press('5')
    press('Enter')
    await settle()
    expect(changes(woods).at(-1)).toEqual({ height: 5 })
  })

  it('an old value that was empty empties the cell', async () => {
    answer = history([HEIGHT], change('height', null, 3))
    const woods = await open()
    await openHistory()
    await pressOld('Boy, boş')
    expect(changes(woods)).toEqual([{ height: null }])
    expect(says(2, 'Boy')).toBe('')
  })

  it('where a cell may not be empty there is no button for that', async () => {
    const columns = WOODS.columns.map((one) =>
      one.path === 'height' && one.write !== undefined
        ? { ...one, write: { ...one.write, required: true } }
        : one,
    )
    answer = history([HEIGHT], change('height', 9, 3), change('height', null, 9))
    await open({ view: { ...WOODS, columns } })
    await openHistory()
    expect(names()).toEqual(['Boy, 9 m'])
  })

  it('a day, an option and a long text are written as they were', async () => {
    answer = history(
      [PLANTED, SPECIES, NOTE],
      change('planted', '2026-12-03', '2026-12-04'),
      change('species', 'pine', 'oak'),
      change('note', 'bir\n1,5', null),
    )
    const woods = await open({ values: () => ({ planted: '2026-12-04', species: 'oak' }) })
    for (const name of ['Dikim tarihi, 03.12.2026', 'Tür, Çam', 'Açıklama, bir\n1,5']) {
      await openHistory()
      await pressOld(name)
    }
    expect(changes(woods)).toEqual([
      { planted: '2026-12-03' },
      { species: 'pine' },
      { note: 'bir\n1,5' },
    ])
  })

  it('a day that is still to come is warned of, as when it is typed', async () => {
    answer = history([PLANTED], change('planted', '2027-01-05', '2026-12-04'))
    await open({ values: () => ({ planted: '2026-12-04' }) })
    await openHistory()
    await pressOld('Dikim tarihi, 05.01.2027')
    expect(at(2, 'Dikim tarihi').className).toContain('is-warned')
  })

  it('refused, it is said and listed like any other', async () => {
    const woods = await open({
      refuses: () => ({ recordRefusal: { fields: [{ path: 'height', code: 'too_large' }] } }),
    })
    await openHistory()
    await pressOld('Boy, 9 m')
    expect(woods.sent).toHaveLength(1)
    expect(lines()).toHaveLength(1)
    expect(at(2, 'Boy').textContent).toContain('9')
  })

  it('into a column that is folded away: it is opened, and they are in it', async () => {
    const columns = WOODS.columns.map((one) =>
      one.path === 'water.day'
        ? { ...one, write: { field: 'care.day', item: 'water', required: false } }
        : one,
    )
    answer = history(
      [field('care.day', 'Sulama, Tarih', { type: 'date', item: 'water' })],
      change('care.day', '2026-12-03', null, { item: 'water' }),
    )
    const woods = await open({ view: { ...WOODS, columns } })
    expect(() => placeOf('Sulama, Tarih')).toThrow()
    await openHistory()
    await pressOld('Sulama, Tarih, 03.12.2026')
    expect(changes(woods)).toEqual([{ care: { water: { day: '2026-12-03' } } }])
    expect(standsAt()).toBe('A2 · Sulama, Tarih')
    expect(says(2, 'Sulama, Tarih')).toBe('03.12.2026')
  })

  it('they are led there too when they have looked so far away that its page was let go of', async () => {
    // Of few columns: more pages are drawn than are kept.
    const few = new Set(['tree_no', 'height', 'note'])
    const columns = WOODS.columns.filter(({ path }) => few.has(path))
    const woods = await open({ total: 20_000, view: { ...WOODS, columns } })
    click(at(2, 'Açıklama'))
    for (let i = 1; i <= 30; i += 1) {
      scrollBy({ top: i * 5_600 })
      await woods.answerRows()
    }
    await pressHistory()
    await pressOld('Boy, 9 m')
    expect(woods.sent.map(({ record }) => record)).toEqual(['tree-2'])
    const column = document.activeElement?.getAttribute('data-column')
    expect(document.activeElement?.closest('[data-row]')?.getAttribute('data-row')).toBe('2')
    expect(Number(column)).toBe(placeOf('Boy'))
    // Typed on, it is for the same record.
    press('7')
    press('Enter')
    await settle()
    expect(woods.sent.map(({ record }) => record)).toEqual(['tree-2', 'tree-2'])
  }, 20_000)

  it('of a row that has left the list there is none: the table does not write there any more', async () => {
    const woods = await open()
    await openHistory()
    await woods.list(500, (row) => row + 10)
    await settle()
    expect(card()?.querySelectorAll('.history-line')).toHaveLength(2)
    expect(names()).toEqual([])
  })

  it('over the whole screen the card goes, and they are in the cell', async () => {
    onScreen(1_100)
    const woods = await open()
    await openHistory(2, 'Açıklama')
    expect(card()?.nodeName).toBe('DIALOG')
    await closes(() => {
      click(buttons()[1] ?? document.body)
    })
    expect(card()).toBeNull()
    expect(standsAt()).toBe('A2 · Boy')
    expect(changes(woods)).toEqual([{ height: 9 }])
    press('5')
    press('Enter')
    await settle()
    expect(changes(woods)).toEqual([{ height: 9 }, { height: 5 }])
  })
})

describe('somebody else', () => {
  it('has changed the cell since it was read here: they are asked', async () => {
    const woods = await open()
    await openHistory()
    woods.byOther(2, { height: 6 })
    await pressOld('Boy, 9 m')
    expect(lines()[0]?.textContent).toContain('Siz yazarken bir başkası burayı 6 m yaptı.')
    expect(woods.rowAtServer(2).values['height']).toBe(6)
  })

  it('has changed it before the card was opened, which tells of it: that is what is written over', async () => {
    const woods = await open()
    woods.byOther(2, { height: 6 })
    answer = history([HEIGHT], change('height', 3, 6), change('height', 9, 3))
    await openHistory()
    // the row on screen is older: 3 is not there any more, and can be written again
    expect(names()).toEqual(['Boy, 3 m', 'Boy, 9 m'])
    await pressOld('Boy, 9 m')
    expect(lines()).toEqual([])
    expect(woods.rowAtServer(2).values['height']).toBe(9)
  })

  it.each(['Boy, 3 m', 'Boy, 9 m'])(
    'and once more after it was opened: %s is asked about, with what is there now',
    async (name) => {
      const woods = await open()
      woods.byOther(2, { height: 6 })
      answer = history([HEIGHT], change('height', 3, 6), change('height', 9, 3))
      await openHistory()
      woods.byOther(2, { height: 7 })
      await pressOld(name)
      expect(lines()[0]?.textContent).toContain('Siz yazarken bir başkası burayı 7 m yaptı.')
      expect(woods.rowAtServer(2).values['height']).toBe(7)
    },
  )

  it('has changed it, and the rows are read again beside the card: so is the history', async () => {
    const woods = await open()
    await openHistory()
    expect(asked).toBe(1)
    woods.byOther(2, { height: 9 })
    let give: (one: HistoryAnswer) => void = () => undefined
    next = [
      new Promise((resolve) => {
        give = resolve
      }),
    ]
    await woods.renew()
    await settle()
    expect(asked).toBe(2)
    // until it is there nothing is written over what nobody has read
    for (const one of buttons()) {
      expect(one.getAttribute('aria-disabled')).toBe('true')
      click(one)
    }
    await settle()
    expect(woods.sent).toEqual([])
    expect(card()).not.toBeNull()
    give(history([HEIGHT], change('height', 3, 9), change('height', 4, 3)))
    await settle()
    expect(names()).toEqual(['Boy, 3 m', 'Boy, 4 m'])
    await pressOld('Boy, 4 m')
    expect(woods.rowAtServer(2).values['height']).toBe(4)
  })

  it('has changed it while another cell of the row waits: older pages do not make the history a new one', async () => {
    const [first, older] = [change('height', 4, 3), change('height', 9, 4)]
    const pageOf = (n: number, one: PastChange, more: object): HistoryAnswer => ({
      kind: 'page',
      page: page([operation(n, [one])], { fields: [HEIGHT], ...more }),
    })
    answer = pageOf(2, first, { next: uuid(5) })
    const woods = await open()
    woods.answer = { code: 'network_error' }
    click(at(2, 'Açıklama'))
    press('x')
    await pressHistory()
    woods.byOther(2, { height: 6 })
    await woods.renew()
    answer = pageOf(1, older, {})
    const more = [...(card()?.querySelectorAll('button') ?? [])].find(
      (one) => one.textContent === 'Daha eskiler',
    )
    click(more ?? document.body)
    await settle()
    expect(names()).toEqual(['Boy, 4 m', 'Boy, 9 m'])
    expect(buttons().map((one) => one.getAttribute('aria-disabled'))).toEqual(['true', 'true'])
  })
})

describe('an undoing of the cell', () => {
  it('that is on its way: there is no button until its answer is there', async () => {
    answer = history([HEIGHT, NOTE], change('height', 9, 3), change('note', 'eski', null))
    const woods = await open()
    click(at(2, 'Boy'))
    press('4')
    press('Enter')
    await settle()
    woods.answer = 'hold'
    press('z', { ctrlKey: true })
    await settle()
    expect(woods.undone).toHaveLength(1)
    await openHistory()
    expect(names()).toEqual(['Açıklama, eski'])
    expect(card()?.textContent).not.toContain('Bu hücrede kaydedilmemiş yazınız var')
  })
})

describe('pressed twice', () => {
  const covers = (): readonly Element[] => [...document.querySelectorAll('.history-cover')]

  it('the second press meets nothing where the button was, and only for a moment', async () => {
    const woods = await open()
    await openHistory()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      hand('click', buttons()[1] ?? document.body)
      expect(covers()).toHaveLength(1)
      expect(standsAt()).toBe('A2 · Boy')
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      expect(covers()[0]?.dispatchEvent(down)).toBe(false)
      act(() => {
        vi.advanceTimersByTime(499)
      })
      expect(covers()).toHaveLength(1)
      act(() => {
        vi.advanceTimersByTime(1)
      })
      expect(covers()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
    await settle()
    expect(changes(woods)).toEqual([{ height: 9 }])
  })

  it('with a key there is no such place: nothing lies under that', async () => {
    await open()
    await openHistory()
    await pressOld('Boy, 9 m')
    expect(covers()).toEqual([])
  })
})

describe('what was typed in the cell and is not saved', () => {
  it('is not written over by a press that comes before the button is gone', async () => {
    const woods = await open()
    const past = { field: 'height', old: 9, now: 3 }
    expect(woods.writes.restorable(woods.rowAtServer(2), past)).toBe('open')
    click(at(2, 'Boy'))
    press('x')
    press('Enter')
    await settle()
    expect(woods.writes.restore(woods.rowAtServer(2), past)).toBeNull()
    await settle()
    expect(woods.sent).toEqual([])
    expect(woods.writes.seen().problems.map(({ cells }) => cells[0]?.text)).toEqual(['x'])
  })

  it('is not written over: it says so instead of the button', async () => {
    const woods = await open()
    click(at(2, 'Boy'))
    press('x')
    await pressHistory()
    expect(names()).toEqual([])
    expect(card()?.textContent).toContain('Bu hücrede kaydedilmemiş yazınız var')
    expect(woods.writes.seen().problems).toHaveLength(1)
  })

  it('also when it only waits for the connection; the other cells of the row are written', async () => {
    answer = history([HEIGHT, NOTE], change('height', 4, 3), change('note', 'eski', null))
    const woods = await open()
    woods.answer = { code: 'network_error' }
    click(at(2, 'Boy'))
    press('8')
    await pressHistory()
    expect(names()).toEqual(['Açıklama, eski'])
    await pressOld('Açıklama, eski')
    woods.answer = null
    await act(() => woods.clock.pass(60_000))
    await settle()
    expect(woods.rowAtServer(2).values).toMatchObject({ height: 8, note: 'eski' })
  })

  it('of a moment before: once it is saved the button is there again, over the new value', async () => {
    const woods = await open()
    click(at(2, 'Boy'))
    press('4')
    answer = history([HEIGHT], change('height', 3, 4), change('height', 4, 3))
    await pressHistory()
    expect(names()).toEqual(['Boy, 3 m'])
    await pressOld('Boy, 3 m')
    expect(changes(woods)).toEqual([{ height: 4 }, { height: 3 }])
    expect(lines()).toEqual([])
  })
})

describe('a name', () => {
  const guards = (position: number): PastField =>
    field('guards', `${String(position + 1)}. bekçi`, { type: 'link', position })
  const past = (id: string, key: string, more: object = {}): object => ({
    ...{ id, key, position: 0 },
    ...more,
  })
  const OWNER = field('owner', 'Sahibi', { type: 'party' })
  const openThem = (options: WoodsOptions = {}): ReturnType<typeof openGroups> =>
    openGroups({ ...options, ...BESIDE })

  it('is written by its id: another one may be called the same', async () => {
    answer = history([guards(0)], change('guards', past('g9b', 'K-9'), null, { link: uuid(1) }))
    const woods = await openThem()
    await openHistory(2, '1. bekçi')
    await pressOld('1. bekçi, K-9')
    expect(changes(woods)).toEqual([{ guards: { set: [guardAt(0, 'g9b')] } }])
    expect(woods.asked.names).toEqual([])
    expect(says(2, '1. bekçi')).toBe('K-9')
    expect(says(2, '2. bekçi')).toBe('')
  })

  it.each([1, 2])(
    'is not written over one they may not see, which the history calls nothing: written %s versions later',
    async (times) => {
      answer = history([guards(0)], change('guards', past('g14', 'K-014'), null, { link: uuid(1) }))
      const woods = await openThem()
      const link = { ...past('g14', 'K-014'), link: 'l1', slot: 0 }
      woods.byOther(2, { guards: { items: [link], hasHidden: false, hiddenSlots: [] } })
      await woods.renew()
      const hidden = { guards: { items: [], hasHidden: true, hiddenSlots: [0] } }
      for (let i = 0; i < times; i += 1) woods.byOther(2, hidden)
      await openHistory(2, '1. bekçi')
      await pressOld('1. bekçi, K-014')
      expect(lines()).toHaveLength(1)
      expect(lines()[0]?.textContent).toContain(
        'Siz yazarken bir başkası burayı değiştirdi. Şimdiki değeri görmeye yetkiniz yok.',
      )
      expect(lines()[0]?.textContent).toContain('Olduğu gibi kalsın')
      expect(woods.rowAtServer(2).values).toMatchObject(hidden)
    },
  )

  it('of one that was deleted, of somebody of another company, or of several has no button', async () => {
    const guard = field('user', 'Kişi', { type: 'user' })
    const signs = field('signs', 'Tabelalar', { type: 'link', many: true })
    answer = history(
      [guards(0), guard, signs, OWNER],
      change('guards', past('g14', 'K-014', { deleted: true }), null, { link: uuid(1) }),
      change('signs', past('s1', 'T-1'), null, { link: uuid(2) }),
      change('owner', { other: true }, null),
    )
    await openThem()
    await openHistory(2, '1. bekçi')
    expect(card()?.querySelectorAll('.history-line')).toHaveLength(3)
    expect(names()).toEqual([])
  })

  it('of a company with which others see the record is asked about first', async () => {
    answer = history([OWNER], change('owner', { id: 'o2', name: 'Orman B' }, null))
    const woods = await openThem({ view: GROUPS })
    await openHistory(2, 'Sahibi')
    await pressOld('Sahibi, Orman B')
    expect(changes(woods)).toEqual([])
    expect(lines()[0]?.textContent).toContain('kaydı projedeki bütün taraflar görecek')
  })

  it('that was typed there and not found stays', async () => {
    answer = history([guards(0)], change('guards', past('g14', 'K-014'), null, { link: uuid(1) }))
    const woods = await openThem()
    click(at(2, '1. bekçi'))
    press('Y')
    typeInto('YOK')
    press('Escape')
    press('Y')
    typeInto('YOK')
    press('Enter')
    press('Escape')
    await settle()
    await openHistory(2, '1. bekçi')
    expect(names()).toEqual([])
    expect(card()?.textContent).toContain('Bu hücrede kaydedilmemiş yazınız var')
    expect(woods.writes.seen().problems[0]?.cells[0]?.text).toBe('YOK')
  })
})
