import { act, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { CardLayout } from '../api/card-schemas.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import '../form/changing.ts'
import { problemText } from '../form/problem-text.ts'
import type { GridRow } from '../grid/types.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import { held } from '../grid/write/test-held.ts'
import type { WriteStore } from '../grid/write/write-store.ts'
import { VIEW } from '../grid/write/test-writes.ts'
import { translator } from '../messages.ts'
import { blur, flush, setupDom, type } from '../test/harness.tsx'
import { useRecordChange } from './use-record-change.tsx'

// "Değiştir" of a kind without a form of its own, with boxes that name records and companies (decision 0032, "8-9g"):
// a number typed in full is asked of the server as the table asks it, and what others will see is asked about first.

setupDom()
/** Also of a test that has failed: its window would lie before that of the next. */
const opened: (() => void)[] = []
afterEach(() => {
  for (const leave of opened.splice(0)) leave()
})

const named = (tr: string): { tr: string; en: string } => ({ tr, en: tr })
const field = (path: string, type: string, write: object = {}): object => ({
  ...{ path, label: named(path), type },
  write: { field: path, required: false, ...write },
})
const LAYOUT = {
  ...{ type: 'thing', label: named('Kayıt'), lists: {}, header: { fields: [] }, stamp: 's' },
  tabs: [
    {
      ...{ id: 'general', label: null },
      boxes: [
        {
          ...{ kind: 'facts', id: 'b1', label: named('Kutu') },
          fields: [
            field('repair', 'link', { link: true }),
            field('owner', 'party', { shares: true }),
            field('wps', 'link', { link: true }),
            field('crew', 'link', { link: true, many: true }),
            field('note', 'text'),
            {
              ...{ path: 'makers[0]', label: named('Usta 1'), type: 'link' },
              write: { field: 'makers', required: false, link: true, slot: 0 },
            },
          ],
        },
      ],
    },
  ],
} as unknown as CardLayout
const WRITABLE = ['repair', 'owner', 'wps', 'crew', 'note', 'makers']
const row = (id: string): GridRow => ({
  ...{ id, version: 1, key: `T-${id}`, closed: [], values: {} },
  can: { delete: false, assign: false, writable: WRITABLE },
})
const item = (id: string, label: string): object => ({ id, link: `l-${id}`, key: label, label })
const STANDS = {
  owner: { id: 'sub', name: 'Taşeron A' },
  crew: { items: [item('k1', 'K-01'), item('k2', 'K-02')], hasHidden: false },
}
/** What there is to choose from; the whole number of a WPS has the name of its company in it. */
const ALL: Readonly<Record<string, readonly { id: string; label: string; shares?: true }[]>> = {
  owner: [
    { id: 'sub', label: 'Taşeron A' },
    { id: 'main', label: 'Ana Yüklenici', shares: true },
  ],
  wps: [
    { id: 'w1', label: 'WPS-01 / Taşeron A' },
    { id: 'w2', label: 'WPS-02 / Taşeron A' },
    { id: 'w3', label: 'WPS-02 / Ana Yüklenici' },
  ],
  'makers[0]': [{ id: 'm1', label: 'M-1' }],
  crew: [
    { id: 'k1', label: 'K-01' },
    { id: 'k2', label: 'K-02' },
    { id: 'k3', label: 'K-03' },
  ],
}

interface Asked {
  readonly field: string
  readonly search?: string
  readonly ids?: readonly string[]
}
interface Page {
  readonly press: (id: string) => Promise<void>
  /** What was sent. */
  readonly sent: readonly unknown[]
  /** The cards that are on their way, in their order. */
  readonly cards: readonly (() => void)[]
  readonly store: WriteStore
  readonly leave: () => void
}
async function page({
  isSlow = false,
  values = STANDS,
  texts,
  refusal,
}: {
  readonly isSlow?: boolean
  readonly values?: object
  readonly texts?: Readonly<Record<string, string>>
  /** What the server answers to the first that is sent; to others it does not. */
  readonly refusal?: object
} = {}): Promise<Page> {
  const { store } = await held()
  const view = {
    ...{ id: VIEW.id, stamp: 's', recordType: 'thing', form: null },
    columns: [{ path: 'note', name: named('note'), type: 'text', write: { field: 'note' } }],
  } as unknown as TableView
  const sent: unknown[] = []
  const cards: (() => void)[] = []
  const records = {
    card: () =>
      new Promise((resolve) => {
        const answer = (): void => {
          resolve({ ok: true, data: LAYOUT })
        }
        if (isSlow) cards.push(answer)
        else answer()
      }),
    record: (_project: string, _type: string, id: string) =>
      Promise.resolve({
        ok: true,
        data: { ...row(id), values, ...(texts === undefined ? {} : { texts }) },
      }),
    records: () => Promise.resolve({ ok: true, data: { rows: [], hasMore: false, stamp: 's' } }),
    options: (_project: string, _type: string, { field: of, search, ids }: Asked) =>
      Promise.resolve({
        ok: true,
        data: {
          options: (ALL[of] ?? []).filter(({ id, label }) =>
            ids === undefined ? label.includes(search ?? '') : ids.includes(id),
          ),
          ...{ hasMore: false, stamp: 's' },
        },
      }),
    resolve: (
      _project: string,
      _type: string,
      asked: { readonly field: string; readonly resolve: readonly { readonly text: string }[] },
    ) =>
      Promise.resolve({
        ok: true,
        data: {
          stamp: 's',
          resolved: asked.resolve.map(({ text }) => {
            const found = (ALL[asked.field] ?? []).filter(({ label }) =>
              [label, label.split(' / ')[0]].includes(text),
            )
            if (found.length > 1) return { many: true }
            return found[0] === undefined ? { missing: true } : { id: found[0].id }
          }),
        },
      }),
    updateRecord: (
      _project: string,
      _type: string,
      _id: string,
      { changes }: { changes: unknown },
    ) => {
      sent.push(changes)
      if (refusal !== undefined && sent.length === 1)
        return Promise.resolve({ ok: false, error: refusal })
      return new Promise(() => undefined)
    },
  } as unknown as RecordsClient
  let press: (one: GridRow) => void = () => undefined
  function Table(): ReactElement {
    const change = useRecordChange({
      ...{ context: { t: translator('tr'), locale: 'tr', lists: {} }, records },
      table: { view, isClosed: false, whenRead: () => Promise.resolve() },
      ...{ projectId: 'p', person: 'me', onOtherPerson: () => Promise.resolve() },
      writes: {
        ...{ store, view: VIEW, today: () => '2027-01-02' },
        over: () => null,
      } as unknown as CellWrites,
      ...{ onSignInAgain: vi.fn(), onOutdated: vi.fn() },
    })
    press = (one) => change.actOf(one)?.run()
    return (
      <>
        {Object.entries(change).map(([name, drawn]) =>
          typeof drawn === 'function' ? null : <div key={name}>{drawn}</div>,
        )}
      </>
    )
  }
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => {
    root.render(<Table />)
  })
  await act(() => vi.dynamicImportSettled())
  const leave = (): void => {
    act(() => {
      root.unmount()
    })
  }
  opened.push(leave)
  return {
    press: async (id) => {
      await act(async () => {
        press(row(id))
        await Promise.resolve()
      })
      await later()
    },
    ...{ sent, cards, store },
    leave,
  }
}

/** Longer than the list waits for somebody who still types. */
const later = (ms = 20): Promise<void> =>
  act(() => new Promise<void>((done) => setTimeout(done, ms)))
const LIST_MS = 260
const nameOf = (one: Element): string =>
  document.getElementById(one.getAttribute('aria-labelledby') ?? '')?.textContent ?? ''
const box = (name: string): HTMLInputElement => {
  const all = [...document.querySelectorAll<HTMLInputElement>('.form-body input')]
  const found = all.find((one) => nameOf(one) === name)
  if (found === undefined) throw new Error(`no box "${name}"`)
  return found
}
const press = async (name: string): Promise<void> => {
  const all = [...document.querySelectorAll<HTMLButtonElement>('dialog button')]
  const found = all.findLast((one) => one.textContent === name)
  if (found === undefined) throw new Error(`no button "${name}"`)
  act(() => {
    found.click()
  })
  await later()
}
const fill = (name: string, text: string): void => {
  act(() => {
    box(name).focus()
  })
  type(box(name), text)
}
const SHARED = 'kaydı projedeki bütün taraflar görecek'
const question = (): string => document.querySelector('dialog dialog')?.textContent ?? ''
const wrong = (): readonly string[] =>
  [...document.querySelectorAll('dialog .field-error')].map((one) => one.textContent)
const titles = (): readonly string[] =>
  [...document.querySelectorAll('dialog h2')].map((one) => one.textContent)
/** A press that comes as soon as the window is there is the second of a double one. */
const settled = (): Promise<void> => later(750)

it('asks before others see the record, also where the name was typed and not chosen', async () => {
  const { press: open, sent } = await page()
  await open('r1')
  await settled()
  fill('owner', 'Ana Yüklenici')
  await press('Kaydet')
  expect(question()).toContain(SHARED)
  expect(sent).toEqual([])
  await press('Yazmaya dön')
  expect([question(), sent, box('owner').value]).toEqual(['', [], 'Ana Yüklenici'])
  await press('Kaydet')
  expect(question()).toContain(SHARED)
  await press('Bütün taraflar görsün')
  expect(sent).toEqual([{ owner: 'main' }])
})

it('asks nothing of a company with which nobody else sees it', async () => {
  const { press: open, sent } = await page({
    values: { ...STANDS, owner: { id: 'main', name: 'Ana Yüklenici' } },
  })
  await open('r1')
  await settled()
  fill('note', 'x')
  await press('Kaydet')
  expect([question(), sent]).toEqual(['', [{ note: 'x' }]])
})

it('opens the window of the row that was pressed last, and says that it is coming', async () => {
  const { press: open, cards } = await page({ isSlow: true })
  await open('r1')
  expect(document.body.textContent).toContain('Açılıyor')
  await open('r2')
  for (const answer of cards) {
    answer()
    await later()
  }
  expect(titles()).toEqual(['T-r2: değiştir'])
  expect(document.body.textContent).not.toContain('Açılıyor')
})

it('takes a number typed in full for the one record of it, when the box is left', async () => {
  const { press: open, sent } = await page()
  await open('r1')
  await settled()
  fill('wps', 'WPS-01')
  blur(box('wps'))
  await later(LIST_MS)
  expect([box('wps').value, wrong()]).toEqual(['WPS-01 / Taşeron A', []])
  await press('Kaydet')
  expect(sent).toEqual([{ wps: { id: 'w1' } }])
})

it('asks which of several is meant, and says so where there is none', async () => {
  const { press: open, sent } = await page()
  await open('r1')
  await settled()
  fill('wps', 'WPS-02')
  await press('Kaydet')
  expect(wrong()).toEqual(['Yazdığınıza birden çok kayıt uyuyor. Listeden seçin.'])
  await later(LIST_MS)
  const shown = [...document.querySelectorAll('dialog [role="option"]')]
  expect(shown.map((one) => one.textContent)).toEqual([
    'WPS-02 / Taşeron A',
    'WPS-02 / Ana Yüklenici',
  ])
  fill('wps', 'WPS-9')
  blur(box('wps'))
  await later(LIST_MS)
  expect(wrong()).toEqual([
    'Bu numarada kayıt yok ya da size açık değil. Düzeltin ya da boş bırakın.',
  ])
  expect(box('wps').value).toBe('WPS-9')
  expect(sent).toEqual([])
})

it('typing only adds to several: whoever is there already stays', async () => {
  const { press: open, sent } = await page()
  await open('r1')
  await settled()
  const there = (): readonly string[] =>
    [...document.querySelectorAll('.form-chosen li span')].map((one) => one.textContent)
  fill('crew', 'K-01')
  await later(LIST_MS)
  blur(box('crew'))
  await later(LIST_MS)
  expect([there(), box('crew').value]).toEqual([['K-01', 'K-02'], ''])
  // Also by a press on it in the list, as long as something is typed.
  fill('crew', 'K-02')
  await later(LIST_MS)
  act(() => {
    document.querySelector<HTMLElement>('dialog [role="option"]')?.click()
  })
  expect(there()).toEqual(['K-01', 'K-02'])
  fill('crew', 'K-03')
  await press('Kaydet')
  expect(there()).toEqual(['K-01', 'K-02', 'K-03'])
  expect(JSON.stringify(sent)).toBe('[{"crew":{"add":[{"id":"k3"}],"remove":[]}}]')
})

it('begins in the first box with something in it', async () => {
  const { press: open, leave } = await page()
  await open('r1')
  await flush()
  expect(document.activeElement).toBe(box('owner'))
  leave()
  const empty = await page({ values: {} })
  await empty.press('r1')
  expect(document.activeElement).toBe(box('repair'))
})

it('says of a link that is refused what the table says', () => {
  const rule = { type: 'link', required: false }
  expect(problemText('link_mismatch', rule, 'tr')).toBe(
    'Bu kayıt, bağlı olduğu öteki kayıtlarla uyuşmuyor.',
  )
  expect(problemText('party_not_allowed', { ...rule, type: 'party' }, 'tr')).toBe(
    'Bu tarafı seçemezsiniz.',
  )
})

it('lets the text of a file go only with their word, and the keyboard stays in the box', async () => {
  const fields = [{ path: 'crew', code: 'text_left', left: ['K-77'] }]
  const { press: open, sent } = await page({
    texts: { crew: 'K-03; K-77' },
    refusal: {
      ...{ code: 'validation_failed', fields: [], retryAfterSeconds: null },
      recordRefusal: { fields },
    },
  })
  await open('r1')
  await settled()
  fill('crew', 'K-03')
  await press('Kaydet')
  const edit = { add: [{ id: 'k3' }], remove: [] }
  expect(sent).toEqual([{ crew: edit }])
  act(() => {
    const all = [...document.querySelectorAll<HTMLButtonElement>('dialog .form-more')]
    all.find((one) => one.textContent === 'Yazı silinsin')?.focus()
  })
  await press('Yazı silinsin')
  expect(document.activeElement).toBe(box('crew'))
  await settled()
  await press('Kaydet')
  expect(sent[1]).toEqual({ crew: { ...edit, drops: 'K-03; K-77' } })
})

it('says what the place was called into which somebody was written', async () => {
  const { press: open, sent } = await page()
  await open('r1')
  await settled()
  fill('Usta 1', 'M-1')
  await press('Kaydet')
  expect(sent).toEqual([{ makers: { set: [{ slot: 0, id: 'm1', name: named('Usta 1') }] } }])
})

it('takes back what waits when that which stands there is typed again', async () => {
  const { press: open, sent, store } = await page({ values: { note: 'stands' } })
  const waits = { id: 'p', path: 'note', value: 'asked', isOwn: true, canDecide: false }
  store.sawWaiting(['r1'], [{ ...waits, isChanged: false, record: 'r1' }], store.turn())
  await open('r1')
  await settled()
  const said = (): string => document.querySelector('dialog .form-waits')?.textContent ?? ''
  expect(said()).toBe('Onay bekliyor: asked')
  fill('note', 'other')
  fill('note', 'stands')
  expect(said()).toBe('Onay bekliyor: asked. Kaydedince bu öneri geri çekilir')
  await press('Kaydet')
  expect(sent).toEqual([{ note: 'stands' }])
})
