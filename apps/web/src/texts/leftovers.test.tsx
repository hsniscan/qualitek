import { act, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import { filterOf, isNarrowed, NO_QUERY } from '../grid/filters/query.ts'
import {
  COUNT,
  liftServer,
  openLifts,
  ROWS,
  settle as drawn,
  under,
  VIEW,
} from '../modules/test-lifts.ts'
import { keptState, readKept } from '../modules/kept-query.ts'
import { installDialogDouble } from '../test/dialog-double.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { button, click, ok, setupDom, type FakeApi } from '../test/harness.tsx'
import { usableLeft } from './left-filter.ts'
import { translator } from '../messages.ts'
import { LeftPanel } from './LeftPanel.tsx'
import { queryOf, sumOf, type Leftovers } from './leftovers.ts'
import { useLeftovers } from './use-leftovers.ts'

// "Yüklemeden kalanlar" (decision 0034 §9; X42), over a table of lifts, of which the program has never heard.

setupDom()
layOutGrids()
installDialogDouble()
afterEach(() => {
  vi.restoreAllMocks()
})

const TEXTS = `GET ${under}/records/lift/texts`
const group = (kind: 'undefined' | 'unfit', path: string, text: string, count: number): object => ({
  ...{ kind, path, text, count },
  party: { id: 'p1', name: 'Kuzey' },
})
/** It is asked only after everything else of the table. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1) {
    await drawn()
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)))
  }
}
async function open(groups: readonly object[], doubtful: number): Promise<FakeApi> {
  const server = liftServer()
  const [count, view] = [server.routes[COUNT], server.routes[VIEW]]
  const api = await openLifts(server, undefined, {
    [VIEW]: async (body) => {
      const said = (await (await view?.(body))?.json()) as { readonly data: object }
      return ok({ ...said.data, texts: true, doubts: { late: {} } })(body)
    },
    [TEXTS]: ok({ groups, more: false, stamp: server.stamp }),
    [COUNT]: (body) =>
      JSON.stringify(body).includes('has_doubt')
        ? ok({ count: doubtful, stamp: server.stamp })(body)
        : (count?.(body) ?? new Response(null, { status: 500 })),
  })
  await settle()
  return api
}
const strip = (): string => document.querySelector('.standing.is-warning')?.textContent ?? ''
const panel = (): string => document.querySelector('.texts-dialog')?.textContent ?? ''
const lastFilter = (api: FakeApi): unknown =>
  (api.calledWith(ROWS).at(-1)?.body as { readonly filter?: unknown }).filter

it('has no strip where nothing is left', async () => {
  await open([], 0)
  expect(strip()).toBe('')
})

it('says over the table what is left, lists it, and shows the records of a line', async () => {
  const api = await open(
    [group('unfit', 'note', 'iskele yok', 6), group('undefined', 'x', 'K', 3)],
    4,
  )
  expect(strip()).toContain('3 tanımsız hücre, 6 sütununa uymayan hücre, kontrol edilecek 4 kayıt')
  await click(button('Listeyi aç'))
  await settle()
  for (const text of ['Tanımsız (3 hücre)', 'Sütununa uymayan (6 hücre)', 'iskele yok', 'Kuzey'])
    expect(panel()).toContain(text)
  expect(panel()).toContain('Kontrol edin (4 kayıt)')
  // Only what is red stays out of the rates.
  const sections = [...document.querySelectorAll('.texts-dialog section')]
  expect(sections.map((one) => one.textContent.includes('sayımlara girmez'))).toEqual([
    ...[true, true, false],
  ])
  const shows = [...document.querySelectorAll<HTMLButtonElement>('.texts-table button')]
  // Of the column the table has; the other one is asked about as a whole.
  await click(shows[1] as HTMLButtonElement)
  await settle()
  expect(panel()).toBe('')
  expect(lastFilter(api)).toEqual({ has_text: 'note' })
  await click(button('Bütün kayıtları göster'))
  await settle()
  expect(lastFilter(api)).toBeUndefined()
})

it('shows the doubtful records', async () => {
  const api = await open([], 2)
  await click(button('Listeyi aç'))
  await settle()
  const show = [...document.querySelectorAll<HTMLButtonElement>('.texts-dialog button')].find(
    (one) => one.getAttribute('aria-label') === 'Kontrol edilecek kayıtları göster',
  )
  await act(async () => {
    show?.click()
    await Promise.resolve()
  })
  await settle()
  expect(lastFilter(api)).toEqual({ has_doubt: true })
  expect(strip()).toContain('Tabloda yalnız kontrol edilecek kayıtlar var.')
})

it('says that it could not be read, and reads it once more when that is asked', async () => {
  const view = { columns: [], filters: [] } as never
  const found = { groups: [group('unfit', 'note', 'iskele yok', 6)], more: false, doubtful: 0 }
  const read = vi.fn<() => Promise<Leftovers | null>>().mockResolvedValue(null)
  function Opened(): ReactElement {
    const { left, hasFailed, readAgain } = useLeftovers(read, 0, undefined)
    const nothing = (): void => undefined
    return (
      <LeftPanel
        {...{ t: translator('tr'), locale: 'tr', view, left, hasFailed, onRetry: readAgain }}
        binding={{ of: () => null, hasFailed: false }}
        {...{ onShow: nothing, onShowDoubtful: nothing, onClose: nothing }}
      />
    )
  }
  const place = document.createElement('div')
  document.body.append(place)
  const root = createRoot(place)
  act(() => {
    root.render(<Opened />)
  })
  await settle()
  expect(panel()).toContain('Liste okunamadı.')
  expect(panel()).not.toContain('Liste okunuyor')
  read.mockResolvedValue(found as never)
  const again = [...place.querySelectorAll('button')].find(
    ({ textContent }) => textContent === 'Yeniden dene',
  )
  await click(again as HTMLButtonElement)
  await settle()
  expect(panel()).not.toContain('Liste okunamadı.')
  expect(panel()).toContain('iskele yok')
  expect(document.activeElement?.textContent).toBe('Yüklemeden kalanlar')
  act(() => {
    root.unmount()
  })
  place.remove()
})

it('shows those of the company of the line alone, where the table can be asked for it', () => {
  const owner = { path: 'firm', type: 'party', name: {}, label: {} }
  const view = { columns: [owner, { ...owner, path: 'note', type: 'text' }], filters: ['firm'] }
  const line = { path: 'note', party: { id: 'p1', name: 'Kuzey' } }
  const asked = (
    filters: readonly string[],
    party: typeof line.party | null = line.party,
  ): unknown => queryOf({ ...view, filters } as never, { ...line, party }, null).filters
  expect(asked(['firm'])).toEqual({ firm: { kind: 'list', ids: ['p1'], empty: false } })
  expect(asked([])).toEqual({})
  expect(asked(['firm'], null)).toEqual({})
})

it('is a part of the question that is kept with the page', () => {
  const left = { kind: 'text', path: 'keepers[1]' } as const
  expect(filterOf([], { filters: {}, left })).toEqual({ has_text: 'keepers[1]' })
  expect(isNarrowed({ ...NO_QUERY, left })).toBe(true)
  const owner = { person: 'me', view: 'v' }
  const kept = { search: '', filters: {}, row: 0, left: 0 }
  const state = keptState(owner, { ...kept, leftOver: left })
  expect(readKept(state, owner).kept.leftOver).toEqual(left)
  expect(readKept(keptState(owner, kept), owner).kept).toEqual(kept)
  expect(usableLeft(left, [{ path: 'keepers[0]' }])).toEqual(left)
  expect(usableLeft(left, [{ path: 'note' }])).toEqual({ kind: 'text', path: null })
  expect(sumOf({ groups: [], more: false, doubtful: null })).toBeNull()
})

it('offers to link a text of one number, and says what to do with one of several (8-7d)', () => {
  const list = { path: 'papers', type: 'link', name: {}, label: {} }
  const write = { field: 'papers', required: false, link: true, many: true }
  const view = { columns: [{ ...list, write }], filters: [] } as never
  const groups = [
    group('undefined', 'papers', 'P-1/2026', 1),
    group('undefined', 'papers', 'P-1, P-9', 2),
  ]
  const nothing = (): void => undefined
  const place = document.createElement('div')
  document.body.append(place)
  const root = createRoot(place)
  act(() => {
    root.render(
      <LeftPanel
        {...{ t: translator('tr'), locale: 'tr', view, hasFailed: false, onRetry: nothing }}
        left={{ groups, more: false, doubtful: 0 } as never}
        binding={{ of: () => nothing, hasFailed: false }}
        {...{ onShow: nothing, onShowDoubtful: nothing, onClose: nothing }}
      />,
    )
  })
  const [, one, several] = [...document.querySelectorAll('.texts-table tr')]
  expect(one?.textContent).toContain('Bağla')
  expect(one?.textContent).not.toContain('birden çok numara')
  expect(several?.textContent).toContain('Hücrede birden çok numara var; tabloda açıp tamamlayın')
  expect(several?.textContent).not.toContain('Bağla')
  act(() => {
    root.unmount()
  })
  place.remove()
})
