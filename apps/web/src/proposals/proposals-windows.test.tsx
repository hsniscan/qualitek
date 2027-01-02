import { act } from 'react'
import { expect, it, vi } from 'vitest'
import type { Proposal } from '../api/proposals-schema.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import {
  cardAddress,
  historyOf,
  liftId,
  liftServer,
  openLifts,
  ROWS,
  settle as drawn,
  under,
  VIEW,
} from '../modules/test-lifts.ts'
import { installDialogDouble } from '../test/dialog-double.ts'
import { named } from '../test/fixtures.ts'
import {
  button,
  choose,
  click,
  fail,
  networkDown,
  ok,
  select,
  setupDom,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { HOLD_MS } from '../ui/hold.ts'
import { groupOf, SOUTH, waits } from './test-proposals.ts'

// The strip, the list of whoever decides and "Önerilerim" (decision 0034 §7; decisions 232 to 238), over a table of lifts,
// of which the program has never heard.

vi.setConfig({ testTimeout: 30_000 })
setupDom()
layOutGrids()
installDialogDouble()

const at = `${under}/records/lift/proposals`
const [COUNT, GROUPS, LIST] = [`GET ${at}/count`, `GET ${at}/groups`, `POST ${at}/list`]
const [ACCEPT, REJECT] = [`POST ${at}/accept`, `POST ${at}/reject`]
const WITHDRAW = `POST ${at}/withdraw`
const REVERT = `POST ${under}/operations/op-9/revert`

const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1) {
    await drawn()
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)))
  }
}
/** Until nobody is kept from pressing. */
const held = async (): Promise<void> => {
  await act(() => new Promise((resolve) => setTimeout(resolve, HOLD_MS + 20)))
}
interface World {
  /** What waits for the yes of this person, by company and file. */
  readonly groups?: Readonly<Record<string, readonly Proposal[]>>
  readonly own?: readonly Proposal[]
  readonly routes?: Readonly<Record<string, Handler>>
  readonly path?: string
}
type Asked = Readonly<Partial<Record<'side' | 'like' | 'status' | 'path', string>>> & {
  readonly recordIds?: readonly string[]
}
async function open({ groups = {}, own = [], routes = {}, path }: World): Promise<FakeApi> {
  const server = liftServer()
  const said = (data: object): Handler => ok({ ...data, stamp: server.stamp })
  const all = Object.values(groups).flat()
  const ownOf = (status: string): number => own.filter((one) => one.status === status).length
  const view = server.routes[VIEW]
  const api = await openLifts(server, path, {
    [VIEW]: async (body) => {
      const { data } = (await (await view?.(body))?.json()) as { readonly data: object }
      return ok({ ...data, create: { label: named('Asansör'), carry: [], preset: [] } })(body)
    },
    [COUNT]: said({
      toDecide: { values: all.length, records: new Set(all.map((one) => one.recordId)).size },
      own: {
        ...{ open: ownOf('open'), accepted: ownOf('accepted') },
        ...{ rejected: ownOf('rejected'), withdrawn: ownOf('withdrawn') },
      },
    }),
    [GROUPS]: said({
      groups: Object.entries(groups).map(([like, rows]) => groupOf(like, rows)),
    }),
    [LIST]: (body) => {
      const { side, like, status, path, recordIds } = body as Asked
      const from = side === 'own' ? own : like === undefined ? all : (groups[like] ?? [])
      const proposals = from.filter(
        (one) =>
          one.status === status &&
          (path === undefined || one.path === path) &&
          (recordIds?.includes(one.recordId) ?? true),
      )
      return said({ proposals, hasMore: false })(body)
    },
    [REVERT]: ok({ operationId: 'op-10', reverted: 2, skipped: [] }),
    ...routes,
  })
  await settle()
  return api
}
const strip = (): string => document.querySelector('.standing')?.textContent ?? ''
const dialog = (): string => document.querySelector('.proposals-dialog')?.textContent ?? ''
const openList = async (): Promise<void> => {
  await click(button('Onay bekleyen sonuçlar: listeyi aç'))
  await settle()
  await held()
}
const boxes = (): HTMLInputElement[] => [
  ...document.querySelectorAll<HTMLInputElement>('.proposals-dialog input[type=checkbox]'),
]
const boxOf = (text: string): HTMLInputElement =>
  boxes().find((one) =>
    `${one.ariaLabel ?? ''} ${one.closest('label')?.textContent ?? ''}`.includes(text),
  ) as HTMLInputElement
const ticked = (): readonly boolean[] => boxes().map(({ checked }) => checked)
const inWindow = (name: string): HTMLButtonElement =>
  [...document.querySelectorAll<HTMLButtonElement>('.proposals-dialog button')].find(
    ({ textContent }) => textContent === name,
  ) as HTMLButtonElement
const sent = (api: FakeApi, key: string): readonly unknown[] =>
  api.calledWith(key).map(({ body }) => body)

const TWO = {
  a: [
    waits('a1', 'w1'),
    waits('a2', 'w1', { path: 'lift_no', value: 'A9', before: 'A1' }),
    waits('a3', 'w2', { value: 'REJ', before: 'ACC', now: 'REP', isChanged: true }),
  ],
  b: [waits('b1', 'w3', { party: SOUTH, upload: null, value: 'son' })],
}

it('has no strip and no button where nothing waits and nothing was asked for', async () => {
  const api = await open({})
  expect(api.calledWith(COUNT)).toHaveLength(1)
  expect(strip()).toBe('')
  expect(document.body.textContent).not.toContain('Önerilerim')
})

it('asks how much waits only after the rows and the number of the table', async () => {
  const api = await open({ groups: TWO })
  const keys = api.calls.map(({ key }) => key)
  expect(keys.indexOf(COUNT)).toBeGreaterThan(keys.indexOf(ROWS))
  expect(keys.indexOf(COUNT)).toBeGreaterThan(keys.indexOf(`POST ${under}/records/lift/count`))
  expect(strip()).toContain('Onay bekleyen sonuçlar: 4 değer, 3 Asansör.')
})

it('lists what waits by company and file, with nothing chosen', async () => {
  await open({ groups: TWO })
  await openList()
  for (const text of [
    'Onay bekleyen sonuçlar (4)',
    'Kuzey Montaj, ornek.xlsx, 2 Ocak 2027',
    'Güney Boru, tabloda yazıldı, 2 Ocak 2027',
    'Değer değişti: şimdi REP. Onaylanamaz',
    'Öneren: Ada Örnek',
  ])
    expect(dialog()).toContain(text)
  expect(ticked().some(Boolean)).toBe(false)
  expect(button('Onayla').getAttribute('aria-disabled')).toBe('true')
  expect(button('Reddet').getAttribute('aria-disabled')).toBe('true')
})

it('a record chooses its values, each can be left out, and only those are accepted, and undone', async () => {
  const api = await open({
    groups: TWO,
    routes: {
      [ACCEPT]: ok({ operationId: 'op-9', written: ['a1', 'b1'], already: [], skipped: [] }),
    },
  })
  await openList()
  await click(boxOf('Hepsini seç (3)'))
  expect(dialog()).toContain('Seçilen: 3 değer, 2 Asansör.')
  await click(boxOf('W1, hepsini seç'))
  expect(dialog()).toContain('Seçilen: 1 değer, 1 Asansör.')
  await click(boxOf('W1, hepsini seç'))
  await click(boxOf('Asansör no'))
  expect(boxOf('W1, hepsini seç').indeterminate).toBe(true)
  const rows = api.calledWith(ROWS).length
  await click(button('2 değeri onayla'))
  await settle()
  expect(sent(api, ACCEPT)).toEqual([
    {
      requestId: expect.any(String) as string,
      person: expect.any(String) as string,
      ids: ['a1', 'b1'],
    },
  ])
  expect(dialog()).toContain('Onay bitti')
  expect(dialog()).toContain('2 değer yazıldı.')
  // The rows are read again where they stand, and how much still waits.
  expect(api.calledWith(ROWS).length).toBeGreaterThan(rows)
  expect(api.calledWith(COUNT)).toHaveLength(2)
  // A press that was meant for the button before is not taken.
  await click(inWindow('Geri al'))
  expect(api.calledWith(REVERT)).toHaveLength(0)
  await held()
  await click(inWindow('Geri al'))
  await settle()
  expect(api.calledWith(REVERT)).toHaveLength(1)
  expect(dialog()).toContain('2 Asansör eski değerine döndü.')
})

it('says of what was not written why, and goes back to a list that is read anew', async () => {
  const skipped = [{ id: 'b1', code: 'value_changed', fields: [] }]
  const api = await open({
    groups: TWO,
    routes: { [ACCEPT]: ok({ operationId: 'op-9', written: ['a1', 'a2'], already: [], skipped }) },
  })
  await openList()
  await click(boxOf('Hepsini seç'))
  await click(button('3 değeri onayla'))
  await settle()
  expect(dialog()).toContain('1 değer yazılmadı: programdaki değer değişmiş (1).')
  await held()
  await click(button('Listeye dön'))
  await settle()
  expect(api.calledWith(GROUPS)).toHaveLength(2)
  expect(ticked().some(Boolean)).toBe(false)
})

it('leaves out of the yes what is chosen only to be rejected', async () => {
  const api = await open({
    groups: TWO,
    routes: { [ACCEPT]: ok({ operationId: 'op-9', written: ['b1'], already: [], skipped: [] }) },
  })
  await openList()
  await click(boxOf('REJ'))
  await click(boxOf('W3, hepsini seç'))
  await click(button('1 değeri onayla'))
  await settle()
  expect(sent(api, ACCEPT)).toMatchObject([{ ids: ['b1'] }])
})

it('asks a yes without an answer again with the same id', async () => {
  const answers: Handler[] = [
    networkDown,
    ok({ operationId: 'op-9', written: ['b1'], already: [], skipped: [] }),
  ]
  const api = await open({
    groups: TWO,
    routes: { [ACCEPT]: (body) => (answers.shift() ?? fail(500, 'internal_error'))(body) },
  })
  await openList()
  await click(boxOf('W3, hepsini seç'))
  await click(button('1 değeri onayla'))
  await act(() => new Promise((resolve) => setTimeout(resolve, 700)))
  await settle()
  const [first, second, ...others] = sent(api, ACCEPT)
  expect(others).toEqual([])
  expect(second).toEqual(first)
  expect(dialog()).toContain('1 değer yazıldı.')
})

it('of two companies that ask for the same place neither is chosen by a box, and the person has one', async () => {
  const groups = {
    a: [waits('a1', 'w1', { value: 'REJ' })],
    b: [waits('b1', 'w1', { party: SOUTH, value: 'REP' }), waits('b2', 'w2', { party: SOUTH })],
  }
  await open({ groups })
  await openList()
  expect(dialog()).toContain('Aynı yere başka bir öneri de var: REP (Güney Boru). Birini seçin.')
  await click(boxOf('Hepsini seç (1)'))
  expect(dialog()).toContain('Seçilen: 1 değer')
  await click(boxOf('REJ'))
  await click(boxOf('REP'))
  expect([boxOf('REJ').checked, boxOf('REP').checked]).toEqual([false, true])
  expect(dialog()).toContain('Seçilen: 2 değer')
})

it('warns of what else has changed and of a record that is another company’s, and lets both be accepted', async () => {
  await open({
    groups: { a: [waits('a1', 'w1', { isOvertaken: true, moved: { party: SOUTH } })] },
  })
  await openList()
  expect(dialog()).toContain('Firması değişti: artık Güney Boru.')
  expect(dialog()).toContain('Onaylamadan önce kayda bakın.')
  await click(boxOf('Hepsini seç (1)'))
  expect(button('1 değeri onayla').getAttribute('aria-disabled')).toBe('false')
})

it('asks before a no, once for all, and also of what cannot be accepted; the note goes with it', async () => {
  const api = await open({
    groups: TWO,
    routes: { [REJECT]: ok({ rejected: ['a1', 'a3'], skipped: [] }) },
  })
  await openList()
  await click(boxes()[2] as HTMLInputElement)
  await click(boxOf('REJ'))
  expect(dialog()).toContain('1 tanesi onaylanamaz, yalnız reddedilebilir.')
  await click(button('Reddet'))
  expect(dialog()).toContain('2 öneri reddedilsin mi?')
  expect(dialog()).toContain('Kayıtlar değişmez.')
  // Escape is one step back, and what was chosen stays.
  await click(button('Vazgeç'))
  expect(dialog()).toContain('Seçilen: 2 değer')
  await held()
  await click(button('Reddet'))
  const note = document.querySelector('.proposals-dialog textarea') as HTMLTextAreaElement
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
      ...([note, ' rapor {n} yok '] as const),
    )
    note.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await held()
  await click(button('Reddet'))
  await settle()
  expect(sent(api, REJECT)).toEqual([
    { person: expect.any(String) as string, ids: ['a1', 'a3'], note: 'rapor {n} yok' },
  ])
  expect(dialog()).toContain('2 öneri reddedildi.')
  expect(dialog()).not.toContain('Geri al')
})

it('filters by company and by field, and what is not seen any more is not chosen', async () => {
  const api = await open({ groups: TWO })
  await openList()
  await click(boxOf('Hepsini seç'))
  choose(select('Taraf'), SOUTH.id)
  await settle()
  expect(dialog()).not.toContain('Kuzey Montaj, ornek.xlsx')
  expect(dialog()).toContain('Hiçbir değer seçilmedi.')
  choose(select('Taraf'), '')
  await settle()
  choose(select('Alan'), 'lift_no')
  await settle()
  expect(sent(api, LIST).some((body) => (body as Asked).path === 'lift_no')).toBe(true)
  expect(dialog()).toContain('Hepsini seç (1)')
})

it('says that the list could not be read, and reads it once more', async () => {
  const api = await open({ groups: TWO, routes: { [GROUPS]: fail(500, 'internal_error') } })
  await openList()
  expect(dialog()).toContain('Liste okunamadı.')
  api.routes.set(GROUPS, ok({ groups: [], stamp: 'first' }))
  await click(button('Yeniden dene'))
  await settle()
  expect(dialog()).toContain('Onay bekleyen sonuç yok.')
})

it('Ctrl+Z does not undo the yes, and says where that is undone', async () => {
  await open({
    groups: TWO,
    routes: { [ACCEPT]: ok({ operationId: 'op-9', written: ['b1'], already: [], skipped: [] }) },
  })
  await openList()
  await click(boxOf('W3, hepsini seç'))
  await click(button('1 değeri onayla'))
  await settle()
  await held()
  await click(button('Tabloya dön'))
  await settle()
  // The button over the table does what the keys do.
  await click(button('Geri al'))
  await settle()
  expect(document.body.textContent).toContain('bekleyen değerlerin onayı')
})

it('tells what the person and their colleagues have asked for, and takes back only their own', async () => {
  const mine = waits('m1', 'w1', { canDecide: false, canWithdraw: true, value: 'REJ' })
  const theirs = waits('m2', 'w2', { canDecide: false, askedBy: { id: 'can', name: 'Can Deneme' } })
  const more = { canDecide: false } as const
  const own = [
    mine,
    theirs,
    waits('m3', 'w3', { ...more, status: 'rejected', note: 'rapor eklenmemiş' }),
    waits('m4', 'w4', { ...more, status: 'accepted', isUndone: true }),
  ]
  const api = await open({ own, routes: { [WITHDRAW]: ok({ withdrawn: ['m1'], skipped: [] }) } })
  expect(strip()).toBe('')
  await click(button('Önerilerim, 2 değer onay bekliyor'))
  await settle()
  expect(dialog()).toContain('Can Deneme')
  const backs = [...document.querySelectorAll('.proposals-table button')]
  expect(backs.map((one) => one.getAttribute('aria-label'))).toEqual(['W1, Not: öneriyi geri çek'])
  await click(backs[0] as HTMLElement)
  await click(button('Geri çek'))
  // The first of that name is the one in the row: it only asks again.
  const confirm = [...document.querySelectorAll('dialog .button-primary')].find(
    ({ textContent }) => textContent === 'Geri çek',
  )
  await click(confirm as HTMLElement)
  await settle()
  expect(sent(api, WITHDRAW)).toEqual([{ person: expect.any(String) as string, ids: ['m1'] }])
  expect(dialog()).toContain('Öneri geri çekildi.')
  expect(api.calledWith(COUNT).length).toBeGreaterThan(2)
  await click(button('Reddedilen (1)'))
  await settle()
  expect(dialog()).toContain('Reddedildi: rapor eklenmemiş')
  await click(button('Onaylanan (1)'))
  await settle()
  expect(dialog()).toContain('Onaylandı, sonra geri alındı')
})

it('the history of a record says who had asked for a value', async () => {
  const change = { path: 'note', old: null, new: 'x', byEngine: false }
  await open({
    path: cardAddress('lift', liftId(0)),
    routes: {
      [historyOf(liftId(0))]: ok({
        operations: [
          {
            ...{ operationId: 'op', kind: 'bulk_edit', at: '2027-01-02T09:00:00.000Z' },
            actor: { id: 'eda', name: 'Eda Örnek' },
            changes: [{ ...change, askedBy: { id: 'ada', name: 'Ada Örnek' } }],
          },
        ],
        fields: [{ path: 'note', name: named('Not'), type: 'text' }],
        ...{ lists: {}, next: null, stamp: 'first' },
      }),
    },
  })
  await click(document.querySelector('[role=tab][id$=history]') as HTMLElement)
  await settle()
  expect(document.body.textContent).toContain('Öneren: Ada Örnek')
})
