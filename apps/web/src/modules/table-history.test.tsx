import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { at, openShell, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import {
  button,
  click,
  fail,
  flush,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

// The history of a row as a part of the site (decision 0029, section 5): what is asked, and that nothing which was
// read with other rights, or for somebody else, is shown.

const getContainer = setupDom()
layOutGrids()

const VIEW = `GET /api/projects/${PROJECT_1}/views/lift_list`
const ROWS = `POST /api/projects/${PROJECT_1}/records/lift/query`
const COUNT = `POST /api/projects/${PROJECT_1}/records/lift/count`
const HISTORY = `GET /api/projects/${PROJECT_1}/records/lift/lift-1/history`
const NEXT = 'change-7'
const OLDER = `${HISTORY}?before=${NEXT}`

const column = (path: string, name: string): object => ({
  ...{ path, label: named(name), name: named(name), type: 'text' },
})
const viewWith = (stamp: string): Handler =>
  ok({
    ...{ id: 'lift_list', stamp, person: user.id, recordType: 'lift', edit: 'none' },
    ...{ label: named('Asansör listesi'), lists: {}, filters: [], saved: [], sort: [] },
    ...{ waits: null, form: null, arrangement: AS_DEFINED },
    columns: [column('lift_no', 'Asansör no'), column('note', 'Not')],
  })
const rowsWith = (stamp: string, note = 'kapalı'): Handler =>
  ok({
    rows: [
      {
        ...{ id: 'lift-1', version: 1, key: 'A1', closed: [] },
        values: { lift_no: 'A1', note },
      },
    ],
    ...{ hasMore: false, stamp },
  })
const historyWith = (stamp: string, now: string, next: string | null = null): Handler =>
  ok({
    operations: [
      {
        ...{ operationId: `op-${now}`, kind: 'edit', at: '2026-12-25T11:32:00.000Z' },
        actor: { id: 'someone', name: 'Ada Örnek' },
        changes: [{ path: 'note', old: null, new: now, byEngine: false }],
      },
    ],
    fields: [{ path: 'note', name: named('Not'), type: 'text' }],
    ...{ lists: {}, next, stamp },
  })

async function open(routes: Readonly<Record<string, Handler>>): Promise<FakeApi> {
  const menu = {
    disciplines: [{ id: 'tower', label: named('Kule') }],
    modules: [
      menuModule('lifts', 'Asansörler', 'tower', [
        { id: 'lift_list', type: 'grid', label: named('Asansör listesi') },
      ]),
    ],
  }
  const api = await openShell(withMenu(menu), {
    path: at('m/lifts/lift_list'),
    routes: {
      ...{ [VIEW]: viewWith('first'), [ROWS]: rowsWith('first') },
      ...{ [COUNT]: ok({ count: 1, stamp: 'first' }), ...routes },
    },
  })
  await click(cell())
  await click(button('Geçmiş'))
  await act(() => vi.dynamicImportSettled())
  await flush()
  return api
}
const cell = (): HTMLElement => {
  const found = getContainer().querySelector<HTMLElement>('.grid-body [data-column="1"]')
  if (found === null) throw new Error('no cell')
  return found
}
const panel = (): HTMLElement | null => document.querySelector('dialog.is-aside[open]')

describe('the history of a row', () => {
  it('is asked of the record page by page, also by whoever only reads', async () => {
    const api = await open({
      [HISTORY]: historyWith('first', 'bir', NEXT),
      [OLDER]: historyWith('first', 'iki'),
    })
    expect(panel()?.textContent).toContain('bir')
    await click(button('Daha eskiler'))
    await flush()
    expect(panel()?.querySelectorAll('.history-block')).toHaveLength(2)
    expect(api.calledWith(HISTORY)).toHaveLength(1)
    expect(api.calledWith(OLDER)).toHaveLength(1)
    // nothing of it is in the address or kept by the browser
    const kept = [window.location.href, window.history.state, Object.entries(sessionStorage)]
      .map((one) => JSON.stringify(one))
      .join()
    for (const read of ['bir', 'iki', 'lift-1']) expect(kept).not.toContain(read)
  })

  it.each([
    ['the first page', fail(500, 'internal_error'), HISTORY, 'Yeniden dene'],
    ['an older page', historyWith('first', 'bir', NEXT), OLDER, 'Daha eskiler'],
  ])(
    '%s with other rights is not shown: the panel goes, and the table is read again',
    async (_name, before, route, name) => {
      const api = await open({ [HISTORY]: before })
      api.routes.set(route, historyWith('second', 'gizli'))
      api.routes.set(VIEW, viewWith('second'))
      api.routes.set(ROWS, rowsWith('second', 'yeni'))
      api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
      await click(button(name))
      await flush()
      await flush()
      expect(panel()).toBeNull()
      expect(document.body.textContent).not.toContain('gizli')
      expect(cell().textContent).toBe('yeni')
    },
  )

  it('that is closed to them altogether is no failure: the panel goes, and the table is read again', async () => {
    const api = await open({ [HISTORY]: historyWith('first', 'bir', NEXT) })
    api.routes.set(OLDER, fail(403, 'forbidden'))
    api.routes.set(VIEW, viewWith('second'))
    api.routes.set(ROWS, rowsWith('second', 'yeni'))
    api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
    await click(button('Daha eskiler'))
    await flush()
    await flush()
    expect(panel()).toBeNull()
    expect(document.body.textContent).not.toContain('bir')
    expect(cell().textContent).toBe('yeni')
  })

  it('goes with the table when the rows come with other rights', async () => {
    const api = await open({ [HISTORY]: historyWith('first', 'bir') })
    expect(panel()).not.toBeNull()
    api.routes.set(VIEW, viewWith('second'))
    api.routes.set(ROWS, rowsWith('second', 'yeni'))
    api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    await flush()
    expect(panel()).toBeNull()
    expect(cell().textContent).toBe('yeni')
  })

  it('of a record that is not there any more says so, and the table stays', async () => {
    const api = await open({ [HISTORY]: fail(404, 'not_found') })
    expect(panel()?.textContent).toContain('Bu kayıt silinmiş ya da artık size açık değil.')
    expect(api.calledWith(VIEW)).toHaveLength(1)
    expect(api.calledWith(ROWS)).toHaveLength(2)
  })
})
