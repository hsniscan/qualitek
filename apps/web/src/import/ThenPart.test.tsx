import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView, ViewsClient } from '../api/views-client.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { translator } from '../messages.ts'
import { flush, setupDom } from '../test/harness.tsx'
import { createImportActs } from './ImportActs.tsx'
import { ImportDialog } from './ImportDialog.tsx'
import { rowsOf } from './problems/test-problems.ts'
import type { CellValue } from './read/contract.ts'
import type { WorkSetup } from './sheet-work.ts'
import { bookOf, FILE, workHere } from './test-import.ts'
import { THEN, TOP, TWICE, twoServer, UNTIL, type TwoServer } from './test-then.ts'

// The window over a file whose rows are trees, each with a permit linked to it (decision 0034 §6): one list of
// columns, two parts of one comparison, one button, one end.

vi.setConfig({ testTimeout: 30_000 })
const getContainer = setupDom()
layOutGrids()
let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  vi.unstubAllGlobals()
})

const dialog = (): HTMLDialogElement => {
  const found = getContainer().querySelector('dialog')
  if (found === null) throw new Error('no window')
  return found
}
const title = (): string | undefined => dialog().querySelector('h2')?.textContent
const said = (): string => dialog().textContent
const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1) await flush()
}
const press = async (name: string): Promise<void> => {
  const found = [...getContainer().querySelectorAll('button')].findLast(
    ({ textContent }) => textContent === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  act(() => {
    found.click()
  })
  await settle()
}
const main = (): string | undefined => dialog().querySelector('.button-primary')?.textContent
/** What stands under the name of one of the two. */
const part = (name: string): HTMLElement => {
  const all = [...dialog().querySelectorAll<HTMLElement>('.import-then')]
  const found = all.find((one) => one.querySelector('h3')?.textContent === name)
  if (found === undefined) throw new Error(`nothing is called ${name}`)
  return found
}
const countsIn = (name: string): readonly string[] =>
  [...part(name).querySelectorAll('.paste-counts li')].map(({ textContent }) => textContent)
const tickIn = async (within: string, label: string): Promise<void> => {
  const box = part(within).querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
  if (box === null) throw new Error(`no box ${label}`)
  act(() => {
    box.click()
  })
  await settle()
}
const list = (label: string): HTMLSelectElement => {
  const found = [...dialog().querySelectorAll('select')].find((one) => one.ariaLabel === label)
  if (found === undefined) throw new Error(`no list ${label}`)
  return found
}
const pick = async (label: string, value: string): Promise<void> => {
  act(() => {
    list(label).value = value
    list(label).dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
}

const NAMES: Readonly<Record<string, string>> = { 'owner-1': 'North Co', 'owner-2': 'South Co' }
const recordsOf = (server: TwoServer): RecordsClient =>
  ({
    imports: server.client,
    resolve: () => Promise.reject(new Error('not asked here')),
    options: (_: string, _type: string, { ids = Object.keys(NAMES) }: { ids?: string[] }) =>
      Promise.resolve({
        ok: true,
        data: {
          options: ids.map((id) => ({
            ...{
              id,
              label: NAMES[id] ?? (server.all.get(id)?.data.tree as string | undefined) ?? id,
            },
          })),
          hasMore: false,
        },
      }),
  }) as unknown as RecordsClient

async function open(
  server: TwoServer,
  rows: readonly (readonly CellValue[])[],
  setup: WorkSetup = TWICE,
): Promise<void> {
  act(() => root?.unmount())
  root = createRoot(getContainer())
  act(() => {
    root?.render(
      <ImportDialog
        {...{ locale: 'tr', onClose: vi.fn(), t: translator('tr'), records: recordsOf(server) }}
        {...{ projectId: 'p', person: 'me', setup, title: 'Ağaçlar' }}
        connect={() => workHere(bookOf(rows))}
      />,
    )
  })
  await settle()
  const box = dialog().querySelector<HTMLInputElement>('input[type="file"]')
  if (box === null) throw new Error('no file box')
  Object.defineProperty(box, 'files', { configurable: true, value: [FILE] })
  act(() => {
    box.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
}
const [TREE, PERMIT] = ['Tree tr', 'İzin']

describe('the window of a file with second records', () => {
  it('has one list of columns under two names, one button, and one end', async () => {
    const server = twoServer()
    await open(server, [TOP, ['T1', 'North', 2, 'P1', UNTIL], ['T2', 'South', 3, null, null]])
    const choices = list('Permit no: programdaki sütun')
    expect([...choices.querySelectorAll('optgroup')].map(({ label }) => label)).toEqual([
      ...[TREE, PERMIT],
    ])
    expect(choices.selectedOptions[0]?.textContent).toBe('Permit no tr')
    await press('Karşılaştır')
    expect(countsIn(TREE)[0]).toBe('2 yeni, eklenecek')
    expect(countsIn(PERMIT)[0]).toBe('1 yeni, eklenecek')
    expect(main()).toBe('3 kaydı yaz')
    expect(said()).toContain(`Yazılacak: 2 “${TREE}”, 1 “${PERMIT}”`)
    await press('3 kaydı yaz')
    expect(title()).toBe('Yükleme bitti')
    expect(countsIn(TREE)[0]).toBe('2 kayıt eklendi')
    expect(countsIn(PERMIT)[0]).toBe('1 kayıt eklendi')
    await press('Yüklemeyi geri al')
    await press('Yüklemeyi geri al')
    expect([title(), server.all.size]).toEqual(['Yükleme geri alındı', 0])
  })

  it('moves a column from one to the other, and says what is missing for the second ones', async () => {
    await open(twoServer(), [TOP, ['T1', 'North', 2, 'P1', UNTIL]])
    await pick('Permit no: programdaki sütun', '-')
    expect(said()).toContain('“Permit no tr” sütunu seçilmedi. “İzin” kayıtları yazılmayacak')
    await press('Karşılaştır')
    expect(dialog().querySelector('.import-then')).toBeNull()
    expect(said()).toContain('“İzin” kayıtları yazılmayacak')
    expect(main()).toBe('1 kaydı yaz')
    await press('Geri dön')
    await pick('Permit no: programdaki sütun', 'second permit')
    expect(said()).not.toContain('kayıtları yazılmayacak')
  })

  it('asks for a heading of the second ones that comes twice, and does not go on before', async () => {
    await open(twoServer(), [
      ['Tree no', 'Owner', 'Permit no', 'Permit no'],
      ['T1', 'North', 'P1', 'P1'],
    ])
    await press('Karşılaştır')
    expect(title()).toBe('Hangi sütun nereye yazılsın?')
    const asked = dialog().querySelector('.import-asked table')
    expect(asked?.querySelectorAll('select[aria-invalid="true"]')).toHaveLength(2)
    expect(dialog().querySelector('.paste-alert')?.textContent).toContain('yerini seçin')
  })

  it('is as ever without a column of them, and says who may not upload them', async () => {
    await open(twoServer(), [TOP.slice(0, 3), ['T1', 'North', 2]])
    await press('Karşılaştır')
    expect(dialog().querySelector('.import-then')).toBeNull()
    expect(said()).not.toContain(PERMIT)
    const closed = { ...TWICE.entry, then: { label: THEN.label, isClosed: true as const } }
    await open(twoServer(), [TOP.slice(0, 3), ['T1', 'North', 2]], {
      ...{ table: TWICE.table, context: TWICE.context, entry: closed },
    })
    expect(said()).toContain('“İzin” kayıtlarını yükleme yetkiniz yok.')
  })

  it('shows which wait, and counts them as soon as their tree is ticked', async () => {
    const server = twoServer()
    server.plant('tree', 'a', { tree: 'T1', owner: 'owner-2', height: 2 })
    await open(server, [TOP, ['T1', 'North', 2, 'P1', UNTIL]])
    await press('Karşılaştır')
    expect(part(TREE).textContent).toContain('Programda South Co, dosyada North')
    expect(part(PERMIT).textContent).toContain(`“${TREE}” kaydını bekleyenler (1)`)
    expect(dialog().querySelector<HTMLButtonElement>('.button-primary')?.disabled).toBe(true)
    await tickIn(TREE, 'Hepsini işaretle')
    expect(part(PERMIT).textContent).not.toContain('bekleyenler')
    expect(main()).toBe('2 kaydı yaz')
  })

  it('names both trees of a permit that is another one’s today, and ticks it as a whole', async () => {
    const server = twoServer()
    server.plant('tree', 'a', { tree: 'T1', owner: 'owner-1', height: 2 })
    server.plant('tree', 'b', { tree: 'T2', owner: 'owner-1', height: 2 })
    server.plant('permit', 'p', { permit: 'P1', until: '2028-01-01', of: 'b' })
    await open(server, [TOP, ['T1', 'North', 2, 'P1', UNTIL]])
    await press('Karşılaştır')
    await settle()
    const other = part(PERMIT)
    expect(other.textContent).toContain(`Başka “${TREE}” kaydına bağlı olanlar (1)`)
    const line = [...other.querySelectorAll('tbody tr')].find((one) =>
      one.textContent.includes('T2'),
    )
    expect(line?.textContent).toContain('T1')
    await tickIn(PERMIT, 'P1, Tree tr: dosyadaki değeri yaz')
    expect(other.querySelectorAll('tbody input:checked')).toHaveLength(2)
    await press('1 kaydı yaz')
    expect(server.links()).toEqual({ P1: 'T1' })
  })

  it('gives one file of what is not written, each row once with the reasons of both', async () => {
    const files: Blob[] = []
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: (file: Blob) => `blob:${String(files.push(file))}`,
        revokeObjectURL: () => undefined,
      }),
    )
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    const server = twoServer()
    server.plant('tree', 'a', { tree: 'T1', owner: 'owner-2', height: 2 })
    await open(server, [
      TOP,
      ['T1', 'North', '=1+1', 'P1', UNTIL],
      ['T2', 'North', { error: '#N/A' }, 'P2', null],
      ['T3', 'North', 2, 'P3', UNTIL],
      ['T4', 'North', 2, null, UNTIL],
    ])
    await press('Karşılaştır')
    await press('Yazılmayanları Excel olarak indir')
    const [file] = files
    if (file === undefined) throw new Error('no file')
    const rows = (await rowsOf(file)).map(({ cells }) => cells)
    expect(rows.map(([no]) => no)).toEqual(['Tree no', 'T1', 'T2', 'T4'])
    expect(rows[1]?.at(-1)).toContain('“İzin” yazılmadı: satırdaki “Tree tr” kaydı')
    expect(rows[2]?.at(-1)).toContain('Valid until tr')
    expect(rows[3]?.at(-1)).toContain('Numarası yok.')
  })

  it('says which of the two stopped, and goes on with that alone', async () => {
    let isBroken = true
    const server = twoServer({
      trouble: (what, type) =>
        what === 'chunk' && type === 'permit' && isBroken ? 'internal_error' : null,
    })
    await open(server, [TOP, ['T1', 'North', 2, 'P1', UNTIL]])
    await press('Karşılaştır')
    await press('2 kaydı yaz')
    expect(title()).toBe('Yükleme yarım kaldı')
    expect(said()).toContain(`“${TREE}” kayıtları yazıldı.`)
    expect(said()).toContain('“İzin” kayıtları yarım kaldı: 0 /')
    isBroken = false
    await press('Sürdür')
    expect(main()).toBe('1 kaydı yaz')
    await press('1 kaydı yaz')
    expect([title(), server.links()]).toEqual(['Yükleme bitti', { P1: 'T1' }])
    expect(server.sent.filter(({ type }) => type === 'tree')).toHaveLength(1)
  })

  it('says that the undoing broke between the two, and ends it from the same button', async () => {
    let isBroken = true
    const server = twoServer({
      trouble: (what, type) =>
        what === 'undo' && type === 'tree' && isBroken ? 'internal_error' : null,
    })
    await open(server, [TOP, ['T1', 'North', 2, 'P1', UNTIL]])
    await press('Karşılaştır')
    await press('2 kaydı yaz')
    await press('Yüklemeyi geri al')
    await press('Yüklemeyi geri al')
    expect(said()).toContain('“İzin” kayıtları geri alındı, “Tree tr” kayıtları daha alınmadı.')
    isBroken = false
    await press('Yüklemeyi geri al')
    await press('Yüklemeyi geri al')
    expect([title(), server.all.size]).toEqual(['Yükleme geri alındı', 0])
  })
})

it('sends whoever goes on with the second upload to the page it came from', async () => {
  const server = twoServer()
  await server.client.openRun('p', 'r', {
    ...{ person: 'me', type: 'permit', importId: 'permit_list', mappingId: null },
    ...{ fileName: 'trees.xlsx', fileHash: 'x', fileRows: 1 },
  })
  const { link, columns, entry, label, type } = THEN
  const rights = { canCreate: true, canUpdate: true }
  const view = {
    ...{ id: 'trees', label: { tr: 'Ağaçlar', en: 'Trees' }, saved: [] },
    ...{ recordType: 'tree', columns: TWICE.table.columns, lists: TWICE.table.lists },
    imports: {
      entries: [{ ...TWICE.entry, then: { label, type, entry, link, columns, rights } }],
      ...{ rights, others: [] },
    },
  } as unknown as TableView
  const views = {
    view: () => Promise.resolve({ ok: true, data: view }),
  } as unknown as Pick<ViewsClient, 'view'>
  const acts = createImportActs({
    ...{ t: translator('tr'), locale: 'tr', records: recordsOf(server), views },
    ...{ projectId: 'p', person: 'me', timeZone: 'Europe/Istanbul', tables: ['trees'] },
  })
  const run = { id: 'r', type: 'permit', status: 'writing', isStale: true } as const
  root = createRoot(getContainer())
  act(() => {
    root?.render(acts({ ...run, canResume: true, canUndo: true }, vi.fn()))
  })
  await press('Sürdür')
  expect(getContainer().textContent).toContain('Bu kayıtlar “Ağaçlar” sayfasından yüklendi.')
  expect(getContainer().querySelector('dialog')).toBeNull()
})
