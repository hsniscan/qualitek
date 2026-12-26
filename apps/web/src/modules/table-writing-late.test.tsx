import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { messages } from '../messages.ts'
import type * as WriteDeskModule from '../session/write-desk.ts'
import { at, go, openShell, PROJECT, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import {
  button,
  click,
  flush,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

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
vi.setConfig({ testTimeout: 30_000 })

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
  bin: true,
}

const LIFTS = at('m/lifts/lift_list')
const ROW = { ...LIFT, can: { delete: true, assign: true, writable: 0 } }
const rowsOf = (stamp: string): Handler =>
  ok({ rows: [ROW], hasMore: false, stamp, writableSets: [['floors']] })
const VIEW_AT = `GET /api/projects/${PROJECT_1}/views/lift_list`

const box = (): HTMLInputElement | null => getContainer().querySelector('.cell-box')
const cell = (): HTMLElement => {
  const found = getContainer().querySelector<HTMLElement>('.grid-body [data-column="0"]')
  if (found === null) throw new Error('no cell')
  return found
}
/** The table, with these keys pressed in its cell; nothing can be opened yet. */
async function type(...keys: readonly string[]): Promise<FakeApi> {
  const lists = [{ id: 'lift_list', type: 'grid', label: named('Asansör listesi') }]
  const api = await openShell(
    withMenu({
      disciplines: [{ id: 'tower', label: named('Kule') }],
      modules: [menuModule('lifts', 'Asansörler', 'tower', lists)],
    }),
    {
      path: LIFTS,
      routes: {
        [VIEW_AT]: ok(VIEW),
        [`${RECORDS}/query`]: rowsOf('first'),
        [`${RECORDS}/count`]: ok({ count: 1, stamp: 'first' }),
      },
    },
  )
  await keyIn(keys)
  return api
}
async function keyIn(keys: readonly string[]): Promise<void> {
  await click(cell())
  for (const key of keys) {
    act(() => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      )
    })
  }
}
const dialog = (): HTMLElement | null => getContainer().querySelector('dialog')
const LOST = 'Kat sayısı sütununa yazdığınız “12” kaydedilmedi: hücre daha açılmamıştı.'
const closing = (): boolean => {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

it('"Silinenler" is closed until then: what is brought back is to be undone', async () => {
  await type()
  expect(button('Silinenler').disabled).toBe(true)
})

describe('the table is left before they are in a cell', () => {
  it.each([
    ['while they wait', false],
    ['when the press on the link has let go of them', true],
  ])('%s: it asks first', async (_name, isLetGo) => {
    await type('1', '2')
    if (isLetGo) {
      act(() => {
        button(messages.tr.sign_out).focus()
      })
      expect(getContainer().textContent).toContain(LOST)
    }
    expect(closing()).toBe(true)
    await go(at('settings'))
    expect(dialog()?.textContent).toContain(LOST)
    await click(button(messages.tr.table_leaving_stay))
    expect([dialog(), window.location.pathname]).toEqual([null, LIFTS])

    await go(at('settings'))
    await click(button(messages.tr.table_leaving_leave))
    expect(window.location.pathname).toBe(at('settings'))
    expect(closing()).toBe(false)
  })

  it('without a word when nothing was typed, or it was taken back', async () => {
    await type('1', '2', 'Escape')
    expect(closing()).toBe(false)
    await go(at('settings'))
    expect(dialog()).toBeNull()
    expect(window.location.pathname).toBe(at('settings'))
  })
})

describe('signing out before they are in a cell', () => {
  const LOGOUT = 'POST /api/auth/logout'
  // No other tab writes: nobody is waited for.
  beforeEach(() => {
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { query: () => Promise.resolve({ held: [] }) },
    })
  })
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'locks')
  })
  const signOut = async (api: FakeApi): Promise<number> => {
    act(() => {
      button(messages.tr.sign_out).focus()
    })
    await click(button(messages.tr.sign_out))
    await flush()
    return api.calledWith(LOGOUT).length
  }

  it('asks first, also while what writing takes is not there; staying changes nothing', async () => {
    const api = await type('1', '2')
    api.routes.set(LOGOUT, ok(null))
    expect(await signOut(api)).toBe(0)
    expect(dialog()?.textContent).toContain(LOST)
    expect(dialog()?.textContent).toContain(messages.tr.table_signing_out_text)
    await click(button(messages.tr.table_leaving_stay))
    expect(dialog()).toBeNull()
    expect(getContainer().querySelector('.grid-lost')?.textContent).toContain(LOST)

    await signOut(api)
    await click(button(messages.tr.table_signing_out_leave))
    await flush()
    expect(api.calledWith(LOGOUT)).toHaveLength(1)
    expect(getContainer().textContent).toContain(messages.tr.login_heading)
  })

  it('of the tables of a section, the one that is open is asked for it, whichever was closed before', async () => {
    const api = await type()
    const menu = (id: string): Handler =>
      ok(
        withMenu({
          disciplines: [],
          modules: [
            menuModule('lifts', 'Asansörler', null, [{ id, type: 'grid', label: named('Liste') }]),
          ],
        }),
      )
    const viewAt = (id: string): string => VIEW_AT.replace('lift_list', id)
    api.routes.set(viewAt('lift_other'), ok({ ...VIEW, id: 'lift_other' }))
    await go(at('m/lifts'))
    for (const id of ['lift_other', 'lift_list']) {
      api.routes.set(PROJECT, menu(id))
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await vi.waitFor(async () => {
        await flush()
        expect(api.calledWith(viewAt(id))).toHaveLength(id === 'lift_list' ? 2 : 1)
        expect(getContainer().querySelector('.grid-body [data-column="0"]')).not.toBeNull()
      })
      await keyIn(['1', '2'])
      expect(await signOut(api)).toBe(0)
      expect(dialog()?.textContent).toContain(LOST)
      await click(button(messages.tr.table_leaving_stay))
      await keyIn(['Escape'])
    }
  })

  it('asks nothing when it was taken back', async () => {
    const back = await type('1', '2', 'Escape')
    back.routes.set(LOGOUT, ok(null))
    expect(await signOut(back)).toBe(1)
  })

  it('nor once the person has left the table and the text with it', async () => {
    const api = await type('1', '2')
    api.routes.set(LOGOUT, ok(null))
    await go(at('settings'))
    await click(button(messages.tr.table_leaving_leave))
    expect(await signOut(api)).toBe(1)
  })

  it('nor when the back button has taken them from it, which does not ask', async () => {
    const api = await type('1', '2')
    api.routes.set(LOGOUT, ok(null))
    window.history.pushState(null, '', at('settings'))
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'))
      await Promise.resolve()
    })
    expect(getContainer().querySelector('[role="grid"]')).toBeNull()
    expect(await signOut(api)).toBe(1)
  })
})

it('a table that is drawn anew meanwhile says what was typed in the one before', async () => {
  const api = await type('1', '2')
  api.routes.set(VIEW_AT, ok({ ...VIEW, stamp: 'second' }))
  api.routes.set(`${RECORDS}/query`, rowsOf('second'))
  api.routes.set(`${RECORDS}/count`, ok({ count: 1, stamp: 'second' }))
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await flush()
  await flush()
  expect(getContainer().querySelector('.grid-lost')?.textContent).toBe(
    `${LOST} ${messages.tr.grid_no_cell}`,
  )
})

// The last: from here on what writing takes is there.
it('they are seen in the cell, and none is lost when it comes', async () => {
  await type('1', '2')
  expect([box(), cell().textContent]).toEqual([null, '12'])
  kit.comes()
  await vi.waitFor(async () => {
    await flush()
    expect(box()?.value).toBe('12')
  })
})
