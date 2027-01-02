import { act } from 'react'
import { expect, it, vi } from 'vitest'
import type { Proposal } from '../api/proposals-schema.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { typeInto } from '../grid/write/test-table.tsx'
import { press } from '../modules/test-card-writes.ts'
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
  hang,
  networkDown,
  ok,
  select,
  setupDom,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { HOLD_MS } from '../ui/hold.ts'
import { groupOf, namesFor, SOUTH, waits } from './test-proposals.ts'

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
      ...namesFor(all),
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
      return said({ proposals, hasMore: false, ...namesFor(proposals) })(body)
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
  api.routes.set(GROUPS, ok({ groups: [], fields: {}, lists: {}, stamp: 'first' }))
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

it('says what is asked for by name where the table has no column for it, and it can be accepted', async () => {
  const api = await open({
    groups: {
      a: [
        waits('a1', 'w1', { path: 'rt.result', value: 'acc' }),
        waits('a2', 'w1', { path: 'ut.result', value: 'rej', before: 'acc' }),
        waits('a3', 'w1', { path: 'rt.length', value: 4.5 }),
        waits('a4', 'w1', { path: 'day', value: '2027-01-03' }),
      ],
    },
    routes: { [ACCEPT]: ok({ operationId: 'op-9', written: ['a2'], already: [], skipped: [] }) },
  })
  await openList()
  const lines = [...document.querySelectorAll('.proposals-value label')].map(
    ({ textContent }) => textContent,
  )
  for (const [n, parts] of [
    ['RT (Radiography), Result', 'boş', 'Accepted'],
    ['UT (Ultrasonic), Result', 'Accepted', 'Rejected'],
    ['RT (Radiography), Length', 'boş', '4,5 mm'],
    ['Gün', 'boş', '03.01.2027'],
  ].entries())
    for (const part of parts) expect(lines[n]).toContain(part)
  expect([...select('Alan').options].map(({ text }) => text)).toContain('UT (Ultrasonic), Result')
  await click(boxOf('UT (Ultrasonic), Result'))
  await click(button('1 değeri onayla'))
  await settle()
  expect(sent(api, ACCEPT)).toMatchObject([{ ids: ['a2'] }])
})

it('what nobody can name is not accepted, only rejected, and that is said', async () => {
  await open({ groups: { a: [waits('a1', 'w1', { path: 'mystery' }), waits('a2', 'w2')] } })
  await openList()
  expect(dialog()).toContain('Adı bilinmeyen alan')
  expect(dialog()).toContain('Hangi alan ya da değer olduğu okunamadı. Onaylanamaz')
  await click(boxOf('Hepsini seç (1)'))
  expect(boxOf('Adı bilinmeyen alan').checked).toBe(false)
  await click(boxOf('Adı bilinmeyen alan'))
  expect(button('1 değeri onayla').getAttribute('aria-disabled')).toBe('false')
  expect(dialog()).toContain('1 tanesi onaylanamaz, yalnız reddedilebilir.')
})

it('no box and no yes until it is known what else waits for the same places', async () => {
  const lost = { is: true }
  const groups = {
    a: [waits('a1', 'w1', { value: 'REJ' })],
    b: [waits('b1', 'w1', { party: SOUTH, value: 'REP' })],
  }
  const api = await open({ groups })
  const list = api.routes.get(LIST)
  api.routes.set(LIST, (body) =>
    lost.is && (body as Asked).recordIds !== undefined
      ? fail(500, 'internal_error')(body)
      : (list ?? hang)(body),
  )
  await openList()
  expect(dialog()).toContain('Liste okunamadı.')
  expect([boxOf('Hepsini seç').disabled, boxOf('W1, hepsini seç').disabled]).toEqual([true, true])
  await click(boxOf('REJ'))
  expect(button('1 değeri onayla').getAttribute('aria-disabled')).toBe('true')
  lost.is = false
  await click(button('Yeniden dene'))
  await settle()
  expect(dialog()).toContain('Aynı yere başka bir öneri de var: REP (Güney Boru).')
  expect(button('1 değeri onayla').getAttribute('aria-disabled')).toBe('false')
})

it('a second press of the yes does not stop it', async () => {
  await open({ groups: TWO, routes: { [ACCEPT]: hang } })
  await openList()
  await click(boxOf('W3, hepsini seç'))
  await click(button('1 değeri onayla'))
  await click(button('Durdur'))
  expect(dialog()).not.toContain('Gönderilen bölüm bitince duracak')
  await held()
  await click(button('Durdur'))
  expect(dialog()).toContain('Gönderilen bölüm bitince duracak')
})

it('nothing is accepted while something typed in the table is not saved', async () => {
  const update = `POST ${under}/records/lift/${liftId(0)}/update`
  const api = await open({ groups: TWO, routes: { [update]: fail(403, 'forbidden') } })
  const cell = document.querySelector('.grid-body [data-row="0"] [data-column="1"]')
  await click(cell as HTMLElement)
  await press('y')
  typeInto('yarım')
  await press('Enter')
  await press('Escape')
  await settle()
  expect(api.calledWith(update)).toHaveLength(1)
  await openList()
  await click(boxOf('W3, hepsini seç'))
  expect(dialog()).toContain('Tabloda kaydedilmemiş yazı var.')
  expect(button('1 değeri onayla').getAttribute('aria-disabled')).toBe('true')
  await click(button('1 değeri onayla'))
  await settle()
  expect(api.calledWith(ACCEPT)).toHaveLength(0)
  // a no writes nothing into the records
  expect(button('Reddet').getAttribute('aria-disabled')).toBe('false')
})

const confirmBack = async (): Promise<void> => {
  await click(document.querySelector('.proposals-table button') as HTMLElement)
  const confirm = [...document.querySelectorAll('dialog .button-primary')].find(
    ({ textContent }) => textContent === 'Geri çek',
  )
  await click(confirm as HTMLElement)
  await settle()
}
it('of a proposal taken back without an answer the list says what became of it', async () => {
  const mine = waits('m1', 'w1', { canDecide: false, canWithdraw: true, path: 'ut.result' })
  const api = await open({ own: [mine], routes: { [WITHDRAW]: fail(500, 'internal_error') } })
  await click(button('Önerilerim, 1 değer onay bekliyor'))
  await settle()
  expect(dialog()).toContain('UT (Ultrasonic), Result')
  const [lists, counts] = [LIST, COUNT].map((key) => api.calledWith(key).length)
  await confirmBack()
  expect(dialog()).toContain('öneri geri çekilmiş olabilir')
  expect(dialog()).not.toContain('Geri çekilemedi')
  expect(api.calledWith(LIST).length).toBeGreaterThan(lists ?? 0)
  expect(api.calledWith(COUNT).length).toBeGreaterThan(counts ?? 0)
})

it('“Önerilerim” begins anew once the last of the list is gone', async () => {
  const own = ['m1', 'm2', 'm3'].map((id) => waits(id, id, { canDecide: false }))
  const api = await open({ own })
  const page = (rows: readonly Proposal[], hasMore: boolean): Handler =>
    ok({ proposals: rows, hasMore, ...namesFor(rows), stamp: 'first' })
  const pages: Handler[] = [
    page(own.slice(0, 2), true),
    fail(404, 'not_found'),
    page([own[0], own[2]] as readonly Proposal[], false),
  ]
  api.routes.set(LIST, (body) => (pages.shift() ?? hang)(body))
  await click(button('Önerilerim, 3 değer onay bekliyor'))
  await settle()
  await click(button('Daha fazla göster'))
  await settle()
  expect(dialog()).not.toContain('Liste okunamadı.')
  const keys = [...document.querySelectorAll('.proposals-table tbody th')]
  expect(keys.map(({ textContent }) => textContent)).toEqual(['M1', 'M3'])
  expect(sent(api, LIST).at(-1)).toEqual({ side: 'own', status: 'open' })
})
