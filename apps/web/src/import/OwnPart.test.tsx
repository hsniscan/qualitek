import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { CompareAnswer } from '../api/imports-schema.ts'
import type { RecordsClient } from '../api/records-client.ts'
import { bad, good } from '../export/test-export.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { translator } from '../messages.ts'
import { flush, setupDom } from '../test/harness.tsx'
import { ImportDialog } from './ImportDialog.tsx'
import { openHere } from './problems/test-problems.ts'
import { fakeServer, FILE, SETUP, workHere, type FakeServer } from './test-import.ts'
import { edited, openedMarks, ownServer, PATHS, type Cells } from './test-own.ts'

// A file of the table itself in the window of an upload (decision 0035 §5, §7).

vi.setConfig({ testTimeout: 30_000 })
const getContainer = setupDom()
layOutGrids()
let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
})

const COUNT = 5
const at = (path: string): number => PATHS.indexOf(path) + 1
const dialog = (): HTMLDialogElement => {
  const found = getContainer().querySelector('dialog')
  if (found === null) throw new Error('no window')
  return found
}
const said = (): string => dialog().textContent
const button = (name: string): HTMLButtonElement => {
  const found = [...dialog().querySelectorAll('button')].find(
    (one) => (one.getAttribute('aria-label') ?? one.textContent) === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
const settle = async (): Promise<void> => {
  for (let i = 0; i < 4; i += 1) await flush()
}
const press = async (one: HTMLElement): Promise<void> => {
  act(() => {
    one.click()
  })
  await settle()
}
const part = (title: string): HTMLElement => {
  const found = [...dialog().querySelectorAll('section')].find(
    (one) => one.querySelector('h3')?.textContent === title,
  )
  if (found === undefined) throw new Error(`no part ${title}`)
  return found
}
const boxes = (title: string): readonly HTMLInputElement[] => [
  ...part(title).querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
]
async function compared(
  change: (rows: Cells[]) => Cells[],
  {
    marks = {},
    before = () => undefined,
    isShut = false,
    turnsOwn = (answer) => answer,
    ...options
  }: NonNullable<Parameters<typeof fakeServer>[0]> & {
    readonly marks?: Parameters<typeof openedMarks>[1]
    readonly before?: (server: FakeServer) => void
    readonly isShut?: boolean
    /** What the answer to a row with its mark is instead. */
    readonly turnsOwn?: (answer: CompareAnswer) => CompareAnswer
  } = {},
): Promise<FakeServer> {
  const server = fakeServer(options)
  const file = await edited(COUNT, change)
  const own = ownServer(server, COUNT).client
  const client: typeof own = {
    ...own,
    compare: async (...asked) => {
      const answer = await own.compare(...asked)
      return answer.ok ? { ok: true, data: { rows: answer.data.rows.map(turnsOwn) } } : answer
    },
  }
  before(server)
  const records = {
    ...{ imports: client, resolve: server.resolve, options: server.options },
    exportOpen: (_: string, _type: string, asked: Parameters<typeof openedMarks>[0]) =>
      Promise.resolve(isShut ? bad('unknown_field') : good(openedMarks(asked, marks))),
    recordCount: () => Promise.resolve({ ok: true, data: { count: 0, stamp: 's' } }),
  } as unknown as RecordsClient
  root = createRoot(getContainer())
  act(() => {
    root?.render(
      <ImportDialog
        {...{ locale: 'tr', t: translator('tr'), records, setup: SETUP, onClose: vi.fn() }}
        {...{ projectId: 'p1', person: 'me', title: 'Ağaçlar' }}
        connect={() => workHere(() => openHere(file))}
      />,
    )
  })
  await settle()
  const input = dialog().querySelector<HTMLInputElement>('input[type="file"]')
  if (input === null) throw new Error('no file box')
  Object.defineProperty(input, 'files', { configurable: true, value: [FILE] })
  act(() => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  // Reading the file takes more than a turn of the page.
  await vi.waitFor(async () => {
    await settle()
    expect(said()).not.toContain('Dosya okunuyor')
  })
  if (!isShut) await press(button('Karşılaştır'))
  return server
}
const put =
  (...changes: readonly (readonly [number, string, Cells[number]])[]) =>
  (rows: Cells[]): Cells[] => {
    for (const [row, path, value] of changes) rows[row]?.splice(at(path), 1, value)
    return rows
  }

it('says when the file was made and what of it was changed', async () => {
  await compared(put([1, 'height', 90], [2, 'height', null]))
  expect(said()).toContain('Bu dosya 02.01.2027 günü bu tablodan aktarılmış.')
  expect(said()).toContain('2 satırda 2 hücre değiştirilmiş; 3 kayda dokunulmamış.')
  expect(button('1 kaydı yaz').disabled).toBe(false)
})

it('lists the values that were deleted, unticked, and says how many go and went', async () => {
  const server = await compared(put([1, 'height', 90], [2, 'height', null], [3, 'height', null]), {
    turnsOwn: (answer) =>
      answer.is === 'differs' && answer.row === 7
        ? {
            ...answer,
            clears: answer.clears?.map((one) => ({ ...one, isOfRule: true as const })),
            notCleared: [{ path: 'kind', why: 'required' }],
          }
        : answer,
  })
  const title = 'Sildiğiniz değerler (2)'
  expect(said()).not.toContain('Boş hücre hiçbir değeri silmez.')
  expect(said()).toContain('Dosyada sildiğiniz değerler ayrıca sorulur.')
  expect(part(title).textContent).toContain('istenmiyorsa 0 yazın')
  expect(said()).toContain('Sildiniz; bu alan boş olamaz, programda kalır.')
  expect(part('Farklı olanlar (1)')).toBeDefined()
  expect(boxes(title).map(({ checked }) => checked)).toEqual([false, false, false])
  await press(boxes(title)[1] as HTMLElement)
  expect(boxes(title)[0]?.indeterminate).toBe(true)
  await press(boxes(title)[0] as HTMLElement)
  await press(button('3 kaydı yaz, 2 değeri sil'))
  expect(said()).toContain('2 değer silindi.')
  expect(server.trees.get('tree-2')?.data.height).toBeUndefined()
})

it('has nothing to write of a file nobody has touched', async () => {
  await compared((rows) => rows)
  expect(said()).toContain('Hiçbir hücre değiştirilmemiş; 5 kayda dokunulmamış.')
  expect(button('0 kaydı yaz').disabled).toBe(true)
})

it('says why each cell is asked about, of its own', async () => {
  await compared(put([1, 'height', 90], [2, 'height', 91]), {
    marks: { closed: ['kind'] },
    before: (server) => {
      for (const i of [1, 2]) server.change(`tree-${String(i)}`, { height: 55 })
      server.change('tree-4', { kind: 'pine' })
    },
    turns: (answer) =>
      answer.is === 'differs' && answer.row === 6
        ? { ...answer, cells: answer.cells.map((one) => ({ ...one, sinceUnknown: true as const })) }
        : answer,
  })
  const title = 'Size sorulan hücreler: 3'
  const rows = [...part(title).querySelectorAll('tbody tr')].map(({ textContent }) => textContent)
  const why = [
    'Siz aktardıktan sonra programda değişmiş.',
    'Siz aktardıktan sonra programda değişip değişmediği bilinmiyor.',
    'Dosyada değiştirilip değiştirilmediği bilinmiyor.',
  ]
  expect(rows.map((text) => why.filter((one) => text.includes(one)))).toEqual(why.map((w) => [w]))
  expect(boxes(title).every(({ checked }) => !checked)).toBe(true)
})

it('asks of rows with another number, writes none of them without an answer, and all with one press', async () => {
  const server = await compared(put([1, 'tree', 'T-21'], [2, 'tree', 'T-22']))
  const title = 'Numarası değiştirilmiş satırlar: 2'
  expect(part(title).textContent).toContain('F-1 / T-1')
  expect(said()).toContain('Programdaki F-1 / T-1 da yerinde kalır.')
  expect(button('0 kaydı yaz').disabled).toBe(true)
  await press(button('Numarası değişti: F-1 / T-21'))
  expect(part('Numarası değiştirilmiş satırlar: 1').textContent).toContain('F-1 / T-2')
  expect(button('1 kaydı yaz').disabled).toBe(false)
  await press(button('Hepsinin numarası değişti: 1 satır'))
  await press(button('2 kaydı yaz'))
  expect(said()).toContain('Yükleme bitti')
  expect(['tree-1', 'tree-2'].map((id) => server.trees.get(id)?.data.tree)).toEqual([
    ...['T-21', 'T-22'],
  ])
})

it('offers a copy only as a new record, and a number that is taken only as that record', async () => {
  const server = await compared((rows) => [
    ...put([2, 'tree', 'T-3'], [2, 'height', 77])(rows),
    (rows[0] ?? []).with(at('tree'), 'T-8'),
  ])
  const copied = [...part('Kopyalanmış satırlar: 1').querySelectorAll('button')]
  expect(copied.map(({ textContent }) => textContent)).toEqual([
    ...['Hepsini yeni kayıt olarak aç', 'Yeni kayıt olarak aç'],
  ])
  const taken = [...part('Numarası başka bir kayda ait satırlar: 1').querySelectorAll('button')]
  expect(taken.map(({ textContent }) => textContent)).toEqual(['f-1 / T-3 kaydını değiştir'])
  await press(copied[0] as HTMLElement)
  await press(button('1 kaydı yaz'))
  expect(server.trees.size).toBe(COUNT + 1)
  expect(server.trees.get('tree-3')?.data.height).toBe(4)
})

it('asks about a column that was sorted by itself before any cell of it is ticked', async () => {
  await compared((rows) => {
    const values = rows.map((row) => row[at('height')] ?? null).toReversed()
    return rows.map((row, i) => row.with(at('height'), values[i] ?? null))
  })
  expect(said()).toContain('sütununda 4 değer satırlar arasında yer değiştirmiş görünüyor')
  expect(part('Yer değiştirmiş görünen hücreler: 4')).toBeDefined()
  expect(button('0 kaydı yaz').disabled).toBe(true)
  const right = [...dialog().querySelectorAll('label')].find(
    ({ textContent }) => textContent === 'Değerler doğru, yazılsın',
  )
  await press(right?.querySelector('input') as HTMLElement)
  expect(button('4 kaydı yaz').disabled).toBe(false)
})

it('ticks no row whose record is gone, one by one or all at once only with a yes', async () => {
  await compared(put([1, 'height', 90]), {
    marks: { gone: ['MARK-1', 'MARK-2'] },
    turns: (answer) =>
      answer.row === 5 || answer.row === 6
        ? ({
            ...{ row: answer.row, links: answer.links, texts: {}, many: [], kept: [], doubts: [] },
            ...{ is: 'new', party: null, similar: [], lost: true },
          } as never)
        : answer,
  })
  const title = 'Aktarılan kayıt artık yok ya da size açık değil: 2'
  expect(part(title).textContent).toContain('Yeni kayıt açılır')
  const [all, first, ...others] = boxes(title)
  expect([all, first, ...others].map((one) => one?.checked)).toEqual([false, false, false])
  await press(first as HTMLElement)
  expect(button('1 kaydı yaz').disabled).toBe(false)
  expect(boxes(title)[0]?.indeterminate).toBe(true)
  await press(all as HTMLElement)
  expect(button('2 kaydı yaz').disabled).toBe(false)
})

it('says why nothing is read where the marks cannot be opened', async () => {
  const server = await compared((rows) => rows, { isShut: true })
  expect(dialog().querySelector('[role="alert"]')?.textContent).toBeTruthy()
  expect(server.compares).toEqual([])
})

it('says why a number cannot be another one, and offers no button that does nothing', async () => {
  const shut = (row: number, kept: { path: string; text: string }[]) =>
    ({ canRenumber: false, kept, row }) as const
  const why = new Map([
    [5, shut(5, [{ path: 'keepers[0]', text: 'K-7' }])],
    [6, shut(6, [{ path: 'tree', text: 'T-22' }])],
    [7, shut(7, [])],
  ])
  const ofRows = (rows: Cells[]): Cells[] =>
    put([1, 'tree', 'T-21'], [2, 'tree', 'T-22'], [3, 'tree', 'T-23'])(rows)
  await compared(ofRows, {
    turnsOwn: (answer) => {
      const own = why.get(answer.row)
      return own === undefined || answer.is !== 'moved' ? answer : { ...answer, ...own }
    },
  })
  const title = 'Numarası değiştirilmiş satırlar: 3'
  const rows = [...part(title).querySelectorAll('tbody tr')].map(({ textContent }) => textContent)
  expect(rows[0]).toContain('Keeper 1 tr K-7 programda bağlı, yeni numaraya uymuyor.')
  expect(rows[1]).toContain('Ona bağlı başka bir kayıt eski numarada kalır.')
  expect(rows[2]).toContain('Bu numarayı siz değiştiremezsiniz.')
  expect(part(title).querySelector('.import-say-all')).toBeNull()
  expect(said()).not.toContain('Hepsinin numarası değişti')
})

it('says of a pasted row that it was added, and why it is not written', async () => {
  await compared((rows) => [...rows, (rows[0] ?? []).with(0, null).with(at('height'), 77)])
  expect(said()).toContain('1 satırı siz eklemişsiniz; bunlar numarasıyla eşleşir.')
  expect(said()).toContain('Dosyada aynı numara birden çok kez, farklı değerlerle geçiyor.')
  expect(button('0 kaydı yaz').disabled).toBe(true)
})
