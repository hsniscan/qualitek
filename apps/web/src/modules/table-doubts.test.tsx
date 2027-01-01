import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { layOutGrids } from '../grid/test-support.tsx'
import { typeInto } from '../grid/write/test-table.tsx'
import { named } from '../test/fixtures.ts'
import { button, click, fail, ok, setupDom, type FakeApi, type Handler } from '../test/harness.tsx'
import { onScreen, WIDE } from '../test/screen.ts'
import {
  asked,
  card,
  dataOf,
  inTable,
  later,
  openCard,
  other,
  value,
  type Json,
} from './test-card-writes.ts'
import {
  cardOf,
  liftId,
  liftServer,
  recordOf,
  ROWS,
  under,
  VIEW,
  type LiftServer,
} from './test-lifts.ts'

// "Doğru, işareti kaldır" on the card and in the menu of a row, in the whole site (decision 0034 §4c).

vi.setConfig({ testTimeout: 30_000 })
setupDom()
layOutGrids()

const RULES = { short: named('Not çok kısa.') }
const DOUBT = `POST ${under}/records/lift/${liftId(0)}/doubt`
const RIGHT = 'Doğru, işareti kaldır'
const OPEN = 'Onayı kaldır'

let server: LiftServer
/** What has been said of the note of the first lift; and whether this person may. */
let state: { isApproved: boolean; may: boolean }
beforeEach(() => {
  onScreen(WIDE)
  server = liftServer()
  state = { isApproved: false, may: true }
})

const marks = (): object => ({
  [state.isApproved ? 'approved' : 'doubts']: [
    { path: 'note', rule: 'short', ...(state.may ? { mayApprove: true } : {}) },
  ],
})
const withRules = (route: string): Handler =>
  other(server, route, (data) => ({ ...data, doubts: RULES }))
const CAN = { can: { delete: true, assign: true, writable: ['note', 'secret'] } }
const judged = async (isApproved: boolean): Promise<Json> => {
  state = { ...state, isApproved }
  const [lift] = server.lifts
  if (lift !== undefined) lift.version += 1
  const record = await dataOf(server.routes[recordOf('lift', liftId(0))])
  return { ...record, ...marks(), ...CAN }
}
const open = (routes: Readonly<Record<string, Handler>> = {}): Promise<FakeApi> =>
  openCard(server, {
    [VIEW]: withRules(VIEW),
    [ROWS]: other(server, ROWS, (data) => ({
      ...data,
      rows: (data['rows'] as Json[]).map((row, n) => (n === 0 ? { ...row, ...marks() } : row)),
    })),
    [cardOf('lift')]: other(server, cardOf('lift'), (data) => {
      const [tab] = data['tabs'] as { boxes: { fields: Json[] }[] }[]
      const [note] = tab?.boxes[0]?.fields ?? []
      if (note !== undefined) note['write'] = { field: 'note', required: false }
      const secret = tab?.boxes[0]?.fields.find(({ path }) => path === 'secret')
      if (secret !== undefined) secret['write'] = { field: 'secret', required: false }
      return { ...data, doubts: RULES }
    }),
    [recordOf('lift', liftId(0))]: other(server, recordOf('lift', liftId(0)), (data) => ({
      ...data,
      ...marks(),
      ...CAN,
    })),
    [DOUBT]: async (body) => {
      const { approved } = body as { readonly approved: boolean }
      const record = await judged(approved)
      return ok({ operationId: 'op-doubt', warnings: [], record })(undefined)
    },
    [`POST ${under}/operations/op-doubt/revert`]: async () => {
      const record = await judged(!state.isApproved)
      return ok({ operationId: 'op-back', reverted: 1, skipped: [], record })(undefined)
    },
    ...routes,
  })

const act_ = (text: string): HTMLButtonElement | undefined =>
  [...card().querySelectorAll<HTMLButtonElement>('.doubt-act')].find(
    (one) => one.textContent === text,
  )
const pressed = async (text: string): Promise<void> => {
  const found = act_(text)
  if (found === undefined) throw new Error(`there is no ${text}`)
  found.focus()
  await click(found)
  await later()
}
const menu = (): readonly HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
]
const openMenu = async (row = 0): Promise<void> => {
  const at = document.querySelector(`.grid-body [data-row="${String(row)}"] [data-column="1"]`)
  if (at === null) throw new Error('no cell')
  await click(at as HTMLElement)
  await later()
  await click(button('Satır işlemleri'))
  await later()
}
const cell = (): Element | null =>
  document.querySelector('.grid-body [data-row="0"] [data-column="1"]')
const said = (): string => document.querySelector('.undo-said')?.textContent ?? ''
const quiet = (): Promise<void> =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 850)))

describe('on the card', () => {
  it('a yellow value is said to be right: the mark goes here and in the table, whose list is not read again', async () => {
    const api = await open()
    expect(card().querySelector('.mark.is-doubt')).not.toBeNull()
    expect(cell()?.classList.contains('is-doubtful')).toBe(true)
    const lists = asked(api, ROWS)
    await pressed(RIGHT)
    expect(api.calledWith(DOUBT)[0]?.body).toMatchObject({
      ...{ version: 1, rule: 'short', path: 'note', approved: true },
    })
    expect(card().querySelector('.mark.is-doubt')).toBeNull()
    expect(cell()?.classList.contains('is-doubtful')).toBe(false)
    expect(inTable(0)).toContain('not 0')
    expect(asked(api, ROWS)).toBe(lists)
    expect(said()).toContain('A0, Not: “Doğru” dendi.')
  })

  it('the button turns into the other one and keeps the focus; the second of two presses does nothing', async () => {
    const api = await open()
    await pressed(RIGHT)
    expect(document.activeElement).toBe(act_(OPEN))
    expect(act_(OPEN)?.getAttribute('aria-label')).toBe('Onayı kaldır: Not')
    await pressed(OPEN)
    expect(asked(api, DOUBT)).toBe(1)
    await quiet()
    await quiet()
    await pressed(OPEN)
    expect(api.calledWith(DOUBT)[1]?.body).toMatchObject({ approved: false, version: 2 })
    expect(card().querySelector('.mark.is-doubt')).not.toBeNull()
    expect(said()).toContain('A0, Not: onay kaldırıldı.')
  })

  it('whoever may not has no button, neither on a yellow value nor on one that was said to be right', async () => {
    state = { isApproved: false, may: false }
    await open()
    expect(card().querySelector('.mark.is-doubt')).not.toBeNull()
    expect(card().querySelector('.doubt-act')).toBeNull()
    await openMenu()
    expect(menu().map((one) => one.textContent)).not.toContain(`${RIGHT}: Not`)
  })

  it('one that is not doubtful any more loses its button, and the focus goes to the value', async () => {
    await open({ [DOUBT]: fail(409, 'doubt_gone') })
    await pressed(RIGHT)
    expect(card().querySelector('.doubt-act')).toBeNull()
    expect(document.activeElement).toBe(value('note'))
    expect(said()).toContain('bu değer artık kontrol listesinde değil')
  })

  it('goes back with Ctrl+Z', async () => {
    await open()
    await pressed(RIGHT)
    const undo = [...document.querySelectorAll<HTMLButtonElement>('.undo-button')].find((one) =>
      one.textContent.includes('Geri al'),
    )
    if (undo === undefined) throw new Error('nothing to undo')
    await click(undo)
    await later()
    expect(said()).toContain('Geri alındı. A0, Not: onay kaldırıldı.')
    expect(cell()?.classList.contains('is-doubtful')).toBe(true)
  })
})

describe('in the menu of a row', () => {
  it('each yellow cell has its own, by the name of its column; a row without one has none', async () => {
    const api = await open()
    await openMenu(1)
    expect(menu().length).toBeGreaterThan(0)
    expect(menu().map((one) => one.textContent)).not.toContain(`${RIGHT}: Not`)
    await openMenu()
    const right = menu().find((one) => one.textContent === `${RIGHT}: Not`)
    if (right === undefined) throw new Error('it is not in the menu')
    await click(right)
    await later()
    expect(asked(api, DOUBT)).toBe(1)
    expect(cell()?.classList.contains('is-doubtful')).toBe(false)
    expect(act_(OPEN)).toBeDefined()
  })

  it('takes no press while something typed in the row is on its way, and says why', async () => {
    const api = await open({
      [`POST ${under}/records/lift/${liftId(0)}/update`]: () => new Promise(() => undefined),
    })
    const found = value('secret')
    if (found === null) throw new Error('the secret is not written')
    await click(found)
    const input = card().querySelector<HTMLInputElement>('.record-edit [data-editor]')
    if (input === null) throw new Error('no box is open')
    typeInto('yeni')
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    await later()
    expect(act_(RIGHT)?.getAttribute('aria-disabled')).toBe('true')
    await openMenu()
    const right = menu().find((one) => one.textContent.startsWith(`${RIGHT}: Not`))
    expect(right?.getAttribute('aria-disabled')).toBe('true')
    expect(right?.textContent).toContain('Bu satırda kaydedilen bir değişiklik var')
    if (right !== undefined) await click(right)
    expect(asked(api, DOUBT)).toBe(0)
  })
})
