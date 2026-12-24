import { act } from 'react'
import { expect, it, vi } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import type * as WriteDeskModule from '../session/write-desk.ts'
import { at, openShell, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import { click, flush, ok, setupDom, user } from '../test/harness.tsx'

// The first keys in a table come before what writing takes is loaded (decision 0024, section 1).

const kit = vi.hoisted(() => {
  let comes = (): void => undefined
  const isThere = new Promise<void>((resolve) => {
    comes = resolve
  })
  return {
    isThere,
    comes: () => {
      comes()
    },
  }
})
vi.mock('../session/write-desk.ts', async (load) => {
  const { createWriteDesk } = await load<typeof WriteDeskModule>()
  return {
    createWriteDesk: ({ client, load: loadKit }: WriteDeskModule.WriteDeskOptions) =>
      createWriteDesk({ client, load: () => kit.isThere.then(loadKit) }),
  }
})

const getContainer = setupDom()
layOutGrids()

const RECORDS = `POST /api/projects/${PROJECT_1}/records/lift`
const LIFT = { id: 'lift-1', version: 1, key: 'A1', closed: [], values: { floors: 4 } }
const FLOORS = {
  ...{ path: 'floors', label: named('Kat sayısı'), name: named('Kat sayısı'), type: 'number' },
  write: { field: 'floors', required: false, decimals: 0 },
}
const VIEW = {
  ...{ id: 'lift_list', stamp: 'first', person: user.id, recordType: 'lift' },
  ...{ label: named('Asansör listesi'), edit: 'inline', lists: {}, filters: [], saved: [] },
  ...{ waits: null, form: null, arrangement: AS_DEFINED, sort: [], columns: [FLOORS] },
}

it('they are seen in the cell, and none is lost when it comes', async () => {
  const lists = [{ id: 'lift_list', type: 'grid', label: named('Asansör listesi') }]
  await openShell(
    withMenu({
      disciplines: [{ id: 'tower', label: named('Kule') }],
      modules: [menuModule('lifts', 'Asansörler', 'tower', lists)],
    }),
    {
      path: at('m/lifts/lift_list'),
      routes: {
        [`GET /api/projects/${PROJECT_1}/views/lift_list`]: ok(VIEW),
        [`${RECORDS}/query`]: ok({
          rows: [{ ...LIFT, can: { delete: true, assign: true, writable: 0 } }],
          ...{ hasMore: false, stamp: 'first', writableSets: [['floors']] },
        }),
        [`${RECORDS}/count`]: ok({ count: 1, stamp: 'first' }),
      },
    },
  )
  const cell = getContainer().querySelector<HTMLElement>('.grid-body [data-column="0"]')
  const box = (): HTMLInputElement | null => getContainer().querySelector('.cell-box')
  if (cell === null) throw new Error('no cell')
  await click(cell)
  for (const key of ['1', '2']) {
    act(() => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      )
    })
  }
  expect([box(), cell.textContent]).toEqual([null, '12'])
  kit.comes()
  await vi.waitFor(async () => {
    await flush()
    expect(box()?.value).toBe('12')
  })
})
