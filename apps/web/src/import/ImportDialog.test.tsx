import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ImportRunView } from '../api/imports-schema.ts'
import type { RecordsClient } from '../api/records-client.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { translator, type Locale } from '../messages.ts'
import { flush, setupDom } from '../test/harness.tsx'
import { createImportActs, type RunAtHand } from './ImportActs.tsx'
import { ImportDialog } from './ImportDialog.tsx'
import { rowsOf } from './problems/test-problems.ts'
import { letterOf } from './read/cells.ts'
import type { sessionOf } from './test-import.ts'
import {
  bookOf,
  fakeServer,
  FILE,
  HEADINGS,
  SETUP,
  trees,
  workHere,
  type FakeServer,
} from './test-import.ts'

// The window of an upload (decision 0034, 8-1e), over a made-up list of trees and a server that keeps them: what each
// phase shows, what is written, and that a cell that is not written is told of.

vi.setConfig({ testTimeout: 30_000 })
const getContainer = setupDom()
const CHECKS = {
  view: 'trees',
  saved: [
    { id: 'late', label: { tr: 'Geciken', en: 'Late' } },
    { id: 'none', label: { tr: 'Boş süzgeç', en: 'Nothing' } },
  ],
}
layOutGrids()
let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
})

type Rows = Parameters<typeof sessionOf>[0]
const BEATRICE = 'keeper-2'
const recordsOf = (server: FakeServer): RecordsClient =>
  ({
    imports: server.client,
    resolve: server.resolve,
    recordCount: (_: string, _type: string, { saved }: { saved?: string }) =>
      Promise.resolve({ ok: true, data: { count: saved === 'late' ? 3 : 0, stamp: 's' } }),
    options: (_: string, _type: string, asks: { field: string; for?: string }) =>
      Promise.resolve(
        // Whose a tree is, they see and do not write.
        asks.field === 'owner' && asks.for === 'write'
          ? { ok: false, error: { code: 'invalid_request', fields: [], retryAfterSeconds: null } }
          : {
              ok: true,
              data: {
                options:
                  asks.field === 'owner'
                    ? [
                        { id: 'owner-1', label: 'North Co' },
                        { id: 'owner-2', label: 'South Co' },
                      ]
                    : [
                        { id: BEATRICE, label: 'Beatrice' },
                        { id: 'keeper-3', label: 'Clara' },
                      ],
                hasMore: false,
              },
            },
      ),
  }) as unknown as RecordsClient

const dialog = (): HTMLDialogElement => {
  const found = getContainer().querySelector('dialog')
  if (found === null) throw new Error('no window')
  return found
}
const title = (): string | undefined => dialog().querySelector('h2')?.textContent
const said = (): string => dialog().textContent
const button = (name: string): HTMLButtonElement => {
  const found = [...getContainer().querySelectorAll('button')].findLast(
    ({ textContent }) => textContent === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
/** Several requests follow each other, with a pause between the parts. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1) await flush()
}
const press = async (name: string): Promise<void> => {
  act(() => {
    button(name).click()
  })
  await settle()
}
const tick = async (label: string): Promise<void> => {
  const box = dialog().querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
  if (box === null) throw new Error(`no box ${label}`)
  act(() => {
    box.click()
  })
  await settle()
}
const unfold = async (within: string, summary: string): Promise<void> => {
  const part = [...dialog().querySelectorAll('section')].find(
    (one) => one.querySelector('h3')?.textContent === within,
  )
  const folded = [...(part?.querySelectorAll('details') ?? [])].find(
    (one) => one.querySelector('summary')?.textContent === summary,
  )
  if (folded === undefined) throw new Error(`nothing folded in ${within}`)
  act(() => {
    folded.open = true
    folded.dispatchEvent(new Event('toggle'))
  })
  await settle()
}
const pick = async (label: string, value: string): Promise<void> => {
  const boxes = [...dialog().querySelectorAll('select')]
  const box = boxes.find(
    (one) => one.ariaLabel === label || one.labels[0]?.textContent.startsWith(label),
  )
  if (box === undefined) throw new Error(`no list ${label}`)
  act(() => {
    box.value = value
    box.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
}
const give = async (file = FILE): Promise<void> => {
  const box = dialog().querySelector<HTMLInputElement>('input[type="file"]')
  if (box === null) throw new Error('no file box')
  Object.defineProperty(box, 'files', { configurable: true, value: [file] })
  act(() => {
    box.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
}

async function open(
  server: FakeServer,
  rows: Rows,
  {
    locale = 'tr',
    onClose = vi.fn(),
    resume,
    entry = {},
    table = SETUP.table,
  }: {
    locale?: Locale
    onClose?: () => void
    resume?: ImportRunView | undefined
    entry?: object
    table?: typeof SETUP.table
  } = {},
): Promise<void> {
  root = createRoot(getContainer())
  act(() => {
    root?.render(
      <ImportDialog
        {...{ locale, onClose, t: translator(locale), records: recordsOf(server) }}
        {...{
          projectId: 'p',
          person: 'me',
          setup: { ...SETUP, table, entry: { ...SETUP.entry, ...entry }, checks: CHECKS },
          title: 'Ağaçlar',
          resume,
        }}
        connect={() => workHere(bookOf(rows))}
      />,
    )
  })
  await settle()
}
const toCompared = async (server: FakeServer, rows: Rows): Promise<void> => {
  await open(server, rows)
  await give()
  await press('Karşılaştır')
}

describe('values that wait for a yes (decision 0034 §7)', () => {
  it('are listed apart, named on the button, and told of at the end and before an undoing', async () => {
    const server = fakeServer({
      turns: (answer) =>
        answer.is !== 'differs'
          ? answer
          : {
              ...answer,
              cells: answer.cells.map((cell) => ({
                ...cell,
                approval: cell.path === 'height' ? ('replace' as const) : null,
                ...(cell.path === 'height' && {
                  waited: { asked: { value: 7 }, by: { id: 'can', name: 'Can Deneme' } },
                }),
              })),
              withdraws: [
                {
                  ...{
                    path: 'planted',
                    now: { value: '2026-01-01' },
                    by: { other: true as const },
                  },
                  ...{ asked: { value: '2026-04-04' }, next: { value: '2026-01-01' } },
                },
              ],
              stands: [{ path: 'planted', now: { value: '2026-01-01' }, next: null }],
              waits: ['kind'],
            },
      tells: () => ({ proposed: 1 }),
      proposals: { open: 1, accepted: 2, closed: 3 },
    })
    const data = { forest: 'forest-1', planted: '2026-03-01', height: 9, kind: 'oak' }
    server.plant('a', { ...data, tree: 'T1' })
    await toCompared(server, [HEADINGS, ...trees(2)])
    for (const text of [
      ...['Ana firmanın onayına gidecek (1 değer)', 'onaylanana kadar tabloda görünmez'],
      ...['Ana firmanın değeri duruyor, yazılmaz (1 değer)', 'Zaten onay bekliyor (1 değer)'],
    ])
      expect(said()).toContain(text)
    expect(said()).toContain('Yerinde bekleyen öneri geri çekilir: 7 m. Öneren: Can Deneme')
    expect(said()).toContain('Geri çekilecek öneriler (1)')
    expect(said()).toContain('Öneren: bir iş arkadaşınız')
    expect(document.querySelectorAll('[aria-label$="bekleyen öneriyi geri çek"]')).toHaveLength(1)
    await press('1 kaydı yaz, 1 değeri onaya gönder, 1 öneriyi geri çek')
    expect(said()).toContain('1 değer ana firmanın onayını bekliyor.')
    await press('Yüklemeyi geri al')
    expect(said()).toContain('Onay bekleyen 1 öneri geri çekilir.')
    expect(said()).toContain('Ana firmanın onayladığı 2 değer olduğu gibi kalır.')
    expect(said()).toContain('kapattığı 3 eski öneri geri gelmez')
  })
})

describe('the window of an upload', () => {
  it('gives what is not written as an Excel file with the reasons of the lists (X31)', async () => {
    const files: Blob[] = []
    const names: string[] = []
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: (file: Blob) => `blob:${String(files.push(file))}`,
        revokeObjectURL: () => undefined,
      }),
    )
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download)
    })
    const lastOf = async (): Promise<readonly unknown[]> =>
      (await rowsOf(files.at(-1) ?? new Blob())).slice(1).map(({ cells }) => cells.at(-1))
    const server = fakeServer({
      refuses: (row) => (row === 2 ? [{ path: 'height', code: 'out_of_range' }] : null),
    })
    await toCompared(server, [
      HEADINGS,
      ...trees(2),
      ['F-1', 'T3', { error: '#N/A' }, 1, 'Oak'],
      ['F-9', 'T4', null, 1, 'Oak'],
    ])
    await press('Yazılmayanları Excel olarak indir')
    expect(names).toEqual(['trees - yazılmayanlar.xlsx'])
    const compared = await lastOf()
    // The error is written as it stands: only the row that is not written is in the file.
    expect(compared).toHaveLength(1)
    expect(said()).toContain(compared[0])
    await press('3 kaydı yaz')
    await press('Yazılmayanları Excel olarak indir')
    const written = await lastOf()
    expect(written.slice(1)).toEqual(compared)
    expect(said()).toContain(written[0])
    click.mockRestore()
    vi.unstubAllGlobals()
  })

  it('has no such file where everything is written', async () => {
    await toCompared(fakeServer(), [HEADINGS, ...trees(2)])
    expect(said()).not.toContain('Excel olarak indir')
  })

  it('goes from the file to the end and back, and writes nothing before it is confirmed', async () => {
    const server = fakeServer()
    const onClose = vi.fn()
    await open(server, [HEADINGS, ...trees(3)], { onClose })
    expect(title()).toBe('Excel yükle')
    expect(said()).toContain('Onaylamadan hiçbir şey yazılmaz.')
    expect(said()).toContain('.xlsx, dosya başına en çok 100.000 satır')
    await give()
    expect(title()).toBe('Hangi sütun nereye yazılsın?')
    expect(document.activeElement).toBe(dialog().querySelector('h2'))
    expect(said()).toContain('trees.xlsx, “Sheet 1” sayfası: 3 satır, 5 sütun.')
    await press('Karşılaştır')
    expect(title()).toBe('Karşılaştırma')
    expect(server.trees.size).toBe(0)
    await press('3 kaydı yaz')
    expect(title()).toBe('Yükleme bitti')
    expect(said()).toContain('3 kayıt eklendi')
    expect(server.trees.size).toBe(3)
    await press('Yüklemeyi geri al')
    expect(title()).toBe('Yükleme geri alınsın mı?')
    expect(server.trees.size).toBe(3)
    await press('Yüklemeyi geri al')
    expect(title()).toBe('Yükleme geri alındı')
    expect(server.trees.size).toBe(0)
    await press('Tabloya dön')
    expect(onClose).toHaveBeenCalledWith(true)
  })

  it('shows both values, and leaves alone what is unticked, by the cell and by the column', async () => {
    const server = fakeServer()
    const data = { forest: 'forest-1', planted: '2026-03-01', kind: 'oak' }
    server.plant('a', { ...data, tree: 'T1', height: 9 })
    server.plant('b', { ...data, tree: 'T2', height: 9, 'keepers[0]': BEATRICE })
    await toCompared(server, [
      [...HEADINGS, 'Keeper 1'],
      ['F-1', 'T1', { date: '2026-03-01' }, 1.5, 'Oak', 'Ann'],
      ['F-1', 'T2', { date: '2026-03-01' }, 2.5, 'Oak', 'Ann'],
    ])
    expect(said()).toContain('Farklı olanlar (2)')
    expect(said()).toContain('9 m')
    expect(said()).toContain('2,5 m')
    // The server says ids of links; the person reads names.
    expect(said()).toContain('Beatrice')
    expect(said()).toContain('Programda boş, dosyadaki değerle dolacak: 1 hücre')
    await tick('F-1 / T1, Height tr: dosyadaki değeri yaz')
    await tick('Keeper 1 tr (2)')
    await press('1 kaydı yaz')
    expect(server.trees.get('a')?.data).toEqual({ ...data, tree: 'T1', height: 9 })
    expect(server.trees.get('b')?.data).toMatchObject({ height: 2.5, 'keepers[0]': BEATRICE })
  })

  it('never ticks with the others what somebody has changed since', async () => {
    const server = fakeServer()
    server.plant('a', { forest: 'forest-1', tree: 'T1', height: 9, kind: 'oak' })
    server.change('a', { height: 7 })
    await toCompared(server, [
      ['Forest', 'Tree no', 'Height', 'Kind'],
      ['F-1', 'T1', 1.5, 'Oak'],
    ])
    expect(said()).toContain('Bu yükleme yazdı, sonra biri değiştirdi: 1')
    expect(button('0 kaydı yaz').disabled).toBe(true)
    await tick('F-1 / T1, Height tr: dosyadaki değeri yaz')
    expect(button('1 kaydı yaz').disabled).toBe(false)
  })

  it('lists rows and cells that are not written with their place, and promises nothing', async () => {
    const server = fakeServer()
    await toCompared(server, [
      [...HEADINGS, 'Keeper 1'],
      ['F-1', 'T1', { date: '2026-03-01T14:30:00' }, 1, 'Oak', 'Nobody'],
      ['F-1', 'T2', { error: '#N/A' }, 1, 'Oak', null],
      ['F-9', 'T3', null, 1, 'Oak', null],
    ])
    for (const text of [
      'Sorunlu satırlar (1)',
      '1 satır: Forest tr: Programda yok ya da size açık değil.',
      'Yazılmayan hücreler (1)',
      'Yazılacak, kırmızı duracak hücreler (2)',
      'Planted tr (C)',
      '01.03.2026 14:30:00',
      'Bu sütun yalnız günü tutar: gün alınır, saati yazılmaz.',
      'Excel’de formül hatası var.',
      'Keeper 1 tr (F)',
      'Programda yok ya da size açık değil.',
    ])
      expect(said()).toContain(text)
    await press('2 kaydı yaz')
    expect(said()).toContain('1 satır yazılmadı')
    expect(said()).toContain('Yazılmayan hücreler (1)')
    expect(said()).toContain('Yazılan, kırmızı duran hücreler (2)')
    expect(said()).not.toMatch(/sonraki sürüm|ileride|yakında/iu)
  })

  it('says what to do where the project is from before a file could open anything, and only there', async () => {
    const rows = [HEADINGS, ['F-9', 'T1', null, 1, 'Oak'], ...trees(1)]
    const before =
      'Bu proje eski düzenle kurulmuş, yükleme yeni kayıt açamaz: Forest tr. ' +
      'Hazır paketle kurulan yeni projede yükleme bunları da açar.'
    await open(fakeServer(), rows, { entry: { isFromBefore: true } })
    await give()
    await press('Karşılaştır')
    expect(title()).toBe('Karşılaştırma')
    expect(said()).toContain(before)
    act(() => root?.unmount())
    // The right may be what is missing: nothing is said of the project.
    await open(fakeServer(), rows)
    await give()
    await press('Karşılaştır')
    expect(said()).toContain('Programda yok ya da size açık değil.')
    expect(said()).not.toContain('eski düzenle')
    act(() => root?.unmount())
    // Nor where no row needs a record that is not there.
    await open(fakeServer(), [HEADINGS, ...trees(1)], { entry: { isFromBefore: true } })
    await give()
    await press('Karşılaştır')
    expect(said()).not.toContain('eski düzenle')
  })

  it('says of what the server did not take which cell it is, why, how often, and in which record', async () => {
    const server = fakeServer({
      refuses: (row) =>
        row === 2
          ? null
          : row === 3
            ? [{ path: 'height', code: 'too_large' }]
            : [{ path: 'kind', code: 'required' }],
    })
    await toCompared(server, [HEADINGS, ...trees(4)])
    await press('4 kaydı yaz')
    const part = 'Arada değişenler ve yazılamayanlar (3)'
    expect(said()).toContain(part)
    expect(said()).toContain('2 satır: Kind tr: Zorunlu bir hücre boş.')
    expect(said()).toContain('1 satır: Height tr: ')
    expect(said()).not.toContain('Bir değer sütununa uymuyor.')
    await unfold(part, 'Satırları göster')
    const rows = [...dialog().querySelectorAll(`table[aria-label="${part}"] tbody tr`)]
    expect(rows[1]?.textContent).toContain('T3 F-1')
    expect(rows[1]?.textContent).toContain('Kind tr: Zorunlu bir hücre boş.')
  })

  it('asks for every heading that comes twice, and for a value new records need', async () => {
    const server = fakeServer()
    await open(server, [
      ['Forest', 'Tree no', 'Report no', 'Report no'],
      ['F-1', 'T1', 'N-1', 'S-1'],
    ])
    await give()
    expect(said()).toContain('Bu başlıklar birden çok kez geçiyor.')
    await press('Karşılaştır')
    expect(title()).toBe('Hangi sütun nereye yazılsın?')
    expect(dialog().querySelector('.paste-foot [role="alert"]')?.textContent).toBe(
      'Birden çok kez geçen her başlığın yerini seçin.',
    )
    const [first, second] = dialog().querySelectorAll<HTMLSelectElement>('.import-asked select')
    for (const [box, value] of [
      [first, 'north.report'],
      [second, '-'],
    ] as const) {
      act(() => {
        if (box === undefined) return
        box.value = value
        box.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await settle()
    }
    await press('Karşılaştır')
    expect(said()).toContain('1 yeni satırda Kind tr boş. Hepsine ne yazılsın?')
    await pick('1 yeni satırda Kind tr boş', 'Pine')
    await press('Hepsine yaz')
    await press('1 kaydı yaz')
    expect([...server.trees.values()][0]?.data).toMatchObject({
      ...{ kind: 'pine', 'north.report': 'N-1' },
    })
  })

  it('takes no answer before it is confirmed, keeps it on the screen, and goes on to the next question', async () => {
    const server = fakeServer({
      several: (path) => (path === 'keepers[0]' ? [BEATRICE, 'keeper-3'] : []),
    })
    await toCompared(server, [
      ['Forest', 'Tree no', 'Kind', 'Keeper 1', 'Owner'],
      ['F-1', 'T1', 'Oak', 'Ann', 'North Co'],
      ['F-1', 'T2', null, 'Ann', 'South Co'],
    ])
    const north = 'Keeper 1 tr sütunundaki “Ann”, North Co'
    const south = 'Keeper 1 tr sütunundaki “Ann”, South Co'
    const isFocused = (label: string): boolean =>
      (document.activeElement as HTMLSelectElement | null)?.labels[0]?.textContent.startsWith(
        label,
      ) === true
    await pick(north, BEATRICE)
    expect(said()).toContain('kırmızı duracak hücreler (1)')
    const confirm = [...dialog().querySelectorAll('button')].find(
      ({ textContent }) => textContent === 'Seçimi onayla',
    )
    act(() => {
      confirm?.click()
    })
    await settle()
    expect(said()).toContain('Yazana kadar değiştirebilirsiniz.')
    expect(isFocused('1 yeni satırda Kind tr boş')).toBe(true)
    await pick('1 yeni satırda Kind tr boş', 'Pine')
    await press('Hepsine yaz')
    expect(said()).toContain('1 yeni satırda Kind tr boş.')
    expect(isFocused(south)).toBe(true)
    await pick(south, 'keeper-3')
    await press('Seçimi onayla')
    expect(document.activeElement).toBe(dialog().querySelector('h2'))
    await pick('1 yeni satırda Kind tr boş', 'Oak')
    await press('Hepsine yaz')
    await press('2 kaydı yaz')
    expect([...server.trees.values()].map(({ data }) => [data.kind, data['keepers[0]']])).toEqual([
      ['oak', BEATRICE],
      ['oak', 'keeper-3'],
    ])
  })

  it('says that a row waits for the company that is meant, and counts no red cell of a refused row', async () => {
    const server = fakeServer({
      several: (path, text) => (path === 'owner' && text === 'North' ? ['owner-1', 'owner-2'] : []),
      refuses: (row) => (row === 3 ? [{ path: 'height', code: 'out_of_range' }] : null),
    })
    await toCompared(server, [
      ['Forest', 'Tree no', 'Kind', 'Height', 'Owner'],
      ['F-1', 'T1', 'Oak', 3, 'North'],
      ['F-1', 'T2', 'Oak', 'tall', null],
      ['F-1', 'T3', 'Oak', 'tall', null],
    ])
    expect(said()).toContain('Cevap vermezseniz yeni kayıtların satırı yazılmaz')
    expect(said()).toContain('Birden çok tarafa uyuyor, hangisi olduğu seçilmedi.')
    expect(said()).toContain('kırmızı duracak hücreler (2)')
    await press('2 kaydı yaz')
    expect(title()).toBe('Yükleme bitti')
    expect([...server.trees.values()].map(({ data }) => data.tree)).toEqual(['T3'])
    expect(said()).toContain('Yazılan, kırmızı duran hücreler (1)')
  })

  it('names the company of the records where the file does not, and asks nothing where nobody knows it', async () => {
    const server = fakeServer({
      several: (path) => (path === 'keepers[0]' ? [BEATRICE, 'keeper-3'] : []),
      company: null,
    })
    const tree = { forest: 'forest-1', kind: 'oak' }
    server.plant('a', { ...tree, tree: 'T1', owner: 'owner-1' })
    server.plant('b', { ...tree, tree: 'T2', owner: 'owner-2' })
    server.plant('c', { ...tree, tree: 'T3' })
    await toCompared(server, [
      ['Forest', 'Tree no', 'Keeper 1'],
      ...[1, 2, 3].map((n) => ['F-1', `T${String(n)}`, 'Ann']),
    ])
    expect(dialog().querySelectorAll('.import-asked')).toHaveLength(3)
    expect(dialog().querySelectorAll('.import-asked select')).toHaveLength(2)
    expect(said()).toContain('“Ann” birden çok kayda uyuyor (1 satır), ama bu satırların kime')
    await pick('Keeper 1 tr sütunundaki “Ann”, South Co', 'keeper-3')
    await press('Seçimi onayla')
    await press('1 kaydı yaz')
    expect([...server.trees.values()].map(({ data }) => data['keepers[0]'])).toEqual([
      ...[undefined, 'keeper-3', undefined],
    ])
  })

  it('says why it stopped half way, and goes on, or is left so', async () => {
    let isCut = true
    const server = fakeServer({
      trouble: (what, part) => (isCut && what === 'chunk' && part === 2 ? 'internal_error' : null),
    })
    await toCompared(server, [HEADINGS, ...trees(450)])
    await press('450 kaydı yaz')
    await vi.waitFor(() => {
      expect(title()).toBe('Yükleme yarım kaldı')
    }, 5000)
    expect(said()).toContain('Yükleme yarım kaldı: 400 / 450.')
    expect(dialog().querySelector('[role="alert"]')?.textContent).not.toBe('')
    isCut = false
    await press('Sürdür')
    expect(said()).toContain('Bu yüklemenin önceki bölümü yazılmış durumda.')
    await press('50 kaydı yaz')
    expect(title()).toBe('Yükleme bitti')
    expect(said()).toContain('450 kayıt eklendi')
    expect(server.trees.size).toBe(450)
    // what the ready filters of the table hold now; one with nothing in it is not named
    await vi.waitFor(() => {
      expect(said()).toContain('Geciken: 3')
    })
    expect(said()).not.toContain('Boş süzgeç')
  })

  it('says that it does not know what was unticked, when the file is chosen anew', async () => {
    const server = fakeServer({
      trouble: (what, part) => (what === 'chunk' && part === 2 ? 'internal_error' : null),
    })
    const rows: Rows = [HEADINGS, ...trees(450)]
    await toCompared(server, rows)
    const lost =
      'Bu yüklemede kaldırdığınız işaretler hatırlanmıyor. Yazmadan önce farklı olanlara yeniden bakın.'
    expect(said()).not.toContain(lost)
    await press('450 kaydı yaz')
    await vi.waitFor(() => {
      expect(title()).toBe('Yükleme yarım kaldı')
    }, 5000)
    act(() => root?.unmount())
    await open(server, rows, { resume: server.run() ?? undefined })
    // Its columns are known, and not asked about again.
    await give()
    expect(said()).toContain(lost)
    expect(button('50 kaydı yaz').disabled).toBe(false)
  })

  it('draws only the rows in sight of a long list', async () => {
    const server = fakeServer()
    await toCompared(server, [HEADINGS, ...trees(3000).map((row) => row.with(0, 'F-9'))])
    expect(said()).toContain('3.000 satır: Forest tr: Programda yok ya da size açık değil.')
    expect(dialog().querySelector('table[aria-label="Sorunlu satırlar (3.000)"]')).toBeNull()
    await unfold('Sorunlu satırlar (3.000)', 'Satırları göster')
    const list = dialog().querySelector('table[aria-label="Sorunlu satırlar (3.000)"]')
    expect(list?.getAttribute('aria-rowcount')).toBe('3001')
    expect(list?.querySelectorAll('tbody tr').length).toBeLessThan(60)
  })

  it('asks before the page is left while it writes, and only then', async () => {
    const server = fakeServer()
    let release = (): void => undefined
    const writeChunk = server.client.writeChunk.bind(server.client)
    Object.assign(server.client, {
      writeChunk: async (...all: Parameters<typeof writeChunk>) => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return writeChunk(...all)
      },
    })
    const isAsked = (): boolean => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    await toCompared(server, [HEADINGS, ...trees(2)])
    expect(isAsked()).toBe(false)
    await press('2 kaydı yaz')
    expect(isAsked()).toBe(true)
    const bar = dialog().querySelector('[role="progressbar"]')
    expect(bar?.getAttribute('aria-valuemax')).toBe('2')
    act(() => {
      dialog().dispatchEvent(new Event('cancel', { cancelable: true }))
    })
    expect(title()).toBe('Yazılıyor')
    release()
    await settle()
    expect(isAsked()).toBe(false)
  })

  it('refuses in the language of the person', async () => {
    root = createRoot(getContainer())
    await open(fakeServer(), [], { locale: 'en' })
    expect(title()).toBe('Upload Excel')
    expect(said()).toContain('Nothing is written until you confirm.')
  })
})

it('calls the columns of a file as Excel does', () => {
  expect([1, 26, 27, 52, 703].map(letterOf)).toEqual(['A', 'Z', 'AA', 'AZ', 'AAA'])
})

describe('an upload in the list of the last operations', () => {
  const draw = (server: FakeServer, more: Partial<RunAtHand>, renew = vi.fn()): void => {
    const acts = createImportActs({
      ...{ t: translator('tr'), locale: 'tr', records: recordsOf(server) },
      ...{ views: { view: vi.fn() }, projectId: 'p', person: 'me' },
      ...{ timeZone: 'Europe/Istanbul', tables: [] },
    })
    const run: RunAtHand = {
      ...{ id: 'r', type: 'tree', status: 'writing' },
      ...{ isStale: true, canResume: true, canUndo: true, ...more },
    }
    root = createRoot(getContainer())
    act(() => {
      root?.render(acts(run, renew))
    })
  }
  const names = (): readonly string[] =>
    [...getContainer().querySelectorAll('button')].map(({ textContent }) => textContent)

  it('offers what fits its state', () => {
    draw(fakeServer(), {})
    expect(names()).toEqual(['Sürdür', 'Böyle bırak', 'Yüklemeyi geri al'])
    act(() => root?.unmount())
    draw(fakeServer(), { status: 'done', isStale: false, canResume: false })
    expect(names()).toEqual(['Yüklemeyi geri al'])
    act(() => root?.unmount())
    // Another tab writes it just now.
    draw(fakeServer(), { isStale: false })
    expect(names()).toEqual([])
    act(() => root?.unmount())
    draw(fakeServer(), { status: 'undone', canResume: false })
    expect(names()).toEqual([])
  })

  it('says when a company the upload had opened stays open (X26)', async () => {
    const server = fakeServer({ partiesLeft: 2 })
    await server.client.openRun('p', 'r', {
      ...{ person: 'me', type: 'tree', importId: 'tree_list', mappingId: null },
      ...{ fileName: 'trees.xlsx', fileHash: 'x', fileRows: 1 },
    })
    draw(server, {})
    await press('Yüklemeyi geri al')
    act(() => {
      dialog().querySelector<HTMLButtonElement>('.button-primary')?.click()
    })
    await settle()
    expect(server.run()?.status).toBe('undone')
    expect(getContainer().textContent).toContain('2 taraf açık kaldı')
  })

  it('leaves it so, or undoes it, after asking', async () => {
    const server = fakeServer()
    await server.client.openRun('p', 'r', {
      ...{ person: 'me', type: 'tree', importId: 'tree_list', mappingId: null },
      ...{ fileName: 'trees.xlsx', fileHash: 'x', fileRows: 1 },
    })
    const renew = vi.fn()
    draw(server, {}, renew)
    await press('Böyle bırak')
    expect(server.run()?.status).toBe('writing')
    act(() => {
      dialog().querySelector<HTMLButtonElement>('.button-primary')?.click()
    })
    await settle()
    expect(server.run()?.status).toBe('stopped')
    expect(renew).toHaveBeenCalledOnce()
  })
})

describe('a file that was here before (8-5)', () => {
  const HEAD: Rows[number] = ['Forest', 'Tree no', 'Planted', 'Tall', 'Kind']
  /** The first upload of it, with the one column that is not known by its name. */
  const before = async (server: FakeServer, head: Rows[number] = HEAD): Promise<void> => {
    await open(server, [head, ...trees(2)])
    await give()
    await pick('Tall: programdaki sütun', 'height')
    await press('Karşılaştır')
    expect(title()).toBe('Karşılaştırma')
    act(() => root?.unmount())
  }
  const tables = (): readonly (readonly string[])[] =>
    [...dialog().querySelectorAll('.import-mapping')].map((table) =>
      [...table.querySelectorAll('tbody th')].map((one) => one.textContent),
    )

  it('goes to the comparison at once, says by which mapping, and lets the person correct it', async () => {
    const server = fakeServer()
    await before(server)
    await open(server, [HEAD, ...trees(3)])
    await give()
    expect(title()).toBe('Karşılaştırma')
    expect(said()).toContain('Bu dosya tanındı: trees.xlsx.')
    const seen = dialog().querySelector('.import-seen')
    expect(seen?.closest('details')?.open).toBe(true)
    expect([...(seen?.children ?? [])].map(({ textContent }) => textContent)).toContainEqual(
      expect.stringMatching(/^Tall, programda Height tr: \d/u),
    )
    await press('Eşlemeyi düzelt')
    expect(title()).toBe('Hangi sütun nereye yazılsın?')
    expect(document.activeElement).toBe(dialog().querySelector('h2'))
    expect(tables()).toEqual([HEAD])
    await pick('Tall: programdaki sütun', '-')
    await press('Karşılaştır')
    expect(title()).toBe('Karşılaştırma')
    expect([...server.kept.values()][0]?.document.columns[3]).toMatchObject({
      ...{ name: 'Tall', path: null, origin: 'person' },
    })
  })

  it('shows only the new column, and all of them when asked', async () => {
    const server = fakeServer()
    await before(server)
    await open(server, [[...HEAD, 'Bark'], ...trees(2).map((row) => [...row, 'x'])])
    await give()
    expect(title()).toBe('Hangi sütun nereye yazılsın?')
    expect(said()).toContain(
      'Dosyada yeni olan ya da yerinden emin olunamayan 1 sütun ya da yazım var.',
    )
    expect(tables()).toEqual([['Bark']])
    await press('Eşlemeyi düzelt')
    expect(tables()).toEqual([[...HEAD, 'Bark']])
    expect(document.activeElement).toBe(dialog().querySelector('h2'))
    await press('Karşılaştır')
    expect(title()).toBe('Karşılaştırma')
  })

  it('asks about a heading that comes twice, with the answer of the last time beside it, not chosen', async () => {
    const server = fakeServer()
    const head = [...HEADINGS, 'Report no', 'Report no']
    const rows: Rows = [head, ...trees(2).map((row) => [...row, 'R-1', 'R-2'])]
    await open(server, rows)
    await give()
    const twice = (): readonly HTMLSelectElement[] => [
      ...dialog().querySelectorAll<HTMLSelectElement>('.import-asked select'),
    ]
    const answer = async (at: number, value: string): Promise<void> => {
      const box = twice()[at]
      if (box === undefined) throw new Error('not asked')
      act(() => {
        box.value = value
        box.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await settle()
    }
    await answer(0, 'north.report')
    await answer(1, 'south.report')
    await press('Karşılaştır')
    act(() => root?.unmount())
    await open(server, rows)
    await give()
    expect(twice().map(({ value }) => value)).toEqual(['', ''])
    expect(said()).toContain('Geçen sefer: North, Report no')
    expect(said()).toContain('Geçen sefer: South, Report no')
    await press('Karşılaştır')
    expect(said()).toContain('Birden çok kez geçen her başlığın yerini seçin.')
    await answer(0, 'south.report')
    await answer(1, 'north.report')
    await press('Karşılaştır')
    expect(title()).toBe('Karşılaştırma')
  })

  it('lets the person choose where several mappings have its headings', async () => {
    const server = fakeServer()
    await before(server)
    const [one] = [...server.kept.values()]
    if (one === undefined) throw new Error('nothing kept')
    server.kept.set('other', { ...one, id: 'other', name: 'other.xlsx' })
    await open(server, [HEAD, ...trees(2)])
    await give()
    expect(said()).toContain('Bu başlıklarla birden çok eşleme saklı.')
    expect(tables()).toEqual([])
    await press('Karşılaştır')
    expect(said()).toContain('Önce bu dosyanın eşlemesini seçin.')
    const name = [...dialog().querySelectorAll('button')].find(({ textContent }) =>
      textContent.startsWith('other.xlsx, son kullanım:'),
    )?.textContent
    await press(name ?? '')
    expect(title()).toBe('Karşılaştırma')
    expect(said()).toContain('Bu dosya tanındı: other.xlsx.')
  })

  it('keeps the focus in the window when none of several mappings is the one', async () => {
    const server = fakeServer()
    await before(server)
    const [one] = [...server.kept.values()]
    if (one === undefined) throw new Error('nothing kept')
    server.kept.set('other', { ...one, id: 'other', name: 'other.xlsx' })
    await open(server, [HEAD, ...trees(2)])
    await give()
    button('Hiçbiri, yeniden eşleyeceğim').focus()
    await press('Hiçbiri, yeniden eşleyeceğim')
    expect(tables()).toEqual([HEAD])
    expect(document.activeElement).toBe(dialog().querySelector('h2'))
  })

  it('goes on where the mapping is not kept, and says so', async () => {
    const server = fakeServer({ trouble: (what) => (what === 'keep' ? 'forbidden' : null) })
    await toCompared(server, [HEADINGS, ...trees(2)])
    expect(title()).toBe('Karşılaştırma')
    expect(said()).toContain('Eşleme saklanamadı. Yükleme sürer')
    await press('2 kaydı yaz')
    expect(title()).toBe('Yükleme bitti')
  })
})

describe('a column that is not filled in from here', () => {
  it('is said to be so in the list and cannot be chosen', async () => {
    const { columns } = SETUP.table
    const shut = columns.find(({ write }) => write?.required === false)
    const table = {
      ...SETUP.table,
      columns: columns.map((one) => {
        const { write, ...rest } = one
        return one === shut && write !== undefined ? rest : one
      }),
    }
    await open(
      fakeServer(),
      [
        ['NO', 'WHATEVER'],
        ['A-1', 'x'],
      ],
      { table },
    )
    await give()
    const said = `${shut?.name.tr ?? ''} (buradan yazılamaz)`
    const options = [...dialog().querySelectorAll('option')]
    const told = options.filter(({ textContent }) => textContent === said)
    expect(told.length).toBeGreaterThan(0)
    expect(told.every(({ disabled }) => disabled)).toBe(true)
    expect(options.some(({ disabled }) => !disabled)).toBe(true)
  })
})

describe('texts that are no option of their list', () => {
  const KIND = 4
  const withKinds = (...kinds: readonly string[]): Rows => [
    HEADINGS,
    ...trees(kinds.length).map((row, at) => row.with(KIND, kinds[at] ?? null)),
  ]
  const asked = (): readonly string[] =>
    [...dialog().querySelectorAll('.import-asked tbody tr')].map((row) =>
      [...row.querySelectorAll('th, td:not(:last-child)')]
        .map(({ textContent }) => textContent)
        .join(' '),
    )
  const meanings = (): readonly string[] => {
    const used = [...dialog().querySelectorAll('details')].find(
      (one) => one.querySelector('summary')?.textContent === 'Dosyadaki yazımların karşılıkları',
    )
    return used?.open === true
      ? [...used.querySelectorAll('li')].map(({ textContent }) => textContent)
      : []
  }
  const box = (text: string): HTMLSelectElement | null =>
    dialog().querySelector(`select[aria-label="“${text}”: programdaki seçenek"]`)

  it('are asked before the comparison, marked while they are open, and not asked the next time', async () => {
    const server = fakeServer()
    await toCompared(server, withKinds('O', 'O', 'kayın', 'Pine'))
    expect(title()).toBe('Hangi sütun nereye yazılsın?')
    expect(said()).toContain('Kind tr: bu yazımlar hangi seçenek?')
    expect(asked()).toEqual(['O 2', 'kayın 1'])
    expect(box('O')?.value).toBe('')
    expect(document.activeElement).toBe(box('O'))
    expect([...(box('O')?.options ?? [])].map(({ textContent }) => textContent)).toEqual([
      ...['Seçin…', 'Oak', 'Pine', 'Olduğu gibi kalsın, kırmızı dursun'],
    ])
    await pick('“O”: programdaki seçenek', 'oak')
    await press('Karşılaştır')
    expect(title()).toBe('Hangi sütun nereye yazılsın?')
    expect(said()).toContain('Cevaplanmamış soru var.')
    expect([box('O')?.ariaInvalid, box('kayın')?.ariaInvalid]).toEqual(['false', 'true'])
    await pick('“kayın”: programdaki seçenek', '-')
    await press('Karşılaştır')
    expect(title()).toBe('Karşılaştırma')
    const used = [
      'O = Oak (2 hücre) Kind tr',
      'kayın = olduğu gibi kalır, kırmızı durur (1 hücre) Kind tr',
    ]
    expect(meanings()).toEqual(used)
    act(() => root?.unmount())

    await open(server, withKinds('O', 'O', 'kayın', 'P'))
    await give()
    expect(title()).toBe('Hangi sütun nereye yazılsın?')
    expect(asked()).toEqual(['P 1'])
    expect(said()).toContain('1 sütun ya da yazım var.')
    await press('Eşlemeyi düzelt')
    expect(asked()).toEqual(['O 2', 'kayın 1', 'P 1'])
    expect(box('kayın')?.value).toBe('-')
    await pick('“P”: programdaki seçenek', 'pine')
    await press('Karşılaştır')
    expect(title()).toBe('Karşılaştırma')
    act(() => root?.unmount())

    await open(server, withKinds('O', 'O', 'kayın', 'P'))
    await give()
    expect(title()).toBe('Karşılaştırma')
    // What is remembered is said as well, and is corrected from here.
    expect(meanings()).toEqual([...used, 'P = Pine (1 hücre) Kind tr'])
    expect(button('Eşlemeyi düzelt').disabled).toBe(false)
  })

  it('are too many in a column that is likely the wrong one: it is said, and holds nobody up', async () => {
    const all = Array.from({ length: 21 }, (_, i) => `not ${String(i)}`)
    await toCompared(fakeServer(), withKinds(...all))
    expect(title()).toBe('Hangi sütun nereye yazılsın?')
    expect(asked()).toEqual([])
    expect(said()).toContain('Kind tr: seçenek listesinde olmayan 21 ayrı yazım var.')
    expect(document.activeElement?.textContent).toContain('eşlemeyi düzeltin')
    await press('Karşılaştır')
    expect(title()).toBe('Karşılaştırma')
  })
})
