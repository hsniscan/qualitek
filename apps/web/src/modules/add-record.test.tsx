import { act } from 'react'
import { describe, expect, it } from 'vitest'
import type { FormDefinition } from '../form/types.ts'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { messages } from '../messages.ts'
import { at, openShell, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import { TARIFF } from '../test/form-fixtures.ts'
import {
  button,
  click,
  fail,
  flush,
  ok,
  setupDom,
  type as typeInto,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

// Adding a record to a table (decision 0023, section 3), from made-up answers: the button and what it
// opens, what is sent, and what the table shows afterwards. The window itself is in form/.

const tr = messages.tr
const getContainer = setupDom()
layOutGrids()

const RECORDS = `/api/projects/${PROJECT_1}/records/tariff`
const VIEW = `GET /api/projects/${PROJECT_1}/views/tariff_list`
const [ROWS, COUNT, CREATE] = ['query', 'count', 'create'].map(
  (what) => `POST ${RECORDS}/${what}`,
) as [string, string, string]
const ADD = 'Tarife ekle'
const ABOUT = named('Tarifeler burada yazılır.')

const MENU = {
  disciplines: [],
  modules: [
    menuModule('tariffs', 'Tarifeler', null, [
      { id: 'tariff_list', type: 'grid', label: named('Tarife listesi'), description: ABOUT },
    ]),
  ],
}
const view = (form: FormDefinition | null): object => ({
  ...{
    id: 'tariff_list',
    stamp: 'first',
    person: user.id,
    recordType: 'tariff',
    label: named('Tarife listesi'),
  },
  ...{ edit: 'inline', lists: {}, filters: [], saved: [], sort: [], waits: null, form },
  arrangement: AS_DEFINED,
  columns: [{ path: 'tariff_no', label: named('No'), name: named('No'), type: 'text' }],
})

/** A server that keeps what it is sent. */
function server(before: readonly object[] = []): {
  readonly routes: Record<string, Handler>
  readonly rows: object[]
} {
  const rows = [...before]
  return {
    rows,
    routes: {
      [ROWS]: (body) => ok({ rows, hasMore: false, stamp: 'first' })(body),
      [COUNT]: (body) => ok({ count: rows.length, stamp: 'first' })(body),
      [CREATE]: (body) => {
        const { id, values } = body as { readonly id: string; readonly values: object }
        const no = `T-${String(rows.length + 1)}`
        const can = { delete: false, assign: false, writable: [] }
        const record = { id, version: 1, key: no, closed: [] }
        rows.push({ ...record, values: { ...values, tariff_no: no } })
        return ok({ operationId: 'x', record: { ...record, can, values }, warnings: [] }, 201)(body)
      },
    },
  }
}
const tariff = (n: number, values: object = {}): object => ({
  ...{ id: `tariff-${String(n)}`, version: 1, key: `T-${String(n)}`, closed: [] },
  values: { tariff_no: `T-${String(n)}`, ...values },
})

async function open(
  routes: Readonly<Record<string, Handler>>,
  form: FormDefinition | null = TARIFF,
): Promise<FakeApi> {
  const api = await openShell(withMenu(MENU), {
    ...{ path: at('m/tariffs') },
    routes: { [VIEW]: ok(view(form)), ...routes },
  })
  // the window is loaded beside the table
  await act(() => import('../form/RecordFormDialog.tsx'))
  await flush()
  return api
}

const main = (): HTMLElement => {
  const found = getContainer().querySelector('main')
  if (found === null) throw new Error('no page')
  return found
}
const buttons = (): readonly HTMLButtonElement[] =>
  [...main().querySelectorAll('button')].filter((one) => one.textContent === ADD)
const dialog = (): HTMLDialogElement | null => main().querySelector('dialog')
const cells = (): readonly string[] =>
  [...main().querySelectorAll('[role="gridcell"]')].map((one) => one.textContent)
const count = (): string | undefined => main().querySelector('.grid-count')?.textContent
const overTheTable = (): HTMLButtonElement => {
  const found = main().querySelector<HTMLButtonElement>('.grid-actions button')
  if (found === null) throw new Error('no button over the table')
  return found
}
/** The first box of the rates. */
const rate = (): HTMLInputElement => {
  const found = [...main().querySelectorAll<HTMLInputElement>('dialog input[type="text"]')].at(2)
  if (found === undefined) throw new Error('no box')
  return found
}
const fill = (text: string): void => {
  typeInto(rate(), text)
}
const overlap = (): string | undefined => main().querySelector('.form-overlap')?.textContent

describe('the button', () => {
  it('stands over a table with rows, in the words of the definition', async () => {
    await open(server([tariff(1)]).routes)
    expect(buttons()).toEqual([overTheTable()])
    expect(dialog()).toBeNull()
  })

  it('stands in an empty table too, under what the table is for', async () => {
    await open(server().routes)
    expect(buttons()).toHaveLength(2)
    const empty = main().querySelector('.grid-message')
    expect(empty?.textContent).toBe(`${tr.grid_no_rows}${ABOUT['tr'] ?? ''}${ADD}`)
  })

  it('is not there for whoever adds nothing, and nothing says so', async () => {
    const api = await open(server().routes, null)
    expect(buttons()).toEqual([])
    expect(main().querySelector('.grid-actions')).toBeNull()
    expect(api.calledWith(CREATE)).toEqual([])
  })

  it('is not there when the window has no box for a needed field: nothing could be saved', async () => {
    const day = { path: 'day', label: named('Gün'), rule: { type: 'date', required: true } }
    await open(server().routes, { ...TARIFF, sections: [...TARIFF.sections, { fields: [day] }] })
    expect(buttons()).toEqual([])
  })
})

describe('a record that is added', () => {
  it('is sent for the person of this page, and stands in the table once the window is closed', async () => {
    const { routes } = server()
    const api = await open(routes)
    const [, inTable] = buttons()
    if (inTable === undefined) throw new Error('no button in the empty table')
    await click(inTable)
    fill('10')
    await click(button('Kaydet'))
    expect(api.calledWith(CREATE).map(({ body }) => body)).toEqual([
      {
        ...{ requestId: expect.any(String) as string, id: expect.any(String) as string },
        person: user.id,
        values: { rates: { road: { percent: 10 } } },
        // what the next one is compared by
        columns: ['shapes', 'width_min', 'width_max', 'regions'],
      },
    ])
    expect(dialog()).toBeNull()
    expect(cells()).toEqual(['T-1'])
    expect(count()).toBe('1 kayıt')
    // the button it was opened from is gone
    expect(document.activeElement).toBe(overTheTable())
  })

  it('one after the other: the table waits until the window is closed', async () => {
    const { routes } = server([tariff(1)])
    const api = await open(routes)
    await click(overTheTable())
    fill('10')
    await click(button('Kaydet ve yenisini ekle'))
    fill('20')
    await click(button('Kaydet ve yenisini ekle'))
    expect(cells()).toEqual(['T-1'])
    await click(button('Vazgeç'))
    expect(cells()).toEqual(['T-1', 'T-2', 'T-3'])
    expect(count()).toBe('3 kayıt')
    const ids = api.calledWith(CREATE).map(({ body }) => (body as { readonly id: string }).id)
    expect(new Set(ids).size).toBe(2)
  })

  it('leaves the table as it is when the window is closed and nothing was sent', async () => {
    const api = await open(server([tariff(1)]).routes)
    const before = api.calledWith(COUNT).length
    overTheTable().focus()
    await click(overTheTable())
    await click(button('Vazgeç'))
    expect(dialog()).toBeNull()
    expect(api.calledWith(COUNT)).toHaveLength(before)
    expect(document.activeElement).toBe(overTheTable())
  })

  it('whose answer was lost: the table is read again', async () => {
    const { routes, rows } = server()
    const api = await open(routes)
    api.routes.set(CREATE, (body) => {
      rows.push(tariff(1))
      return fail(500, 'internal_error')(body)
    })
    await click(overTheTable())
    fill('10')
    await click(button('Kaydet'))
    await click(button('Vazgeç'))
    await click(button('Kapat'))
    expect(cells()).toEqual(['T-1'])
  })

  it.each([
    ['is known to "Undo"', null, 'T-2 silinsin mi?'],
    ['whose answer was lost', 500, 'Son eklediğiniz kaydın kaydedilip kaydedilmediği bilinmiyor'],
  ])(
    'that %s is what was done last in the table: nothing older is undone',
    async (_name, status, says) => {
      const { routes } = server([tariff(1)])
      const write = { field: 'tariff_no', required: true, key: true }
      const columns = [
        { path: 'tariff_no', label: named('No'), name: named('No'), type: 'text', write },
      ]
      const writable = { ...view(TARIFF), columns }
      await open({
        ...{ ...routes, [VIEW]: ok(writable) },
        ...(status === null ? {} : { [CREATE]: fail(status, 'internal_error') }),
      })
      await act(() => import('../grid/write/kit.ts'))
      await flush()
      await click(overTheTable())
      fill('10')
      await click(button('Kaydet'))
      if (status !== null) {
        await click(button('Vazgeç'))
        await click(button('Kapat'))
      }
      const cell = main().querySelector<HTMLElement>('[role="gridcell"]')
      if (cell === null) throw new Error('no cell')
      await click(cell)
      act(() => {
        const keys = { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }
        document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', keys))
      })
      await flush()
      const said = status === null ? 'dialog[open]' : '.undo-failed'
      expect(document.querySelector(said)?.textContent).toContain(says)
      // As the answer to the saving has told: they may not bring back what they delete.
      if (status === null)
        expect(document.querySelector(said)?.textContent).toContain(
          'Silineni kendiniz geri getiremezsiniz.',
        )
    },
  )

  it.each([
    ['forbidden', 403, tr.error_forbidden],
    ['request_taken', 409, tr.error_request_taken],
    ['type_not_ready', 409, tr.error_type_not_ready],
    ['person_changed', 409, tr.error_person_changed],
    ['service_busy', 503, tr.error_service_busy],
  ])('that is refused with %s stays typed, and it is said why', async (code, status, says) => {
    const { routes } = server([tariff(1)])
    await open({ ...routes, [CREATE]: fail(status, code) })
    await click(overTheTable())
    fill('10')
    await click(button('Kaydet'))
    expect(main().querySelector('dialog [role="alert"]')?.textContent).toBe(says)
    expect(rate().value).toBe('10')
  })

  it('a value the server refused is marked where it stands', async () => {
    const fields = [{ path: 'rates.percent', item: 'road', code: 'too_large' }]
    await open({ ...server().routes, [CREATE]: fail(400, 'validation_failed', { fields }) })
    await click(overTheTable())
    fill('10')
    await click(button('Kaydet'))
    expect(rate().getAttribute('aria-invalid')).toBe('true')
  })
})

describe('the rows a new one can meet', () => {
  it('are said while it is typed, also the one that was just added', async () => {
    const api = await open(server([tariff(1), tariff(2, { width_min: 30 })]).routes)
    const before = api.calledWith(ROWS).length
    await click(overTheTable())
    expect(api.calledWith(ROWS).slice(before)).toMatchObject([
      { body: { columns: ['shapes', 'width_min', 'width_max', 'regions'], offset: 0, limit: 200 } },
    ])
    expect(overlap()).toBeUndefined()
    const [, most] = main().querySelectorAll<HTMLInputElement>('dialog input[type="text"]')
    if (most === undefined) throw new Error('no box')
    typeInto(most, '4')
    fill('10')
    expect(overlap()).toContain('T-1 ile ortak kayıtlar olabilir.')
    await click(button('Kaydet ve yenisini ekle'))
    expect(overlap()).toBeUndefined()
    fill('20')
    expect(overlap()).toContain('T-1, T-2 ve T-3 ile')
  })

  it('are read page after page where the table is long, and the last page counts like the first', async () => {
    const all = Array.from({ length: 450 }, (_, n) =>
      tariff(n + 1, { width_min: n === 430 ? 1 : 900, width_max: n === 430 ? 2 : 901 }),
    )
    const { routes } = server(all)
    const own = routes[ROWS]
    const api = await open({
      ...routes,
      [ROWS]: (body) => {
        const { offset, limit } = body as { readonly offset: number; readonly limit: number }
        if (limit !== 200) return (own ?? fail(500, 'internal_error'))(body)
        const rows = all.slice(offset, offset + limit)
        return ok({ rows, hasMore: offset + limit < all.length, stamp: 'first' })(body)
      },
    })
    await click(overTheTable())
    const pages = api
      .calledWith(ROWS)
      .map(({ body }) => body as { readonly offset: number; readonly limit: number })
      .filter(({ limit }) => limit === 200)
    expect(pages.map(({ offset }) => offset)).toEqual([0, 200, 400])
    const [, most] = main().querySelectorAll<HTMLInputElement>('dialog input[type="text"]')
    if (most === undefined) throw new Error('no box')
    typeInto(most, '4')
    fill('10')
    expect(overlap()).toContain('T-431 ile ortak')
  })

  it.each<[string, Handler]>([
    ['they cannot be read', fail(500, 'internal_error')],
    ['they were read with other rights', ok({ rows: [tariff(1)], hasMore: false, stamp: 'other' })],
    [
      'one of their fields is closed',
      ok({
        ...{ rows: [{ ...tariff(1), closed: ['shapes'] }], hasMore: false, stamp: 'first' },
      }),
    ],
    ['there are too many', ok({ rows: [tariff(1)], hasMore: true, stamp: 'first' })],
  ])('are not said when %s, and nothing waits for them', async (_name, others) => {
    const { routes, rows } = server([tariff(1)])
    const own = routes[ROWS]
    await open({
      ...routes,
      [ROWS]: (body) =>
        (body as { readonly limit: number }).limit === 200 ? others(body) : (own ?? others)(body),
    })
    await click(overTheTable())
    fill('10')
    expect(overlap()).toBeUndefined()
    await click(button('Kaydet'))
    expect(dialog()).toBeNull()
    expect(rows).toHaveLength(2)
  })
})
