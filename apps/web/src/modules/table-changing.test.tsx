import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FormDefinition } from '../form/types.ts'
import '../form/changing.ts'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import '../grid/row-menu/RowMenu.tsx'
import { layOutGrids } from '../grid/test-support.tsx'
import { valueAt, withValueAt } from '../grid/write/cell-spot.ts'
import { at, go, openShell, withMenu } from '../shell/test-support.ts'
import { waits } from '../proposals/test-proposals.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import { TARIFF } from '../test/form-fixtures.ts'
import {
  click,
  describedBy,
  fail,
  gate,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { HOLD_MS } from '../ui/hold.ts'

// "Değiştir" (decision 0023, NK-3 §4), in the page and from a made-up server: whom it is offered, what stands in the
// window, what is sent, and what is said when somebody else was there. When what is sent is in form/change-run.test.ts.

const getContainer = setupDom()
layOutGrids()

const under = `/api/projects/${PROJECT_1}`
const RECORDS = `${under}/records/tariff`
const VIEW = `GET ${under}/views/tariff_list`
const READ = `GET ${RECORDS}/tariff-1`
const UPDATE = `POST ${RECORDS}/tariff-1/update`
const REVERT = `POST ${under}/operations/op-1/revert`

const WRITABLE = ['shapes', 'width_min', 'width_max', 'regions', 'rates.percent', 'note']
/** With an item of the rates that is out of use, for which the window has no place. */
const FORM: FormDefinition = { ...TARIFF, elsewhere: [{ path: 'rates.percent', item: 'mule' }] }
const MENU = {
  disciplines: [],
  modules: [
    menuModule('tariffs', 'Tarifeler', null, [
      { id: 'tariff_list', type: 'grid', label: named('Tarife listesi') },
    ]),
  ],
}
const column = (path: string, name: string, write?: object): object => ({
  ...{ path, label: named(name), name: named(name), type: 'text' },
  ...(write === undefined ? {} : { write }),
})
const view = (more: object = {}): object => ({
  ...{ id: 'tariff_list', stamp: 'first', person: user.id, recordType: 'tariff' },
  ...{ label: named('Tarife listesi'), edit: 'inline', lists: {}, filters: [], saved: [] },
  ...{ sort: [], waits: null, form: FORM, arrangement: { ...AS_DEFINED, hidden: ['width_min'] } },
  columns: [
    column('tariff_no', 'No'),
    column('code', 'Kod', { field: 'code', required: false }),
    column('width_min', 'Genişlik', { field: 'width_min', required: false }),
  ],
  ...more,
})

type Values = Readonly<Record<string, unknown>>
const FIRST: Values = {
  ...{ tariff_no: 'T-1', code: 'K1', shapes: ['box', 'crate'], regions: null },
  ...{ width_min: 6, width_max: null, note: 'Eski not' },
  rates: {
    ...{ road: { percent: 100 }, air: { percent: 20 }, sea: { percent: null } },
    mule: { percent: null },
  },
}
interface Store {
  version: number
  values: Values
  writable: readonly string[]
  closed: readonly string[]
}
/** Keeps one record as the real one does: its versions, and the same answer to the same request. */
function server(more: Partial<Store> = {}): {
  readonly one: Store
  readonly record: () => object
  readonly byOther: (values: Values) => void
  readonly routes: Record<string, Handler>
} {
  const one: Store = { version: 1, values: FIRST, writable: WRITABLE, closed: [], ...more }
  const done = new Map<string, true>()
  const record = (): object => ({
    ...{ id: 'tariff-1', key: 'T-1', version: one.version, values: one.values },
    closed: one.closed,
    can: { delete: false, assign: false, writable: one.writable },
  })
  const listed = (body: unknown): Response | Promise<Response> => {
    const row = { ...record(), can: { delete: false, assign: false, writable: 0 } }
    const sets = { writableSets: [one.writable] }
    return ok({ rows: [row], hasMore: false, stamp: 'first', ...sets })(body)
  }
  return {
    ...{ one, record },
    byOther: (values) => {
      one.version += 1
      one.values = { ...one.values, ...values }
    },
    routes: {
      [`POST ${RECORDS}/query`]: listed,
      [`POST ${RECORDS}/count`]: ok({ count: 1, stamp: 'first' }),
      [READ]: (body) => ok(record())(body),
      [UPDATE]: (body) => {
        const asked = body as { requestId: string; version: number; changes: Values }
        if (!done.has(asked.requestId)) {
          if (asked.version !== one.version)
            return fail(409, 'version_conflict', { record: record() })(body)
          done.set(asked.requestId, true)
          one.version += 1
          for (const [name, value] of Object.entries(asked.changes)) {
            if (name !== 'rates') one.values = { ...one.values, [name]: value }
            else
              for (const [item, { percent }] of Object.entries(value as Record<string, Values>))
                one.values = withValueAt(one.values, { field: 'rates.percent', item }, percent)
          }
        }
        return ok({ operationId: 'op-1', record: record(), warnings: [] })(body)
      },
    },
  }
}

const pass = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
  vi.useRealTimers()
})

async function open(
  routes: Readonly<Record<string, Handler>>,
  more: object = {},
): Promise<FakeApi> {
  const api = await openShell(withMenu(MENU), {
    path: at('m/tariffs/tariff_list'),
    routes: { [VIEW]: ok(view(more)), ...routes },
  })
  await act(() => vi.dynamicImportSettled())
  await pass(200)
  return api
}
const all = (selector: string): readonly HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(selector),
]
const inputs = (selector: string): readonly HTMLInputElement[] => [
  ...document.querySelectorAll<HTMLInputElement>(selector),
]
const dialog = (): HTMLElement | null => document.querySelector('dialog.form-dialog[open]')
const button = (name: string): HTMLElement => {
  const found = all('button, [role="menuitem"]').findLast((one) =>
    [one.textContent.trim(), one.getAttribute('aria-label')].includes(name),
  )
  if (found === undefined) throw new Error(`no button "${name}"`)
  return found
}
const cell = (column_ = 1): HTMLElement => {
  const found = getContainer().querySelector<HTMLElement>(
    `.grid-body [data-row="0"] [data-column="${String(column_)}"]`,
  )
  if (found === null) throw new Error('no cell')
  return found
}
const acts = async (): Promise<readonly string[]> => {
  await click(cell())
  await click(button('Satır işlemleri'))
  return all('[role="menuitem"]').map((one) => one.textContent)
}
const openWindow = async (): Promise<void> => {
  await acts()
  await click(button('Değiştir'))
  await pass(1)
}
const nameOf = (element: Element): string =>
  (element.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent.trim() ?? '')
    .join(' ')
const boxes = (): Readonly<Record<string, string>> =>
  Object.fromEntries(
    inputs('dialog input[type="text"], dialog textarea').map((one) => [nameOf(one), one.value]),
  )
const box = (name: string): HTMLInputElement => {
  const found = inputs('dialog input[type="text"], dialog textarea').find(
    (one) => nameOf(one) === name,
  )
  if (found === undefined) throw new Error(`no box "${name}"`)
  return found
}
const typeInto = (element: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  const { prototype } =
    element instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
  act(() => {
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const ticks = (): readonly string[] =>
  inputs('dialog .form-chip input:checked').map((one) => one.closest('label')?.textContent ?? '')
const said = (): string => dialog()?.textContent ?? ''
const alert = (): string => dialog()?.querySelector('.form-foot .alert')?.textContent ?? ''
const status = (): string => getContainer().querySelector('.grid-status')?.textContent ?? ''
const save = async (): Promise<void> => {
  await pass(HOLD_MS)
  await click(button('Kaydet'))
  await pass(1)
}
const changesIn = (api: FakeApi): readonly unknown[] =>
  api.calledWith(UPDATE).map(({ body }) => (body as { readonly changes: unknown }).changes)
const escape = (): void => {
  act(() => {
    dialog()?.dispatchEvent(new Event('cancel', { cancelable: true }))
  })
}

describe('a value that only somebody else may replace (decision 242)', () => {
  const COUNTS = `GET ${RECORDS}/proposals/count`
  const LIST = `POST ${RECORDS}/proposals/list`
  const WITHDRAW = `POST ${RECORDS}/proposals/withdraw`
  const counts = (open: number): Handler =>
    ok({
      toDecide: { values: 0, records: 0 },
      own: { open, accepted: 0, rejected: 0, withdrawn: 0 },
      stamp: 'first',
    })
  const listed = (...proposals: readonly object[]): Handler =>
    ok({ proposals, fields: {}, lists: {}, hasMore: false, stamp: 'first' })
  const mine = (value: string, more: object = {}): object =>
    waits('p1', 'tariff-1', {
      ...{ path: 'note', before: 'Eski not', value, canDecide: false, canWithdraw: true },
      ...more,
    })
  /** The note waits, and the rest is written. */
  const asking = (
    { routes, one, record }: ReturnType<typeof server>,
    isMixed: boolean,
  ): Record<string, Handler> => ({
    ...routes,
    [COUNTS]: counts(0),
    [LIST]: listed(),
    [WITHDRAW]: ok({ withdrawn: ['p1'], skipped: [] }),
    [UPDATE]: (body) => {
      const { changes } = body as { readonly changes: Values }
      if (isMixed) {
        one.version += 1
        one.values = withValueAt(
          one.values,
          { field: 'rates.percent', item: 'road' },
          valueAt(changes, { field: 'rates.percent', item: 'road' }),
        )
      }
      return ok({
        ...{ operationId: isMixed ? 'op-1' : null, record: record(), warnings: [] },
        proposed: [{ id: 'p1', recordId: 'tariff-1', path: 'note', isNew: true }],
      })(body)
    },
  })
  const told = (): HTMLElement | undefined =>
    all('dialog[open]').find((one) => one.querySelector('.form-told') !== null)

  it('is sent to be approved with only what was typed, and the window says which is which', async () => {
    const api = await open(asking(server(), true))
    await openWindow()
    typeInto(box('KR'), '90')
    typeInto(box('Not'), 'Yeni not')
    await save()
    expect(api.calledWith(UPDATE)[0]?.body).toMatchObject({ proposes: true })
    expect(changesIn(api)).toEqual([{ rates: { road: { percent: 90 } }, note: 'Yeni not' }])
    expect(dialog()).toBeNull()
    const text = told()?.textContent ?? ''
    expect(text).toContain('T-1: değişiklikleriniz')
    expect(text).toContain('Kaydedildi:KR: 90')
    expect(text).toContain('Ana firma onaylayınca yazılır:Not: Yeni not')
    // A press that was meant for "Kaydet" does not take it away.
    await click(button('Kapat'))
    expect(told()).toBeDefined()
    await pass(HOLD_MS)
    await click(button('Kapat'))
    expect(told()).toBeUndefined()
  })

  it('says nothing of saving where nothing was saved, and is taken back with the keys', async () => {
    const api = await open(asking(server(), false))
    await openWindow()
    typeInto(box('Not'), 'Yeni not')
    await save()
    expect(told()?.textContent).not.toContain('Kaydedildi')
    await pass(HOLD_MS)
    await click(button('Kapat'))
    expect(status()).not.toContain('Kaydedildi')
    expect(status()).toContain('ana firmanın onayına gönderildi')
    await click(button('Geri al'))
    await pass(1)
    expect(api.calledWith(WITHDRAW)).toHaveLength(1)
  })

  it('that waits already stands under its box, and that it was outrun', async () => {
    const { routes } = server()
    await open({ ...routes, [COUNTS]: counts(1), [LIST]: listed(mine('Öneri')) })
    await pass(500)
    await openWindow()
    expect(box('Not').value).toBe('Eski not')
    expect(all('dialog .form-waits').map((one) => one.textContent)).toEqual([
      'Onay bekliyor: Öneri',
    ])
    expect(describedBy(box('Not'))).toContain('Onay bekliyor: Öneri')
  })

  it('that was outrun says so there', async () => {
    const { routes } = server()
    await open({
      ...{ ...routes, [COUNTS]: counts(1) },
      [LIST]: listed(mine('Öneri', { before: 'Daha eski' })),
    })
    await pass(500)
    await openWindow()
    expect(all('dialog .form-waits').map((one) => one.textContent)).toEqual([
      'Değer değişti, onaylanamaz: Öneri',
    ])
  })
})

describe('whom it is offered', () => {
  it('whoever may write one of its boxes in the row, between the card and its history', async () => {
    await open(server().routes)
    expect(await acts()).toEqual(['Kartı aç', 'Değiştir', 'Geçmiş'])
  })

  it.each([
    ['nothing is written, as in an archived project', {}, { form: null, edit: 'none' }],
    ['the row may not be written', { writable: [] }, {}],
    ['only a field may be written that has no box in the window', { writable: ['code'] }, {}],
  ])('nobody where %s', async (_name, more, viewMore) => {
    await open(server(more).routes, viewMore)
    expect(await acts()).toEqual(['Kartı aç', 'Geçmiş'])
  })
})

describe('the window', () => {
  it('has all of the record as the server has it, also what the table hides or folds (K11)', async () => {
    const { routes } = server()
    await open(routes)
    await openWindow()
    expect(dialog()?.querySelector('h2')?.textContent).toBe('T-1: değiştir')
    expect(boxes()).toEqual({
      ...{ 'Width En az': '6', 'Width en çok': '', KR: '100', HV: '20', Not: 'Eski not' },
    })
    // the option that is out of use is there as long as nobody takes it away
    expect(ticks()).toEqual(['KT', 'Sandık'])
    expect(said()).toContain('KT ve Sandık paketlerinde, 6 inç ve üstünde: KR %100, HV %20')
    expect(said()).not.toContain('Önce:')
    expect(all('dialog button').map((one) => one.textContent)).not.toContain(
      'Kaydet ve yenisini ekle',
    )
    // folded with nothing in it, it stays folded
    button('Öteki yollar')
  })

  it('its boxes are closed until the record is read', async () => {
    const answer = gate()
    const { routes, record } = server()
    await open({ ...routes, [READ]: answer.handler })
    await openWindow()
    expect(said()).toContain('Kayıt okunuyor…')
    expect(inputs('dialog input[type="text"]').every((one) => one.readOnly)).toBe(true)
    expect(button('Kaydet').getAttribute('aria-disabled')).toBe('true')
    await click(inputs('dialog .form-chip input')[0] ?? document.body)
    await answer.release(ok(record()))
    expect(ticks()).toEqual(['KT', 'Sandık'])
    expect(box('KR').readOnly).toBe(false)
    expect(dialog()?.contains(document.activeElement)).toBe(true)
  })

  it('that could not be read says so and asks again', async () => {
    const { routes, record } = server()
    await open({ ...routes, [READ]: fail(500, 'internal_error') })
    await openWindow()
    expect(alert()).toBe('Kayıt okunamadı.')
    await click(button('Yeniden dene'))
    expect(record()).toBeDefined()
    await pass(HOLD_MS)
    await click(button('Vazgeç'))
    expect(dialog()).toBeNull()
  })

  it('says that there is more in the record than it shows, and only then', async () => {
    const mule = withValueAt(FIRST, { field: 'rates.percent', item: 'mule' }, 7)
    const { routes, one } = server({ values: mule })
    const api = await open(routes)
    await openWindow()
    expect(said()).toContain('Bu kayıtta bu pencerede görünmeyen bilgi de var; değişmez.')
    typeInto(box('KR'), '')
    typeInto(box('HV'), '')
    // it still has a rate: that one
    await save()
    expect(dialog()).toBeNull()
    expect(changesIn(api)).toEqual([{ rates: { road: { percent: null }, air: { percent: null } } }])
    expect(valueAt(one.values, { field: 'rates.percent', item: 'mule' })).toBe(7)
  })

  it('says nothing of that where there is none', async () => {
    await open(server().routes)
    await openWindow()
    expect(said()).not.toContain('görünmeyen')
  })

  it('has a text and no box where they may not write, and nothing of what is closed to them', async () => {
    const { routes } = server({
      writable: ['width_max', 'note'],
      closed: ['regions'],
      values: { ...FIRST, regions: undefined },
    })
    await open(routes)
    await openWindow()
    expect(Object.keys(boxes())).toEqual(['Width, max', 'Not'])
    expect(said()).toContain('Kutu (KT), Sandık')
    expect(said()).toContain('6 inç')
    expect(said()).not.toContain('Region')
    // with a part of it missing the sentence would say something else
    expect(dialog()?.querySelector('.form-reads')).toBeNull()
  })

  it('the others it meets are told, and it is none of them', async () => {
    const { routes, record } = server()
    const other = { ...record(), id: 'tariff-2', key: 'T-2', can: undefined }
    await open({
      ...routes,
      [`POST ${RECORDS}/query`]: ok({
        rows: [{ ...record(), can: { delete: false, assign: false, writable: 0 } }, other],
        ...{ hasMore: false, stamp: 'first', writableSets: [WRITABLE] },
      }),
    })
    await openWindow()
    const overlap = dialog()?.querySelector('.form-overlap')?.textContent
    expect(overlap).toBe(
      'T-2 ile ortak kayıtlar olabilir. Böyle bir kayıtta her değerin yükseği geçer.',
    )
  })
})

describe('saving', () => {
  it('sends what is another value and nothing else, and what was emptied as nothing (K11)', async () => {
    const { routes, one } = server()
    const api = await open(routes)
    await openWindow()
    typeInto(box('Width En az'), '8')
    typeInto(box('Not'), '')
    // the same once more, written otherwise
    typeInto(box('KR'), '100,0')
    expect(said()).toContain('8 inç ve üstünde')
    expect(said()).toContain('Önce: KT ve Sandık paketlerinde, 6 inç ve üstünde: KR %100, HV %20')
    await save()
    expect(dialog()).toBeNull()
    expect(changesIn(api)).toEqual([{ width_min: 8, note: null }])
    // what is asked back has every field of the window, for the case that somebody else was there
    expect(api.calledWith(UPDATE)[0]?.body).toMatchObject({
      ...{ version: 1, person: user.id },
      columns: [
        ...['shapes', 'width_min', 'width_max', 'regions', 'road.percent', 'air.percent'],
        ...['sea.percent', 'note', 'mule.percent', 'tariff_no', 'code'],
      ],
    })
    expect(one.version).toBe(2)
    expect(document.activeElement).toBe(cell())
    expect(status()).toContain('Kaydedildi')
    button('Geri al, Ctrl+Z')
  })

  it('with nothing changed nothing is sent, and the window goes', async () => {
    const api = await open(server().routes)
    await openWindow()
    typeInto(box('KR'), '7')
    typeInto(box('KR'), '100')
    await save()
    expect([dialog(), changesIn(api)]).toEqual([null, []])
  })

  it('an Enter that was meant for the menu does not close it again', async () => {
    await open(server().routes)
    await openWindow()
    const enter = async (): Promise<void> => {
      await click(button('Kaydet'))
    }
    await enter()
    expect(dialog()).not.toBeNull()
    await pass(HOLD_MS)
    await enter()
    expect(dialog()).toBeNull()
  })

  it('an option that is out of use stays, can be taken away, and does not come back', async () => {
    const { routes } = server()
    const api = await open(routes)
    await openWindow()
    const chip = (name: string): HTMLElement => {
      const found = all('dialog .form-chip').find((one) => one.textContent === name)
      return found?.querySelector('input') ?? document.body
    }
    await click(chip('RL'))
    expect(ticks()).toEqual(['KT', 'RL', 'Sandık'])
    await click(chip('Sandık'))
    expect(all('dialog .form-chip').map((one) => one.textContent)).not.toContain('Sandık')
    await save()
    expect(changesIn(api)).toEqual([{ shapes: ['box', 'tube'] }])
  })

  it('what stood there before the rules became narrower does not hold it up; what is typed is asked about', async () => {
    const values = withValueAt(FIRST, { field: 'rates.percent', item: 'air' }, 120)
    const api = await open(server({ values }).routes)
    await openWindow()
    typeInto(box('Not'), 'Yeni')
    await save()
    expect(changesIn(api)).toEqual([{ note: 'Yeni' }])
    await openWindow()
    typeInto(box('KR'), '130')
    await save()
    expect(changesIn(api)).toHaveLength(1)
    expect(describedBy(box('KR'))).toContain('100')
    expect(describedBy(box('HV'))).not.toContain('En çok')
  })

  it('ends the wrong way round, or no rate at all, are not saved', async () => {
    const api = await open(server().routes)
    await openWindow()
    typeInto(box('Width en çok'), '4')
    await save()
    expect(said()).toContain('En az yazılan, en çok yazılandan büyük olamaz.')
    typeInto(box('Width en çok'), '')
    typeInto(box('KR'), '')
    typeInto(box('HV'), '')
    await save()
    expect(said()).toContain('En az bir değer yazın.')
    expect(changesIn(api)).toEqual([])
  })

  it('all of it goes back with one "Geri al" (K13)', async () => {
    const { routes, one, record } = server()
    const api = await open({
      ...routes,
      [REVERT]: (body) => {
        one.version += 1
        one.values = FIRST
        const done = { operationId: 'op-2', reverted: 1, skipped: [], record: record() }
        return ok(done)(body)
      },
    })
    await openWindow()
    typeInto(box('Width En az'), '8')
    typeInto(box('HV'), '30')
    typeInto(box('Not'), 'Yeni')
    await save()
    await click(button('Geri al, Ctrl+Z'))
    expect(api.calledWith(REVERT)).toHaveLength(1)
    expect(status()).toContain('Geri alındı. T-1, 3 değer')
  })
})

describe('somebody else was there meanwhile (K12)', () => {
  it('nothing is written; what they changed is marked, what was typed stays, and both values are there', async () => {
    const { routes, byOther, one } = server()
    const api = await open(routes)
    await openWindow()
    typeInto(box('HV'), '30')
    byOther({ width_min: 4, rates: { ...(FIRST['rates'] as object), air: { percent: 50 } } })
    await save()
    expect(alert()).toBe('Siz yazarken bu kayıtta 2 alan değişti. Kontrol edip yeniden kaydedin.')
    expect(document.activeElement?.className).toBe('alert')
    expect(box('Width En az').value).toBe('4')
    expect(describedBy(box('Width En az'))).toContain('değişti, önce 6 idi')
    expect(box('HV').value).toBe('30')
    expect(describedBy(box('HV'))).toContain('Şimdi kayıtta: 50')
    expect(said()).toContain('4 inç ve üstünde: KR %100, HV %30')
    // "before" is what the marks say of what they have seen first
    expect(said()).toContain(
      'Şimdi kayıtta: KT ve Sandık paketlerinde, 4 inç ve üstünde: KR %100, HV %50',
    )
    expect(said()).not.toContain('Önce:')
    expect(one.version).toBe(2)
    // the second press of a double click
    await click(button('Kaydet'))
    expect(changesIn(api)).toHaveLength(1)
    await save()
    expect(api.calledWith(UPDATE)[1]?.body).toMatchObject({
      ...{ version: 2, changes: { rates: { air: { percent: 30 } } } },
    })
    expect(dialog()).toBeNull()
  })

  it('in one field alone: that one is brought into sight, and no number is said', async () => {
    const { routes, byOther } = server()
    await open(routes)
    await openWindow()
    typeInto(box('HV'), '30')
    byOther({ width_min: 4 })
    await save()
    expect(alert()).toBe('Siz yazarken bu kayıt değişti. Kontrol edip yeniden kaydedin.')
  })

  it('in something that the window does not show: nothing is said of that', async () => {
    const { routes, byOther } = server()
    await open(routes)
    await openWindow()
    typeInto(box('HV'), '30')
    byOther({ code: 'K2' })
    await save()
    expect(alert()).toBe(
      'Siz yazarken bu kayıt değişti; bu pencerede görünen bir fark yok. Kontrol edip yeniden kaydedin.',
    )
  })

  it('what was empty, and what was folded, is seen as well', async () => {
    const { routes, byOther } = server()
    await open(routes)
    await openWindow()
    typeInto(box('HV'), '30')
    const rates = { ...(FIRST['rates'] as object), sea: { percent: 5 } }
    byOther({ rates, width_max: 9, note: null })
    await save()
    expect(box('DZ').value).toBe('5')
    expect(describedBy(box('DZ'))).toContain('değişti, önce boştu')
    expect(describedBy(box('Width en çok'))).toContain('En çok: değişti, önce boştu')
    expect(describedBy(box('Not'))).toContain('değişti, önce Eski not idi')
  })

  it('and they may not write it any more: what was typed is still there', async () => {
    const { routes, byOther, one } = server()
    await open(routes)
    await openWindow()
    typeInto(box('HV'), '30')
    byOther({ width_min: 4 })
    one.writable = ['note']
    await save()
    expect(box('HV').value).toBe('30')
    expect(said()).toContain('4 inç')
    expect(Object.keys(boxes())).toEqual(['HV', 'Not'])
  })

  it('and has deleted it: what was typed stays to be read, and "Kaydet" is closed (K14)', async () => {
    const { routes } = server()
    const list = `POST ${RECORDS}/query`
    let isThere = true
    const api = await open({
      ...routes,
      [list]: (body) =>
        (isThere ? (routes[list] as Handler) : ok({ rows: [], hasMore: false, stamp: 'first' }))(
          body,
        ),
      [UPDATE]: (body) => {
        isThere = false
        return fail(409, 'record_deleted')(body)
      },
    })
    await openWindow()
    typeInto(box('HV'), '30')
    await save()
    expect(alert()).toBe('Bu kayıt silinmiş ya da size artık açık değil.')
    expect([box('HV').value, box('HV').readOnly]).toEqual(['30', true])
    expect(button('Kaydet').getAttribute('aria-disabled')).toBe('true')
    await save()
    expect(changesIn(api)).toHaveLength(1)
    await click(button('Vazgeç'))
    expect(said()).toContain('Kaydetmeden kapatılsın mı?')
    await click(button('Kaydetmeden kapat'))
    expect(dialog()).toBeNull()
    expect(cell().closest('.grid-row')?.classList).toContain('is-deleted')
  })
})

describe('no answer (K14)', () => {
  /** Saved with 30 in place of 20, and nobody was told. */
  async function lost(): Promise<{ readonly api: FakeApi; readonly one: Store }> {
    const { routes, one, record } = server()
    let isDown = true
    const real = routes[UPDATE] as Handler
    const api = await open({
      ...routes,
      [UPDATE]: async (body) => {
        const answer = await real(body)
        return isDown ? fail(500, 'internal_error')(body) : answer
      },
      [READ]: (body) =>
        (isDown && one.version > 1 ? fail(500, 'internal_error') : ok(record()))(body),
    })
    await openWindow()
    typeInto(box('HV'), '30')
    await save()
    await pass(20_000)
    expect(alert()).toContain('kaydedilip kaydedilmediği bilinmiyor')
    isDown = false
    return { api, one }
  }

  it.each([
    ['another value', '40', 40],
    // what was sent has changed it: to have it as it was is a change
    ['what was there before', '20', 20],
  ])('saved again with %s, theirs is not told as somebody else’s', async (_name, text, value) => {
    const { api, one } = await lost()
    typeInto(box('HV'), text)
    await save()
    await pass(100)
    expect(dialog()).toBeNull()
    expect(document.body.textContent).not.toContain('Siz yazarken')
    expect(changesIn(api).at(-1)).toEqual({ rates: { air: { percent: value } } })
    expect(valueAt(one.values, { field: 'rates.percent', item: 'air' })).toBe(value)
  })

  it('put back to what it was and closed by the browser itself, it is there again and asks', async () => {
    await lost()
    typeInto(box('HV'), '20')
    const window_ = dialog()
    act(() => {
      window_?.removeAttribute('open')
      window_?.dispatchEvent(new Event('close'))
    })
    expect(dialog()).toBe(window_)
    await click(button('Kapat'))
    expect(dialog()).toBeNull()
    // and the same window opens again
    await openWindow()
    expect(dialog()?.querySelector('h2')?.textContent).toBe('T-1: değiştir')
  })

  it.each([
    ['another value', 'HV', '40'],
    ['something that cannot be read, elsewhere', 'KR', 'abc'],
  ])('typed on, %s, and the page left: that was not saved', async (_name, name, text) => {
    const { api } = await lost()
    typeInto(box(name), text)
    window.history.back()
    await go(at('settings'))
    const before = api.calledWith(`POST ${RECORDS}/query`).length
    await go(at('m/tariffs/tariff_list'))
    await pass(200)
    expect(status()).toContain(
      'T-1 kaydına ilk yazdıklarınızın kaydedilip kaydedilmediği bilinmiyor, tabloya bakın. Sonra yazdıklarınız kaydedilmedi.',
    )
    // "Yenile" stands beside it, and the rows are read once more by themselves.
    expect(getContainer().querySelector('.undo-said')?.classList).toContain('is-to-look')
    expect(api.calledWith(`POST ${RECORDS}/query`)).toHaveLength(before + 2)
  })

  it('left like that it is asked about, and the table says that nobody knows', async () => {
    await lost()
    escape()
    expect(said()).toContain('kaydedilip kaydedilmediği bilinmiyor')
    await click(button('Kapat'))
    expect(dialog()).toBeNull()
    expect(status()).toContain('T-1 kaydına yazdıklarınızın kaydedilip kaydedilmediği bilinmiyor')
    expect(status()).not.toContain('kaydedilmedi.')
    await click(button('Geri al, Ctrl+Z'))
    expect(status()).toContain('bilinmiyor')
  })
})

describe('leaving it', () => {
  it('with something typed is asked about, with Escape and with "Vazgeç"; else it goes at once', async () => {
    const api = await open(server().routes)
    await openWindow()
    escape()
    expect(dialog()).toBeNull()
    expect(document.activeElement).toBe(cell())
    await openWindow()
    typeInto(box('HV'), '30')
    escape()
    expect(said()).toContain('Yazdıklarınız kaydedilmedi. Kapatırsanız silinir.')
    await click(button('Yazmaya dön'))
    expect(box('HV').value).toBe('30')
    await click(button('Vazgeç'))
    await click(button('Kaydetmeden kapat'))
    expect([dialog(), changesIn(api)]).toEqual([null, []])
    // the next one is a new one
    await openWindow()
    expect(box('HV').value).toBe('20')
  })

  it('is asked by the browser when the tab closes, only while something is typed', async () => {
    const leaves = (): boolean =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    await open(server().routes)
    await openWindow()
    expect(leaves()).toBe(true)
    typeInto(box('HV'), '30')
    expect(leaves()).toBe(false)
    typeInto(box('HV'), '20')
    expect(leaves()).toBe(true)
  })

  it('the page is left while it is on its way: whoever comes back is told what came of it', async () => {
    const answer = gate()
    const { routes, record } = server()
    await open({ ...routes, [UPDATE]: answer.handler })
    await openWindow()
    typeInto(box('HV'), '30')
    await save()
    expect(button('Kaydediliyor…').getAttribute('aria-disabled')).toBe('true')
    escape()
    expect(dialog()).not.toBeNull()
    await go(at('settings'))
    await go(at('m/tariffs/tariff_list'))
    await pass(200)
    expect(status()).toContain('T-1 kaydediliyor…')
    await answer.release(ok({ operationId: 'op-1', record: record(), warnings: [] }))
    expect(status()).toContain('T-1 kaydedildi.')
  })

  it('or before anything was sent: that it was not saved', async () => {
    await open(server().routes)
    await openWindow()
    typeInto(box('HV'), '30')
    window.history.back()
    await go(at('settings'))
    await go(at('m/tariffs/tariff_list'))
    await pass(200)
    expect(status()).toContain('T-1 kaydına yazdıklarınız kaydedilmedi.')
  })
})
