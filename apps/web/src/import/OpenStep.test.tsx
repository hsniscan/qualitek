import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RecordsClient } from '../api/records-client.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { translator, type Locale } from '../messages.ts'
import { flush, setupDom } from '../test/harness.tsx'
import { ImportDialog } from './ImportDialog.tsx'
import type { CellValue } from './read/contract.ts'
import { bookOf, fakeServer, FILE, OPENING, workHere, type FakeServer } from './test-import.ts'

// "Programda olmayanlar" in the window of an upload (decision 0034 §4; X25): what is said of each type, what is asked,
// and that nothing the person did not answer is opened.

vi.setConfig({ testTimeout: 30_000 })
const getContainer = setupDom()
layOutGrids()
let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
})

type Cells = readonly CellValue[]
const HEAD: Cells = [
  ...['Forest', 'Grove', 'Tree no', 'Planted', 'Kind', 'Keeper 1', 'Owner', 'Seed'],
]
const row = (
  number: number,
  { forest = 'F-9', keeper = 'K-1', owner = 'North Co', seed = null as string | null } = {},
): Cells => [
  ...[
    forest,
    `G${String(number)}`,
    `T${String(number)}`,
    { date: `2026-03-0${String((number % 9) + 1)}` },
  ],
  ...['Oak', keeper, owner, seed],
]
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
  const found = [...dialog().querySelectorAll('button')].find((one) => one.textContent === name)
  if (found === undefined) throw new Error(`no button ${name}`)
  act(() => {
    found.click()
  })
  await settle()
}
/** The parts follow each other with a pause between them. */
const written = async (): Promise<void> => {
  for (let i = 0; i < 40 && title() === 'Yazılıyor'; i += 1)
    await act(() => new Promise((done) => setTimeout(done, 50)))
}
const box = (label: string): HTMLInputElement | HTMLSelectElement => {
  const all = [...dialog().querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')]
  const found = all.find(
    (one) => one.ariaLabel === label || one.labels?.[0]?.textContent.startsWith(label),
  )
  if (found === undefined) throw new Error(`no box ${label}`)
  return found
}
const tick = async (label: string): Promise<void> => {
  act(() => {
    box(label).click()
  })
  await settle()
}
const give = async (label: string, value: string): Promise<void> => {
  const field = box(label)
  const kind = field instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement
  act(() => {
    Object.getOwnPropertyDescriptor(kind.prototype, 'value')?.set?.call(field, value)
    field.dispatchEvent(
      new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
    )
  })
  await settle()
}
async function toOpens(
  server: FakeServer,
  rows: readonly Cells[],
  locale: Locale = 'tr',
): Promise<void> {
  const records = {
    imports: server.client,
    resolve: server.resolve,
    options: () => Promise.resolve({ ok: true, data: { options: [], hasMore: false } }),
  } as unknown as RecordsClient
  root = createRoot(getContainer())
  act(() => {
    root?.render(
      <ImportDialog
        {...{ locale, records, t: translator(locale), setup: OPENING, onClose: vi.fn() }}
        {...{ projectId: 'p', person: 'me', title: 'Ağaçlar' }}
        connect={() => workHere(bookOf([HEAD, ...rows]))}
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
  await press(translator(locale)('import_compare'))
}

describe('what is not in the program', () => {
  it('is listed by type, opened together, and told of again before and after it is written', async () => {
    const server = fakeServer()
    await toOpens(server, [row(1), row(2, { seed: 'S-7' }), row(3), row(4)])
    expect(title()).toBe('Programda olmayanlar')
    expect(document.activeElement).toBe(dialog().querySelector('h2'))
    const heads = [...dialog().querySelectorAll('h3')].map((one) => one.textContent)
    expect(heads).toEqual(['Keeper tr (1)', 'Forest tr ve Grove tr', 'Seed tr (1)'])
    expect(said()).toContain('4 satır, 02.03.2026 ile 05.03.2026 arası')
    expect(said()).toContain('4 Grove tr')
    expect(said()).toContain('G1, G2, G3 ve 1 tane daha')
    expect(said()).toContain('Buradan açılmaz.')

    // What a new forest needs is asked once, and nothing goes on without it.
    await press('Devam')
    expect(title()).toBe('Programda olmayanlar')
    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe('Cevaplanmamış soru var.')
    const question = 'Açılacak 1 Forest tr kaydında “Survey tr” boş.'
    expect(document.activeElement).toBe(box(question))
    await give(question, 'S-1')
    await press('Devam')
    expect(title()).toBe('Karşılaştırma')
    expect(said()).toContain('Önce açılacaklar: 1 Forest tr, 4 Grove tr, 1 Keeper tr.')
    await press('10 kaydı yaz')
    await written()
    expect(title()).toBe('Yükleme bitti')
    expect(said()).toContain('10 kayıt eklendi')
    expect(said()).toContain('0 olduğu gibi kaldı')
  })

  it('says what a missing tick costs, and that a keeper may be missing', async () => {
    const server = fakeServer()
    await toOpens(server, [row(1), row(2)])
    await tick('Grove tr: hepsini aç')
    expect(said()).toContain('Grove tr: açılmayanlar yüzünden 2 satır yazılmaz')
    await tick('K-1: aç')
    expect(said()).toContain('Keeper tr: açılmayanların 2 satırı yazılır, açılmayan numara')
  })

  it('asks whether one that is written almost alike is the same, and whose one of two companies is', async () => {
    const server = fakeServer()
    server.put('old', 'keeper', 'K 01')
    await toOpens(server, [
      row(1),
      row(2, { keeper: 'K-2' }),
      row(3, { keeper: 'K-2', owner: 'South Co' }),
    ])
    expect((box('K-1: aç') as HTMLInputElement).checked).toBe(false)
    const same = box('K-1: aynı mı, ayrı mı?')
    expect([...same.children].map((one) => one.textContent)).toEqual([
      ...['Aynı mı, ayrı mı?', 'Aynı: K 01', 'Ayrı, aç', 'Açma'],
    ])
    await give('K-1: aynı mı, ayrı mı?', 'old')
    await give('Açılacak 1 Forest tr kaydında', 'S-1')
    await press('Devam')
    expect(document.activeElement).toBe(box('K-2: kime ait?'))
    await give('K-2: kime ait?', 'owner-2')
    await press('Devam')
    expect(title()).toBe('Karşılaştırma')
    await press('8 kaydı yaz')
    await written()
    const keepers = [...server.things.values()].filter(({ type }) => type === 'keeper')
    expect(keepers.map(({ id, title: name }) => (id === 'old' ? id : name))).toEqual(['old', 'K-2'])
    expect(keepers[1]?.data.firm).toBe('owner-2')
    expect(server.trees.values().next().value?.data['keepers[0]']).toBe('old')
  })

  it('names the roles that may open what this person may not, where they may be told', async () => {
    const closed = { keeper: [{ tr: 'Müdür', en: 'Manager' }], forest: null }
    await toOpens(fakeServer({ closed }), [row(1)], 'en')
    expect(title()).toBe('Not in the program yet')
    expect(said()).toContain('You cannot open these. These roles can: Manager')
    expect(said()).toContain('You may not open these.')
    expect(box('K-1: open').disabled).toBe(true)
    expect(box('Forest: open all').disabled).toBe(true)
    // It would stand on a forest that is not there.
    expect(said()).toContain('Grove: 1 rows are not written')
  })

  it('says of one whose number they may not write that they have no right to it', async () => {
    await toOpens(fakeServer({ codes: { keeper: 'field_read_only' } }), [row(1)])
    expect((box('K-1: aç') as HTMLInputElement).disabled).toBe(true)
    expect(said()).toContain('1 tanesi açılamaz: Bunu açma yetkiniz yok.')
  })

  it('draws only the rows in sight of a long list, and goes back to the columns', async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => row(i, { keeper: `KEEPER ${String(i)}x` }))
    await toOpens(fakeServer(), rows)
    expect(said()).toContain('Keeper tr (1.000)')
    const table = dialog().querySelector('table[aria-label="Keeper tr"]')
    expect(table?.getAttribute('aria-rowcount')).toBe('1001')
    expect(table?.querySelectorAll('tbody tr').length).toBeLessThan(60)
    await press('Geri dön')
    expect(title()).toBe('Hangi sütun nereye yazılsın?')
  })
})

describe('what stands first on the page', () => {
  it('opens a company only with its kind, and says who may not (X26)', async () => {
    const server = fakeServer()
    await toOpens(server, [row(1, { owner: 'East Co' })])
    expect(title()).toBe('Programda olmayanlar')
    expect(said()).toContain('Owner tr (1)')
    expect(said()).toContain('1 satır')
    // Nothing is chosen beforehand, and nothing besides is asked yet.
    expect(box('East Co: ne yapılsın?').value).toBe('')
    expect(said()).not.toContain('Keeper tr (1)')
    await give('East Co: ne yapılsın?', 'subcontractor')
    await press('Devam')
    expect([...server.parties.values()]).toMatchObject([{ name: 'East Co', kind: 'subcontractor' }])
    expect(said()).toContain('Keeper tr (1)')
    // It is a new page to the person: nothing on it is late, and it is read from its heading.
    expect(said()).not.toContain('Cevaplanmamış soru var.')
    expect(document.activeElement?.textContent).toBe('Programda olmayanlar')
    await press('Devam')
    expect(said()).toContain('Cevaplanmamış soru var.')

    act(() => root?.unmount())
    await toOpens(fakeServer({ mayOpenCompanies: false }), [row(1, { owner: 'East Co' })])
    expect(said()).toContain('Taraf açma yetkiniz yok.')
    expect(() => box('East Co: ne yapılsın?')).toThrow()
  })
  it('says that it is busy, closes what is chosen meanwhile, and asks before the page is left', async () => {
    const server = fakeServer()
    let release = (): void => undefined
    const openCompany = server.client.openCompany.bind(server.client)
    Object.assign(server.client, {
      openCompany: async (...all: Parameters<typeof openCompany>) => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return openCompany(...all)
      },
    })
    const isAsked = (): boolean => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    await toOpens(server, [row(1, { owner: 'East Co' })])
    await give('East Co: ne yapılsın?', 'subcontractor')
    expect(isAsked()).toBe(false)
    await press('Devam')
    expect(dialog().querySelector('[role="progressbar"]')?.ariaLabel).toBe('Taraf açılıyor')
    expect(box('East Co: ne yapılsın?').matches(':disabled')).toBe(true)
    const feet = [...dialog().querySelectorAll<HTMLButtonElement>('footer button')]
    expect(feet.map(({ disabled }) => disabled)).toEqual([true, true])
    expect(document.activeElement).toBe(dialog().querySelector('h2'))
    expect(isAsked()).toBe(true)
    release()
    await settle()
    expect(dialog().querySelector('[role="progressbar"]')).toBeNull()
    // Nothing is written yet, and the company is there.
    expect(isAsked()).toBe(true)
    await give('Açılacak 1 Forest tr kaydında', 'S-1')
    await press('Devam')
    await press('4 kaydı yaz')
    await written()
    expect(title()).toBe('Yükleme bitti')
    expect(isAsked()).toBe(false)
  })
  it('locks the one that is open where the next one is refused, and says why', async () => {
    const isRefused = (): boolean => server.asked.filter((what) => what === 'company').length > 1
    const server = fakeServer({
      trouble: (what) => (what === 'company' && isRefused() ? 'limit_reached' : null),
    })
    await toOpens(server, [row(1, { owner: 'East Co' }), row(2, { owner: 'West Co' })])
    await give('East Co: ne yapılsın?', 'subcontractor')
    await give('West Co: ne yapılsın?', 'subcontractor')
    await press('Devam')
    expect([...server.parties.values()].map(({ name }) => name)).toEqual(['East Co'])
    expect(() => box('East Co: ne yapılsın?')).toThrow()
    expect(said()).toContain('Açıldı, burada değiştirilemez. Yüklemeden vazgeçerseniz kapanır.')
    expect(box('West Co: ne yapılsın?').matches(':disabled')).toBe(false)
  })
  it('asks whether a name written almost alike is the same company', async () => {
    const server = fakeServer()
    await toOpens(server, [row(1, { owner: 'North Co Ltd' })])
    expect(box('North Co Ltd: ne yapılsın?').textContent).toContain('Aynı mı, ayrı mı?')
    await give('North Co Ltd: ne yapılsın?', 'owner-1')
    await press('Devam')
    expect(server.parties.size).toBe(0)
    expect(server.run()).toBeNull()
  })
  it('asks once whether a cell names several, and warns only where it does not (X27)', async () => {
    await toOpens(fakeServer(), [row(1, { keeper: 'K-14 / K-27' })])
    expect(said()).toContain('1 hücrede birden çok Keeper tr var. Örnek: K-14 / K-27.')
    expect(said()).toContain('Keeper tr (2)')
    expect(said()).not.toContain('Bu yazı birden çok numara olabilir.')
    await tick('Bölme, tek numara say')
    expect(said()).toContain('Keeper tr (1)')
    expect(said()).toContain('Bu yazı birden çok numara olabilir.')
  })
})
