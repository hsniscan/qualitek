import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { layOutGrids } from '../grid/test-support.tsx'
import { typeInto } from '../grid/write/test-table.tsx'
import { click, fail, goBack, ok, setupDom, type FakeApi, type Handler } from '../test/harness.tsx'
import { onScreen, WIDE } from '../test/screen.ts'
import {
  cardAddress,
  cardOf,
  HALL,
  liftId,
  liftServer,
  openLifts,
  recordOf,
  ROWS,
  settle,
  under,
  VIEW,
  type LiftServer,
} from './test-lifts.ts'

// Changing values in the card beside a table, in the whole site (decision 0032, "Parça Y": Y1, Y2, Y4, Y6, Y7).

vi.setConfig({ testTimeout: 30_000 })
const getContainer = setupDom()
layOutGrids()
let server: LiftServer
beforeEach(() => {
  onScreen(WIDE)
  server = liftServer()
})

const card = (): HTMLElement => {
  const found = getContainer().querySelector<HTMLElement>('.record-card')
  if (found === null) throw new Error('no card')
  return found
}
const later = async (): Promise<void> => {
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
  await settle()
}
/** What is pressed to change the value; null: nobody can. */
const value = (path: string): HTMLButtonElement | null =>
  card().querySelector(`button[data-value="${path}"]`)
const opened = async (path: string): Promise<void> => {
  const found = value(path)
  if (found === null) throw new Error(`${path} is not pressed`)
  await click(found)
}
const box = (): HTMLInputElement => {
  const found = card().querySelector<HTMLInputElement>('.record-edit [data-editor]')
  if (found === null) throw new Error('no box is open in the card')
  return found
}
const press = async (key: string, held: KeyboardEventInit = {}): Promise<void> => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...held }),
    )
  })
  await later()
}
const updateOf = (type: string, id: string): string => `POST ${under}/records/${type}/${id}/update`
const inTable = (row: number): string | null | undefined =>
  getContainer().querySelector(`.grid-body [data-row="${String(row)}"] [data-column="1"]`)
    ?.textContent
const asked = (api: FakeApi, route: string): number => api.calledWith(route).length
const step = async (made: () => Promise<void>): Promise<void> => {
  await act(async () => {
    const come = new Promise((resolve) => {
      window.addEventListener('popstate', resolve, { once: true })
    })
    await made()
    await come
  })
  await later()
}
type Json = Record<string, unknown>
const dataOf = async (handler: Handler | undefined, body?: unknown): Promise<Json> => {
  const answer = (await handler?.(body)) as Response
  return ((await answer.json()) as { readonly data: Json }).data
}
/** What an answer says, changed by the test. */
const other =
  (route: string, change: (data: Json) => Json): Handler =>
  async (body) =>
    ok(change(await dataOf(server.routes[route], body)))(undefined)
const NOTE = { field: 'note', required: false }
interface Fields {
  tabs: { boxes: { fields: Json[] }[] }[]
}
/** The card of a lift takes the note and the secret, and tells so of the record. */
const writable = (n = 0): Readonly<Record<string, Handler>> => ({
  [cardOf('lift')]: other(cardOf('lift'), (data) => {
    const fields = (data as unknown as Fields).tabs[0]?.boxes[0]?.fields ?? []
    const [note = {}, , secret = {}] = fields
    note['write'] = NOTE
    secret['write'] = { field: 'secret', required: false }
    return data
  }),
  ...Object.fromEntries(
    [n, 1].map((one) => [
      recordOf('lift', liftId(one)),
      other(recordOf('lift', liftId(one)), (data) => ({
        ...data,
        can: { delete: true, assign: true, writable: ['note', 'secret'] },
      })),
    ]),
  ),
})
const openCard = async (
  routes: Readonly<Record<string, Handler>> = {},
  n = 0,
): Promise<FakeApi> => {
  const api = await openLifts(server, cardAddress('lift', liftId(n)), { ...writable(), ...routes })
  await later()
  await later()
  return api
}

describe('a value of the card is pressed and written', () => {
  it('is a button that says its field, its value and that it can be changed', async () => {
    await openCard()
    expect(value('note')?.getAttribute('aria-label')).toBe('Not: not 0, değiştir')
    expect(value('hall')).toBeNull()
    expect(card().textContent).toContain('Değiştirmek için değere basın')
  })

  it('is none where the record does not take it (Y1)', async () => {
    await openCard({
      [recordOf('lift', liftId(0))]: other(recordOf('lift', liftId(0)), (data) => ({
        ...data,
        can: { delete: true, assign: true, writable: ['secret'] },
      })),
    })
    expect(value('note')).toBeNull()
    expect(value('secret')).not.toBeNull()
  })

  it('writes with Enter, keeps the focus on the value and shows it in the table at once (Y2)', async () => {
    const api = await openCard()
    await opened('note')
    expect(box().value).toBe('not 0')
    const lists = asked(api, ROWS)
    const reads = asked(api, recordOf('lift', liftId(0)))
    typeInto('yeni')
    await press('Enter')
    expect(server.lifts[0]?.note).toBe('yeni')
    expect(asked(api, updateOf('lift', liftId(0)))).toBe(1)
    expect(document.activeElement).toBe(value('note'))
    expect(inTable(0)).toContain('yeni')
    expect(value('note')?.textContent).toContain('yeni')
    // The rows are read again once, where they stand; the card is too.
    expect(asked(api, ROWS)).toBe(lists + 1)
    expect(asked(api, recordOf('lift', liftId(0)))).toBe(reads + 1)
  })

  it('never shows the old value in the table while the list is on its way (Y2)', async () => {
    let isHeld = false
    let open = (): void => undefined
    const wait = new Promise<void>((resolve) => {
      open = resolve
    })
    await openCard({
      [ROWS]: async (body) => {
        const answer = (await server.routes[ROWS]?.(body)) as Response
        if (isHeld) await wait
        return answer
      },
    })
    isHeld = true
    await opened('note')
    typeInto('yeni')
    await press('Enter')
    expect(inTable(0)).toContain('yeni')
    open()
    await later()
    expect(inTable(0)).toContain('yeni')
  })

  it('tells the table what somebody else has written over it since, once the card has read it', async () => {
    await openCard()
    await opened('note')
    typeInto('yeni')
    await press('Enter')
    Object.assign(server.lifts[0] ?? {}, { note: 'başkasının', version: 3 })
    const [, down] = card().querySelectorAll<HTMLElement>('.record-act')
    await click(down as HTMLElement)
    await later()
    expect(inTable(0)).toContain('yeni')
    await click(card().querySelector('.record-act') as HTMLElement)
    await later()
    expect(value('note')?.textContent).toContain('başkasının')
    expect(inTable(0)).toContain('başkasının')
  })

  it('goes on with Tab, stays at the last one, and Escape leaves the card open', async () => {
    const api = await openCard()
    await opened('note')
    typeInto('ilk')
    await press('Tab')
    expect(server.lifts[0]?.note).toBe('ilk')
    expect(box().value).toBe('gizli 0')
    typeInto('yarım')
    await press('Escape')
    expect(document.activeElement).toBe(value('secret'))
    expect(asked(api, updateOf('lift', liftId(0)))).toBe(1)
    await opened('secret')
    await press('Tab')
    expect(document.activeElement).toBe(value('secret'))
    await opened('secret')
    await press('Tab', { shiftKey: true })
    expect(box().value).toBe('ilk')
  })

  it('writes when something else is pressed', async () => {
    await openCard()
    await opened('note')
    typeInto('yeni')
    act(() => {
      box().blur()
    })
    await later()
    expect(server.lifts[0]?.note).toBe('yeni')
  })

  it('is undone with the focus in the card', async () => {
    const undone = `POST ${under}/operations/op-w0/revert`
    const api = await openCard({
      [undone]: () => {
        Object.assign(server.lifts[0] ?? {}, { note: 'not 0', version: 3 })
        return dataOf(server.routes[updateOf('lift', liftId(0))], { changes: {} }).then((data) =>
          ok({ ...data, operationId: 'op-u', reverted: 1, skipped: [] })(undefined),
        )
      },
    })
    await opened('note')
    typeInto('yeni')
    await press('Enter')
    const lists = asked(api, ROWS)
    await press('z', { ctrlKey: true })
    expect(asked(api, undone)).toBe(1)
    expect(value('note')?.textContent).toContain('not 0')
    expect(asked(api, ROWS)).toBe(lists + 1)
  })
})

describe('a box belongs to the record it was opened on (Y4, Y6)', () => {
  it('is written there when the card goes on to another record', async () => {
    const api = await openCard({}, 1)
    // Another row, and back with the browser while the box is open.
    await click(card().querySelector('a.record-link') as HTMLElement)
    await later()
    expect(card().querySelector('h2')?.textContent).toBe('H1')
    await step(goBack)
    await opened('note')
    typeInto('birinin')
    await step(async () => {
      await act(async () => {
        window.history.forward()
        await Promise.resolve()
      })
    })
    expect(card().querySelector('h2')?.textContent).toBe('H1')
    expect(server.lifts[1]?.note).toBe('birinin')
    expect(asked(api, updateOf('hall', HALL))).toBe(0)
  })

  it('is written when the card goes on to the next row, not into that one', async () => {
    await openCard()
    await opened('note')
    typeInto('sıfırın')
    // By the program: the box is told nothing.
    await click(card().querySelectorAll<HTMLElement>('.record-act')[1] as HTMLElement)
    await later()
    expect(server.lifts[0]?.note).toBe('sıfırın')
    expect(server.lifts[1]?.note).toBe('not 1')
  })

  it.each([
    [
      'another tab is opened',
      () => [...card().querySelectorAll<HTMLElement>('[role="tab"]')].at(-1),
    ],
    ['the card is closed', () => card().querySelector<HTMLElement>('[aria-label="Kartı kapat"]')],
  ])('is written when %s', async (_name, button) => {
    await openCard()
    await opened('note')
    typeInto('kalan')
    await click(button() as HTMLElement)
    await later()
    expect(server.lifts[0]?.note).toBe('kalan')
  })

  it('stays with its text while the record is read again, also when that fails', async () => {
    let isFailing = false
    const route = recordOf('lift', liftId(0))
    const good = writable()[route]
    await openCard({
      [route]: (body) => (isFailing ? fail(500, 'internal_error')(body) : good?.(body)) as Response,
    })
    isFailing = true
    await opened('note')
    typeInto('yeni')
    await press('Tab')
    typeInto('yarım')
    await later()
    expect(card().textContent).toContain('Yenilenemedi')
    expect(box().value).toBe('yarım')
    expect(value('note')?.textContent).toContain('yeni')
    isFailing = false
    await click(card().querySelector('.record-stale button') as HTMLElement)
    await later()
    expect(card().textContent).not.toContain('Yenilenemedi')
    expect(box().value).toBe('yarım')
    act(() => {
      box().blur()
    })
    await later()
    expect(server.lifts[0]?.secret).toBe('yarım')
  })
})

describe('a value whose condition changes (Y7)', () => {
  it('goes after the write, and never with an open box', async () => {
    let unmet: string[] = []
    const route = recordOf('lift', liftId(0))
    const good = writable()[route]
    await openCard({
      [route]: async (body) => ok({ ...(await dataOf(good, body)), unmet })(undefined),
    })
    unmet = ['secret']
    await opened('note')
    typeInto('yeni')
    await press('Tab')
    expect(box().value).toBe('gizli 0')
    await press('Escape')
    expect(value('secret')).toBeNull()
    expect(card().textContent).not.toContain('gizli 0')
  })
})

describe('before a table nobody writes in', () => {
  const readOnly = {
    [VIEW]: other(VIEW, (data) => ({
      ...{ ...data, edit: 'none', bin: undefined },
      columns: (data['columns'] as Json[]).map((one) => ({ ...one, write: undefined })),
    })),
  }

  it('is written with the queue of the table, whose cells stay closed', async () => {
    await openCard(readOnly)
    await opened('note')
    typeInto('yeni')
    await press('Enter')
    expect(server.lifts[0]?.note).toBe('yeni')
    expect(inTable(0)).toContain('yeni')
    const cell = getContainer().querySelector<HTMLElement>(
      '.grid-body [data-row="0"] [data-column="1"]',
    )
    await click(cell as HTMLElement)
    await press('Enter')
    expect(getContainer().querySelector('.grid-body [data-editor]')).toBeNull()
  })

  it('says under the table what was not saved', async () => {
    await openCard({
      ...readOnly,
      [updateOf('lift', liftId(0))]: fail(403, 'forbidden'),
    })
    await opened('note')
    typeInto('yeni')
    await press('Enter')
    expect(getContainer().querySelector('.grid-status')?.textContent).toMatch(/kaydedilmedi/i)
  })
})
