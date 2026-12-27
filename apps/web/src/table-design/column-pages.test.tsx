import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { named } from '../test/fixtures.ts'
import { click, fail, gate, networkDown, ok, type, type Handler } from '../test/harness.tsx'
import { DESIGN, undoOf } from './test-design.ts'
import {
  alert,
  all,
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
  openPanel,
  panel,
  pass,
  QUIET,
  RENAME,
  REVERT,
  said,
  sent,
  title,
  type Site,
} from './test-panel.tsx'
import { nameEffect, PAGE } from './test-run.ts'

// The page of one column in "Tabloyu düzenle" (decision 0031, "6b-2'nin tarifi", Adım 3 and K31): every row of the list
// opens one, its name is changed there for everybody or it is said why it cannot be, and nothing speaks of taking a
// column away.

const row = (name: string): HTMLElement => {
  const found = all('.design-row').find(
    (one) => one.querySelector('.design-name')?.textContent === name,
  )
  if (found === undefined) throw new Error(`no row "${name}"`)
  return found
}
async function openColumn(name = 'Yük', ...given: Parameters<typeof openPanel>): Promise<Site> {
  const site = await openPanel(...given)
  await click(row(name))
  await pass(QUIET)
  return site
}
async function toEffect(...given: Parameters<typeof openPanel>): Promise<Site> {
  const site = await openColumn('Yük', ...given)
  type(nameBox(), 'Ağırlık')
  await click(button('Devam'))
  await pass(QUIET)
  return site
}
const names = (site: Site): readonly (readonly [string, boolean])[] =>
  sent(site, RENAME).map(({ label, confirmed }) => [label, confirmed])
const question = (): string => all('.dialog[open]').at(-1)?.textContent ?? ''
/** What the page of a column says that has no box. */
const why = (): readonly string[] =>
  all('.design-step .design-pad p').map(({ textContent }) => textContent)
const boxes = (): readonly HTMLElement[] => all('dialog.filter-panel :is(input, select, textarea)')

describe('the page of a column', () => {
  it('opens from its row, called as it is, with its name marked to be typed anew', async () => {
    await openColumn()
    expect(title()).toBe('Yük')
    const box = nameBox()
    expect(document.activeElement).toBe(box)
    expect([box.value, box.selectionStart, box.selectionEnd]).toEqual(['Yük', 0, 3])
    expect(all('.design-back')[0]?.textContent).toBe('Tabloyu düzenle')
  })

  it('says what stays, what is written in it and who sees it', async () => {
    await openColumn()
    expect(said()).toContain('Hazır paketten gelen sütunun da adını değiştirebilirsiniz.')
    const fact = all('.design-fact')[0]
    expect(fact?.textContent).toBe(
      'Yalnız başlık değişir. Bu sütunda yazılı 312 kayıt olduğu gibi kalır.',
    )
    expect(fact?.querySelector('b')?.textContent).toBe('312 kayıt')
    const parts = all('.design-about').map((one) =>
      [...one.children].map(({ textContent }) => textContent),
    )
    expect(parts).toEqual([
      [
        ...['Ne yazılıyor', 'Sayı, kg'],
        'Sütunun türü sonradan değişmez. Başka tür gerekiyorsa yeni sütun ekleyin.',
      ],
      [...['Kimler görüyor', 'İzleyen, Mühendis, Yönetici'], '“Roller” sayfasından değişir.'],
    ])
  })

  it.each([
    [0, 'Yalnız başlık değişir. Bu sütun henüz hiçbir kayıtta dolu değil.'],
    [null, 'Yalnız başlık değişir. Bu sütunun değerini program hesaplar.'],
    [1248, 'Yalnız başlık değişir. Bu sütunda yazılı 1.248 kayıt olduğu gibi kalır.'],
  ])('filled in %s records', async (filled, text) => {
    await openColumn('Yük', {}, { [COLUMN('load')]: ok({ ...PAGE, filled }) })
    expect(all('.design-fact')[0]?.textContent).toBe(text)
  })

  it('what comes late changes neither what is typed nor where they are (K31)', async () => {
    const page = gate()
    await openColumn('Yük', {}, { [COLUMN('load')]: page.handler })
    expect(said()).toContain('Kaç kayıtta dolu olduğu okunuyor…')
    const box = nameBox()
    type(box, 'Ağırl')
    box.setSelectionRange(2, 2)
    await act(() => page.release(ok(PAGE)))
    await pass(10)
    expect(said()).toContain('312 kayıt')
    expect(nameBox()).toBe(box)
    expect([box.value, box.selectionStart, document.activeElement]).toEqual(['Ağırl', 2, box])
  })

  it.each([
    ['untouched: it is marked again, and what is typed takes its place', null, ['Tonaj', 0, 5]],
    ['typed in: that stays, and so does where they are', 'Ağırl', ['Ağırl', 2, 2]],
  ] as const)('somebody else gives it another name, %s', async (_when, typed, then) => {
    const site = await openColumn()
    const box = nameBox()
    if (typed !== null) {
      type(box, typed)
      box.setSelectionRange(2, 2)
    }
    site.now.version += 1
    site.now.names = { load: named('Tonaj') }
    await comeBack()
    await pass(50)
    expect(title()).toBe('Tonaj')
    expect([box.value, box.selectionStart, box.selectionEnd]).toEqual(then)
    expect(document.activeElement).toBe(box)
  })

  it('that could not be read is read again; the name can be changed without it', async () => {
    const site = await openColumn('Yük', {}, { [COLUMN('load')]: networkDown })
    expect(said()).toContain('Kaç kayıtta dolu olduğu okunamadı.')
    type(nameBox(), 'Ağırlık')
    site.api.routes.set(COLUMN('load'), ok(PAGE))
    await click(button('Yeniden dene'))
    await pass(10)
    expect(said()).toContain('312 kayıt')
    expect(nameBox().value).toBe('Ağırlık')
    await click(button('Devam'))
    await pass(10)
    expect(title()).toBe('Kaydetmeden önce')
  })

  it('says nothing of the package of a column that was added in the project', async () => {
    const columns: typeof DESIGN.columns = [
      { field: 'load', place: 'load', label: named('Yük'), isCustom: true },
    ]
    const design = { ...DESIGN, columns }
    await openColumn('Yük', {}, { [DESIGNS]: ok(design) })
    expect(said()).not.toContain('Hazır paketten')
    await click(button('Vazgeç'))
    expect(listed()).toEqual(['Yük: Sayı, kg, projede eklendi'])
  })

  it('and nothing speaks of taking a column away', async () => {
    await openColumn()
    expect(said()).not.toMatch(/kaldır|gerek kalmadı|yakında/i)
    await click(button('Vazgeç'))
    expect(said()).not.toMatch(/kaldır|yakında/i)
  })
})

describe('a column whose name cannot be changed (K31)', () => {
  it('has the same arrow; its page says so, asks nothing and has no box', async () => {
    const site = await openPanel()
    expect(all('.design-row .icon')).toHaveLength(all('.design-row').length)
    const before = site.api.calls.length
    await click(row('Parçalar'))
    await pass(QUIET)
    expect(title()).toBe('Parçalar')
    expect(document.activeElement?.textContent).toBe('Parçalar')
    expect(why()).toEqual([
      ...['Bu, 2 sütunun ortak başlığı.', 'Ortak başlıkların adı şimdilik değiştirilemez.'],
    ])
    expect(boxes()).toEqual([])
    expect([find('Devam'), find('Vazgeç')]).toEqual([undefined, undefined])
    expect(site.api.calls.length).toBe(before)
    await click(button('Geri dön'))
    expect(title()).toBe('Tabloyu düzenle')
    expect(document.activeElement).toBe(row('Parçalar'))
  })

  const FIXED = 'Bu sütunun adı şimdilik değiştirilemez.'
  it.each([
    [
      'repeated',
      'Bu, birlikte duran birkaç sütundan biri. Böyle sütunların adı şimdilik tek tek değiştirilemez.',
    ],
    ['linked', 'Bilgisi başka bir kayıttan gelir.'],
    ['program', 'Bu sütunu program doldurur.'],
  ] as const)('says why: %s', async (reason, text) => {
    const columns = DESIGN.columns.map((one) =>
      one.place === 'other' ? { ...one, why: reason } : one,
    )
    await openColumn('Başka bölümün sütunu', {}, { [DESIGNS]: ok({ ...DESIGN, columns }) })
    expect(why()).toEqual([FIXED, text])
  })

  it('a heading over columns that are not all seen says so without a number', async () => {
    const one = { field: null, place: 'group:nowhere', label: named('Uzak'), why: 'heading' }
    await openColumn('Uzak', {}, { [DESIGNS]: ok({ ...DESIGN, columns: [one] }) })
    expect(why()[0]).toBe('Bu, birkaç sütunun ortak başlığı.')
  })

  it('of another table: it is said where its name changes', async () => {
    const columns = DESIGN.columns.map((one) =>
      one.place === 'other' ? { ...one, of: named('Binalar') } : one,
    )
    await openColumn('Başka bölümün sütunu', {}, { [DESIGNS]: ok({ ...DESIGN, columns }) })
    expect(why()).toEqual([FIXED, 'Adı Binalar tablosunda değişir.'])
    await click(button('Geri dön'))
    expect(listed().at(-1)).toBe('Başka bölümün sütunu: Başka tablonun sütunu')
  })
})

describe('another name', () => {
  it('is read before it is given, and then given once', async () => {
    const site = await toEffect()
    expect(title()).toBe('Kaydetmeden önce')
    expect(all('.design-part').map(({ textContent }) => textContent)).toEqual([
      'Yük adı Ağırlık olacak.Yeni ad tablolarda, süzgeçlerde, kayıt pencerelerinde ve geçmişte görünür. Yazılmış bilgiler değişmez.',
    ])
    expect(said()).not.toContain('paket kurulumu')
    expect(names(site)).toEqual([['Ağırlık', false]])
    await click(button('Herkes için değiştir'))
    await pass(200)
    expect(names(site)).toEqual([
      ['Ağırlık', false],
      ['Ağırlık', true],
    ])
    expect([title(), band()]).toEqual([
      ...['Tabloyu düzenle', 'Yük adı Ağırlık oldu.Herkesin tablosunda yeni ad yazıyor.Geri al'],
    ])
    expect(listed()[1]).toBe('Ağırlık: Sayı, kg')
    expect(document.activeElement).toBe(row('Ağırlık'))
    // The table under it has it already.
    expect(grid()?.querySelector('[aria-label="Ağırlık"]')).not.toBeNull()
    expect(grid()?.querySelector('[aria-label="Yük"]')).toBeNull()
  })

  it('says in which tables it will stand where there are more, and what cannot be undone from then on', async () => {
    const effect = nameEffect('Ağırlık', {
      ...{ tables: [named('Asansör listesi'), named('Bakım')], endsInstallUndo: true },
    })
    await toEffect({}, { [RENAME]: ok({ result: 'effect', effect }) })
    expect(said()).toContain('Yeni adın görüneceği tablolarAsansör listesi, Bakım')
    expect(said()).toContain('paket kurulumu artık geri alınamaz')
  })

  it('pressed twice "Devam" gives nobody another name (K31)', async () => {
    const site = await openColumn()
    type(nameBox(), 'Ağırlık')
    await click(button('Devam'))
    expect(isShut('Herkes için değiştir')).toBe(true)
    await click(button('Herkes için değiştir'))
    expect(names(site)).toEqual([['Ağırlık', false]])
    await pass(QUIET)
    await click(button('Herkes için değiştir'))
    await click(button('Tabloya dön'))
    expect(panel()).not.toBeNull()
  })

  it('a row that was pressed twice opens one page, and no press reaches what is on it', async () => {
    await openPanel()
    await click(row('Yük'))
    expect(isShut('Devam')).toBe(true)
    await click(button('Vazgeç'))
    expect(title()).toBe('Yük')
  })

  it('the column was renamed meanwhile: the page takes that name, and is not wrong about it', async () => {
    const site = await openColumn()
    Object.assign(site.now, { version: 2, names: { load: named('Tonaj') } })
    await click(button('Devam'))
    await pass(50)
    expect([title(), nameBox().value]).toEqual(['Tonaj', 'Tonaj'])
    expect(names(site)).toEqual([])
    type(nameBox(), 'Yük')
    await click(button('Devam'))
    await pass(50)
    expect(title()).toBe('Kaydetmeden önce')
  })

  it.each([
    ['', 'Sütunun adını yazın.'],
    ['Yük', 'Sütunun adı zaten bu. Yeni bir ad yazın.'],
  ])('"%s": what is wrong is said at its box, and nothing is sent', async (name, text) => {
    const site = await openColumn()
    type(nameBox(), name)
    await click(button('Devam'))
    await pass(10)
    expect(alert()).toBe(text)
    expect(nameBox().getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(nameBox())
    expect(names(site)).toEqual([])
  })

  const TAKEN = { kind: 'table', label: named('Bakım') }
  it.each([
    [{ takenIn: TAKEN }, 'Bakım tablosunda bu adla bir sütun var. Başka bir ad verin.'],
    [
      { takenIn: { ...TAKEN, kind: 'records' } },
      'Bakım kayıtlarında bu ad kullanılıyor, ama hiçbir tabloda sütun olarak durmuyor. Başka bir ad verin.',
    ],
    [undefined, 'Bu kayıtlarda aynı adlı bir sütun var. Başka bir ad verin.'],
  ])('that is taken: where, at its box (%o)', async (details, text) => {
    await openColumn('Yük', {}, { [RENAME]: fail(409, 'column_name_taken', details) })
    type(nameBox(), 'Kat')
    await click(button('Devam'))
    await pass(50)
    expect(alert()).toBe(text)
    expect([title(), nameBox().value, document.activeElement]).toEqual(['Yük', 'Kat', nameBox()])
  })

  it.each([
    ['definition_outdated', 409, 'Bu proje hazır paketin eski sürümüyle kurulmuş'],
    ['project_archived', 409, 'Bu proje arşivlendi.'],
    ['table_change_limit_reached', 429, 'Bu projede bir günde yapılabilecek tablo değişikliği'],
    ['column_rejected', 422, 'Sütunun adı bu haliyle değiştirilemiyor. Hiçbir şey değişmedi.'],
  ])('%s: it is said, and what was typed is there', async (code, status, text) => {
    await openColumn('Yük', {}, { [RENAME]: fail(status, code) })
    type(nameBox(), 'Ağırlık')
    await click(button('Devam'))
    await pass(50)
    expect(alert()).toContain(text)
    expect(alert()).not.toMatch(/ekle|[Rr]oller/)
    expect([title(), nameBox().value]).toEqual(['Yük', 'Ağırlık'])
  })

  it('that was typed is not lost without a question', async () => {
    const site = await openColumn()
    const box = nameBox()
    type(box, 'Ağırlık')
    for (const way of [
      () => {
        escape()
        return Promise.resolve()
      },
      () => click(all('.filter-panel-close').at(-1) as HTMLElement),
      () => click(button('Vazgeç')),
      () => click(all('.design-back')[0] as HTMLElement),
    ]) {
      await way()
      expect(question()).toContain('Sütunun adı değişmedi')
      expect(question()).toContain('Yazdıklarınız silinsin mi?')
      await click(button('Burada kal'))
      expect([nameBox(), box.value]).toEqual([box, 'Ağırlık'])
    }
    // As it was: there is nothing to ask about.
    type(box, 'Yük')
    await click(button('Vazgeç'))
    expect(title()).toBe('Tabloyu düzenle')
    expect(document.activeElement).toBe(row('Yük'))
    expect(names(site)).toEqual([])
  })

  it('somebody else was quicker: the summary is new, and is to be agreed to again', async () => {
    const site = await toEffect()
    site.now.version += 1
    await click(button('Herkes için değiştir'))
    await pass(50)
    expect(alert()).toContain('Siz bakarken projede başka bir değişiklik kaydedildi.')
    expect(names(site).map(([, isAgreed]) => isAgreed)).toEqual([false, true, false])
    await click(button('Herkes için değiştir'))
    expect(names(site)).toHaveLength(3)
    await pass(QUIET)
    await click(button('Herkes için değiştir'))
    await pass(50)
    expect(band()).toContain('Yük adı Ağırlık oldu.')
  })

  it('the column is gone meanwhile: they are back in the list, and that is said', async () => {
    const site = await toEffect()
    site.now.version += 1
    const columns = DESIGN.columns.filter(({ field }) => field !== 'load')
    const design = { ...DESIGN, baseVersionId: 'version-2', columns }
    site.api.routes.set(DESIGNS, ok(design))
    await click(button('Herkes için değiştir'))
    await pass(50)
    expect([title(), alert()]).toEqual(['Tabloyu düzenle', 'Bu sütun artık tabloda yok.'])
    expect(listed().join()).not.toContain('Yük')
  })

  it('an answer that is lost twice: nobody knows, and pressed again it is changed once (K31)', async () => {
    const site = await toEffect()
    const own = site.api.routes.get(RENAME) as Handler
    // It was done, and the answers were lost.
    site.api.routes.set(RENAME, async (body) => {
      await own(body)
      return networkDown(body)
    })
    await click(button('Herkes için değiştir'))
    await pass(3_000)
    expect(alert()).toContain('adın değişip değişmediği bilinmiyor')
    expect(isShut('Geri dön')).toBe(true)
    escape()
    expect(question()).toContain('Adın değişip değişmediği bilinmiyor.')
    await click(button('Burada kal'))
    site.api.routes.set(RENAME, own)
    await click(button('Yeniden dene'))
    await pass(100)
    expect(band()).toContain('Yük adı Ağırlık oldu.')
    expect(site.now.version).toBe(2)
  })

  it('only what was typed is left once they may change the table no more', async () => {
    const site = await openColumn()
    type(nameBox(), 'Ağırlık')
    Object.assign(site.now, { version: 2, mayDesign: false })
    await comeBack()
    expect(alert()).toBe('Bu tabloyu artık düzenleyemezsiniz. Sütunun adı değişmedi.')
    expect(said()).toContain('Yazdığınız: Ağırlık')
    expect(said()).not.toMatch(/Yük|312|Yönetici/)
    expect(boxes()).toEqual([])
  })

  it('stays where it is while the table under it is read anew, with the focus', async () => {
    const site = await openColumn()
    const box = nameBox()
    type(box, 'Ağırlık')
    site.now.version += 1
    await comeBack()
    expect([nameBox(), box.value, document.activeElement]).toEqual([box, 'Ağırlık', box])
    await click(button('Devam'))
    await pass(50)
    expect([title(), alert()]).toEqual(['Kaydetmeden önce', ''])
  })
})

describe('the last change was another name', () => {
  const RENAMED: ReturnType<typeof undoOf> = {
    ...{ ...undoOf('patch-1'), is: 'rename' },
    ...{ label: named('Ağırlık'), was: named('Yük') },
  }

  it('it is told as that, with when it was, and is taken back though something is written there', async () => {
    const site = await openPanel({ undo: RENAMED, names: { load: named('Ağırlık') } })
    expect(said()).toContain('Son değişiklik: Yük adı Ağırlık oldu.')
    expect(said()).toMatch(/26\.12\.2026/)
    expect(said()).not.toContain('eklendi')
    await click(button('Geri al'))
    await pass(100)
    expect(sent(site, REVERT)).toMatchObject([{ patchId: 'patch-1' }])
    expect(band()).toBe('Sütunun adı yeniden Yük oldu.Herkesin tablosunda eski ad yazıyor.')
    expect(listed()[1]).toBe('Yük: Sayı, kg')
    expect(grid()?.querySelector('[aria-label="Yük"]')).not.toBeNull()
  })

  it('and somebody else has added a column since: the button is of that, and says so (K31)', async () => {
    const site = await toEffect()
    await click(button('Herkes için değiştir'))
    await pass(QUIET)
    site.now.version += 1
    site.now.undo = undoOf('of-other', false, 'Onlarınki')
    await comeBack()
    expect(band()).toBe('')
    expect(said()).toContain('Son değişiklik: Onlarınki eklendi.')
    expect(said()).not.toContain('Yük adı')
    expect(isShut('Geri al')).toBe(true)
  })
})

it('a table of an old package has no way to a column', async () => {
  await openPanel({ isOutdated: true })
  expect(listed()).toHaveLength(5)
  expect(all('button.design-row')).toEqual([])
  expect(all('.design-row .icon')).toEqual([])
})
