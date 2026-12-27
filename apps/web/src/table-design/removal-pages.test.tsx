import { act } from 'react'
import { describe, expect, it } from 'vitest'
import type { ColumnPage } from '../api/views-client.ts'
import { named } from '../test/fixtures.ts'
import { click, fail, gate, networkDown, ok, type, type Handler } from '../test/harness.tsx'
import { DESIGN, GONE, standing, undoOf } from './test-design.ts'
import {
  alert,
  all,
  ARCHIVE,
  ARCHIVED,
  band,
  button,
  COLUMN,
  comeBack,
  DESIGNS,
  escape,
  find,
  grid,
  isShut,
  listed,
  nameBox,
  labelled,
  openPanel,
  pass,
  QUIET,
  RESTORE,
  REVERT,
  said,
  sent,
  title,
  type Site,
} from './test-panel.tsx'
import { PAGE } from './test-run.ts'

// Taking a column away and bringing it back in "Tabloyu düzenle" (decision 0031, "6b-2'nin tarifi", Adım 7 and K31): the
// page of the column says whether it can go or what keeps it, nothing is done before what comes of it was read, and
// everything that was taken away stands in a list it comes back from.

const row = (name: string): HTMLElement => {
  const found = all('button.design-row').find(
    (one) => one.querySelector('.design-name')?.textContent === name,
  )
  if (found === undefined) throw new Error(`no row "${name}"`)
  return found
}
async function openColumn(...given: Parameters<typeof openPanel>): Promise<Site> {
  const site = await openPanel(...given)
  await click(row('Yük'))
  await pass(QUIET)
  return site
}
async function toRemoval(...given: Parameters<typeof openPanel>): Promise<Site> {
  const site = await openColumn(...given)
  await click(button('Sütunu kaldır'))
  await pass(QUIET)
  return site
}
async function openArchive(...given: Parameters<typeof openPanel>): Promise<Site> {
  const site = await openPanel({ gone: [GONE], ...given[0] }, given[1])
  await click(button('Kaldırılmış sütunlar'))
  await pass(QUIET)
  return site
}
async function toReturn(...given: Parameters<typeof openPanel>): Promise<Site> {
  const site = await openArchive(...given)
  await click(button('Hız: geri getir'))
  await pass(QUIET)
  return site
}
const agreedTo = (site: Site, route = ARCHIVE): readonly boolean[] =>
  sent(site, route).map(({ confirmed }) => confirmed)
const parts = (): readonly (readonly (string | null)[])[] =>
  all('.design-part').map((one) => [...one.children].map(({ textContent }) => textContent))
const removal = (): readonly (string | null)[] =>
  all('.design-removal *:is(h3, h4, p, li, button)').map(({ textContent }) => textContent)
/** What stands before it, of a column that can be hidden (layout-pages.test.tsx). */
const HIDING = [
  'Bu sütun tabloda durmasın mı?',
  'Yalnız tabloda yer kaplamasın',
  'Herkesin tablosunda gizlenir. Bilgisi silinmez, öteki ekranlarda bir şey değişmez; isteyen kendi ekranında açar.',
  'Herkes için gizle',
]
const question = (): string => all('.dialog[open]').at(-1)?.textContent ?? ''
const withRemoval = (part: Partial<ColumnPage>): Record<string, Handler> => ({
  [COLUMN('load')]: ok({ ...PAGE, ...part }),
})

describe('the page of a column', () => {
  it('says at its end that the column can go, and what stays', async () => {
    await openColumn()
    expect(removal()).toEqual([
      ...HIDING,
      'Projede hiç kullanılmıyor',
      'Her ekrandan kalkar, kimse kendi ekranında açamaz. İçinde yazılanlar arşivde durur, sütun sonra geri getirilebilir.',
      'Sütunu kaldır',
    ])
  })

  it('or what keeps it, in place of the way to take it away', async () => {
    const places: ColumnPage['removal']['places'] = [
      { kind: 'rule', labels: [named('Yük sınırı')] },
      { kind: 'screen', labels: [named('Asansör listesi')], part: 'new_row' },
      { kind: 'rule', labels: [named('Asansör'), named('Oran')], part: 'archived' },
    ]
    await openColumn({}, withRemoval({ removal: { isAllowed: false, places } }))
    expect(removal()).toEqual([
      ...HIDING,
      'Bu sütun kaldırılamaz. Program onu şuralarda kullanıyor:',
      ...['Kurallar: Yük sınırı', 'Ekranlar: Asansör listesi, yeni satır'],
      'Kaldırılmış Oran sütunu değerini buradan hesaplıyor. O sütun geri getirilse de bu sütun kaldırılamaz.',
    ])
    expect(find('Sütunu kaldır')).toBeUndefined()
    // Its name can be changed all the same.
    expect(nameBox().value).toBe('Yük')
  })

  it('or only that it cannot, where nobody here could do anything about it', async () => {
    await openColumn({}, withRemoval({ removal: { isAllowed: false, places: [] } }))
    expect(removal()).toEqual([
      ...HIDING,
      'Bu sütun şimdilik kaldırılamıyor.',
      'Projenin ayarları buna izin vermiyor. Hiçbir şey değişmedi.',
    ])
  })

  it('that is still read says so, and what comes late moves neither what is typed nor the focus (K31)', async () => {
    const page = gate()
    await openColumn({}, { [COLUMN('load')]: page.handler })
    expect(removal()).toEqual([...HIDING, 'Okunuyor…'])
    const box = nameBox()
    type(box, 'Ağırl')
    box.setSelectionRange(2, 2)
    await act(() => page.release(ok(PAGE)))
    await pass(10)
    expect(find('Sütunu kaldır')).toBeDefined()
    expect([box.value, box.selectionStart, document.activeElement]).toEqual(['Ağırl', 2, box])
  })

  it('that could not be read is read again', async () => {
    const site = await openColumn({}, { [COLUMN('load')]: networkDown })
    expect(removal()).toEqual([
      ...HIDING,
      ...['Sütunun kaldırılıp kaldırılamayacağı okunamadı.', 'Yeniden dene'],
    ])
    site.api.routes.set(COLUMN('load'), ok(PAGE))
    await click(button('Yeniden dene'))
    await pass(10)
    expect(removal()).toContain('Sütunu kaldır')
  })

  it('of a column whose name cannot be changed has no way to take it away (K31)', async () => {
    await openPanel()
    await click(row('Parçalar'))
    await pass(QUIET)
    expect([removal(), find('Sütunu kaldır')]).toEqual([[], undefined])
  })
})

describe('taking it away', () => {
  it('is read before it is done, in the words of the panel', async () => {
    const site = await toRemoval()
    expect(title()).toBe('Yük kaldırılsın mı?')
    expect(document.activeElement?.textContent).toBe('Yük kaldırılsın mı?')
    expect(parts()).toEqual([
      [
        '312 kayıtta dolu',
        'Yazılanlar silinmez, arşivde kalır. Sütunu geri getirince hepsi yerinde olur. Silinmiş kayıtlar bu sayıda yoktur.',
      ],
      [
        'Nerelerden kalkar',
        'Asansör listesi tablosu, süzgeçler, kayıt penceresi ve geçmiş. Herkesin ekranından.',
      ],
      [
        'Şu anda bu sütuna yazan biri varsa',
        'Yazdığı kaydedilmez, program bunu ona söyler. Öteki sütunlara yazdıkları kaydedilir.',
      ],
      [
        'Sonra fikriniz değişirse',
        '“Tabloyu düzenle” içindeki “Kaldırılmış sütunlar” listesinden geri getirirsiniz. Süresi yoktur.',
      ],
    ])
    expect(button('Herkes için kaldır').className).toContain('button-danger')
    expect(find('Vazgeç')).toBeDefined()
    expect(said()).not.toContain('paket kurulumu')
    expect(agreedTo(site)).toEqual([false])
  })

  it.each([
    [0, 'Hiçbir kayıtta dolu değil'],
    [null, 'Değerini program hesaplar'],
  ])('filled in in %s records', async (filled, text) => {
    await toRemoval({}, withRemoval({ filled }))
    expect(parts()[0]?.[0]).toBe(text)
  })

  it('of one the program works out says nothing of what is written', async () => {
    await toRemoval({}, withRemoval({ filled: null }))
    expect(parts().map(([heading]) => heading)).toEqual([
      'Değerini program hesaplar',
      'Nerelerden kalkar',
      'Sonra fikriniz değişirse',
    ])
    expect(parts()[0]).toHaveLength(1)
  })

  it('says what cannot be undone from then on', async () => {
    const effect = standing('archive', { endsInstallUndo: true })
    await toRemoval({}, { [ARCHIVE]: ok({ result: 'effect', effect }) })
    expect(said()).toContain('paket kurulumu artık geri alınamaz')
  })

  it('is done once, told of, and the table under it is without it', async () => {
    const site = await toRemoval()
    await click(button('Herkes için kaldır'))
    await pass(200)
    expect(agreedTo(site)).toEqual([false, true])
    expect([title(), band()]).toEqual([
      'Tabloyu düzenle',
      'Yük kaldırıldı.İçindekiler arşivde duruyor. “Kaldırılmış sütunlar” listesinden geri getirebilirsiniz.Geri al',
    ])
    expect(listed().join()).not.toContain('Yük')
    expect(grid()?.querySelector('[aria-label="Yük"]')).toBeNull()
    expect(document.activeElement?.textContent).toBe('Tabloyu düzenle')
    expect(find('Kaldırılmış sütunlar')).toBeDefined()
    await pass(QUIET)
    await click(button('Geri al'))
    await pass(100)
    expect(band()).toBe('Sütun herkesin tablosuna döndü.')
    expect(listed().join()).toContain('Yük')
    expect(grid()?.querySelector('[aria-label="Yük"]')).not.toBeNull()
    expect(find('Kaldırılmış sütunlar')).toBeUndefined()
  })

  it('"Sütunu kaldır" pressed twice takes nothing away (K31)', async () => {
    const site = await openColumn()
    await click(button('Sütunu kaldır'))
    expect(isShut('Herkes için kaldır')).toBe(true)
    await click(button('Herkes için kaldır'))
    expect(agreedTo(site)).toEqual([false])
    await pass(QUIET)
    expect(isShut('Herkes için kaldır')).toBe(false)
  })

  it('and "Vazgeç" finds the name that was typed before, in its box', async () => {
    const site = await openColumn()
    type(nameBox(), 'Ağırlık')
    await click(button('Sütunu kaldır'))
    await pass(QUIET)
    // It is asked about on the way out from here too.
    escape()
    expect(question()).toContain('Sütunun adı değişmedi')
    await click(button('Burada kal'))
    await click(button('Vazgeç'))
    expect([title(), nameBox().value, document.activeElement]).toEqual([
      ...['Yük', 'Ağırlık', nameBox()],
    ])
    expect(agreedTo(site)).toEqual([false])
  })

  it('it came into use meanwhile: it is said, and what keeps it stands on its page', async () => {
    const places = [{ kind: 'metric', labels: [named('Bitenler')] }]
    await toRemoval({}, { [ARCHIVE]: fail(409, 'column_not_removable', { places }) })
    expect([title(), alert()]).toEqual(['Yük', 'Bu sütun kaldırılamaz.'])
    expect(removal()).toContain('Göstergeler: Bitenler')
    expect(find('Sütunu kaldır')).toBeUndefined()
  })

  it.each([
    ['column_rejected', 422, 'Bu sütun şimdilik kaldırılamıyor. Projenin ayarları'],
    ['definition_outdated', 409, 'Bu proje hazır paketin eski sürümüyle kurulmuş'],
    ['project_archived', 409, 'Bu proje arşivlendi.'],
    ['table_change_limit_reached', 429, 'Bu projede bir günde yapılabilecek tablo değişikliği'],
  ])('%s: it is said in words of the panel', async (code, status, text) => {
    await toRemoval({}, { [ARCHIVE]: fail(status, code) })
    expect([title(), alert()]).toEqual(['Yük', expect.stringContaining(text)])
    expect(alert()).not.toMatch(/eklen|[Rr]oller/)
  })

  it('an answer that is lost twice: nobody knows, and pressed again it is done once (K31)', async () => {
    const site = await toRemoval()
    const own = site.api.routes.get(ARCHIVE) as Handler
    site.api.routes.set(ARCHIVE, async (body) => {
      await own(body)
      return networkDown(body)
    })
    await click(button('Herkes için kaldır'))
    await pass(3_000)
    expect(alert()).toContain('sütunun kaldırılıp kaldırılmadığı bilinmiyor')
    expect(isShut('Vazgeç')).toBe(true)
    escape()
    expect(question()).toContain('Sütunun kaldırılıp kaldırılmadığı bilinmiyor.')
    await click(button('Burada kal'))
    site.api.routes.set(ARCHIVE, own)
    await click(button('Yeniden dene'))
    await pass(100)
    expect(band()).toContain('Yük kaldırıldı.')
    expect([site.now.version, site.now.gone.length]).toEqual([2, 1])
  })

  it('somebody else was quicker: the summary is new, and is to be agreed to again', async () => {
    const site = await toRemoval()
    site.now.version += 1
    await click(button('Herkes için kaldır'))
    await pass(50)
    expect(alert()).toContain('Siz bakarken projede başka bir değişiklik kaydedildi.')
    await click(button('Herkes için kaldır'))
    expect(agreedTo(site)).toEqual([false, true, false])
  })
})

describe('a column that was added and is written in', () => {
  const USED = {
    ...DESIGN,
    columns: [
      ...DESIGN.columns,
      { field: 'field_1', place: 'field_1', label: named('Boya'), isCustom: true },
    ],
    undo: undoOf('patch-1', true),
  }
  const page = COLUMN('field_1')

  it('cannot be undone, but taken away from there', async () => {
    const reading = gate()
    const site = await openPanel({}, { [DESIGNS]: ok(USED), [page]: reading.handler })
    expect(said()).toContain(
      'Bu sütuna bilgi yazılmış, bu yüzden geri alınamaz. Gerek kalmadıysa kaldırabilirsiniz.',
    )
    expect(find('Geri al')).toBeUndefined()
    await click(button('Sütunu kaldır'))
    await pass(QUIET)
    expect(sent(site, ARCHIVE)).toMatchObject([{ field: 'field_1', confirmed: false }])
    expect(parts()[0]?.[0]).toBe('Kaç kayıtta dolu olduğu okunuyor…')
    const at = document.activeElement
    await act(() => reading.release(ok({ ...PAGE, field: 'field_1', filled: 2 })))
    await pass(10)
    expect([parts()[0]?.[0], document.activeElement]).toEqual(['2 kayıtta dolu', at])
    expect(sent(site, REVERT)).toEqual([])
  })

  it('the count that cannot be read can be read again on the summary', async () => {
    const site = await openPanel({}, { [DESIGNS]: ok(USED), [page]: networkDown })
    await click(button('Sütunu kaldır'))
    await pass(QUIET)
    expect(parts()[0]?.[0]).toBe('Kaç kayıtta dolu olduğu okunamadı')
    site.api.routes.set(page, ok({ ...PAGE, filled: 2 }))
    await click(button('Yeniden dene'))
    await pass(10)
    expect(parts()[0]?.[0]).toBe('2 kayıtta dolu')
  })

  it('and takes no press meant for "Geri al", when it was written in only now', async () => {
    const empty = { ...USED, undo: undoOf('patch-1') }
    const site = await openPanel({}, { [DESIGNS]: ok(empty), [page]: ok(PAGE) })
    expect(isShut('Geri al')).toBe(false)
    site.now.version += 1
    site.api.routes.set(DESIGNS, ok(USED))
    await comeBack()
    expect(isShut('Sütunu kaldır')).toBe(true)
    await click(button('Sütunu kaldır'))
    expect(sent(site, ARCHIVE)).toEqual([])
  })
})

describe('"Kaldırılmış sütunlar"', () => {
  it('is not offered where there are none', async () => {
    await openPanel()
    expect(find('Kaldırılmış sütunlar')).toBeUndefined()
  })
  it('nor in a project of an old package', async () => {
    await openPanel({ gone: [GONE], isOutdated: true })
    expect(find('Kaldırılmış sütunlar')).toBeUndefined()
  })

  it('says of each what is in it, who took it away and when, and who will see it', async () => {
    const plain = { ...GONE, field: 'b', label: named('Kapı'), type: 'date', filled: 0, by: null }
    await openArchive({ gone: [GONE, plain] })
    expect(title()).toBe('Kaldırılmış sütunlar')
    // Of which table, under the title.
    expect(all('.filter-panel-title p').at(-1)?.textContent).toBe('Asansör listesi')
    expect(listed()).toEqual([
      expect.stringMatching(
        /^Hız: Metin, 312 kayıtta dolu: Can Deneme kaldırdı, 26\.12\.2026 \d\d:\d\d$/,
      ),
      expect.stringMatching(/^Kapı: Tarih, boş: 26\.12\.2026 \d\d:\d\d$/),
    ])
    expect(said()).toContain(
      'Geri gelen sütun eski yerinde, içindeki bilgiyle açılır. Kendi firmanızın rolleri onu görür; kaldırılmadan önce gizlenmiş olduğu rolde gizli kalır. Dış firmaların rolleri onu ancak eskiden de görüyorsa görür.',
    )
    expect(said()).not.toContain('Değerini program hesaplayan sütunu')
    await click(button('Geri dön'))
    expect(document.activeElement).toBe(button('Kaldırılmış sütunlar'))
  })

  it('and of one the program works out, whom it is seen by', async () => {
    await openArchive({ gone: [{ ...GONE, type: 'computed', filled: null }] })
    expect(said()).toContain(
      'Değerini program hesaplayan sütunu, hesaba giren sütunlar kendisine açık olan rol görür.',
    )
  })

  it('is there before it is read; what could not be read is read again', async () => {
    const reading = gate()
    const site = await openArchive({}, { [ARCHIVED]: reading.handler })
    expect(title()).toBe('Kaldırılmış sütunlar')
    expect(said()).toContain('Okunuyor…')
    await act(() => reading.release(networkDown))
    await pass(10)
    expect(alert()).toContain('Kaldırılmış sütunlar okunamadı.')
    site.api.routes.set(ARCHIVED, ok({ baseVersionId: 'version-1', columns: [GONE] }))
    await click(button('Yeniden dene'))
    await pass(10)
    expect(listed()).toHaveLength(1)
  })

  it('says so when the last of them has come back meanwhile', async () => {
    const site = await openArchive()
    Object.assign(site.now, { version: 2, gone: [] })
    await comeBack()
    await pass(50)
    expect(said()).toContain('Kaldırılmış sütun yok.')
  })
})

describe('bringing it back', () => {
  it('is read before it is done: where to, and who will see it', async () => {
    const site = await toReturn()
    expect(title()).toBe('Kaydetmeden önce')
    expect(parts()).toEqual([
      [
        ...['Hız', '312 kayıtta dolu'],
        'Eski yerine döner: Asansör listesi tablosu, süzgeçler, kayıt penceresi.',
      ],
      ['Kimler görecek', 'Mühendis, Yönetici'],
      ['Siz “Roller” sayfasından açmadıkça görmez', 'Taşeron'],
    ])
    await click(button('Geri dön'))
    expect([title(), document.activeElement]).toEqual([
      ...['Kaldırılmış sütunlar', button('Hız: geri getir')],
    ])
    expect(agreedTo(site, RESTORE)).toEqual([false])
  })

  it('says it where one of its places is not there any more', async () => {
    const effect = standing('restore', { skipped: 1, endsInstallUndo: true, hidden: [] })
    await toReturn({}, { [RESTORE]: ok({ result: 'effect', effect }) })
    expect(said()).toContain('Eski yerlerinden biri artık yok, orada görünmez.')
    expect(said()).toContain('paket kurulumu artık geri alınamaz')
    expect(said()).not.toContain('açmadıkça görmez')
  })

  it('"Geri getir" pressed twice brings nothing back; then it is done once, and told of', async () => {
    const site = await openArchive()
    await click(button('Hız: geri getir'))
    await click(button('Herkes için geri getir'))
    expect(agreedTo(site, RESTORE)).toEqual([false])
    await pass(QUIET)
    await click(button('Herkes için geri getir'))
    await pass(100)
    expect(agreedTo(site, RESTORE)).toEqual([false, true])
    expect(band()).toBe('Hız geri getirildi.Görme izni olan herkesin tablosunda duruyor.Geri al')
    expect(find('Kaldırılmış sütunlar')).toBeUndefined()
  })

  it('whose name is taken asks for another one, with the old one marked', async () => {
    const site = await toReturn({ gone: [{ ...GONE, isNameTaken: true }] })
    expect(title()).toBe('Sütunun yeni adı')
    expect(said()).toContain(
      'Bu kayıtlarda aynı adlı bir sütun var. Geri gelecek sütuna başka bir ad verin.',
    )
    const box = labelled('Sütunun yeni adı')
    expect(document.activeElement).toBe(box)
    expect([box.value, box.selectionStart, box.selectionEnd]).toEqual(['Hız', 0, 3])
    // As it is it is still taken: that is said at the box.
    await click(button('Devam'))
    await pass(QUIET)
    expect(alert()).toBe('Bu kayıtlarda aynı adlı bir sütun var. Başka bir ad verin.')
    expect([title(), box.getAttribute('aria-invalid')]).toEqual(['Sütunun yeni adı', 'true'])
    type(box, 'Hız 2')
    await click(button('Vazgeç'))
    expect(question()).toContain('Sütun geri getirilmedi')
    await click(button('Burada kal'))
    await click(button('Devam'))
    await pass(QUIET)
    expect([title(), parts()[0]?.[0]]).toEqual(['Kaydetmeden önce', 'Hız 2'])
    await click(button('Geri dön'))
    expect(labelled('Sütunun yeni adı').value).toBe('Hız 2')
    await pass(QUIET)
    await click(button('Devam'))
    await pass(QUIET)
    await click(button('Herkes için geri getir'))
    await pass(100)
    expect(band()).toContain('Hız 2 geri getirildi.')
    expect(sent(site, RESTORE).at(-1)).toMatchObject({ field: 'speed', label: 'Hız 2' })
  })

  it.each([
    ['column_rejected', 422, 'Sütun bu haliyle geri getirilemiyor. Hiçbir şey değişmedi.'],
    ['table_full', 409, 'Bu tablo en çok sayıda sütuna ulaştı; sütun geri getirilemez.'],
  ])('%s: it is said in words of its own', async (code, status, text) => {
    await toReturn({}, { [RESTORE]: fail(status, code) })
    expect([title(), alert()]).toEqual(['Kaldırılmış sütunlar', expect.stringContaining(text)])
  })

  it('only what they typed is left once they may change the table no more', async () => {
    const site = await toReturn({ gone: [{ ...GONE, isNameTaken: true }] })
    type(labelled('Sütunun yeni adı'), 'Hız 2')
    Object.assign(site.now, { version: 2, mayDesign: false })
    await comeBack()
    expect(alert()).toBe('Bu tabloyu artık düzenleyemezsiniz. Sütun geri getirilmedi.')
    expect(said()).toContain('Yazdığınız: Hız 2')
    expect(said()).not.toMatch(/312|Can Deneme/)
  })
})

describe('the last change was one of these', () => {
  it.each([
    ['archive', 'Son değişiklik: Kat kaldırıldı.', 'Sütun herkesin tablosuna döndü.'],
    [
      'restore',
      'Son değişiklik: Kat geri getirildi.',
      'Sütun yeniden kaldırıldı, içindekiler arşivde.',
    ],
  ] as const)('%s: it is told as that, and that is taken back', async (is, last, undone) => {
    const undo = { ...undoOf('patch-1', false, 'Kat'), is }
    const site = await openPanel({ undo })
    expect(said()).toContain(last)
    await click(button('Geri al'))
    await pass(100)
    expect(sent(site, REVERT)).toMatchObject([{ patchId: 'patch-1' }])
    expect(band()).toBe(undone)
  })
})
