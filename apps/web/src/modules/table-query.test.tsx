import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { writeTr } from '../grid/write/messages-write.ts'
import { messages } from '../messages.ts'
import {
  at,
  comeBackToTheTab,
  go,
  menuLines,
  openShell,
  PROJECT,
  withMenu,
} from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1, type MenuFixture } from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  fail,
  flush,
  gate,
  goBack,
  menuProject,
  ok,
  setupDom,
  type as typeInto,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

// Asking a table (decision 0021, 6-1c-2): the search, the filters and the order, what of them stands
// where, and whose they are. Lifts, of which the program has never heard.

const tr = messages.tr
const getContainer = setupDom()
layOutGrids()
afterEach(() => {
  vi.restoreAllMocks()
})

const under = (rest: string): string => `/api/projects/${PROJECT_1}/${rest}`
const VIEW = `GET ${under('views/lift_list')}`
const ROWS = `POST ${under('records/lift/query')}`
const COUNT = `POST ${under('records/lift/count')}`
const OPTIONS = `POST ${under('records/lift/options')}`
const ME = 'GET /api/auth/me'
const TABLE = at('m/lifts')

const lifts = (label: string): MenuFixture => ({
  disciplines: [{ id: 'tower', label: named('Kule') }],
  modules: [
    menuModule('lifts', label, 'tower', [
      { id: 'lift_list', type: 'grid', label: named('Asansör listesi') },
    ]),
  ],
})

const column = (path: string, name: string, type: string, more: object = {}): object => ({
  ...{ path, label: named(name), name: named(name), type, sort: true, filter: true },
  ...more,
})
const view = (more: object = {}): object => ({
  ...{ id: 'lift_list', stamp: 'first', person: user.id, recordType: 'lift' },
  ...{ label: named('Asansör listesi'), edit: 'none', waits: null, form: null },
  ...{ search: true, sort: [{ path: 'lift_no' }] },
  arrangement: AS_DEFINED,
  columns: [
    column('lift_no', 'Asansör no', 'text', { frozen: true }),
    column('kind', 'Tür', 'choice', { list: 'kinds' }),
    column('owner', 'Sahibi', 'party'),
    column('hall', 'Salon', 'link'),
    column('load', 'Yük', 'number', { unit: 'kg' }),
    { ...column('seen', 'Görülme', 'date'), sort: undefined, filter: undefined },
    column('opened', 'Açılış', 'date'),
    column('keeper', 'Bakan', 'user', { sort: undefined }),
  ],
  lists: {
    kinds: [
      { id: 'goods', label: named('Yük asansörü'), active: true },
      { id: 'old', label: named('Eski tip'), active: false },
    ],
  },
  filters: ['kind', 'owner', 'hall', 'load', 'opened', 'keeper'],
  saved: [{ id: 'running', label: named('Çalışanlar') }],
  ...more,
})
const lift = (name: string, more: object = {}): object => ({
  ...{ id: `id-${name}`, version: 1, key: name, closed: [], values: { lift_no: name } },
  ...more,
})
const page = (rows: readonly object[], stamp = 'first'): Handler =>
  ok({ rows, hasMore: false, stamp })
const count = (n: number, stamp = 'first'): Handler => ok({ count: n, stamp })
const names = (options: readonly object[], stamp = 'first'): Handler =>
  ok({ options, hasMore: false, stamp })

const open = (
  routes: Readonly<Record<string, Handler>> = {},
  { query = '', state }: { readonly query?: string; readonly state?: unknown } = {},
): Promise<FakeApi> =>
  openShell(withMenu(lifts('Asansörler')), {
    ...{ path: `${TABLE}${query}`, state },
    routes: { [VIEW]: ok(view()), [ROWS]: page([lift('A1')]), [COUNT]: count(1), ...routes },
  })

const main = (): HTMLElement => {
  const found = getContainer().querySelector('main')
  if (found === null) throw new Error('no page')
  return found
}
const cells = (): readonly string[] =>
  [...main().querySelectorAll('[role="gridcell"][data-column="0"]')].map((one) => one.textContent)
const box = (label: string): HTMLInputElement => {
  const found = main().querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
  if (found === null) throw new Error(`no box "${label}"`)
  return found
}
/** Something to tick, by its words. */
const tick = async (label: string): Promise<void> => {
  const found = [...main().querySelectorAll('label')].find(
    (one) => one.textContent.trim() === label,
  )
  if (found === undefined) throw new Error(`nothing to tick: "${label}"`)
  await click(found)
}
const heading = (name: string): HTMLElement => {
  const found = main().querySelector<HTMLElement>(`[role="columnheader"][aria-label="${name}"]`)
  if (found === null) throw new Error(`no heading "${name}"`)
  return found
}
/** Until somebody has stopped typing for long enough. */
const pause = async (): Promise<void> => {
  await act(() => new Promise((resolve) => setTimeout(resolve, 350)))
  await flush()
}
const bodies = (api: FakeApi, key: string): readonly Readonly<Record<string, unknown>>[] =>
  api.calledWith(key).map(({ body }) => body as Readonly<Record<string, unknown>>)
const lastBody = (api: FakeApi, key = ROWS): Readonly<Record<string, unknown>> => {
  const last = bodies(api, key).at(-1)
  if (last === undefined) throw new Error('not asked')
  return last
}
const entry = (): string => JSON.stringify(window.history.state)

describe('the search', () => {
  it('waits until the typing stops, and asks once for what stands there', async () => {
    const api = await open()
    for (const text of ['A', 'A-', 'A-7 ']) typeInto(box(tr.filter_search), text)
    expect(bodies(api, ROWS)).toHaveLength(1)
    await pause()
    expect(bodies(api, ROWS).slice(1)).toMatchObject([{ search: 'A-7', view: 'lift_list' }])
    expect(lastBody(api, COUNT)).toEqual({ view: 'lift_list', search: 'A-7' })
    // The space somebody typed is still there to go on after.
    expect(box(tr.filter_search).value).toBe('A-7 ')
  })

  it('never shows the answer to an earlier text, whichever comes last', async () => {
    const [slow, fast] = [gate(), gate()]
    const api = await open({
      [ROWS]: (body) => {
        const { search } = body as { readonly search?: string }
        if (search === undefined) return page([lift('A1')])(body)
        return (search === 'es' ? slow : fast).handler(body)
      },
    })
    typeInto(box(tr.filter_search), 'es')
    await pause()
    typeInto(box(tr.filter_search), 'yeni')
    await pause()
    expect(cells()).toEqual(['A1'])
    await fast.release(page([lift('YENİ')]))
    expect(cells()).toEqual(['YENİ'])
    await slow.release(page([lift('ESKİ')]))
    expect(cells()).toEqual(['YENİ'])
    expect(bodies(api, ROWS)).toHaveLength(3)
  })

  it('asks for the last of many while two lists are on their way, and for none between', async () => {
    const held = gate()
    const api = await open({
      [ROWS]: (body) =>
        (body as { readonly search?: string }).search === undefined
          ? page([lift('A1')])(body)
          : held.handler(body),
    })
    for (const text of ['bir', 'iki', 'üç', 'dört']) {
      typeInto(box(tr.filter_search), text)
      await pause()
    }
    const searches = (): readonly unknown[] => bodies(api, ROWS).map(({ search }) => search)
    expect(searches()).toEqual([undefined, 'bir', 'iki'])
    await held.release(page([lift('X')]))
    expect(searches()).toEqual([undefined, 'bir', 'iki', 'dört'])
  })

  it('is not there where the records have no number', async () => {
    const kept = { person: user.id, view: 'lift_list', search: 'ARANAN', filters: {} }
    const api = await open(
      { [VIEW]: ok(view({ search: undefined })) },
      { state: { table: { ...kept, row: 0, left: 0 } } },
    )
    expect(main().querySelector('[role="search"]')).toBeNull()
    expect(main().querySelector('.grid-filters')).not.toBeNull()
    expect(lastBody(api)).not.toHaveProperty('search')
  })

  it('that is still being typed goes when everything is cleared, and the order stays', async () => {
    const api = await open({}, { query: '?sort=load&saved=running' })
    typeInto(box(tr.filter_search), 'W03')
    await click(button(tr.filter_clear))
    expect(box(tr.filter_search).value).toBe('')
    expect(document.activeElement).toBe(box(tr.filter_search))
    await pause()
    expect(box(tr.filter_search).value).toBe('')
    expect(window.location.search).toBe('?sort=load')
    expect(bodies(api, ROWS).some((body) => 'search' in body)).toBe(false)
    expect(lastBody(api)).not.toHaveProperty('saved')
  })

  it('says of a record found by an earlier number which one that was', async () => {
    await open({
      [ROWS]: page([lift('K1 / A2', { oldKey: ['K1', 'A7'], values: { lift_no: 'A2' } })]),
    })
    expect(cells()).toEqual(['A2 eski: A7'])
  })
})

describe('a filter', () => {
  it('by a choice is ticked in a box, holds at once and says what it is set to', async () => {
    const api = await open()
    await click(button('Tür'))
    await tick('Yük asansörü')
    expect(lastBody(api)).toMatchObject({ filter: { field: 'kind', in: ['goods'] } })
    await tick('Eski tipartık kullanılmıyor')
    await tick(tr.filter_empty)
    const filter = { field: 'kind', in: ['goods', 'old', null] }
    expect(lastBody(api)).toMatchObject({ filter })
    expect(lastBody(api, COUNT)).toEqual({ view: 'lift_list', filter })
    expect(button('Tür: Yük asansörü ve 1 seçim daha ya da boş')).toBeDefined()
    await click(button(tr.filter_clear_one))
    expect(lastBody(api)).not.toHaveProperty('filter')
    expect(button('Tür').getAttribute('aria-expanded')).toBe('true')
  })

  it('by a company or a record has the ones the server gives, looked for by a part of the name', async () => {
    const api = await open({
      [OPTIONS]: (body) => {
        const { search } = body as { readonly search?: string }
        const all = [
          { id: 'p1', label: 'Örnek Yapı' },
          { id: 'p2', label: 'Deneme Montaj' },
        ]
        return names(all.filter(({ label }) => label.includes(search ?? '')))(body)
      },
    })
    await click(button('Sahibi'))
    await tick('Deneme Montaj')
    expect(lastBody(api)).toMatchObject({ filter: { field: 'owner', in: ['p2'] } })
    typeInto(box(tr.filter_find), 'Örnek')
    await pause()
    expect(bodies(api, OPTIONS)).toEqual([
      { field: 'owner', search: '', for: 'filter' },
      { field: 'owner', search: 'Örnek', for: 'filter' },
    ])
    // What is ticked stays, whatever is looked for.
    const lines = [...main().querySelectorAll('.filter-options label')].map((l) => l.textContent)
    expect(lines).toEqual([tr.filter_empty, 'Deneme Montaj', 'Örnek Yapı'])
    expect(button('Sahibi: Deneme Montaj')).toBeDefined()
  })

  it('by a number takes what a person types, and says when it is none', async () => {
    const api = await open()
    await click(button('Yük'))
    const [from, to] = [...main().querySelectorAll<HTMLInputElement>('.filter-end input')]
    if (from === undefined || to === undefined) throw new Error('no ends')
    typeInto(from, '2,5')
    await pause()
    expect(lastBody(api)).toMatchObject({ filter: { field: 'load', gte: 2.5 } })
    typeInto(to, 'çok')
    await pause()
    expect(alertText()).toBe(tr.filter_no_number)
    expect(lastBody(api)).toMatchObject({ filter: { field: 'load', gte: 2.5 } })
    typeInto(to, '10')
    await pause()
    expect(alertText()).toBe('')
    expect(button('Yük: 2,5 kg – 10 kg')).toBeDefined()
  })

  it('by a number says of a thousand how it is typed, and loses what is wrong when it is cleared', async () => {
    const api = await open()
    await click(button('Yük'))
    const ends = (): readonly HTMLInputElement[] => [
      ...main().querySelectorAll<HTMLInputElement>('.filter-end input'),
    ]
    const [from, to] = ends()
    if (from === undefined || to === undefined) throw new Error('no ends')
    typeInto(from, '1.000')
    typeInto(to, '4')
    await pause()
    expect(alertText()).toBe(writeTr.ambiguous_number)
    // Only of inches.
    expect(tr.filter_improper_fraction).toBe(writeTr.improper_fraction)
    expect(lastBody(api)).toMatchObject({ filter: { field: 'load', lte: 4 } })
    await click(button(tr.filter_clear_one))
    expect(ends().map(({ value }) => value)).toEqual(['', ''])
    expect(alertText()).toBe('')
  })

  describe('by a day', () => {
    /** Chrome says so of a box where only a part of the date stands; its value is empty then. */
    const half = (input: HTMLInputElement, isHalf: boolean): void => {
      Object.defineProperty(input, 'validity', { value: { badInput: isHalf }, configurable: true })
    }
    const keyUp = (input: HTMLInputElement): void => {
      act(() => {
        input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Backspace', bubbles: true }))
      })
    }
    const opened = async (): Promise<{
      readonly api: FakeApi
      readonly from: HTMLInputElement
      readonly to: HTMLInputElement
    }> => {
      const api = await open()
      await click(button('Açılış'))
      const [from, to] = [...main().querySelectorAll<HTMLInputElement>('input[type="date"]')]
      if (from === undefined || to === undefined) throw new Error('no days')
      return { api, from, to }
    }
    const gte = (day: string): object => ({ filter: { field: 'opened', gte: day } })

    it('is not taken away while the year is typed, however slowly, and asks for nothing yet', async () => {
      const { api, from } = await opened()
      for (const value of ['0002-12-05', '0020-12-05', '0202-12-05']) {
        typeInto(from, value)
        await pause()
        expect(from.value).toBe(value)
      }
      expect(bodies(api, ROWS)).toHaveLength(1)
      typeInto(from, '2026-12-05')
      await pause()
      expect(lastBody(api)).toMatchObject(gte('2026-12-05'))
      // Another year for it: the filter is the one before until that is whole.
      typeInto(from, '0002-12-05')
      await pause()
      expect(from.value).toBe('0002-12-05')
      expect(bodies(api, ROWS)).toHaveLength(2)
      expect(button('Açılış: 05.12.2026 ve sonrası')).toBeDefined()
    })

    it('that is half gone leaves the filter as it was, and one that is all gone takes it away', async () => {
      const { api, from, to } = await opened()
      typeInto(from, '2026-12-05')
      await pause()
      half(from, true)
      typeInto(from, '')
      await pause()
      expect(bodies(api, ROWS)).toHaveLength(2)
      act(() => {
        to.focus()
        from.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      })
      expect(alertText()).toBe(tr.filter_half_day)
      // Not while something is being pressed: the message would move it away from under the pointer.
      typeInto(from, '0002-12-05')
      const press = (type: string): void => {
        act(() => {
          to.dispatchEvent(new Event(type, { bubbles: true }))
        })
      }
      press('pointerdown')
      act(() => {
        from.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      })
      expect(alertText()).toBe('')
      press('pointerup')
      await pause()
      expect(alertText()).toBe(tr.filter_half_day)
      // The value was empty before: only the key tells.
      typeInto(from, '')
      half(from, true)
      keyUp(from)
      half(from, false)
      keyUp(from)
      expect(alertText()).toBe('')
      await pause()
      expect(lastBody(api)).not.toHaveProperty('filter')
    })

    it('is pasted as it is written elsewhere', async () => {
      const { api, from } = await opened()
      const paste = async (text: string): Promise<void> => {
        const event = new Event('paste', { bubbles: true, cancelable: true })
        Object.assign(event, { clipboardData: { getData: () => text } })
        act(() => {
          from.dispatchEvent(event)
        })
        await pause()
      }
      await paste(' 05.12.2026\n')
      expect(from.value).toBe('2026-12-05')
      expect(lastBody(api)).toMatchObject(gte('2026-12-05'))
      await paste('no day')
      expect(from.value).toBe('2026-12-05')
    })

    it('gives the focus back to its button, and holds what was typed until then', async () => {
      const { api, from } = await opened()
      typeInto(from, '2026-12-05')
      act(() => {
        from.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      await flush()
      expect(main().querySelector('input[type="date"]')).toBeNull()
      expect(document.activeElement).toBe(button('Açılış: 05.12.2026 ve sonrası'))
      expect(lastBody(api)).toMatchObject(gte('2026-12-05'))
    })
  })

  it('by a text holds also when the box is closed before the typing has stopped', async () => {
    const api = await open({ [VIEW]: ok(view({ filters: ['lift_no'] })) })
    await click(button('Asansör no'))
    const input = main().querySelector<HTMLInputElement>('.filter-box input[type="text"]')
    if (input === null) throw new Error('no box')
    typeInto(input, 'A7')
    await click(button('Asansör no'))
    expect(main().querySelector('.filter-box')).toBeNull()
    expect(lastBody(api)).toMatchObject({ filter: { field: 'lift_no', contains: 'A7' } })
  })

  it('without anything to choose from does not speak of a name nobody typed', async () => {
    await open({ [OPTIONS]: names([]) })
    const note = (): string => main().querySelector('.popover-note')?.textContent ?? ''
    for (const [field, found] of [
      ['Salon', tr.filter_nothing],
      ['Sahibi', tr.filter_nothing_party],
      ['Bakan', tr.filter_nothing_user],
    ] as const) {
      await click(button(field))
      expect(note(), field).toBe(tr.filter_no_options)
      typeInto(box(tr.filter_find), 'X')
      await pause()
      expect(note(), field).toBe(found)
      await click(button(field))
    }
  })

  it('that is open is answered before the number of the rows', async () => {
    const held = gate()
    const api = await open({ [COUNT]: held.handler, [OPTIONS]: names([]) })
    await click(heading('Tür'))
    await click(button('Salon'))
    const seen = (): readonly string[] =>
      api.calls.map(({ key }) => key).filter((key) => key === COUNT || key === OPTIONS)
    expect(seen()).toEqual([COUNT])
    await held.release(count(1))
    expect(seen()).toEqual([COUNT, OPTIONS, COUNT])
  })

  it('whose rows cannot be read does not leave those of the question before', async () => {
    const isAsking = (body: unknown): boolean => 'search' in (body as object)
    const api = await open({
      [ROWS]: (body) =>
        isAsking(body) ? fail(500, 'internal_error')(body) : page([lift('A1')])(body),
      [COUNT]: (body) => (isAsking(body) ? fail(500, 'internal_error')(body) : count(1)(body)),
    })
    typeInto(box(tr.filter_search), 'YENİ')
    await pause()
    expect(cells()).toEqual([])
    expect(alertText()).toBe(`${tr.grid_failed}${tr.retry}`)
    expect(main().querySelector('.grid-count')?.textContent).toBe(tr.grid_count_failed)
    expect(main().querySelector('.grid-read')).toBeNull()
    api.routes.set(ROWS, page([lift('YENİ')]))
    api.routes.set(COUNT, count(1))
    await click(button(tr.retry))
    expect(cells()).toEqual(['YENİ'])
    expect(main().querySelector('.grid-count')?.textContent).toBe('1 kayıt')
  })

  it('that nothing fits says so with a way out, and not that there are no records', async () => {
    const api = await open({
      [ROWS]: (body) =>
        page((body as { readonly saved?: string }).saved === undefined ? [lift('A1')] : [])(body),
      [COUNT]: (body) =>
        count((body as { readonly saved?: string }).saved === undefined ? 1 : 0)(body),
    })
    await click(button(tr.filter_saved))
    await tick('Çalışanlar')
    expect(lastBody(api)).toMatchObject({ saved: 'running' })
    const message = main().querySelector('.grid-message')
    expect(message?.textContent).toBe(`${tr.grid_no_match}${tr.filter_clear}`)
    const clear = message?.querySelector('button')
    if (!clear) throw new Error('no way out')
    await click(clear)
    expect(cells()).toEqual(['A1'])
    expect(window.location.search).toBe('')
  })
})

describe('the order', () => {
  it('goes up, down and back to that of the table by pressing a heading', async () => {
    const api = await open()
    const orders = (): readonly unknown[] => bodies(api, ROWS).map(({ sort }) => sort)
    expect(heading('Tür').getAttribute('aria-sort')).toBe('none')
    await click(heading('Tür'))
    expect(heading('Tür').getAttribute('aria-sort')).toBe('ascending')
    expect(window.location.search).toBe('?sort=kind')
    await click(heading('Tür'))
    expect(heading('Tür').getAttribute('aria-sort')).toBe('descending')
    expect(window.location.search).toBe('?sort=-kind')
    await click(heading('Tür'))
    expect(window.location.search).toBe('')
    const own = [{ field: 'lift_no', desc: false }]
    // What is equal in the one stands as it does without it.
    expect(orders()).toEqual([
      own,
      [{ field: 'kind', desc: false }, ...own],
      [{ field: 'kind', desc: true }, ...own],
      own,
    ])
    // The number stays the same: it is not asked for by an order, but with it.
    expect(lastBody(api, COUNT)).toEqual({ view: 'lift_list' })
  })

  it('goes on with that of the table, each field once and no more than the server takes', async () => {
    const sort = [{ path: 'hall' }, { path: 'lift_no', desc: true }, { path: 'owner' }]
    const api = await open({ [VIEW]: ok(view({ sort })) })
    const last = (): unknown => lastBody(api)['sort']
    await click(heading('Tür'))
    expect(last()).toEqual([
      { field: 'kind', desc: false },
      { field: 'hall', desc: false },
      { field: 'lift_no', desc: true },
    ])
    await click(heading('Asansör no'))
    expect(last()).toEqual([
      { field: 'lift_no', desc: false },
      { field: 'hall', desc: false },
      { field: 'owner', desc: false },
    ])
  })

  it('is changed with Enter on the heading, and by no key on one that has none', async () => {
    const api = await open()
    const press = async (name: string): Promise<void> => {
      act(() => {
        heading(name).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      await flush()
    }
    await click(heading('Görülme'))
    await press('Görülme')
    expect(heading('Görülme').hasAttribute('aria-sort')).toBe(false)
    expect(bodies(api, ROWS)).toHaveLength(1)
    await click(heading('Tür'))
    await press('Tür')
    expect(window.location.search).toBe('?sort=-kind')
  })
})

describe('where it is kept', () => {
  const ask = async (): Promise<FakeApi> => {
    const api = await open({ [OPTIONS]: names([{ id: 'h1', label: 'GİZLİ SALON' }]) })
    await click(button('Salon'))
    await tick('GİZLİ SALON')
    await click(button('Salon: GİZLİ SALON'))
    await click(button(tr.filter_saved))
    await tick('Çalışanlar')
    await click(heading('Yük'))
    typeInto(box(tr.filter_search), 'ARANAN')
    await pause()
    return api
  }

  it('the address has the order and the ready filter alone; the rest is in the history, without names', async () => {
    const api = await ask()
    expect(window.location.search).toBe('?sort=load&saved=running')
    expect(entry()).toContain('ARANAN')
    expect(entry()).toContain('h1')
    expect(entry()).not.toContain('GİZLİ SALON')
    for (const word of ['ARANAN', 'h1', 'GİZLİ'])
      expect([window.location.href, ...api.calls.map(({ key }) => key)].join()).not.toContain(word)
  })

  it('it is no step for the back button, and is there when somebody comes back', async () => {
    const steps = window.history.length
    await ask()
    expect(window.history.length).toBe(steps)
    await go(at('settings'))
    expect(entry()).toBe('null')
    await goBack()
    expect(window.location.search).toBe('?sort=load&saved=running')
    expect(box(tr.filter_search).value).toBe('ARANAN')
    expect(button('Salon: GİZLİ SALON')).toBeDefined()
  })

  it('where the table is scrolled to is written once it rests, and not on the way', async () => {
    const rows = Array.from({ length: 100 }, (_, n) => lift(`A${String(n)}`))
    await open({ [ROWS]: page(rows), [COUNT]: count(100) })
    const scroller = main().querySelector('.grid-scroller')
    if (scroller === null) throw new Error('no table')
    const written = vi.spyOn(window.history, 'replaceState')
    for (const top of [200, 400, 600, 800]) {
      act(() => {
        scroller.scrollTop = top
        scroller.dispatchEvent(new Event('scroll'))
      })
    }
    expect(written).not.toHaveBeenCalled()
    await pause()
    expect(written).toHaveBeenCalledTimes(1)
    expect(entry()).toMatch(/"row":(?:1|2)\d/)
  })

  const KEPT = (person: string): object => ({
    table: {
      ...{ person, view: 'lift_list', search: 'ARANAN', row: 0, left: 0 },
      filters: { hall: { kind: 'list', ids: ['h1'], empty: false } },
    },
  })

  it('after a reload it holds from the first request, and names are asked for by their ids', async () => {
    const kept = { query: '?sort=-load&saved=running', state: KEPT(user.id) }
    const api = await open({ [OPTIONS]: names([{ id: 'h1', label: 'Büyük salon' }]) }, kept)
    expect(bodies(api, ROWS)).toMatchObject([
      {
        ...{ search: 'ARANAN', saved: 'running', filter: { field: 'hall', in: [{ id: 'h1' }] } },
        sort: [
          { field: 'load', desc: true },
          { field: 'lift_no', desc: false },
        ],
      },
    ])
    expect(bodies(api, OPTIONS)).toEqual([{ field: 'hall', ids: ['h1'], for: 'filter' }])
    expect(button('Salon: Büyük salon')).toBeDefined()
  })

  it('a record that was closed meanwhile has no name any more', async () => {
    await open({ [OPTIONS]: names([]) }, { state: KEPT(user.id) })
    expect(button(`Salon: ${tr.filter_closed}`)).toBeDefined()
  })

  it('that of another person is not read, and is gone from the history', async () => {
    const api = await open({}, { query: '?sort=load', state: KEPT('somebody-else') })
    expect(bodies(api, ROWS)).toHaveLength(1)
    expect(lastBody(api)).not.toHaveProperty('search')
    expect(lastBody(api)).not.toHaveProperty('filter')
    expect(box(tr.filter_search).value).toBe('')
    expect(entry()).toBe('null')
    // Of the definition, and nobody's.
    expect(window.location.search).toBe('?sort=load')
  })

  it('an order the person has not is left out without a word, a ready filter with one', async () => {
    const api = await open({}, { query: '?sort=secret_order&saved=secret_filter' })
    expect(lastBody(api)).not.toHaveProperty('saved')
    expect(lastBody(api)).toMatchObject({ sort: [{ field: 'lift_no' }] })
    expect(window.location.search).toBe('')
    expect(main().textContent).toContain(tr.filter_saved_lost)
    expect(main().textContent).not.toMatch(/secret|yetki/)
    await click(heading('Tür'))
    expect(main().textContent).not.toContain(tr.filter_saved_lost)
  })

  it('a ready filter that is gone since the page was opened is let go, and the rows are read without', async () => {
    let isGone = false
    const api = await open(
      {
        [VIEW]: (body) => ok(view(isGone ? { saved: [] } : {}))(body),
        [ROWS]: (body) => {
          if ((body as { readonly saved?: string }).saved === undefined)
            return page([lift('A1')])(body)
          isGone = true
          return fail(400, 'unknown_filter')(body)
        },
      },
      { query: '?saved=running' },
    )
    expect(cells()).toEqual(['A1'])
    expect(main().textContent).toContain(tr.filter_saved_lost)
    expect(bodies(api, ROWS)).toHaveLength(2)
  })
})

describe('what others did meanwhile', () => {
  it('is read when somebody comes back to the tab; the place and the cell stay', async () => {
    const rows = (version: number): readonly object[] =>
      Array.from({ length: 100 }, (_, n) => lift(`A${String(n)}`, { version }))
    const many = (version: number): Handler =>
      ok({ rows: rows(version), hasMore: false, stamp: 'first' })
    const api = await open({ [ROWS]: many(1), [COUNT]: count(100) })
    const scroller = main().querySelector('.grid-scroller')
    if (scroller === null) throw new Error('no table')
    act(() => {
      scroller.scrollTop = 1_200
      scroller.dispatchEvent(new Event('scroll'))
    })
    const cell = main().querySelector<HTMLElement>('[data-row="35"] [data-column="0"]')
    if (cell === null) throw new Error('no cell')
    await click(cell)
    const asked = bodies(api, ROWS).length
    api.routes.set(ROWS, many(2))
    api.routes.set(COUNT, count(140))
    await comeBackToTheTab()
    expect(bodies(api, ROWS).length).toBeGreaterThan(asked)
    expect(main().querySelector('.grid-count')?.textContent).toBe('100 kayıt')
    expect(scroller.scrollTop).toBe(1_200)
    expect(document.activeElement?.textContent).toBe('A35')
    expect(document.activeElement?.closest('[data-row]')?.getAttribute('data-row')).toBe('35')
  })

  it('is read with a button too, beside the time of the last reading', async () => {
    const api = await open()
    expect(main().querySelector('.grid-read')?.textContent).toMatch(/^Okunma: \d\d:\d\dYenile$/)
    api.routes.set(ROWS, page([lift('B2')]))
    await click(button(tr.grid_refresh))
    expect(cells()).toEqual(['B2'])
    api.routes.set(ROWS, fail(500, 'internal_error'))
    await click(button(tr.grid_refresh))
    expect(cells()).toEqual(['B2'])
    expect(alertText()).toContain(tr.grid_not_renewed)
  })

  it('rights that changed renew the menu with the table', async () => {
    let isNow = false
    const api = await open({
      [VIEW]: (body) => ok(view(isNow ? { stamp: 'second' } : {}))(body),
      [ROWS]: (body) => page([lift('A1')], isNow ? 'second' : 'first')(body),
      [COUNT]: (body) => count(1, isNow ? 'second' : 'first')(body),
    })
    expect(menuLines()).toContain('Asansörler')
    isNow = true
    api.routes.set(PROJECT, ok(withMenu(lifts('Yeni bölüm'))))
    await click(button(tr.grid_refresh))
    expect(menuLines()).toContain('Yeni bölüm')
    expect(menuLines()).not.toContain('Asansörler')
    expect(cells()).toEqual(['A1'])
  })
})

describe('another person signs in in another window', () => {
  const EVE = { ...user, id: '0b7c2f7e-1a7b-4d0e-9a51-6a1d1f3c2b20', displayName: 'Eve Başkası' }
  /** From now on the cookie is hers: every answer is hers, with her stamp. */
  const signIn = (api: FakeApi, project = PROJECT): void => {
    api.routes.set(ME, ok({ user: EVE }))
    api.routes.set(VIEW, ok(view({ person: EVE.id, stamp: 'hers' })))
    api.routes.set(ROWS, page([lift('ONUN')], 'hers'))
    api.routes.set(COUNT, count(1, 'hers'))
    api.routes.set(project, ok(withMenu(lifts('Onun menüsü'))))
  }
  /** Says at every change of the page whether her row stood beside the name of the first person. */
  const watch = (): (() => boolean) => {
    let isMixed = false
    const observer = new MutationObserver(() => {
      const { textContent } = getContainer()
      isMixed ||= textContent.includes('ONUN') && !textContent.includes(EVE.displayName)
    })
    observer.observe(getContainer(), { childList: true, subtree: true, characterData: true })
    return () => {
      observer.disconnect()
      return isMixed
    }
  }

  it('and the table here never has her rows under the name of the one before', async () => {
    const api = await open()
    typeInto(box(tr.filter_search), 'BENİM')
    await pause()
    const wasMixed = watch()
    signIn(api)
    // Nobody left this window: only its next question tells.
    await click(button(tr.grid_refresh))
    await flush()
    expect(cells()).toEqual(['ONUN'])
    expect(getContainer().textContent).toContain(EVE.displayName)
    expect(getContainer().textContent).not.toContain(user.displayName)
    expect(menuLines()).toContain('Onun menüsü')
    expect(menuProject()).not.toBe('')
    expect(wasMixed()).toBe(false)
    // What the first one looked for is not hers.
    expect(box(tr.filter_search).value).toBe('')
    expect(entry()).toBe('null')
    expect(lastBody(api)).not.toHaveProperty('search')
  })

  it('and a table that is opened then waits until it is known who it is for', async () => {
    const api = await open({}, {})
    await go(at('settings'))
    const wasMixed = watch()
    signIn(api)
    const me = gate()
    api.routes.set(ME, me.handler)
    await go(TABLE)
    expect(main().textContent).not.toContain('ONUN')
    expect(bodies(api, ROWS)).toHaveLength(1)
    await me.release(ok({ user: EVE }))
    await flush()
    expect(cells()).toEqual(['ONUN'])
    expect(wasMixed()).toBe(false)
  })

  it('and where nobody can say who it is, nothing is shown', async () => {
    const api = await open()
    signIn(api)
    api.routes.set(ME, fail(500, 'internal_error'))
    await click(button(tr.grid_refresh))
    await flush()
    expect(main().textContent).not.toContain('ONUN')
    expect(alertText()).toBe(tr.error_unknown_error)
  })
})
