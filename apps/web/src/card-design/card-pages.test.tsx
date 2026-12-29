import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { HALL, liftId, recordOf } from '../modules/test-lifts.ts'
import { named } from '../test/fixtures.ts'
import { click, fail, input, networkDown, ok } from '../test/harness.tsx'
import { DESIGN, field } from './test-card-design.ts'
import {
  alerts,
  ARRANGE,
  arrangeAll,
  boxes,
  buttonIn,
  card,
  check,
  choose,
  DESIGNS,
  escape,
  goTo,
  has,
  item,
  later,
  LIFT,
  openPanel,
  openSite,
  pageTitle,
  panel,
  press,
  REVERT,
  tabNow,
  words,
  write,
} from './test-card-pages.tsx'

// The pages of "Kartı düzenle" over a card, as a part of the site (decision 0032, 7c, Adım A3b): D8, D10, and those of
// D11 that can be done here.

vi.setConfig({ testTimeout: 30_000 })

const saved = (): Element | null => card()?.querySelector('.card-saved') ?? null
const question = (): Element | null =>
  document.querySelector('dialog.dialog, dialog:not(.filter-panel)')
const isAsked = (): boolean => words(question()).includes('Kart kaydedilmedi')

describe('the button on the card', () => {
  it('is there only where the answer of the card says so', async () => {
    const { now, server } = await openSite({ mayDesign: false })
    expect(card()).not.toBeNull()
    expect(has('Kartı düzenle', card())).toBe(false)
    now.mayDesign = true
    server.stamp = 'other rights'
    await click(buttonIn('Sonraki kayıt', card()))
    await later()
    expect(has('Kartı düzenle', card())).toBe(true)
  })
  it('opens the panel over the card, which stays where it is', async () => {
    const { api } = await openSite()
    expect(api.calledWith(DESIGNS)).toHaveLength(0)
    await openPanel()
    expect(panel()?.open).toBe(true)
    expect(pageTitle()).toBe('Kartı düzenle')
    expect(words(panel())).toContain('Buradaki değişiklik “Asansör” kartını herkeste değiştirir.')
    expect(card()).not.toBeNull()
    expect(document.activeElement?.textContent).toBe('Kartı düzenle')
  })
})

describe('the page of the card', () => {
  it('has every tab, its boxes, and what is hidden', async () => {
    await openSite({
      design: {
        ...DESIGN,
        tabs: DESIGN.tabs.map((tab, n) =>
          n > 0
            ? tab
            : { ...tab, boxes: tab.boxes.map((box, m) => (m === 1 ? { ...box, off: true } : box)) },
        ),
      },
    })
    await openPanel()
    expect(boxes()).toEqual([
      // What is in a closed one is not drawn: it is on nobody's card.
      ...['Yeri: hall shaft floor', 'Yapım: ', 'Alan doors: '],
      ...['Öteki bilgiler: load speed colour', 'Ek alanlar: paint', 'Alan checks: ', ': old_no'],
    ])
    const said = words(panel())
    for (const text of [
      ...['Genel sekmesi', 'Kontrol sekmesi', 'Yapım2 alan, herkes için kapalı'],
      ...['Alan doorstablo', 'Bütün olarak taşınır.', 'Karttan gizlenenler'],
      ...['3 alan, hiçbir başlığa konmayanlar', 'Projede eklenen sütunlar'],
    ])
      expect(said).toContain(text)
    expect(check('load').type).toBe('checkbox')
    expect(has('Sekme ekle')).toBe(true)
  })
  it('says how many are chosen, and hides them', async () => {
    await openSite()
    await openPanel()
    await choose('hall', 'load')
    const foot = (): string => words(panel()?.querySelector('.filter-panel-foot') ?? null)
    expect(foot()).toContain('2 alan seçildi')
    expect(has('Devam')).toBe(false)
    await press('Gizle')
    expect(foot()).toContain(
      '2 alan gizlendi. Şimdi sayfanın sonunda, “Karttan gizlenenler” altında.',
    )
    // They go on at the field that came behind the last one.
    expect(document.activeElement).toBe(check('speed'))
    expect(has('Devam')).toBe(true)
    expect(boxes()[0]).toBe('Yeri: shaft floor')
    expect(boxes().at(-1)).toBe(': old_no hall load')
    // Those that are hidden already are only brought back.
    await choose('hall')
    expect(buttonIn('Gizle').getAttribute('aria-disabled')).toBe('true')
    await goTo('Yapım')
    expect(boxes()[1]).toBe('Yapım: built maker hall')
    expect(foot()).toContain('1 alan taşındı. Şimdi Genel sekmesinde, Yapım başlığının altında.')
    expect(document.activeElement).toBe(check('load'))
  })
  it('goes on at the field before them where none comes behind, and at the box where none is left', async () => {
    await openSite()
    await openPanel()
    await choose('paint', 'old_no')
    await goTo('Yeri')
    expect(document.activeElement).toBe(check('colour'))
    const all = ['hall', 'shaft', 'floor', 'paint', 'old_no', 'built', 'maker', 'load', 'speed']
    await choose(...all, 'colour')
    await goTo('Yapım')
    expect(document.activeElement?.getAttribute('data-box')).toBe(DESIGN.tabs[0]?.boxes[1]?.id)
  })
  it('says nothing of hiding while it is asked where they go', async () => {
    await openSite()
    await openPanel()
    await choose('load')
    await press('Taşı')
    expect(buttonIn('Gizle').getAttribute('aria-disabled')).toBe('true')
    await press('Gizle')
    expect(words(panel()?.querySelector('.filter-panel-foot') ?? null)).not.toContain('gizlendi')
    expect(item('Yeri')).toBeDefined()
    expect(boxes().at(-1)).toBe(': old_no')
  })
  it('takes the second press on "Gizle" for nothing else', async () => {
    await openSite()
    await openPanel()
    await choose('load')
    await click(buttonIn('Gizle'))
    await click(buttonIn('Vazgeç'))
    expect(isAsked()).toBe(false)
    await later()
    await click(buttonIn('Vazgeç'))
    expect(isAsked()).toBe(true)
  })
  it('says of a box and a tab that are left empty that they go', async () => {
    await openSite({
      design: {
        ...DESIGN,
        tabs: [
          ...DESIGN.tabs,
          {
            id: 'tab-2',
            label: named('Tek'),
            boxes: [{ id: 'b2', label: null, fields: [field('one')] }],
          },
        ],
      },
    })
    await openPanel()
    await choose('one')
    await goTo('Yeri')
    expect(words(panel()).match(/Boş; kaydedince kalkar/g)).toHaveLength(2)
  })
})

describe('where they go', () => {
  it('lists every box that takes them, tab by tab, and says where they are', async () => {
    await openSite()
    await openPanel()
    await choose('load')
    await press('Taşı')
    const list = panel()?.querySelector('[role="menu"]') ?? null
    expect([...(list?.querySelectorAll('p, button') ?? [])].map(words)).toEqual([
      ...['1 alan hangi başlığın altına taşınsın?', 'Genel sekmesi', 'Yeri', 'Yapım'],
      ...['Öteki bilgilerşimdi burada', 'Ek alanlar', 'Genel’de yeni başlık…'],
      ...['Kontrol sekmesi', 'Kontrol sekmesinde yeni başlık…', 'Yeni sekme…'],
    ])
    expect(item('Öteki bilgiler').getAttribute('aria-disabled')).toBe('true')
    await click(item('Öteki bilgiler'))
    expect(panel()?.querySelector('[role="menu"]')).not.toBeNull()
  })
  it('takes the second press on "Taşı" for nothing else, and shows that it does', async () => {
    await openSite()
    await openPanel()
    await choose('load')
    await click(buttonIn('Taşı'))
    // What lies over the button by now.
    await click(panel()?.querySelector<HTMLElement>('.card-where-behind') ?? document.body)
    expect(item('Yapım').getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(item('Yeri'))
    await click(item('Yapım'))
    expect(boxes()[1]).toBe('Yapım: built maker')
    await later()
    expect(item('Yapım').getAttribute('aria-disabled')).toBe('false')
    await click(item('Yapım'))
    expect(boxes()[1]).toBe('Yapım: built maker load')
  })
  it('is gone through with the keyboard, and closed without closing the panel', async () => {
    await openSite()
    await openPanel()
    await choose('load')
    await press('Taşı')
    const key = (name: string): void => {
      act(() => {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
        )
      })
    }
    expect(document.activeElement).toBe(item('Yeri'))
    key('ArrowDown')
    expect(document.activeElement).toBe(item('Yapım'))
    key('End')
    expect(document.activeElement).toBe(item('Yeni sekme…'))
    key('ArrowDown')
    expect(document.activeElement).toBe(item('Yeri'))
    escape()
    await later()
    expect(panel()?.querySelector('[role="menu"]')).toBeNull()
    expect(pageTitle()).toBe('Kartı düzenle')
    expect(document.activeElement).toBe(buttonIn('Taşı'))
    expect(check('load').checked).toBe(true)
  })
})

describe('a new box, and a new tab', () => {
  it('makes a box in the tab, over "Öteki bilgiler" in the first one', async () => {
    await openSite()
    await openPanel()
    await choose('load', 'speed')
    await goTo('Genel’de yeni başlık…')
    expect(words(panel()?.querySelector('form') ?? null)).toContain('Alan load, Alan speed')
    expect(document.activeElement).toBe(input('Başlığın adı'))
    write('Başlığın adı', 'Ölçüler')
    await press('Tamam')
    expect(boxes().slice(3, 5)).toEqual(['Ölçüler: load speed', 'Öteki bilgiler: colour'])
    expect(words(document.activeElement)).toContain('Ölçüler')
    expect(words(panel())).toContain(
      '2 alan taşındı. Şimdi Genel sekmesinde, Ölçüler başlığının altında.',
    )
  })
  it('refuses a name beside its box: none, one that is there, and those of the card itself', async () => {
    await openSite()
    await openPanel()
    await choose('load')
    await goTo('Yeni sekme…')
    const wrong = async (tab: string, box: string): Promise<string> => {
      write('Sekmenin adı', tab)
      write('İlk başlığın adı', box)
      await press('Tamam')
      return alerts()
    }
    expect(await wrong('', '')).toBe('Sekmenin adını yazın.')
    expect(document.activeElement).toBe(input('Sekmenin adı'))
    expect(input('Sekmenin adı').getAttribute('aria-invalid')).toBe('true')
    expect(await wrong('kontrol', 'a')).toContain('bu adda bir sekme var')
    expect(await wrong('Geçmiş', 'a')).toContain('kartın kendi bölümlerinden')
    expect(await wrong('Yeni', 'Öteki bilgiler')).toContain('kartın kendi bölümlerinden')
    expect(document.activeElement).toBe(input('İlk başlığın adı'))
    expect(await wrong('Yeni', 'a'.repeat(61))).toBe('Ad en çok 60 harf olabilir.')
    expect(await wrong('Yeni', 'Yeri')).toBe('')
    expect(boxes()).toContain('Yeri: load')
    expect(words(panel())).toContain('Yeni sekmesi')
  })
})

describe('saving', () => {
  it('shows what it does first, and then the card in its new tab', async () => {
    const { asked, api } = await openSite({
      effect: {
        tabs: { added: [{ id: 't', label: named('Ölçü') }], removed: [], renamed: [], moved: [] },
        boxes: {
          ...{ removed: [], renamed: [], moved: [], closed: [], opened: [] },
          added: [{ id: 'b', label: named('Ölçüler'), tab: { id: 't', label: named('Ölçü') } }],
        },
        fields: { moved: [], shown: [], hidden: [field('paint')] },
      },
    })
    await openPanel()
    await arrangeAll()
    await press('Devam')
    expect(pageTitle()).toBe('Kaydetmeden önce')
    expect(asked().map(({ confirmed }) => confirmed)).toEqual([false])
    const cards = api.calledWith(LIFT).length
    await press('Herkes için kaydet')
    expect(asked().map(({ confirmed }) => confirmed)).toEqual([false, true])
    expect(asked()[1]?.tabs.at(-1)).toEqual({
      ...{ id: null, label: 'Ölçü' },
      boxes: [{ id: null, label: 'Ölçüler', fields: ['load', 'speed'] }],
    })
    expect(asked()[1]).toMatchObject({
      person: expect.any(String) as string,
      hidden: ['old_no', 'paint'],
    })
    expect(panel()).toBeNull()
    expect(api.calledWith(LIFT).length).toBeGreaterThan(cards)
    expect(tabNow()).toBe('Ölçü')
    expect(words(saved())).toBe(
      'Asansör kartı herkes için değişti.1 sekme ve 1 başlık eklendi, 1 alan karttan gizlendi.Geri al',
    )
    expect(card()?.contains(document.activeElement)).toBe(true)
    const heard = [...(card()?.querySelectorAll('[role="status"]') ?? [])].map(words)
    expect(heard).toContain('Asansör kartı herkes için değişti.')
  })
  it('stays in the tab they were in, though it has another id by then', async () => {
    await openSite()
    await click(card()?.querySelectorAll<HTMLElement>('[role="tab"]')[1] ?? document.body)
    expect(tabNow()).toBe('Kontrol')
    await openPanel()
    await choose('load')
    await press('Gizle')
    await press('Devam')
    await press('Herkes için kaydet')
    expect(tabNow()).toBe('Kontrol')
    await press('Geri al', saved())
    expect(words(saved())).toBe('Asansör kartı eski haline döndü.')
    expect(tabNow()).toBe('Kontrol')
  })
  it('is taken back on the card, or over the page once the card was closed', async () => {
    const { api } = await openSite()
    await openPanel()
    await choose('load')
    await press('Gizle')
    await press('Devam')
    await press('Herkes için kaydet')
    expect(saved()).not.toBeNull()
    const change = (): Element | null => panel()?.querySelector('.design-band.is-last') ?? null
    await press('Kartı kapat', card())
    expect(card()).toBeNull()
    // The step it was closed with is taken again.
    window.history.forward()
    await later()
    expect(card()).not.toBeNull()
    expect(saved()).toBeNull()
    await openPanel()
    expect(words(change())).toContain('Son değişiklik: Asansör kartı düzenlendi.')
    await press('Geri al')
    expect(api.calledWith(REVERT)).toHaveLength(1)
    expect(words(panel())).toContain('Asansör kartı eski haline döndü.')
    expect(change()).toBeNull()
  })
  it('is asked for again as the same one when no answer came', async () => {
    let isLost = true
    const { asked, api } = await openSite()
    const usual = api.routes.get(ARRANGE)
    api.routes.set(ARRANGE, (body) =>
      (body as { confirmed: boolean }).confirmed && isLost
        ? networkDown(body)
        : (usual?.(body) ?? networkDown(body)),
    )
    await openPanel()
    await choose('load')
    await press('Gizle')
    await press('Devam')
    await click(buttonIn('Herkes için kaydet'))
    await later(20_000)
    expect(alerts()).toContain('kaydedilip kaydedilmediği bilinmiyor')
    expect(buttonIn('Geri dön').getAttribute('aria-disabled')).toBe('true')
    escape()
    await later()
    expect(words(question())).toContain('Kapatırsanız karta yeniden bakın.')
    await press('Burada kal', question())
    isLost = false
    await press('Yeniden dene')
    expect(saved()).not.toBeNull()
    expect(
      new Set(
        asked()
          .filter((one) => one.confirmed)
          .map(({ id }) => id),
      ).size,
    ).toBe(1)
  })
  it('says what the server would not have, and keeps what they did', async () => {
    await openSite({}, { [ARRANGE]: fail(409, 'project_archived') })
    await openPanel()
    await choose('load')
    await press('Gizle')
    await press('Devam')
    expect(pageTitle()).toBe('Kartı düzenle')
    expect(alerts()).toBe('Bu proje arşivlendi. Arşivdeki projenin kartları değiştirilemez.')
    expect(boxes().at(-1)).toBe(': old_no load')
  })
  it('carries what they did over to a card that somebody else has changed meanwhile', async () => {
    const { now } = await openSite()
    await openPanel()
    await choose('load')
    await goTo('Yapım')
    const [general, checks] = DESIGN.tabs
    if (general === undefined || checks === undefined) throw new Error('no tabs')
    now.design = {
      ...{ ...DESIGN, baseVersionId: 'version-9' },
      tabs: [{ ...general, boxes: general.boxes.filter((_, n) => n !== 1) }, checks],
      hidden: [...DESIGN.hidden, field('built'), field('maker')],
    }
    await press('Devam')
    expect(alerts()).toContain('Siz bakarken bu kart değişti.')
    expect(alerts()).toContain('konamadı, şimdiki yerinde duruyor: Alan load.')
  })
})

describe('leaving', () => {
  const ways: readonly (readonly [string, () => Promise<void>])[] = [
    ['the cross', () => click(buttonIn('Kapat'))],
    [
      'Escape',
      () => {
        escape()
        return Promise.resolve()
      },
    ],
    [
      'the back button',
      () => {
        // The step is taken back before the page hears of it.
        window.history.back()
        return later()
      },
    ],
    [
      'a press beside it',
      () => {
        const own = panel()
        act(() => {
          own?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
          own?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
        })
        return Promise.resolve()
      },
    ],
    ['the button', () => click(buttonIn('Vazgeç'))],
  ]
  it.each(ways)('with %s asks first where something was arranged', async (_, leave) => {
    await openSite()
    await openPanel()
    await choose('load')
    await press('Gizle')
    await leave()
    await later()
    expect(isAsked()).toBe(true)
    await press('Burada kal', question())
    expect(boxes().at(-1)).toBe(': old_no load')
    await leave()
    await later()
    await press('Sil ve çık', question())
    expect(panel()).toBeNull()
    expect(card()).not.toBeNull()
  })
  it.each(ways)('with %s goes at once where nothing was', async (_, leave) => {
    await openSite()
    await openPanel()
    await leave()
    await later()
    expect(panel()).toBeNull()
    expect(card()).not.toBeNull()
  })
  it('has the browser ask when the page is closed', async () => {
    await openSite()
    await openPanel()
    const isHeld = (): boolean => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(isHeld()).toBe(false)
    await choose('load')
    await press('Gizle')
    expect(isHeld()).toBe(true)
  })
})

describe('what cannot be arranged', () => {
  it('says that it could not be read, and reads it again', async () => {
    const { api } = await openSite({}, { [DESIGNS]: fail(500, 'internal_error') })
    await openPanel()
    expect(alerts()).toBe('Kartın düzeni okunamadı.')
    api.routes.set(DESIGNS, ok(DESIGN))
    await press('Yeniden dene')
    expect(boxes()).toHaveLength(7)
  })
  it('says of an old project that nothing can be changed there', async () => {
    await openSite({ design: { ...DESIGN, isOutdated: true } })
    await openPanel()
    expect(words(panel())).toContain('eski sürümüyle kurulmuş')
    expect(boxes()).toEqual([])
    expect(has('Devam')).toBe(false)
  })
  it('keeps nothing that was read once they may not any more', async () => {
    const { api } = await openSite()
    await openPanel()
    await choose('load')
    await press('Gizle')
    api.routes.set(ARRANGE, fail(403, 'forbidden'))
    await press('Devam')
    expect(alerts()).toBe('Bu kartı artık düzenleyemezsiniz.')
    expect(words(panel())).not.toContain('Alan load')
    await press('Kapat')
  })
})

describe('the card of another type', () => {
  it('does not say what was done to the first one', async () => {
    await openSite()
    await openPanel()
    await choose('load')
    await press('Gizle')
    await press('Devam')
    await press('Herkes için kaydet')
    const link = [...(card()?.querySelectorAll<HTMLElement>('a') ?? [])].find(
      (one) => words(one) === 'H1',
    )
    await click(link ?? document.body)
    await later()
    expect(window.location.pathname).toContain(HALL)
    expect(saved()).toBeNull()
    expect(recordOf('lift', liftId(0))).toContain(liftId(0))
  })
})
