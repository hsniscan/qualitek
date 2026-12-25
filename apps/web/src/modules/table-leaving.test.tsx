import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { typeInto } from '../grid/write/test-table.tsx'
import { cellsTr } from '../grid/write/messages-cells.ts'
import { at, go, openShell, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import { click, flush, ok, setupDom, user, type FakeApi } from '../test/harness.tsx'

// Leaving a table while a part waits for a drawing that was not found (decision 0024, sections 3 and 4): the person
// is asked about both, and "leave it" leaves both.

const getContainer = setupDom()
layOutGrids()

const API = `/api/projects/${PROJECT_1}`
const link = (path: string, name: string, more: object = {}): object => ({
  ...{ path, label: named(name), name: named(name), type: 'link' },
  write: { field: path, required: false, link: true, ...more },
})
const VIEW = {
  ...{ id: 'part_list', stamp: 'first', person: user.id, recordType: 'thing' },
  ...{ label: named('Parçalar'), edit: 'inline', lists: {}, filters: [], saved: [] },
  ...{ waits: null, form: null, arrangement: AS_DEFINED, sort: [{ path: 'no' }] },
  columns: [
    { path: 'no', label: named('No'), name: named('No'), type: 'text', frozen: true },
    link('drawing', 'Çizim'),
    link('part', 'Parça', { within: ['drawing'] }),
  ],
}
const NOTHING = { items: [], hasHidden: false }
const ROW = {
  ...{ id: 'thing-1', version: 1, key: 'A1', closed: [] },
  values: { no: 'A1', drawing: NOTHING, part: NOTHING },
  can: { delete: true, assign: true, writable: 0 },
}
/** `more`: so many rows come after the first hundred, and are still on their way. */
const open = (more = 0): Promise<FakeApi> =>
  openShell(
    withMenu({
      disciplines: [{ id: 'tower', label: named('Kule') }],
      modules: [
        menuModule('things', 'Şeyler', 'tower', [
          { id: 'part_list', type: 'grid', label: named('Parçalar') },
        ]),
      ],
    }),
    {
      path: at('m/things/part_list'),
      routes: {
        [`GET ${API}/views/part_list`]: ok(VIEW),
        [`POST ${API}/records/thing/query`]: (body) => {
          if ((body as { offset?: number }).offset !== 0 && more > 0)
            return new Promise(() => undefined)
          const rows =
            more === 0
              ? [ROW]
              : Array.from({ length: 100 }, (_, n) => ({ ...ROW, id: `t-${String(n)}` }))
          return ok({
            ...{ rows, hasMore: more > 0, stamp: 'first' },
            writableSets: [['drawing', 'part']],
          })(body)
        },
        [`POST ${API}/records/thing/count`]: ok({
          count: more === 0 ? 1 : 100 + more,
          stamp: 'first',
        }),
        [`POST ${API}/records/thing/options`]: ok({
          ...{ resolved: [{ missing: true }], stamp: 'first' },
        }),
      },
    },
  )
const press = (key: string): void => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
  })
}
async function write(column: number, text: string): Promise<void> {
  const cell = getContainer().querySelector<HTMLElement>(
    `.grid-body [data-row="0"] [data-column="${String(column)}"]`,
  )
  await click(cell ?? document.body)
  press(text.slice(0, 1))
  typeInto(text)
  press('Enter')
  press('Escape')
  await flush()
}
const dialog = (): HTMLElement | null => document.querySelector<HTMLElement>('dialog[open]')
const answer = async (name: string): Promise<void> => {
  const all = [...(dialog()?.querySelectorAll('button') ?? [])]
  await click(all.find((one) => one.textContent === name) ?? document.body)
}

describe('leaving a table with a cell that waits for another one', () => {
  it('counts both, and leaves both', async () => {
    const api = await open()
    await write(1, 'DR-7')
    await write(2, 'P-01')
    expect(getContainer().textContent).toContain('1 hücre kaydedilmedi')
    expect(getContainer().textContent).toContain('1 hücre, bağlı olduğu hücre düzeltilince')
    await go(at('settings'))
    expect(dialog()?.textContent).toContain('2 hücre kaydedilmedi')
    await answer(cellsTr.leave)
    expect(window.location.pathname).toBe(at('settings'))
    await act(() => new Promise((done) => setTimeout(done, 1_600)))
    expect(getContainer().querySelector('.unsaved-strip')).toBeNull()
    await go(at('m/things/part_list'))
    expect(getContainer().textContent).not.toContain('hücre kaydedilmedi')
    expect(api.calledWith(`POST ${API}/records/thing/options`)).toHaveLength(1)
  })
  it('a row that is still on its way has taken nothing that could be left behind', async () => {
    await open(50)
    await write(1, 'DR-7')
    expect(getContainer().textContent).toContain('1 hücre kaydedilmedi')
    press('ArrowRight')
    act(() => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'End',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      )
    })
    press('P')
    expect(getContainer().textContent).toContain('Satır yükleniyordu, yazdığınız kaydedilmedi.')
    await go(at('settings'))
    expect(dialog()?.textContent).toContain('1 hücre kaydedilmedi')
  })
})
