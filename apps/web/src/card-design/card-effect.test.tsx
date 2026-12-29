import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CardEffect } from '../api/card-design-client.ts'
import { translator } from '../messages.ts'
import { named } from '../test/fixtures.ts'
import { CardEffectPage } from './CardEffectPage.tsx'
import { countsText } from './card-text.ts'
import { cardDesignEn, cardDesignTr } from './messages-card-design.ts'
import type { TabsDone } from './moved-boxes.ts'
import { EFFECT, field } from './test-card-design.ts'

// The summary says what is done, and nothing else (decision 0032, D8).

const GENERAL = { id: 'general', label: null }
const REST = { id: 'rest', label: null, tab: GENERAL }
const PLACE = { id: 'place', label: named('Yeri'), tab: GENERAL }
const NEW_TAB = { id: 'new-tab', label: named('Kontrol') }
const PAPERS = { id: 'papers', label: named('Belge') }
const NEW = { id: 'new', label: named('Ölçüler'), tab: GENERAL }
const FIRST = { id: 'first', label: named('Gözle kontrol'), tab: NEW_TAB }
const { tabs, boxes, fields } = EFFECT

const NOTHING_DONE: TabsDone = { removed: new Set(), beside: [] }
const said = (
  more: Partial<CardEffect>,
  locale: 'tr' | 'en' = 'tr',
  done: TabsDone = NOTHING_DONE,
): readonly string[] => {
  const page = document.createElement('div')
  const effect = { ...EFFECT, ...more }
  page.innerHTML = renderToStaticMarkup(
    <CardEffectPage t={translator(locale)} {...{ locale, effect, done }} />,
  )
  return [...page.querySelectorAll('h3, p')].map(({ textContent }) => textContent)
}

describe('the summary', () => {
  it('says whose card changes and what stays, whatever is done', () => {
    expect(said({})).toEqual([
      ...['Kimin kartı değişir', '“Asansör” kartını gören herkesin; taşeron ve işveren dahil.'],
      'Değişmeyenler',
      'Kimin hangi bilgiyi görebildiği, “Roller” sayfasındaki gibi kalır. Öteki kayıtların kartı değişmez.',
    ])
    expect(said({ endsInstallUndo: true }).at(-1)).toContain('paket kurulumu artık geri alınamaz')
  })
  it('tells of new tabs and boxes with what goes into them', () => {
    const change = {
      tabs: { ...tabs, added: [NEW_TAB] },
      boxes: { ...boxes, added: [NEW, FIRST] },
      fields: {
        ...fields,
        moved: [
          { ...field('load'), from: REST, to: NEW },
          { ...field('rate'), from: REST, to: FIRST },
        ],
        shown: [{ ...field('old_no'), to: NEW }],
      },
    }
    const done = { ...NOTHING_DONE, beside: [{ label: named('Belge') }] }
    const all = said(change, 'tr', done)
    expect(all.slice(0, 5)).toEqual([
      'Yeni sekme',
      ...['Kontrol, Belge sekmesinin yanında. İçinde yeni başlık:', 'Gözle kontrol: Alan rate.'],
      ...['Yeni başlık', 'Ölçüler, Genel sekmesinde: Alan load, Alan old_no.'],
    ])
    expect(all).not.toContain('Yeri değişen alanlar')
    // With what was there already in it: that is told where boxes move.
    const only = said({ tabs: change.tabs }, 'tr', done)
    expect(only[1]).toBe('Kontrol, Belge sekmesinin yanında.')
    expect(said({ tabs: change.tabs }, 'en', done)[1]).toBe(
      'Kontrol (en), next to the tab Belge (en).',
    )
  })
  it('names the boxes of a tab that was removed with it, and not once more; and tells it from an empty one', () => {
    const change = {
      tabs: { ...tabs, removed: [NEW_TAB, PAPERS] },
      boxes: {
        ...boxes,
        moved: [
          { ...FIRST, tab: GENERAL, from: NEW_TAB, after: REST },
          { ...NEW, tab: GENERAL, from: NEW_TAB, after: FIRST },
          { ...PLACE, from: PAPERS, after: null },
        ],
      },
    }
    const all = said(change, 'tr', { ...NOTHING_DONE, removed: new Set(['new-tab']) })
    expect(all.slice(0, 6)).toEqual([
      ...['Kaldırılan sekme', 'Kontrol. Başlıkları Genel sekmesine geçer: Gözle kontrol, Ölçüler.'],
      ...['Yeri değişen başlıklar', '“Yeri” başlığı Genel sekmesine geçer, en üstte durur.'],
      ...['Kalkanlar', 'Boş kaldığı için kalkan sekme: Belge.'],
    ])
    // Its box was put into another tab afterwards: they have removed it all the same, and that is told on its own.
    const moved = [
      { ...FIRST, tab: { id: 'power', label: named('Güç') }, from: NEW_TAB, after: null },
    ]
    const elsewhere = { ...change, boxes: { ...boxes, moved } }
    const other = said(elsewhere, 'tr', { ...NOTHING_DONE, removed: new Set(['new-tab']) })
    expect(other.slice(0, 3)).toEqual(['Kaldırılan sekme', 'Kontrol.', 'Yeri değişen başlıklar'])
    expect(other[3]).toContain('Gözle kontrol')
    expect(other[5]).toBe('Boş kaldığı için kalkan sekme: Belge.')
  })
  it('tells apart what is hidden, and what then has no column anywhere', () => {
    const hidden = [field('load'), field('speed'), field('vt_no')]
    const all = said({ fields: { ...fields, hidden }, withoutColumn: [field('vt_no')] })
    expect(all.slice(0, 4)).toEqual([
      'Kartta gizlenen 3 alan',
      'Alan load, Alan speed, Alan vt_no.',
      'İçlerindeki bilgi silinmez, tabloda durur; gizlenen alana karttan yazılmaz.',
      'Hiçbir tabloda sütunu olmayanlar: Alan vt_no. Ne tabloda ne kartta görünürler; bu ekrandan yeniden gösterebilirsiniz.',
    ])
    // It is in no table: the summary does not say that it is.
    const [one] = [
      said({ fields: { ...fields, hidden: [field('a')] }, withoutColumn: [field('a')] }),
    ]
    expect(one[2]).toBe('İçindeki bilgi silinmez; gizlenen alana karttan yazılmaz.')
  })
  it('says that nobody sees what goes into a closed box, and that what leaves one is seen again', () => {
    const off = { ...PLACE, off: true as const }
    const into = said({
      fields: {
        ...fields,
        moved: [{ ...field('load'), from: REST, to: off }],
        shown: [{ ...field('old_no'), to: off }],
      },
      withoutColumn: [field('old_no')],
    })
    expect(into).toContain(
      'Alan load, Alan old_no. “Yeri” başlığı herkes için kapalı: içindeki alanlar kimsenin kartında görünmez.',
    )
    expect(into.join(' ')).toContain('Hiçbir tabloda sütunu olmayanlar: Alan old_no.')
    expect(into.join(' ')).not.toContain('yeniden görünen')
    const out = said({ fields: { ...fields, moved: [{ ...field('load'), from: off, to: REST }] } })
    expect(out.slice(0, 4)).toEqual([
      ...['Yeri değişen alanlar', '“Öteki bilgiler” başlığına (Genel sekmesi): Alan load.'],
      'Kapalı başlıktan çıkan alanlar',
      'Alan load. Görme yetkisi olan herkesin kartında yeniden görünürler.',
    ])
  })
  it('tells of what goes, what moves within its box, and what is shown again', () => {
    const all = said({
      tabs: { ...tabs, removed: [NEW_TAB] },
      boxes: { ...boxes, removed: [FIRST] },
      fields: {
        ...fields,
        moved: [{ ...field('hall'), from: PLACE, to: PLACE }],
        shown: [{ ...field('old_no'), to: PLACE }],
      },
    }).join('|')
    expect(all).toContain('“Yeri” başlığının içinde (Genel sekmesi): Alan hall.')
    expect(all).toContain(
      'Kartta yeniden görünen 1 alan|“Yeri” başlığına (Genel sekmesi): Alan old_no.',
    )
    expect(all).toContain('kalkan başlık: Gözle kontrol.|Boş kaldığı için kalkan sekme: Kontrol.')
  })
  it('says of a box that is closed that its place and what is in it stay, and tells it from hiding', () => {
    const all = said({
      boxes: { ...boxes, closed: [{ ...PLACE, off: true }], opened: [NEW] },
      fields: { ...fields, hidden: [field('load')] },
      withoutColumn: [field('hall'), field('load')],
    })
    expect(all.slice(0, 5)).toEqual([
      'Herkes için kapatılan başlık',
      'Yeri. Başlık da altındakiler de kimsenin kartında görünmez. Yeri ve içi durur; “Kartı düzenle”den açınca aynen gelir.',
      // Each where it is said why nobody sees it.
      'Hiçbir tabloda sütunu olmayanlar: Alan hall. Ne tabloda ne kartta görünürler; bu ekrandan yeniden gösterebilirsiniz.',
      ...[
        'Herkes için açılan başlık',
        'Ölçüler. Görme yetkisi olan herkesin kartında yeniden görünür.',
      ],
    ])
    expect(all).toContain('Kartta gizlenen 1 alan')
    expect(all.join(' ')).toContain('Hiçbir tabloda sütunu olmayanlar: Alan load.')
    expect(all.join(' ')).not.toContain('sonradan gelen')
  })
  it('says of "Öteki bilgiler" that what comes to it later is not on the card either', () => {
    expect(said({ boxes: { ...boxes, closed: [{ ...REST, off: true }] } })[1]).toContain(
      '“Öteki bilgiler” kapalıyken bu başlığa sonradan gelen alanlar da kartta görünmez.',
    )
  })
  it('says of a box that is removed where what was in it goes, and whether anybody sees it there', () => {
    const [custom, off] = [
      { ...REST, id: 'custom' },
      { ...REST, off: true as const },
    ]
    const gone = (to: typeof REST): readonly string[] =>
      said({
        boxes: { ...boxes, removed: [PLACE] },
        fields: {
          ...fields,
          moved: [
            ...['hall', 'shaft'].map((name) => ({ ...field(name), from: PLACE, to })),
            { ...field('paint'), from: PLACE, to: custom },
          ],
        },
      })
    expect(gone(REST).slice(0, 2)).toEqual([
      'Kaldırılan başlık',
      'Yeri. İçindeki 2 bilgi “Öteki bilgiler”e geçer. İçindeki 1 eklenmiş sütun “Ek alanlar”a geçer.',
    ])
    expect(gone(off)[1]).toContain(
      '“Öteki bilgiler” herkes için kapalı: oraya geçenler kimsenin kartında görünmez.',
    )
  })
  it('says what is called otherwise, a tab that is called after its box as well', () => {
    const all = said({
      tabs: { ...tabs, renamed: [{ ...NEW_TAB, was: named('Muayene') }] },
      boxes: {
        ...boxes,
        renamed: [
          { ...PLACE, was: named('Konum') },
          { ...NEW, was: null },
        ],
      },
    })
    expect(all.slice(0, 4)).toEqual([
      ...['Adı değişenler', '“Konum” başlığının yeni adı: “Yeri”.'],
      ...[
        'Adı olmayan bir başlığa ad verilir: “Ölçüler”.',
        '“Muayene” sekmesinin yeni adı: “Kontrol”.',
      ],
    ])
  })
  it('says where a box goes: to another tab, or elsewhere in its own', () => {
    const all = said({
      boxes: {
        ...boxes,
        moved: [
          { ...FIRST, from: GENERAL, after: null },
          { ...PLACE, from: GENERAL, after: REST },
        ],
      },
    })
    expect(all.slice(0, 3)).toEqual([
      'Yeri değişen başlıklar',
      '“Gözle kontrol” başlığı Kontrol sekmesine geçer, en üstte durur.',
      '“Yeri” başlığı Genel sekmesinde yer değiştirir, “Öteki bilgiler” başlığının altında durur.',
    ])
  })
  it('says where a tab goes', () => {
    const moved = [
      { ...NEW_TAB, after: GENERAL },
      { id: 'papers', label: named('Belge'), after: NEW_TAB },
    ]
    expect(said({ tabs: { ...tabs, moved } }).slice(0, 3)).toEqual([
      ...['Yeri değişen sekmeler', '“Kontrol” sekmesi Genel sekmesinin yanına geçer.'],
      '“Belge” sekmesi Kontrol sekmesinin yanına geçer.',
    ])
    const effect = { ...EFFECT, tabs: { ...tabs, moved } }
    expect(countsText(effect, 'tr')).toBe('2 sekmenin yeri değişti.')
    expect(countsText({ ...effect, tabs: { ...tabs, moved: moved.slice(1) } }, 'en')).toBe(
      '1 tab put elsewhere.',
    )
  })
  it('says it in English too', () => {
    const all = said({ fields: { ...fields, hidden: [field('load')] } }, 'en')
    expect(all[0]).toBe('1 field hidden from the card')
  })
})

describe('the texts', () => {
  it('count what was done, and a field that went into a new box not twice', () => {
    const effect: CardEffect = {
      ...EFFECT,
      boxes: { ...boxes, added: [NEW, FIRST] },
      fields: {
        moved: [
          { ...field('load'), from: REST, to: NEW },
          { ...field('hall'), from: REST, to: PLACE },
        ],
        hidden: [field('a'), field('b')],
        shown: [{ ...field('old_no'), to: PLACE }],
      },
    }
    expect(countsText(effect, 'tr')).toBe(
      '2 başlık eklendi, 1 alan taşındı, 2 alan karttan gizlendi, 1 alan yeniden göründü.',
    )
    expect(countsText(effect, 'en')).toContain('2 sections added, 1 field moved')
    expect(countsText(EFFECT, 'tr')).toBe('')
  })
  it('count each thing that was done to a box, and a new one that is closed only as new', () => {
    const off = { ...PLACE, off: true as const }
    const effect: CardEffect = {
      ...EFFECT,
      tabs: { ...tabs, removed: [NEW_TAB], renamed: [{ ...NEW_TAB, was: null }] },
      boxes: {
        ...{ added: [{ ...NEW, off: true }], removed: [FIRST], opened: [REST] },
        ...{ closed: [off, { ...NEW, off: true }], renamed: [{ ...PLACE, was: null }] },
        moved: [{ ...PLACE, from: GENERAL, after: null }],
      },
    }
    expect(countsText(effect, 'tr')).toBe(
      '1 başlık eklendi, 1 sekme kalktı, 1 başlık kaldırıldı, 1 başlık kapatıldı, 1 başlık açıldı, 1 başlığın adı değişti, 1 sekmenin adı değişti, 1 başlığın yeri değişti.',
    )
  })
  it('have the same places to fill in in both languages', () => {
    const holes = (text: string): readonly string[] => (text.match(/\{\w+\}/g) ?? []).toSorted()
    for (const [key, text] of Object.entries(cardDesignTr))
      expect(holes(cardDesignEn[key as keyof typeof cardDesignTr]), key).toEqual(holes(text))
  })
})
