import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FormDefinition } from '../form/types.ts'
import '../form/changing.ts'
import '../form/OpenRecordDialog.tsx'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import '../grid/row-menu/RowMenu.tsx'
import { layOutGrids } from '../grid/test-support.tsx'
import { cellsTr } from '../grid/write/messages-cells.ts'
import { PLOT_OPENS } from '../grid/write/test-opening.tsx'
import { at, go, openShell, PROJECT, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import { TARIFF } from '../test/form-fixtures.ts'
import {
  click,
  fail,
  gate,
  networkDown,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { HOLD_MS } from '../ui/hold.ts'

// An administrator changes the roles or a table while somebody types in a window over it (decision 0031, section 6): the
// rows leave the screen at once, as ever, and the window stays with what was typed (K1). It does nothing with the rights
// of before: where its form is another one by now, or closed to them, it is only read (K2).

const getContainer = setupDom()
layOutGrids()

const under = `/api/projects/${PROJECT_1}`
const RECORDS = `${under}/records/tariff`
const [VIEW, ROWS, COUNT] = [
  `GET ${under}/views/tariff_list`,
  `POST ${RECORDS}/query`,
  `POST ${RECORDS}/count`,
]
const [CREATE, READ, UPDATE, OPTIONS] = [
  `POST ${RECORDS}/create`,
  `GET ${RECORDS}/tariff-1`,
  `POST ${RECORDS}/tariff-1/update`,
  `POST ${RECORDS}/options`,
]
const CREATE_PLOT = `POST ${under}/records/plot/create`
const WRITABLE = ['code', 'plot', 'shapes', 'width_min', 'width_max', 'rates.percent', 'note']

const MENU = {
  disciplines: [],
  modules: [
    menuModule('tariffs', 'Tarifeler', null, [
      { id: 'tariff_list', type: 'grid', label: named('Tarife listesi') },
      { id: 'other_list', type: 'grid', label: named('Öteki liste') },
    ]),
  ],
}
const OTHER_VIEW = VIEW.replace('tariff_list', 'other_list')
/** The menu once the table is closed to them, and once the whole section is. */
const without = (modules: number): Handler =>
  ok(
    withMenu({
      disciplines: [],
      modules: [
        menuModule('tariffs', 'Tarifeler', null, [
          { id: 'other_list', type: 'grid', label: named('Öteki liste') },
        ]),
      ].slice(0, modules),
    }),
  )
const ME = 'GET /api/auth/me'
const column = (path: string, name: string, write?: object): object => ({
  ...{ path, label: named(name), name: named(name), type: path === 'plot' ? 'link' : 'text' },
  ...(write === undefined ? {} : { write }),
})
const plotColumn = (opens: object | null = PLOT_OPENS): object =>
  column('plot', 'Bölge', {
    ...{ field: 'plot', required: false, link: true },
    ...(opens === null ? {} : { opens }),
  })
const COLUMNS = [
  column('tariff_no', 'No'),
  column('code', 'Kod', { field: 'code', required: false }),
  plotColumn(),
]
/** A column more or less changes no form: that is what mostly happens. */
const MORE = [...COLUMNS, column('extra', 'Yeni sütun', { field: 'extra', required: false })]

/** Without the ways of the rates: the box somebody types in is not in it. */
const OTHER: FormDefinition = {
  ...TARIFF,
  sections: TARIFF.sections.filter((_, index) => index !== 1),
}

/** The form with another rule, option or order of one field, and nothing gone. */
const withField = (
  path: string,
  part: (rule: FormDefinition['sections'][number]['fields'][number]['rule']) => object,
): FormDefinition => ({
  ...TARIFF,
  sections: TARIFF.sections.map((section) => ({
    ...section,
    fields: section.fields.map((field) =>
      field.path === path ? { ...field, rule: { ...field.rule, ...part(field.rule) } } : field,
    ),
  })),
})
const NEW_OPTION = { id: 'crate', label: named('Sandık'), active: true }
/** Options come and go while somebody types (decision 0031, K70): the form asks for the same. */
const ONE_MORE = withField('shapes', ({ options = [] }) => ({ options: [...options, NEW_OPTION] }))
const ANOTHER_FORM: readonly (readonly [string, FormDefinition])[] = [
  ['asks for a value it did not', withField('width_min', () => ({ required: true }))],
  ['takes less', withField('width_min', () => ({ max: 12 }))],
  [
    'has its fields in another order',
    {
      ...TARIFF,
      sections: TARIFF.sections.map((section) => ({
        ...section,
        fields: section.fields.toReversed(),
      })),
    },
  ],
]

/** The same form in which everything is called something else: each text has a star behind it. */
const STARRED = new Set(['label', 'help', 'emptyLabel', 'description', 'text', 'empty'])
const starred = <T,>(form: T): T => {
  const star = (key: string, value: unknown): unknown => {
    if (Array.isArray(value)) return value.map((one) => star('', one))
    if (typeof value !== 'object' || value === null) return value
    const isText = STARRED.has(key)
    return Object.fromEntries(
      Object.entries(value).map(([name, one]) => [
        name,
        isText && typeof one === 'string' ? `${one}*` : star(name, one),
      ]),
    )
  }
  return star('', form) as T
}

type Values = Readonly<Record<string, unknown>>
/** What the server has by now; a test changes it. */
interface Now {
  stamp: string
  form: FormDefinition | null
  columns: readonly object[]
  version: number
  values: Values
}
const FIRST: Values = {
  ...{ tariff_no: 'T-1', code: 'K1', shapes: ['box'], regions: null, plot: null },
  ...{ width_min: 6, width_max: null, note: 'Gizli not' },
  rates: { road: { percent: 100 }, air: { percent: 20 }, sea: { percent: null } },
}
function server(): { readonly now: Now; readonly routes: Record<string, Handler> } {
  const now: Now = {
    ...{ stamp: 'first', form: TARIFF, columns: COLUMNS, version: 1, values: FIRST },
  }
  const record = (): object => ({
    ...{ id: 'tariff-1', key: 'T-1', version: now.version, values: now.values, closed: [] },
    can: { delete: false, assign: false, writable: WRITABLE },
  })
  const rows: object[] = []
  return {
    now,
    routes: {
      [VIEW]: (body) =>
        ok({
          ...{ id: 'tariff_list', stamp: now.stamp, person: user.id, recordType: 'tariff' },
          ...{ label: named('Tarife listesi'), edit: 'inline', lists: {}, filters: [], saved: [] },
          ...{ sort: [], waits: null, arrangement: AS_DEFINED },
          ...{ form: now.form, columns: now.columns },
        })(body),
      [ROWS]: (body) =>
        ok({
          rows: [
            { ...record(), can: { delete: false, assign: false, writable: 0 } },
            ...(rows as readonly object[]),
          ],
          ...{ hasMore: false, stamp: now.stamp, writableSets: [WRITABLE] },
        })(body),
      [COUNT]: (body) => ok({ count: 1 + rows.length, stamp: now.stamp })(body),
      [READ]: (body) => ok(record())(body),
      [UPDATE]: (body) => {
        const { changes } = body as { readonly changes: Values }
        now.version += 1
        now.values = { ...now.values, ...changes }
        return ok({ operationId: 'op-1', record: record(), warnings: [] })(body)
      },
      [CREATE]: (body) => {
        const { id, values } = body as { readonly id: string; readonly values: Values }
        const one = { ...{ id, version: 1, key: 'T-2', closed: [] }, values }
        const can = { delete: false, assign: false, writable: [] }
        rows.push({ ...one, values: { ...values, tariff_no: 'T-2' } })
        return ok({ operationId: 'op-2', record: { ...one, can }, warnings: [] }, 201)(body)
      },
      // Nobody has the plot; what is near it, none.
      [OPTIONS]: (body) => {
        const asked = body as { readonly resolve?: readonly object[]; readonly near?: object }
        if (asked.near !== undefined)
          return ok({ same: [], meant: [], like: null, stamp: now.stamp })(body)
        const resolved = (asked.resolve ?? []).map(() => ({ missing: true }))
        return ok({ resolved, stamp: now.stamp })(body)
      },
      [CREATE_PLOT]: (body) => {
        const { id, values } = body as { readonly id: string; readonly values: Values }
        const can = { delete: false, assign: false, writable: [] }
        const one = { ...{ id, version: 1, key: 'B-9', closed: [] }, values, can }
        return ok({ operationId: 'op-3', record: one, warnings: [] }, 201)(body)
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

const all = (selector: string): readonly HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(selector),
]
const dialog = (): HTMLElement | null => document.querySelector('dialog.form-dialog[open]')
const grid = (): HTMLElement | null => getContainer().querySelector('[role="grid"]')
const said = (): string => dialog()?.textContent ?? ''
const alert = (): string => dialog()?.querySelector('.form-foot .alert')?.textContent ?? ''
const status = (): string => getContainer().querySelector('.grid-status')?.textContent ?? ''
const openTab = (): string =>
  getContainer().querySelector('.module-title [aria-current="page"]')?.textContent.trim() ?? ''
const boxesIn = (): readonly HTMLInputElement[] => [
  ...document.querySelectorAll<HTMLInputElement>(
    'dialog.form-dialog input, dialog.form-dialog textarea, dialog.form-dialog select',
  ),
]
/** What stands as a text in place of a box. */
const texts = (): readonly string[] =>
  all('dialog.form-dialog .form-value').map((one) => one.textContent)
const button = (name: string): HTMLElement => {
  const found = all('button, [role="menuitem"]').findLast((one) =>
    [one.textContent.trim(), one.getAttribute('aria-label')].includes(name),
  )
  if (found === undefined) throw new Error(`no button "${name}"`)
  return found
}
const cell = (name: string): HTMLElement => {
  const at_ = all('[role="columnheader"]').find((one) => one.getAttribute('aria-label') === name)
  const found = getContainer().querySelector<HTMLElement>(
    `.grid-body [data-row="0"] [data-column="${at_?.dataset['column'] ?? '?'}"]`,
  )
  if (found === null) throw new Error(`no cell ${name}`)
  return found
}
const box = (name: string): HTMLInputElement => {
  const found = boxesIn().find((one) =>
    (one.getAttribute('aria-labelledby') ?? '')
      .split(' ')
      .some((id) => document.getElementById(id)?.textContent === name),
  )
  if (found === undefined) throw new Error(`no box "${name}"`)
  return found
}
const typeInto = (element: HTMLInputElement, value: string): void => {
  const { prototype } =
    element instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
  act(() => {
    element.focus()
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const press = (key: string): void => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
  })
}

interface Site {
  readonly api: FakeApi
  readonly now: Now
}
async function open(more: Readonly<Record<string, Handler>> = {}): Promise<Site> {
  const { now, routes } = server()
  const api = await openShell(withMenu(MENU), {
    path: at('m/tariffs/tariff_list'),
    routes: { ...routes, ...more },
  })
  await act(() => vi.dynamicImportSettled())
  await pass(200)
  return { api, now }
}
/** The table hears of it with the next answer, as when somebody comes back to the tab. */
async function hears(): Promise<void> {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await pass(1)
}
async function changed({ now }: Site, next: Partial<Now>): Promise<void> {
  Object.assign(now, { stamp: `${now.stamp}, and another` }, next)
  await hears()
  await pass(50)
}
const called = ({ api }: Site, route: string): readonly unknown[] =>
  api.calledWith(route).map(({ body }) => body)

/** One of the three windows, with something typed in it. */
interface Opened {
  readonly site: Site
  readonly typed: () => HTMLInputElement
  readonly text: string
}
interface WindowCase {
  readonly name: string
  readonly opens: (more?: Readonly<Record<string, Handler>>) => Promise<Opened>
  readonly save: string
  /** The question that saves it. */
  readonly sends: string
  readonly sent: object
  /** Its form is another one. */
  readonly other: Partial<Now>
  /** It is closed to them. */
  readonly closed: Partial<Now>
  /** Its fields are called something else, and are the same. */
  readonly renamed: Partial<Now>
  /** A field of it that nobody has typed into. */
  readonly beside: string
}
const adding: WindowCase = {
  ...{ name: 'a record is added in', save: 'Kaydet', sends: CREATE },
  sent: { values: { rates: { road: { percent: 35 } } } },
  opens: async (more) => {
    const site = await open(more)
    await click(button('Tarife ekle'))
    typeInto(box('KR'), '35')
    return { site, typed: () => box('KR'), text: '35' }
  },
  ...{ other: { form: OTHER }, closed: { form: null } },
  ...{ renamed: { form: starred(TARIFF) }, beside: 'Shape' },
}
const changing: WindowCase = {
  ...{ name: 'a record is changed in', save: 'Kaydet', sends: UPDATE },
  sent: { version: 1, changes: { rates: { road: { percent: 35 } } } },
  opens: async (more) => {
    const site = await open(more)
    await click(cell('Kod'))
    await click(button('Satır işlemleri'))
    await click(button('Değiştir'))
    await pass(HOLD_MS)
    typeInto(box('KR'), '35')
    return { site, typed: () => box('KR'), text: '35' }
  },
  ...{ other: { form: OTHER }, closed: { form: null } },
  ...{ renamed: { form: starred(TARIFF) }, beside: 'Shape' },
}
const opening: WindowCase = {
  ...{ name: 'a record is opened in from a cell', save: 'Aç', sends: CREATE_PLOT },
  sent: { values: { plot_no: 'B-9', state: '35' } },
  opens: async (more) => {
    const site = await open(more)
    await click(cell('Bölge'))
    press('B')
    typeInto(document.querySelector<HTMLInputElement>('.cell-box') as HTMLInputElement, 'B-9')
    press('Enter')
    await pass(400)
    await click(button('Yeni Bölge aç'))
    await pass(1_000)
    typeInto(box('Durum'), '35')
    return { site, typed: () => box('Durum'), text: '35' }
  },
  other: {
    columns: [
      ...COLUMNS.slice(0, 2),
      plotColumn({
        ...PLOT_OPENS,
        form: { ...PLOT_OPENS.form, sections: [{ fields: [PLOT_OPENS.number] }] },
      }),
    ],
  },
  closed: { columns: [...COLUMNS.slice(0, 2), plotColumn(null)] },
  renamed: { columns: [...COLUMNS.slice(0, 2), plotColumn(starred(PLOT_OPENS))] },
  beside: 'Bakan',
}
const WINDOWS = [adding, changing, opening].map((one) => [one.name, one] as const)
const CHANGED =
  'Bu form siz yazarken değişti. Yazdıklarınız yukarıda; pencereyi kapatıp yeniden açın.'

const OVER =
  'Bu form size artık açık değil. Yazdıklarınız yukarıda; gerekiyorsa kopyalayıp pencereyi kapatın.'
const asOther = async (own: Handler, body: unknown): Promise<Response> => {
  const { data } = (await (await own(body)).json()) as { readonly data: object }
  return ok({ ...data, person: '0191aaaa-0000-7000-8000-00000000beef' })(body)
}

describe.each(WINDOWS)('the window %s', (_name, one) => {
  const { opens, save, sends, sent, other, closed, renamed, beside } = one

  it('stays with what was typed and with the focus while the rows go, and saves after it (K1)', async () => {
    const { site, typed, text } = await opens()
    const element = typed()
    const view = gate()
    site.now.stamp = 'second'
    const own = site.api.routes.get(VIEW) as Handler
    site.now.columns = MORE
    site.api.routes.set(VIEW, view.handler)
    await hears()
    expect(grid()).toBeNull()
    expect(typed()).toBe(element)
    expect([element.value, document.activeElement]).toEqual([text, element])
    await view.release(own)
    await pass(50)
    expect(grid()?.textContent).toContain('Yeni sütun')
    expect(typed()).toBe(element)
    expect([element.value, element.readOnly, document.activeElement]).toEqual([
      ...[text, false, element],
    ])
    expect(alert()).toBe('')
    await pass(HOLD_MS)
    await click(button(save))
    await pass(50)
    expect(dialog()).toBeNull()
    expect(called(site, sends)).toMatchObject([sent])
  })

  it('is only read once its form is another one: what was typed is there, what was read is not (K2)', async () => {
    const { site, text } = await opens()
    await changed(site, other)
    expect(alert()).toBe(CHANGED)
    expect(document.activeElement?.className).toBe('alert')
    expect([boxesIn(), texts()]).toEqual([[], [text]])
    expect(said()).not.toContain('Gizli not')
    expect(said()).not.toContain('%')
    expect(button(save).getAttribute('aria-disabled')).toBe('true')
    await pass(HOLD_MS)
    await click(button(save))
    act(() => {
      dialog()
        ?.querySelector('form')
        ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    await pass(50)
    expect(called(site, sends)).toEqual([])
    // It stays so, though the form is that of before again: nothing comes back under their eyes.
    await changed(site, { form: TARIFF, columns: COLUMNS })
    expect([alert(), texts()]).toEqual([CHANGED, [text]])
    await click(button('Vazgeç'))
    expect(said()).toContain('Kaydetmeden kapatılsın mı?')
    await click(button('Kaydetmeden kapat'))
    expect(dialog()).toBeNull()
  })

  it('goes on under new names: one that is only called something else is the same form (K20)', async () => {
    const { site, typed, text } = await opens()
    const element = typed()
    expect(said()).toContain(beside)
    await changed(site, renamed)
    expect(alert()).toBe('')
    expect([element.isConnected, element.value, document.activeElement]).toEqual([
      ...[true, text, element],
    ])
    expect(said()).toContain(`${beside}*`)
    await pass(HOLD_MS)
    await click(button(save))
    await pass(50)
    expect(dialog()).toBeNull()
    expect(called(site, sends)).toMatchObject([sent])
  })

  it('under new names it is locked as ever once a field of it is gone (K20)', async () => {
    const { site, text } = await opens()
    await changed(site, renamed)
    await changed(site, other)
    expect(alert()).toBe(CHANGED)
    expect(texts()).toEqual([text])
  })

  it('and once it is closed to them: they are not told to open it again', async () => {
    const { site, text } = await opens()
    await changed(site, closed)
    expect(alert()).toBe(
      'Bu form size artık açık değil. Yazdıklarınız yukarıda; gerekiyorsa kopyalayıp pencereyi kapatın.',
    )
    expect([boxesIn(), texts()]).toEqual([[], [text]])
  })

  it.each([
    ['the table is, and the menu does not know yet', null],
    ['the table is', without(1)],
    ['the whole section is', without(0)],
  ])('and once %s', async (_what, menu) => {
    const { site, text } = await opens({})
    site.api.routes.set(VIEW, fail(404, 'not_found'))
    if (menu !== null) site.api.routes.set(PROJECT, menu)
    await changed(site, {})
    expect(grid()).toBeNull()
    expect(getContainer().textContent).toContain('Bu bölüm bulunamadı')
    expect(alert()).toBe(OVER)
    expect(document.activeElement?.className).toBe('alert')
    expect([boxesIn(), texts()]).toEqual([[], [text]])
    expect(said()).not.toContain('T-1')
    expect(said()).not.toContain('Gizli not')
    await pass(HOLD_MS)
    await click(button(save))
    expect(called(site, sends)).toEqual([])
    // Theirs again, the table is there and the window stays as it is.
    site.api.routes.set(PROJECT, ok(withMenu(MENU)))
    site.api.routes.set(VIEW, server().routes[VIEW] as Handler)
    site.now.stamp = 'first'
    await hears()
    await pass(200)
    if (menu !== null) expect(grid()).not.toBeNull()
    expect([alert(), texts()]).toEqual([OVER, [text]])
    await click(button('Vazgeç'))
    await click(button('Kaydetmeden kapat'))
    expect(dialog()).toBeNull()
  })

  it('goes at once when the table is read as another person, also where nobody can say who', async () => {
    const { site } = await opens()
    const own = site.api.routes.get(VIEW) as Handler
    site.api.routes.set(VIEW, (body) => asOther(own, body))
    const me = gate()
    site.api.routes.set(ME, me.handler)
    await changed(site, {})
    expect([dialog(), grid()]).toEqual([null, null])
    await me.release(networkDown)
    await pass(50)
    expect([dialog(), grid()]).toEqual([null, null])
    // Nor does it come back with the table.
    site.api.routes.set(VIEW, own)
    await click(button('Yeniden dene'))
    await pass(200)
    expect(grid()).not.toBeNull()
    expect(dialog()).toBeNull()
  })

  it('a press while the table is read waits for it, and goes where the form is the same', async () => {
    const { site } = await opens()
    const view = gate()
    const own = site.api.routes.get(VIEW) as Handler
    site.now.stamp = 'second'
    site.api.routes.set(VIEW, view.handler)
    await hears()
    await pass(HOLD_MS)
    await click(button(save))
    await pass(50)
    expect(called(site, sends)).toEqual([])
    expect(said()).toContain('Kaydediliyor…')
    await view.release(own)
    await pass(50)
    expect(called(site, sends)).toMatchObject([sent])
    expect(dialog()).toBeNull()
  })

  it('and goes nowhere where it is another one', async () => {
    const { site, text } = await opens()
    const view = gate()
    const own = site.api.routes.get(VIEW) as Handler
    Object.assign(site.now, { stamp: 'second' }, other)
    site.api.routes.set(VIEW, view.handler)
    await hears()
    await pass(HOLD_MS)
    await click(button(save))
    await view.release(own)
    await pass(50)
    expect(called(site, sends)).toEqual([])
    expect([alert(), texts()]).toEqual([CHANGED, [text]])
  })

  it('of which nobody knows whether it was saved says that too, and the page looks', async () => {
    const answer = gate()
    const { site, text } = await opens({ [sends]: answer.handler })
    await pass(HOLD_MS)
    await click(button(save))
    await changed(site, other)
    // What is on its way is not taken from under it.
    expect(said()).toContain('Kaydediliyor…')
    site.api.routes.set(READ, fail(500, 'internal_error'))
    site.api.routes.set(sends, fail(500, 'internal_error'))
    await answer.release(fail(500, 'internal_error'))
    await pass(20_000)
    expect(alert()).toBe(
      'Bu form siz yazarken değişti. Yazdıklarınızın kaydedilip kaydedilmediği bilinmiyor; pencereyi kapatıp tabloya bakın.',
    )
    expect(texts()).toEqual([text])
    await click(button('Vazgeç'))
    expect(said()).toContain('Pencere kapatılsın mı?')
    await click(button('Kapat'))
    expect(dialog()).toBeNull()
  })

  it('closes with another table', async () => {
    await opens()
    await go(at('m/tariffs/other_list'))
    // The cell that waits for the number is not saved: that is asked about first, as ever.
    if (all('dialog[open]').length > 1) await click(button(cellsTr.leave))
    await pass(50)
    expect(window.location.pathname).toBe(at('m/tariffs/other_list'))
    expect(dialog()).toBeNull()
  })
})

describe.each([adding, changing].map((one) => [one.name, one] as const))(
  'the window %s, over a form that is another one',
  (_name, { opens }) => {
    it.each(ANOTHER_FORM)('is only read once it %s (K20)', async (_what, form) => {
      const { site, text } = await opens()
      await changed(site, { form })
      expect(alert()).toBe(CHANGED)
      expect(texts()).toEqual([text])
    })

    it('goes on with one more option in it, which can be chosen (0031, K70)', async () => {
      const { site, typed } = await opens()
      const element = typed()
      await changed(site, { form: ONE_MORE })
      expect(alert()).toBe('')
      expect(element.isConnected).toBe(true)
      expect(said()).toContain(NEW_OPTION.label.tr)
    })
  },
)

describe('with nothing typed', () => {
  it('it says only that, and goes without a question', async () => {
    const site = await open()
    await click(button('Tarife ekle'))
    await changed(site, { form: OTHER })
    expect(alert()).toBe('Bu form değişti. Pencereyi kapatıp yeniden açın.')
    await click(button('Vazgeç'))
    expect(dialog()).toBeNull()
    // The button it was opened from is another one by now.
    expect(document.activeElement).toBe(button('Tarife ekle'))
    await click(button('Tarife ekle'))
    expect([alert(), boxesIn().length > 0]).toEqual(['', true])
  })
})

describe('a table that is closed to them', () => {
  it.each([
    ['the table', without(1)],
    ['the whole section', without(0)],
  ])('%s: a window with nothing typed goes with it, without a word', async (_what, menu) => {
    const site = await open()
    await click(button('Tarife ekle'))
    site.api.routes.set(VIEW, fail(404, 'not_found'))
    site.api.routes.set(PROJECT, menu)
    await changed(site, {})
    expect(dialog()).toBeNull()
    expect(getContainer().textContent).toContain('Bu bölüm bulunamadı')
  })

  it('the first one of a section: the next one comes, and the window stays over it', async () => {
    const site = await open()
    await go(at('m/tariffs'))
    await pass(200)
    await click(button('Tarife ekle'))
    typeInto(box('KR'), '35')
    const other = VIEW.replace('tariff_list', 'other_list')
    site.api.routes.set(other, site.api.routes.get(VIEW) as Handler)
    site.api.routes.set(VIEW, fail(404, 'not_found'))
    site.api.routes.set(PROJECT, without(1))
    await changed(site, {})
    await pass(200)
    expect(grid()).not.toBeNull()
    expect([alert(), texts()]).toEqual([OVER, ['35']])
    await click(button('Vazgeç'))
    await click(button('Kaydetmeden kapat'))
    expect(dialog()).toBeNull()
  })

  it.each([
    ['a table', 'no', null],
    ['the first one, that had been closed', 'a', OVER],
  ])('given %s before the one they are in, they stay in it', async (_what, window_, says) => {
    const site = await open()
    site.api.routes.set(OTHER_VIEW, site.api.routes.get(VIEW) as Handler)
    if (window_ === 'no') site.api.routes.set(PROJECT, without(1))
    await go(at('settings'))
    await hears()
    await pass(50)
    await go(at('m/tariffs'))
    await pass(200)
    await click(button('Tarife ekle'))
    typeInto(box('KR'), '35')
    if (window_ === 'a') {
      site.api.routes.set(PROJECT, without(1))
      await changed(site, {})
      await pass(200)
    }
    const rows = grid()
    expect(rows).not.toBeNull()
    site.api.routes.set(PROJECT, ok(withMenu(MENU)))
    await hears()
    await pass(200)
    expect(openTab()).toBe('Öteki liste')
    expect(grid()).toBe(rows)
    expect(says === null ? box('KR').value : texts()[0]).toBe('35')
    expect(alert()).toBe(says ?? '')
    // Whoever wants the first one presses it.
    await go(at('m/tariffs/tariff_list'))
    await pass(200)
    expect([openTab(), grid() === null]).toEqual(['Tarife listesi', false])
  })

  it('is told of once, also where the section is there', async () => {
    const { site } = await adding.opens()
    site.api.routes.set(PROJECT, without(1))
    site.api.routes.set(VIEW, fail(404, 'not_found'))
    await changed(site, {})
    await pass(200)
    expect(alert()).toBe(OVER)
    expect(getContainer().textContent.split('Bu bölüm bulunamadı')).toHaveLength(2)
  })

  it('one whose answer was lost says so, also where the box was emptied after it', async () => {
    const { site } = await adding.opens({ [CREATE]: networkDown })
    await pass(HOLD_MS)
    await click(button('Kaydet'))
    await pass(20_000)
    typeInto(box('KR'), '')
    site.api.routes.set(PROJECT, without(1))
    await hears()
    await pass(50)
    expect(alert()).toContain('kaydedilip kaydedilmediği bilinmiyor')
  })

  it('signed out in another tab: the place of the table is kept once', async () => {
    const tabs = new Set<EventTarget>()
    vi.stubGlobal(
      'BroadcastChannel',
      class extends EventTarget {
        constructor() {
          super()
          tabs.add(this)
        }
        readonly postMessage = (): void => undefined
        readonly close = (): void => undefined
      },
    )
    const site = await open()
    await go(at('m/tariffs'))
    await pass(200)
    site.api.routes.set(OTHER_VIEW, site.api.routes.get(VIEW) as Handler)
    site.api.routes.set(PROJECT, without(1))
    await changed(site, {})
    await pass(200)
    expect(grid()).not.toBeNull()
    site.api.routes.set(ME, gate().handler)
    act(() => {
      const data = { is: 'signed_out', person: user.id }
      for (const tab of tabs) tab.dispatchEvent(new MessageEvent('message', { data }))
    })
    await pass(50)
    expect(grid()).toBeNull()
    expect(all('.table-placeholder')).toHaveLength(1)
  })

  it('a window that was only read already says so now, and goes where nothing is typed', async () => {
    const site = await open()
    await click(button('Tarife ekle'))
    await changed(site, { form: OTHER })
    expect(alert()).toBe('Bu form değişti. Pencereyi kapatıp yeniden açın.')
    // The menu alone has said it: the rows go with that.
    expect(grid()).not.toBeNull()
    site.api.routes.set(PROJECT, without(1))
    await hears()
    await pass(50)
    expect([dialog(), grid()]).toEqual([null, null])
  })

  it('a window with something typed goes with another page, as ever', async () => {
    const { site } = await adding.opens()
    site.api.routes.set(PROJECT, without(1))
    await hears()
    await pass(50)
    expect(alert()).toBe(OVER)
    await go(at('m/tariffs/other_list'))
    await pass(50)
    expect(dialog()).toBeNull()
  })
})

describe('a table that is read anew again and again', () => {
  it('is there each time, as long as its rows came between', async () => {
    const site = await open()
    for (let times = 0; times < 5; times += 1) {
      await changed(site, {})
      await pass(100)
      expect(grid()?.textContent).toContain('K1')
    }
  })
})

describe('a request that was sent before the window was only read', () => {
  it('is asked for again, for what became of it', async () => {
    const answer = gate()
    const { site } = await changing.opens({ [UPDATE]: answer.handler })
    const own = server().routes[UPDATE] as Handler
    await pass(HOLD_MS)
    await click(button('Kaydet'))
    await changed(site, { form: OTHER })
    site.api.routes.set(UPDATE, own)
    await answer.release(networkDown)
    await pass(5_000)
    const asked = called(site, UPDATE) as readonly { readonly requestId: string }[]
    expect(asked.map(({ requestId }) => requestId)).toEqual(Array(2).fill(asked[0]?.requestId))
    expect(dialog()).toBeNull()
    expect(status()).toContain('Kaydedildi')
  })

  it('one that waits for the table goes on when the page is left', async () => {
    const { site } = await changing.opens()
    site.now.stamp = 'second'
    site.api.routes.set(VIEW, gate().handler)
    await hears()
    await pass(HOLD_MS)
    await click(button('Kaydet'))
    expect(called(site, UPDATE)).toEqual([])
    await go(at('settings'))
    await pass(50)
    expect(called(site, UPDATE)).toHaveLength(1)
  })
})

describe('a window over a table whose cells are somebody else’s by now', () => {
  it('goes, also where nobody can say who it is', async () => {
    const answer = gate()
    const site = await open({ [UPDATE]: answer.handler })
    await click(cell('Kod'))
    press('K')
    typeInto(document.querySelector<HTMLInputElement>('.cell-box') as HTMLInputElement, 'K2')
    press('Enter')
    await click(button('Tarife ekle'))
    typeInto(box('KR'), '35')
    site.api.routes.set(ME, networkDown)
    expect(dialog()).not.toBeNull()
    await answer.release(fail(409, 'person_changed'))
    await pass(50)
    expect(dialog()).toBeNull()
  })
})

describe('a window that is closed while the table is read', () => {
  it('leaves the person in the table that comes', async () => {
    const { site } = await changing.opens()
    const view = gate()
    const own = site.api.routes.get(VIEW) as Handler
    site.now.stamp = 'second'
    site.api.routes.set(VIEW, view.handler)
    await hears()
    await click(button('Vazgeç'))
    await click(button('Kaydetmeden kapat'))
    expect(dialog()).toBeNull()
    await view.release(own)
    await pass(200)
    expect(document.activeElement).toBe(grid())
  })
})

describe('the record that is changed', () => {
  it('is read once more: what somebody else has changed is marked', async () => {
    const { site } = await changing.opens()
    const before = called(site, READ).length
    await changed(site, { version: 2, values: { ...FIRST, width_min: 4 } })
    expect(called(site, READ)).toHaveLength(before + 1)
    expect(alert()).toBe('Siz yazarken bu kayıt değişti. Kontrol edip yeniden kaydedin.')
    expect(said()).toContain('değişti, önce 6 idi')
    expect(box('KR').value).toBe('35')
    await pass(HOLD_MS)
    await click(button('Kaydet'))
    expect(called(site, UPDATE)).toMatchObject([{ version: 2 }])
  })

  it('marked and then locked, it says nothing any more of what somebody else has made of it', async () => {
    const { site } = await changing.opens()
    const rates = { ...(FIRST['rates'] as object), road: { percent: 47 } }
    await changed(site, { version: 2, values: { ...FIRST, rates } })
    expect(said()).toContain('Şimdi kayıtta: 47')
    await changed(site, { form: OTHER })
    expect(alert()).toBe(CHANGED)
    expect(texts()).toEqual(['35'])
    expect(all('dialog.form-dialog .form-mark')).toEqual([])
  })

  it('asks for the columns there are by now, and says all to the table there is', async () => {
    const { site } = await changing.opens()
    await changed(site, { columns: [COLUMNS[0] as object, COLUMNS[2] as object] })
    await pass(HOLD_MS)
    await click(button('Kaydet'))
    const [asked] = called(site, UPDATE) as readonly { readonly columns: readonly string[] }[]
    expect(asked?.columns).not.toContain('code')
    expect(asked?.columns).toContain('plot')
    expect(status()).toContain('Kaydedildi')
  })

  it('closed to them by now: what was typed is read, and nothing of the record', async () => {
    const { site } = await changing.opens()
    site.api.routes.set(READ, fail(404, 'not_found'))
    await changed(site, {})
    expect(alert()).toBe(
      'Bu kayıt silinmiş ya da size artık açık değil. Yazdıklarınız yukarıda; gerekiyorsa kopyalayıp pencereyi kapatın.',
    )
    expect([boxesIn(), texts()]).toEqual([[], ['35']])
    expect(said()).not.toContain('T-1')
    expect(said()).not.toContain('Gizli not')
  })

  it('what they have emptied is told as well', async () => {
    const { site } = await changing.opens()
    typeInto(box('Not'), '')
    await changed(site, { form: OTHER })
    expect(texts()).toEqual(['35', 'boş'])
    expect(dialog()?.querySelector('h2')?.textContent).toBe('T-1: değiştir')
  })

  it('left while the table is read: that it was not saved is said', async () => {
    const { site } = await changing.opens()
    site.now.stamp = 'second'
    site.api.routes.set(VIEW, gate().handler)
    await hears()
    await go(at('settings'))
    const { now, routes } = server()
    now.stamp = 'second'
    site.api.routes.set(VIEW, routes[VIEW] as Handler)
    site.api.routes.set(ROWS, routes[ROWS] as Handler)
    site.api.routes.set(COUNT, routes[COUNT] as Handler)
    await go(at('m/tariffs/tariff_list'))
    await pass(200)
    expect(status()).toContain('yazdıklarınız kaydedilmedi.')
  })
})

describe('the cell that waits for the record that is opened', () => {
  it('is linked also where "Aç" was pressed while the table was on its way', async () => {
    const { site } = await opening.opens()
    const view = gate()
    const own = site.api.routes.get(VIEW) as Handler
    site.now.stamp = 'second'
    site.api.routes.set(VIEW, view.handler)
    await hears()
    await click(button('Aç'))
    const plot = { id: 'plot-9' }
    site.api.routes.set(OPTIONS, ok({ resolved: [plot], stamp: 'second' }))
    await view.release(own)
    await pass(400)
    expect(dialog()).toBeNull()
    expect(called(site, UPDATE)).toMatchObject([{ changes: { plot } }])
  })

  it('is linked once the record is there', async () => {
    const { site } = await opening.opens()
    await changed(site, { columns: MORE })
    await pass(HOLD_MS)
    const plot = { id: 'plot-9' }
    site.api.routes.set(OPTIONS, ok({ resolved: [plot], stamp: site.now.stamp }))
    await click(button('Aç'))
    await pass(400)
    expect(dialog()).toBeNull()
    expect(called(site, UPDATE)).toMatchObject([{ changes: { plot } }])
  })
})
