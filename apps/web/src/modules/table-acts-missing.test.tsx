import { act } from 'react'
import { expect, it, vi } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import '../grid/row-menu/RowMenu.tsx'
import { layOutGrids } from '../grid/test-support.tsx'
import { at, openShell, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import { button, click, flush, ok, setupDom, user } from '../test/harness.tsx'

// What the question before a deletion takes is loaded with the table; without a connection it is not there.

vi.mock('../record-acts/acts.ts', () => {
  throw new Error('no connection')
})

const getContainer = setupDom()
layOutGrids()

it('"Sil" and "Silinenler" without what they take: that is said, and nothing is deleted', async () => {
  const under = `/api/projects/${PROJECT_1}`
  const api = await openShell(
    withMenu({
      disciplines: [],
      modules: [
        menuModule('lifts', 'Asansörler', null, [
          { id: 'lift_list', type: 'grid', label: named('Asansör listesi') },
        ]),
      ],
    }),
    {
      path: at('m/lifts/lift_list'),
      routes: {
        [`GET ${under}/views/lift_list`]: ok({
          ...{ id: 'lift_list', stamp: 'first', person: user.id, recordType: 'lift' },
          ...{ label: named('Asansör listesi'), edit: 'inline', lists: {}, filters: [], saved: [] },
          ...{ sort: [], waits: null, form: null, arrangement: AS_DEFINED, bin: true },
          columns: [{ path: 'no', label: named('No'), name: named('No'), type: 'text' }],
        }),
        [`POST ${under}/records/lift/query`]: ok({
          rows: [
            {
              ...{ id: 'lift-1', version: 1, key: 'A1', closed: [], values: { no: 'A1' } },
              can: { delete: true, assign: false, writable: 0 },
            },
          ],
          ...{ hasMore: false, stamp: 'first', writableSets: [[]] },
        }),
        [`POST ${under}/records/lift/count`]: ok({ count: 1, stamp: 'first' }),
      },
    },
  )
  await act(() => vi.dynamicImportSettled())
  const cell = getContainer().querySelector<HTMLElement>(
    '.grid-body [data-row="0"] [data-column="0"]',
  )
  await click(cell ?? document.body)
  await click(button('Satır işlemleri'))
  await click(button('Sil'))
  await act(() => vi.dynamicImportSettled())
  await flush()
  expect(getContainer().querySelector('.table-note[role="alert"]')?.textContent).toBe(
    'Satır işlemleri açılamadı. Bağlantınıza bakıp yeniden deneyin.',
  )
  expect(document.querySelector('dialog[open]')).toBeNull()
  expect(api.calls.some(({ key }) => key.endsWith('/delete'))).toBe(false)

  // nor is the window of the deleted ones
  await click(button('Silinenler'))
  await act(() => vi.dynamicImportSettled())
  await flush()
  const notes = [...getContainer().querySelectorAll('.table-note[role="alert"]')]
  expect(notes.map((one) => one.textContent)).toContain(
    'Silinenler açılamadı. Bağlantınıza bakıp yeniden deneyin.',
  )
})
