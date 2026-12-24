import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { pastesOf } from '../grid/paste/memory.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { at, openShell, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import { choose, click, flush, ok, setupDom, user, type FakeApi } from '../test/harness.tsx'

// Pasting a part of a worksheet into a table (decision 0027, part 6-5a), from made-up answers: who has the button, what
// is asked, how it is shown, and that nothing is ever sent. The trees are found by their forest, plot and number.

const getContainer = setupDom()
layOutGrids()
// what one test pasted is not the part before that of the next
beforeEach(() => {
  pastesOf('somebody else')
})

const MENU = {
  disciplines: [],
  modules: [
    menuModule('woods', 'Ormanlar', null, [
      {
        id: 'tree_list',
        type: 'grid',
        label: named('Ağaç listesi'),
        description: named('Ağaçlar.'),
      },
    ]),
  ],
}
const RECORDS = `/api/projects/${PROJECT_1}/records/tree`

const column = (path: string, name: string, more: object = {}): object => ({
  ...{ path, label: named(name), name: named(name), type: 'text' },
  write: { field: path, required: false },
  ...more,
})
const part = (place: number, optional = false): object => ({
  ...{ key: true, keyPlace: place },
  ...(optional ? { optional: true } : {}),
})
const COLUMNS = [
  column('forest', 'Forest', { type: 'link', ...part(0) }),
  column('plot', 'Plot', { type: 'link', ...part(1, true) }),
  column('tree_no', 'Tree no', part(2)),
  column('kind', 'Kind', { type: 'choice', list: 'kinds' }),
  column('girth', 'Girth', { type: 'number', unit: 'cm' }),
  column('planted', 'Planted', {
    type: 'date',
    write: { field: 'planted', required: false, happened: true },
  }),
  column('note', 'Note'),
  column('age', 'Age', { type: 'number', write: undefined }),
]
const view = (columns: readonly object[], edit = 'inline'): object => ({
  ...{ id: 'tree_list', stamp: 'first', person: user.id, recordType: 'tree', edit },
  ...{ label: named('Ağaç listesi'), filters: [], saved: [], sort: [], waits: null, form: null },
  ...{ arrangement: AS_DEFINED, columns },
  lists: { kinds: [{ id: 'oak', label: named('Meşe'), active: true }] },
})

async function open(columns: readonly object[] = COLUMNS, edit = 'inline'): Promise<FakeApi> {
  const api = await openShell(withMenu(MENU), {
    path: at('m/woods'),
    routes: {
      [`GET /api/projects/${PROJECT_1}/views/tree_list`]: ok(view(columns, edit)),
      [`POST ${RECORDS}/query`]: ok({ rows: [], hasMore: false, stamp: 'first' }),
      [`POST ${RECORDS}/count`]: ok({ count: 0, stamp: 'first' }),
    },
  })
  // the window is loaded beside the table
  await act(() => import('../grid/paste/PasteDialog.tsx'))
  await flush()
  return api
}

const main = (): HTMLElement => {
  const found = getContainer().querySelector('main')
  if (found === null) throw new Error('no page')
  return found
}
const buttonIn = (name: string, within: ParentNode = main()): HTMLButtonElement | undefined =>
  [...within.querySelectorAll('button')].find((one) => one.textContent === name)
const press = async (name: string): Promise<void> => {
  const found = buttonIn(name)
  if (found === undefined) throw new Error(`no button ${name}`)
  found.focus()
  await click(found)
}
const START = 'Excel’den yapıştır'
const PREVIEW = 'Önizlemeyi göster'
const dialog = (): HTMLDialogElement => {
  const found = main().querySelector('dialog')
  if (found === null) throw new Error('no window')
  return found
}
const said = (): string => dialog().textContent
const alerts = (): string =>
  [...dialog().querySelectorAll('[role="alert"]')].map((one) => one.textContent).join('')

const sheet = (...rows: readonly string[]): string =>
  rows.map((row) => row.replaceAll('|', '\t')).join('\r\n') + '\r\n'

async function paste(text: string, into: Element | null = null): Promise<Event> {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  const getData = vi.fn((type: string) => (type === 'text/plain' ? text : '<b>x</b>'))
  Object.assign(event, { clipboardData: { getData } })
  await act(async () => {
    ;(into ?? dialog().querySelector('textarea'))?.dispatchEvent(event)
    await Promise.resolve()
  })
  expect(getData.mock.calls).toEqual([['text/plain']])
  return event
}
async function openPasted(...rows: readonly string[]): Promise<FakeApi> {
  const api = await open()
  await press(START)
  await paste(sheet(...rows))
  return api
}
const selectOf = (heading: string): HTMLSelectElement => {
  const found = dialog().querySelector<HTMLSelectElement>(
    `select[aria-label="${heading}: programdaki sütun"]`,
  )
  if (found === null) throw new Error(`no column ${heading}`)
  return found
}
const noteOf = (heading: string): string | undefined =>
  selectOf(heading).closest('tr')?.lastElementChild?.textContent
const radio = (label: string): HTMLInputElement => {
  const found = [...dialog().querySelectorAll('.paste-choice')].find(
    (one) => one.querySelector('strong')?.textContent === label,
  )
  const box = found?.querySelector('input')
  if (box == null) throw new Error(`no choice ${label}`)
  return box
}
const marked = (): readonly (string | undefined)[] =>
  [...dialog().querySelectorAll('.paste-choice')]
    .filter((one) => one.querySelector('input')?.checked === true)
    .map((one) => one.querySelector('strong')?.textContent)
const rowCells = (row: number): readonly string[] =>
  [...dialog().querySelectorAll(`tr[data-row="${String(row)}"] > *`)].map((one) => one.textContent)

const HEADINGS = 'Forest|Plot|Tree no|Kind|Girth|Planted'

describe('the button', () => {
  it('is there for who writes in a table whose records have a number', async () => {
    await open()
    expect(buttonIn(START)).toBeDefined()
    expect(main().querySelector('dialog')).toBeNull()
  })

  it.each([
    ['writes nothing', COLUMNS.map((one) => ({ ...one, write: undefined })), 'inline'],
    ['has a table without numbers', [column('note', 'Note')], 'inline'],
    ['fills a form, not cells', COLUMNS, 'form'],
  ])('is not there for who %s', async (_, columns, edit) => {
    await open(columns, edit)
    expect(main().querySelector('.grid')).not.toBeNull()
    expect(buttonIn(START)).toBeUndefined()
  })
})

describe('the box', () => {
  it('has the focus, names the columns that are needed and says that nothing is written', async () => {
    await open()
    await press(START)
    expect(document.activeElement).toBe(dialog().querySelector('textarea'))
    expect(said()).toContain('Şu sütunları da seçin: Forest; Plot; Tree no.')
    expect(said()).toContain('hiçbir şey yazmaz')
  })

  it.each([
    ['nothing', '', 'Kopyalanan bölümde yazı yok.'],
    ['one cell', 'F1', 'Tek bir hücre kopyaladınız.'],
    ['one cell that is merged over three', 'F1\r\n\r\n\r\n', 'Tek bir hücre kopyaladınız.'],
    ['rows that do not line up', 'a\tb\r\nc\r\n', 'sütunları tutmuyor'],
  ])('says why %s is not read, and takes the next try', async (_, text, why) => {
    await open()
    await press(START)
    const event = await paste(text)
    // nothing of it stands in the box
    expect(event.defaultPrevented).toBe(true)
    expect(dialog().querySelector('textarea')?.value).toBe('')
    expect(alerts()).toContain(why)
    await paste(sheet(HEADINGS, 'F1|P1|1|Meşe|12|2026-12-08'))
    expect(said()).toContain('1 satır ve 6 sütun kopyaladınız.')
  })
})

describe('the questions', () => {
  it('come also where Ctrl+V is pressed with nothing under the hands', async () => {
    await open()
    await press(START)
    await paste(sheet(HEADINGS, 'F1|P1|1|Meşe|12|'), document.body)
    expect(said()).toContain('1 satır ve 6 sütun kopyaladınız.')
  })

  it('take what the cells suggest once somebody goes on with it', async () => {
    await openPasted(HEADINGS, 'F1|P1|1|Meşe|12|12.08.2026', 'F1|P1|2|Meşe|12|12.13.2026')
    expect(marked()).toEqual(['8 Aralık 2026'])
    await press(PREVIEW)
    expect(rowCells(2).at(-1)).toBe('08.12.2026')
    expect(said()).toContain('Planted: önce ay.')
  })

  it('match the columns by name and say of the others why they are not', async () => {
    await openPasted('Forest|Tree no|Age|Remark|Kind|Kind|Girth mm', 'F1|1|80|dry|Meşe|Meşe|120')
    expect(selectOf('Forest').value).toBe('forest')
    expect(noteOf('Forest')).toBe('Adı aynı, numara sütunu')
    expect(noteOf('Age')).toBe('Bu sütuna yazamazsınız, atlanır.')
    expect(noteOf('Remark')).toContain('Bu adda yazabileceğiniz bir sütun yok.')
    expect(noteOf('Kind')).toContain('Excel’de birden çok kez var')
    choose(selectOf('Girth mm'), 'girth')
    expect(noteOf('Girth mm')).toBe('Siz seçtinizBaşlıkta mm yazıyor; bu sütunun birimi cm.')
    // what cannot be written is offered to no column, and what is taken only to its own
    const offered = [...selectOf('Remark').options].map(({ value, disabled }) => [value, disabled])
    expect(offered).toEqual([
      ...[
        ['', false],
        ['forest', true],
        ['plot', false],
        ['tree_no', true],
        ['kind', false],
      ],
      ...[
        ['girth', true],
        ['planted', false],
        ['note', false],
      ],
    ])
  })

  it('do not go on without the number of the records', async () => {
    await openPasted('F1|1|dry', 'F1|2|wet')
    await press(PREVIEW)
    expect(alerts()).toBe(
      'Satırların hangi kayıt olduğu belli değil. Aşağıda şu sütunları seçin: Forest; Tree no. Kopyalamadıysanız onlarla birlikte yeniden kopyalayın.',
    )
    expect(document.activeElement).toBe(selectOf('1. sütun'))
    choose(selectOf('1. sütun'), 'forest')
    choose(selectOf('2. sütun'), 'tree_no')
    await press(PREVIEW)
    expect(alerts()).toContain('Excel’inizde olmadığını işaretleyin: Plot.')
    const box = dialog().querySelector<HTMLInputElement>('input[type="checkbox"]')
    if (box === null) throw new Error('no box')
    await click(box)
    await press(PREVIEW)
    expect(said()).toContain('Plot: Excel’de yok')
    // the third column went nowhere, and that is said
    expect(said()).toContain('Yazılmayacak Excel sütunları: 3. sütun.')
    expect(rowCells(2)).toEqual(['2', 'Okundu', 'F1', '2'])
  })

  it('ask once for a whole column; without an answer nothing is shown', async () => {
    await openPasted(HEADINGS, 'F1|P1|1|Meşe|12|12.08.2026', 'F1|P1|2|Meşe|13|1.2.2026')
    expect(said()).toContain('2. Planted: 12.08.2026 hangi gün?')
    expect(marked()).toEqual([])
    await press(PREVIEW)
    expect(alerts()).toBe('Cevaplanmamış soru var. İşaretli soruları cevaplayın.')
    expect(dialog().querySelectorAll('.paste-open')).toHaveLength(1)
    expect(document.activeElement).toBe(radio('12 Ağustos 2026'))
    expect(dialog().querySelector('.paste-rows')).toBeNull()
    await click(radio('8 Aralık 2026'))
    expect(marked()).toEqual(['8 Aralık 2026'])
    await press(PREVIEW)
    expect(rowCells(2)).toEqual(['2', 'Okundu', 'F1', 'P1', '1', 'Meşe', '12 cm', '08.12.2026'])
    expect(rowCells(3).at(-1)).toBe('02.01.2026')
    expect(said()).toContain('Planted: önce ay.')
  })

  it('keep a question on the page whose column is left out, and leave the column out', async () => {
    await openPasted(HEADINGS, 'F1|P1|1|Meşe|12|12.08.2026')
    await click(radio('Bu sütunu yazma'))
    expect(marked()).toEqual(['Bu sütunu yazma'])
    await press(PREVIEW)
    expect(rowCells(2)).toEqual(['2', 'Okundu', 'F1', 'P1', '1', 'Meşe', '12 cm'])
  })

  it('tell of days that say their order themselves, and let it be turned', async () => {
    await openPasted(HEADINGS, 'F1|P1|1|Meşe|12|15/8/2026', 'F1|P1|2|Meşe|12|1/2/2026')
    expect(said()).toContain('Planted: önce gün. 1 hücreden anlaşıldı: 15/8/2026, 2. satır.')
    await press('önce ay diye oku')
    expect(said()).toContain('Planted: önce ay. Siz seçtiniz.')
    await press(PREVIEW)
    expect(rowCells(3).at(-1)).toBe('02.01.2026')
    // 15 is no month: it is not read as a day all the same
    expect(rowCells(2).at(-1)).toContain('15/8/2026')
    expect(rowCells(2)[1]).toBe('Sorunlu hücre var')
  })

  it('ask what an empty part of the number means, and mark what is taken from above', async () => {
    await openPasted(HEADINGS, 'F1|P1|1|||', 'F1||2|||', 'F2||1|||')
    expect(said()).toContain('2. Plot: 2 satırda boş. Neden?')
    await click(radio('Birleştirilmiş hücre'))
    await press(PREVIEW)
    expect(rowCells(3).slice(0, 5)).toEqual(['3', 'Okundu', 'F1', 'P1, üstteki değer', '2'])
    // another forest: there is no value above that would be its own
    expect(rowCells(4)[1]).toBe('Yazılmaz')
    expect(said()).toContain('Numaranın bir parçası boş ve üstünde alınacak değer yok.')
  })

  it('come from the first row where it is no heading after all', async () => {
    await openPasted(HEADINGS, 'F1|P1|1|Meşe|12|')
    const heading = dialog().querySelector<HTMLSelectElement>('.paste-heading-rows select')
    if (heading === null) throw new Error('no choice of headings')
    expect(heading.value).toBe('1')
    choose(heading, '0')
    expect(said()).toContain('2 satır ve 6 sütun kopyaladınız.')
    expect(selectOf('1. sütun').value).toBe('')
    choose(heading, '2')
    expect(alerts()).toBe(
      'Başlığın altında satır yok. Başka bir başlık seçin ya da yeniden kopyalayın.',
    )
  })
})

describe('the preview', () => {
  const ROWS = [
    HEADINGS,
    'F1|P1|W04|Meşe|12|2026-12-08',
    'F1|P1|W04R1|Kavak|#N/A|2026-12-09',
    'F1|P1|#REF!|Kavak||2099-01-01',
    'F1|P1|W05||7|2099-01-01',
  ]

  it('counts what was read and says of everything else why', async () => {
    await openPasted(...ROWS)
    await press(PREVIEW)
    const counts = [...dialog().querySelectorAll('.paste-counts li')].map((one) => one.textContent)
    expect(counts).toEqual([
      '3 satır okundu',
      '1 satır yazılmaz',
      '15 dolu hücre okundu',
      '4 sorunlu hücre',
      '1 boş hücre, programdakini silmez',
    ])
    const problems = [...dialog().querySelectorAll('.paste-problems li')].map(
      (one) => one.textContent,
    )
    expect(problems).toEqual([
      'Numara1 satırNumaranın bir parçası okunamadı; nedeni aşağıda.4. satırı göster',
      'Kind2 hücreProgramdaki listede böyle bir seçenek yok.Kavak3. satırı göster',
      'Girth (cm)1 hücreExcel’de formül hatası var, değer değil.#N/A3. satırı göster',
      'Tree no1 hücreExcel’de formül hatası var, değer değil.#REF!4. satırı göster',
    ])
  })

  it('says that nothing was written or compared, and what was not looked for', async () => {
    await openPasted(...ROWS)
    await press(PREVIEW)
    const note = dialog().querySelector('.paste-remarks')?.textContent
    expect(note).toContain('Hiçbir şey yazılmadı.')
    expect(note).toContain('hangisi yeni, hangisi değişecek burada söylenmez')
    expect(note).toContain('Programda aranmadı: Forest; Plot.')
    expect(note).toContain('1 satırın numarası')
    expect(note).toContain('(W04 ve W04R1 gibi)')
    expect(note).toContain('sayılara katılacak')
    expect(note).toContain('Planted: 1 tarih bugünden sonra.')
    // there is nothing to press that would write
    const buttons = [...dialog().querySelectorAll('button')].map((one) => one.textContent)
    expect(buttons.filter((name) => /yaz(?!ılmaz|ılmayacak)/iu.test(name))).toEqual([])
  })

  it('says nothing of days that are planned', async () => {
    await open([...COLUMNS, column('due', 'Due', { type: 'date' })])
    await press(START)
    await paste(sheet(`${HEADINGS}|Due`, 'F1|P1|1|Meşe|12|2026-12-08|2099-01-01'))
    await press(PREVIEW)
    expect(rowCells(2).at(-1)).toBe('01.01.2099')
    expect(said()).not.toContain('bugünden sonra')
  })

  it('shows the rows that are wrong alone, and one of them where it stands', async () => {
    await openPasted(...ROWS)
    await press(PREVIEW)
    const rows = (): readonly (string | null)[] =>
      [...dialog().querySelectorAll('tr[data-row]')].map((one) => one.getAttribute('data-row'))
    expect(rows()).toEqual(['2', '3', '4', '5'])
    await press('Yalnız sorunlular (2)')
    expect(rows()).toEqual(['3', '4'])
    const show = [...dialog().querySelectorAll('.paste-problems button')].at(-1)
    await click(show as HTMLElement)
    expect(rows()).toEqual(['2', '3', '4', '5'])
    expect(dialog().querySelector('.paste-asked')?.getAttribute('data-row')).toBe('4')
    expect(document.activeElement).toBe(dialog().querySelector('.paste-rows'))
  })

  it('draws some of many rows, and all of them have their place', async () => {
    const many = Array.from({ length: 800 }, (_, i) => `F1|P1|${String(i + 1)}|Meşe|5|`)
    await openPasted(HEADINGS, ...many)
    await press(PREVIEW)
    const drawn = dialog().querySelectorAll('tr[data-row]').length
    expect(drawn).toBeGreaterThan(20)
    expect(drawn).toBeLessThan(80)
    expect(dialog().querySelector('.paste-rows table')?.getAttribute('aria-rowcount')).toBe('801')
    expect(said()).toContain('800 satır okundu')
  })
})

describe('leaving and coming back', () => {
  it('sends nothing at all, and stores nothing', async () => {
    const store = vi.spyOn(Storage.prototype, 'setItem')
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) =>
      vi.spyOn(console, name),
    )
    const api = await open()
    const before = api.calls.length
    await press(START)
    await paste(sheet(HEADINGS, 'F1|P1|gizli-1|Meşe|12|12.08.2026'))
    await click(radio('12 Ağustos 2026'))
    await press(PREVIEW)
    await press('Kapat')
    expect(api.calls.slice(before)).toEqual([])
    const kept = [...store.mock.calls, ...logs.flatMap((log) => log.mock.calls)]
    expect(JSON.stringify(kept)).not.toContain('gizli-1')
    expect(JSON.stringify([window.history.state, window.location.href])).not.toContain('gizli-1')
    expect(JSON.stringify(pastesOf(user.id))).not.toContain('gizli-1')
    expect(main().querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(buttonIn(START))
  })

  it('remembers where the columns went, also from a window that was only left', async () => {
    await openPasted('F9|77|oak', 'F9|78|oak')
    choose(selectOf('1. sütun'), 'forest')
    choose(selectOf('2. sütun'), 'tree_no')
    await press('Vazgeç')
    await press(START)
    await paste(sheet('F9|79|oak'))
    expect(selectOf('1. sütun').value).toBe('forest')
    expect(noteOf('2. sütun')).toBe('Önceki yapıştırmadaki gibi, numara sütunu')
    // the page is shown again all the same
    expect(dialog().querySelector('.paste-rows')).toBeNull()
  })

  it('goes back to the questions with the answers, and on to another part', async () => {
    await openPasted(HEADINGS, 'F1|P1|1|Meşe|12|12.08.2026')
    await click(radio('8 Aralık 2026'))
    await press(PREVIEW)
    await press('Sorulara dön')
    expect(marked()).toEqual(['8 Aralık 2026'])
    await press(PREVIEW)
    await press('Başka bölüm yapıştır')
    expect(document.activeElement).toBe(dialog().querySelector('textarea'))
    // the same kind of question has its answer already
    await paste(sheet(HEADINGS, 'F1|P1|2|Meşe|12|11.09.2026'))
    expect(marked()).toEqual(['9 Kasım 2026'])
  })
})
