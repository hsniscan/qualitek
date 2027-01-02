import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Proposal } from '../api/proposals-schema.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { typeInto } from '../grid/write/test-table.tsx'
import { waits } from '../proposals/test-proposals.ts'
import { click, ok, setupDom, type FakeApi, type Handler } from '../test/harness.tsx'
import { onScreen, WIDE } from '../test/screen.ts'
import {
  asked,
  card,
  inTable,
  later,
  opened,
  openCard,
  other,
  press,
  updateOf,
  type Json,
} from './test-card-writes.ts'
import {
  liftId,
  liftServer,
  openLifts,
  ROWS,
  TABLE,
  under,
  VIEW,
  type LiftServer,
} from './test-lifts.ts'

// Values that wait for the yes of the main company, in the whole site (decision 0034 §7): how the table and the card come
// to know of them, and what it costs.

vi.setConfig({ testTimeout: 30_000 })
setupDom()
layOutGrids()
const COUNTS = `GET ${under}/records/lift/proposals/count`
const LIST = `POST ${under}/records/lift/proposals/list`
const WITHDRAW = `POST ${under}/records/lift/proposals/withdraw`

let server: LiftServer
let open: Proposal[]
beforeEach(() => {
  onScreen(WIDE)
  server = liftServer()
  open = []
})
const said = (data: object): Response | Promise<Response> => ok(data)(undefined)
const stood = (n: number): Partial<Proposal> => ({ before: `not ${String(n)}` })
const mine = (id: string, n: number, more: Partial<Proposal> = {}): Proposal =>
  waits(id, liftId(n), {
    canDecide: false,
    canWithdraw: true,
    value: 'öneri',
    ...stood(n),
    ...more,
  })
/** On which nobody writes a note over another without the yes of somebody. */
const routes = (): Readonly<Record<string, Handler>> => ({
  [VIEW]: other(server, VIEW, (data) => ({
    ...data,
    columns: (data['columns'] as Json[]).map((one) =>
      one['path'] === 'note' ? { ...one, write: { field: 'note', required: false } } : one,
    ),
  })),
  [COUNTS]: () => {
    const toDecide = open.filter(({ canDecide }) => canDecide).length
    return said({
      toDecide: { values: toDecide, records: toDecide },
      own: { open: open.length - toDecide, accepted: 0, rejected: 0, withdrawn: 0 },
      stamp: server.stamp,
    })
  },
  [LIST]: (body) => {
    const { recordIds = [] } = body as { readonly recordIds?: readonly string[] }
    const proposals = open.filter(({ recordId }) => recordIds.includes(recordId))
    const named = { fields: {}, lists: {} }
    return said({ proposals, ...named, hasMore: false, stamp: server.stamp })
  },
  [WITHDRAW]: (body) => {
    const { ids } = body as { readonly ids: readonly string[] }
    open = open.filter(({ id }) => !ids.includes(id))
    return said({ withdrawn: ids, skipped: [] })
  },
  [updateOf('lift', liftId(0))]: (body) => {
    const { changes } = body as { readonly changes: { readonly note: string } }
    open = [mine('new', 0, { value: changes.note })]
    const { version = 1, note = null } = server.lifts[0] ?? {}
    return said({
      ...{ operationId: null, warnings: [] },
      record: {
        ...{ id: liftId(0), version, key: 'A0', closed: [] },
        values: { lift_no: 'A0', note },
      },
      proposed: [{ id: 'new', recordId: liftId(0), path: 'note', isNew: true }],
    })
  },
})
const lists = (api: FakeApi): readonly unknown[] => api.calledWith(LIST).map(({ body }) => body)
const button = (name: string, within: ParentNode = document): HTMLElement => {
  const found = [...within.querySelectorAll<HTMLElement>('button')].find(
    (one) => one.textContent === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}

describe('a table in which values wait', () => {
  it('asks once for the page it shows, and marks them', async () => {
    open = [mine('one', 1)]
    const api = await openLifts(server, TABLE, routes())
    await later()
    expect(lists(api)).toEqual([{ recordIds: [0, 1, 2, 3, 4].map(liftId), status: 'open' }])
    expect(inTable(1)).toBe('not 1 (Onay bekliyor: öneri)')
    expect(inTable(0)).toBe('not 0')
  })

  it('asks nothing more where nothing waits', async () => {
    const api = await openLifts(server, TABLE, routes())
    await later()
    expect(asked(api, COUNTS)).toBe(1)
    expect(lists(api)).toEqual([])
  })

  it('leads whoever decides from the cell to the list', async () => {
    open = [waits('one', liftId(1))]
    await openLifts(server, TABLE, routes())
    await later()
    const cell = document.querySelector<HTMLElement>('.grid-body [data-row="1"] [data-column="1"]')
    if (cell === null) throw new Error('no cell')
    await click(cell)
    const tip = document.querySelector<HTMLElement>('.cell-tip')
    if (tip === null) throw new Error('nothing is said')
    await click(button('Listeyi aç', tip))
    await later()
    expect(document.querySelector('dialog.proposals-dialog')).not.toBeNull()
  })
})

describe('the card', () => {
  const note = (): string => card().querySelector('.waits-note')?.textContent ?? ''

  it('says what waits at the value, takes it back, and the number over the table goes too', async () => {
    open = [mine('one', 0)]
    const api = await openCard(server, routes())
    await later()
    expect(note()).toBe('Onay bekliyor: öneriAna firma onaylayınca yazılır.Önerimi geri çek')
    expect(lists(api)).toHaveLength(1)
    await click(button('Önerimi geri çek', card()))
    await later()
    expect(note()).toBe('')
    expect(inTable(0)).toBe('not 0')
    expect(document.activeElement?.getAttribute('data-value')).toBe('note')
    expect(document.body.textContent).not.toContain('Önerilerim (1)')
  })

  it('sends what is typed over a value to be approved, and leaves the value', async () => {
    const api = await openCard(server, routes())
    await later()
    await opened('note')
    typeInto('yeni')
    await press('Enter')
    await later()
    expect(api.calledWith(updateOf('lift', liftId(0)))[0]?.body).toMatchObject({
      ...{ proposes: true, changes: { note: 'yeni' } },
    })
    expect(inTable(0)).toBe('not 0 (Onay bekliyor: yeni)')
    expect(note()).toContain('Onay bekliyor: yeni')
    expect(button('Önerilerim (1)')).toBeDefined()
  })

  it('of a record that is in no page that was read asks for itself', async () => {
    open = [mine('one', 0)]
    const api = await openCard(server, {
      ...routes(),
      [ROWS]: other(server, ROWS, (data) => ({
        ...data,
        rows: (data['rows'] as Json[]).filter(({ id }) => id !== liftId(0)),
      })),
    })
    await later()
    expect(lists(api)).toHaveLength(2)
    expect(lists(api)).toContainEqual({ recordIds: [liftId(0)], status: 'open' })
    expect(note()).toContain('Onay bekliyor: öneri')
  })
})
