import { act } from 'react'
import { click, ok, type FakeApi, type Handler } from '../test/harness.tsx'
import {
  cardAddress,
  cardOf,
  liftId,
  openLifts,
  recordOf,
  settle,
  under,
  type LiftServer,
} from './test-lifts.ts'

// The card of a lift somebody writes in, for the tests of the whole site.

export const card = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>('.record-card')
  if (found === null) throw new Error('no card')
  return found
}
export const later = async (): Promise<void> => {
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
  await settle()
}
/** What is pressed to change the value; null: nobody can. */
export const value = (path: string): HTMLButtonElement | null =>
  card().querySelector(`button[data-value="${path}"]`)
export const opened = async (path: string): Promise<void> => {
  const found = value(path)
  if (found === null) throw new Error(`${path} is not pressed`)
  await click(found)
}
export const box = (): HTMLInputElement => {
  const found = card().querySelector<HTMLInputElement>('.record-edit [data-editor]')
  if (found === null) throw new Error('no box is open in the card')
  return found
}
export const press = async (key: string, held: KeyboardEventInit = {}): Promise<void> => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...held }),
    )
  })
  await later()
}
export const updateOf = (type: string, id: string): string =>
  `POST ${under}/records/${type}/${id}/update`
export const inTable = (row: number): string | null | undefined =>
  document.querySelector(`.grid-body [data-row="${String(row)}"] [data-column="1"]`)?.textContent
export const asked = (api: FakeApi, route: string): number => api.calledWith(route).length
export const step = async (made: () => Promise<void>): Promise<void> => {
  await act(async () => {
    const come = new Promise((resolve) => {
      window.addEventListener('popstate', resolve, { once: true })
    })
    await made()
    await come
  })
  await later()
}
export type Json = Record<string, unknown>
export const dataOf = async (handler: Handler | undefined, body?: unknown): Promise<Json> => {
  const answer = (await handler?.(body)) as Response
  return ((await answer.json()) as { readonly data: Json }).data
}
/** What an answer says, changed by the test. */
export const other =
  (server: LiftServer, route: string, change: (data: Json) => Json): Handler =>
  async (body) =>
    ok(change(await dataOf(server.routes[route], body)))(undefined)
export const NOTE = { field: 'note', required: false }
export interface Fields {
  tabs: { boxes: { fields: Json[] }[] }[]
}
/** The card of a lift takes the note and the secret, and tells so of the record. */
export const writable = (server: LiftServer, n = 0): Readonly<Record<string, Handler>> => ({
  [cardOf('lift')]: other(server, cardOf('lift'), (data) => {
    const fields = (data as unknown as Fields).tabs[0]?.boxes[0]?.fields ?? []
    const [note = {}, , secret = {}] = fields
    note['write'] = NOTE
    secret['write'] = { field: 'secret', required: false }
    return data
  }),
  ...Object.fromEntries(
    [n, 1].map((one) => [
      recordOf('lift', liftId(one)),
      other(server, recordOf('lift', liftId(one)), (data) => ({
        ...data,
        can: { delete: true, assign: true, writable: ['note', 'secret'] },
      })),
    ]),
  ),
})
export const openCard = async (
  server: LiftServer,
  routes: Readonly<Record<string, Handler>> = {},
  n = 0,
): Promise<FakeApi> => {
  const api = await openLifts(server, cardAddress('lift', liftId(n)), {
    ...writable(server),
    ...routes,
  })
  await later()
  await later()
  return api
}
