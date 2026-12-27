import { describe, expect, it } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { messages } from '../messages.ts'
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

// How a person has arranged a table (decision 0021, 6-2) in the page: read with the table and kept on
// the server. What the panel does is in grid/columns/columns-panel.test.tsx.

const tr = messages.tr
const getContainer = setupDom()
layOutGrids()

const VIEW = `GET /api/projects/${PROJECT_1}/views/lift_list`
const SAVE = `POST /api/projects/${PROJECT_1}/views/lift_list/arrangement`
const ROWS = `POST /api/projects/${PROJECT_1}/records/lift/query`
const COUNT = `POST /api/projects/${PROJECT_1}/records/lift/count`
const SESSION = 'GET /api/auth/me'

const column = (path: string, name: string, more: object = {}): object => ({
  ...{ path, label: named(name), name: named(name), type: 'text' },
  ...more,
})
const view = (arrangement: object, more: object = {}): object => ({
  ...{ id: 'lift_list', stamp: 'first', person: user.id, recordType: 'lift' },
  ...{ label: named('Asansör listesi'), edit: 'none', waits: null, form: null },
  ...{ lists: {}, filters: [], saved: [], sort: [{ path: 'lift_no' }] },
  columns: [
    column('lift_no', 'Asansör no', { frozen: true }),
    column('floor', 'Kat'),
    column('load', 'Yük'),
  ],
  arrangement: { ...AS_DEFINED, ...arrangement },
  ...more,
})
/** What is kept of a table nobody has arranged for everybody. */
const OWN = { ...AS_DEFINED, layout: null, shown: [] }
const lift = { id: 'lift-1', version: 1, key: null, closed: [], values: { lift_no: 'A1' } }

const open = (save: Handler, arrangement: object = {}, more: object = {}): Promise<FakeApi> =>
  openShell(
    withMenu({
      disciplines: [{ id: 'tower', label: named('Kule') }],
      modules: [
        menuModule('lifts', 'Asansörler', 'tower', [
          { id: 'lift_list', type: 'grid', label: named('Asansör listesi') },
        ]),
      ],
    }),
    {
      path: at('m/lifts'),
      routes: {
        ...{ [VIEW]: ok(view(arrangement, more)), [SAVE]: save },
        [ROWS]: ok({ rows: [lift], hasMore: false, stamp: 'first' }),
        [COUNT]: ok({ count: 1, stamp: 'first' }),
      },
    },
  )

const headings = (): readonly (string | null)[] =>
  [...getContainer().querySelectorAll('[role="columnheader"]')].map((one) =>
    one.getAttribute('aria-label'),
  )
const press = async (selector: string): Promise<void> => {
  const found = getContainer().querySelector<HTMLElement>(selector)
  if (found === null) throw new Error(`no ${selector}`)
  await click(found)
  await flush()
}
const unsaved = (): string | undefined =>
  getContainer().querySelector('.columns-unsaved p')?.textContent

describe('the arrangement of a table in its page', () => {
  it('is that of the server, whose rows are asked for as before: with every column', async () => {
    const api = await open(ok({}), { hidden: ['floor'], order: ['load', 'floor'] })
    expect(headings()).toEqual(['Asansör no', 'Yük'])
    expect(api.calledWith(ROWS)[0]?.body).toMatchObject({ columns: ['lift_no', 'floor', 'load'] })
    expect(api.calledWith(SAVE)).toEqual([])
  })

  it('is kept as a whole for the person of the page, and nothing is read again for it', async () => {
    const api = await open(ok({}), { hidden: ['floor'] })
    await click(button(tr.columns))
    await press('input[aria-label="Yük"]')
    expect(headings()).toEqual(['Asansör no'])
    expect(api.calledWith(SAVE).map(({ body }) => body)).toEqual([
      { person: user.id, arrangement: { ...OWN, hidden: ['floor', 'load'] } },
    ])
    expect([VIEW, ROWS, COUNT].map((route) => api.calledWith(route).length)).toEqual([1, 1, 1])
    expect(unsaved()).toBeUndefined()
  })

  it('keeps only where it differs from the one everybody has, and goes back to that one', async () => {
    const shared = {
      layout: '3f9a0c71be24',
      columns: [
        column('lift_no', 'Asansör no', { frozen: true }),
        column('floor', 'Kat', { hidden: true }),
        column('load', 'Yük'),
      ],
    }
    const api = await open(ok({}), { hidden: ['floor'] }, shared)
    expect(headings()).toEqual(['Asansör no', 'Yük'])
    await click(button(tr.columns))
    await press('input[aria-label="Kat"]')
    await press('input[aria-label="Yük"]')
    expect(headings()).toEqual(['Asansör no', 'Kat'])
    await click(button(tr.columns_reset))
    await flush()
    expect(headings()).toEqual(['Asansör no', 'Yük'])
    const kept = api
      .calledWith(SAVE)
      .map(({ body }) => (body as { readonly arrangement: object }).arrangement)
    const own = { ...OWN, layout: shared.layout }
    expect(kept).toEqual([
      ...[
        { ...own, shown: ['floor'] },
        { ...own, shown: ['floor'], hidden: ['load'] },
      ],
      own,
    ])
  })

  it('stays on the screen when it could not be kept, which is said until it is', async () => {
    let isDown = true
    const api = await open((body) => (isDown ? fail(500, 'internal_error') : ok({}))(body))
    await click(button(tr.columns))
    await press('input[aria-label="Kat"]')
    expect(headings()).toEqual(['Asansör no', 'Yük'])
    expect(unsaved()).toBe(tr.columns_not_saved)
    isDown = false
    await click(button(tr.retry))
    await flush()
    expect(unsaved()).toBeUndefined()
    expect(headings()).toEqual(['Asansör no', 'Yük'])
    const bodies = api.calledWith(SAVE).map(({ body }) => body)
    expect(bodies).toHaveLength(2)
    expect(bodies[1]).toEqual(bodies[0])
  })

  it('asks who is here when the tab is another person’s by the time it is kept', async () => {
    const api = await open(fail(409, 'person_changed'))
    const asked = (): number => api.calledWith(SESSION).length
    const before = asked()
    await click(button(tr.columns))
    await press('input[aria-label="Kat"]')
    expect(asked()).toBe(before + 1)
  })
})
