import type { Page } from '@playwright/test'
import {
  boxOf,
  cardSection,
  choose,
  designer,
  editBox,
  field,
  grip,
  headingsIn,
  headingsOf,
  holdOver,
  insideOf,
  inTab,
  letGo,
  nameIt,
  openCard,
  openDesigner,
  pageOf,
  saveCard,
  storedCard,
  strip,
  summary,
  toSummary,
  WHOLE,
} from '../src/card-design.ts'
import { expect, test } from '../src/fixtures.ts'
import { anyCard, cardLog, fact, PHONE, tab, WIDE } from '../src/record-card.ts'
import { button } from '../src/screens.ts'
import { fingerOf, mouseOf, type Pointer } from '../src/table-layout.ts'

// A box of the card put elsewhere (decision 0032, 7c, Parça D): with the lists on its page, the mouse, the keys and a
// finger, and the same is saved by all of them (D12). Then the whole way on a phone, as in step 7 of the trial there.

test.use({ installationName: 'card-design-moves' })

const REST = ['Öteki bilgiler', 'Ek alanlar']
const LINKS = 'Bağlı olduğu kayıtlar'
const READY = {
  Genel: [LINKS, 'Yeri', 'Fabrication', 'Welders', 'Material', ...REST],
  NDT: ['NDT'],
}
/** One place down in its own tab, into the tab beside it, and to the top of the card. */
const SAVED = {
  Genel: ['Material', LINKS, 'Fabrication', 'Yeri', ...REST],
  NDT: ['Welders', 'NDT'],
}
type Name = 'Yeri' | 'Welders' | 'Material'
/** Where each of them goes. */
const MOVES: readonly {
  readonly box: Name
  readonly tab: 'Genel' | 'NDT'
  /** Of "Sırası". */
  readonly place: string
  /** What it is dragged onto: it goes above that. */
  readonly above: string
  readonly key: 'ArrowUp' | 'ArrowDown'
  /** Where it is after each press of the key, as it is said. */
  readonly on: readonly string[]
}[] = [
  {
    ...{ box: 'Yeri', tab: 'Genel', place: 'Fabrication başlığının altında', above: 'Welders' },
    ...{ key: 'ArrowDown', on: ['Genel sekmesinde 3 / 7'] },
  },
  {
    ...{ box: 'Welders', tab: 'NDT', place: 'En üstte', above: 'NDT', key: 'ArrowDown' },
    on: [...[5, 6, 7].map((n) => `Genel sekmesinde ${String(n)} / 7`), 'NDT sekmesinde 1 / 2'],
  },
  {
    ...{ box: 'Material', tab: 'Genel', place: 'En üstte', above: LINKS, key: 'ArrowUp' },
    on: [3, 2, 1].map((n) => `Genel sekmesinde ${String(n)} / 6`),
  },
]

/** What is said aloud at the end of the page. */
const isSaid = (page: Page, text: string): Promise<void> =>
  expect(designer(page).getByRole('status')).toHaveText(text)

const dragged =
  (pointerOf: (page: Page) => Pointer | Promise<Pointer>) =>
  async (page: Page): Promise<void> => {
    const pointer = await pointerOf(page)
    for (const { box, above, on } of MOVES) {
      await holdOver(page, pointer, box, above)
      await letGo(page, pointer, box, above)
      await isSaid(page, `${box}, ${on.at(-1) ?? ''}.`)
    }
  }
const WAYS: readonly {
  readonly way: string
  readonly who: string
  readonly options: object
  readonly move: (page: Page) => Promise<void>
}[] = [
  {
    ...{ way: 'with the lists on its page', who: 'Ada Örnek', options: WIDE },
    move: async (page) => {
      for (const { box, tab: to, place } of MOVES) {
        await editBox(page, box)
        await designer(page).getByLabel('Hangi sekmede').selectOption({ label: to })
        await designer(page).getByLabel('Sırası').selectOption({ label: place })
        await button(designer(page), 'Tamam').click()
        await expect(boxOf(page, box)).toBeFocused()
      }
    },
  },
  {
    ...{ way: 'with the mouse', who: 'Can Örnek', options: WIDE },
    move: dragged(mouseOf),
  },
  {
    ...{ way: 'with the keys: said and focused at every step', who: 'Ece Örnek', options: WIDE },
    move: async (page) => {
      for (const { box, key, on } of MOVES) {
        await grip(page, box).focus()
        for (const place of on) {
          await page.keyboard.press(key)
          await isSaid(page, `${box}, ${place}.`)
          await expect(grip(page, box)).toBeFocused()
          await expect(grip(page, box)).toBeInViewport({ ratio: WHOLE })
        }
      }
    },
  },
  {
    ...{ way: 'with a finger, 375 pixels wide', who: 'Efe Örnek', options: PHONE },
    move: dragged(fingerOf),
  },
]

for (const { way, who, options, move } of WAYS)
  test(`D12: the same three moves are saved the same, ${way}`, async ({
    visitor,
    installation,
  }) => {
    const log = await cardLog(visitor, installation, { name: who, options })
    const { page } = log.owner
    await openCard(page, log)
    const before = await storedCard(log)
    expect(headingsIn(before)).toEqual(READY)
    await openDesigner(page)
    await move(page)
    for (const name of ['Genel', 'NDT'] as const)
      await expect.poll(() => inTab(page, name)).toEqual(SAVED[name])

    // Of the three that were moved, and not of those they went past.
    await toSummary(page)
    await expect(summary(page).getByText(/^“.*” başlığı .*, .* durur\.$/)).toHaveText([
      '“Material” başlığı Genel sekmesinde yer değiştirir, en üstte durur.',
      '“Yeri” başlığı Genel sekmesinde yer değiştirir, “Fabrication” başlığının altında durur.',
      '“Welders” başlığı NDT sekmesine geçer, en üstte durur.',
    ])
    await saveCard(page)

    const after = await storedCard(log)
    expect(headingsIn(after)).toEqual(SAVED)
    expect(insideOf(after)).toEqual(insideOf(before))
    // And so it is on the card, but for what has nothing in it.
    await page.reload()
    const isOnCard = (name: string): boolean => name !== LINKS && name !== 'Ek alanlar'
    await expect.poll(() => headingsOf(page)).toEqual(SAVED.Genel.filter(isOnCard))
    await tab(anyCard(page), 'NDT').click()
    await expect.poll(() => headingsOf(page)).toEqual(SAVED.NDT)
  })

test('7: on a phone a new tab is made, a box is dragged into it with a finger, and all of it is taken back', async ({
  visitor,
  installation,
}) => {
  const log = await cardLog(visitor, installation, { name: 'Umut Örnek', options: PHONE })
  const { page } = log.owner
  await openCard(page, log)
  const before = await storedCard(log)
  const headings = await headingsOf(page)
  const NAME = 'Ölçü ve kontrol'

  await test.step('"Sekme ekle", with a first box and another one', async () => {
    await openDesigner(page)
    await button(designer(page), 'Sekme ekle').tap()
    await expect(pageOf(page)).toHaveText('Yeni sekme')
    await nameIt(page, 'Sekmenin adı', NAME)
    await nameIt(page, 'İlk başlığın adı', 'Ölçüler')
    await choose(page, ['Diameter', 'Wall thickness'])
    await button(designer(page), 'Bu sekmeye başka başlık ekle').tap()
    await expect(pageOf(page)).toHaveText('Yeni başlık')
    await nameIt(page, 'Başlığın adı', 'Gözle kontrol')
    await choose(page, ['VT oranı', 'VT result'])
    await button(designer(page), 'Başlığı ekle').tap()
    await expect(boxOf(page, 'Gözle kontrol')).toContainText('VT oranı, VT result')
    await button(designer(page), 'Tamam').tap()
    await expect.poll(() => inTab(page, NAME)).toEqual(['Ölçüler', 'Gözle kontrol'])
  })

  await test.step('Fabrication is dragged between the two', async () => {
    const finger = await fingerOf(page)
    await holdOver(page, finger, 'Fabrication', 'Gözle kontrol')
    await letGo(page, finger, 'Fabrication', 'Gözle kontrol')
    await expect.poll(() => inTab(page, NAME)).toEqual(['Ölçüler', 'Fabrication', 'Gözle kontrol'])
    await isSaid(page, `Fabrication, ${NAME} sekmesinde 2 / 3.`)
    await expect(field(boxOf(page, 'Fabrication'), 'Weld date')).toBeVisible()
  })

  await test.step('saved, the card opens on the new tab, with the three of them', async () => {
    await button(designer(page), 'Devam').tap()
    await expect(summary(page)).toContainText(`${NAME}, NDT sekmesinin yanında.`)
    await expect(summary(page)).toContainText(`“Fabrication” başlığı ${NAME} sekmesine geçer,`)
    await button(designer(page), 'Herkes için kaydet').tap()
    await expect(strip(page)).toContainText('1 sekme ve 2 başlık eklendi, 1 başlığın yeri değişti.')
    await expect(tab(anyCard(page), NAME)).toHaveAttribute('aria-selected', 'true')
    await expect(tab(anyCard(page), NAME)).toBeInViewport({ ratio: 1 })
    expect(await headingsOf(page)).toEqual(['Ölçüler', 'Fabrication', 'Gözle kontrol'])
    await expect(fact(cardSection(page, 'Ölçüler'), 'Diameter')).toHaveText('2 in')
    expect(headingsIn(await storedCard(log))[NAME]).toEqual([
      ...['Ölçüler', 'Fabrication', 'Gözle kontrol'],
    ])
  })

  await test.step('"Geri al": the card is as it was, and the server has it so', async () => {
    await button(strip(page), 'Geri al').tap()
    await expect(strip(page)).toContainText('Weld kartı eski haline döndü.')
    await expect(tab(anyCard(page), NAME)).toHaveCount(0)
    await tab(anyCard(page), 'Genel').tap()
    await expect.poll(() => headingsOf(page)).toEqual(headings)
    expect(await storedCard(log)).toEqual(before)
  })
})
