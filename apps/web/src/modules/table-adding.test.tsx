import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { cellsTr } from '../grid/write/messages-cells.ts'
import { box, typeInto } from '../grid/write/test-table.tsx'
import { at, go, openShell, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import { TARIFF } from '../test/form-fixtures.ts'
import { click, fail, flush, ok, setupDom, user, type FakeApi } from '../test/harness.tsx'

// Rows typed under a table as a part of the site (decision 0024, section 5): which tables have the button and what it
// is called, what is asked of the server, and that nobody leaves a row that is not saved unasked.

const getContainer = setupDom()
layOutGrids()

const API = `/api/projects/${PROJECT_1}`
const CREATE = `POST ${API}/records/part/create`
const CREATION = { label: named('Parça'), carry: [], next: 'no', preset: [] }
const column = (path: string, name: string, write: object): object => ({
  ...{ path, label: named(name), name: named(name), type: 'text' },
  write: { field: path, required: true, ...write },
})
const VIEW = {
  ...{ id: 'part_list', stamp: 'first', person: user.id, recordType: 'part' },
  ...{ label: named('Parçalar'), edit: 'inline', lists: {}, filters: [], saved: [] },
  ...{ waits: null, form: null, arrangement: AS_DEFINED, sort: [{ path: 'no' }] },
  columns: [column('no', 'No', { key: true }), column('kind', 'Cinsi', {})],
  create: CREATION,
}
const open = (more: object = {}, answer = fail(503, 'service_busy')): Promise<FakeApi> =>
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
        [`GET ${API}/views/part_list`]: ok({ ...VIEW, ...more }),
        [`POST ${API}/records/part/query`]: ok({ rows: [], hasMore: false, stamp: 'first' }),
        [`POST ${API}/records/part/count`]: ok({ count: 0, stamp: 'first' }),
        [CREATE]: answer,
      },
    },
  )
const buttons = (): readonly HTMLElement[] =>
  [...getContainer().querySelectorAll('button')].filter((one) => one.textContent === 'Yeni Parça')
const press = (key: string): void => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
  })
}
const dialog = (): HTMLElement | null => document.querySelector<HTMLElement>('dialog[open]')
const answer = async (name: string): Promise<void> => {
  const all = [...(dialog()?.querySelectorAll('button') ?? [])]
  await click(all.find((one) => one.textContent === name) ?? document.body)
}
async function add(...texts: readonly string[]): Promise<void> {
  await click(buttons()[0] ?? document.body)
  for (const text of texts) {
    typeInto(text)
    press('Tab')
  }
  await flush()
}

describe('the button that adds a row', () => {
  it('is called after the record, over the table and in the empty one', async () => {
    await open()
    expect(buttons()).toHaveLength(2)
    await add()
    expect(document.activeElement).toBe(box())
    expect(buttons()).toHaveLength(1)
  })

  it.each([
    ['nobody may add one', { create: undefined }],
    ['there is a window for it', { form: TARIFF }],
  ])('is not there where %s', async (_name, more) => {
    await open(more)
    expect(buttons()).toHaveLength(0)
  })
})

describe('a row that needs what the person has hidden', () => {
  it('is not saved, and the way to the cell shows the column again', async () => {
    const api = await open({ arrangement: { ...AS_DEFINED, hidden: ['kind'] } })
    const heads = (): readonly string[] =>
      [...getContainer().querySelectorAll('[role="columnheader"]')].map(
        ({ textContent }) => textContent,
      )
    expect(heads()).toEqual(['No'])
    // the number is the only cell there is
    await add('W1')
    expect(api.calledWith(CREATE)).toHaveLength(0)
    const [problems] = getContainer().querySelectorAll<HTMLElement>('.write-problems')
    expect(problems?.textContent).toContain('1 satır kaydedilmedi')
    await click(problems ?? document.body)
    expect(getContainer().querySelector('.problem-line')?.textContent).toContain('Cinsi')
    const all = [...getContainer().querySelectorAll('button')]
    await click(all.find((one) => one.textContent === cellsTr.go) ?? document.body)
    await flush()
    expect(heads()).toEqual(['No', 'Cinsi'])
    expect(document.activeElement).toBe(box())
  })
})

describe('leaving the table', () => {
  it('with a row that lacks something is asked about, and leaves it', async () => {
    const api = await open()
    await add('W1')
    // Still in it: nothing has said yet that it is not whole.
    expect(getContainer().textContent).not.toContain('satır kaydedilmedi')
    await go(at('settings'))
    expect(dialog()?.textContent).toContain('1 satır kaydedilmedi')
    await answer(cellsTr.stay)
    expect(getContainer().querySelectorAll('.is-new')).toHaveLength(1)
    await go(at('settings'))
    await answer(cellsTr.leave)
    expect(window.location.pathname).toBe(at('settings'))
    await go(at('m/things/part_list'))
    expect(getContainer().querySelectorAll('.is-new')).toHaveLength(0)
    expect(api.calledWith(CREATE)).toHaveLength(0)
  })

  it('with one that is whole is not: it is saved wherever the person goes', async () => {
    const api = await open()
    await add('W1')
    typeInto('B')
    // Still in the row.
    press('ArrowLeft')
    await flush()
    expect(api.calledWith(CREATE)).toHaveLength(0)
    await go(at('settings'))
    expect(dialog()).toBeNull()
    expect(api.calledWith(CREATE)).toMatchObject([
      { body: { person: user.id, columns: ['no', 'kind'], values: { no: 'W1', kind: 'B' } } },
    ])
  })

  it('with one nobody has begun is not either', async () => {
    const api = await open()
    await add()
    press('Escape')
    await go(at('settings'))
    expect(dialog()).toBeNull()
    expect(api.calledWith(CREATE)).toHaveLength(0)
  })
})
