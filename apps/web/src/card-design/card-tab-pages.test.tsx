import { describe, expect, it, vi } from 'vitest'
import type { CardDesign } from '../api/card-design-client.ts'
import { named } from '../test/fixtures.ts'
import { choose as pick, click, input, select } from '../test/harness.tsx'
import { box, EFFECT, field, MOTOR, nth, PAPERS, TABS } from './test-card-design.ts'
import {
  alerts,
  boxes,
  buttonIn,
  card,
  check,
  choose,
  escape,
  has,
  later,
  openPanel,
  openSite,
  pageTitle,
  panel,
  press,
  tabNow,
  words,
  write,
  type Site,
} from './test-card-pages.tsx'

// A tab as a whole (decision 0032, 7c, Parça C): made, named, put elsewhere, filled, removed. As a part of the site: D8,
// D10 and D11.

vi.setConfig({ testTimeout: 30_000 })

const CHECKS = nth('tab', 1)
const [POWER, HEAT] = [nth('box', 5), nth('box', 6)]
const EDIT = (name: string): string => `Düzenle: ${name} sekmesi`
const SWITCH = (name: string): string => `${name} başlığı kartta görünsün`
const isOpen = (name: string): boolean =>
  buttonIn(SWITCH(name)).getAttribute('aria-checked') === 'true'
const options = (label: string): readonly string[] =>
  [...select(label).options].map(({ text }) => text)
const chosenIn = (label: string): string => select(label).selectedOptions[0]?.text ?? ''
const foot = (): string => words(panel()?.querySelector('.filter-panel-foot') ?? null)
const question = (): Element | null => document.querySelector('dialog:not(.filter-panel)')
const focused = (): string => words(document.activeElement)
/** The headings of the page: on the card, its tabs. */
const heads = (): readonly string[] => [...(panel()?.querySelectorAll('h3') ?? [])].map(words)
const opened = async (given: Partial<Site['now']> = {}): Promise<Site> => {
  const site = await openSite({ design: TABS, ...given })
  await openPanel()
  return site
}
type Tabs = ReturnType<Site['asked']>[number]['tabs']
/** The tabs as they are asked for, once "Devam" is pressed. */
const requested = async ({ asked }: Site): Promise<Tabs> => {
  await press('Devam')
  return asked().at(-1)?.tabs ?? []
}
const newTab = async (name: string, boxName: string, ...names: string[]): Promise<void> => {
  await press('Sekme ekle')
  write('Sekmenin adı', name)
  write('İlk başlığın adı', boxName)
  await choose(...names)
}

describe('"Sekme ekle"', () => {
  it('makes a tab with its first box on the same page, beside the one they say', async () => {
    const site = await opened()
    await press('Sekme ekle')
    expect(pageTitle()).toBe('Yeni sekme')
    expect(document.activeElement).toBe(input('Sekmenin adı'))
    expect(has('Sekmeyi kaldır')).toBe(false)
    expect(options('Sekmenin sırası')).toEqual([
      ...['Genel sekmesinin yanında', 'Kontrol sekmesinin yanında'],
      ...['Motor sekmesinin yanında', 'Belge sekmesinin yanında'],
    ])
    // Behind all the others until they say.
    expect(chosenIn('Sekmenin sırası')).toBe('Belge sekmesinin yanında')
    expect(words(panel())).toContain('Altında görünecek bilgileri seçin')
    write('Sekmenin adı', 'Ölçü')
    pick(select('Sekmenin sırası'), 'general')
    write('İlk başlığın adı', 'Ölçüler')
    await choose('load', 'old_no', 'speed')
    await click(check('speed'))
    expect(words(panel())).toContain('2 seçili')
    await press('Tamam')
    expect(pageTitle()).toBe('Kartı düzenle')
    expect(focused()).toBe('Ölçü sekmesi')
    expect(heads().slice(0, 3)).toEqual(['Genel sekmesi', 'Ölçü sekmesi', 'Kontrol sekmesi'])
    expect(boxes()).toContain('Ölçüler: load old_no')
    const tabs = await requested(site)
    expect(tabs[1]).toEqual({
      ...{ id: null, label: 'Ölçü' },
      boxes: [{ id: null, label: 'Ölçüler', fields: ['load', 'old_no'] }],
    })
    expect(tabs.map(({ id }) => id)).toEqual(['general', null, CHECKS, MOTOR, PAPERS])
  })
  it('takes another box from there, and comes back to the tab; the card opens on it once saved', async () => {
    const site = await opened()
    await newTab('Ölçü ve kontrol', 'Ölçüler', 'load')
    await press('Bu sekmeye başka başlık ekle')
    expect(pageTitle()).toBe('Yeni başlık')
    expect(words(panel())).toContain('Asansör kartı, Ölçü ve kontrol sekmesi')
    expect(chosenIn('Sırası')).toBe('Ölçüler başlığının altında')
    write('Başlığın adı', 'Gözle kontrol')
    await choose('speed')
    await press('Başlığı ekle')
    // It is still new, and nothing of it is on the card.
    expect([pageTitle(), has('Sekmeyi kaldır')]).toEqual(['Yeni sekme', false])
    expect(input('Sekmenin adı').value).toBe('Ölçü ve kontrol')
    expect(focused()).toContain('Gözle kontrol')
    // What is in a box is read here; it is chosen on the page of the box.
    expect(panel()?.querySelectorAll('input[type="checkbox"]')).toHaveLength(0)
    expect(words(panel())).toContain('Alan load')
    await press('Tamam')
    expect((await requested(site)).at(-1)).toMatchObject({
      ...{ id: null, label: 'Ölçü ve kontrol' },
      boxes: [{ label: 'Ölçüler' }, { label: 'Gözle kontrol' }],
    })
    await press('Herkes için kaydet')
    await later()
    expect(tabNow()).toContain('Ölçü ve kontrol')
  })
  it('says beside the names what is wrong with them, and that it is empty', async () => {
    await opened()
    await press('Sekme ekle')
    const wrong = async (label: string, name: string, by = 'Tamam'): Promise<string> => {
      write(label, name)
      await press(by)
      expect(pageTitle()).toBe('Yeni sekme')
      return alerts()
    }
    expect(await wrong('Sekmenin adı', ' ')).toBe('Sekmenin adını yazın.')
    expect(document.activeElement).toBe(input('Sekmenin adı'))
    expect(await wrong('Sekmenin adı', 'motor')).toContain('bu adda bir sekme var')
    expect(await wrong('Sekmenin adı', 'Geçmiş')).toContain('kartın kendi bölümlerinden')
    expect(await wrong('Sekmenin adı', 'a'.repeat(61))).toBe('Ad en çok 60 harf olabilir.')
    expect(await wrong('Sekmenin adı', 'Ölçü')).toBe('Başlığın adını yazın.')
    expect(document.activeElement).toBe(input('İlk başlığın adı'))
    // Neither is a second box put under one that is wrong.
    expect(await wrong('İlk başlığın adı', '', 'Bu sekmeye başka başlık ekle')).toBe(
      'Başlığın adını yazın.',
    )
    expect(await wrong('İlk başlığın adı', 'Ölçüler')).toBe(
      'Bu sekmede hiç bilgi yok. Bir başlık ekleyin ya da başlıklarından birinde bilgi seçin.',
    )
    await choose('load')
    expect(alerts()).toBe('')
    await press('Tamam')
    expect(boxes()).toContain('Ölçüler: load')
  })
  it('is refused where there are as many as there can be', async () => {
    const more = Array.from({ length: 27 }, (_, n) => ({
      ...{ id: nth('tab', 10 + n), label: named(`Sekme ${String(n)}`) },
      boxes: [box(nth('box', 10 + n), `Başlık ${String(n)}`, [`f${String(n)}`])],
    }))
    await opened({ design: { ...TABS, tabs: [...TABS.tabs, ...more.slice(1)] } })
    expect(heads().filter((one) => one.endsWith(' sekmesi'))).toHaveLength(30)
    await newTab('Ölçü', 'Ölçüler', 'load')
    await press('Tamam')
    expect(alerts()).toBe(
      'Kartta en çok 30 sekme olabilir. Yeni sekme yerine var olan birini kullanın.',
    )
  })
  it('is not there while fields are chosen: "Taşı" has the way to a new tab', async () => {
    await opened()
    await choose('load')
    expect([has('Sekme ekle'), has('Taşı')]).toEqual([false, true])
    await click(check('load'))
    expect(has('Sekme ekle')).toBe(true)
  })
  it('takes a second press for nothing on the page that has come', async () => {
    await opened()
    await click(buttonIn('Sekme ekle'))
    await click(check('load'))
    await click(buttonIn('Bu sekmeye başka başlık ekle'))
    await click(buttonIn('Tamam'))
    expect([pageTitle(), check('load').checked, alerts()]).toEqual(['Yeni sekme', false, ''])
    await later()
    await choose('load')
    expect(check('load').checked).toBe(true)
  })
})

describe('the page of a tab that is there', () => {
  it('is opened beside its name, but not for the first one', async () => {
    await opened()
    expect(has(EDIT('Genel'))).toBe(false)
    await press(EDIT('Motor'))
    expect(pageTitle()).toBe('Sekmeyi düzenle')
    expect(input('Sekmenin adı').value).toBe('Motor')
    expect(chosenIn('Sekmenin sırası')).toBe('Kontrol sekmesinin yanında')
    expect(options('Sekmenin sırası')).not.toContain('Motor sekmesinin yanında')
    expect(words(panel())).toContain('Alan power, Alan volts')
    expect([isOpen('Güç'), isOpen('Isı')]).toEqual([true, false])
    // It is read before anything is typed, and what removing it does before that is pressed.
    expect(focused()).toBe('Sekmeyi düzenle')
    const about = buttonIn('Sekmeyi kaldır').getAttribute('aria-describedby') ?? ''
    expect(words(document.getElementById(about))).toBe(
      'Kaldırırsanız başlıkları Genel sekmesine geçer; hiçbir bilgi silinmez.',
    )
  })
  it('gives it another name and another place, and asks for no more than that', async () => {
    const site = await opened()
    await press(EDIT('Motor'))
    write('Sekmenin adı', 'Makine')
    pick(select('Sekmenin sırası'), PAPERS)
    await press('Tamam')
    expect(focused()).toBe('Makine sekmesi')
    expect(heads().slice(1, 4)).toEqual(['Kontrol sekmesi', 'Belge sekmesi', 'Makine sekmesi'])
    const tabs = await requested(site)
    expect(tabs[3]).toMatchObject({ id: MOTOR, label: 'Makine' })
    expect(tabs.filter((tab) => 'label' in tab)).toHaveLength(1)
    expect(tabs[3]?.boxes).toEqual([
      ...[
        { id: POWER, fields: ['power', 'volts'] },
        { id: HEAT, off: true, fields: ['heat'] },
      ],
    ])
  })
  it('put elsewhere alone keeps the name it has in every language', async () => {
    const site = await opened()
    await press(EDIT('Belge'))
    pick(select('Sekmenin sırası'), 'general')
    await press('Tamam')
    const tabs = await requested(site)
    expect(tabs.map(({ id }) => id)).toEqual(['general', PAPERS, CHECKS, MOTOR])
    expect(tabs.some((tab) => 'label' in tab)).toBe(false)
  })
  it('opens and edits its boxes, and comes back to it each time', async () => {
    const site = await opened()
    await press(EDIT('Motor'))
    write('Sekmenin adı', 'Makine')
    await click(buttonIn(SWITCH('Isı')))
    expect(isOpen('Isı')).toBe(true)
    await press('Düzenle: Güç')
    expect(pageTitle()).toBe('Başlığı düzenle')
    // By the name it has been given a moment before.
    expect(words(panel())).toContain('Asansör kartı, Makine sekmesi')
    write('Başlığın adı', 'Elektrik')
    await click(check('volts'))
    await press('Tamam')
    expect(pageTitle()).toBe('Sekmeyi düzenle')
    expect(focused()).toContain('Elektrik')
    await press('Düzenle: Isı')
    await press('Vazgeç')
    expect([pageTitle(), focused().startsWith('Isı')]).toEqual(['Sekmeyi düzenle', true])
    await press('Düzenle: Isı')
    await press('Başlığı kaldır')
    expect(foot()).toContain('Başlık kaldırıldı: Isı.')
    expect([pageTitle(), has(SWITCH('Isı'))]).toEqual(['Sekmeyi düzenle', false])
    await press('Tamam')
    expect((await requested(site))[2]).toEqual({
      ...{ id: MOTOR, label: 'Makine' },
      boxes: [{ id: POWER, label: 'Elektrik', fields: ['power'] }],
    })
  })
  it('with nothing left in its box is not kept: that is said', async () => {
    await opened()
    await press(EDIT('Belge'))
    await press('Düzenle: Rapor')
    await click(check('report'))
    await press('Tamam')
    await press('Tamam')
    expect([pageTitle(), alerts()]).toEqual([
      ...[
        'Sekmeyi düzenle',
        'Bu sekmede hiç bilgi yok. Bir başlık ekleyin ya da başlıklarından birinde bilgi seçin.',
      ],
    ])
  })
  it('with no box left is as they want it: the card says that it goes', async () => {
    await opened()
    await press(EDIT('Belge'))
    await press('Düzenle: Rapor')
    await press('Başlığı kaldır')
    await press('Tamam')
    expect([pageTitle(), alerts()]).toEqual(['Kartı düzenle', ''])
    const tabs = [...(panel()?.querySelectorAll('.card-tab-head') ?? [])].map(words)
    expect(tabs.find((one) => one.includes('Belge sekmesi'))).toContain('Boş; kaydedince kalkar')
  })
  it('takes the second press on "Düzenle" for nothing on the page', async () => {
    await opened()
    await click(buttonIn(EDIT('Motor')))
    await click(buttonIn('Sekmeyi kaldır'))
    await click(buttonIn(SWITCH('Güç')))
    await click(buttonIn('Düzenle: Güç'))
    expect([pageTitle(), isOpen('Güç')]).toEqual(['Sekmeyi düzenle', true])
  })
})

describe('"Vazgeç" on the page of a tab', () => {
  it('asks, and then undoes all that was done from there, and nothing else', async () => {
    await opened()
    await click(buttonIn(SWITCH('Yeri')))
    const before = [heads(), boxes()]
    await press(EDIT('Motor'))
    write('Sekmenin adı', 'Makine')
    await press('Düzenle: Güç')
    await click(check('volts'))
    await press('Tamam')
    await click(buttonIn(SWITCH('Isı')))
    await press('Vazgeç')
    expect(words(question())).toContain('Sekmede yaptıklarınız silinsin mi?')
    await press('Burada kal', question())
    expect([question(), input('Sekmenin adı').value]).toEqual([null, 'Makine'])
    await press('Vazgeç')
    await press('Sil ve dön', question())
    expect([question(), pageTitle()]).toEqual([null, 'Kartı düzenle'])
    expect([heads(), boxes()]).toEqual(before)
    expect([isOpen('Yeri'), focused()]).toEqual([false, 'Motor sekmesi'])
  })
  it('takes the second press on "Sil ve dön" for nothing on the card', async () => {
    await opened()
    await press(EDIT('Motor'))
    write('Sekmenin adı', 'Makine')
    await press('Vazgeç')
    await click(buttonIn('Sil ve dön', question()))
    expect(pageTitle()).toBe('Kartı düzenle')
    expect(buttonIn(SWITCH('Yeri')).closest('[inert]')).not.toBeNull()
    await later()
    expect(buttonIn(SWITCH('Yeri')).closest('[inert]')).toBeNull()
  })
  it('asks where only a box was changed, too', async () => {
    await opened()
    await press(EDIT('Motor'))
    await click(buttonIn(SWITCH('Isı')))
    await press('Vazgeç')
    expect(question()).not.toBeNull()
  })
  it('of a new one takes it away with the boxes made for it', async () => {
    await opened()
    const before = [heads(), boxes()]
    await newTab('Ölçü', 'Ölçüler', 'load')
    await press('Bu sekmeye başka başlık ekle')
    await press('Vazgeç')
    await press('Vazgeç')
    await press('Sil ve dön', question())
    expect([heads(), boxes()]).toEqual(before)
    await press('Devam')
    expect(alerts()).toContain('değişen bir şey yok')
  })
  it('goes back at once where nothing was changed', async () => {
    await opened()
    await press(EDIT('Motor'))
    await press('Vazgeç')
    expect([question(), pageTitle()]).toEqual([null, 'Kartı düzenle'])
    await press('Sekme ekle')
    await press('Vazgeç')
    expect([question(), pageTitle()]).toEqual([null, 'Kartı düzenle'])
  })
  it('leaving the panel asks as everywhere, and closes it at once where nothing was done', async () => {
    await opened()
    await press('Sekme ekle')
    write('Sekmenin adı', 'Ölçü')
    escape()
    await later()
    expect(words(question())).toContain('Kart kaydedilmedi')
    await press('Burada kal', question())
    expect(input('Sekmenin adı').value).toBe('Ölçü')
    await press('Kapat')
    await press('Burada kal', question())
    await press('Vazgeç')
    await press('Sil ve dön', question())
    await press(EDIT('Motor'))
    escape()
    await later()
    expect(panel()).toBeNull()
    expect(card()).not.toBeNull()
  })
})

describe('"Sekmeyi kaldır"', () => {
  it('puts its boxes at the end of the first tab, as they are, and goes there', async () => {
    const site = await opened()
    await press(EDIT('Motor'))
    await press('Sekmeyi kaldır')
    expect(pageTitle()).toBe('Kartı düzenle')
    expect(foot()).toContain('Sekme kaldırıldı: Motor.')
    expect(heads()).not.toContain('Motor sekmesi')
    expect(focused()).toContain('Güç')
    const tabs = await requested(site)
    expect(tabs.map(({ id }) => id)).toEqual(['general', CHECKS, PAPERS])
    expect(tabs[0]?.boxes.slice(-2)).toEqual([
      ...[
        { id: POWER, fields: ['power', 'volts'] },
        { id: HEAT, off: true, fields: ['heat'] },
      ],
    ])
  })
  it('says in the summary where its boxes go, once', async () => {
    const [motor, general] = [
      { id: MOTOR, label: named('Motor') },
      { id: 'general', label: null },
    ]
    const gone = { id: POWER, label: named('Güç'), tab: general, from: motor, after: null }
    const site = await opened({
      effect: {
        tabs: { ...EFFECT.tabs, removed: [motor] },
        boxes: { ...EFFECT.boxes, moved: [gone] },
      },
    })
    await press(EDIT('Motor'))
    await press('Sekmeyi kaldır')
    await requested(site)
    expect(words(panel())).toContain(
      'Kaldırılan sekmeMotor. Başlıkları Genel sekmesine geçer: Güç.',
    )
    expect(words(panel())).not.toContain('Boş kaldığı için')
    expect(words(panel())).not.toContain('Yeri değişen başlıklar')
  })
  it('is refused where a box of it would meet one of its name, and says which', async () => {
    const [general, ...others] = TABS.tabs
    if (general === undefined) throw new Error('no tab')
    const design: CardDesign = {
      ...TABS,
      tabs: [
        { ...general, boxes: [box(nth('box', 9), 'güç', ['key']), ...general.boxes] },
        ...others,
      ],
    }
    await opened({ design })
    await press(EDIT('Motor'))
    await press('Sekmeyi kaldır')
    expect(pageTitle()).toBe('Sekmeyi düzenle')
    expect(alerts()).toBe(
      'Sekme kaldırılmadı. Genel sekmesinde de bu adda bir başlık var: Güç. Önce birinin adını değiştirin.',
    )
    expect(foot()).not.toContain('Sekme kaldırıldı')
  })
  it('takes its second press for nothing on the card, which lies there now', async () => {
    await opened()
    await press(EDIT('Motor'))
    await click(buttonIn('Sekmeyi kaldır'))
    // The browser gives no press to what is inert, and hands it on to nothing under it.
    expect(check('hall').closest('[inert]')).not.toBeNull()
    expect(buttonIn(SWITCH('Yeri')).closest('[inert]')).not.toBeNull()
    await later()
    expect(check('hall').closest('[inert]')).toBeNull()
    expect(buttonIn(SWITCH('Yeri')).closest('[inert]')).toBeNull()
  })
})

describe('somebody else changes the card meanwhile', () => {
  it('what was done to a tab goes over; one that is gone is named', async () => {
    const { now } = await opened()
    await press(EDIT('Motor'))
    write('Sekmenin adı', 'Makine')
    await press('Tamam')
    await press(EDIT('Belge'))
    write('Sekmenin adı', 'Evrak')
    await press('Tamam')
    now.design = {
      ...{ ...TABS, baseVersionId: 'version-9' },
      tabs: TABS.tabs.filter(({ id }) => id !== PAPERS),
      hidden: [...TABS.hidden, field('report')],
    }
    await press('Devam')
    expect(alerts()).toContain('Siz bakarken bu kart değişti.')
    expect(alerts()).toContain('Şu sekmelerde yaptığınız yeni karta taşınamadı: Belge.')
    await press('Geri dön')
    expect(heads()).toContain('Makine sekmesi')
    expect(heads()).not.toContain('Evrak sekmesi')
  })
})
