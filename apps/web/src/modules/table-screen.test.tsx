import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { messages, type Locale } from '../messages.ts'
import { at, go, openShell, PROJECT, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1, type MenuFixture } from '../test/fixtures.ts'
import {
  alertText,
  button,
  click,
  fail,
  flush,
  gate,
  heading,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

// A table of records in the page of a module (decision 0021, 6-1c-1), from made-up answers: lifts, of
// which the program has never heard.

const tr = messages.tr
const getContainer = setupDom()
layOutGrids()
afterEach(() => {
  vi.useRealTimers()
})

const VIEW = `GET /api/projects/${PROJECT_1}/views/lift_list`
const ROWS = `POST /api/projects/${PROJECT_1}/records/lift/query`
const COUNT = `POST /api/projects/${PROJECT_1}/records/lift/count`

const ABOUT = named('Binadaki asansörlerin listesi.')
const MENU: MenuFixture = {
  disciplines: [{ id: 'tower', label: named('Kule') }],
  modules: [
    menuModule('lifts', 'Asansörler', 'tower', [
      { id: 'lift_events', type: 'events', label: named('Asansör olayları'), description: ABOUT },
      { id: 'lift_list', type: 'grid', label: named('Asansör listesi'), description: ABOUT },
      { id: 'lift_plain', type: 'grid', label: named('Asansör kaydı') },
      { id: 'lift_other', type: 'grid', label: named('Eski asansörler'), description: ABOUT },
    ]),
  ],
}

const column = (path: string, name: string, more: object = {}): object => ({
  ...{ path, label: named(name), name: named(name), type: 'text' },
  ...more,
})
const view = (more: object = {}): object => ({
  ...{
    id: 'lift_list',
    stamp: 'first',
    person: user.id,
    recordType: 'lift',
    label: named('Asansör listesi'),
  },
  ...{ edit: 'none', lists: {}, filters: [], saved: [], waits: null, form: null },
  arrangement: AS_DEFINED,
  sort: [{ path: 'lift_no' }, { path: 'floor', desc: true }],
  columns: [column('lift_no', 'Asansör no', { frozen: true }), column('floor', 'Kat')],
  ...more,
})
const lift = (n: number, floor = `kat ${String(n)}`): object => ({
  ...{ id: `lift-${String(n)}`, version: 1, key: null, closed: [] },
  values: { lift_no: `A${String(n)}`, floor },
})
const page = (rows: readonly object[], stamp = 'first'): Handler =>
  ok({ rows, hasMore: false, stamp })
const count = (n: number, stamp = 'first'): Handler => ok({ count: n, stamp })

/** One answer after the other, the last one for good. */
function inTurn(...answers: readonly Handler[]): Handler {
  let asked = 0
  return (body) => {
    const answer = answers[Math.min(asked, answers.length - 1)]
    asked += 1
    if (answer === undefined) throw new Error('no answer')
    return answer(body)
  }
}

const open = (
  routes: Readonly<Record<string, Handler>>,
  { path = 'm/lifts', locale = 'tr' }: { readonly path?: string; readonly locale?: Locale } = {},
): Promise<FakeApi> =>
  openShell(withMenu(MENU), {
    ...{ path: at(path), locale },
    routes: { [VIEW]: ok(view()), [ROWS]: page([lift(1), lift(2)]), [COUNT]: count(2), ...routes },
  })

const main = (): HTMLElement => {
  const found = getContainer().querySelector('main')
  if (found === null) throw new Error('no page')
  return found
}
const cells = (): readonly string[] =>
  [...main().querySelectorAll('[role="gridcell"]')].map((one) => one.textContent)
const headings = (): readonly (string | null)[] =>
  [...main().querySelectorAll('[role="columnheader"]')].map((one) => one.getAttribute('aria-label'))
const status = (): string | undefined => main().querySelector('[role="status"]')?.textContent
const note = (): string | undefined => main().querySelector('[role="note"]')?.textContent

describe('a table of records', () => {
  it('has its columns, its rows and their number, all from the server', async () => {
    const api = await open({})
    expect(heading()).toBe('Asansörler')
    expect(headings()).toEqual(['Asansör no', 'Kat'])
    expect(cells()).toEqual(['A1', 'kat 1', 'A2', 'kat 2'])
    expect(status()).toBe('2 kayıt')
    expect(main().textContent).not.toContain(tr.module_waiting_title)
    expect(note()).toBeUndefined()
    expect(api.calledWith(ROWS).map(({ body }) => body)).toEqual([
      {
        ...{ view: 'lift_list', columns: ['lift_no', 'floor'], offset: 0, limit: 100 },
        sort: [
          { field: 'lift_no', desc: false },
          { field: 'floor', desc: true },
        ],
      },
    ])
    expect(api.calledWith(COUNT).map(({ body }) => body)).toEqual([{ view: 'lift_list' }])
    expect(api.calledWith(VIEW)).toHaveLength(1)
  })

  it('says of a cell that it is closed: it must not be taken for an empty one', async () => {
    const [hidden, empty] = [lift(1, ''), lift(2, '')]
    await open({ [ROWS]: page([{ ...hidden, closed: ['floor'] }, empty]) })
    expect(cells()).toEqual(['A1', `${tr.grid_closed}${tr.grid_closed_long}`, 'A2', ''])
  })

  it('of step events has no screen: it is asked for from nobody', async () => {
    const api = await open({}, { path: 'm/lifts/lift_events' })
    expect(main().textContent).toContain(tr.module_waiting_title)
    expect(main().querySelector('[role="grid"]')).toBeNull()
    expect(api.calls.filter(({ key }) => /views|records/.test(key))).toEqual([])
  })

  it('shows that it is reading until its rows are there', async () => {
    const rows = gate()
    await open({ [ROWS]: rows.handler })
    expect(main().querySelector('.grid-progress')).not.toBeNull()
    await rows.release(page([lift(1)]))
    expect(cells()).toEqual(['A1', 'kat 1'])
    expect(main().querySelector('.grid-progress')).toBeNull()
  })

  it('another tab is another table: nothing of the one before is left', async () => {
    const other = gate()
    const api = await open({})
    api.routes.set(VIEW.replace('lift_list', 'lift_plain'), other.handler)
    await go(at('m/lifts/lift_plain'))
    expect(cells()).toEqual([])
    await other.release(ok(view({ id: 'lift_plain' })))
    expect(cells()).toHaveLength(4)
  })
})

describe('what the section is for', () => {
  it('stands behind a button by the name, and is open where the table is empty', async () => {
    await open({ [ROWS]: page([]), [COUNT]: count(0) })
    const empty = main().querySelector('.grid-message')?.textContent
    expect(empty).toBe(`${tr.grid_no_rows}${ABOUT['tr'] ?? ''}`)
    const about = button(tr.module_about)
    expect(about.getAttribute('aria-expanded')).toBe('false')
    await click(about)
    expect(main().querySelector('.module-info .popover')?.textContent).toBe(ABOUT['tr'])
    act(() => {
      about.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(main().querySelector('.module-info .popover')).toBeNull()
  })

  it('closes with its tab: the next one is about something else', async () => {
    const api = await open({})
    await click(button(tr.module_about))
    expect(main().querySelector('.module-info .popover')).not.toBeNull()
    api.routes.set(VIEW.replace('lift_list', 'lift_other'), ok(view({ id: 'lift_other' })))
    await go(at('m/lifts/lift_other'))
    expect(button(tr.module_about).getAttribute('aria-expanded')).toBe('false')
    expect(main().querySelector('.module-info .popover')).toBeNull()
  })

  it('takes no room over rows, and no button where nobody said it', async () => {
    const api = await open({})
    expect(main().textContent).not.toContain(ABOUT['tr'])
    api.routes.set(VIEW.replace('lift_list', 'lift_plain'), ok(view({ id: 'lift_plain' })))
    await go(at('m/lifts/lift_plain'))
    expect(main().querySelector('.module-info')).toBeNull()
  })
})

describe('what does not work yet', () => {
  it.each([
    ['steps', undefined, [tr.table_waits_steps]],
    ['rules', undefined, [tr.table_waits_rules]],
    ['standing', undefined, [tr.table_waits_standing]],
    [
      'rules',
      [named('Lift'), named('Door')],
      [tr.table_waits_rules, 'Uygulanacağı kayıt: Lift, Door'],
    ],
  ])('is said over the table though it has rows: %s, %j', async (waits, appliesTo, lines) => {
    await open({ [VIEW]: ok(view({ waits, ...(appliesTo && { appliesTo }) })) })
    expect(cells()).toHaveLength(4)
    expect(note()).toBe(lines.join(''))
  })

  it('is said in the language of the person', async () => {
    await open(
      { [VIEW]: ok(view({ waits: 'rules', appliesTo: [named('Lift')] })) },
      { locale: 'en' },
    )
    expect(note()).toBe(`${messages.en.table_waits_rules}Applies to: Lift (en)`)
  })
})

describe('rights that changed', () => {
  const NARROW = view({ stamp: 'second', columns: [column('lift_no', 'Asansör no')] })

  it('take every row away at once, and the table is read anew with its new columns', async () => {
    const [views, narrow] = [gate(), page([lift(2)], 'second')]
    let isNarrow = false
    // Four hundred rows; between its pages the person loses a column and most of the rows.
    const wide: Handler = (body) => {
      const { offset } = body as { readonly offset: number }
      const rows = Array.from({ length: 100 }, (_, n) => lift(offset + n))
      return ok({ rows, hasMore: offset < 300, stamp: 'first' })(body)
    }
    const api = await open({
      [ROWS]: (body) => (isNarrow ? narrow : wide)(body),
      [COUNT]: (body) => (isNarrow ? count(1, 'second') : count(400))(body),
    })
    expect(cells()).toContain('kat 1')
    isNarrow = true
    api.routes.set(VIEW, views.handler)
    const scroller = main().querySelector('.grid-scroller')
    if (scroller === null) throw new Error('no table')
    act(() => {
      scroller.scrollTop = 250 * 40
      scroller.dispatchEvent(new Event('scroll'))
    })
    await flush()
    // The answer with the other stamp is written nowhere, and what was read before is gone.
    expect(main().querySelector('[role="grid"]')).toBeNull()
    expect(main().textContent).not.toContain('kat')
    expect(alertText()).toBe('')

    await views.release(ok(NARROW))
    expect(headings()).toEqual(['Asansör no'])
    expect(cells()).toEqual(['A2'])
    expect(status()).toBe('1 kayıt')
  })

  it.each([
    ['the number', { [COUNT]: inTurn(count(9, 'second'), count(1, 'second')) }],
    ['a closed type', { [ROWS]: inTurn(fail(403, 'forbidden'), page([lift(2)], 'second')) }],
    ['a refused column', { [ROWS]: inTurn(fail(400, 'unknown_field'), page([lift(2)], 'second')) }],
  ])('are noticed by %s as well', async (_name, routes) => {
    await open({
      [VIEW]: inTurn(ok(view()), ok(NARROW)),
      [ROWS]: inTurn(page([lift(1)]), page([lift(2)], 'second')),
      [COUNT]: inTurn(count(1), count(1, 'second')),
      ...routes,
    })
    expect(cells()).toEqual(['A2'])
    expect(status()).toBe('1 kayıt')
  })

  it('may change again once rows were there: that is another change, and is read anew too', async () => {
    const late = gate()
    const api = await open({
      [VIEW]: inTurn(ok(view()), ok(view({ stamp: 'second' })), ok(view({ stamp: 'third' }))),
      [ROWS]: inTurn(page([], 'second'), page([lift(1)], 'second'), page([lift(3)], 'third')),
      [COUNT]: inTurn(count(1, 'second'), late.handler, count(1, 'third')),
    })
    expect(cells()).toEqual(['A1', 'kat 1'])
    await late.release(count(1, 'third'))
    expect(alertText()).toBe('')
    expect(cells()).toEqual(['A3', 'kat 3'])
    expect(api.calledWith(VIEW)).toHaveLength(3)
  })

  it('may change several times before a row was there: nobody is told of an error', async () => {
    const api = await open({
      [VIEW]: inTurn(...['a', 'b', 'c', 'd'].map((stamp) => ok(view({ stamp })))),
      [ROWS]: inTurn(...['b', 'c', 'd', 'd'].map((stamp) => page([lift(1)], stamp))),
      [COUNT]: count(1, 'd'),
    })
    expect(alertText()).toBe('')
    expect(cells()).toEqual(['A1', 'kat 1'])
    expect(api.calledWith(VIEW)).toHaveLength(4)
  })

  it('that never agree are said, not asked for without end', async () => {
    const api = await open({ [ROWS]: page([lift(1)], 'other') })
    expect(alertText()).toBe(tr.error_unknown_error)
    expect(cells()).toEqual([])
    expect(api.calledWith(VIEW)).toHaveLength(4)
    // Trying again begins from the start.
    api.routes.set(ROWS, page([lift(1)]))
    await click(button(tr.retry))
    expect(cells()).toEqual(['A1', 'kat 1'])
  })

  it('may close the table: it looks like none, and the project is read again', async () => {
    const api = await open({ [VIEW]: fail(404, 'not_found') })
    expect(alertText()).toBe(tr.module_not_found)
    expect(api.calledWith(PROJECT).length).toBeGreaterThan(1)
  })
})

describe('what cannot be read', () => {
  it('is said over the table and tried again', async () => {
    const api = await open({ [ROWS]: fail(500, 'internal_error') })
    expect(alertText()).toContain(tr.grid_failed)
    api.routes.set(ROWS, page([lift(1)]))
    await click(button(tr.retry))
    expect(cells()).toEqual(['A1', 'kat 1'])
  })

  it('only the number: the rows are there, and the line says so', async () => {
    await open({ [COUNT]: fail(500, 'internal_error') })
    expect(cells()).toHaveLength(4)
    expect(status()).toBe(tr.grid_count_failed)
    expect(alertText()).toBe('')
  })

  it('the definition: with a word and a way to try again', async () => {
    const api = await open({ [VIEW]: fail(500, 'internal_error') })
    expect(alertText()).toBe(tr.error_internal_error)
    api.routes.set(VIEW, ok(view()))
    await click(button(tr.retry))
    expect(cells()).toHaveLength(4)
  })

  it('a busy server is waited for; only after the third time again it is said', async () => {
    const api = await open({ [ROWS]: fail(503, 'service_busy') })
    expect(alertText()).toBe('')
    expect(api.calledWith(ROWS)).toHaveLength(1)
    // How long it waits is in patience.test.ts.
    const isSaid = (): void => {
      expect(alertText()).not.toBe('')
    }
    await act(() => vi.waitFor(isSaid, { timeout: 10_000 }))
    expect(api.calledWith(ROWS)).toHaveLength(4)
    expect(alertText()).toContain(tr.grid_busy)
    api.routes.set(ROWS, page([lift(1)]))
    await click(button(tr.retry))
    expect(cells()).toEqual(['A1', 'kat 1'])
  }, 15_000)
})
