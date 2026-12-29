import { describe, expect, it, vi } from 'vitest'
import { named } from '../test/fixtures.ts'
import { choose as pick, click, fail, input, ok, select } from '../test/harness.tsx'
import { DESIGN, EFFECT, field, nth } from './test-card-design.ts'
import {
  alerts,
  boxes,
  buttonIn,
  card,
  check,
  choose,
  DESIGNS,
  escape,
  has,
  later,
  openPanel,
  openSite,
  pageTitle,
  panel,
  press,
  words,
  write,
  type Site,
} from './test-card-pages.tsx'

// A box that is there already, as a whole (decision 0032, 7c, Parça B): closed and opened, named, put elsewhere, filled,
// removed. As a part of the site: D8, D10 and D11.

vi.setConfig({ testTimeout: 30_000 })

const [PLACE, MAKING, DOORS] = [nth('box', 1), nth('box', 2), nth('box', 3)]
const SWITCH = (name: string): string => `${name} başlığı kartta görünsün`
const isOpen = (name: string): boolean =>
  buttonIn(SWITCH(name)).getAttribute('aria-checked') === 'true'
const boxAt = (key: string): HTMLElement => {
  const found = panel()?.querySelector<HTMLElement>(`[data-box="${key}"]`)
  if (found == null) throw new Error(`no ${key}`)
  return found
}
const options = (label: string): readonly string[] =>
  [...select(label).options].map(({ text }) => text)
const chosenIn = (label: string): string => select(label).selectedOptions[0]?.text ?? ''
const foot = (): string => words(panel()?.querySelector('.filter-panel-foot') ?? null)
const question = (): Element | null => document.querySelector('dialog:not(.filter-panel)')
const opened = async (given: Partial<Site['now']> = {}): Promise<Site> => {
  const site = await openSite(given)
  await openPanel()
  return site
}
/** The boxes of the first tab as they are asked for, once "Devam" is pressed. */
const requested = async ({ asked }: Site): Promise<readonly unknown[]> => {
  await press('Devam')
  return asked().at(-1)?.tabs[0]?.boxes ?? []
}

describe('the switch of a box', () => {
  it('closes it for everybody: the box stays as one faint line, and is asked for closed', async () => {
    const site = await opened()
    expect(isOpen('Yapım')).toBe(true)
    await click(buttonIn(SWITCH('Yapım')))
    expect(isOpen('Yapım')).toBe(false)
    expect(boxes()[1]).toBe('Yapım: ')
    expect(boxAt(MAKING).className).toContain('is-faint')
    expect(words(boxAt(MAKING))).toContain('2 alan, herkes için kapalı')
    await click(buttonIn(SWITCH('Alan doors')))
    expect(words(boxAt(DOORS))).toContain('tablo, herkes için kapalı')
    expect(words(boxAt(DOORS))).not.toContain('Bütün olarak taşınır.')
    const asked = await requested(site)
    expect(asked[1]).toEqual({ id: MAKING, off: true, fields: ['built', 'maker'] })
    expect(asked[2]).toEqual({ id: DOORS, off: true, fields: ['doors'] })
    expect(asked[0]).toEqual({ id: PLACE, fields: ['hall', 'shaft', 'floor'] })
  })
  it('opens it again where it was, with what is in it', async () => {
    await opened()
    const before = boxes()
    await click(buttonIn(SWITCH('Yapım')))
    await click(buttonIn(SWITCH('Yapım')))
    expect(boxes()).toEqual(before)
    await press('Devam')
    expect(alerts()).toContain('değişen bir şey yok')
  })
  it('is on "Öteki bilgiler" too, which has no page and is not removed, and not on "Ek alanlar"', async () => {
    await opened()
    await click(buttonIn(SWITCH('Öteki bilgiler')))
    expect(words(boxAt('rest'))).toContain('3 alan, hiçbir başlığa konmayanlar, herkes için kapalı')
    expect(has(SWITCH('Ek alanlar'))).toBe(false)
    for (const name of ['Öteki bilgiler', 'Ek alanlar']) expect(has(`Düzenle: ${name}`)).toBe(false)
  })
  it('lets go of what was chosen in it: nobody sees that any more', async () => {
    await opened()
    await choose('built', 'load')
    expect(foot()).toContain('2 alan seçildi')
    await click(buttonIn(SWITCH('Yapım')))
    expect(foot()).toContain('1 alan seçildi')
  })
})

describe('"Bir yukarı" and "Bir aşağı"', () => {
  it('put the two that are always there elsewhere in the tab, and keep the focus', async () => {
    const site = await opened()
    await click(buttonIn('Öteki bilgiler başlığını taşı'))
    const down = buttonIn('Bir aşağı')
    down.focus()
    await click(down)
    expect(boxes().slice(3, 5)).toEqual(['Ek alanlar: paint', 'Öteki bilgiler: load speed colour'])
    expect(foot()).toContain('Öteki bilgiler, Genel sekmesinde 5 / 5.')
    const again = buttonIn('Bir aşağı')
    expect(document.activeElement).toBe(again)
    // It is the last one by now: nothing is done, and the focus is not lost.
    expect(again.getAttribute('aria-disabled')).toBe('true')
    await click(again)
    expect(boxes()[4]).toContain('Öteki bilgiler')
    for (let i = 0; i < 4; i += 1) await click(buttonIn('Bir yukarı'))
    expect(foot()).toContain('Öteki bilgiler, Genel sekmesinde 1 / 5.')
    expect(buttonIn('Bir yukarı').getAttribute('aria-disabled')).toBe('true')
    const asked = await requested(site)
    expect(asked.map((one) => (one as { id: string }).id)).toEqual([
      ...['rest', PLACE, MAKING, DOORS, 'custom'],
    ])
  })
})

describe('the page of a box', () => {
  it('has its name, its tab, its place, the switch, and every field by the box it is in', async () => {
    await opened()
    await press('Düzenle: Yapım')
    expect(pageTitle()).toBe('Başlığı düzenle')
    expect(words(panel())).toContain('Asansör kartı, Genel sekmesi')
    expect(input('Başlığın adı').value).toBe('Yapım')
    expect([chosenIn('Hangi sekmede'), chosenIn('Sırası')]).toEqual([
      ...['Genel', 'Yeri başlığının altında'],
    ])
    expect(options('Hangi sekmede')).toEqual(['Genel', 'Kontrol'])
    expect(options('Sırası')).toEqual([
      ...['En üstte', 'Yeri başlığının altında', 'Alan doors başlığının altında'],
      ...['Öteki bilgiler başlığının altında', 'Ek alanlar başlığının altında'],
    ])
    expect(isOpen('Yapım')).toBe(true)
    // Its own first, then the rest, then the others, and what is hidden; no table.
    expect(boxes().slice(1)).toEqual([
      ...['Yapım: built maker', 'Öteki bilgiler: load speed colour', 'Yeri: hall shaft floor'],
      ...['Ek alanlar: paint', 'Karttan gizlenenler: old_no'],
    ])
    expect(words(panel())).toContain('2 seçili')
    expect(words(panel())).toContain('şimdi bu başlıkta')
    expect([check('built').checked, check('load').checked]).toEqual([true, false])
    // The page is read before anything is typed.
    expect(words(document.activeElement)).toBe('Başlığı düzenle')
  })
  it('puts all of it on the card at once, and asks for no more than was changed', async () => {
    const site = await opened()
    await press('Düzenle: Yapım')
    write('Başlığın adı', 'İmalat')
    pick(select('Sırası'), 'rest')
    await choose('load', 'old_no')
    await click(check('maker'))
    await press('Tamam')
    expect(pageTitle()).toBe('Kartı düzenle')
    expect(boxes()).toEqual([
      ...['Yeri: hall shaft floor', 'Alan doors: ', 'Öteki bilgiler: speed colour maker'],
      ...['İmalat: built load old_no', 'Ek alanlar: paint', 'Alan checks: '],
    ])
    expect(document.activeElement).toBe(boxAt(MAKING))
    const asked = await requested(site)
    expect(asked[3]).toEqual({ id: MAKING, label: 'İmalat', fields: ['built', 'load', 'old_no'] })
    // No other name goes with it: nobody has changed one.
    expect(asked.filter((one) => 'label' in (one as object))).toHaveLength(1)
  })
  it('sends an added column that is let go of back to "Ek alanlar"', async () => {
    await opened()
    await press('Düzenle: Yapım')
    await choose('paint')
    await press('Tamam')
    expect(boxes()).toContain('Yapım: built maker paint')
    expect(boxes()).toContain('Ek alanlar: ')
    await press('Düzenle: Yapım')
    await click(check('paint'))
    await press('Tamam')
    expect(boxes()).toContain('Ek alanlar: paint')
  })
  it('takes it to another tab, where it is the last one until they say', async () => {
    const site = await opened()
    await press('Düzenle: Yapım')
    pick(select('Hangi sekmede'), nth('tab', 1))
    expect(words(panel())).toContain('Asansör kartı, Kontrol sekmesi')
    expect(chosenIn('Sırası')).toBe('Alan checks başlığının altında')
    pick(select('Sırası'), '')
    await press('Tamam')
    expect(boxes().slice(-3)).toEqual(['Yapım: built maker', 'Alan checks: ', ': old_no'])
    await press('Devam')
    expect(
      site
        .asked()
        .at(-1)
        ?.tabs[1]?.boxes.map(({ id }) => id),
    ).toEqual([...[MAKING, nth('box', 4)]])
  })
  it('of a table asks for no fields, and it cannot be removed', async () => {
    const site = await opened()
    await press('Düzenle: Alan doors')
    expect(has('Başlığı kaldır')).toBe(false)
    expect(panel()?.querySelectorAll('input[type="checkbox"]')).toHaveLength(0)
    expect(words(panel())).toContain('Altında bir tablo var.')
    write('Başlığın adı', 'Kapılar')
    expect(words(panel())).toContain('Kapatırsanız başlık ve altındakiler')
    await click(buttonIn(SWITCH('Kapılar')))
    expect(words(panel())).not.toContain('Kapatırsanız')
    await press('Tamam')
    const asked = await requested(site)
    expect(asked[2]).toEqual({ id: DOORS, label: 'Kapılar', off: true, fields: ['doors'] })
  })
  it('refuses a name beside its box, and keeps the page', async () => {
    await opened()
    await press('Düzenle: Yapım')
    const wrong = async (name: string): Promise<string> => {
      write('Başlığın adı', name)
      await press('Tamam')
      return alerts()
    }
    expect(await wrong(' ')).toBe('Başlığın adını yazın.')
    expect(document.activeElement).toBe(input('Başlığın adı'))
    expect(await wrong('yeri')).toContain('bu adda bir başlık var')
    expect(await wrong('Ek alanlar')).toContain('kartın kendi bölümlerinden')
    expect(await wrong('a'.repeat(61))).toBe('Ad en çok 60 harf olabilir.')
    // Its own name is its own.
    expect(await wrong('Yapım')).toBe('')
    expect(pageTitle()).toBe('Kartı düzenle')
  })
  it('leaves everything as it was with "Vazgeç", and goes back to the box', async () => {
    await opened()
    const before = boxes()
    await press('Düzenle: Yapım')
    await click(check('maker'))
    write('Başlığın adı', 'İmalat')
    await press('Vazgeç')
    expect(boxes()).toEqual(before)
    expect(document.activeElement).toBe(boxAt(MAKING))
  })
  it('asks before what was changed on it is lost, and closes at once where nothing was', async () => {
    await opened()
    await press('Düzenle: Yapım')
    await click(check('maker'))
    escape()
    await later()
    expect(words(question())).toContain('Kart kaydedilmedi')
    await press('Burada kal', question())
    expect(check('maker').checked).toBe(false)
    await press('Vazgeç')
    await press('Düzenle: Yapım')
    escape()
    await later()
    expect(panel()).toBeNull()
    expect(card()).not.toBeNull()
  })
  it('takes the second press on "Düzenle" for nothing on the page, but what is chosen from a list', async () => {
    await opened()
    await click(buttonIn('Düzenle: Yapım'))
    pick(select('Hangi sekmede'), nth('tab', 1))
    expect(chosenIn('Hangi sekmede')).toBe('Kontrol')
    await click(check('built'))
    await click(buttonIn(SWITCH('Yapım')))
    await click(buttonIn('Başlığı kaldır'))
    expect([pageTitle(), check('built').checked, isOpen('Yapım')]).toEqual([
      ...['Başlığı düzenle', true, true],
    ])
  })
})

describe('removing a box', () => {
  it('keeps what is in it on the card, among the rest', async () => {
    const site = await opened()
    await press('Düzenle: Yapım')
    await press('Başlığı kaldır')
    expect(pageTitle()).toBe('Kartı düzenle')
    expect(foot()).toContain('Başlık kaldırıldı: Yapım.')
    expect(boxes().slice(0, 3)).toEqual([
      ...[
        'Yeri: hall shaft floor',
        'Alan doors: ',
        'Öteki bilgiler: load speed colour built maker',
      ],
    ])
    const asked = await requested(site)
    expect(asked.map((one) => (one as { id: string }).id)).toEqual([
      ...[PLACE, DOORS, 'rest', 'custom'],
    ])
  })
})

describe('a box that goes with what was chosen in it', () => {
  it('leaves nothing chosen that nobody sees: "Devam" is there', async () => {
    await opened()
    await click(buttonIn(SWITCH('Öteki bilgiler')))
    await choose('built', 'maker')
    await press('Düzenle: Yapım')
    await press('Başlığı kaldır')
    expect(foot()).not.toContain('seçildi')
    expect([has('Devam'), has('Gizle')]).toEqual([true, false])
  })
})

describe('the summary of a box that went one up', () => {
  it('says that one, and not the one it went past', async () => {
    const general = { id: 'general', label: null }
    const rest = { id: 'rest', label: null, tab: general }
    // As the server has it, which is not told what was pressed.
    const moved = [
      { id: 'box_a', label: named('Alan doors'), tab: general, from: general, after: rest },
    ]
    const site = await opened({ effect: { boxes: { ...EFFECT.boxes, moved } } })
    await click(buttonIn('Öteki bilgiler başlığını taşı'))
    await click(buttonIn('Bir yukarı'))
    expect((await requested(site)).map((one) => (one as { id: string }).id)).toEqual([
      ...[PLACE, MAKING, 'rest', DOORS, 'custom'],
    ])
    const said =
      '“Öteki bilgiler” başlığı Genel sekmesinde yer değiştirir, “Yapım” başlığının altında durur.'
    expect(words(panel())).toContain(said)
    expect(words(panel())).not.toContain('Alan doors')
    await press('Herkes için kaydet')
    expect(words(card()?.querySelector('.card-saved') ?? null)).toContain('1 başlığın yeri değişti')
  })
})

describe('a card that could not be read anew', () => {
  it('is not read again from the page of a box, but from the card', async () => {
    const { api, now } = await opened()
    await click(buttonIn(SWITCH('Yeri')))
    now.design = { ...DESIGN, baseVersionId: 'version-9' }
    api.routes.set(DESIGNS, fail(500, 'internal_error'))
    await press('Devam')
    expect(alerts()).toContain('Kartın düzeni okunamadı.')
    await press('Düzenle: Yapım')
    expect([alerts(), has('Yeniden dene')]).toEqual(['', false])
    await press('Vazgeç')
    api.routes.set(DESIGNS, ok(now.design))
    await press('Yeniden dene')
    expect([alerts(), isOpen('Yeri')]).toEqual(['', false])
  })
})

describe('"Başlık ekle"', () => {
  it('has the same page, with what was chosen in it, over "Öteki bilgiler"', async () => {
    const site = await opened()
    await choose('load')
    await press('Başlık ekle: Genel sekmesi')
    expect(pageTitle()).toBe('Yeni başlık')
    expect(document.activeElement).toBe(input('Başlığın adı'))
    expect(chosenIn('Sırası')).toBe('Alan doors başlığının altında')
    expect([check('load').checked, has('Başlığı kaldır')]).toEqual([true, false])
    await choose('hall')
    expect(foot()).toContain('2 bilgi seçildi')
    write('Başlığın adı', 'Ölçüler')
    await press('Başlığı ekle')
    // In the order of the card, as with "Taşı".
    expect(boxes()[3]).toBe('Ölçüler: hall load')
    expect(words(document.activeElement)).toContain('Ölçüler')
    expect((await requested(site))[3]).toEqual({
      ...{ id: null, label: 'Ölçüler', fields: ['hall', 'load'] },
    })
  })
  it('in another tab; and one that nothing is in says that it goes', async () => {
    await opened()
    await press('Başlık ekle: Kontrol sekmesi')
    expect(chosenIn('Hangi sekmede')).toBe('Kontrol')
    write('Başlığın adı', 'Boş')
    await press('Başlığı ekle')
    expect(words(panel())).toContain('Boş; kaydedince kalkar')
    await press('Devam')
    expect(alerts()).toContain('değişen bir şey yok')
  })
})

describe('somebody else changes the card meanwhile', () => {
  it('a new one that is closed meets an open one of its name: that is said', async () => {
    const { now } = await opened()
    await choose('load')
    await press('Başlık ekle: Genel sekmesi')
    write('Başlığın adı', 'Ölçüler')
    await click(buttonIn(SWITCH('Ölçüler')))
    await press('Başlığı ekle')
    const [general, checks] = DESIGN.tabs
    if (general === undefined || checks === undefined) throw new Error('no tabs')
    const theirs = { id: 'box_beef', label: named('Ölçüler'), fields: [field('key')] }
    now.design = {
      ...{ ...DESIGN, baseVersionId: 'version-9' },
      tabs: [{ ...general, boxes: [theirs, ...general.boxes] }, checks],
    }
    await press('Devam')
    expect(alerts()).toContain('adında bir başlık bu arada karta eklenmiş.')
    expect(alerts()).toContain('orada olduğu gibi açık ya da kapalı kalır: Ölçüler.')
    expect(alerts()).not.toContain('taşınamadı')
  })
  it('what was done to a box goes over, and one that is gone is named', async () => {
    const { now } = await opened()
    await click(buttonIn(SWITCH('Yeri')))
    await press('Düzenle: Yapım')
    write('Başlığın adı', 'İmalat')
    await press('Tamam')
    const [general, checks] = DESIGN.tabs
    if (general === undefined || checks === undefined) throw new Error('no tabs')
    now.design = {
      ...{ ...DESIGN, baseVersionId: 'version-9' },
      tabs: [{ ...general, boxes: general.boxes.filter((_, n) => n !== 1) }, checks],
      hidden: [...DESIGN.hidden, field('built'), field('maker')],
    }
    await press('Devam')
    expect(alerts()).toContain('Siz bakarken bu kart değişti.')
    expect(alerts()).toContain('onlara yaptığınız taşınamadı: Yapım.')
    await press('Geri dön')
    expect(isOpen('Yeri')).toBe(false)
  })
})

describe('once it is saved', () => {
  it('the strip counts what was closed and removed', async () => {
    const tab = { id: 'general', label: null }
    const at = (id: string, name: string): { id: string; label: ReturnType<typeof named> } => ({
      ...{ id, label: named(name) },
    })
    await opened({
      effect: {
        boxes: {
          ...EFFECT.boxes,
          closed: [{ ...at('a', 'Yeri'), tab, off: true }],
          removed: [{ ...at('b', 'Yapım'), tab }],
        },
      },
    })
    await click(buttonIn(SWITCH('Yeri')))
    await press('Devam')
    expect(words(panel())).toContain('Herkes için kapatılan başlıkYeri. Başlık da altındakiler de')
    await press('Herkes için kaydet')
    expect(words(card()?.querySelector('.card-saved') ?? null)).toContain(
      '1 başlık kaldırıldı, 1 başlık kapatıldı.',
    )
  })
})
