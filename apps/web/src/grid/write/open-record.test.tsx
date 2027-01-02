import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NearNumbers } from '../../api/records-client.ts'
import type { ApiResult } from '../../api/contract.ts'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { column } from '../../test/grid-fixtures.ts'
import { all, cellAt, click, hand, passHold, press, query, setupGrid } from '../test-support.tsx'
import type { CellWrite } from '../types.ts'
import {
  add,
  at,
  button,
  lines,
  pressIn,
  says,
  TOTAL,
  type as typeKeys,
  typeAt,
  values,
} from './test-new-rows.ts'
import {
  GUARDS,
  nearSame,
  NOTHING_NEAR,
  openingServer,
  openingView,
  openTable,
  PARCEL_OPENS,
  PLOT_OPENS,
  PLOT_OPENS_GIVING,
  type OpeningTable,
} from './test-opening.tsx'
import { GIVING } from './test-given.ts'
import { LISTS } from './test-groups.tsx'
import { box, placeOf, settle, typeInto } from './test-table.tsx'
import { createLocks, createStorage, failure } from './test-writes.ts'

// A plot no record has yet is opened from the row its number was typed into (decision 0024, sections 10.2 to 10.6):
// asked about once, answered once, and nothing that comes late means anything else than what the person has seen.
// The names in brackets are those of the audits of the design.

setupGrid()
installDialogDouble()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
})
afterEach(() => {
  vi.useRealTimers()
})

const pass = (ms: number): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
const status = (): string => query('.grid-status').textContent
const dialog = (): HTMLDialogElement | null =>
  document.querySelector<HTMLDialogElement>('dialog.form-dialog[open]')
const inDialog = (selector: string): readonly HTMLElement[] => [
  ...(dialog()?.querySelectorAll<HTMLElement>(selector) ?? []),
]
const press_ = (name: string): void => {
  const found = inDialog('button').find((one) => one.textContent.trim() === name)
  if (found === undefined) throw new Error(`no ${name} in the window`)
  click(found)
}
const buttonsIn = (): readonly string[] => inDialog('button').map((one) => one.textContent.trim())
const field = (name: string): HTMLInputElement | HTMLSelectElement => {
  const found = inDialog('input, select').find((one) =>
    (one.getAttribute('aria-labelledby') ?? '')
      .split(' ')
      .some((id) => document.getElementById(id)?.textContent === name),
  )
  if (found === undefined) throw new Error(`no field ${name}`)
  return found as HTMLInputElement
}
function fill(name: string, value: string): void {
  const element = field(name)
  const kind = element instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called on the element
  const set = Object.getOwnPropertyDescriptor(kind.prototype, 'value')?.set
  act(() => {
    set?.call(element, value)
    element.dispatchEvent(
      new Event(kind === HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
    )
  })
}
/** As a browser does it: the first submit button of the form is pressed, or the form is sent without one. */
function enter(): void {
  const form = dialog()?.querySelector('form')
  if (form == null) throw new Error('no window')
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')
  if (submit !== null) click(submit)
  else
    act(() => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
}
const ASK = 'Yeni Bölge aç'
const cellClass = (row: number, name: string): string => at(row, name).className

/** Four rows that wait for B-9, and a fifth they stand in: it has only what came along. */
async function fourRows(options: Parameters<typeof openTable>[0] = {}): Promise<OpeningTable> {
  const woods = await openTable(options)
  add()
  typeAt(0, 'Tür', 'Meşe')
  press('Tab')
  press('Escape')
  typeAt(0, 'Bölge', 'B-9')
  press('Tab')
  typeInto('P-7')
  press('Tab')
  press('Escape')
  typeAt(0, 'Ağaç no', 'W1')
  press('Enter')
  press('Enter')
  press('Enter')
  press('Enter')
  press('Escape')
  await settle()
  return woods
}

describe('a plot that is not there', () => {
  it('is asked about once for all that wait, opens once, and each row is saved once as it stood', async () => {
    const woods = await fourRows()
    expect(status()).toContain('B-9 bulunamadı. 4 satır onu bekliyor.')
    expect(all('button').filter((one) => one.textContent === ASK)).toHaveLength(1)
    // no window by itself, and nobody was moved
    expect(dialog()).toBeNull()
    expect(woods.opened).toHaveLength(0)
    expect([0, 1, 2, 3].map((row) => says(row, 'Bölge'))).toEqual(Array(4).fill('B-9?'))
    expect(says(4, 'Bölge')).toBe('B-9?')
    expect(cellClass(0, 'Bölge')).toContain('is-asks')
    // what only waits for it is said with it, not once more
    expect(status()).not.toContain('kaydedilmedi')

    click(button(ASK) as HTMLElement)
    expect(dialog()?.querySelector('h2')?.textContent).toBe('Yeni Bölge: B-9')
    expect(dialog()?.textContent).toContain('4 satır bu numarayı bekliyor')
    expect(document.activeElement).toBe(field('Durum'))
    await pass(0)
    fill('Durum', '1')
    enter()
    await settle()
    expect(dialog()).toBeNull()
    expect(woods.server.created).toMatchObject([
      { type: 'plot', values: { plot_no: 'B-9', state: '1' } },
    ])
    expect(status()).toContain('B-9 açıldı, 4 satır ona bağlandı.')
    // its parcel is asked about next, as a question of its own
    expect(status()).toContain('P-7 bulunamadı.')
    click(button('Yeni Parsel aç') as HTMLElement)
    expect(dialog()?.textContent).toContain('Bölge B-9')
    await pass(800)
    enter()
    await settle()
    expect(woods.server.created[1]).toMatchObject({
      type: 'parcel',
      values: { parcel_no: 'P-7', plot: { id: woods.server.created[0]?.id } },
    })
    // the rows they are not in are saved
    const plot_of = { id: woods.server.created[0]?.id }
    const plot = { id: woods.server.created[1]?.id }
    expect(values(woods)).toMatchObject(
      ['W1', 'W2', 'W3', 'W4'].map((tree_no) => ({ tree_no, species: 'oak', plot_of, plot })),
    )
    expect(new Set(woods.opened.map(({ id }) => id)).size).toBe(4)
  })

  it('stops nobody who types one row after the other: Enter goes on to the number', async () => {
    await openTable()
    add()
    typeAt(0, 'Bölge', 'B-9')
    press('Tab')
    press('Escape')
    typeAt(0, 'Ağaç no', 'W1')
    // the server has said by now that it is not there
    await settle()
    expect(status()).toContain('1 satır onu bekliyor.')
    for (const no of ['W2', 'W3']) {
      press('Enter')
      await settle()
      expect(box()?.value).toBe(no)
    }
    press('Escape')
    expect(status()).toContain('2 satır onu bekliyor.')
  })

  it('no plain Enter in the table opens anything', async () => {
    const woods = await fourRows()
    click(at(0, 'Bölge'))
    press('Enter')
    press('Enter')
    await settle()
    expect(dialog()).toBeNull()
    expect(woods.server.created).toHaveLength(0)
  })

  it('two numbers are two questions, one line each in the list', async () => {
    await openTable()
    add()
    typeAt(0, 'Bölge', 'B-8')
    press('Tab')
    press('Escape')
    typeAt(0, 'Ağaç no', 'W1')
    press('Enter')
    press('Escape')
    typeAt(1, 'Bölge', 'B-9')
    press('Tab')
    press('Escape')
    typeAt(1, 'Ağaç no', 'W2')
    press('ArrowUp')
    await settle()
    const [many] = all('.write-problems.is-question')
    expect(many?.textContent).toBe('2 numara bulunamadı')
    click(many as HTMLElement)
    const said = all('.problem-line').map(({ textContent }) => textContent)
    expect(said).toHaveLength(2)
    expect(said[0]).toContain('B-8 bulunamadı. 1 satır onu bekliyor.')
    pressIn(1, ASK)
    expect(dialog()?.querySelector('h2')?.textContent).toBe('Yeni Bölge: B-9')
  })

  it('what came along with the plot before is not listed where another one is typed', async () => {
    await openTable()
    add()
    typeAt(0, 'Bölge', 'B-1')
    press('Tab')
    typeInto('P-7')
    press('Tab')
    press('Escape')
    typeAt(0, 'Ağaç no', 'W1')
    await settle()
    press('Enter')
    press('Escape')
    typeAt(1, 'Bölge', 'B-9')
    press('Tab')
    await settle()
    expect(status()).toContain('2 numara bulunamadı')
    expect(status()).not.toContain('kaydedilmedi')
    expect(says(1, 'Parsel')).toBe('')
  })

  it('a row in which something else is wrong as well is still said not to be saved', async () => {
    await openTable()
    add()
    typeAt(0, 'Bölge', 'B-9')
    press('Tab')
    press('Escape')
    click(at(-1, 'Boy'))
    await settle()
    expect(status()).toContain('B-9 bulunamadı. 1 satır onu bekliyor.')
    expect(status()).toContain('1 satır kaydedilmedi')
  })
})

describe('the window', () => {
  it('is there with the press: what is typed right after it goes whole into the first field (O2, E2)', async () => {
    const woods = await fourRows()
    let answer: (found: ApiResult<NearNumbers>) => void = () => undefined
    woods.server.answerNear = () => new Promise((resolve) => (answer = resolve))
    click(button(ASK) as HTMLElement)
    expect(box()).toBeNull()
    expect(document.activeElement).toBe(field('Durum'))
    fill('Durum', '1')
    await settle()
    // the answer comes between two letters
    await act(async () => {
      answer({ ok: true, data: nearSame('b1', 'B-09') })
      await Promise.resolve()
    })
    await settle()
    expect(document.activeElement).toBe(field('Durum'))
    expect(field('Durum').value).toBe('1')
    fill('Durum', '10')
    expect(field('Durum').value).toBe('10')
    expect(says(4, 'Bölge')).toBe('B-9?')
  })

  it.each([0, 1, 2, 3, 4])(
    'means the same whenever the similar numbers come: after %i of the keys (E2)',
    async (after) => {
      const woods = await fourRows()
      let answer: (found: ApiResult<NearNumbers>) => void = () => undefined
      woods.server.answerNear = () => new Promise((resolve) => (answer = resolve))
      click(button(ASK) as HTMLElement)
      await settle()
      const typed: readonly (() => void)[] = [
        () => {
          fill('Durum', '1')
        },
        () => {
          fill('Durum', '10')
        },
        enter,
        enter,
      ]
      for (let n = 0; n <= typed.length; n += 1) {
        if (n === after) {
          await act(async () => {
            answer({ ok: true, data: nearSame('b1', 'B-09') })
            await Promise.resolve()
          })
          await settle()
        }
        typed[n]?.()
        expect(document.activeElement).toBe(field('Durum'))
      }
      await settle()
      expect(field('Durum').value).toBe('10')
      expect(woods.server.created).toHaveLength(0)
      expect(woods.asked.names.every(({ field: path }) => path !== 'plot')).toBe(true)
      expect([0, 1, 2, 3, 4].map((row) => says(row, 'Bölge'))).toEqual(Array(5).fill('B-9?'))
    },
  )

  it('opens nothing by Enter before the similar numbers are there, and does not remember it (Y1)', async () => {
    const woods = await fourRows()
    let answer: (found: ApiResult<NearNumbers>) => void = () => undefined
    woods.server.answerNear = () => new Promise((resolve) => (answer = resolve))
    click(button(ASK) as HTMLElement)
    await settle()
    expect(dialog()?.textContent).toContain('Benzer numaralara bakılıyor')
    expect(buttonsIn()).toEqual(['Vazgeç'])
    fill('Durum', '1')
    enter()
    enter()
    await act(async () => {
      answer({ ok: true, data: nearSame('b1', 'B-09') })
      await Promise.resolve()
    })
    await settle()
    expect(woods.server.created).toHaveLength(0)
    expect(dialog()?.textContent).toContain('Bu numara programda başka yazılışla var.')
    expect(dialog()?.textContent).toContain('Durum 2')
    // and with the box there Enter neither opens nor links
    enter()
    await settle()
    expect(woods.server.created).toHaveLength(0)
    expect(status()).toContain('4 satır onu bekliyor.')
    // the button says that another one is opened all the same, and only a press on it does
    press_('Yine de yeni aç')
    await settle()
    expect(woods.server.created).toHaveLength(1)
  })

  it('waits a second for them, and what comes later changes nothing any more', async () => {
    const woods = await fourRows()
    let answer: (found: ApiResult<NearNumbers>) => void = () => undefined
    woods.server.answerNear = () => new Promise((resolve) => (answer = resolve))
    click(button(ASK) as HTMLElement)
    await pass(999)
    expect(buttonsIn()).toEqual(['Vazgeç'])
    await pass(1)
    expect(dialog()?.textContent).toContain('Benzer numaralara bakılamadı.')
    expect(buttonsIn()).toEqual(['Vazgeç', 'Aç'])
    await pass(500)
    const drawn = (): readonly string[] =>
      inDialog('.form-body p, .form-found, form > button').map(({ outerHTML }) => outerHTML)
    const before = drawn()
    await act(async () => {
      answer({ ok: true, data: nearSame('b1', 'B-09') })
      await Promise.resolve()
    })
    await settle()
    expect(drawn()).toEqual(before)
    fill('Durum', '1')
    enter()
    await settle()
    expect(woods.server.created).toHaveLength(1)
  })

  it('a button that has just come takes no press of the pointer yet', async () => {
    const woods = await fourRows()
    woods.server.answerNear = () => Promise.resolve({ ok: true, data: nearSame('b1', 'B-1') })
    click(button(ASK) as HTMLElement)
    await pass(0)
    const [use] = inDialog('.form-alike button')
    hand('click', use as HTMLElement)
    expect(dialog()).not.toBeNull()
    await pass(500)
    hand('click', use as HTMLElement)
    expect(dialog()).toBeNull()
  })

  it('pressed twice in a hurry it opens nothing that needs no more than its number', async () => {
    const woods = await openTable({
      view: openingView({
        plot: { ...PLOT_OPENS, form: { ...PLOT_OPENS.form, sections: [] } },
      }),
    })
    add()
    typeAt(0, 'Bölge', 'B-9')
    press('Tab')
    await settle()
    click(button(ASK) as HTMLElement)
    // there is no field: the title has the focus
    expect(document.activeElement?.textContent).toBe('Yeni Bölge: B-9')
    await pass(100)
    enter()
    await settle()
    expect(woods.server.created).toHaveLength(0)
    await pass(700)
    enter()
    await settle()
    expect(woods.server.created).toHaveLength(1)
  })

  it('says a number that looks like none around it, and Enter opens all the same', async () => {
    const woods = await fourRows()
    const data = { ...NOTHING_NEAR, like: 'B-1' }
    woods.server.answerNear = () => Promise.resolve({ ok: true, data })
    click(button(ASK) as HTMLElement)
    await pass(0)
    expect(dialog()?.textContent).toContain('Yakındaki numaralar şöyle: B-1.')
    fill('Durum', '1')
    enter()
    await settle()
    expect(woods.server.created).toHaveLength(1)
  })

  it('closed, it leaves them where they stood, in a row nobody has begun that is still there (O1)', async () => {
    const woods = await fourRows()
    expect(document.activeElement).toBe(at(4, 'Ağaç no'))
    click(button(ASK) as HTMLElement)
    expect(dialog()).not.toBeNull()
    await pass(0)
    press_('Vazgeç')
    await settle()
    expect(document.activeElement).toBe(at(4, 'Ağaç no'))
    expect(says(4, 'Ağaç no')).toBe('W5')
    expect(says(4, 'Bölge')).toBe('B-9?')
    expect(woods.server.created).toHaveLength(0)
    // and once more, to the end
    click(button(ASK) as HTMLElement)
    fill('Durum', '1')
    await pass(0)
    enter()
    await settle()
    expect(document.activeElement).toBe(at(4, 'Ağaç no'))
    expect(status()).toContain('B-9 açıldı, 4 satır ona bağlandı.')
    typeKeys('X9')
    expect(box()?.value).toBe('X9')
  })

  it('does not open for a number that is written over by the press on its button', async () => {
    await openTable()
    add()
    typeAt(0, 'Bölge', 'B-9')
    press('Tab')
    press('Escape')
    await settle()
    typeAt(0, 'Bölge', 'B-1')
    click(button(ASK) as HTMLElement)
    await settle()
    expect(dialog()).toBeNull()
    expect(says(0, 'Bölge')).toBe('B-1')
  })

  it('what is in an open box is written before it opens', async () => {
    await fourRows()
    typeAt(4, 'Boy', '7')
    click(button(ASK) as HTMLElement)
    expect(dialog()).not.toBeNull()
    expect(says(4, 'Boy')).toBe('7 m')
    // by which they have begun that row too
    expect(status()).toContain('5 satır onu bekliyor.')
  })
})

describe('whose the plot is', () => {
  /** With another company in the row, which somebody added to the table; `owner`: what the first one says of itself. */
  const twoCompanies = (owner?: Partial<CellWrite>): ReturnType<typeof openingView> => {
    const view = openingView()
    const columns = view.columns.map((column) =>
      column.path === 'owner'
        ? { ...column, write: { field: 'owner', required: false, ...owner } }
        : column,
    )
    const added = column('cutter', 'Kesen', 'party', {
      write: { field: 'cutter', required: false },
    })
    return { ...view, columns: [...columns, added] }
  }
  /** A new row with this company in the column, and the window its missing plot is opened in. */
  const openWith = async (view: ReturnType<typeof openingView>, name: string): Promise<void> => {
    await openTable({ view, added: new Map([['cutter', LISTS['owner'] ?? []]]) })
    add()
    typeAt(0, name, 'Orman A')
    press('Tab')
    typeAt(0, 'Bölge', 'B-9')
    press('Tab')
    await settle()
    click(button(ASK) as HTMLElement)
    await pass(0)
    expect(dialog()).not.toBeNull()
    expect(says(0, name)).toBe('Orman A')
  }

  it('is not the company of a column that was added, also when it is the only one (K50)', async () => {
    const view = twoCompanies()
    const columns = view.columns.filter(({ path }) => path !== 'owner')
    await openWith({ ...view, columns }, 'Kesen')
    expect(dialog()?.textContent).not.toContain('Satırdaki firma')
  })

  it('is not that one either beside the company of the row, which is empty', async () => {
    await openWith(twoCompanies({ owner: true }), 'Kesen')
    expect(dialog()?.textContent).not.toContain('Satırdaki firma')
  })

  it('is offered to nobody by an answer that does not say it, and the window opens all the same', async () => {
    await openWith(twoCompanies(), 'Sahibi')
    expect(dialog()?.textContent).not.toContain('Satırdaki firma')
    expect(field('Bakan').value).toBe('')
  })

  it.each([
    ['says who sees the row', openingView()],
    ['is one of two in the row', twoCompanies({ owner: true })],
  ])('is left empty, with the company to be taken by a press that %s (Y6)', async (_what, view) => {
    const woods = await openTable({ view })
    add()
    typeAt(0, 'Sahibi', 'Orman A')
    press('Tab')
    typeAt(0, 'Bölge', 'B-9')
    press('Tab')
    await settle()
    click(button(ASK) as HTMLElement)
    await pass(0)
    expect(field('Bakan').value).toBe('')
    expect(field('Diken').value).toBe('')
    expect(dialog()?.textContent).toContain('Taşeron, burada seçilmezse bu kaydı göremez.')
    const offers = inDialog('button').filter(
      (one) => one.textContent === 'Satırdaki firma: Orman A',
    )
    expect(offers).toHaveLength(2)
    click(offers[0] as HTMLElement)
    expect(field('Bakan').value).toBe('o1')
    expect(field('Diken').value).toBe('')
    // one with which others see it says so
    expect(field('Diken').textContent).toContain('Orman B (bütün taraflar görür)')
    fill('Durum', '1')
    enter()
    await settle()
    expect(woods.server.created[0]?.values).toEqual({ plot_no: 'B-9', state: '1', keeper: 'o1' })
  })

  it('not pressed, nothing is sent of a company', async () => {
    const woods = await openTable()
    add()
    typeAt(0, 'Sahibi', 'Orman A')
    press('Tab')
    typeAt(0, 'Bölge', 'B-9')
    press('Tab')
    await settle()
    click(button(ASK) as HTMLElement)
    await pass(0)
    fill('Durum', '1')
    enter()
    await settle()
    expect(woods.server.created[0]?.values).toEqual({ plot_no: 'B-9', state: '1' })
  })

  it('nothing is offered where the rows are of several companies, or nobody knows', async () => {
    await openTable()
    add()
    typeAt(0, 'Bölge', 'B-9')
    press('Tab')
    press('Escape')
    typeAt(0, 'Sahibi', 'Orman A')
    press('Tab')
    press('Escape')
    typeAt(0, 'Ağaç no', 'W1')
    press('Enter')
    press('Escape')
    typeAt(1, 'Sahibi', 'Orman C')
    press('Tab')
    await settle()
    click(button(ASK) as HTMLElement)
    expect(dialog()?.textContent).toContain('2 satır')
    expect(dialog()?.textContent).not.toContain('Satırdaki firma')
  })

  it('is said and closed for whoever opens only their own, without advice', async () => {
    const preset = { path: 'keeper', value: 'o3', locked: true } as const
    const woods = await openTable({ view: openingView({ plot: { ...PLOT_OPENS, preset } }) })
    add()
    typeAt(0, 'Bölge', 'B-9')
    press('Tab')
    await settle()
    click(button(ASK) as HTMLElement)
    await pass(0)
    expect(dialog()?.textContent).toContain('Bakan Orman C')
    expect(() => field('Bakan')).toThrow()
    expect(dialog()?.textContent).not.toMatch(/Satırdaki firma|göremez/)
    fill('Durum', '1')
    enter()
    await settle()
    expect(woods.server.created[0]?.values).toMatchObject({ keeper: 'o3' })
  })
})

describe('the one that is there', () => {
  it('is taken for all that wait, and what came along with it stays (Y4)', async () => {
    const woods = await openTable()
    woods.server.answerNear = () => Promise.resolve({ ok: true, data: nearSame('b1', 'B-1') })
    add()
    typeAt(0, 'Bölge', 'B1')
    press('Tab')
    press('Escape')
    typeAt(0, 'Boy', '8')
    press('Tab')
    press('Escape')
    typeAt(0, 'Ağaç no', 'W1')
    press('Enter')
    press('Enter')
    press('Escape')
    await settle()
    const asked = woods.asked.names.length
    click(button(ASK) as HTMLElement)
    await pass(0)
    press_('Var olanı kullan')
    await settle()
    expect(dialog()).toBeNull()
    expect(woods.asked.names).toHaveLength(asked)
    expect([0, 1].map((row) => says(row, 'Bölge'))).toEqual(['B-1', 'B-1'])
    expect([0, 1].map((row) => says(row, 'Boy'))).toEqual(['8 m', '8 m'])
    expect(status()).toContain('2 satır B-1 kaydına bağlandı.')
    click(at(-1, 'Boy'))
    await settle()
    expect(values(woods)).toMatchObject([
      { tree_no: 'W1', plot_of: { id: 'b1' }, height: 8 },
      { tree_no: 'W2', plot_of: { id: 'b1' }, height: 8 },
    ])
    expect(woods.server.created).toHaveLength(0)
  })
})

describe('the one that stood there before', () => {
  it('is meant after all, while the row is on its way: what came along with it is there again', async () => {
    let isLate = false
    let answer = (): void => undefined
    const woods = await openTable({
      beforeNew: () =>
        isLate
          ? new Promise((resolve) => {
              answer = resolve
            })
          : Promise.resolve(),
    })
    woods.server.answerNear = () => Promise.resolve({ ok: true, data: nearSame('b1', 'B-1') })
    add()
    typeAt(0, 'Bölge', 'B-1')
    press('Tab')
    press('Escape')
    typeAt(0, 'Boy', '6')
    press('Tab')
    press('Escape')
    typeAt(0, 'Ağaç no', 'W1')
    press('Enter')
    press('Escape')
    await settle()
    isLate = true
    click(at(1, 'Ağaç no'))
    press('Enter')
    press('Enter')
    await settle()
    press('Escape')
    expect(values(woods)[1]).toMatchObject({ tree_no: 'W2', plot_of: { id: 'b1' }, height: 6 })
    typeAt(1, 'Bölge', 'B1')
    press('Tab')
    press('Escape')
    await settle()
    expect([says(1, 'Bölge'), says(1, 'Boy')]).toEqual(['B1?', ''])
    click(button(ASK) as HTMLElement)
    await pass(0)
    press_('Var olanı kullan')
    await settle()
    // The row was sent with it, and nothing takes it out again.
    expect([says(1, 'Bölge'), says(1, 'Boy')]).toEqual(['B-1', '6 m'])
    answer()
    await settle()
    expect([says(1, 'Bölge'), says(1, 'Boy')]).toEqual(['B-1', '6 m'])
    expect(woods.sent).toEqual([])
  })
})

// Decision 251: what was not on the screen is not saved before they have been in the row (new-rows-random, 277).
describe('the plot before is chosen again for a row that was left', () => {
  const BACK = 'Bu değer önceki satırdan geri geldi.'
  /** The second row had B-1 and its height; another number was typed, and the height is not shown beside it. */
  async function leftRow(): Promise<OpeningTable> {
    const woods = await openTable()
    woods.server.answerNear = () => Promise.resolve({ ok: true, data: nearSame('b1', 'B-1') })
    add()
    typeAt(0, 'Bölge', 'B-1')
    press('Tab')
    press('Escape')
    typeAt(0, 'Boy', '6')
    press('Tab')
    press('Escape')
    typeAt(0, 'Ağaç no', 'W1')
    press('Enter')
    press('Escape')
    await settle()
    typeAt(1, 'Bölge', 'B1')
    press('Tab')
    press('Escape')
    click(at(-1, 'Boy'))
    await settle()
    expect([says(1, 'Bölge'), says(1, 'Boy')]).toEqual(['B1?', ''])
    click(button(ASK) as HTMLElement)
    await pass(0)
    press_('Var olanı kullan')
    await settle()
    return woods
  }

  it('what came along is back, the row waits and says why, and Enter in it saves it', async () => {
    const woods = await leftRow()
    expect(says(1, 'Bölge')).toBe('B-1')
    expect(says(1, 'Boy')).toContain('6')
    expect(values(woods)).toHaveLength(1)
    expect(lines().join()).toContain(BACK)
    await pass(60_000)
    expect(values(woods)).toHaveLength(1)
    click(at(1, 'Ağaç no'))
    await settle()
    expect(values(woods)).toHaveLength(1)
    press('Enter')
    press('Enter')
    await settle()
    expect(values(woods)[1]).toMatchObject({ tree_no: 'W2', plot_of: { id: 'b1' }, height: 6 })
    expect(document.body.textContent).not.toContain(BACK)
  })

  it('typed over, it is theirs, and the row is saved with that', async () => {
    const woods = await leftRow()
    typeAt(1, 'Boy', '7')
    press('Tab')
    press('Escape')
    click(at(-1, 'Boy'))
    await settle()
    expect(values(woods)[1]).toMatchObject({ plot_of: { id: 'b1' }, height: 7 })
    expect(document.body.textContent).not.toContain(BACK)
  })
})

describe('somebody else was faster', () => {
  it('the rows are linked to theirs, and what was not used is said (key_taken)', async () => {
    const woods = await fourRows()
    click(button(ASK) as HTMLElement)
    fill('Durum', '1')
    await pass(0)
    woods.server.byOther('plot', { id: 'theirs', number: 'B-9', values: { state: '2' } })
    enter()
    await settle()
    expect(dialog()).toBeNull()
    expect(status()).toContain('B-9 az önce açılmış; satırlar ona bağlandı.')
    expect(status()).toContain('Yazdığınız Durum 1 kullanılmadı, kayıtta 2 yazıyor.')
    expect(woods.server.created).toHaveLength(1)
    expect(says(0, 'Bölge')).toBe('B-9')
  })

  it('with one this person does not see the window stays, and says no more than that', async () => {
    const woods = await fourRows()
    click(button(ASK) as HTMLElement)
    fill('Durum', '1')
    await pass(0)
    woods.server.byOther('plot', { id: 'theirs', number: 'B-9', isHidden: true })
    enter()
    await settle()
    expect(dialog()?.textContent).toContain('Bu numara kullanılıyor.')
    expect(field('Durum').value).toBe('1')
    expect(status()).toContain('4 satır onu bekliyor.')
  })

  it('whoever opens none has the words of today, and one press looks for all of them', async () => {
    const made = openingServer()
    const woods = await fourRows({ made, view: openingView({ plot: null, parcel: null }) })
    expect(button(ASK)).toBeUndefined()
    expect(cellClass(0, 'Bölge')).toContain('is-refused')
    expect(lines()[0]).toContain('Bölge: bu numarada kayıt yok ya da size açık değil.')
    pressIn(0, 'Yeniden ara')
    await settle()
    expect(status()).toContain('B-9 hâlâ bulunamadı.')
    made.server.byOther('plot', { id: 'b9', number: 'B-9' })
    made.server.byOther('parcel', { id: 'p7', number: 'P-7', on: 'b9' })
    pressIn(0, 'Yeniden ara')
    await settle()
    expect(status()).toContain('4 satır B-9 kaydına bağlandı.')
    expect(woods.opened).toHaveLength(4)
    expect(woods.server.created).toHaveLength(0)
  })
})

describe('an answer that is lost', () => {
  it('is asked for again with the same request, and opens no second one', async () => {
    const woods = await fourRows()
    woods.server.afterNew = () => Promise.resolve(failure('network_error'))
    click(button(ASK) as HTMLElement)
    fill('Durum', '1')
    await pass(0)
    enter()
    await settle()
    expect(dialog()?.textContent).toContain('kaydedilip kaydedilmediği bilinmiyor')
    woods.server.afterNew = (answer) => Promise.resolve(answer)
    enter()
    await settle()
    const [first, second, ...more] = woods.server.created
    expect(more).toHaveLength(0)
    expect([second?.requestId, second?.id]).toEqual([first?.requestId, first?.id])
    expect(woods.server.added.get('plot_of')).toHaveLength(1)
    expect(status()).toContain('B-9 açıldı, 4 satır ona bağlandı.')
  })

  it('closed without knowing, all are looked up again: opened after all, they are linked', async () => {
    const woods = await fourRows()
    woods.server.afterNew = () => Promise.resolve(failure('network_error'))
    click(button(ASK) as HTMLElement)
    fill('Durum', '1')
    await pass(0)
    enter()
    await settle()
    press_('Vazgeç')
    press_('Kapat')
    await settle()
    expect(dialog()).toBeNull()
    expect(status()).toContain('4 satır B-9 kaydına bağlandı.')
  })

  it('and refused the next time it is still not known: all are looked up again when it is closed', async () => {
    const woods = await fourRows()
    woods.server.afterNew = () => Promise.resolve(failure('network_error'))
    click(button(ASK) as HTMLElement)
    fill('Durum', '1')
    await pass(0)
    enter()
    await settle()
    woods.server.answerNew = () => Promise.resolve(failure('service_busy'))
    enter()
    await settle()
    press_('Vazgeç')
    press_('Kapat')
    await settle()
    expect(status()).toContain('4 satır B-9 kaydına bağlandı.')
    // "Undo" does not go past it: it may be what they did last
    expect(woods.writes.seen().undoIn(openingView().id).canUndo).toBe(true)
  })

  it('and changed meanwhile, the first one stands: the rows go to it (id_taken)', async () => {
    const woods = await fourRows()
    woods.server.afterNew = () => Promise.resolve(failure('network_error'))
    click(button(ASK) as HTMLElement)
    fill('Durum', '1')
    await pass(0)
    enter()
    await settle()
    woods.server.afterNew = (answer) => Promise.resolve(answer)
    fill('Durum', '3')
    enter()
    await settle()
    expect(dialog()).toBeNull()
    expect(status()).toContain('Yazdığınız Durum 3 kullanılmadı, kayıtta 1 yazıyor.')
    expect(woods.server.added.get('plot_of')).toHaveLength(1)
  })
})

it('opened and not seen by whoever opened it: nothing is linked, and nothing is offered again (O8)', async () => {
  const woods = await fourRows()
  woods.server.answerNew = ({ id }) => {
    woods.server.byOther('plot', { id, number: 'B-9', isHidden: true })
    return Promise.resolve({
      ok: true,
      data: { operationId: 'op', record: null, warnings: [] },
    })
  }
  click(button(ASK) as HTMLElement)
  fill('Durum', '1')
  await pass(0)
  enter()
  await settle()
  expect(status()).toContain('B-9 açıldı, ama size açık değil; satırlar bağlanamadı.')
  expect(button(ASK)).toBeUndefined()
  expect(cellClass(0, 'Bölge')).toContain('is-refused')
})

describe('the list of the cell', () => {
  it('has it where it is empty: reached with the arrow, and never by Enter alone', async () => {
    const woods = await openTable()
    add()
    typeAt(0, 'Bölge', 'B')
    await pass(250)
    // there are some that begin so
    expect(all('.cell-list li').map((one) => one.textContent)).toHaveLength(2)
    expect(all('.cell-list li.is-new')).toHaveLength(0)
    typeInto('B-9')
    await pass(250)
    expect(all('.cell-list li').map((one) => one.textContent)).toEqual(['Yeni Bölge aç: B-9'])
    expect(all('.cell-list li.is-marked')).toHaveLength(0)
    press('ArrowDown')
    expect(all('.cell-list li.is-marked')).toHaveLength(1)
    press('Enter')
    // the cell is left in the way it always is, and the window is there before the next key
    expect(box()).toBeNull()
    expect(dialog()?.querySelector('h2')?.textContent).toBe('Yeni Bölge: B-9')
    expect(document.activeElement).toBe(field('Durum'))
    fill('Durum', '1')
    await pass(0)
    enter()
    await settle()
    expect(says(0, 'Bölge')).toBe('B-9')
    expect(document.activeElement).toBe(at(0, 'Bölge'))
    expect(woods.server.created).toHaveLength(1)
  })

  it('Enter without the arrow looks the number up as always', async () => {
    const woods = await openTable()
    add()
    typeAt(0, 'Bölge', 'B-9')
    await pass(250)
    press('Enter')
    await settle()
    expect(dialog()).toBeNull()
    expect(woods.server.created).toHaveLength(0)
  })
})

describe('a parcel, which stands on a plot', () => {
  const row = async (parcel: string, options = {}): Promise<OpeningTable> => {
    const woods = await openTable(options)
    add()
    typeAt(0, 'Bölge', 'B-1')
    press('Tab')
    typeInto(parcel)
    press('Tab')
    press('Escape')
    await settle()
    return woods
  }

  it.each([
    ['P-7', 'P-7'],
    ['B-1/P-7', 'P-7'],
    ['b-1 / P-7', 'P-7'],
  ])('typed as %s is opened as %s', async (typed, number) => {
    const woods = await row(typed)
    expect(status()).toContain(`${number} bulunamadı.`)
    click(button('Yeni Parsel aç') as HTMLElement)
    await settle()
    expect(woods.server.near[0]).toMatchObject({
      near: { text: number, with: { plot_of: 'b1' } },
    })
  })

  it('of another plot is no question of this row', async () => {
    await row('B-2/P-7')
    expect(button('Yeni Parsel aç')).toBeUndefined()
    expect(cellClass(0, 'Parsel')).toContain('is-refused')
  })

  it('and a plot may have the stroke in its number (O9)', async () => {
    await openTable()
    add()
    typeAt(0, 'Bölge', 'B/9')
    press('Tab')
    await settle()
    click(button(ASK) as HTMLElement)
    expect(dialog()?.querySelector('h2')?.textContent).toBe('Yeni Bölge: B/9')
  })

  it('is looked for by itself beside another plot that is typed, and asked about only there (O6)', async () => {
    await row('P-3')
    expect(status()).toContain('P-3 bulunamadı.')
    typeAt(0, 'Bölge', 'B-2')
    press('Tab')
    press('Escape')
    // that plot has a P-3: there is nothing to be opened
    expect(button('Yeni Parsel aç')).toBeUndefined()
    await settle()
    expect(cellClass(0, 'Parsel')).not.toMatch(/is-(asks|refused)/)
    expect(status()).not.toContain('bulunamadı')
  })
})

describe('a parcel that was found, and its row has another plot since (decision 0024, section 10.13)', () => {
  /** As the server has it: a parcel stands on its plot. */
  const misfit =
    ({ added }: OpeningTable['server']) =>
    (values: Readonly<Record<string, unknown>>): object | undefined => {
      const [plot, ground] = ['plot', 'plot_of'].map(
        (name) => (values[name] as { readonly id?: string } | undefined)?.id,
      )
      const all = [...(LISTS['plot'] ?? []), ...(added.get('plot') ?? [])]
      const of = all.find(({ id }) => id === plot)?.of
      const fields = ['plot', 'plot_of'].map((path) => ({ path, code: 'link_mismatch' }))
      return of === undefined || of === ground
        ? undefined
        : { code: 'validation_failed', recordRefusal: { fields } }
    }
  /** W1 with this plot and this parcel, both of which are there. */
  async function w1(plot: string, parcel: string, options: object = {}): Promise<OpeningTable> {
    const made = openingServer()
    const woods = await openTable({ made, refusesNew: misfit(made.server), ...options })
    add()
    typeInto('W1')
    press('Tab')
    press('Escape')
    typeAt(0, 'Tür', 'Meşe')
    press('Tab')
    press('Escape')
    typeAt(0, 'Bölge', plot)
    press('Tab')
    typeInto(parcel)
    press('Tab')
    press('Escape')
    await settle()
    return woods
  }
  const another = async (plot: string): Promise<void> => {
    typeAt(0, 'Bölge', plot)
    press('Tab')
    press('Escape')
    await settle()
  }
  const chosen = async (name: string, text: string): Promise<void> => {
    typeAt(0, name, text)
    await pass(250)
    press('ArrowDown')
    press('Tab')
    press('Escape')
    await settle()
  }
  const elsewhere = async (): Promise<void> => {
    click(cellAt(TOTAL - 1, placeOf('Boy')))
    await settle()
  }

  it('is looked for in that one by its name, and the row is saved with that', async () => {
    const woods = await w1('B-1', 'P-1')
    await another('B-2')
    expect(says(0, 'Parsel')).toBe('P-1')
    await elsewhere()
    expect(values(woods)).toMatchObject([{ plot_of: { id: 'b2' }, plot: { id: 'p21' } }])
    expect(lines()).toHaveLength(0)
  })

  it('and the row waits for that also when they have left it before the plot was known', async () => {
    const held: (() => void)[] = []
    let isSlow = false
    const beforeNames = (): Promise<void> =>
      isSlow
        ? new Promise((resolve) => {
            held.push(resolve)
          })
        : Promise.resolve()
    const woods = await w1('B-1', 'P-1', { beforeNames })
    isSlow = true
    await another('B-2')
    await elsewhere()
    held.shift()?.()
    await settle()
    // the plot is known, and its parcel is still asked for
    expect(values(woods)).toHaveLength(0)
    isSlow = false
    held.shift()?.()
    await settle()
    expect(values(woods)).toMatchObject([{ plot_of: { id: 'b2' }, plot: { id: 'p21' } }])
  })

  it('and is asked about where that one has none: it can be opened (O1)', async () => {
    const woods = await w1('B-2', 'P-3')
    await another('B-9')
    click(button(ASK) as HTMLElement)
    fill('Durum', '1')
    await pass(0)
    enter()
    await settle()
    expect(says(0, 'Parsel')).toBe('P-3?')
    expect(status()).toContain('P-3 bulunamadı.')
    click(button('Yeni Parsel aç') as HTMLElement)
    await pass(800)
    enter()
    await settle()
    expect(status()).toContain('P-3 açıldı')
    await elsewhere()
    const [plot, parcel] = woods.server.created
    expect(values(woods)).toMatchObject([{ plot_of: { id: plot?.id }, plot: { id: parcel?.id } }])
  })

  it('chosen from the list it is looked for by the name it had there', async () => {
    const woods = await w1('B-1', 'P-1')
    await chosen('Parsel', 'P-2')
    await another('B-2')
    expect(says(0, 'Parsel')).toBe('P-2?')
    await elsewhere()
    expect(values(woods)).toHaveLength(0)
    // without the keys: Esc would leave the text that is not there
    typeAt(0, 'Bölge', 'B-1')
    await elsewhere()
    expect(values(woods)).toMatchObject([{ plot_of: { id: 'b1' }, plot: { id: 'p12' } }])
  })

  it('a late answer of the name before is not taken for the one that was chosen since', async () => {
    const held: (() => void)[] = []
    let isSlow = false
    const beforeNames = (): Promise<void> =>
      isSlow
        ? new Promise((resolve) => {
            held.push(resolve)
          })
        : Promise.resolve()
    const woods = await w1('B-1', 'P-1', { beforeNames })
    isSlow = true
    // P-1 is asked for beside B-2, and nothing comes back yet
    await chosen('Bölge', 'B-2')
    expect(held).toHaveLength(1)
    await chosen('Parsel', 'P-3')
    await chosen('Bölge', 'B-1')
    await chosen('Bölge', 'B-2')
    expect(says(0, 'Parsel')).toBe('P-3')
    isSlow = false
    held.shift()?.()
    await settle()
    await elsewhere()
    expect(values(woods)).toMatchObject([{ plot_of: { id: 'b2' }, plot: { id: 'p23' } }])
  })

  it('stays the record it was while the row has no plot, and beside the same one again', async () => {
    const woods = await w1('B-1', 'P-1')
    const asked = woods.asked.names.length
    click(at(0, 'Bölge'))
    press('Delete')
    await settle()
    expect(says(0, 'Parsel')).toBe('P-1')
    expect(woods.asked.names).toHaveLength(asked)
    await another('B-2')
    await elsewhere()
    expect(values(woods)).toMatchObject([{ plot_of: { id: 'b2' }, plot: { id: 'p21' } }])
  })

  it('is known to be of the plot before also when the page was loaded again', async () => {
    const tab = { storage: createStorage(), locks: createLocks() }
    const before = await w1('B-1', 'P-1', { tab })
    // without a number it waits for them
    click(at(0, 'Ağaç no'))
    press('Delete')
    await settle()
    window.dispatchEvent(new Event('pagehide'))
    before.stores.stop()
    tab.locks.releaseAll()
    const woods = await openTable({ tab })
    // down to the rows under the list
    add()
    press('Escape')
    await another('B-2')
    expect(values(woods)).toHaveLength(0)
    typeAt(0, 'Ağaç no', 'W1')
    await elsewhere()
    expect(values(woods)).toMatchObject([{ plot_of: { id: 'b2' }, plot: { id: 'p21' } }])
  })

  it('goes along by its name where the plot of the row before is not saved yet', async () => {
    const woods = await w1('B-1', 'P-1')
    await elsewhere()
    expect(values(woods)).toHaveLength(1)
    // W1 is a record by now, and its other plot waits
    woods.answer = { code: 'network_error' }
    await another('B-2')
    expect(woods.sent).toHaveLength(1)
    woods.answer = null
    click(at(0, 'Ağaç no'))
    for (let i = 0; i < 4; i += 1) press('Enter')
    press('Escape')
    await settle()
    expect([says(1, 'Bölge'), says(1, 'Parsel')]).toEqual(['B-2', 'P-1'])
    await elsewhere()
    await act(() => woods.clock.pass(20_000))
    await settle()
    expect(values(woods).at(-1)).toMatchObject({ plot_of: { id: 'b2' }, plot: { id: 'p21' } })
  })

  it('a row the server has refused is asked about like any other', async () => {
    const fields = ['plot', 'plot_of'].map((path) => ({ path, code: 'link_mismatch' }))
    await openTable({
      refusesNew: () => ({ code: 'validation_failed', recordRefusal: { fields } }) as object,
    })
    add()
    typeInto('W1')
    press('Tab')
    press('Escape')
    typeAt(0, 'Bölge', 'B-1')
    press('Tab')
    typeInto('P-1')
    press('Tab')
    press('Escape')
    typeAt(0, 'Tür', 'Meşe')
    press('Tab')
    press('Escape')
    await elsewhere()
    expect(cellClass(0, 'Bölge')).toContain('is-refused')
    typeAt(0, 'Parsel', 'P-7')
    press('Tab')
    press('Escape')
    await settle()
    expect(cellClass(0, 'Parsel')).toContain('is-asks')
    expect(button('Yeni Parsel aç')).toBeDefined()
  })
})

it('undone in this order: the row, then the plot, by its own name and not as a row (Y5)', async () => {
  const woods = await openTable()
  add()
  typeAt(0, 'Bölge', 'B-9')
  press('Tab')
  press('Escape')
  typeAt(0, 'Ağaç no', 'W1')
  press('ArrowUp')
  await settle()
  click(button(ASK) as HTMLElement)
  fill('Durum', '1')
  await pass(0)
  enter()
  await settle()
  expect(woods.opened).toHaveLength(1)
  press('z', { ctrlKey: true })
  const question = (): string => document.querySelector('dialog[open]')?.textContent ?? ''
  expect(question()).toContain('W1 silinsin mi?')
  // what was said of the plot is not so any more
  expect(status()).not.toContain('bağlandı')
  passHold()
  click(
    [...document.querySelectorAll('dialog[open] button')].find(
      (one) => one.textContent === 'Kaydı sil',
    ) as HTMLElement,
  )
  await settle()
  press('z', { ctrlKey: true })
  expect(question()).toContain('B-9 silinsin mi?')
  expect(question()).toContain('Son yaptığınız, B-9 numaralı kaydı açmaktı (Bölge).')
  expect(question()).not.toContain('satır')
})

it('the cell of a row of the list goes back before the plot it was linked to as well', async () => {
  const woods = await openTable()
  click(cellAt(2, placeOf('Bölge')))
  typeKeys('B-9')
  press('Tab')
  press('Escape')
  await settle()
  click(button(ASK) as HTMLElement)
  fill('Durum', '1')
  await pass(0)
  enter()
  await settle()
  expect(status()).toContain('B-9 açıldı, 1 satır ona bağlandı.')
  const cell = (): string => cellAt(2, placeOf('Bölge')).textContent
  expect(cell()).toBe('B-9')
  press('z', { ctrlKey: true })
  expect(document.querySelector('dialog[open]')).toBeNull()
  await settle()
  expect(cell()).toBe('B-1')
  expect(status()).toContain('Geri alındı.')
  expect(status()).not.toContain('bağlandı')
  press('z', { ctrlKey: true })
  expect(document.querySelector('dialog[open]')?.textContent).toContain('B-9 silinsin mi?')
  expect(woods.undone).toHaveLength(1)
})

it.each([
  ['the number, where it can be opened', {}, 'Ağaç no'],
  ['what is wrong, where nothing opens it', { plot: null, parcel: null }, 'Bölge'],
] as const)('back in a row nobody has begun they stand on %s', async (_where, opens, column) => {
  await fourRows({ view: openingView(opens) })
  click(at(4, 'Boy'))
  add()
  expect(at(4, column).contains(document.activeElement)).toBe(true)
})

it('a row that is not saved yet keeps the plot from being undone', async () => {
  const woods = await openTable()
  add()
  typeAt(0, 'Bölge', 'B-9')
  press('Tab')
  press('Escape')
  await settle()
  click(button(ASK) as HTMLElement)
  fill('Durum', '1')
  await pass(0)
  enter()
  await settle()
  press('z', { ctrlKey: true })
  await settle()
  expect(document.querySelector('dialog[open]')).toBeNull()
  expect(status()).toContain('Bu satır henüz kaydedilmedi.')
  expect(woods.undone).toHaveLength(0)
})

it('nothing says that it can be opened where nothing opens it from here', async () => {
  await openTable({ view: openingView({ plot: null, parcel: PARCEL_OPENS }) })
  add()
  typeAt(0, 'Bölge', 'B-9')
  await pass(250)
  expect(all('.cell-list li')).toHaveLength(0)
})

describe('what a new plot gives to the trees that wait for it (decision 0024, section 10.3)', () => {
  const GIVEN = ['Boy', 'Bakan'] as const
  const opening = async (): Promise<OpeningTable> => {
    const woods = await openTable({
      made: openingServer(new Map([['keeper', GUARDS]])),
      view: openingView({ plot: PLOT_OPENS_GIVING, view: GIVING }),
    })
    add()
    typeAt(0, 'Bölge', 'B-9')
    press('Tab')
    press('Escape')
    typeAt(0, 'Ağaç no', 'W1')
    press('Enter')
    press('Enter')
    press('Escape')
    await settle()
    click(button(ASK) as HTMLElement)
    await pass(800)
    fill('Durum', '1')
    return woods
  }
  const given = (row: number): readonly string[] => GIVEN.map((name) => says(row, name))

  it('is asked after what is needed, may be left empty, and comes to every row that waits', async () => {
    const woods = await opening()
    expect(inDialog('.form-label').map((one) => one.textContent)).toEqual([
      ...['Durum', 'Boyları', 'Korucu', 'Bakan', 'Diken'],
    ])
    expect(
      inDialog('.form-name').filter((one) => one.textContent.includes('zorunlu')),
    ).toHaveLength(1)
    fill('Boyları', '14')
    fill('Korucu', 'h-1')
    enter()
    await settle()
    expect(dialog()).toBeNull()
    expect(woods.server.looked).toEqual([
      { field: 'guard', person: 'person-1', resolve: [{ text: 'h-1' }] },
    ])
    expect(woods.server.created.map((one) => one.values)).toEqual([
      { plot_no: 'B-9', state: '1', tall: 14, guard: { id: 'h1' } },
    ])
    expect([given(0), given(1)]).toEqual([
      ['14 m', 'H-1'],
      ['14 m', 'H-1'],
    ])
    click(cellAt(TOTAL - 1, placeOf('Boy')))
    await settle()
    expect(values(woods)[0]).toMatchObject({ tree_no: 'W1', height: 14, keeper: { id: 'h1' } })
  })

  it('left empty it is not sent, nothing is looked up, and the rows have nothing of it', async () => {
    const woods = await opening()
    enter()
    await settle()
    expect(dialog()).toBeNull()
    expect(woods.server.looked).toEqual([])
    expect(woods.server.created.map((one) => one.values)).toEqual([{ plot_no: 'B-9', state: '1' }])
    expect(given(0)).toEqual(['', ''])
  })

  it.each([
    ['is not there', 'H-9', 'Bu numarada kayıt yok ya da size açık değil.'],
    ['fits two', 'H-2', 'Bu numaraya birden çok kayıt uyuyor.'],
  ])('a number that %s is said at its field, and opens nothing', async (_what, text, said) => {
    const woods = await opening()
    fill('Boyları', '14')
    fill('Korucu', text)
    enter()
    await settle()
    expect(woods.server.created).toEqual([])
    expect(
      inDialog('.field-error')
        .map((one) => one.textContent)
        .join(),
    ).toContain(said)
    expect(document.activeElement).toBe(field('Korucu'))
    expect(field('Boyları').value).toBe('14')
    // nobody has to know it: without it the plot is opened
    fill('Korucu', '')
    enter()
    await settle()
    expect(dialog()).toBeNull()
    expect(woods.server.created.map((one) => one.values)).toEqual([
      { plot_no: 'B-9', state: '1', tall: 14 },
    ])
  })

  it('nobody can be asked: nothing was sent, and they are told no other thing', async () => {
    const woods = await opening()
    woods.server.answerLink = () => Promise.resolve(false)
    fill('Korucu', 'H-1')
    enter()
    await settle()
    expect(woods.server.created).toEqual([])
    expect(dialog()?.textContent).toContain('Bu numara aranamadı.')
    expect(dialog()?.textContent).not.toContain('bilinmiyor')
    woods.server.answerLink = () => Promise.resolve(true)
    enter()
    await settle()
    expect(woods.server.created).toHaveLength(1)
    expect(given(0)).toEqual(['', 'H-1'])
  })

  it.each([
    ['nobody can be asked', 'H-1', 'Bu numara aranamadı.'],
    ['it is not there', 'H-9', 'Bu numarada kayıt yok ya da size açık değil.'],
  ])(
    'sent before without an answer, and now %s: it is still not known, and never said not to be saved',
    async (_what, text, said) => {
      const woods = await opening()
      woods.server.afterNew = () => Promise.resolve(failure('network_error'))
      fill('Korucu', 'H-1')
      enter()
      await settle()
      expect(dialog()?.textContent).toContain('kaydedilip kaydedilmediği bilinmiyor')
      woods.server.answerLink = () => Promise.resolve(text === 'H-9')
      fill('Korucu', text)
      enter()
      await settle()
      expect(woods.server.created).toHaveLength(1)
      expect(dialog()?.textContent).toContain(said)
      expect(dialog()?.textContent).toContain('kaydedilip kaydedilmediği bilinmiyor')
      expect(dialog()?.textContent).not.toContain('Kaydedilemedi')
      // the same request finds it out
      woods.server.answerLink = () => Promise.resolve(true)
      woods.server.afterNew = (answer) => Promise.resolve(answer)
      fill('Korucu', 'H-1')
      enter()
      await settle()
      expect(dialog()).toBeNull()
      expect(woods.server.added.get('plot_of')).toHaveLength(1)
      expect(given(0)).toEqual(['', 'H-1'])
    },
  )

  it.each([
    ['the same', { tall: 14, guard: { id: 'h1' } }, []],
    [
      'another one',
      { tall: 15, guard: { id: 'h2' } },
      [
        'Yazdığınız Boyları 14 kullanılmadı, kayıtta 15 yazıyor.',
        'Yazdığınız Korucu h-1 kullanılmadı, kayıtta H-2 yazıyor.',
      ],
    ],
    ['none', { tall: 14 }, ['Yazdığınız Korucu h-1 kullanılmadı, kayıtta boş.']],
  ] as const)(
    'somebody was faster and has %s: the rows have what stands there',
    async (_what, theirs, said) => {
      const woods = await opening()
      woods.server.byOther('plot', {
        ...{ id: 'theirs', number: 'B-9', values: { state: '1', ...theirs } },
      })
      fill('Boyları', '14')
      fill('Korucu', 'h-1')
      enter()
      await settle()
      expect(dialog()).toBeNull()
      for (const text of said) expect(status()).toContain(text)
      if (said.length === 0) expect(status()).not.toContain('kullanılmadı')
      expect(says(0, 'Boy')).toBe(`${String(theirs.tall)} m`)
    },
  )
})
