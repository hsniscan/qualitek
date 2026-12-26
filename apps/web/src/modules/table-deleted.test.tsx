import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { messages } from '../messages.ts'
import '../record-acts/acts.ts'
import { at, openShell, withMenu } from '../shell/test-support.ts'
import { OPEN_MS, WAIT_MS } from '../standing/standing-run.ts'
import { menuModule, named, PROJECT_1, type MenuFixture } from '../test/fixtures.ts'
import {
  button,
  click,
  fail,
  gate,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { HOLD_MS } from '../ui/hold.ts'

// "Silinenler" (decision 0023, NK-3 §3), in the page and from made-up answers: who has the button, what stands in the
// window, and what is said of a record that comes back or does not. When what is sent is in
// record-acts/restoring-run.test.ts, which records are read in record-acts/bin-list.test.ts.

const getContainer = setupDom()
layOutGrids()

const under = `/api/projects/${PROJECT_1}`
const [VIEW, ROWS] = [`GET ${under}/views/rule_list`, `POST ${under}/records/lift_rule/query`]
const COUNT = `POST ${under}/records/lift_rule/count`
const FILLS = `GET ${under}/fills/lift_rule`
const restoreOf = (n: number): string => `POST ${under}/records/lift_rule/rule-${String(n)}/restore`
const READ = `GET ${under}/records/lift_rule/rule-8`
const ME = 'GET /api/auth/me'
const LOGOUT = 'POST /api/auth/logout'

const MENU: MenuFixture = {
  disciplines: [],
  modules: [
    menuModule('rules', 'Kurallar', null, [
      { id: 'rule_list', type: 'grid', label: named('Kural listesi') },
    ]),
  ],
}
const column = (path: string, name: string, more: object = {}): object => ({
  ...{ path, label: named(name), name: named(name), type: 'text' },
  ...more,
})
const word = (name: string, text: string): object => ({
  texts: [{ names: [name], text: named(text) }],
  fields: [{ name, field: { type: 'text' } }],
  ...{ empty: null, group: null },
})
const FORM = {
  ...{ recordType: 'lift_rule', recordLabel: named('Kural'), label: named('Kural ekle') },
  ...{ sections: [], ranges: [], oneOf: [], lookups: [] },
  // `limit` is no column of the table
  sentence: {
    ...{ parts: [], values: [word('rate', 'Oranı %{rate}'), word('limit', 'sınırı {limit}')] },
    ...{ paths: ['rate', 'limit'], languages: ['tr'] },
  },
}
const view = (more: object = {}): object => ({
  ...{ id: 'rule_list', stamp: 'first', person: user.id, recordType: 'lift_rule' },
  ...{ label: named('Kural listesi'), edit: 'inline', lists: {}, filters: [], saved: [] },
  ...{ waits: 'standing', arrangement: AS_DEFINED, sort: [], form: FORM, bin: true },
  ...{ fills: true, appliesTo: [named('Asansör')] },
  columns: [
    column('rule_no', 'Kural no'),
    column('rate', 'Oran', { write: { field: 'rate', required: false } }),
    column('maker.name', 'Üretici'),
  ],
  ...more,
})
const record = (n: number, more: object = {}): object => ({
  ...{ id: `rule-${String(n)}`, version: 1, key: `K-${String(n)}`, closed: [] },
  values: { rule_no: `K-${String(n)}`, rate: String(n * 10) },
  ...more,
})
const CAN = { delete: true, assign: false }
const LISTED = {
  rows: [1, 2].map((n) => record(n, { can: { ...CAN, writable: 0 } })),
  ...{ hasMore: false, stamp: 'first', writableSets: [['rate']] },
}
const deleted = (n: number, by: object | null, updated: string, more: object = {}): object =>
  record(n, {
    version: 2,
    values: { rate: String(n * 10), limit: '4', updated_by: by, updated_at: updated },
    ...more,
  })
const valuesOf = (rate: string, maker: string | null): object => ({
  ...{ rate, updated_by: EDA, updated_at: '2026-12-26T11:12:00.000Z' },
  maker: { items: maker === null ? [] : [{ id: 'm', key: maker, values: { name: maker } }] },
})
const EDA = { id: 'eda', name: 'Eda Deneme' }
const THREE = [
  deleted(8, EDA, '2026-12-26T11:12:00.000Z'),
  deleted(6, { other: true }, '2026-12-26T06:40:00.000Z'),
  deleted(7, null, '2026-12-21T08:28:00.000Z', { key: null }),
]
const page = (rows: readonly object[], hasMore = false): Handler =>
  ok({ rows, hasMore, stamp: 'first', writableSets: [] })
/** Of the rows of the table, and of those in the bin. */
const both =
  (bin: Handler): Handler =>
  (body, ...rest) =>
    (body as { readonly deleted?: boolean }).deleted === true
      ? bin(body, ...rest)
      : ok(LISTED)(body, ...rest)
const back = (n: number, more: object = {}): Handler =>
  ok({
    ...{ operationId: `op-${String(n)}`, warnings: [] },
    record: record(n, { version: 3, can: { ...CAN, writable: ['rate'] } }),
    ...more,
  })

const pass = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
const open = async (
  routes: Readonly<Record<string, Handler>> = {},
  more: object = {},
): Promise<FakeApi> => {
  const api = await openShell(withMenu(MENU), {
    path: at('m/rules/rule_list'),
    routes: {
      ...{ [VIEW]: ok(view(more)), [COUNT]: ok({ count: 2, stamp: 'first' }) },
      ...{ [ROWS]: both(page(THREE)), [FILLS]: ok({ types: [], seen: 'rules' }) },
      ...{ [restoreOf(8)]: back(8), [restoreOf(6)]: back(6) },
      ...routes,
    },
  })
  await act(() => vi.dynamicImportSettled())
  await pass(OPEN_MS)
  await pass(HOLD_MS)
  return api
}
const dialog = (): HTMLElement | null => document.querySelector('dialog[open]')
/** Without what only keeps a rate beside its word. */
const said = (of: Element | null = dialog()): string =>
  (of?.textContent ?? '').replaceAll('\u00a0', ' ')
const status = (): string => getContainer().querySelector('.grid-status')?.textContent ?? ''
const rowsIn = (): readonly HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('dialog .bin-row'),
]
const of = (name: string): HTMLElement => {
  const found = document.querySelector<HTMLElement>(`dialog [aria-label$=": ${name}"]`)
  if (found === null) throw new Error(`no button of ${name}`)
  return found
}
const see = async (): Promise<void> => {
  await click(button('Silinenler'))
  await pass(1)
  await pass(HOLD_MS)
}
const asksOfBin = (api: FakeApi): readonly unknown[] =>
  api
    .calledWith(ROWS)
    .map(({ body }) => body)
    .filter((body) => (body as { readonly deleted?: boolean }).deleted === true)
const cell = (row: number, at_ = 1): HTMLElement => {
  const found = getContainer().querySelector<HTMLElement>(
    `.grid-body [data-row="${String(row)}"] [data-column="${String(at_)}"]`,
  )
  if (found === null) throw new Error('no cell')
  return found
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('whom it is offered', () => {
  it.each([
    ['whoever may delete records of the table', {}, true],
    ['nobody without the bin', { bin: undefined }, false],
    ['nobody in a table that is only read', { edit: 'none' }, false],
  ])('%s', async (_name, more, isThere) => {
    await open({}, more)
    const names = [...getContainer().querySelectorAll('.grid-ends button')].map(
      (one) => one.textContent,
    )
    expect(names.includes('Silinenler')).toBe(isThere)
    if (isThere) expect(names).toEqual(['Sütunlar', 'Silinenler', 'Kural ekle'])
  })
})

describe('the list', () => {
  it('says which, what it says, who and when, as the server has put them', async () => {
    const api = await open()
    await see()
    expect(dialog()?.querySelector('h2')?.textContent).toBe('Silinenler')
    expect(dialog()?.querySelector('.filter-panel-title p')?.textContent).toBe('Kural listesi')
    expect(rowsIn().map((row) => [...row.querySelectorAll('p')].map(said))).toEqual([
      ['K-8', 'Oranı %80, sınırı 4', 'Eda Deneme sildi, 26.12.2026 14:12'],
      ['K-6', 'Oranı %60, sınırı 4', 'Başka firmadan bir kişi sildi, 26.12.2026 09:40'],
      [
        'Numarasız kayıt',
        'Oranı %70, sınırı 4',
        'Projeden ayrılmış bir kişi sildi, 21.12.2026 11:28',
      ],
    ])
    // not `view`: a filter of the table would hide some
    expect(asksOfBin(api)).toEqual([
      {
        ...{ deleted: true, columns: ['rate', 'limit', 'updated_by', 'updated_at'] },
        ...{ sort: [{ field: 'updated_at', desc: true }], offset: 0, limit: 50 },
      },
    ])
  })

  it('tells two of one number apart where the type has no sentence: by what stands in the table', async () => {
    const twins = [
      deleted(8, EDA, '2026-12-26T11:12:00.000Z', { key: 'K-1', values: valuesOf('10', 'Deneme') }),
      deleted(6, EDA, '2026-12-26T11:12:00.000Z', { key: 'K-1', values: valuesOf('24', null) }),
    ]
    const columns = [
      column('rule_no', 'Kural no', { key: true, keyPlace: 0 }),
      column('rate', 'Oran'),
      column('maker.name', 'Üretici'),
    ]
    const api = await open({ [ROWS]: both(page(twins)) }, { form: null, columns })
    await see()
    expect(asksOfBin(api)).toMatchObject([
      { columns: ['rate', 'maker.name', 'updated_by', 'updated_at'] },
    ])
    expect(rowsIn().map((row) => said(row.querySelector('.bin-telling')))).toEqual([
      ...['Oran 10, Deneme', 'Oran 24'],
    ])
    const names = [...document.querySelectorAll('dialog .bin-side button')].map((one) =>
      one.getAttribute('aria-label'),
    )
    expect(names).toEqual(['Geri getir: K-1, Oran 10, Deneme', 'Geri getir: K-1, Oran 24'])
    const by = document.querySelector('dialog .bin-side button')?.getAttribute('aria-describedby')
    expect(said(document.querySelector(`[id="${by ?? ''}"]`))).toMatch(/^Eda Deneme sildi, /)
    // the sentence of a type that has one is not told twice
    expect(said()).not.toContain('Oranı')
  })

  it('says so where there is nothing', async () => {
    const api = await open()
    await see()
    api.routes.set(ROWS, both(page([])))
    await click(button('Silinenleri kapat'))
    await see()
    expect(said()).toContain('Silinmiş kayıt yok.')
    expect(rowsIn()).toEqual([])
  })

  it('goes on with older ones from the time of the last', async () => {
    const api = await open({ [ROWS]: both(page(THREE.slice(0, 2), true)) })
    await see()
    api.routes.set(ROWS, both(page([THREE[1], THREE[2]] as object[])))
    await click(button('Daha eskiler'))
    await pass(1)
    expect(rowsIn().map((row) => said(row.querySelector('p')))).toEqual([
      ...['K-8', 'K-6', 'Numarasız kayıt'],
    ])
    expect(asksOfBin(api).at(-1)).toMatchObject({
      ...{ filter: { field: 'updated_at', lte: '2026-12-26T06:40:00.001Z' } },
      offset: 0,
    })
    expect(said()).not.toContain('Daha eskiler')
  })

  it('that cannot be read says so, and is asked for once more', async () => {
    const api = await open({ [ROWS]: both(fail(500, 'internal_error')) })
    await see()
    expect(said()).toContain('Silinenler okunamadı.')
    expect(said()).not.toContain('Silinmiş kayıt yok.')
    api.routes.set(ROWS, both(page(THREE)))
    await click(button('Yeniden dene'))
    await pass(1)
    expect(rowsIn()).toHaveLength(3)
  })

  it('that the server has no place for says so, and not that it could not be read', async () => {
    await open({ [ROWS]: both(fail(503, 'service_busy')) })
    await see()
    await pass(6_000)
    expect(said()).toContain('Sunucu şu an yoğun. Biraz sonra yeniden deneyin.')
    expect(said()).not.toContain('okunamadı')
  })

  it('with the last page its button goes, and whoever pressed it stays in the list', async () => {
    const api = await open({ [ROWS]: both(page(THREE.slice(0, 2), true)) })
    await see()
    api.routes.set(ROWS, both(page([THREE[2]] as object[])))
    button('Daha eskiler').focus()
    await click(button('Daha eskiler'))
    await pass(1)
    expect(rowsIn()).toHaveLength(3)
    expect(document.activeElement).toBe(document.querySelector('.bin-list'))
  })

  it('that comes when the window is closed, or with other rights, is not shown', async () => {
    const late = gate()
    const api = await open({ [ROWS]: both(late.handler) })
    await click(button('Silinenler'))
    expect(said()).toContain('Silinenler okunuyor…')
    expect(said()).not.toContain('Silinmiş kayıt yok.')
    await click(button('Silinenleri kapat'))
    await late.release(page(THREE))
    expect(dialog()).toBeNull()
    const views = api.calledWith(VIEW).length
    api.routes.set(ROWS, both(ok({ rows: THREE, hasMore: false, stamp: 'another' })))
    await see()
    expect(rowsIn()).toEqual([])
    expect(api.calledWith(VIEW).length).toBeGreaterThan(views)
  })
})

describe('back', () => {
  it('once: it is said in its row, which stays; the line under the table says it, and "Geri al" asks', async () => {
    const api = await open()
    await click(cell(1))
    const [lists, counts] = [api.calledWith(ROWS).length, api.calledWith(FILLS).length]
    // as a press does
    button('Silinenler').focus()
    await click(button('Silinenler'))
    await pass(1)
    // the second press of a double click on "Silinenler"
    await click(of('K-8'))
    expect(api.calledWith(restoreOf(8))).toEqual([])
    await pass(HOLD_MS)
    of('K-8').focus()
    await click(of('K-8'))
    await pass(1)
    expect(api.calledWith(restoreOf(8)).map(({ body }) => body)).toEqual([
      {
        ...{ requestId: expect.any(String) as string, person: user.id },
        columns: ['rule_no', 'rate', 'maker.name', 'limit'],
      },
    ])
    const [first] = rowsIn()
    expect(said(first ?? null)).toContain('Geri getirildi')
    expect(first?.querySelector('button')).toBeNull()
    expect(document.activeElement?.textContent).toBe('Geri getirildi')
    expect(rowsIn()).toHaveLength(3)
    // the table and the rules of it have heard: both are asked for again
    await pass(WAIT_MS.quiet)
    expect(api.calledWith(ROWS).length).toBeGreaterThan(lists + 1)
    expect(api.calledWith(FILLS).length).toBeGreaterThan(counts)
    // and the next one, at once
    await click(of('K-6'))
    await pass(1)
    expect(api.calledWith(restoreOf(6))).toHaveLength(1)
    await click(button('Silinenleri kapat'))
    expect([dialog(), document.activeElement]).toEqual([null, cell(1)])
    expect(status()).toContain('K-6 geri geldi.')
    await click(button('Geri al, Ctrl+Z'))
    expect(said()).toContain('silinmiş K-6 kaydını geri getirmekti.')
  })

  it('a key that is held down is one press', async () => {
    await open()
    await see()
    const press = (isHeld: boolean): boolean =>
      of('K-8').dispatchEvent(
        new KeyboardEvent('keydown', {
          ...{ key: 'Enter', repeat: isHeld, bubbles: true, cancelable: true },
        }),
      )
    // The browser makes a click of each that nobody has stopped
    expect([press(false), press(true)]).toEqual([true, false])
  })

  it('closed on the way it goes at once: they are in the table, and the line says it and what came of it', async () => {
    const answer = gate()
    await open({ [restoreOf(8)]: answer.handler })
    await click(cell(1))
    button('Silinenler').focus()
    await see()
    await click(of('K-8'))
    await click(button('Silinenleri kapat'))
    expect([dialog(), document.activeElement]).toEqual([null, cell(1)])
    expect(status()).toContain('K-8 geri getiriliyor…')
    await answer.release(back(8))
    await pass(1)
    expect(status()).toContain('K-8 geri geldi.')
    expect(status()).not.toContain('getiriliyor')
  })

  it('and what they type meanwhile stays open: the rows stay where they are, and the list says there are others', async () => {
    const answer = gate()
    const api = await open({ [restoreOf(8)]: answer.handler })
    await click(cell(1))
    await see()
    await click(of('K-8'))
    await click(button('Silinenleri kapat'))
    act(() => {
      for (const key of ['1'])
        document.activeElement?.dispatchEvent(
          new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
        )
    })
    const box = (): HTMLInputElement | null => getContainer().querySelector('.cell-box')
    const typed = box()
    expect(typed?.value).toBe('1')
    const first = 'K-1'
    const lists = {
      ...LISTED,
      rows: [record(8, { can: { ...CAN, writable: 0 } }), ...LISTED.rows],
    }
    api.routes.set(ROWS, ok(lists))
    await answer.release(back(8))
    await pass(OPEN_MS)
    expect(status()).toContain('K-8 geri geldi.')
    expect([box() === typed, box()?.value]).toEqual([true, '1'])
    expect(cell(0, 0).textContent).toBe(first)
    expect(status()).toContain('Liste değişti')
    expect(getContainer().querySelector('.grid-read')?.classList).toContain('is-moved')
    act(() => {
      box()?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
    })
    await click(button('Yenile'))
    await pass(OPEN_MS)
    expect(cell(0, 0).textContent).toBe('K-8')
    expect(status()).not.toContain('Liste değişti')
  })

  it('signing out with some still on their way asks first, and says how many', async () => {
    const answer = gate()
    const api = await open({ [restoreOf(8)]: answer.handler, [LOGOUT]: ok(null) })
    const closing = (): boolean => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    await see()
    await click(of('K-8'))
    await click(of('K-6'))
    await click(button('Silinenleri kapat'))
    expect(closing()).toBe(true)
    await click(button(messages.tr.sign_out))
    await pass(500)
    expect(said()).toContain('2 kayıt henüz geri gelmedi')
    expect(said()).toContain('Çıkarsanız geri gelmeyenler “Silinenler”de kalır.')
    expect(said()).not.toContain('hücre')
    await click(button('Bekle'))
    expect(api.calledWith(LOGOUT)).toHaveLength(0)
    await answer.release(back(8))
    await pass(1)
    expect(api.calledWith(restoreOf(6))).toHaveLength(1)
    expect(closing()).toBe(false)
    await click(button(messages.tr.sign_out))
    await pass(500)
    expect(api.calledWith(LOGOUT)).toHaveLength(1)
  })

  it('with nothing brought back they are on the button they came from, and nothing has changed', async () => {
    const api = await open()
    button('Silinenler').focus()
    await see()
    act(() => {
      dialog()?.dispatchEvent(new Event('cancel', { cancelable: true }))
    })
    expect([dialog(), document.activeElement?.textContent]).toEqual([null, 'Silinenler'])
    expect(api.calls.filter(({ key }) => key.endsWith('/restore'))).toEqual([])
  })

  it('without a link of it: which column is empty now', async () => {
    const lost = { notRestored: [{ id: 'rule-8', path: 'maker' }] }
    await open({ [restoreOf(8)]: back(8, lost), [restoreOf(6)]: back(6) })
    await see()
    await click(of('K-8'))
    await pass(1)
    expect(said(rowsIn()[0] ?? null)).toContain('Boş gelen: Üretici. Bağlı olduğu kayıt silinmiş.')
    expect(said(rowsIn()[0] ?? null)).toContain('Geri getirildi')
  })
})

describe('not back', () => {
  it.each([
    [
      ...(['key_taken', 409] as const),
      'Bu numara bu arada başka bir kayda verilmiş. Geri getirmek için önce o kaydın numarasını değiştirin.',
    ],
    ['target_deleted', 409, 'Bağlı olduğu kayıt da silinmiş. Önce onu geri getirin.'],
    ['forbidden', 403, 'Bu kaydı geri getirme yetkiniz yok.'],
    ['project_archived', 409, 'Proje arşivlenmiş; artık bir şey geri getirilemez.'],
    ['record_linked', 409, 'Geri gelmedi: programda bir hata oldu.'],
  ])('%s: why, under it, and its button stays', async (code, status_, reason) => {
    await open({ [restoreOf(6)]: fail(status_, code) })
    await see()
    await click(of('K-6'))
    await pass(1)
    const row = rowsIn()[1] ?? null
    expect(row?.querySelector('.bin-why.is-wrong')?.textContent).toBe(reason)
    expect(of('K-6').textContent).toBe('Geri getir')
    expect(said(row)).not.toContain('Geri getirildi')
    await click(button('Silinenleri kapat'))
    expect(status()).not.toContain('geri geldi')
  })

  it('somebody else has brought it back: it is there, and nothing they did', async () => {
    await open({ [restoreOf(8)]: fail(409, 'not_deleted') })
    await see()
    await click(of('K-8'))
    await pass(1)
    expect(said(rowsIn()[0] ?? null)).toContain('Geri getirildi')
    expect(said(rowsIn()[0] ?? null)).toContain('Bu kayıt bu arada geri getirilmiş.')
    await click(button('Silinenleri kapat'))
    expect(status()).not.toContain('geri geldi')
  })

  it('no answer: that is said, and asked again; left at that the line says so', async () => {
    const api = await open({ [restoreOf(8)]: fail(500, 'internal_error') })
    api.routes.set(READ, fail(500, 'internal_error'))
    await see()
    await click(of('K-8'))
    expect(of('K-8').textContent).toBe('Getiriliyor')
    await pass(1_500)
    expect(said(rowsIn()[0] ?? null)).toContain('geri gelip gelmediği bilinmiyor')
    expect(of('K-8').textContent).toBe('Yeniden dene')
    await pass(HOLD_MS)
    await click(button('Silinenleri kapat'))
    expect(status()).toContain('K-8 kaydının geri gelip gelmediği bilinmiyor, tabloya bakın.')
    // with the button that reads the table again beside it
    expect(getContainer().querySelector('.undo-said')?.classList).toContain('is-to-look')
    const ids = api
      .calledWith(restoreOf(8))
      .map(({ body }) => (body as { readonly requestId: string }).requestId)
    expect([ids.length, new Set(ids).size]).toEqual([2, 1])
  })

  it('no answer, and it is still in the bin: that is said, and under the table as well: it may come late', async () => {
    const api = await open({ [restoreOf(8)]: fail(500, 'internal_error') })
    api.routes.set(READ, fail(404, 'not_found'))
    await see()
    await click(of('K-8'))
    await pass(1_500)
    expect(said(rowsIn()[0] ?? null)).toContain('kayıt hâlâ silinmişler arasında')
    await click(button('Silinenleri kapat'))
    expect(status()).toContain(
      'K-8 henüz geri gelmedi: cevap gelmedi, az önce bakıldığında silinmişler arasındaydı.',
    )
    expect(getContainer().querySelector('.undo-said')?.classList).toContain('is-to-look')
  })

  it('the page is left while it is on its way: under the table it is said what became of it', async () => {
    const answer = gate()
    const api = await open({ [restoreOf(8)]: answer.handler })
    await see()
    await click(of('K-8'))
    const go = async (path: string): Promise<void> => {
      act(() => {
        window.history.pushState(null, '', path)
        window.dispatchEvent(new PopStateEvent('popstate'))
      })
      await pass(OPEN_MS)
    }
    await go(at('settings'))
    expect(dialog()).toBeNull()
    await answer.release(fail(409, 'key_taken'))
    await go(at('m/rules/rule_list'))
    await pass(OPEN_MS)
    expect(api.calledWith(restoreOf(8))).toHaveLength(1)
    expect(status()).toContain('K-8 geri getirilemedi. “Silinenler”den yeniden deneyin.')
  })

  it('a second window has nothing of the first one', async () => {
    const api = await open({ [restoreOf(8)]: fail(409, 'key_taken') })
    await see()
    await click(of('K-8'))
    await pass(1)
    await click(button('Silinenleri kapat'))
    const before = asksOfBin(api).length
    await see()
    expect(document.querySelector('.bin-why')).toBeNull()
    expect(of('K-8').textContent).toBe('Geri getir')
    expect(asksOfBin(api)).toHaveLength(before + 1)
  })

  it('somebody else is signed in, and nobody can say who: nothing has changed', async () => {
    const api = await open({ [restoreOf(8)]: fail(409, 'person_changed') })
    api.routes.set(ME, fail(500, 'internal_error'))
    await see()
    await click(of('K-8'))
    await pass(1)
    expect(said(rowsIn()[0] ?? null)).toContain('Hiçbir şey değişmedi.')
    api.routes.set(ME, ok({ user: { ...user, id: 'somebody-else', displayName: 'Ece Örnek' } }))
    await pass(HOLD_MS)
    await click(of('K-8'))
    await pass(1)
    expect(dialog()).toBeNull()
  })

  it('the session is over: the page to sign in', async () => {
    await open({ [restoreOf(8)]: fail(401, 'not_authenticated') })
    await see()
    await click(of('K-8'))
    await pass(1)
    expect(getContainer().querySelector('.grid-status')).toBeNull()
    button('Giriş yap')
  })
})
