import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CardEffect } from '../api/card-design-client.ts'
import { translator } from '../messages.ts'
import { named } from '../test/fixtures.ts'
import { CardEffectPage } from './CardEffectPage.tsx'
import { countsText } from './card-text.ts'
import { cardDesignEn, cardDesignTr } from './messages-card-design.ts'
import { EFFECT, field } from './test-card-design.ts'

// The summary says what is done, and nothing else (decision 0032, D8).

const GENERAL = { id: 'general', label: null }
const REST = { id: 'rest', label: null, tab: GENERAL }
const PLACE = { id: 'place', label: named('Yeri'), tab: GENERAL }
const NEW_TAB = { id: 'new-tab', label: named('Kontrol') }
const NEW = { id: 'new', label: named('Ölçüler'), tab: GENERAL }
const FIRST = { id: 'first', label: named('Gözle kontrol'), tab: NEW_TAB }
const { tabs, boxes, fields } = EFFECT

const said = (more: Partial<CardEffect>, locale: 'tr' | 'en' = 'tr'): readonly string[] => {
  const page = document.createElement('div')
  const effect = { ...EFFECT, ...more }
  page.innerHTML = renderToStaticMarkup(
    <CardEffectPage t={translator(locale)} {...{ locale, effect }} />,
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
    const all = said({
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
    })
    expect(all.slice(0, 5)).toEqual([
      ...['Yeni sekme', 'Kontrol sekmesi; içinde yeni başlık:', 'Gözle kontrol: Alan rate.'],
      ...['Yeni başlık', 'Ölçüler, Genel sekmesinde: Alan load, Alan old_no.'],
    ])
    expect(all).not.toContain('Yeri değişen alanlar')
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
  it('have the same places to fill in in both languages', () => {
    const holes = (text: string): readonly string[] => (text.match(/\{\w+\}/g) ?? []).toSorted()
    for (const [key, text] of Object.entries(cardDesignTr))
      expect(holes(cardDesignEn[key as keyof typeof cardDesignTr]), key).toEqual(holes(text))
  })
})
