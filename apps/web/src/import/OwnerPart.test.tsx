import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
import type { RecordsClient } from '../api/records-client.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { translator } from '../messages.ts'
import { flush, setupDom } from '../test/harness.tsx'
import { ImportDialog } from './ImportDialog.tsx'
import type { WorkSetup } from './sheet-work.ts'
import type { sessionOf } from './test-import.ts'
import {
  bookOf,
  fakeServer,
  FILE,
  HEADINGS,
  OWNED,
  SETUP,
  trees,
  workHere,
  type FakeServer,
} from './test-import.ts'

// Whose the records of a file are, and those of another company, in the window of an upload (decision 0034 §3, §4).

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
const button = (name: string): HTMLButtonElement => {
  const found = [...dialog().querySelectorAll('button')].find((one) => one.textContent === name)
  if (found === undefined) throw new Error(`no button ${name}`)
  return found
}
const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1) await flush()
}
const press = async (one: HTMLElement): Promise<void> => {
  act(() => {
    one.click()
  })
  await settle()
}
const box = (within: string): HTMLInputElement => {
  const found = [...dialog().querySelectorAll('label')].find((one) =>
    one.textContent.includes(within),
  )
  const input = found?.querySelector('input')
  if (input == null) throw new Error(`no box ${within}`)
  return input
}
const ownerList = (): HTMLSelectElement => {
  const found = [...dialog().querySelectorAll('label')].find((one) =>
    one.textContent.includes('Bütün belgeler kimin?'),
  )
  const list = found?.querySelector('select')
  if (list == null) throw new Error('nobody asks whose they are')
  return list
}
async function open(
  server: FakeServer,
  rows: Parameters<typeof sessionOf>[0],
  setup: WorkSetup,
): Promise<void> {
  const records = {
    ...{ imports: server.client, resolve: server.resolve, options: server.options },
    recordCount: () => Promise.resolve({ ok: true, data: { count: 0, stamp: 's' } }),
  } as unknown as RecordsClient
  root = createRoot(getContainer())
  act(() => {
    root?.render(
      <ImportDialog
        {...{ locale: 'tr', t: translator('tr'), records, setup, onClose: vi.fn() }}
        {...{ projectId: 'p', person: 'me', title: 'Ağaçlar' }}
        connect={() => workHere(bookOf(rows))}
      />,
    )
  })
  await settle()
  const file = dialog().querySelector<HTMLInputElement>('input[type="file"]')
  if (file === null) throw new Error('no file box')
  Object.defineProperty(file, 'files', { configurable: true, value: [FILE] })
  act(() => {
    file.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
}

it('asks whose they all are, suggests nobody, and writes what everybody sees only with a yes', async () => {
  const server = fakeServer({ company: null, isOwnerInKey: true, shares: ['owner-1'] })
  await open(server, [HEADINGS, ...trees(2)], OWNED)
  expect(ownerList().value).toBe('')
  expect([...ownerList().options].map(({ text }) => text)).toEqual([
    ...['Seçin…', 'north co', 'south co'],
  ])
  await press(button('Karşılaştır'))
  expect(said()).toContain('Dosyadaki satırların kimin olduğunu seçin.')
  expect(ownerList().getAttribute('aria-invalid')).toBe('true')
  expect(server.compares).toEqual([])
  act(() => {
    ownerList().value = 'owner-1'
    ownerList().dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
  await press(button('Karşılaştır'))
  expect(said()).toContain('Bu 2 belgeyi bütün taşeronlar görecek.')
  expect(button('2 kaydı yaz').disabled).toBe(true)
  await press(box('Onaylıyorum'))
  expect(button('2 kaydı yaz').disabled).toBe(false)
  await press(button('2 kaydı yaz'))
  expect(said()).toContain('2 kayıt eklendi')
})

it('shows what another company has under the number by itself, unticked, with both companies', async () => {
  const server = fakeServer()
  const there = { forest: 'forest-1', tree: 'T1', kind: 'oak', height: 7, owner: 'owner-1' }
  server.plant('a', there)
  const row = ['F-1', 'T1', null, 3, 'Oak', 'South Co']
  await open(server, [[...HEADINGS, 'Owner'], row], SETUP)
  await press(button('Karşılaştır'))
  const part = [...dialog().querySelectorAll('section')].find(
    (one) => one.querySelector('h3')?.textContent === 'Başka firmada kayıtlı (1)',
  )
  expect(part?.textContent).toContain('Programda north co, dosyada South Co')
  const boxes = [...(part?.querySelectorAll('input') ?? [])]
  expect(boxes.map(({ checked }) => checked)).toEqual([false, false, false])
  expect(said()).not.toContain('Farklı olanlar')
  expect(button('0 kaydı yaz').disabled).toBe(true)
  const [all] = boxes
  if (all !== undefined) await press(all)
  await press(button('1 kaydı yaz'))
  expect(server.trees.get('a')?.data).toMatchObject({ height: 3, owner: 'owner-2' })
})
