import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids, resizeGrid } from '../grid/test-support.tsx'
import { clockOfPage, field, onPage, page, says, sheet } from '../grid/write/test-page.ts'
import { typeInto } from '../grid/write/test-table.tsx'
import { messages } from '../messages.ts'
import { at, openShell, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import {
  button,
  fail,
  flush,
  gate,
  networkDown,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

// An administrator changes the table while somebody fills in a new row on its page (decision 184): the page is there
// again with what was typed, and the row goes only when the person says so. What lets go of it otherwise still does.

setupDom()
layOutGrids()
afterEach(() => {
  vi.useRealTimers()
})

const under = `/api/projects/${PROJECT_1}`
const VIEW = `GET ${under}/views/lift_list`
const [ROWS, COUNT, CREATE] = ['query', 'count', 'create'].map(
  (what) => `POST ${under}/records/lift/${what}`,
) as [string, string, string]

const column = (path: string, name: string, more: object = {}): object => ({
  ...{ path, label: named(name), name: named(name), type: 'text' },
  write: { field: path, required: false },
  ...more,
})
const COLUMNS = [
  column('lift_no', 'Asansör no', {
    frozen: true,
    write: { field: 'lift_no', required: true, key: true },
  }),
  column('hall', 'Hol', { frozen: true, write: { field: 'hall', required: false, key: true } }),
  column('note', 'Not'),
  column('maker', 'Yapan'),
]
const create = { label: named('Asansör'), carry: [], next: 'lift_no', preset: [] }
const CAN = { delete: true, assign: true, writable: 0 }
const view = (more: object = {}): object => ({
  ...{ id: 'lift_list', stamp: 'first', person: user.id, recordType: 'lift' },
  ...{ label: named('Asansör listesi'), edit: 'inline', lists: {}, filters: [], saved: [] },
  ...{ waits: null, form: null, arrangement: AS_DEFINED, sort: [], columns: COLUMNS, create },
  ...more,
})
const rows = (stamp: string, can: object = CAN): Handler =>
  ok({
    rows: [
      {
        ...{ id: 'lift-1', version: 1, key: 'A1', closed: [] },
        values: { lift_no: 'A1', hall: 'H1', note: null, maker: null },
        can,
      },
    ],
    ...{ hasMore: false, stamp, writableSets: [['note', 'maker']] },
  })
interface Asked {
  readonly id: string
  readonly values: Readonly<Record<string, unknown>>
}
const created: Handler = (body) => {
  const { id, values } = body as Asked
  const can = { delete: true, assign: true, writable: ['note', 'maker'] }
  const record = { id, version: 1, key: String(values['lift_no']), closed: [], values, can }
  return ok({ operationId: `op-${id}`, warnings: [], record })(body)
}
const sent = (api: FakeApi): readonly object[] =>
  api.calledWith(CREATE).map(({ body }) => (body as Asked).values)
const settle = async (): Promise<void> => {
  await act(async () => {
    for (let n = 0; n < 40; n += 1) await vi.advanceTimersByTimeAsync(1)
  })
}

/** As somebody presses who looks first. */
const touch = (element: HTMLElement | null | undefined): void => {
  if (element == null) throw new Error('nothing to touch')
  clockOfPage.later()
  act(() => {
    element.click()
  })
}
const tap = (within: HTMLElement | null, name: string): void => {
  touch(
    [...(within?.querySelectorAll('button') ?? [])].find((one) => one.textContent.trim() === name),
  )
}
const openField = (name: string): void => {
  touch(field(name).querySelector<HTMLElement>('.row-field-line'))
}
const fill = (name: string, text: string): void => {
  openField(name)
  typeInto(text)
  tap(sheet(), 'Tamam')
}

/** The page of a new row on a phone, with its number and a field of "Öteki alanlar" filled in. */
async function filling(): Promise<FakeApi> {
  const lists = [{ id: 'lift_list', type: 'grid', label: named('Asansör listesi') }]
  const menu = { disciplines: [], modules: [menuModule('lifts', 'Asansörler', null, lists)] }
  const api = await openShell(withMenu(menu), {
    path: at('m/lifts/lift_list'),
    routes: {
      ...{ [VIEW]: ok(view()), [ROWS]: rows('first'), [CREATE]: created },
      [COUNT]: ok({ count: 1, stamp: 'first' }),
    },
  })
  for (let n = 0; n < 6; n += 1) await flush()
  // Only now: the site itself comes by the real clock.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  clockOfPage.begin((now) => vi.spyOn(performance, 'now').mockImplementation(now))
  resizeGrid({ width: 375, height: 600 })
  await settle()
  act(() => {
    button('Yeni Asansör').click()
  })
  fill('Asansör no', 'N10')
  fill('Hol', 'H1')
  tap(onPage(), 'Öteki alanlar')
  fill('Not', 'ilk')
  await settle()
  expect(sent(api)).toEqual([])
  return api
}
/** The table is another one from now on, and the page hears of it as whoever comes back to its tab. */
async function changed(
  api: FakeApi,
  answer: Handler = ok(view({ stamp: 'second' })),
  can: object = CAN,
): Promise<void> {
  api.routes.set(VIEW, answer)
  api.routes.set(ROWS, rows('second', can))
  api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await settle()
}
const N10 = { lift_no: 'N10', hall: 'H1', note: 'ilk' }

describe('the table changes while a new row is filled in on its page', () => {
  it('the page stays with what was typed, where they were, and the row goes with "Kaydet" alone', async () => {
    const api = await filling()
    await changed(api)
    expect(['Asansör no', 'Hol', 'Not'].map(says)).toEqual(['N10', 'H1', 'ilk'])
    expect(field('Not').classList.contains('is-marked')).toBe(true)
    expect(sent(api)).toEqual([])
    fill('Yapan', 'usta')
    await settle()
    expect(sent(api)).toEqual([])
    tap(onPage(), 'Kaydet')
    await settle()
    expect(page()).toBeNull()
    expect(sent(api)).toEqual([{ ...N10, maker: 'usta' }])
  })

  it('twice in a row, and while it is still read: nothing goes', async () => {
    const api = await filling()
    await changed(api)
    let answered: ((response: Response | Promise<Response>) => void) | undefined
    api.routes.set(ROWS, rows('third'))
    api.routes.set(COUNT, ok({ count: 1, stamp: 'third' }))
    api.routes.set(
      VIEW,
      () =>
        new Promise<Response>((resolve) => {
          answered = resolve
        }),
    )
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await settle()
    expect(sent(api)).toEqual([])
    answered?.(ok(view({ stamp: 'third' }))(null))
    await settle()
    expect(says('Not')).toBe('ilk')
    expect(sent(api)).toEqual([])
  })

  it('and could not be read at first: the page is there once it is', async () => {
    const api = await filling()
    await changed(api, networkDown)
    expect([page(), sent(api)]).toEqual([null, []])
    await changed(api)
    act(() => {
      button(messages.tr.retry).click()
    })
    await settle()
    expect(says('Not')).toBe('ilk')
    expect(sent(api)).toEqual([])
  })

  it('what is in an open box is not lost: it stands in its field, and is not saved like that', async () => {
    const api = await filling()
    openField('Yapan')
    typeInto('us')
    await changed(api)
    expect(sheet()).toBeNull()
    expect(says('Yapan')).toBe('us')
    tap(onPage(), 'Kaydet')
    await settle()
    expect(page()).not.toBeNull()
    expect(sent(api)).toEqual([])
  })

  it('without the column of one of the fields the page stays; what stood in it is told of once the row is saved', async () => {
    const api = await filling()
    await changed(api, ok(view({ stamp: 'second', columns: COLUMNS.filter((_, n) => n !== 2) })))
    expect(says('Asansör no')).toBe('N10')
    expect(onPage().textContent).not.toContain('Öteki alanlarNot')
    expect(sent(api)).toEqual([])
    api.routes.set(CREATE, (body) =>
      Object.hasOwn((body as Asked).values, 'note')
        ? fail(400, 'unknown_field', { fields: [{ path: 'note', code: 'unknown_field' }] })(body)
        : created(body),
    )
    tap(onPage(), 'Kaydet')
    await settle()
    expect(sent(api).at(-1)).toEqual({ lift_no: 'N10', hall: 'H1' })
    expect(document.body.textContent).toContain('Not: Bu sütun artık yok')
  })
})

describe('whoever is gone from the page lets go of the row, as ever', () => {
  it('to another page of the site while the table is read', async () => {
    const api = await filling()
    await changed(api, gate().handler)
    expect(sent(api)).toEqual([])
    act(() => {
      window.history.pushState(null, '', at('settings'))
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    await settle()
    expect(sent(api)).toEqual([N10])
  })

  it('and where they may add none any more', async () => {
    const api = await filling()
    api.routes.set(CREATE, fail(403, 'forbidden'))
    await changed(api, ok(view({ stamp: 'second', create: undefined })))
    expect(page()).toBeNull()
    expect(sent(api)).toEqual([N10])
  })

  it('and where they may only read it', async () => {
    const api = await filling()
    api.routes.set(CREATE, fail(403, 'forbidden'))
    const columns = COLUMNS.map((one) => ({ ...one, write: undefined }))
    const only = { edit: 'none', create: undefined, columns }
    await changed(api, ok(view({ stamp: 'second', ...only })), { delete: false, assign: false })
    expect(page()).toBeNull()
    expect(sent(api)).toEqual([N10])
  })

  it('and where the table is closed to them', async () => {
    const api = await filling()
    api.routes.set(CREATE, fail(403, 'forbidden'))
    await changed(api, fail(404, 'not_found'))
    expect(page()).toBeNull()
    expect(sent(api)).toEqual([N10])
  })
})
