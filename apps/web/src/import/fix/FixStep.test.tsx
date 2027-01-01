import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import type { RecordsClient } from '../../api/records-client.ts'
import { layOutGrids } from '../../grid/test-support.tsx'
import { translator } from '../../messages.ts'
import { flush, setupDom } from '../../test/harness.tsx'
import { ImportDialog } from '../ImportDialog.tsx'
import { bookOf, fakeServer, FILE, workHere, type FakeServer } from '../test-import.ts'
import type { RemoteWork } from '../work-port.ts'
import type { FixProposal } from './contract.ts'
import { DAY, good, GOOD, LATER, rowsOf, WIDE, type Cells } from './test-fixes.ts'

// "Düzeltme önerileri" in the window of an upload (decision 0034 §4b; X43, X44).

const getContainer = setupDom()
layOutGrids()
let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
})

const SWAPPED: Cells = [DAY, 'Ann', LATER, ...GOOD.slice(3)]
const TWO_PLACES: Cells = [null, null, 'Ann', 'Oak', LATER, ...GOOD.slice(5)]
const server = (): FakeServer => {
  const made = fakeServer()
  made.put('seed-1', 'seed', 'S-7')
  return made
}
const dialog = (): HTMLDialogElement => {
  const found = getContainer().querySelector('dialog')
  if (found === null) throw new Error('no window')
  return found
}
const said = (): string => dialog().textContent
const title = (): string | undefined => dialog().querySelector('h2')?.textContent
const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1) await flush()
}
const press = async (name: string): Promise<void> => {
  const found = [...dialog().querySelectorAll('button')].find(
    ({ textContent }) => textContent === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  act(() => {
    found.click()
  })
  await settle()
}
const boxes = (): readonly HTMLInputElement[] => [
  ...dialog().querySelectorAll<HTMLInputElement>('.import-fix input[type="checkbox"]'),
]
const table = (): readonly (readonly string[])[] =>
  [...dialog().querySelectorAll('.import-fix tr')].map((row) =>
    [...row.querySelectorAll('th, td')].map(({ textContent }) => textContent),
  )

async function opened(
  rows: readonly Cells[],
  at = server(),
  connect = (): RemoteWork => workHere(bookOf(rows)),
): Promise<FakeServer> {
  act(() => root?.unmount())
  root = createRoot(getContainer())
  act(() => {
    root?.render(
      <ImportDialog
        {...{ t: translator('tr'), locale: 'tr', projectId: 'p', person: 'me', title: 'Ağaçlar' }}
        records={{ imports: at.client, resolve: at.resolve } as unknown as RecordsClient}
        setup={WIDE}
        onClose={() => undefined}
        connect={connect}
      />,
    )
  })
  const box = dialog().querySelector<HTMLInputElement>('input[type="file"]')
  Object.defineProperty(box, 'files', { configurable: true, value: [FILE] })
  act(() => {
    box?.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
  return at
}

describe('the page of the proposals', () => {
  it('shows each with its rows before and after, and nothing is ticked', async () => {
    await opened(rowsOf(...good(8), SWAPPED, SWAPPED, SWAPPED, TWO_PLACES))
    await press('Karşılaştır')
    expect(title()).toBe('Düzeltme önerileri')
    expect(document.activeElement?.textContent).toBe('Düzeltme önerileri')
    expect(said()).toContain('Felled ile Keeper 1 tr yer değiştirmiş: 3 satır')
    expect(said()).toContain(
      '1 satırda Height tr sütunundaki değer başka bir sütuna ait görünüyor.',
    )
    expect(boxes().map(({ checked }) => checked)).toEqual([false])
    expect(dialog().querySelector('select')?.selectedOptions[0]?.textContent).toBe(
      'Olduğu yerde kalsın',
    )
    expect(table().slice(0, 3)).toEqual([
      [
        ...['Satır', 'Numara', 'Felled: dosyada', 'Düzeltilince'],
        ...['Keeper 1 tr: dosyada', 'Düzeltilince'],
      ],
      ['10', 'T9 F-1', 'Ann', '20.06.2026', '20.06.2026', 'Ann'],
      ['11', 'T10 F-1', 'Ann', '20.06.2026', '20.06.2026', 'Ann'],
    ])
    await press('3 satırın hepsini göster')
    expect(said()).toContain('T11')
    expect([...dialog().querySelectorAll('button')].map((one) => one.textContent)).toContain(
      'Hiçbirini taşımadan sürdür',
    )
  })

  it('moves what is ticked and where it is chosen, and the comparison says so', async () => {
    const at = await opened(rowsOf(...good(8), SWAPPED, TWO_PLACES))
    await press('Karşılaştır')
    act(() => {
      boxes()[0]?.click()
    })
    await settle()
    const list = dialog().querySelector<HTMLSelectElement>('.import-fix select')
    expect([...(list?.options ?? [])].map(({ textContent }) => textContent)).toEqual([
      ...['Olduğu yerde kalsın', 'Planted tr', 'Felled'],
    ])
    act(() => {
      if (list !== null) list.value = 'felled'
      list?.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await settle()
    await press('İşaretli 2 öneriyi uygula')
    expect(title()).toBe('Karşılaştırma')
    expect(said()).toContain('Onayladığınız taşımalar')
    expect(said()).toContain('1 satırda Height tr sütunundaki değer Felled sütununa taşındı.')
    await press('10 kaydı yaz')
    expect(title()).toBe('Yükleme bitti')
    expect([...at.trees.values()].at(-1)?.data).toMatchObject({ felled: '2026-06-20' })

    // The same file once more, when somebody has emptied one of them since.
    const last = [...at.trees.values()].at(-1)
    at.change(last?.id ?? '', { felled: undefined })
    await opened(rowsOf(...good(8), SWAPPED, TWO_PLACES), at)
    expect(title()).toBe('Düzeltme önerileri')
    expect(said()).toContain('Geçen sefer: Taşı')
    expect(said()).toContain('Geçen sefer: Felled')
    expect(boxes().map(({ checked }) => checked)).toEqual([false])
  })

  it('speaks of several places only where there are several', async () => {
    await opened(rowsOf(...good(8), TWO_PLACES))
    await press('Karşılaştır')
    expect(said()).toContain('Birden çok boş sütuna uyuyor. Yerini siz seçin.')
    const rows = rowsOf(...good(8), [DAY, null, LATER, 'Oak', LATER, ...GOOD.slice(5)])
    await opened(rows)
    await press('Karşılaştır')
    const options = [...dialog().querySelectorAll('select')].map((one) => one.options.length)
    expect(options).toEqual([2, 2])
    expect(said()).toContain('Yerini siz seçin.')
    expect(said()).not.toContain('Birden çok boş sütuna uyuyor')
  })

  it('leads to the columns where most of one is wrong', async () => {
    await opened(rowsOf(SWAPPED, SWAPPED, GOOD))
    await press('Karşılaştır')
    expect(said()).toContain('Felled sütununun çoğu uymuyor. Eşlemeyi düzeltin.')
    expect(boxes()).toEqual([])
    await press('Eşlemeyi düzelt')
    expect(title()).toBe('Hangi sütun nereye yazılsın?')
  })

  it('shows and asks a proposal of somebody else in the same way (X44)', async () => {
    const rows = rowsOf(...good(2), [DAY, LATER, 'Ann', 'Oak', null, null, 'S-7', '12'])
    const by = (id: string, from: string, to: string): FixProposal => ({
      ...{ id, origin: 'suggested', moves: [{ from, to }], choices: null },
      ...{ rows: [[2, 4]], count: 3, examples: [] },
    })
    const at = await opened(rows, server(), () => {
      const work = workHere(bookOf(rows))
      return new Proxy(work, {
        get: (_, name) =>
          name === 'findFixes'
            ? async () => {
                await work.suggestFixes([by('a', 'note', 'height'), by('b', 'note', 'tree')])
                return work.findFixes()
              }
            : (Reflect.get(work, name) as unknown),
      })
    })
    await press('Karşılaştır')
    expect(said()).toContain('1 satırda Note sütununda Height tr değeri var.')
    expect(boxes().map(({ checked }) => checked)).toEqual([false])
    act(() => {
      boxes()[0]?.click()
    })
    await settle()
    await press('İşaretli 1 öneriyi uygula')
    await press('3 kaydı yaz')
    expect([...at.trees.values()].at(-1)?.data).toMatchObject({ height: 12 })
  })
})
