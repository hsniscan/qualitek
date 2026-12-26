import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { all, press, query, resizeGrid, setupGrid, text } from '../test-support.tsx'
import { failure } from './test-writes.ts'
import { TOTAL } from './test-new-rows.ts'
import {
  add,
  BACK,
  BACK_WAYS,
  clockOfPage,
  field,
  fill,
  fillFirst,
  isBoxOpen,
  isMarked,
  LATER_MS,
  looksLike,
  names,
  notes,
  numberCell,
  onPage,
  openField,
  openPhone,
  page,
  question,
  says,
  sheet,
  tap,
  tapTwice,
  touch,
  values,
  window_,
} from './test-page.ts'
import { PLANTING } from './test-groups.tsx'
import { openingView } from './test-opening.tsx'
import { box, settle, typeInto } from './test-table.tsx'
import { createLocks, createStorage } from './test-writes.ts'

// A new row on a phone (decision 0024, section 10.7): a page over the table, with the row of the queue on it.

setupGrid()
installDialogDouble()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  clockOfPage.begin((now) => vi.spyOn(performance, 'now').mockImplementation(now))
})
afterEach(() => {
  vi.useRealTimers()
})

const W07 = {
  ...{ tree_no: 'W07', species: 'oak', plot_of: { id: 'b1' } },
} as const
/** The number first, then the others as they stand in the table. */
const ORDER = ['Ağaç no', 'Bölge', 'Parsel', 'Tür', 'Boy', 'Sahibi']
const under = (): readonly string[] =>
  all('.grid-row.is-new').map((row) => row.querySelector('.grid-key')?.textContent.trim() ?? '')

describe('the page of a new row', () => {
  it('shows the number, what is required and what comes along; all others are folded', async () => {
    await openPhone()
    add()
    expect(onPage().querySelector('h2')?.textContent).toBe('Yeni Ağaç')
    expect(names()).toEqual(ORDER)
    expect(isMarked('Ağaç no')).toBe(true)
    expect(isBoxOpen()).toBe(false)
    tap(onPage(), 'Öteki alanlar')
    expect(names()).toContain('1. bekçi')
    expect(names().slice(0, 6)).toEqual(ORDER)
  })

  it('is the way on a narrow screen only: with room for it the row is typed in the table', async () => {
    await openPhone()
    resizeGrid({ width: 4_000 })
    add()
    expect(page()).toBeNull()
    expect(isBoxOpen()).toBe(true)
  })

  it('opens the sheet of the table for a field, and says whose it is', async () => {
    await openPhone()
    add()
    openField('Bölge')
    expect(sheet()?.querySelector('h2')?.textContent).toBe('Bölge')
    typeInto('B-1')
    tap(sheet(), 'Tamam')
    await settle()
    expect(says('Bölge')).toBe('B-1')
    fill('Ağaç no', 'W07')
    openField('Tür')
    expect(sheet()?.querySelector('.muted')?.textContent).toBe('Yeni Ağaç, W07')
  })

  it('goes from field to field in the order of the page, and Enter goes on as well', async () => {
    await openPhone()
    add()
    openField('Ağaç no')
    typeInto('W07')
    tap(sheet(), 'Sonraki alan')
    expect(sheet()?.querySelector('h2')?.textContent).toBe('Bölge')
    tap(sheet(), 'Önceki alan')
    expect(box()?.value).toBe('W07')
    press('Enter')
    expect(sheet()?.querySelector('h2')?.textContent).toBe('Bölge')
    // Behind the last one that is seen there is none.
    tap(sheet(), 'Tamam')
    openField('Sahibi')
    tap(sheet(), 'Sonraki alan')
    expect(sheet()).toBeNull()
    expect(isMarked('Sahibi')).toBe(true)
  })

  it('Enter on the number says nothing of the row: only the buttons do', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    tap(page(), 'Kaydet ve sıradaki')
    openField('Ağaç no')
    press('Enter')
    tap(sheet(), 'Tamam')
    tap(page(), 'Kapat')
    expect(question()).toBeNull()
    await settle()
    expect(woods.opened).toHaveLength(1)
  })

  it('takes a letter of a keyboard into the field it stands on', async () => {
    await openPhone()
    add()
    press('W')
    expect(box()?.value).toBe('W')
    expect(document.activeElement).toBe(box())
  })
})

describe('what came along', () => {
  it('of the filter of the table is seen, though its field is one of the folded', async () => {
    const woods = await openPhone({ given: { note: 'Kuzey yamacı' } })
    add()
    expect(says('Açıklama')).toBe('Kuzey yamacı')
    expect(onPage().textContent).toContain('Eğik yazılanlar hazır geldi')
    fill('Bölge', 'B-1')
    fill('Ağaç no', 'W07')
    await settle()
    tap(page(), 'Kaydet')
    await settle()
    expect(values(woods)).toEqual([{ tree_no: 'W07', plot_of: { id: 'b1' }, note: 'Kuzey yamacı' }])
  })

  it('is of the row they have just seen, also when that is not the last one', async () => {
    const woods = await openPhone()
    add()
    fill('Ağaç no', 'W07')
    tap(page(), 'Kapat')
    tap(question(), 'Tabloda dursun')
    add()
    fill('Ağaç no', 'W50')
    fill('Bölge', 'B-2')
    await settle()
    tap(page(), 'Kaydet')
    await settle()
    touch(numberCell(1).textContent.includes('W07') ? numberCell(1) : numberCell(0))
    expect(says('Ağaç no')).toBe('W07')
    fill('Bölge', 'B-1')
    await settle()
    tap(page(), 'Kaydet ve sıradaki')
    expect([says('Ağaç no'), says('Bölge')]).toEqual(['W08', 'B-1'])
    await settle()
    expect(woods.opened).toHaveLength(2)
  })
})

describe('a question about a field', () => {
  it('keeps the row until it is answered, at the foot of the page', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    fill('Sahibi', 'Orman B')
    await settle()
    tap(page(), 'Kaydet')
    expect(isMarked('Sahibi')).toBe(true)
    openField('Sahibi')
    expect(sheet()?.textContent).toContain('sayfanın altındaki düğmeye basın')
    tap(sheet(), 'Tamam')
    expect(notes()).toMatch(/^Sahibi: .*Bütün taraflar görsün$/)
    tap(page(), 'Bütün taraflar görsün')
    tap(page(), 'Kaydet')
    await settle()
    expect(values(woods)).toEqual([{ ...W07, owner: 'o2' }])
  })

  it('whoever opens no plot can only have it looked up again', async () => {
    const woods = await openPhone({ view: openingView({ plot: null }) })
    add()
    fill('Bölge', 'B-9')
    await settle()
    expect(looksLike('Bölge', 'refused')).toBe(true)
    woods.server.byOther('plot', { id: 'b9', number: 'B-9' })
    expect(notes()).toMatch(/^Bölge: .*Yeniden ara$/)
    expect(field('Bölge').textContent).toBe('BölgeB-9')
    tap(page(), 'Yeniden ara')
    await settle()
    expect(looksLike('Bölge', 'refused')).toBe(false)
    expect(says('Bölge')).toBe('B-9')
  })
})

describe('"Kaydet"', () => {
  it('saves the row once, closes the page and shows the row in the table', async () => {
    const woods = await openPhone()
    resizeGrid({ height: 600 })
    add()
    await fillFirst()
    expect(woods.opened).toHaveLength(0)
    tap(page(), 'Kaydet')
    expect(page()).toBeNull()
    await settle()
    expect(values(woods)).toEqual([W07])
    expect(numberCell(0).textContent).toContain('Kaydedildi')
    expect(numberCell(0).textContent).toContain('W07')
    expect(query('.grid-scroller').scrollTop).toBeGreaterThan(0)
  })

  it('stays where something is missing or wrong, says it and leads there', async () => {
    const woods = await openPhone()
    add()
    fill('Ağaç no', 'W07')
    tap(page(), 'Kaydet')
    expect(says('Bölge')).toBe('zorunlu')
    expect(isMarked('Bölge')).toBe(true)
    fill('Bölge', 'B-1')
    await settle()
    fill('Boy', 'geniş')
    tap(page(), 'Kaydet ve sıradaki')
    expect(isMarked('Boy')).toBe(true)
    expect(looksLike('Boy', 'refused')).toBe(true)
    expect(field('Boy').querySelector('[role="alert"]')?.textContent).not.toBe('')
    await settle()
    expect(woods.opened).toHaveLength(0)
    expect(page()).not.toBeNull()
  })

  it('opens the others when it is one of them', async () => {
    await openPhone()
    add()
    await fillFirst()
    tap(page(), 'Öteki alanlar')
    fill('Dikim tarihi', 'dün gibi')
    tap(page(), 'Öteki alanlar')
    expect(names()).not.toContain('Dikim tarihi')
    tap(page(), 'Kaydet')
    expect(isMarked('Dikim tarihi')).toBe(true)
  })

  it('with nothing typed takes the row as it stands: the next number is one, too', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    tap(page(), 'Kaydet ve sıradaki')
    tap(page(), 'Kaydet')
    await settle()
    expect(values(woods)).toEqual([W07, { ...W07, tree_no: 'W08' }])
  })
})

describe('"Kaydet ve sıradaki"', () => {
  it('goes on at once with what comes along, and says that the one before is saved when it is', async () => {
    let answer = (): void => undefined
    const woods = await openPhone({
      beforeNew: () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    })
    add()
    await fillFirst()
    tap(page(), 'Kaydet ve sıradaki')
    expect(says('Ağaç no')).toBe('W08')
    expect([says('Tür'), says('Bölge')]).toEqual(['Meşe', 'B-1'])
    expect(['Ağaç no', 'Tür', 'Bölge'].map((name) => looksLike(name, 'carried'))).toEqual([
      ...[true, true, true],
    ])
    expect(onPage().textContent).toContain('Eğik yazılanlar önceki satırdan geldi')
    expect(notes()).not.toContain('kaydedildi')
    answer()
    await settle()
    expect(notes()).toBe('W07 kaydedildi')
    fill('Tür', 'Çam')
    expect(looksLike('Tür', 'carried')).toBe(false)
    expect(woods.opened).toHaveLength(1)
  })

  it('Y7: pressed twice it opens one record, and the second row waits', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    tapTwice(page(), 'Kaydet ve sıradaki')
    await settle()
    expect(values(woods)).toEqual([W07])
    expect(says('Ağaç no')).toBe('W08')
    clockOfPage.later(LATER_MS)
    tap(page(), 'Kaydet ve sıradaki')
    await settle()
    expect(woods.opened).toHaveLength(2)
  })

  it('Y7: nor does "Tamam" pressed twice save the row', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    openField('Tür')
    tap(sheet(), 'Tamam')
    clockOfPage.later(150)
    const next = [...onPage().querySelectorAll('button')].at(-1)
    expect(next?.textContent).toBe('Kaydet ve sıradaki')
    if (next !== undefined) touch(next)
    await settle()
    expect(woods.opened).toHaveLength(0)
    expect(says('Ağaç no')).toBe('W07')
  })

  it('Y7: nor does the button that opens the page, pressed twice, open the field that lies there now', async () => {
    await openPhone()
    add()
    const line = field('Tür').querySelector('.row-field-line')
    if (line === null) throw new Error('no field')
    clockOfPage.later(150)
    touch(line)
    expect(sheet()).toBeNull()
    clockOfPage.later()
    touch(line)
    expect(sheet()).not.toBeNull()
  })

  it('ten in a row are saved, each once', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    for (let n = 0; n < 9; n += 1) tapTwice(page(), 'Kaydet ve sıradaki')
    tapTwice(page(), 'Kaydet')
    await settle()
    expect(values(woods)).toEqual(
      Array.from({ length: 10 }, (_, i) => ({
        ...W07,
        tree_no: `W${String(7 + i).padStart(2, '0')}`,
      })),
    )
    expect(page()).toBeNull()
  })

  it('another plot takes with it what came along with the one before, as under the table', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    fill('Parsel', 'P-2')
    fill('Boy', '8')
    await settle()
    tap(page(), 'Kaydet ve sıradaki')
    expect([says('Parsel'), says('Boy')]).toEqual(['P-2', '8 m'])
    fill('Bölge', 'B-2')
    await settle()
    expect([says('Parsel'), says('Boy')]).toEqual(['', ''])
    tap(page(), 'Kaydet')
    await settle()
    expect(values(woods).at(-1)).toEqual({ ...W07, tree_no: 'W08', plot_of: { id: 'b2' } })
  })

  it('says of one that is refused later that it is not saved, and leads to it', async () => {
    const taken = failure('key_taken', { recordRefusal: {} })
    const woods = await openPhone({
      refusesNew: ({ tree_no }) => (tree_no === 'W07' && !taken.ok ? taken.error : undefined),
    })
    add()
    await fillFirst()
    tap(page(), 'Kaydet ve sıradaki')
    await settle()
    expect(notes()).toBe('1 satır kaydedilmedi Göster')
    tap(page(), 'Göster')
    expect(says('Ağaç no')).toBe('W07')
    expect(isMarked('Ağaç no')).toBe(true)
    expect(field('Ağaç no').textContent).toContain('Bu numara kullanılıyor.')
    // Nobody had begun the other one.
    expect(under()).toHaveLength(1)
    fill('Ağaç no', 'W70')
    tap(page(), 'Kaydet')
    await settle()
    expect(values(woods).at(-1)).toEqual({ ...W07, tree_no: 'W70' })
    expect(under()).toEqual(['Kaydedildi W70'])
  })
})

describe('the way from the page', () => {
  const leave = {
    X: () => {
      tap(page(), 'Kapat')
    },
    ...BACK,
  } as const

  it.each(Object.keys(leave) as (keyof typeof leave)[])(
    'Y8, %s: a row nobody has begun goes without a word',
    async (how) => {
      const woods = await openPhone()
      add()
      leave[how]()
      expect(page()).toBeNull()
      expect(question()).toBeNull()
      await settle()
      expect(under()).toEqual([])
      expect(woods.opened).toHaveLength(0)
    },
  )

  it.each(Object.keys(leave) as (keyof typeof leave)[])(
    'Y8, %s: in one that is begun it is asked, and nothing is lost by going back',
    async (how) => {
      const woods = await openPhone()
      add()
      await fillFirst()
      leave[how]()
      expect(question()?.querySelector('h2')?.textContent).toBe('Bu satır kaydedilmedi')
      expect(page()?.open).toBe(true)
      tap(question(), 'Dön')
      expect(question()).toBeNull()
      expect(says('Ağaç no')).toBe('W07')
      await settle()
      expect(woods.opened).toHaveLength(0)
      leave[how]()
      tap(question(), 'Kaydet')
      await settle()
      expect(page()).toBeNull()
      expect(values(woods)).toEqual([W07])
    },
  )

  it('back in the question is "Dön", whichever way the browser tells of it', async () => {
    await openPhone()
    add()
    await fillFirst()
    for (const how of BACK_WAYS) {
      tap(page(), 'Kapat')
      BACK[how]()
      expect(question()).toBeNull()
      expect(says('Ağaç no')).toBe('W07')
    }
  })

  it('"Satırdan vazgeç" takes the row away, and only it', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    tap(page(), 'Kaydet ve sıradaki')
    fill('Boy', '9')
    tap(page(), 'Kapat')
    tap(question(), 'Satırdan vazgeç')
    await settle()
    expect(page()).toBeNull()
    expect(values(woods)).toEqual([W07])
    expect(under()).toEqual(['Kaydedildi W07'])
  })

  it('one that cannot be saved may stay in the table as it is, and is said not to be saved', async () => {
    const woods = await openPhone()
    add()
    fill('Ağaç no', 'W07')
    tap(page(), 'Kapat')
    expect(question()?.textContent).toContain('şimdi kaydedilemez')
    tap(question(), 'Tabloda dursun')
    await settle()
    expect(page()).toBeNull()
    expect(under()).toEqual(['W07'])
    expect(text('.write-problems')).toBe('1 satır kaydedilmedi')
    // A touch on its number leads back to the page.
    touch(numberCell(0))
    expect(says('Ağaç no')).toBe('W07')
    fill('Bölge', 'B-1')
    await settle()
    expect(woods.opened).toHaveLength(0)
    tap(page(), 'Kaydet')
    await settle()
    expect(values(woods)).toEqual([{ tree_no: 'W07', plot_of: { id: 'b1' } }])
  })

  it('the list of what was not saved leads to the page as well, at the field', async () => {
    await openPhone()
    for (const no of ['W07', 'W08']) {
      add()
      fill('Ağaç no', no)
      if (no === 'W08') fill('Boy', 'geniş')
      tap(page(), 'Kapat')
      tap(question(), 'Tabloda dursun')
    }
    await settle()
    add()
    expect(notes()).toBe('2 satır kaydedilmedi Göster')
    // Of several the list is shown, and the page goes.
    tap(page(), 'Göster')
    expect(page()).toBeNull()
    const line = all('.problem-line').find((one) => one.textContent.includes('geniş'))
    if (line === undefined) throw new Error('not in the list')
    tap(line, 'Hücreye git')
    expect(says('Ağaç no')).toBe('W08')
    expect(isMarked('Boy')).toBe(true)
  })

  it('pressed twice X does not choose anything in the question', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    tap(page(), 'Kapat')
    clockOfPage.later(150)
    for (const one of question()?.querySelectorAll('button') ?? []) touch(one)
    expect(question()).not.toBeNull()
    expect(woods.writes.draftRow(woods.under()[0]?.id ?? '')).not.toBeNull()
  })

  it('leaves the address where it was when the step back is one of the history', async () => {
    await openPhone()
    window.history.replaceState({ place: 3 }, '', '/table')
    add()
    await fillFirst()
    window.history.replaceState(null, '', '/before')
    BACK.history()
    expect(window.location.pathname).toBe('/table')
    expect(window.history.state).toEqual({ place: 3 })
    expect(question()).not.toBeNull()
  })
})

describe('Y8: the back button in the sheet of a field', () => {
  it.each(BACK_WAYS)(
    '%s: what was typed is in the row, and only the sheet is closed',
    async (how) => {
      const woods = await openPhone()
      add()
      await fillFirst()
      openField('Boy')
      typeInto('8')
      BACK[how]()
      expect(sheet()).toBeNull()
      expect(question()).toBeNull()
      expect(says('Boy')).toBe('8 m')
      tap(page(), 'Kaydet')
      await settle()
      expect(values(woods)).toEqual([{ ...W07, height: 8 }])
    },
  )

  it('"Vazgeç" and the key Esc drop it as before', async () => {
    await openPhone()
    add()
    await fillFirst()
    openField('Ağaç no')
    typeInto('W99')
    tap(sheet(), 'Vazgeç')
    expect(says('Ağaç no')).toBe('W07')
    openField('Ağaç no')
    typeInto('W99')
    // Not in the box: the browser closes the window by itself then.
    sheet()?.querySelector('button')?.focus()
    press('Escape')
    BACK.cancel()
    expect(says('Ağaç no')).toBe('W07')
  })

  it('and in the sheet of a cell of the table', async () => {
    const woods = await openPhone()
    const species = (): HTMLElement => query('.grid-row[data-row="2"] [data-column="1"]')
    touch(species())
    for (const [i, how] of BACK_WAYS.entries()) {
      touch(species())
      typeInto(i % 2 === 0 ? 'Meşe' : 'Çam')
      BACK[how]()
      expect(sheet()).toBeNull()
      await settle()
    }
    expect(woods.sent.map(({ changes }) => changes)).toEqual([
      ...[{ species: 'oak' }, { species: 'pine' }, { species: 'oak' }],
    ])
  })
})

describe('O1: only the page says in which row the person is', () => {
  it('a list that is read anew, or a table that grows, neither sends the row nor takes it away', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    await woods.renew()
    await woods.list(TOTAL + 5, (row) => row)
    resizeGrid({ width: 1_400 })
    await settle()
    expect(woods.opened).toHaveLength(0)
    expect(says('Ağaç no')).toBe('W07')
    resizeGrid({ width: 390 })
    fill('Boy', '8')
    tap(page(), 'Kaydet')
    await settle()
    expect(values(woods)).toEqual([{ ...W07, height: 8 }])
  })

  it('a row nobody has begun is there as long as the page is', async () => {
    const woods = await openPhone()
    add()
    await woods.renew()
    await woods.list(TOTAL + 5, (row) => row)
    expect(page()).not.toBeNull()
    fill('Ağaç no', 'W1')
    expect(says('Ağaç no')).toBe('W1')
  })

  it('what writing takes is made anew, as when the rights change: the row stays, unsent', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    openField('Boy')
    typeInto('8')
    woods.kitGoes()
    expect(page()).toBeNull()
    await settle()
    woods.kitComes()
    await settle()
    expect(woods.opened).toHaveLength(0)
    expect(says('Ağaç no')).toBe('W07')
    // The box was taken away under them: what was in it is listed, and not lost.
    expect(says('Boy')).toBe('8')
    expect(looksLike('Boy', 'refused')).toBe(true)
  })
})

describe('without a connection, and on a page that is loaded again', () => {
  it('what was saved waits, that is said, and is sent once when the connection is back', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    woods.answer = { code: 'network_error' }
    tap(page(), 'Kaydet ve sıradaki')
    await settle()
    tap(page(), 'Kaydet ve sıradaki')
    await settle()
    expect(notes()).toContain('Bağlantı yok')
    expect(says('Ağaç no')).toBe('W09')
    woods.answer = null
    woods.writes.store.wake()
    await settle()
    const sent = new Map(woods.opened.map(({ requestId, values: own }) => [requestId, own]))
    expect([...sent.values()]).toEqual([W07, { ...W07, tree_no: 'W08' }])
    expect(notes()).toBe('W08 kaydedildi')
  })

  it('a row that is on its way has no page: what is typed there now is another write', async () => {
    const woods = await openPhone()
    add()
    await fillFirst()
    woods.answer = { code: 'network_error' }
    tap(page(), 'Kaydet')
    await settle()
    clockOfPage.later()
    touch(numberCell(0))
    expect(page()).toBeNull()
  })

  it('the row that was on the page is there again, with the text of the open box', async () => {
    const tab = { storage: createStorage(), locks: createLocks() }
    const before = await openPhone({ tab })
    add()
    fill('Ağaç no', 'W07')
    openField('Boy')
    typeInto('8')
    // The page is put away, and thrown out of the memory of the phone.
    window.dispatchEvent(new Event('pagehide'))
    before.stores.stop()
    tab.locks.releaseAll()
    const woods = await openPhone({ tab })
    await settle()
    expect(page()).toBeNull()
    expect(woods.opened).toHaveLength(0)
    expect(under()).toEqual(['W07'])
    touch(numberCell(0))
    expect([says('Ağaç no'), says('Boy')]).toEqual(['W07', '8'])
  })
})

describe('what is told after the page has come', () => {
  const notesOf = (): HTMLElement => {
    const found = onPage().querySelector<HTMLElement>('.row-page-notes')
    if (found === null) throw new Error('no notes')
    return found
  }
  const isQuiet = (): boolean => notesOf().getAttribute('aria-disabled') === 'true'

  it('stands at the foot, and its button takes no press for 0.8 seconds', async () => {
    await openPhone()
    add()
    expect(notesOf().closest('.filter-panel-body')).toBeNull()
    expect(onPage().querySelector('.filter-panel-body [role="status"]')).toBeNull()
    fill('Bölge', 'B-9')
    clockOfPage.later()
    expect(isQuiet()).toBe(false)
    await settle()
    const open = [...notesOf().querySelectorAll('button')].at(-1)
    if (open === undefined) throw new Error('no button')
    expect(isQuiet()).toBe(true)
    clockOfPage.later(790)
    touch(open)
    await settle()
    expect(window_()).toBeNull()
    clockOfPage.later(20)
    expect(isQuiet()).toBe(false)
    touch(open)
    await settle()
    expect(window_()).not.toBeNull()
  })

  it('nor does the button of a name that was wrong, as it comes later as well', async () => {
    let asked = 0
    await openPhone({
      beforeNames: () => {
        asked += 1
        return Promise.resolve()
      },
    })
    add()
    fill('Ağaç no', 'W07')
    tap(page(), 'Öteki alanlar')
    fill('1. bekçi', 'K-404')
    clockOfPage.later()
    expect(isQuiet()).toBe(false)
    await settle()
    const again = [...notesOf().querySelectorAll('button')].at(-1)
    expect(again?.textContent).toBe('Yeniden ara')
    if (again === undefined) throw new Error('no button')
    const before = asked
    expect(isQuiet()).toBe(true)
    clockOfPage.later(790)
    touch(again)
    await settle()
    expect(asked).toBe(before)
    clockOfPage.later(20)
    touch(again)
    await settle()
    expect(asked).toBeGreaterThan(before)
  })

  it('what is said of italics is of the row as it came: it does not go while they type over them', async () => {
    const { create } = PLANTING
    if (create === undefined) throw new Error('no new rows')
    const view = { ...PLANTING, create: { ...create, preset: [] } }
    await openPhone({ view: openingView({ view }) })
    add()
    await fillFirst()
    tap(page(), 'Kaydet ve sıradaki')
    await settle()
    const said = (): string => onPage().querySelector('.row-page-about')?.textContent ?? ''
    const before = said()
    expect(before).toContain('önceki satırdan geldi')
    fill('Ağaç no', 'W20')
    fill('Bölge', 'B-2')
    fill('Tür', 'Çam')
    await settle()
    expect(onPage().querySelector('.is-carried')).toBeNull()
    expect(said()).toBe(before)
  })
})

describe('a number no record has', () => {
  it('is asked about on the page, opened from it, and the row is linked', async () => {
    const woods = await openPhone()
    add()
    fill('Ağaç no', 'W07')
    fill('Bölge', 'B-9')
    await settle()
    expect(says('Bölge')).toBe('B-9?')
    expect(looksLike('Bölge', 'asks')).toBe(true)
    expect(notes()).toBe('B-9 bulunamadı. 1 satır onu bekliyor. Yeni Bölge aç')
    tap(page(), 'Yeni Bölge aç')
    await settle()
    expect(window_()).not.toBeNull()
    expect(page()?.open).toBe(true)
    const state = window_()?.querySelector<HTMLInputElement>('input')
    if (state == null) throw new Error('no field')
    typeIntoField(state, '1')
    await settle()
    vi.advanceTimersByTime(600)
    await settle()
    tapTwice(window_(), 'Aç')
    await settle()
    expect(window_()).toBeNull()
    // The second touch, when the answer was fast: the buttons of the page lie there by now.
    const next = [...onPage().querySelectorAll('button')].at(-1)
    if (next !== undefined) touch(next)
    expect(says('Ağaç no')).toBe('W07')
    expect(woods.server.created).toHaveLength(1)
    expect(says('Bölge')).toBe('B-9')
    expect(notes()).toBe('B-9 açıldı, 1 satır ona bağlandı.')
    expect(woods.opened).toHaveLength(0)
    tap(page(), 'Kaydet')
    await settle()
    expect(woods.opened).toHaveLength(1)
  })

  it('does not keep them from the next row: both wait for the one question', async () => {
    const woods = await openPhone()
    add()
    fill('Ağaç no', 'W07')
    fill('Bölge', 'B-9')
    await settle()
    tap(page(), 'Kaydet ve sıradaki')
    await settle()
    expect(says('Ağaç no')).toBe('W08')
    expect(looksLike('Bölge', 'asks')).toBe(true)
    fill('Tür', 'Meşe')
    expect(notes()).toBe('B-9 bulunamadı. 2 satır onu bekliyor. Yeni Bölge aç')
    tap(page(), 'Kaydet')
    await settle()
    expect(woods.opened).toHaveLength(0)
    expect(text('.write-asks')).toBe('B-9 bulunamadı. 2 satır onu bekliyor.')
  })

  it('is asked about in the table too, where the number is one cell', async () => {
    const columns = PLANTING.columns.map((column) =>
      column.path === 'plot_of' ? { ...column, frozen: true } : column,
    )
    await openPhone({ view: openingView({ view: { ...PLANTING, columns } }) })
    add()
    fill('Ağaç no', 'W07')
    fill('Bölge', 'B-9')
    await settle()
    tap(page(), 'Kaydet')
    await settle()
    expect(numberCell(0).classList.contains('is-asks')).toBe(true)
    expect(numberCell(0).textContent).toContain('B-9')
  })

  it('is opened from the list of its own sheet as well', async () => {
    await openPhone()
    add()
    openField('Bölge')
    typeInto('B-9')
    vi.advanceTimersByTime(600)
    await settle()
    const found = sheet()?.querySelector('li.is-new')
    if (found == null) throw new Error('nothing to open it with')
    touch(found)
    await settle()
    expect(sheet()).toBeNull()
    expect(window_()).not.toBeNull()
    BACK.cancel()
    await settle()
    expect(window_()).toBeNull()
    expect(says('Bölge')).toBe('B-9?')
  })
})

function typeIntoField(input: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
