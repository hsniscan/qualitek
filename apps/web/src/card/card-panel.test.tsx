import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { change, field, operation, page } from '../grid/history/test-history.ts'
import { translator } from '../messages.ts'
import type { CardLayout } from '../api/card-schemas.ts'
import { both } from '../test/grid-fixtures.ts'
import { installDialogDouble } from '../test/dialog-double.ts'
import type { CardAt } from './card-reader.ts'
import { CardPanel, type CardPanelProps } from './CardPanel.tsx'
import {
  CARE,
  cardServer,
  cell,
  fieldOf,
  given,
  held,
  linkedGroup,
  linkedOf,
  linkTo,
  PERSON,
  refused,
  STAMP,
  TREE_CARD,
  treeRecord,
  type CardServer,
} from './test-card.ts'
import { NEXT_WAIT_MS } from './use-card.ts'

// The card on the page (decision 0032): what is read on it, and how one goes about in it.

globalThis.IS_REACT_ACT_ENVIRONMENT = true
installDialogDouble()

let container: HTMLElement
let root: Root
let server: CardServer
let props: CardPanelProps
let opened: CardAt[]
let closed: number
let named: string[]

const tree = (id: string): CardAt => ({ type: 'tree', id })
const settle = (ms = 0): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
    for (let i = 0; i < 40; i += 1) await Promise.resolve()
  })
const show = async (more: Partial<CardPanelProps> = {}): Promise<void> => {
  props = { ...props, ...more }
  act(() => {
    root.render(<CardPanel {...props} />)
  })
  await settle()
}

beforeEach(() => {
  vi.useFakeTimers()
  window.localStorage.clear()
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  server = cardServer()
  ;[opened, closed, named] = [[], 0, []]
  props = {
    ...{ t: translator('tr'), locale: 'tr', timeZone: 'Europe/Istanbul' },
    ...{ at: tree('1'), reader: server.reader(), tab: 'general', isFull: false },
    ...{ back: null, steps: null, restoring: null, version: null, isSaving: false },
    onTab: (tab) => {
      props = { ...props, tab }
      root.render(<CardPanel {...props} />)
    },
    onOpen: (at) => opened.push(at),
    hrefOf: ({ type, id }) => `/cards/${type}/${id}`,
    onNamed: (name) => named.push(name),
    onClose: () => {
      closed += 1
    },
  }
})
afterEach(() => {
  act(() => {
    root.unmount()
  })
  container.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const said = (element: Element | null | undefined): string =>
  element?.textContent.replace(/\s+/g, ' ').trim() ?? 'not there'
const query = (selector: string): HTMLElement => {
  const found = container.querySelector<HTMLElement>(selector)
  if (found === null) throw new Error(`no ${selector}`)
  return found
}
const all = (selector: string): readonly HTMLElement[] => [
  ...container.querySelectorAll<HTMLElement>(selector),
]
const boxes = (): readonly string[] => all('.record-box h3').map(said)
const box = (title: string): HTMLElement => {
  const found = all('.record-box').find((one) => said(one.querySelector('h3')) === title)
  if (found === undefined) throw new Error(`no box ${title}`)
  return found
}
const facts = (title: string): readonly string[] =>
  [...box(title).querySelectorAll('dl > div')].map(
    (one) => `${said(one.querySelector('dt'))}: ${said(one.querySelector('dd'))}`,
  )
const rows = (of: ParentNode = container): readonly (readonly string[])[] =>
  [...of.querySelectorAll('tr')].map((row) => [...row.children].map(said))
const tabs = (): readonly string[] => all('[role="tab"]').map(said)
const button = (name: string): HTMLElement => {
  const found = all('button').find((one) => (one.getAttribute('aria-label') ?? said(one)) === name)
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
const link = (name: string): HTMLElement => {
  const found = all('a').find((one) => said(one) === name)
  if (found === undefined) throw new Error(`no link ${name}`)
  return found
}
const click = async (element: HTMLElement, more: MouseEventInit = {}): Promise<boolean> => {
  let goesOn = true
  act(() => {
    element.focus()
    const press = new MouseEvent('click', { bubbles: true, cancelable: true, ...more })
    goesOn = element.dispatchEvent(press)
  })
  await settle()
  return goesOn
}
const press = async (key: string): Promise<void> => {
  act(() => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    document.activeElement?.dispatchEvent(event)
  })
  await settle()
}

describe('the head', () => {
  it('has the number, what tells the record at a glance, and tells the page its name', async () => {
    server.record = () =>
      given(treeRecord('1', { felled_why: 'fırtına' }, { unmet: ['felled_why'] }))
    await show()
    expect(said(query('.record-kind'))).toBe('Ağaç')
    expect(said(query('h2'))).toBe('Koru / 1')
    expect(said(query('.record-summary'))).toBe('Tür Meşe • Boy 6 m')
    expect(named).toEqual(['Koru / 1'])
  })

  it('names a record without a number by its type and what it belongs to', async () => {
    server.record = () =>
      given({ ...treeRecord('g'), key: null, values: { valley: cell(linkTo('v', 'V-7')) } })
    await show({ at: { type: 'grove', id: 'g' } })
    expect(said(query('h2'))).toBe('Koru · V-7')
    expect(container.querySelector('.record-summary')).toBeNull()
  })

  it('leads from row to row, and the focus stays on the button', async () => {
    const onDown = vi.fn()
    await show({ steps: { place: 12, total: 1248, onUp: null, onDown } })
    expect(said(query('.record-place'))).toBe('12 / 1.248')
    expect(button('Önceki kayıt').getAttribute('aria-disabled')).toBe('true')
    await click(button('Önceki kayıt'))
    await click(button('Sonraki kayıt'))
    expect(onDown).toHaveBeenCalledTimes(1)
    await show({ at: tree('2'), steps: { place: 13, total: null, onUp: onDown, onDown: null } })
    expect(document.activeElement).toBe(button('Sonraki kayıt'))
    expect(said(query('.record-place'))).toBe('13')
  })

  it('the arrows go while the list is read again: whoever was on one stays in the card, and nobody is fetched', async () => {
    const steps = { place: 12, total: 1248, onUp: null, onDown: vi.fn() }
    await show({ steps })
    await click(button('Sonraki kayıt'))
    await show({ steps: null })
    expect(document.activeElement).toBe(query('h2'))
    await show({ steps })
    act(() => {
      query('h2').blur()
    })
    await show({ steps: null })
    expect(document.activeElement).toBe(document.body)
  })

  it('copies the whole address, and says so', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    await show()
    expect(said(query('[role="status"].record-copied'))).toBe('')
    await click(button('Bağlantıyı kopyala'))
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/cards/tree/1`)
    expect(said(query('.record-copied'))).toBe('Bağlantı kopyalandı.')
    await settle(5_000)
    expect(said(query('.record-copied'))).toBe('')
    vi.stubGlobal('navigator', {})
    await click(button('Bağlantıyı kopyala'))
    expect(said(query('.record-copied'))).toBe('Bağlantı kopyalanamadı.')
  })
})

describe('the first tab', () => {
  it('has the boxes in their order, an empty value with a dash, and what a link leads to', async () => {
    await show()
    expect(boxes()).toEqual([
      ...['Bağlı olduğu kayıtlar', 'Bakıcılar', 'Yönler', 'Halkalar', 'Kuşlar'],
      ...['Öteki bilgiler', 'Ek alanlar'],
    ])
    expect(facts('Bağlı olduğu kayıtlar')).toEqual([
      ...['Koru: K1', 'Sahibi: Örnek Bahçe', 'Aşısı: –boş'],
    ])
    expect(facts('Öteki bilgiler')).toEqual(['Tür: Meşe (ulu)', 'Açıklama: not 1'])
    expect(rows(box('Bakıcılar'))).toEqual([
      ['Alt', 'Üst'],
      ['1. bakıcı', '2. bakıcı', '1. bakıcı'],
      ['B-1', '–boş', 'B-1'],
    ])
    // the south side has no moss at all, which is not that nobody has written it
    expect(rows(box('Yönler'))).toEqual([
      ['', 'Kabuk', 'Yosun'],
      ['Kuzey', 'kalın', '–boş'],
      ['Güney', '–boş', ''],
    ])
    expect(container.textContent).not.toMatch(/\bnull\b|undefined|grove-1|keeper-1/)
  })

  it('writes a heading twice whose places stand apart (decision 0031, 6b-5)', async () => {
    const complaint = vi.spyOn(console, 'error')
    const tabs_ = TREE_CARD.tabs.map((tab) => ({
      ...tab,
      boxes: tab.boxes.map((one) =>
        one.kind === 'places'
          ? {
              ...one,
              fields: one.fields.toSpliced(3, 0, ...one.fields.slice(1, 2)).toSpliced(1, 1),
            }
          : one,
      ),
    }))
    server.card = () => given({ ...TREE_CARD, tabs: tabs_ })
    await show()
    expect(rows(box('Bakıcılar')).slice(0, 2)).toEqual([
      ['Alt', 'Üst', 'Alt'],
      ['1. bakıcı', '1. bakıcı', '2. bakıcı'],
    ])
    expect(complaint).not.toHaveBeenCalled()
  })

  it('leaves out a field whose condition does not hold, and its box with it', async () => {
    server.record = () => given(treeRecord('1', {}, { unmet: ['felled_why', 'graft_of'] }))
    await show()
    expect(boxes()).not.toContain('Ek alanlar')
    expect(facts('Bağlı olduğu kayıtlar')).toHaveLength(2)
  })

  it('says of what is closed on this record that it is closed', async () => {
    const closedOnes = ['owner', 'sides.bark', 'rings', 'birds']
    server.record = () => given(treeRecord('1', { owner: undefined }, { closed: closedOnes }))
    await show()
    expect(facts('Bağlı olduğu kayıtlar')[1]).toBe('Sahibi: KapalıGörmeye yetkiniz yok')
    expect(rows(box('Yönler'))[1]).toEqual(['Kuzey', 'KapalıGörmeye yetkiniz yok', '–boş'])
    expect(said(box('Halkalar'))).toContain('Kapalı')
    expect(said(box('Kuşlar'))).toContain('Kapalı')
  })

  it('has the rows inside the record under the names of their list', async () => {
    const rings = [{ row: 'y1', values: { width: 4 } }]
    server.record = () => given(treeRecord('1', { rings }))
    await show()
    expect(rows(box('Halkalar'))).toEqual([
      ['', 'En'],
      ['Birinci yıl', '4 mm'],
    ])
  })

  it('cuts a long row of links short, until somebody asks for the rest', async () => {
    const birds = [1, 2, 3, 4, 5, 6, 7].map((n) =>
      linkTo(`b${String(n)}`, `Kuş ${String(n)}`, { through: { nests: n } }),
    )
    server.record = (_type, id) => given(treeRecord(id, { birds: cell(...birds) }))
    await show()
    expect(box('Kuşlar').querySelectorAll('li')).toHaveLength(5)
    expect(said(box('Kuşlar').querySelector('li'))).toBe('Kuş 11')
    await click(button('Gerisini göster'))
    expect(box('Kuşlar').querySelectorAll('li')).toHaveLength(7)
    await show({ at: tree('2') })
    await settle(NEXT_WAIT_MS)
    expect(box('Kuşlar').querySelectorAll('li')).toHaveLength(5)
  })
})

describe('the tab of a group with many rows', () => {
  it('has the rows with something in them; of the others neither a name nor a button', async () => {
    await show({ tab: 'group:care' })
    expect(tabs()).toEqual(['Genel', 'Bakım1', 'Yuva', 'Bağlantılar2', 'Geçmiş'])
    expect(rows()).toEqual([
      ['', 'Oran', 'Kural', 'Rapor', 'Hasar'],
      ['prune', '%10', 'kural-1', '–boş', '–boş'],
    ])
    expect(said(container)).not.toMatch(/water|spray|feed|weed/)
    expect(query('[role="tabpanel"]').querySelectorAll('button')).toHaveLength(0)
  })

  it('says that there is nothing, or that it is closed', async () => {
    server.record = () => given(treeRecord('1', { care: {} }))
    await show({ tab: 'group:care' })
    expect(said(query('[role="tabpanel"]'))).toBe('Gösterilecek bilgi yok.')
    expect(tabs()[1]).toBe('Bakım')
    server.record = () => given(treeRecord('1', { care: undefined }, { closed: ['care'] }))
    await show({ reader: server.reader() })
    expect(said(query('[role="tabpanel"]'))).toBe('KapalıGörmeye yetkiniz yok')
  })
})

describe('a box that is folded (D14)', () => {
  const isFolded = (title: string): boolean =>
    box(title).querySelector('.record-fold')?.getAttribute('aria-expanded') === 'false'
  const NAMES = [
    ...['Bağlı olduğu kayıtlar', 'Bakıcılar', 'Yönler', 'Halkalar', 'Kuşlar'],
    ...['Öteki bilgiler', 'Ek alanlar'],
  ]

  it('has only its name, whatever stands in it; whoever pressed it stays on it', async () => {
    await show()
    expect(boxes()).toEqual(NAMES)
    for (const name of NAMES) {
      expect(isFolded(name)).toBe(false)
      await click(button(name))
      expect(document.activeElement).toBe(button(name))
      expect(said(box(name))).toBe(name)
    }
    expect(boxes()).toEqual(NAMES)
    await click(button('Yönler'))
    expect(rows(box('Yönler')).length).toBeGreaterThan(1)
    expect(said(box('Halkalar'))).toBe('Halkalar')
  })

  it('is so on the next record, on a page that is opened later, and in the other tabs', async () => {
    server.linked = () => given(linkedOf(linkedGroup('tree', 'graft_of', ['t9'])))
    await show()
    await click(button('Yönler'))
    await show({ at: tree('2') })
    await settle(NEXT_WAIT_MS)
    expect(said(box('Yönler'))).toBe('Yönler')
    await show({ tab: 'links' })
    await click(button('Bu kayda bağlananlar'))
    expect(said(box('Bu kayda bağlananlar'))).toBe('Bu kayda bağlananlar')
    await show({ tab: 'history' })
    await click(button('Değişiklikler'))
    expect(said(box('Değişiklikler'))).toBe('Değişiklikler')
    act(() => {
      root.unmount()
    })
    root = createRoot(container)
    await show()
    expect(isFolded('Değişiklikler')).toBe(true)
    await show({ tab: 'general' })
    expect(NAMES.filter(isFolded)).toEqual(['Yönler'])
  })

  it('is not for the next person at the same computer', async () => {
    await show()
    await click(button('Yönler'))
    server.card = () => given({ ...TREE_CARD, person: 'person-2' })
    await show({ reader: { ...server.reader(), person: 'person-2' } })
    expect(NAMES.filter(isFolded)).toEqual([])
    server.card = () => given(TREE_CARD)
    await show({ reader: server.reader() })
    expect(NAMES.filter(isFolded)).toEqual(['Yönler'])
  })
})

describe('a card the project has arranged', () => {
  const linkedBox = TREE_CARD.tabs[2]?.boxes[0]
  const facts = (
    id: string,
    label: string,
    ...paths: string[]
  ): CardLayout['tabs'][number]['boxes'][number] => ({
    ...{ kind: 'facts', id, label: both(label) },
    fields: paths.map((path) => fieldOf(path, path)),
  })

  const arrangedCard = (): void => {
    if (linkedBox === undefined) throw new Error('no nests')
    server.card = () =>
      given({
        ...TREE_CARD,
        tabs: [
          { id: 'general', label: null, boxes: [facts('box_1', 'Yeri', 'note'), linkedBox] },
          {
            ...{ id: 'tab_1', label: both('Bakım ve ölçü') },
            boxes: [CARE, facts('box_2', 'Ölçüler', 'height')],
          },
          { id: 'tab_2', label: both('Boy'), boxes: [facts('box_3', 'Boy', 'height')] },
          { id: 'tab_3', label: both('Boy'), boxes: [facts('box_4', 'Ölçü', 'height')] },
          { id: 'history', label: null, boxes: [] },
        ],
      })
    server.linked = () => given(linkedOf(linkedGroup('nest', 'tree', ['a'])))
  }

  it('has several boxes with their names in a tab; one alone is named where the tab says another thing', async () => {
    arrangedCard()
    await show()
    await settle(NEXT_WAIT_MS)
    expect(tabs()).toEqual(['Genel', 'Bakım ve ölçü1', 'Boy', 'Boy', 'Geçmiş'])
    expect(boxes()).toEqual(['Yeri', 'Yuva'])
    expect(rows(box('Yuva'))[1]?.[0]).toBe('no a')
    const named: (readonly string[])[] = []
    for (const tab of ['tab_1', 'tab_2', 'tab_3']) {
      await show({ tab })
      named.push(boxes())
    }
    expect(named).toEqual([['Bakım', 'Ölçüler'], [], ['Ölçü']])
  })

  it('folds each box that has its name, also one alone in its tab, and it stays so', async () => {
    arrangedCard()
    const arrows = (): readonly (string | null)[] =>
      [...container.querySelectorAll('.record-fold')].map((one) =>
        one.getAttribute('aria-expanded'),
      )
    await show({ tab: 'tab_1' })
    await click(button('Ölçüler'))
    expect(arrows()).toEqual(['true', 'false'])
    expect(said(box('Ölçüler'))).toBe('Ölçüler')
    expect(rows(box('Bakım')).length).toBeGreaterThan(1)
    await show({ tab: 'tab_2' })
    expect(arrows()).toEqual([])
    await show({ tab: 'tab_3' })
    expect(arrows()).toEqual(['true'])
    expect(said(box('Ölçü'))).not.toBe('Ölçü')
    await click(button('Ölçü'))
    expect(said(box('Ölçü'))).toBe('Ölçü')
    await show({ tab: 'tab_1' })
    expect(arrows()).toEqual(['true', 'false'])
  })
})

describe('the tabs', () => {
  it('stay from record to record; where there is none like it the first is open', async () => {
    await show({ tab: 'group:care' })
    await show({ at: tree('2') })
    const selected = (): string => said(query('[role="tab"][aria-selected="true"]'))
    // also while the other record is being read, and nothing of the one before is there
    expect(selected()).toBe('Bakım')
    expect(said(query('[role="tabpanel"]'))).toBe('')
    expect(said(query('h2'))).toBe('Kart okunuyor…')
    await settle(NEXT_WAIT_MS)
    expect(selected()).toBe('Bakım1')
    await show({ at: { type: 'grove', id: 'g' } })
    await settle(NEXT_WAIT_MS)
    expect(selected()).toBe('Genel')
    expect(props.tab).toBe('group:care')
  })

  it('keep the shell of the card while the table is read again, and nothing that was read', async () => {
    await show({ tab: 'group:care' })
    await show({ reader: null })
    expect(query('aside.record-card')).toBeDefined()
    expect(said(container)).not.toMatch(/Koru|prune|kural/)
    await show({ reader: server.reader() })
    expect(said(query('[role="tab"][aria-selected="true"]'))).toBe('Bakım1')
  })

  it('are gone through with the arrows, Home and End', async () => {
    await show()
    query('[role="tab"]').focus()
    const walked: string[] = []
    for (const key of ['ArrowRight', 'End', 'ArrowRight', 'ArrowLeft', 'Home']) {
      await press(key)
      const active = document.activeElement
      expect(active?.getAttribute('aria-selected')).toBe('true')
      walked.push(said(active))
    }
    expect(walked).toEqual(['Bakım1', 'Geçmiş', 'Genel', 'Geçmiş', 'Genel'])
    expect(all('[role="tab"][tabindex="0"]')).toHaveLength(1)
    const panel = query('[role="tabpanel"]')
    expect(panel.getAttribute('aria-labelledby')).toBe(document.activeElement?.id)
  })

  it('have the open one in sight, also one that was just made, and stay where somebody has put them', async () => {
    // Nothing is laid out here: each is 100 wide, in a row of 150.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const row = this.closest('.record-tabs')
      if (row === null) return new DOMRect()
      if (this === row) return new DOMRect(20, 0, 150, 44)
      const at = [...row.children].indexOf(this)
      return new DOMRect(20 + at * 100 - row.scrollLeft, 0, 100, 44)
    })
    await show()
    const row = query('.record-tabs')
    const last = row.children.length - 1
    expect(row.scrollLeft).toBe(0)
    await show({ tab: 'history' })
    expect(row.scrollLeft).toBe(last * 100 - 50 + 32)
    row.scrollLeft = 0
    await show()
    expect(row.scrollLeft).toBe(0)
    row.scrollLeft = 200
    await show({ tab: 'general' })
    expect(row.scrollLeft).toBeLessThanOrEqual(0)
  })
})

describe('other records', () => {
  it('open in the card with a press, and in another tab as any link of the browser', async () => {
    await show()
    expect(link('K1').getAttribute('href')).toBe('/cards/grove/grove-1')
    expect(await click(link('K1'), { ctrlKey: true })).toBe(true)
    expect(opened).toEqual([])
    expect(await click(link('K1'))).toBe(false)
    expect(opened).toEqual([{ type: 'grove', id: 'grove-1' }])
    // the link is gone with the record it stood on: the title has the focus
    await show({ at: { type: 'grove', id: 'grove-1' } })
    expect(document.activeElement).toBe(query('h2'))
  })

  it('do not take the focus from somebody who goes on in the table', async () => {
    const outside = document.createElement('button')
    document.body.append(outside)
    await show()
    await click(link('K1'))
    outside.focus()
    await show({ at: tree('2') })
    expect(document.activeElement).toBe(outside)
    outside.remove()
  })

  it('are only told where this person has no card of them', async () => {
    const general = TREE_CARD.tabs[0]
    const [parents] = general?.boxes ?? []
    if (general === undefined || parents?.kind !== 'facts') throw new Error('no box')
    const fields = parents.fields.map(({ path, label, type }) => ({ path, label, type }))
    const tabs_ = [{ ...general, boxes: [{ ...parents, fields }] }]
    server.card = () => given({ ...TREE_CARD, tabs: tabs_ })
    await show()
    expect(facts('Bağlı olduğu kayıtlar')[0]).toBe('Koru: K1')
    expect(all('a')).toHaveLength(0)
  })

  it('have the way back over the number', async () => {
    const onBack = vi.fn()
    await show({ back: { label: 'Koru / 1', onBack } })
    await click(button('Geri dön: Koru / 1'))
    expect(onBack).toHaveBeenCalledTimes(1)
  })
})

describe('the records that point to this one', () => {
  const nests = linkedGroup('nest', 'tree', ['a', 'b'], {
    count: 1000,
    isMore: true,
    hasMore: true,
  })
  const grafts = linkedGroup('tree', 'graft_of', ['t9'], { label: { tr: 'Ağaç' } })
  const reports = linkedGroup('report', 'trees', ['r1'], {
    label: { tr: 'Rapor' },
    columns: [{ path: 'result', label: { tr: 'Sonuç' }, type: 'choice', list: 'results' }],
    lists: { results: [{ id: 'good', label: { tr: 'Kabul' }, color: 'green', active: true }] },
    records: [{ id: 'r1', key: null, values: { result: 'good' }, closed: [] }],
  })

  it('stand line by line beside its own links, with what they are', async () => {
    server.linked = () => given(linkedOf(nests, grafts, reports))
    await show({ tab: 'links' })
    expect(tabs()).toEqual(['Genel', 'Bakım1', 'Yuva1.000+', 'Bağlantılar4', 'Geçmiş'])
    expect(boxes()).toEqual(['Bu kaydın bağlandıkları', 'Bu kayda bağlananlar'])
    const lines = (title: string): readonly string[] =>
      [...box(title).querySelectorAll('li')].map(said)
    expect(lines('Bu kaydın bağlandıkları')).toEqual(['K1Koru', 'B-1Bakıcılar'])
    // of a record of the same type the name of its link is known here; one without a number has that of its type
    expect(lines('Bu kayda bağlananlar')).toEqual(['no t9Ağaç, Aşısı, s-t9', 'RaporRaporKabul'])
    expect(link('no t9').getAttribute('href')).toBe('/cards/tree/t9')
    expect(query('.tag-ok').textContent).toBe('Kabul')
  })

  it('are a table in a tab of their own, which goes on when somebody asks', async () => {
    server.linked = (_type, _id, after) =>
      given(linkedOf(after === undefined ? nests : linkedGroup('nest', 'tree', ['c'])))
    await show({ tab: 'linked:nest.tree' })
    expect(rows()).toEqual([
      ['No', 'Boyut'],
      ['no a', 's-a'],
      ['no b', 's-b'],
    ])
    await click(button('Gerisini göster'))
    expect(rows()).toHaveLength(4)
    // the button is gone, and whoever pressed it goes on from there
    expect(document.activeElement).toBe(query('[role="tabpanel"]'))
    expect(all('button').some((one) => said(one).startsWith('Gerisini'))).toBe(false)
    await click(link('no c'))
    expect(opened).toEqual([{ type: 'nest', id: 'c' }])
  })

  it('may be none, or not to be had', async () => {
    await show({ tab: 'linked:nest.tree' })
    expect(said(query('[role="tabpanel"]'))).toBe('Gösterilecek kayıt yok.')
    server.linked = () => refused('network_error')
    await show({ reader: server.reader() })
    expect(said(query('[role="tabpanel"]'))).toBe('Bağlı kayıtlar okunamadı.Yeniden dene')
    server.linked = () => given(linkedOf(nests))
    await click(button('Yeniden dene'))
    expect(rows()).toHaveLength(3)
  })
})

describe('the history', () => {
  const history = page(
    [operation(2, [change('note', 'eski', 'yeni')]), operation(1, [change('note', null, 'eski')])],
    { fields: [field('note', 'Açıklama')], stamp: STAMP },
  )

  it('has the earlier numbers, and every change with its person and time', async () => {
    server.history = () => given(history)
    server.record = () =>
      given(
        treeRecord(
          '1',
          {},
          {
            previousKeys: [
              ['K0', { other: true }],
              ['K00', '1'],
            ],
          },
        ),
      )
    await show({ tab: 'history' })
    expect(boxes()).toEqual(['Önceki numaralar', 'Değişiklikler'])
    expect([...box('Önceki numaralar').querySelectorAll('li')].map(said)).toEqual([
      ...['K0 / başka taraf', 'K00 / 1'],
    ])
    expect(all('.history-block')).toHaveLength(2)
    for (const one of all('.history-block'))
      expect(said(one)).toContain('Ada Örnek25.12.2026 14:32')
    expect(all('button').some((one) => said(one) === 'Eski değeri yaz')).toBe(false)
  })

  it('writes an old value where the table can, and is read again with a later version', async () => {
    server.history = () => given(history)
    const write = vi.fn()
    await show({ tab: 'history', version: 1, restoring: { use: () => 'free' as never, write } })
    const [first] = all('.history-write')
    if (first === undefined) throw new Error('no button')
    await click(first)
    expect(write).toHaveBeenCalledWith(expect.objectContaining({ old: 'eski', now: 'yeni' }))
    server.asked.length = 0
    server.record = () => given(treeRecord('1', {}, { version: 2 }))
    await show({ version: 2 })
    expect(server.asked.filter((one) => one === 'history 1')).toHaveLength(1)
  })

  it('is not asked for before somebody opens it', async () => {
    await show()
    expect(server.asked).not.toContain('history 1')
  })
})

describe('what cannot be shown', () => {
  it('is told in a sentence that does not say which it is', async () => {
    server.record = () => refused('not_found')
    await show()
    expect(said(query('[role="alert"]'))).toBe('Bu kayıt bulunamadı ya da görme yetkiniz yok.')
    expect(all('[role="tab"]')).toHaveLength(0)
    expect(server.outdated).toBe(0)
  })

  it('can be asked for again when it was not read', async () => {
    server.record = () => refused('network_error')
    await show()
    expect(said(query('[role="alert"]'))).toBe('Kart okunamadı.Yeniden dene')
    server.record = () => given(treeRecord('1'))
    await click(button('Yeniden dene'))
    expect(said(query('h2'))).toBe('Koru / 1')
    expect(document.activeElement).toBe(query('h2'))
  })

  it('is nothing at all when it is for somebody else', async () => {
    server.card = () => given({ ...TREE_CARD, person: `not ${PERSON}` })
    await show()
    expect(container.innerHTML).toBe('')
  })

  it('is waited for in its place', async () => {
    const late = held<ReturnType<CardServer['record']>>()
    server.record = async () => late.answer
    await show()
    expect(query('[role="tabpanel"]').getAttribute('aria-busy')).toBe('true')
    // the names are there, and no dash that would say that nothing was written
    expect(facts('Öteki bilgiler')).toEqual(['Tür: ', 'Açıklama: '])
    expect(said(container)).not.toContain('–')
    late.give(given(treeRecord('1')))
    await settle()
    expect(query('[role="tabpanel"]').getAttribute('aria-busy')).toBe('false')
  })
})

describe('beside the table and on the whole screen', () => {
  it('is a region of its own, which Escape closes only from inside', async () => {
    const outside = document.createElement('button')
    document.body.append(outside)
    await show()
    expect(document.activeElement).toBe(document.body)
    outside.focus()
    await press('Escape')
    expect(closed).toBe(0)
    await show({ focus: 1 })
    expect(document.activeElement).toBe(query('h2'))
    await press('Escape')
    expect(closed).toBe(1)
    outside.remove()
  })

  it('is a window that has the focus where it has the whole screen', async () => {
    await show({ isFull: true })
    const dialog = query('dialog')
    expect(dialog.hasAttribute('open')).toBe(true)
    expect(document.activeElement).toBe(query('h2'))
    expect(document.getElementById(dialog.getAttribute('aria-labelledby') ?? '')).toBe(query('h2'))
    act(() => {
      dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    })
    expect(closed).toBe(1)
    await click(button('Kartı kapat'))
    expect(closed).toBe(2)
  })
})

it('is there in English too', async () => {
  await show({ locale: 'en', t: translator('en') })
  expect(said(query('.record-kind'))).toBe('Tree')
  expect(tabs()[0]).toBe('General')
  expect(boxes()[0]).toBe('Belongs to')
})

describe('what an upload has left on the record', () => {
  it('stands where a value would, with the reason to be read under it', async () => {
    server.record = () =>
      given(
        treeRecord(
          '1',
          { felled_why: null },
          {
            texts: { felled_why: 'iskele yok', 'keepers[1]': 'K-31', 'south.bark': '?' },
            doubts: [{ path: 'note', rule: 'tall' }],
          },
        ),
      )
    server.card = () => given({ ...TREE_CARD, doubts: { tall: both('Boy bu tür için çok.') } })
    await show()
    const marks = all('.mark').map((one) => one.title)
    expect(marks).toContain('Bu sütuna uymuyor: iskele yok')
    expect(marks).toContain('Tanımsız ya da size açık değil: K-31')
    expect(marks).toContain('Bu sütuna uymuyor: ?')
    expect(marks).toContain('Kontrol edin: Boy bu tür için çok.')
    expect(all('.mark-why').map(said)).toContain('Tanımsız ya da size açık değil')
  })
})
