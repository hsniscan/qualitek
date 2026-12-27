import { act } from 'react'
import { describe, expect, it } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import type { GridColumn } from '../grid/types.ts'
import { named } from '../test/fixtures.ts'
import { choose, click, fail, networkDown, type } from '../test/harness.tsx'
import { GONE, layoutOf, LIFT_COLUMNS } from './test-design.ts'
import {
  alert,
  all,
  ARRANGE,
  band,
  button,
  comeBack,
  escape,
  find,
  isShut,
  openPanel,
  panel,
  pass,
  press,
  QUIET,
  REVERT,
  said,
  sent,
  title,
  type Site,
} from './test-panel.tsx'

// "Sıra ve görünüm" in "Tabloyu düzenle" (decision 0031, 6b-6, Adım 3 and K43): the order of the columns for everybody and
// which of them start hidden. Nothing is saved before it was read what it does.

const door = { id: 'parts.door', label: named('Kapı') }
/** With two columns under one heading. */
const COLUMNS: readonly GridColumn[] = [
  ...LIFT_COLUMNS.slice(0, 2),
  { path: 'door.width', label: named('En'), name: named('Kapı, En'), type: 'text', top: door },
  { path: 'door.height', label: named('Boy'), name: named('Kapı, Boy'), type: 'text', top: door },
  ...LIFT_COLUMNS.slice(4),
]
const LAYOUT = layoutOf(COLUMNS, ['lift_no', 'built'])
const ORDER = ['load', 'door.width', 'door.height', 'built', 'other']
const FIRST = { columns: COLUMNS, layout: LAYOUT }

async function openLayout(...[first, more]: Parameters<typeof openPanel>): Promise<Site> {
  const site = await openPanel({ ...FIRST, ...first }, more)
  await click(button('Sıra ve görünüm'))
  await pass(QUIET)
  return site
}
/** Every row, as it is read: its name, what is said of it, and `+` where it is otherwise than everybody has it. */
const rows = (): readonly string[] =>
  all('.layout-row').map(
    (one) =>
      `${one.classList.contains('is-changed') ? '+' : ''}${
        one.querySelector('.layout-name')?.textContent.trim() ?? ''
      }`,
  )
const box = (name: string): HTMLInputElement => {
  const found = all('.layout-row input').find((one) => one.ariaLabel === name)
  if (found === undefined) throw new Error(`no box "${name}"`)
  return found as HTMLInputElement
}
const place = (): HTMLSelectElement => {
  const [found] = all('.layout-strip select')
  if (found === undefined) throw new Error('no place is asked for')
  return found as HTMLSelectElement
}
const told = (): string | undefined =>
  all('.design-step [role="status"]').map(({ textContent }) => textContent)[0]
const layouts = (site: Site): readonly unknown[] =>
  sent(site, ARRANGE).map(({ order, hidden, confirmed }) => ({ order, hidden, confirmed }))
const question = (): string => all('.dialog[open]').at(-1)?.textContent ?? ''
const parts = (): readonly (readonly (string | null)[])[] =>
  all('.design-part').map((one) => [...one.children].map(({ textContent }) => textContent))

describe('the page', () => {
  it('is reached between "Sütun ekle" and "Kaldırılmış sütunlar", and says what is done there', async () => {
    await openPanel({ ...FIRST, gone: [GONE] })
    expect(all('.design-ways button').map(({ textContent }) => textContent)).toEqual([
      ...['Sütun ekle', 'Sıra ve görünüm', 'Kaldırılmış sütunlar'],
    ])
    await click(button('Sıra ve görünüm'))
    expect(title()).toBe('Sıra ve görünüm')
    expect(said()).toContain('Buradaki değişiklik herkesin tablosunu değiştirir.')
    expect(all('.layout-top p')[0]?.textContent).toBe(
      'Sütunu tutup sürükleyin ya da “Taşı”ya basın. Kutusunu boşalttığınız sütun herkesin tablosunda gizlenir.',
    )
    expect(all('.layout-ways button').map(({ textContent }) => textContent)).toEqual([
      ...['Kendi ekranımdaki düzeni al', 'Hazır düzene dön'],
    ])
    expect(all('.layout-fixed')[0]?.textContent).toBe('Her zaman solda duranlar: Asansör no')
    expect(rows()).toEqual([
      ...['Yük', 'Kapı 2 sütun', 'Yapıldı yeni kayıtta gerekli', 'Başka bölümün sütunu'],
    ])
    await pass(QUIET)
    await click(button('Vazgeç'))
    expect(title()).toBe('Tabloyu düzenle')
    expect(document.activeElement).toBe(button('Sıra ve görünüm'))
  })

  it('a column a new record needs has no box, and is moved all the same (K39)', async () => {
    const site = await openLayout()
    expect(all('.layout-row input').map(({ ariaLabel }) => ariaLabel)).toEqual([
      ...['Yük', 'Kapı', 'Başka bölümün sütunu'],
    ])
    await click(button('Yapıldı: taşı'))
    choose(place(), '0')
    await click(button('Devam'))
    await pass(QUIET)
    expect(layouts(site)).toEqual([
      {
        order: ['built', 'load', 'door.width', 'door.height', 'other'],
        ...{ hidden: [], confirmed: false },
      },
    ])
  })

  it('a heading opens, and each column in it has its own box and its own place', async () => {
    await openLayout()
    await click(button('Kapı: içindeki sütunlar'))
    expect(rows().slice(1, 4)).toEqual(['Kapı 2 sütun', 'En', 'Boy'])
    await click(box('Boy'))
    expect(rows().slice(1, 4)).toEqual(['+Kapı 1 / 2', 'En', '+Boy herkes için gizli'])
    expect(box('Kapı').indeterminate).toBe(true)
    await click(button('Boy: taşı'))
    expect([...place().options].map(({ text }) => text)).toEqual([
      'En başta',
      'En sütununun sağında',
    ])
    await click(button('Bir yukarı'))
    // Of two that have changed places the one they moved counts as moved, here as in the summary.
    expect(rows().slice(1, 4)).toEqual(['+Kapı 1 / 2', '+Boy herkes için gizli, taşındı', 'En'])
    expect(told()).toBe('Boy: 2 içinde 1. sırada')
  })

  it('with nothing changed "Devam" asks for nothing, and says why', async () => {
    const site = await openLayout()
    await click(button('Devam'))
    expect(alert()).toBe('Ortak düzen zaten böyle; değişen bir şey yok.')
    expect(layouts(site)).toEqual([])
    await click(box('Yük'))
    expect(alert()).toBe('')
  })
})

describe('"Taşı"', () => {
  it('asks for the new place under the row, and says what came of it', async () => {
    await openLayout()
    await click(button('Yük: taşı'))
    expect(all('.layout-strip label')[0]?.textContent).toBe('Yeni yeri')
    expect([...place().options].map(({ text }) => text)).toEqual([
      ...['En başta', 'Kapı grubunun sağında', 'Yapıldı sütununun sağında'],
      'Başka bölümün sütunu sütununun sağında',
    ])
    expect(place().value).toBe('0')
    choose(place(), '2')
    expect(rows()).toEqual([
      ...['Kapı 2 sütun', 'Yapıldı yeni kayıtta gerekli', '+Yük taşındı', 'Başka bölümün sütunu'],
    ])
    expect(told()).toBe('Yük: 4 içinde 3. sırada')
    expect(place().selectedOptions[0]?.text).toBe('Yapıldı sütununun sağında')
    await click(button('Yük: kapat'))
    expect(all('.layout-strip')).toEqual([])
  })

  it('step by step, and whoever has moved it stays on the button (K43)', async () => {
    await openLayout()
    await click(button('Yük: taşı'))
    expect(isShut('Bir yukarı')).toBe(true)
    const down = button('Bir aşağı')
    down.focus()
    for (const at of [2, 3, 4]) {
      await click(down)
      expect(told()).toBe(`Yük: 4 içinde ${String(at)}. sırada`)
      expect(document.activeElement).toBe(down)
    }
    expect(isShut('Bir aşağı')).toBe(true)
    await click(down)
    expect(rows().at(-1)).toBe('+Yük taşındı')
  })
})

describe('dragging a row by its grip', () => {
  /** Where the rows are, as nothing is laid out here: each 40 high, from 100. */
  const layOut = (): void => {
    for (const [at, one] of all('.layout-list > .layout-row').entries())
      one.getBoundingClientRect = () => new DOMRect(0, 100 + at * 40, 400, 40)
    const body = panel()?.querySelector('.filter-panel-body')
    if (body != null) body.getBoundingClientRect = () => new DOMRect(0, 0, 400, 900)
  }
  const pointer = async (type: string, target: EventTarget, clientY: number): Promise<void> => {
    await act(async () => {
      const what = { clientY, bubbles: true, cancelable: true, button: 0, pointerId: 1 }
      target.dispatchEvent(new PointerEvent(type, what))
      await Promise.resolve()
    })
  }
  const grip = (at: number): HTMLElement => {
    const found = all('.layout-grip')[at]
    if (found === undefined) throw new Error('no grip')
    return found
  }
  const line = (): readonly string[] =>
    all('.layout-row:is(.is-line-before, .is-line-after)').map(
      (one) =>
        `${one.classList.contains('is-line-before') ? 'before' : 'after'} ${
          one.querySelector('.layout-name')?.firstChild?.textContent ?? ''
        }`,
    )

  it('shows where it goes, and puts it there once it is let go of (K43)', async () => {
    const site = await openLayout()
    layOut()
    await pointer('pointerdown', grip(0), 120)
    expect(line()).toEqual([])
    await pointer('pointermove', document, 170)
    expect(line()).toEqual(['before Yapıldı'])
    // Nothing is another one yet.
    expect(rows()[0]).toBe('Yük')
    await pointer('pointermove', document, 250)
    expect(line()).toEqual(['after Başka bölümün sütunu'])
    await pointer('pointermove', document, 210)
    await pointer('pointerup', document, 210)
    expect(rows()).toEqual([
      ...['Kapı 2 sütun', 'Yapıldı yeni kayıtta gerekli', '+Yük taşındı', 'Başka bölümün sütunu'],
    ])
    expect(told()).toBe('Yük: 4 içinde 3. sırada')
    // They go on at the row.
    expect(document.activeElement).toBe(button('Yük: taşı'))
    expect(all('.is-dragged')).toEqual([])
    await click(button('Devam'))
    expect(sent(site, ARRANGE)[0]?.order).toEqual([
      ...['door.width', 'door.height', 'built', 'load', 'other'],
    ])
  })

  it('Escape lets go of it, and closes nothing', async () => {
    await openLayout()
    layOut()
    await pointer('pointerdown', grip(0), 120)
    await pointer('pointermove', document, 250)
    expect(all('.is-dragged')).toHaveLength(1)
    const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => {
      button('Devam').dispatchEvent(key)
    })
    // The browser closes a window by it only where nobody has taken it.
    expect(key.defaultPrevented).toBe(true)
    expect(all('.is-dragged')).toEqual([])
    await pointer('pointerup', document, 250)
    expect(rows()[0]).toBe('Yük')
    expect(title()).toBe('Sıra ve görünüm')
    press('Escape')
    expect(question()).toBe('')
  })

  it('a touch that becomes something else moves nothing, nor does one beside the grip', async () => {
    await openLayout()
    layOut()
    await pointer('pointerdown', grip(0), 120)
    await pointer('pointermove', document, 250)
    await pointer('pointercancel', document, 250)
    expect(rows()[0]).toBe('Yük')
    await pointer('pointerdown', all('.layout-name')[0] ?? document, 120)
    await pointer('pointermove', document, 250)
    expect(all('.is-dragged')).toEqual([])
    await pointer('pointerup', document, 250)
    expect(rows()[0]).toBe('Yük')
  })
})

describe('what is taken from elsewhere', () => {
  it('their own screen, as it is at that moment; what a new record needs stays, and that is said', async () => {
    const own = { ...AS_DEFINED, order: ['built', 'load', 'door.width', 'door.height', 'other'] }
    const site = await openLayout({ own: { ...own, hidden: ['built', 'load'] } })
    expect(rows()[0]).toBe('Yük')
    await click(button('Kendi ekranımdaki düzeni al'))
    expect(rows()).toEqual([
      ...['+Yapıldı yeni kayıtta gerekli, taşındı', '+Yük herkes için gizli', 'Kapı 2 sütun'],
      'Başka bölümün sütunu',
    ])
    expect(alert()).toBe(
      'Sizin ekranınızda gizli olan ama yeni kayıtta gereken sütun burada açık kaldı: Yapıldı.',
    )
    // Only what stands here is another one: nothing was asked for.
    expect(layouts(site)).toEqual([])
    await click(button('Devam'))
    expect(layouts(site)).toEqual([{ order: own.order, hidden: ['load'], confirmed: false }])
  })

  it('the ready arrangement: the order the table was made in, with every column (K37)', async () => {
    const [no, load, ...others] = LAYOUT.columns
    const moved = [no, ...others, load].flatMap((one) => one ?? [])
    const site = await openLayout({ layout: { ...LAYOUT, columns: moved, hidden: ['other'] } })
    expect(rows()).toEqual([
      ...['Kapı 2 sütun', 'Yapıldı yeni kayıtta gerekli'],
      ...['Başka bölümün sütunu herkes için gizli', 'Yük'],
    ])
    await click(button('Hazır düzene dön'))
    expect(told()).toBe('Sütunlar hazır düzende.')
    await click(button('Devam'))
    expect(layouts(site)).toEqual([{ order: ORDER, hidden: [], confirmed: false }])
  })
})

describe('before it is saved', () => {
  it('once it is saved what was moved is told from the others in the table; the list begins at the left', async () => {
    const site = await openLayout()
    await click(button('Yapıldı: taşı'))
    choose(place(), '0')
    await click(button('Devam'))
    await pass(QUIET)
    await click(button('Herkes için kaydet'))
    await pass(QUIET)
    const marked = (): readonly (string | null)[] =>
      all('.grid-heading.is-added').map((one) => one.getAttribute('aria-label'))
    expect(marked()).toEqual(['Yapıldı'])
    // Written in the middle, a column that always stays at the left is still the first of the list.
    const [no, ...others] = site.now.columns
    site.now.columns = [...others, ...(no === undefined ? [] : [no])]
    await comeBack()
    await pass(QUIET)
    expect(all('.design-row .design-name')[0]?.textContent).toBe('Asansör no')
    await click(button('Geri al'))
    await pass(QUIET)
    expect(marked()).toEqual([])
  })

  it('a heading is told of once, with how many columns, or with which of them', async () => {
    await openLayout()
    await click(box('Kapı'))
    await click(box('Yük'))
    await click(button('Devam'))
    await pass(QUIET)
    expect(parts()[0]?.slice(0, 3)).toEqual(['Herkes için gizlenen', 'Yük', 'Kapı, 2 sütun'])
    await click(button('Geri dön'))
    await pass(QUIET)
    await click(button('Kapı: içindeki sütunlar'))
    await click(box('En'))
    await click(button('Devam'))
    await pass(QUIET)
    expect(parts()[0]?.slice(0, 3)).toEqual(['Herkes için gizlenen', 'Yük', 'Kapı: Boy'])
  })

  it('what they moved themselves is said with it, and with nothing else', async () => {
    const site = await openLayout()
    await click(button('Yapıldı: taşı'))
    await click(button('Bir yukarı'))
    await click(button('Devam'))
    await pass(QUIET)
    expect(sent(site, ARRANGE).map(({ taken }) => taken)).toEqual([['built']])
  })

  const names = (...all: readonly string[]): { path: string; label: ReturnType<typeof named> }[] =>
    all.map((name) => ({ path: name, label: named(name) }))
  async function toEffect(...given: Parameters<typeof openLayout>): Promise<Site> {
    const site = await openLayout(...given)
    await click(box('Yük'))
    await click(button('Devam'))
    await pass(QUIET)
    return site
  }

  it('it is read what it does and to whom; only then it is saved, by the same request (K34)', async () => {
    const site = await toEffect()
    expect(title()).toBe('Kaydetmeden önce')
    expect(parts()).toEqual([
      [
        ...['Herkes için gizlenen', 'Yük'],
        'İçindeki bilgi silinmez, öteki ekranlarda hiçbir şey değişmez. İsteyen, “Sütunlar” ile kendi ekranında yine açar.',
      ],
      [
        'Kimin ekranı değişir',
        'Asansör listesi tablosunu gören herkesin; taşeron ve işveren dahil.',
        'Herkes bu düzene geçer: kişilerin kendi ekranında yaptığı sıra ve gizlemeler kalkar. Program bunu onlara söyler; isteyen sonra kendi ekranını yine değiştirir.',
      ],
      [
        'Değişmeyenler',
        'Kimin hangi sütunu görebildiği, “Roller” sayfasındaki gibi kalır. Öteki tablolar da kendi düzeninde kalır.',
      ],
    ])
    const hidden = { order: ORDER, hidden: ['load'] }
    expect(layouts(site)).toEqual([{ ...hidden, confirmed: false }])
    await click(button('Herkes için kaydet'))
    await pass(QUIET)
    expect(layouts(site)[1]).toEqual({ ...hidden, confirmed: true })
    expect(new Set(sent(site, ARRANGE).map(({ id }) => id)).size).toBe(1)
    expect(title()).toBe('Tabloyu düzenle')
    expect(band()).toBe('Ortak düzen değişti.1 sütun herkes için gizlendi.Geri al')
    expect(all('.design-row')[1]?.textContent).toBe('Yük Sayı, kg, herkes için gizli')
    await click(button('Geri al'))
    await pass(QUIET)
    expect(site.api.calledWith(REVERT)).toHaveLength(1)
    expect(band()).toBe('Ortak düzen eski haline döndü.')
    expect(all('.design-row')[1]?.textContent).toBe('Yük Sayı, kg')
  })

  it('every kind of move has its sentence, and of many only the first five are told', async () => {
    const [a, b] = [named('A'), named('B')]
    const moved = [
      { path: 'load', label: named('Yük'), after: a },
      { path: 'x', label: named('X'), after: null },
      { path: 'y', label: named('Y'), after: a, within: b },
      { path: 'z', label: named('Z'), after: null, within: b },
      ...names('P', 'Q', 'R').map((one) => ({ ...one, after: a })),
    ]
    await toEffect({ effect: { moved } })
    expect(parts()[0]).toEqual([
      ...['Yeri değişen', 'Yük, A sütununun sağına geçer.', 'X, en başa geçer.'],
      ...['Y, B içinde A sütununun sağına geçer.', 'Z, B içinde en başa geçer.'],
      ...['P, A sütununun sağına geçer.', 've 2 sütun daha'],
    ])
    expect(all('.design-part b')[0]?.textContent).toBe('Yük')
  })

  it.each([
    [
      names('Yük'),
      'Yeni satırda bugünkü gibi kendiliğinden dolmayı sürdürürler; dolan değer tabloda görünmez.',
    ],
    [
      names('Yük', 'Hız'),
      'Yük: yeni satırda bugünkü gibi kendiliğinden dolmayı sürdürür; dolan değer tabloda görünmez.',
    ],
  ])('says which of those go on being filled in: %#', async (hidden, text) => {
    await toEffect({ effect: { hidden, filledUnseen: names('Yük'), endsInstallUndo: true } })
    expect(parts()[0]?.at(-1)).toBe(text)
    expect(all('.design-note')[0]?.textContent).toBe(
      'Bu, projede yapılan ilk değişiklik. Kaydedince paket kurulumu artık geri alınamaz.',
    )
  })

  it('and what is seen again', async () => {
    await openLayout({ layout: { ...LAYOUT, hidden: ['load', 'other'] } })
    await click(box('Yük'))
    await click(box('Başka bölümün sütunu'))
    await click(button('Devam'))
    expect(parts()[0]).toEqual(['Yeniden görünen', 'Yük ve Başka bölümün sütunu'])
  })

  it('"Geri dön" finds everything as it was arranged', async () => {
    const site = await toEffect()
    await click(button('Geri dön'))
    await pass(QUIET)
    expect(title()).toBe('Sıra ve görünüm')
    expect(rows()[0]).toBe('+Yük herkes için gizli')
    expect(layouts(site)).toHaveLength(1)
  })

  it('an answer that is lost: pressed again it is the same request', async () => {
    const site = await toEffect()
    const answers = site.api.routes.get(ARRANGE)
    site.api.routes.set(ARRANGE, networkDown)
    await click(button('Herkes için kaydet'))
    await pass(60_000)
    expect(alert()).toContain('düzenin kaydedilip kaydedilmediği bilinmiyor')
    if (answers !== undefined) site.api.routes.set(ARRANGE, answers)
    await click(button('Yeniden dene'))
    await pass(QUIET)
    const agreed = sent(site, ARRANGE).filter(({ confirmed }) => confirmed)
    expect(new Set(agreed.map(({ id }) => id)).size).toBe(1)
    expect(band()).toContain('Ortak düzen değişti.')
  })

  it('it is refused: that is said in its own words, and nothing is lost', async () => {
    const refusal = fail(400, 'validation_failed')
    await openLayout({}, { [ARRANGE]: refusal })
    await click(box('Yük'))
    await click(button('Devam'))
    await pass(QUIET)
    expect(alert()).toBe('Düzen bu haliyle kaydedilemiyor. Hiçbir şey değişmedi.')
    expect(rows()[0]).toBe('+Yük herkes için gizli')
  })
})

describe('what was arranged and not saved', () => {
  it.each([
    ['"Vazgeç"', () => click(button('Vazgeç'))],
    ['the way back', () => click(all('.design-back')[0] ?? document.body)],
    [
      'closing',
      () => {
        escape()
        return Promise.resolve()
      },
    ],
  ])('is not let go without a question: %s', async (way, leave) => {
    await openLayout()
    await click(box('Yük'))
    await leave()
    expect(question()).toContain('Ortak düzen değişmedi')
    expect(question()).toContain('Yaptığınız değişiklikler silinsin mi?')
    await click(button('Burada kal'))
    expect(rows()[0]).toBe('+Yük herkes için gizli')
    await leave()
    await click(button('Sil ve çık'))
    await pass(QUIET)
    if (way === 'closing') expect(panel()).toBeNull()
    else expect(title()).toBe('Tabloyu düzenle')
  })

  it('put back as it was there is nothing to ask', async () => {
    await openLayout()
    await click(box('Yük'))
    await click(box('Yük'))
    await click(button('Vazgeç'))
    expect(question()).toBe('')
    expect(title()).toBe('Tabloyu düzenle')
  })

  it('stays when the table becomes another one, and that is said', async () => {
    const site = await openLayout()
    await click(box('Yük'))
    await click(button('Başka bölümün sütunu: taşı'))
    choose(place(), '0')
    const paint: GridColumn = {
      path: 'paint',
      label: named('Boya'),
      name: named('Boya'),
      type: 'text',
    }
    const [no, ...others] = COLUMNS.filter(({ path }) => path !== 'built')
    const next = [no, paint, ...others].flatMap((one) => one ?? [])
    site.now.version += 1
    site.now.columns = next
    site.now.layout = layoutOf(next)
    await comeBack()
    await pass(QUIET)
    expect(alert()).toBe(
      'Siz bakarken bu tablo değişti. Taşıdıklarınız ve gizledikleriniz duruyor; yeni sütunlar yerine girdi, kalkanlar listeden çıktı.',
    )
    expect(rows()).toEqual([
      // It was put at the very front, and is there still.
      ...['+Başka bölümün sütunu taşındı', 'Boya', '+Yük herkes için gizli', 'Kapı 2 sütun'],
    ])
    await click(button('Devam'))
    await pass(QUIET)
    expect(sent(site, ARRANGE)).toMatchObject([
      { baseVersionId: 'version-2', hidden: ['load'], confirmed: false },
    ])
  })

  it('and before an agreement: the summary is shown anew first', async () => {
    const site = await openLayout()
    await click(box('Yük'))
    await click(button('Devam'))
    await pass(QUIET)
    site.now.version += 1
    site.now.layout = { ...LAYOUT, hidden: ['other'] }
    await click(button('Herkes için kaydet'))
    await pass(QUIET)
    expect(title()).toBe('Kaydetmeden önce')
    expect(alert()).toContain('Özet yenilendi; yeniden okuyup onaylayın.')
    expect(sent(site, ARRANGE).map(({ hidden, confirmed }) => [hidden, confirmed])).toEqual([
      [['load'], false],
      [['load'], true],
      // What somebody else has hidden meanwhile stays hidden.
      [['load', 'other'], false],
    ])
  })

  it('goes with the right to change the table, without a question', async () => {
    const site = await openLayout()
    await click(box('Yük'))
    site.now.version += 1
    site.now.mayDesign = false
    await comeBack()
    await pass(QUIET)
    expect(rows()).toEqual([])
    expect(alert()).toBe('Bu tabloyu artık düzenleyemezsiniz.')
  })
})

describe('the page of one column', () => {
  async function openColumn(name: string, ...given: Parameters<typeof openPanel>): Promise<Site> {
    const site = await openPanel({ ...FIRST, ...given[0] }, given[1])
    const row = all('button.design-row').find(
      (one) => one.querySelector('.design-name')?.textContent === name,
    )
    await click(row ?? document.body)
    await pass(QUIET)
    return site
  }
  const ways = (): readonly (string | null)[] =>
    all('.design-removal *:is(h3, h4, p, button)').map(({ textContent }) => textContent)

  it('puts hiding and removing side by side', async () => {
    await openColumn('Yük')
    expect(ways()).toEqual([
      'Bu sütun tabloda durmasın mı?',
      'Yalnız tabloda yer kaplamasın',
      'Herkesin tablosunda gizlenir. Bilgisi silinmez, öteki ekranlarda bir şey değişmez; isteyen kendi ekranında açar.',
      'Herkes için gizle',
      'Projede hiç kullanılmıyor',
      'Her ekrandan kalkar, kimse kendi ekranında açamaz. İçinde yazılanlar arşivde durur, sütun sonra geri getirilebilir.',
      'Sütunu kaldır',
    ])
  })

  it('"Herkes için gizle" leads to the summary at once, and back to the page', async () => {
    const site = await openColumn('Yük')
    await click(button('Herkes için gizle'))
    await pass(QUIET)
    expect(title()).toBe('Kaydetmeden önce')
    expect(parts()[0]?.slice(0, 2)).toEqual(['Herkes için gizlenen', 'Yük'])
    expect(layouts(site)).toEqual([{ order: ORDER, hidden: ['load'], confirmed: false }])
    await click(button('Geri dön'))
    await pass(QUIET)
    expect(title()).toBe('Yük')
    await click(button('Herkes için gizle'))
    await pass(QUIET)
    await click(button('Herkes için kaydet'))
    await pass(QUIET)
    expect(sent(site, ARRANGE).map(({ confirmed }) => confirmed)).toEqual([false, false, true])
    expect(new Set(sent(site, ARRANGE).map(({ id }) => id)).size).toBe(1)
    expect(band()).toContain('1 sütun herkes için gizlendi.')
  })

  it('is not asked for while another name stands in the box: it would be gone', async () => {
    const site = await openColumn('Yük')
    const [name] = all('.design-step input[type="text"]')
    if (name === undefined) throw new Error('no name')
    type(name as HTMLInputElement, 'Ağırlık')
    await click(button('Herkes için gizle'))
    await pass(QUIET)
    expect(title()).toBe('Yük')
    expect(alert()).toContain('Yazdığınız yeni ad henüz kaydedilmedi.')
    expect(layouts(site)).toEqual([])
    type(name as HTMLInputElement, 'Yük')
    await click(button('Herkes için gizle'))
    await pass(QUIET)
    expect(title()).toBe('Kaydetmeden önce')
  })

  it('of one that starts hidden: "Herkes için göster"', async () => {
    const site = await openColumn('Yük', { layout: { ...LAYOUT, hidden: ['load', 'other'] } })
    expect(find('Herkes için gizle')).toBeUndefined()
    expect(document.body.textContent).toContain('Herkesin tablosunda gizli durur.')
    expect(document.body.textContent).not.toContain('Yalnız tabloda yer kaplamasın')
    await click(button('Herkes için göster'))
    await pass(QUIET)
    expect(parts()[0]).toEqual(['Yeniden görünen', 'Yük'])
    expect(layouts(site)).toEqual([{ order: ORDER, hidden: ['other'], confirmed: false }])
  })

  it('of one a new record needs, and of one that stays at the left, only the other way is there (K39)', async () => {
    await openColumn('Yapıldı')
    expect(find('Herkes için gizle')).toBeUndefined()
    expect(find('Sütunu kaldır')).toBeDefined()
    await click(button('Vazgeç'))
    await pass(QUIET)
    await click(all('button.design-row')[0] ?? document.body)
    await pass(QUIET)
    expect(title()).toBe('Asansör no')
    expect(find('Herkes için gizle')).toBeUndefined()
  })

  it('somebody else has hidden it meanwhile: there is nothing left to save, and that is said', async () => {
    const site = await openColumn('Yük')
    site.now.version += 1
    site.now.layout = { ...LAYOUT, hidden: ['load'] }
    await click(button('Herkes için gizle'))
    await pass(QUIET)
    expect(title()).toBe('Yük')
    expect(alert()).toBe('Ortak düzen zaten böyle; değişen bir şey yok.')
    expect(find('Herkes için göster')).toBeDefined()
    expect(sent(site, ARRANGE)).toHaveLength(1)
  })
})

it('the last change is told with its numbers also when the panel is opened later', async () => {
  const undo = { patchId: 'patch-1', is: 'arrange', at: '2026-12-26T10:00:00.000Z' } as const
  const counts = { moved: 1, hidden: 2, shown: 3 }
  await openPanel({ ...FIRST, undo: { ...undo, label: {}, isUsed: false, counts } })
  const texts = all('.design-band.is-last p').map(({ textContent }) => textContent)
  expect(texts.slice(0, 2)).toEqual([
    'Ortak düzen değişti.',
    '1 sütun taşındı, 2 sütun herkes için gizlendi, 3 sütun yeniden göründü.',
  ])
  expect(texts).toHaveLength(3)
})
