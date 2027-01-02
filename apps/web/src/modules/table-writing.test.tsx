import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { box, typeInto } from '../grid/write/test-table.tsx'
import { cellsTr } from '../grid/write/messages-cells.ts'
import { messages } from '../messages.ts'
import { at, go, openShell, PROJECT, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1, type MenuFixture } from '../test/fixtures.ts'
import {
  button,
  click,
  fail,
  flush,
  form,
  gate,
  goBack,
  heading,
  input,
  networkDown,
  ok,
  setupDom,
  submit,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

// Writing in a table as a part of the site (decision 0024, section 4): on whose behalf, and what becomes of
// what was typed when the person leaves the table, signs out, or is no longer the one who is signed in.

const tr = messages.tr
const getContainer = setupDom()
layOutGrids()

const VIEW = `GET /api/projects/${PROJECT_1}/views/lift_list`
const OTHER_VIEW = `GET /api/projects/${PROJECT_1}/views/lift_other`
const ROWS = `POST /api/projects/${PROJECT_1}/records/lift/query`
const COUNT = `POST /api/projects/${PROJECT_1}/records/lift/count`
const UPDATE = `POST /api/projects/${PROJECT_1}/records/lift/lift-1/update`
const LOGOUT = 'POST /api/auth/logout'

const MENU: MenuFixture = {
  disciplines: [{ id: 'tower', label: named('Kule') }],
  modules: [
    menuModule('lifts', 'Asansörler', 'tower', [
      { id: 'lift_list', type: 'grid', label: named('Asansör listesi') },
      { id: 'lift_other', type: 'grid', label: named('Eski asansörler') },
    ]),
  ],
}
const column = (path: string, name: string, more: object = {}): object => ({
  ...{ path, label: named(name), name: named(name), type: 'text' },
  ...more,
})
const view = (more: object = {}): object => ({
  ...{ id: 'lift_list', stamp: 'first', person: user.id, recordType: 'lift' },
  ...{ label: named('Asansör listesi'), edit: 'inline', lists: {}, filters: [], saved: [] },
  ...{ waits: null, form: null, arrangement: AS_DEFINED, sort: [{ path: 'lift_no' }] },
  columns: [
    column('lift_no', 'Asansör no', { frozen: true }),
    column('floors', 'Kat sayısı', {
      type: 'number',
      write: { field: 'floors', required: false, decimals: 0 },
    }),
    column('note', 'Not', { write: { field: 'note', required: false } }),
  ],
  ...more,
})
const lift = (values: object = {}, version = 1): object => ({
  ...{ id: 'lift-1', version, key: 'A1', closed: [] },
  values: { lift_no: 'A1', floors: 4, note: null, ...values },
})
const rows = (values: object = {}, stamp = 'first', version = 1): Handler =>
  ok({
    rows: [{ ...lift(values, version), can: { delete: true, assign: true, writable: 0 } }],
    ...{ hasMore: false, stamp, writableSets: [['floors', 'note']] },
  })
const CAN = { delete: true, assign: true, writable: ['floors', 'note'] }
const wrote = (values: object): Handler =>
  ok({
    ...{ operationId: 'op-1', warnings: [] },
    record: {
      ...lift(values, 2),
      can: CAN,
    },
  })

const open = (routes: Readonly<Record<string, Handler>> = {}): Promise<FakeApi> =>
  openShell(withMenu(MENU), {
    path: at('m/lifts/lift_list'),
    routes: {
      ...{ [VIEW]: ok(view()), [ROWS]: rows(), [COUNT]: ok({ count: 1, stamp: 'first' }) },
      [OTHER_VIEW]: ok(view({ id: 'lift_other', label: named('Eski asansörler') })),
      ...{ [UPDATE]: wrote({ floors: 7 }), [LOGOUT]: ok(null) },
      ...routes,
    },
  })
const page = (): string => getContainer().textContent
const cell = (at_: number): HTMLElement => {
  const found = getContainer().querySelector<HTMLElement>(
    `.grid-body [data-row="0"] [data-column="${String(at_)}"]`,
  )
  if (found === null) throw new Error('no cell')
  return found
}
const press = (key: string): void => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
  })
}
async function write(text: string, column_ = 1): Promise<void> {
  await click(cell(column_))
  press(text.slice(0, 1))
  typeInto(text)
  press('ArrowDown')
  await flush()
}
const grid = (): HTMLElement | null => getContainer().querySelector<HTMLElement>('[role="grid"]')
const NO_CELL = messages.tr.grid_no_cell

/** Another tab of the same browser; it answers with `cells` when it is asked how many are not saved there. */
function otherTab(cells = 0): { readonly signOut: () => void } {
  const tabs = new Set<EventTarget>()
  const say = (data: unknown): void => {
    for (const tab of [...tabs]) tab.dispatchEvent(new MessageEvent('message', { data }))
  }
  vi.stubGlobal(
    'BroadcastChannel',
    class extends EventTarget {
      constructor() {
        super()
        tabs.add(this)
      }
      postMessage({ is, person, question }: Readonly<Record<string, string>>): void {
        if (is === 'how_many') say({ is: 'so_many', person, question, cells })
      }
      close(): void {
        tabs.delete(this)
      }
    },
  )
  return {
    signOut: () => {
      act(() => {
        say({ is: 'signed_out', person: user.id })
      })
    },
  }
}
const dialog = (): HTMLElement | null => document.querySelector<HTMLElement>('dialog[open]')
const answer = async (name: string): Promise<void> => {
  const found = [...(dialog()?.querySelectorAll('button') ?? [])].find(
    (one) => one.textContent === name,
  )
  if (found === undefined) throw new Error(`the question has no "${name}"`)
  await click(found)
}

describe('a cell of a table', () => {
  it('is sent with who typed it, over the version they saw, and as the table shows it', async () => {
    const api = await open()
    await write('7')
    const [sent, ...others] = api.calledWith(UPDATE).map(({ body }) => body as object)
    expect(others).toEqual([])
    expect(sent).toEqual({
      ...{ requestId: expect.any(String) as string, person: user.id, version: 1, proposes: true },
      ...{ columns: ['lift_no', 'floors', 'note'], changes: { floors: 7 } },
    })
    expect(cell(1).textContent).toBe('7')
    // The rows are not asked for again because of it.
    expect(api.calledWith(ROWS)).toHaveLength(1)
  })

  it('that is open when the rights change is not lost, and what was read is not shown any more', async () => {
    const api = await open()
    await click(cell(1))
    press('8')
    api.routes.set(VIEW, ok(view({ stamp: 'second' })))
    api.routes.set(ROWS, rows({}, 'second'))
    api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    await flush()
    expect(box()).toBeNull()
    expect(cell(1).textContent).toBe('8')
    await click(button('1 hücre kaydedilmedi'))
    expect(page()).toContain('Bu hücreyi doldururken yarıda kaldınız.')
    expect(api.calledWith(UPDATE)).toHaveLength(0)
  })

  it('whose column is taken away meanwhile: the list says so, and not that it is of another table', async () => {
    const api = await open()
    await click(cell(1))
    press('8')
    const { columns } = view() as { readonly columns: readonly object[] }
    const less = view({ stamp: 'second', columns: [columns[0], columns[2]] })
    api.routes.set(VIEW, ok(less))
    api.routes.set(ROWS, rows({}, 'second'))
    api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    await flush()
    await click(button('1 hücre kaydedilmedi'))
    const line = getContainer().querySelector('.problem-line')?.textContent
    expect(line).toContain('Tabloda artık olmayan bir sütun8')
    expect(line).toContain(cellsTr.copy)
  })

  it('that was open when the table is drawn anew: they are in it again, and no other cell takes what follows', async () => {
    const api = await open()
    await click(cell(1))
    press('8')
    api.routes.set(VIEW, ok(view({ stamp: 'second' })))
    api.routes.set(ROWS, rows({}, 'second'))
    api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    await flush()
    expect(document.activeElement).toBe(grid())
    expect(page()).toContain(NO_CELL)
    press('5')
    expect([box(), cell(1).textContent]).toEqual([null, '8'])
    // The keys lead on from the first row, and what is typed there is theirs again.
    press('ArrowDown')
    expect(page()).not.toContain(NO_CELL)
    press('ArrowRight')
    press('6')
    expect(box()?.value).toBe('6')
    expect(api.calledWith(UPDATE)).toHaveLength(0)
  })

  it('a table that is drawn anew takes nobody from where they are', async () => {
    const api = await open()
    api.routes.set(VIEW, ok(view({ stamp: 'second' })))
    api.routes.set(ROWS, rows({}, 'second'))
    api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
    act(() => {
      button(tr.sign_out).focus()
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    await flush()
    expect(document.activeElement).toBe(button(tr.sign_out))
    expect(page()).not.toContain(NO_CELL)
  })

  it('nor does it bring back whoever has gone elsewhere while it was on its way', async () => {
    const api = await open()
    await click(cell(1))
    const held = gate()
    api.routes.set(VIEW, held.handler)
    api.routes.set(ROWS, rows({}, 'second'))
    api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    expect(grid()).toBeNull()
    act(() => {
      button(tr.sign_out).focus()
    })
    await held.release(ok(view({ stamp: 'second' })))
    await flush()
    expect(grid()).not.toBeNull()
    expect(document.activeElement).toBe(button(tr.sign_out))
  })

  it('in a table that is only read from then on, whoever was writing is told', async () => {
    const api = await open()
    await click(cell(1))
    press('8')
    const only = [column('lift_no', 'Asansör no', { frozen: true }), column('floors', 'Kat sayısı')]
    api.routes.set(VIEW, ok(view({ stamp: 'second', columns: only })))
    api.routes.set(ROWS, rows({}, 'second'))
    api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    await flush()
    expect(page()).toContain(tr.grid_read_only)
    press('9')
    expect(page()).toContain(tr.grid_read_only)
    // Its text is kept, as that of any cell that was closed over them.
    await act(() => new Promise((done) => setTimeout(done, 1600)))
    expect(getContainer().querySelector('.unsaved-strip')?.textContent).toContain('1 hücre')
    press('ArrowDown')
    expect(page()).not.toContain(tr.grid_read_only)
  })

  it('what somebody else has changed is not said any more once the rights are others', async () => {
    const api = await open({
      [UPDATE]: ok({
        ...{ operationId: 'op-1', warnings: [] },
        // Two versions on: somebody was between.
        record: { ...lift({ floors: 7, note: 'gizli' }, 3), can: CAN },
      }),
    })
    await write('7')
    expect(page()).toContain('Siz yazarken bir başkası değiştirdi: Not gizli')
    api.routes.set(VIEW, ok(view({ stamp: 'second' })))
    api.routes.set(ROWS, rows({ floors: 7 }, 'second', 3))
    api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    await flush()
    expect(cell(1).textContent).toBe('7')
    expect(page()).not.toContain('gizli')
  })
})

describe('a column that is taken away while new rows are typed', () => {
  const CREATE = `POST /api/projects/${PROJECT_1}/records/lift/create`
  const write_ = { field: 'lift_no', required: true, key: true }
  const columns = [
    column('lift_no', 'Asansör no', { frozen: true, write: write_ }),
    ...(view() as { readonly columns: readonly object[] }).columns.slice(1),
  ]
  const create = { label: named('Asansör'), carry: [], next: 'lift_no', preset: [] }
  const headings = (): readonly string[] =>
    [...getContainer().querySelectorAll('[role="columnheader"]')].map(
      (one) => one.getAttribute('aria-label') ?? '',
    )
  interface Asked {
    readonly id: string
    readonly requestId: string
    readonly values: Readonly<Record<string, unknown>>
  }
  /** As the server does once the column is gone. */
  const answered: Handler = (body) => {
    const { id, values } = body as Asked
    if (Object.hasOwn(values, 'note'))
      return fail(400, 'unknown_field', { fields: [{ path: 'note', code: 'unknown_field' }] })(body)
    const record = { id, version: 1, key: String(values['lift_no']), closed: [], values, can: CAN }
    return ok({ operationId: `op-${id}`, warnings: [], record })(body)
  }

  it('goes from the screen with the first refusal, though only this person writes; every row is saved once', async () => {
    const held = gate()
    const api = await open({ [VIEW]: ok(view({ columns, create })), [CREATE]: held.handler })
    await click(button('Yeni Asansör'))
    for (const n of ['1', '2', '3']) {
      typeInto(`N${n}0`)
      press('Tab')
      press('Tab')
      press(n)
      typeInto(`not ${n}`)
      press('Tab')
      await flush()
    }
    expect(api.calledWith(CREATE)).not.toHaveLength(0)
    expect(headings()).toContain('Not')
    api.routes.set(CREATE, answered)
    api.routes.set(VIEW, ok(view({ stamp: 'second', columns: columns.slice(0, 2), create })))
    api.routes.set(ROWS, rows({}, 'second'))
    api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
    await held.release(answered)
    for (let n = 0; n < 6; n += 1) await flush()
    expect(headings()).not.toContain('Not')
    const saved = api
      .calledWith(CREATE)
      .map(({ body }) => body as Asked)
      .filter(({ values }) => !Object.hasOwn(values, 'note'))
    expect(saved.map(({ values }) => values)).toEqual([
      { lift_no: 'N10' },
      { lift_no: 'N20' },
      { lift_no: 'N30' },
    ])
    expect(new Set(saved.map(({ id }) => id)).size).toBe(3)
    await click(button('3 hücre kaydedilmedi'))
    const said = [...getContainer().querySelectorAll('.problem-line')].map((one) => one.textContent)
    for (const n of ['1', '2', '3'])
      expect(said.filter((one) => one.includes(`Notnot ${n}Bu sütun artık yok`))).toHaveLength(1)
  })

  it('goes also where nobody has typed into it, and what came along is lost without a word', async () => {
    const along = { ...create, carry: [{ path: 'note' }] }
    const saved = ({ values }: Asked): object => ({
      id: '',
      version: 1,
      key: '',
      closed: [],
      values,
    })
    const api = await open({
      [VIEW]: ok(view({ columns, create: along })),
      [CREATE]: (body) => {
        const record = { ...saved(body as Asked), id: (body as Asked).id, can: CAN }
        return ok({ operationId: 'op-1', warnings: [], record })(body)
      },
    })
    await click(button('Yeni Asansör'))
    typeInto('N10')
    press('Tab')
    press('Tab')
    press('n')
    typeInto('not')
    press('Tab')
    await flush()
    typeInto('N20')
    press('Tab')
    api.routes.set(CREATE, answered)
    api.routes.set(VIEW, ok(view({ stamp: 'second', columns: columns.slice(0, 2), create })))
    api.routes.set(ROWS, rows({}, 'second'))
    api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
    await click(cell(1))
    for (let n = 0; n < 6; n += 1) await flush()
    expect(api.calledWith(CREATE).map(({ body }) => (body as Asked).values)).toEqual([
      { lift_no: 'N10', note: 'not' },
      { lift_no: 'N20', note: 'not' },
      { lift_no: 'N20' },
    ])
    expect(headings()).not.toContain('Not')
    expect(page()).not.toContain('kaydedilmedi')
  })
})

describe('when nothing goes', () => {
  it('because the project is closed: it is said over the table, and goes when it is open again', async () => {
    const api = await open({ [UPDATE]: fail(409, 'project_archived') })
    await write('7')
    expect(page()).toContain('Proje arşivlenmiş; artık yazılamaz. 1 hücre bekliyor.')
    expect(cell(1).textContent).toBe('7')
    api.routes.set(UPDATE, wrote({ floors: 7 }))
    await click(button(cellsTr.retry))
    expect(page()).not.toContain('arşivlenmiş')
    expect(api.calledWith(UPDATE)).toHaveLength(2)
  })

  it('and the table can be written in again when it is opened: nobody has to press anything', async () => {
    const api = await open({ [UPDATE]: fail(409, 'project_archived') })
    await write('7')
    api.routes.set(UPDATE, wrote({ floors: 7 }))
    await go(at('settings'))
    await go(at('m/lifts/lift_list'))
    expect(api.calledWith(UPDATE)).toHaveLength(2)
    expect(page()).not.toContain('arşivlenmiş')
  })

  it('because somebody else is signed in: nothing of the table is shown; the same person goes on', async () => {
    const api = await open({ [UPDATE]: fail(409, 'person_changed') })
    await write('7')
    expect(getContainer().querySelector('[role="grid"]')).toBeNull()
    expect(page()).toContain('Bu sekme kapanan bir oturuma ait. Kaydedilmemiş 1 hücre var.')
    // The table went with the cell they were in: they are where it is said.
    expect(document.activeElement).toBe(getContainer().querySelector('.write-note'))
    await click(button(cellsTr.sign_in_again))
    expect(heading()).toBe(tr.login_heading)
    // Not ended for whoever is there now.
    expect(api.calledWith(LOGOUT)).toHaveLength(0)

    api.routes.set(UPDATE, wrote({ floors: 7 }))
    api.routes.set('POST /api/auth/login', ok({ user }))
    type(input(tr.email_label), user.email)
    type(input(tr.password_label), 'uzun-bir-deneme-parolasi')
    await submit(form())
    await flush()
    expect(api.calledWith(UPDATE)).toHaveLength(2)
    expect(cell(1).textContent).toBe('7')
  })

  it('it can be left there, and the page is then of whoever is signed in', async () => {
    const other = { ...user, id: '0b7c2f7e-1a7b-4d0e-9a51-6a1d1f3c2b99', displayName: 'Başka Kişi' }
    const api = await open({ [UPDATE]: fail(409, 'person_changed') })
    await write('7')
    api.routes.set('GET /api/auth/me', ok({ user: other }))
    await click(button(cellsTr.leave_unsaved))
    await flush()
    expect(page()).toContain('Başka Kişi')
    expect(page()).not.toContain('Kaydedilmemiş')
  })
})

describe('leaving the table', () => {
  const TITLE = '1 hücre kaydedilmedi'

  it('with a cell that was refused is asked about; staying changes nothing', async () => {
    await open()
    await write('çok')
    await go(at('m/lifts/lift_other'))
    expect(dialog()?.textContent).toContain(TITLE)
    await answer(cellsTr.stay)
    expect(window.location.pathname).toBe(at('m/lifts/lift_list'))
    expect(cell(1).textContent).toBe('çok')

    await go(at('m/lifts/lift_other'))
    await answer(cellsTr.leave)
    expect(window.location.pathname).toBe(at('m/lifts/lift_other'))
    expect(page()).not.toContain(TITLE)
  })

  it('with a cell that only waits is not: it goes on being saved elsewhere', async () => {
    const held = gate()
    const api = await open({ [UPDATE]: held.handler })
    await write('7')
    await go(at('settings'))
    expect(dialog()).toBeNull()
    await held.release(wrote({ floors: 7 }))
    api.routes.set(ROWS, rows({ floors: 7 }, 'first', 2))
    await go(at('m/lifts/lift_list'))
    expect(cell(1).textContent).toBe('7')
    expect(api.calledWith(UPDATE)).toHaveLength(1)
  })

  it('with the back button leaves the text where it was, and every page says that it is there', async () => {
    await open()
    await go(at('settings'))
    await go(at('m/lifts/lift_list'))
    await write('çok')
    await goBack()
    await act(() => new Promise((done) => setTimeout(done, 1600)))
    expect(window.location.pathname).toBe(at('settings'))
    const strip = getContainer().querySelector('.unsaved-strip')
    expect(strip?.textContent).toContain('kaydedilmemiş 1 hücre var.')
    await click(button(cellsTr.leave))
    expect(getContainer().querySelector('.unsaved-strip')).toBeNull()
  })
})

describe('signing out', () => {
  const TITLE = '1 hücre henüz kaydedilmedi'

  it('asks before anything is lost, and only then ends the session', async () => {
    const api = await open()
    await write('çok')
    await click(button(tr.sign_out))
    expect(dialog()?.textContent).toContain(TITLE)
    // Where they are, with the way to it when the project can be opened.
    expect(dialog()?.textContent).toContain(
      'Artık açamadığınız bir proje: kaydedilmemiş 1 hücre var.',
    )
    expect(api.calledWith(LOGOUT)).toHaveLength(0)
    await answer(cellsTr.wait)
    expect(cell(1).textContent).toBe('çok')
    expect(button(tr.sign_out).disabled).toBe(false)

    await click(button(tr.sign_out))
    await answer(cellsTr.leave_and_go)
    await flush()
    expect(api.calledWith(LOGOUT)).toHaveLength(1)
    expect(heading()).toBe(tr.login_heading)
  })

  it('a row that is still on its way has taken nothing to be counted', async () => {
    const further = gate()
    const first = {
      ...{ rows: [{ ...lift(), can: { delete: true, assign: true, writable: 0 } }], hasMore: true },
      ...{ stamp: 'first', writableSets: [['floors', 'note']] },
    }
    let asked = 0
    const api = await open({
      [ROWS]: (...call) => {
        asked += 1
        return asked === 1 ? ok(first)(...call) : further.handler(...call)
      },
      [COUNT]: ok({ count: 2, stamp: 'first' }),
    })
    await write('çok')
    const coming = getContainer().querySelector('.grid-body [data-row="1"].is-coming')
    act(() => {
      coming?.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 200 }))
    })
    press('7')
    expect(page()).toContain('Satır yükleniyordu, yazdığınız kaydedilmedi.')
    await click(button(tr.sign_out))
    expect(dialog()?.textContent).toContain('1 hücre henüz kaydedilmedi')
    await answer(cellsTr.wait)
    expect(api.calledWith(LOGOUT)).toHaveLength(0)
  })

  it('that fails takes nothing away', async () => {
    await open({ [LOGOUT]: fail(500, 'internal_error') })
    await write('çok')
    await click(button(tr.sign_out))
    await answer(cellsTr.leave_and_go)
    await flush()
    expect(cell(1).textContent).toBe('çok')
    expect(page()).toContain('1 hücre kaydedilmedi')
  })

  it('asks also about what another tab has not saved, when nothing is left in this one', async () => {
    otherTab(2)
    const api = await open()
    await click(button(tr.sign_out))
    await act(() => new Promise((done) => setTimeout(done, 400)))
    expect(dialog()?.textContent).toContain('2 hücre henüz kaydedilmedi')
    expect(dialog()?.textContent).toContain('Başka sekmede: 2 hücre.')
    expect(api.calledWith(LOGOUT)).toHaveLength(0)
    await answer(cellsTr.wait)
    expect(grid()).not.toBeNull()
  })

  it('in another tab: nothing of the table is shown until the server has said who is here', async () => {
    const other = otherTab()
    const api = await open()
    await write('çok')
    const held = gate()
    api.routes.set('GET /api/auth/me', held.handler)
    other.signOut()
    expect(grid()).toBeNull()
    expect(page()).not.toContain('çok')
    // Nobody can say: it stays so, and can be asked again.
    await held.release(networkDown)
    expect(grid()).toBeNull()
    api.routes.set('GET /api/auth/me', ok({ user }))
    await click(button(tr.retry))
    await flush()
    expect(grid()).not.toBeNull()
    // What had been typed was theirs who signed out: it is gone.
    expect(cell(1).textContent).toBe('4')
  })

  it('asks nothing when all is saved', async () => {
    const api = await open()
    await write('7')
    await click(button(tr.sign_out))
    await flush()
    expect(dialog()).toBeNull()
    expect(api.calledWith(LOGOUT)).toHaveLength(1)
  })
})

it('a table nobody writes in is the table it was', async () => {
  const plain = view({ columns: [column('lift_no', 'Asansör no'), column('floors', 'Kat')] })
  const api = await open({ [VIEW]: ok(plain) })
  await click(cell(1))
  press('7')
  expect(box()).toBeNull()
  expect(getContainer().querySelector('.write-status')).toBeNull()
  expect(api.calledWith(PROJECT).length).toBeGreaterThan(0)
})
