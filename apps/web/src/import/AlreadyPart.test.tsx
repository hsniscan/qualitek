import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { RecordsClient } from '../api/records-client.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { translator } from '../messages.ts'
import { flush, setupDom } from '../test/harness.tsx'
import { ImportDialog } from './ImportDialog.tsx'
import type { sessionOf } from './test-import.ts'
import { bookOf, fakeServer, FILE, STANDING, workHere, type FakeServer } from './test-import.ts'

// "Zaten var" in the window of an upload (decision 0034 §4, X27): one question for those that are one to one, a list
// for the others, and nothing that opens them all at once.

vi.setConfig({ testTimeout: 30_000 })
const getContainer = setupDom()
layOutGrids()
let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
})

const dialog = (): HTMLDialogElement => {
  const found = getContainer().querySelector('dialog')
  if (found === null) throw new Error('no window')
  return found
}
const said = (): string => dialog().textContent
const settle = async (): Promise<void> => {
  for (let i = 0; i < 4; i += 1) await flush()
}
const button = (name: string): HTMLButtonElement => {
  const found = [...dialog().querySelectorAll('button')].find((one) => one.textContent === name)
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
const press = async (name: string): Promise<void> => {
  act(() => {
    button(name).click()
  })
  await settle()
}
const list = (number: string): HTMLSelectElement => {
  const found = dialog().querySelector<HTMLSelectElement>(
    `select[aria-label="${number}: ne yapılsın?"]`,
  )
  if (found === null) throw new Error(`no list ${number}`)
  return found
}
const choose = async (number: string, value: string): Promise<void> => {
  act(() => {
    const box = list(number)
    box.value = value
    box.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
}
const optionsOf = (number: string): readonly string[] =>
  [...list(number).options].map(
    ({ textContent, disabled }) => `${textContent}${disabled ? ' (closed)' : ''}`,
  )

/** Trees of a list that knew no forests, each on a forest with the number of its region. */
const world = (more: Parameters<typeof fakeServer>[0] = {}, ...numbers: string[]): FakeServer => {
  const server = fakeServer(more)
  server.put('region-9', 'region', 'R-9')
  server.put('forest-9', 'forest', 'R-9')
  for (const tree of numbers)
    server.plant(`tree-${tree}`, { region: 'region-9', forest: 'forest-9', tree, kind: 'oak' })
  return server
}
const recordsOf = (server: FakeServer): RecordsClient =>
  ({
    imports: server.client,
    resolve: server.resolve,
    options: () => Promise.resolve({ ok: true, data: { options: [], hasMore: false } }),
  }) as unknown as RecordsClient
const toCompared = async (
  server: FakeServer,
  rows: Parameters<typeof sessionOf>[0],
): Promise<void> => {
  root = createRoot(getContainer())
  act(() => {
    root?.render(
      <ImportDialog
        {...{ locale: 'tr', onClose: vi.fn(), t: translator('tr') }}
        records={recordsOf(server)}
        {...{ projectId: 'p', person: 'me', setup: STANDING, title: 'Ağaçlar', resume: undefined }}
        connect={() => workHere(bookOf(rows))}
      />,
    )
  })
  await settle()
  const box = dialog().querySelector<HTMLInputElement>('input[type="file"]')
  Object.defineProperty(box, 'files', { configurable: true, value: [FILE] })
  act(() => {
    box?.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
  const missing = [...dialog().querySelectorAll('label')].find(({ textContent }) =>
    textContent.startsWith('Grove tr'),
  )
  act(() => {
    missing?.querySelector('input')?.click()
  })
  await settle()
  await press('Karşılaştır')
}
const WHOLE = ['Region', 'Forest', 'Tree no', 'Kind']

it('those that are one to one are answered with one question, and what changes is shown', async () => {
  const server = world({}, 'T1', 'T2')
  await toCompared(server, [WHOLE, ['R-9', 'F-1', 'T1', 'Oak'], ['R-9', 'F-1', 'T2', 'Oak']])
  expect(said()).toContain('Zaten var olabilir (2)')
  expect(said()).toContain('2 kayıt zaten var, Forest tr eklensin mi?')
  expect(said()).not.toContain('Tek tek cevaplayın')
  expect(button('0 kaydı yaz').disabled).toBe(true)
  await press('Evet, ekle')
  expect(said()).toContain('Farklı olanlar (2)')
  expect(button('Evet, ekle').ariaPressed).toBe('true')
  await press('Hayır, yazma')
  expect(said()).not.toContain('Farklı olanlar')
  await press('Evet, ekle')
  await press('2 kaydı yaz')
  expect(server.trees.size).toBe(2)
  expect(server.trees.get('tree-T1')?.data.forest).toBe('forest-1')
})

it('says that an answer was taken back where somebody has changed the record meanwhile', async () => {
  const server = world({ tellsSince: false }, 'T1', 'T2')
  await toCompared(server, [WHOLE, ['R-9', 'F-1', 'T1', 'Oak'], ['R-9', 'F-1', 'T2', 'Oak']])
  server.change('tree-T1', { forest: 'forest-2' })
  await press('Evet, ekle')
  expect(said()).toContain('Siz cevapladıktan sonra 1 kaydın numarası değişti')
  await press('2 kaydı yaz')
  expect(server.trees.get('tree-T1')?.data.forest).toBe('forest-2')
  expect(server.trees.get('tree-T2')?.data.forest).toBe('forest-1')
})

it('two rows of one record are answered one by one, and the second one is told why it cannot', async () => {
  const server = world({}, 'T1')
  await toCompared(server, [WHOLE, ['R-9', 'F-1', 'T1', 'Oak'], ['R-9', 'F-2', 'T1', 'Oak']])
  expect(said()).toContain('Tek tek cevaplayın (2)')
  expect(said()).toContain('Aynı Region tr içinde aynı numara var: r-9 / T1')
  // Nothing ticks all of them.
  expect(dialog().querySelector('input[aria-label="Hepsini işaretle"]')).toBeNull()
  const [first, second] = ['F-1 / T1', 'F-2 / T1'] as const
  expect(optionsOf(first)).toEqual([
    ...['Ne yapılsın? (closed)', 'Programdakine yaz: r-9 / T1', 'Ayrı kayıt', 'Yazma'],
  ])
  await choose(first, 'tree-T1')
  expect(list(first).value).toBe('tree-T1')
  expect(optionsOf(second)[1]).toBe('Programdakine yaz: r-9 / T1 (closed)')
  expect(said()).toContain('r-9 / T1 kaydına 2. satır yazılacak.')
  await choose(second, 'apart')
  await press('2 kaydı yaz')
  expect(server.trees.size).toBe(2)
})

it('whoever may not change the number is not offered to write into it', async () => {
  const server = world({ mayRenumber: false }, 'T1')
  await toCompared(server, [WHOLE, ['R-9', 'F-1', 'T1', 'Oak']])
  expect(optionsOf('F-1 / T1')).toEqual(['Ne yapılsın? (closed)', 'Ayrı kayıt', 'Yazma'])
})

it('a file without the link says so, and asks before it uses one that has the number already', async () => {
  const server = world()
  await toCompared(server, [
    ['Region', 'Tree no', 'Kind'],
    ['R-9', 'T1', 'Oak'],
    ['R-9', 'T2', 'Oak'],
  ])
  expect(said()).toContain('Dosyada Forest tr yok; Region tr onun yerine yazılacak.')
  expect(said()).toContain(
    'Programda Region tr ile aynı numaralı Forest tr var: R-9. 2 yeni satır ona bağlansın mı?',
  )
  expect(button('0 kaydı yaz').disabled).toBe(true)
  await press('Evet, bağla')
  await press('2 kaydı yaz')
  expect(server.trees.size).toBe(2)
})

it('a long list draws only what is in sight', async () => {
  const count = 1000
  const rows = Array.from({ length: count }, (_, i) => ['R-9', 'F-1', `T1-${String(i)}`, 'Oak'])
  const server = world({ mayRenumber: false }, ...rows.map(([, , tree]) => tree ?? ''))
  await toCompared(server, [WHOLE, ...rows])
  expect(said()).toContain('Tek tek cevaplayın (1.000)')
  const drawn = dialog().querySelectorAll('select').length
  expect(drawn).toBeGreaterThan(0)
  expect(drawn).toBeLessThan(60)
})
