import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NewColumn, TableDesign } from '../api/views-client.ts'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import type { GridColumn } from '../grid/types.ts'
import { at, openShell, withMenu } from '../shell/test-support.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import { TARIFF } from '../test/form-fixtures.ts'
import {
  choose,
  click,
  fail,
  gate,
  hang,
  networkDown,
  ok,
  setupDom,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import './designing.ts'
import { DESIGN, EFFECT, LIFT_COLUMNS, undoOf } from './test-design.ts'

// "Tabloyu düzenle" over the page of a table (decision 0031, sections 2 to 6): the way to it, its three pages, what is
// said of every refusal, and that what was typed is there after the table under it was read anew.

const getContainer = setupDom()
layOutGrids()

const under = `/api/projects/${PROJECT_1}`
const VIEW = `GET ${under}/views/lift_list`
const DESIGNS = `GET ${under}/views/lift_list/design?person=${user.id}`
const ADD = `POST ${under}/views/lift_list/columns`
const REVERT = `POST ${under}/views/lift_list/columns/revert`
const ROWS = `POST ${under}/records/lift/query`
const COUNT = `POST ${under}/records/lift/count`
const FIELD = 'field_0a1b2c3d4e5f'
/** Longer than a press is not taken for. */
const QUIET = 800

interface Asked {
  readonly id: string
  readonly person: string
  readonly baseVersionId: string
  readonly column: NewColumn
  readonly confirmed: boolean
}
/** What the server has by now. */
interface Now {
  version: number
  mayDesign: boolean
  columns: readonly object[]
  undo: TableDesign['undo']
  isOutdated: boolean
  form: object | null
  /** Who is signed in. */
  person: string
}

/** Of a column that was added. */
const placeOf = (column: object): TableDesign['places'] => {
  const { path: after, label } = column as GridColumn
  return after.startsWith('field_') ? [{ after, label }] : []
}

function server(first: Partial<Now>): {
  readonly now: Now
  readonly routes: Record<string, Handler>
} {
  const now: Now = {
    ...{ version: 1, mayDesign: true, columns: LIFT_COLUMNS, undo: null, isOutdated: false },
    ...{ form: null, person: user.id },
    ...first,
  }
  const stamp = (): string => `stamp-${String(now.version)}`
  const base = (): string => `version-${String(now.version)}`
  /** Of a page that is somebody else's nothing is done. */
  const forWhom =
    (handler: Handler): Handler =>
    (body) =>
      (body as Asked).person === now.person ? handler(body) : fail(409, 'person_changed')(body)
  const done = (id: string, status = 201): Handler =>
    ok(
      {
        result: 'applied',
        change: { id, versionId: base(), field: FIELD, at: '2026-12-26T10:00:00.000Z' },
      },
      status,
    )
  return {
    now,
    routes: {
      [VIEW]: (body) =>
        ok({
          ...{ id: 'lift_list', stamp: stamp(), person: user.id, recordType: 'lift' },
          ...{ label: named('Asansör listesi'), edit: 'inline', lists: {}, filters: [], saved: [] },
          ...{ sort: [], waits: null, form: now.form, arrangement: AS_DEFINED },
          ...{ columns: now.columns, ...(now.mayDesign ? { design: true } : {}) },
        })(body),
      [ROWS]: (body) =>
        ok({
          rows: [{ id: 'lift-1', version: 1, key: 'A1', closed: [], values: { lift_no: 'A1' } }],
          ...{ hasMore: false, stamp: stamp() },
        })(body),
      [COUNT]: (body) => ok({ count: 1, stamp: stamp() })(body),
      [DESIGNS]: (body) =>
        ok({
          ...{ ...DESIGN, baseVersionId: base(), isOutdated: now.isOutdated, undo: now.undo },
          places: [...DESIGN.places, ...now.columns.flatMap(placeOf)],
        })(body),
      [ADD]: forWhom((body) => {
        const { id, baseVersionId, column, confirmed } = body as Asked
        if (now.undo?.patchId === id) return done(id, 200)(body)
        if (baseVersionId !== base()) return fail(409, 'definition_changed')(body)
        if (!confirmed) return ok({ result: 'effect', effect: EFFECT })(body)
        now.version += 1
        const label = named(column.label)
        const added = { path: FIELD, label, name: label, type: column.type }
        now.columns = [...LIFT_COLUMNS, added]
        now.undo = undoOf(id, false, column.label)
        return done(id)(body)
      }),
      [REVERT]: forWhom((body) => {
        const { id, patchId } = body as { readonly id: string; readonly patchId: string }
        if (patchId !== now.undo?.patchId) return fail(409, 'not_latest')(body)
        now.version += 1
        now.columns = LIFT_COLUMNS
        now.undo = null
        return done(id)(body)
      }),
    },
  }
}

const pass = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
  vi.useRealTimers()
})

const all = (selector: string): readonly HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>(selector),
]
const panel = (): HTMLElement | null => document.querySelector('dialog.filter-panel[open]')
const title = (): string => panel()?.querySelector('h2')?.textContent ?? ''
const said = (): string => panel()?.textContent ?? ''
const alert = (): string =>
  all('dialog.filter-panel [role="alert"]')
    .map((one) => one.textContent)
    .join('')
const band = (): string => panel()?.querySelector('.design-band.is-done')?.textContent ?? ''
const grid = (): HTMLElement | null => getContainer().querySelector('[role="grid"]')
const find = (name: string): HTMLElement | undefined =>
  all('button').findLast((one) => [one.textContent.trim(), one.ariaLabel].includes(name))
const button = (name: string): HTMLElement => {
  const found = find(name)
  if (found === undefined) throw new Error(`no button "${name}"`)
  return found
}
const isShut = (name: string): boolean => button(name).getAttribute('aria-disabled') === 'true'
const labelled = (name: string): HTMLInputElement & HTMLSelectElement => {
  const label = all('dialog.filter-panel label').find(
    (one) => (one.querySelector('span')?.firstChild ?? one).textContent?.trim() === name,
  ) as HTMLLabelElement | undefined
  if (!label?.control) throw new Error(`no box "${name}"`)
  return label.control as HTMLInputElement & HTMLSelectElement
}
const nameBox = (): HTMLInputElement => labelled('Sütunun adı')
const press = (key: string): void => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
  })
}
const escape = (): void => {
  act(() => {
    panel()?.dispatchEvent(new Event('cancel', { cancelable: true }))
  })
}

interface Site {
  readonly api: FakeApi
  readonly now: Now
}
async function page(
  first: Partial<Now> = {},
  more: Readonly<Record<string, Handler>> = {},
): Promise<Site> {
  const { now, routes } = server(first)
  const api = await openShell(
    withMenu({
      disciplines: [],
      modules: [
        menuModule('lifts', 'Asansörler', null, [
          { id: 'lift_list', type: 'grid', label: named('Asansör listesi') },
        ]),
      ],
    }),
    { path: at('m/lifts'), routes: { ...routes, ...more } },
  )
  await act(() => vi.dynamicImportSettled())
  await pass(200)
  return { api, now }
}
async function openPanel(...given: Parameters<typeof page>): Promise<Site> {
  const site = await page(...given)
  await click(button('Sütunlar'))
  await click(button('Tabloyu düzenle'))
  await act(() => vi.dynamicImportSettled())
  await pass(QUIET)
  return site
}
async function fill(name = 'Boya', kind = 'Tarih'): Promise<void> {
  await click(button('Sütun ekle'))
  await pass(QUIET)
  type(nameBox(), name)
  await click(labelled(kind))
}
async function toEffect(...given: Parameters<typeof page>): Promise<Site> {
  const site = await openPanel(...given)
  await fill()
  await click(button('Devam'))
  await pass(QUIET)
  return site
}
const sent = ({ api }: Site, route = ADD): readonly Asked[] =>
  api.calledWith(route).map(({ body }) => body as Asked)
const confirmedOf = (site: Site): readonly boolean[] => sent(site).map((one) => one.confirmed)

describe('the way to it', () => {
  it('stands apart in "Sütunlar" for whoever may, under what is theirs alone', async () => {
    const { api } = await page()
    await click(button('Sütunlar'))
    const box = getContainer().querySelector('.filter-box')
    expect(box?.querySelector('.columns-mine')?.textContent).toBe('Yalnız sizin ekranınız')
    expect(box?.querySelector('.columns-all')?.textContent).toContain('Projedeki herkes için')
    expect(box?.lastElementChild?.className).toBe('columns-all')
    // Nothing is asked before it is pressed.
    expect(api.calledWith(DESIGNS)).toEqual([])
  })

  it('is not there for anybody else, and nothing says that others may', async () => {
    await page({ mayDesign: false })
    await click(button('Sütunlar'))
    expect(find('Tabloyu düzenle')).toBeUndefined()
    expect(getContainer().textContent).not.toContain('Projedeki herkes için')
  })

  it('opens on the columns of the table, and says that it is for everybody', async () => {
    await openPanel()
    expect(title()).toBe('Tabloyu düzenle')
    expect(said()).toContain('Buradaki değişiklik herkesin tablosunu değiştirir.')
    const listed = all('.design-list li').map((one) =>
      [...one.children].map(({ textContent }) => textContent).join(': '),
    )
    expect(listed).toEqual([
      ...['Asansör no: Metin', 'Yük: Sayı, kg', 'Parçalar: 2 sütun', 'Yapıldı: Tarih'],
    ])
    expect(document.activeElement?.textContent).toBe('Tabloyu düzenle')
    // The box it was opened from is closed.
    expect(getContainer().querySelector('.filter-box')).toBeNull()
  })

  it('says it when the panel could not be read, and reads it again', async () => {
    const { api } = await openPanel({}, { [DESIGNS]: networkDown })
    expect(alert()).toContain('Tablonun sütunları okunamadı.')
    expect(find('Sütun ekle')).toBeUndefined()
    api.routes.set(DESIGNS, server({}).routes[DESIGNS] as Handler)
    await click(button('Yeniden dene'))
    await pass(10)
    expect(all('.design-list li')).toHaveLength(4)
  })

  it('says as it opens that a table of an old package cannot be changed (K15)', async () => {
    await openPanel({ isOutdated: true })
    expect(said()).toContain('Bu proje hazır paketin eski sürümüyle kurulmuş')
    expect(find('Sütun ekle')).toBeUndefined()
  })
})

describe('adding a column', () => {
  it('says what is missing beside its box, and sends nothing', async () => {
    const site = await openPanel()
    await click(button('Sütun ekle'))
    await pass(QUIET)
    expect(document.activeElement).toBe(nameBox())
    await click(button('Devam'))
    expect(alert()).toBe('Sütunun adını yazın.')
    expect(document.activeElement).toBe(nameBox())
    expect(nameBox().getAttribute('aria-invalid')).toBe('true')
    type(nameBox(), 'Boya')
    expect(alert()).toBe('')
    await click(button('Devam'))
    expect(alert()).toBe('Bu sütuna ne yazılacağını seçin.')
    expect((document.activeElement as HTMLInputElement).type).toBe('radio')
    expect(sent(site)).toEqual([])
  })

  it('asks what its type needs, and no more', async () => {
    const site = await openPanel()
    await fill('Ağırlık', 'Sayı')
    expect(said()).not.toContain('Yapılmış bir işin tarihi')
    choose(labelled('Birim'), 'kg')
    choose(labelled('Virgülden sonra'), '1')
    choose(labelled('Tablodaki yeri'), 'group:parts')
    await click(button('Devam'))
    expect(sent(site)[0]?.column).toEqual({
      ...{ label: 'Ağırlık', type: 'number', after: 'group:parts', unit: 'kg', decimals: 1 },
    })
    expect(said()).toContain('Sayı, kg. Asansör listesi tablosunda, Yük grubunun sağında durur.')
  })

  it('shows what it does and for whom before anything is saved', async () => {
    const site = await toEffect()
    expect(title()).toBe('Kaydetmeden önce')
    const parts = all('.design-part').map((one) =>
      [...one.children].map(({ textContent }) => textContent),
    )
    expect(parts).toEqual([
      [
        ...['Boya', 'Tarih. Asansör listesi tablosunda, Yük sütununun sağında durur.'],
        'Bütün kayıtlarda boş başlar; girilmiş hiçbir bilgi değişmez.',
      ],
      ['Görür ve yazar', 'Yönetici, Mühendis'],
      ['Görür, yazamaz', 'İzleyen'],
      [
        ...['Siz açmadıkça görmez', 'Taşeron'],
        'Dış firmaların rolleri. Sonradan “Roller” sayfasından açabilirsiniz.',
      ],
    ])
    expect(said()).not.toContain('paket kurulumu')
    expect(confirmedOf(site)).toEqual([false])
    expect(button('Herkes için ekle').className).toContain('button-primary')
  })

  it('says it where rules stand in the table, and where the installation can be undone no more', async () => {
    const effect = { ...EFFECT, isRuleTable: true, endsInstallUndo: true, hidden: [] }
    await toEffect({}, { [ADD]: ok({ result: 'effect', effect }) })
    expect(said()).toContain('Yeni sütun kuralın hesabına girmez')
    expect(said()).toContain('paket kurulumu artık geri alınamaz')
    expect(said()).not.toContain('Siz açmadıkça görmez')
  })

  it('adds it once, says so, and leads to it once the panel is closed', async () => {
    const site = await toEffect()
    await click(button('Herkes için ekle'))
    await pass(200)
    expect(confirmedOf(site)).toEqual([false, true])
    expect([title(), band()]).toEqual([
      ...['Tabloyu düzenle', 'Boya eklendi.Görme izni olan herkesin tablosunda duruyor.Geri al'],
    ])
    // The table under it has it already.
    expect(grid()?.querySelector('[aria-label="Boya"]')?.className).toContain('is-added')
    await pass(QUIET)
    await click(button('Tabloya dön'))
    await pass(50)
    expect(panel()).toBeNull()
    const column = grid()?.querySelector('[aria-label="Boya"]')?.getAttribute('data-column')
    const focused = document.activeElement
    expect(focused?.closest('[role="grid"]')).toBe(grid())
    expect(focused?.getAttribute('data-column')).toBe(column)
  })

  it('takes no press that was meant for the page before: "Devam" pressed twice adds nothing', async () => {
    const site = await openPanel()
    await fill()
    await click(button('Devam'))
    expect(title()).toBe('Kaydetmeden önce')
    expect(isShut('Herkes için ekle')).toBe(true)
    await click(button('Herkes için ekle'))
    expect(confirmedOf(site)).toEqual([false])
    await pass(QUIET)
    expect(isShut('Herkes için ekle')).toBe(false)
    await click(button('Herkes için ekle'))
    // Nor does the second press on that close the panel.
    await click(button('Tabloya dön'))
    expect(panel()).not.toBeNull()
  })

  it('goes back to what was typed, from there too', async () => {
    await toEffect()
    await click(button('Geri dön'))
    expect([title(), nameBox().value]).toEqual(['Sütun ekle', 'Boya'])
    expect(labelled('Tarih').checked).toBe(true)
  })
})

describe('what was typed', () => {
  it('is not lost without a question: by Escape, the cross, "Vazgeç" and the way back', async () => {
    await openPanel()
    await fill()
    const ways = [
      () => {
        escape()
        return Promise.resolve()
      },
      () => click(all('.filter-panel-close').at(-1) as HTMLElement),
      () => click(button('Vazgeç')),
      () => click(all('.design-back')[0] as HTMLElement),
    ]
    for (const way of ways) {
      await way()
      expect(all('.dialog[open]').at(-1)?.textContent).toContain('Yazdıklarınız silinsin mi?')
      await click(button('Burada kal'))
      expect(nameBox().value).toBe('Boya')
    }
    await click(button('Vazgeç'))
    await click(button('Sil ve çık'))
    expect(title()).toBe('Tabloyu düzenle')
    escape()
    expect(panel()).toBeNull()
    expect(document.activeElement).toBe(button('Sütunlar'))
  })

  it('stays where it is while the table under it is read anew, with the focus', async () => {
    const site = await openPanel()
    await fill()
    const box = nameBox()
    act(() => {
      box.focus()
    })
    site.now.version += 1
    const view = gate()
    const own = site.api.routes.get(VIEW) as Handler
    site.api.routes.set(VIEW, view.handler)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await pass(1)
    expect(grid()).toBeNull()
    expect([nameBox(), box.value, document.activeElement]).toEqual([box, 'Boya', box])
    await view.release(own)
    await pass(50)
    expect(grid()).not.toBeNull()
    expect([nameBox(), box.value, document.activeElement]).toEqual([box, 'Boya', box])
    // And the summary is that of the table as it is now.
    await click(button('Devam'))
    await pass(50)
    expect(title()).toBe('Kaydetmeden önce')
    expect(alert()).toBe('')
  })

  it('is there when somebody else was quicker: the summary is new, and is to be agreed to again (K14)', async () => {
    const site = await toEffect()
    site.now.version += 1
    await click(button('Herkes için ekle'))
    await pass(50)
    expect(title()).toBe('Kaydetmeden önce')
    expect(alert()).toContain('Siz bakarken projede başka bir değişiklik kaydedildi.')
    expect(isShut('Herkes için ekle')).toBe(true)
    expect(confirmedOf(site)).toEqual([false, true, false])
    await click(button('Herkes için ekle'))
    expect(confirmedOf(site)).toHaveLength(3)
    await pass(QUIET)
    await click(button('Herkes için ekle'))
    await pass(50)
    expect(band()).toContain('Boya eklendi.')
  })

  it('and only that is left once they may change the table no more', async () => {
    const site = await openPanel()
    await fill()
    Object.assign(site.now, { version: 2, mayDesign: false })
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await pass(50)
    expect(alert()).toBe('Bu tabloyu artık düzenleyemezsiniz. Sütun eklenmedi.')
    expect(said()).toContain('Yazdığınız: Boya')
    // The columns were read with the rights of before.
    expect(said()).not.toContain('Asansör no')
    expect(all('dialog.filter-panel :is(input, select)')).toEqual([])
    expect([find('Devam'), find('Herkes için ekle')]).toEqual([undefined, undefined])
  })
})

describe('what the server refuses is said in words of the panel', () => {
  it.each([
    ['definition_outdated', 409, 'Bu proje hazır paketin eski sürümüyle kurulmuş'],
    ['project_archived', 409, 'Bu proje arşivlendi.'],
    ['table_full', 409, 'Bu tablo en çok sayıda sütuna ulaştı'],
    ['table_change_limit_reached', 429, 'Bu projede bir günde yapılabilecek tablo değişikliği'],
    ['column_rejected', 422, 'Sütun bu haliyle eklenemiyor. Hiçbir şey değişmedi.'],
  ])('%s', async (code, status, text) => {
    await openPanel({}, { [ADD]: fail(status, code) })
    await fill()
    await click(button('Devam'))
    await pass(50)
    expect(alert()).toContain(text)
    expect(alert()).not.toMatch(/[Rr]oller/)
    expect([title(), nameBox().value]).toEqual(['Sütun ekle', 'Boya'])
  })

  it('a name that is taken, at its box', async () => {
    await openPanel({}, { [ADD]: fail(409, 'column_name_taken') })
    await fill()
    await click(button('Devam'))
    await pass(50)
    expect(nameBox().getAttribute('aria-invalid')).toBe('true')
    const described = (nameBox().getAttribute('aria-describedby') ?? '').split(' ')
    expect(described.map((id) => document.getElementById(id)?.textContent)).toContain(
      'Bu kayıtlarda aynı adlı bir sütun var. Başka bir ad verin.',
    )
    expect(document.activeElement).toBe(nameBox())
  })

  it('a change that is being saved: it waits, says so, and sends the same again', async () => {
    const site = await toEffect()
    const own = site.api.routes.get(ADD) as Handler
    site.api.routes.set(ADD, fail(503, 'service_busy'))
    await click(button('Herkes için ekle'))
    await pass(100)
    expect(said()).toContain('Şu anda başka bir değişiklik kaydediliyor; bitmesi bekleniyor…')
    expect(isShut('Ekleniyor…')).toBe(true)
    // It cannot be left while it is being saved.
    escape()
    expect([panel() !== null, all('.dialog[open]').length]).toEqual([true, 0])
    site.api.routes.set(ADD, own)
    await pass(3_000)
    expect(band()).toContain('Boya eklendi.')
    expect(new Set(sent(site).map(({ id }) => id)).size).toBe(1)
  })

  it('an answer that is lost twice: nobody knows, and pressed again there is still one column', async () => {
    const site = await toEffect()
    const own = site.api.routes.get(ADD) as Handler
    // It was done, and the answers were lost.
    site.api.routes.set(ADD, async (body) => {
      await own(body)
      return networkDown(body)
    })
    await click(button('Herkes için ekle'))
    await pass(3_000)
    expect(alert()).toContain('sütunun eklenip eklenmediği bilinmiyor')
    expect(isShut('Geri dön')).toBe(true)
    escape()
    expect(all('.dialog[open]').at(-1)?.textContent).toContain(
      'Sütunun eklenip eklenmediği bilinmiyor.',
    )
    await click(button('Burada kal'))
    site.api.routes.set(ADD, own)
    await click(button('Yeniden dene'))
    await pass(100)
    expect(band()).toContain('Boya eklendi.')
    expect(site.now.version).toBe(2)
  })

  it('and closed without knowing, the table is read anew', async () => {
    const site = await toEffect()
    site.api.routes.set(ADD, networkDown)
    await click(button('Herkes için ekle'))
    await pass(3_000)
    const before = site.api.calledWith(VIEW).length
    escape()
    await click(button('Kapat'))
    await pass(50)
    expect(panel()).toBeNull()
    expect(site.api.calledWith(VIEW).length).toBe(before + 1)
  })
})

describe('taking the last one back', () => {
  it('is one press while the column is empty, and the table is without it', async () => {
    const site = await toEffect()
    await click(button('Herkes için ekle'))
    await pass(QUIET)
    await click(button('Geri al'))
    await pass(100)
    expect(band()).toBe('Boya geri alındı.Sütun herkesin tablosundan kalktı.')
    expect(sent(site, REVERT)).toHaveLength(1)
    expect(grid()?.querySelector('[aria-label="Boya"]')).toBeNull()
    await pass(QUIET)
    await click(button('Tabloya dön'))
    expect(document.activeElement).toBe(button('Sütunlar'))
  })

  it('is offered for one of before too, with when it was', async () => {
    await openPanel({ undo: undoOf('patch-1') })
    expect(said()).toContain('Son değişiklik: Boya eklendi.')
    expect(said()).toMatch(/26\.12\.2026/)
    expect(isShut('Geri al')).toBe(false)
  })

  it('is closed where something was written into it, and says why', async () => {
    const site = await openPanel({ undo: undoOf('patch-1', true) })
    const undo = button('Geri al')
    expect(isShut('Geri al')).toBe(true)
    expect(document.getElementById(undo.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Bu sütuna bilgi yazılmış, bu yüzden geri alınamaz.',
    )
    await click(undo)
    expect(sent(site, REVERT)).toEqual([])
  })

  it.each([
    ['column_in_use', 'Bu sütuna bilgi yazılmış, bu yüzden geri alınamaz.'],
    ['not_latest', 'Bu sütun eklendikten sonra projede başka bir değişiklik yapılmış.'],
  ])('refused with %s: it says so, and shows what can be undone by now', async (code, text) => {
    const site = await openPanel({ undo: undoOf('patch-1') }, { [REVERT]: fail(409, code) })
    site.now.undo = null
    await click(button('Geri al'))
    await pass(50)
    expect(alert()).toContain(text)
    expect(find('Geri al')).toBeUndefined()
  })
})

const comeBack = async (): Promise<void> => {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await pass(50)
}
const OF_OTHER = 'patch-of-somebody-else'
/** Somebody else adds a column. */
const theirs = ({ now }: Site): void => {
  const column = { path: 'field_theirs', label: named('Onlarınki'), name: named('Onlarınki') }
  now.version += 1
  now.columns = [...now.columns, { ...column, type: 'text' }]
  now.undo = undoOf(OF_OTHER, false, 'Onlarınki')
}

describe('the button takes back what is named beside it', () => {
  it('and not what somebody else has added since: that is named first', async () => {
    const site = await toEffect()
    await click(button('Herkes için ekle'))
    await pass(QUIET)
    expect(band()).toContain('Boya eklendi.')
    theirs(site)
    await comeBack()
    expect(band()).toBe('')
    expect(said()).toContain('Son değişiklik: Onlarınki eklendi.')
    expect(said()).not.toContain('Boya eklendi.')
    // Whoever was about to press meant their own.
    expect(isShut('Geri al')).toBe(true)
    await click(button('Geri al'))
    expect(sent(site, REVERT)).toEqual([])
    // Their own is still told from the others.
    expect(said()).toContain('Tarih, yeni eklendi')
    await pass(QUIET)
    await click(button('Geri al'))
    await pass(50)
    expect(sent(site, REVERT)).toMatchObject([{ patchId: OF_OTHER, person: user.id }])
    expect(band()).toContain('Onlarınki geri alındı.')
  })

  it('also when that is only read once the button was pressed', async () => {
    const site = await toEffect()
    await click(button('Herkes için ekle'))
    await pass(QUIET)
    const own = site.now.undo?.patchId
    theirs(site)
    await click(button('Geri al'))
    await pass(50)
    expect(sent(site, REVERT)).toMatchObject([{ patchId: own }])
    expect(alert()).toContain('Yalnız en son değişiklik geri alınabilir.')
    expect(said()).toContain('Son değişiklik: Onlarınki eklendi.')
    expect(site.now.undo?.patchId).toBe(OF_OTHER)
  })

  it('one that somebody else has taken back is not said to be there', async () => {
    const site = await toEffect()
    await click(button('Herkes için ekle'))
    await pass(QUIET)
    Object.assign(site.now, { version: 9, columns: LIFT_COLUMNS, undo: null })
    await comeBack()
    expect(band()).toBe('')
    expect(said()).not.toContain('Boya')
    expect(find('Geri al')).toBeUndefined()
  })
})

const LOCKED = 'Bu tabloyu artık düzenleyemezsiniz.'
describe('they may change the table no more', () => {
  const ROLES = /Yönetici|Mühendis|İzleyen|Taşeron/

  it.each([
    ['forbidden', 403],
    ['not_found', 404],
  ])('%s: what was read goes at once, before the table is read anew', async (code, status) => {
    const site = await toEffect()
    expect(said()).toMatch(ROLES)
    site.api.routes.set(ADD, fail(status, code))
    site.api.routes.set(VIEW, hang)
    await click(button('Herkes için ekle'))
    await pass(10)
    expect(alert()).toBe(`${LOCKED} Sütun eklenmedi.`)
    expect(said()).toContain('Yazdığınız: Boya')
    expect(said()).not.toMatch(ROLES)
    expect(find('Herkes için ekle')).toBeUndefined()
    // The rows and the names of the columns were read with the same rights.
    expect(grid()).toBeNull()
  })

  it('it is said as the panel opens too, and is not asked without end', async () => {
    const { api } = await openPanel({}, { [DESIGNS]: fail(403, 'forbidden') })
    await pass(3_000)
    expect(alert()).toBe(LOCKED)
    expect(all('.design-list li')).toEqual([])
    expect(api.calledWith(DESIGNS)).toHaveLength(1)
    expect(api.calledWith(VIEW)).toHaveLength(2)
  })

  it('while nobody knows whether the column was added: it is not said that it was not', async () => {
    const site = await toEffect()
    site.api.routes.set(ADD, networkDown)
    await click(button('Herkes için ekle'))
    await pass(3_000)
    Object.assign(site.now, { version: 2, mayDesign: false })
    await comeBack()
    expect(alert()).toBe(`${LOCKED} Son yaptığınızın kaydedilip kaydedilmediği bilinmiyor.`)
    expect(said()).not.toContain('Sütun eklenmedi')
  })
})

describe('somebody else has signed in in another tab', () => {
  const ME = 'GET /api/auth/me'

  it.each([
    [
      'the summary is asked for',
      async (): Promise<void> => {
        await fill()
        await click(button('Devam'))
      },
    ],
    [
      'the list is read',
      async (site: Site): Promise<void> => {
        site.now.version += 1
        await comeBack()
      },
    ],
  ] as const)('the panel goes at once when %s', async (_, act_) => {
    const site = await openPanel()
    site.now.person = 'somebody-else'
    site.api.routes.set(DESIGNS, fail(409, 'person_changed'))
    const asking = gate()
    site.api.routes.set(ME, asking.handler)
    const before = site.api.calledWith(ME).length
    await act_(site)
    await pass(50)
    expect(site.api.calledWith(ME).length).toBeGreaterThan(before)
    expect(panel()).toBeNull()
    await act(() => asking.release(networkDown))
    await pass(50)
    expect(getContainer().textContent).toContain('Bu sekme kapanan bir oturuma ait.')
  })

  it('and with it goes the summary when the column is agreed to; nothing is added', async () => {
    const site = await toEffect()
    site.now.person = 'somebody-else'
    site.api.routes.set(ME, hang)
    await click(button('Herkes için ekle'))
    await pass(10)
    expect(panel()).toBeNull()
    expect(site.now.version).toBe(1)
    expect(sent(site).map(({ person }) => person)).toEqual([user.id, user.id])
  })

  it('and when the table under it hears of it first', async () => {
    const no = {
      ...{ path: 'lift_no', label: named('Asansör no'), name: named('Asansör no'), type: 'text' },
      write: { field: 'lift_no', required: false },
    }
    const row = {
      ...{ id: 'lift-1', version: 1, key: 'A1', closed: [], values: { lift_no: 'A1' } },
      can: { delete: false, assign: false, writable: 0 },
    }
    const rows = { rows: [row], hasMore: false, stamp: 'stamp-1', writableSets: [['lift_no']] }
    const columns = [no, ...LIFT_COLUMNS.slice(1)]
    const site = await page({ columns }, { [ROWS]: ok(rows) })
    const saving = gate()
    site.api.routes.set(`POST ${under}/records/lift/lift-1/update`, saving.handler)
    site.api.routes.set(ME, hang)
    await click(grid()?.querySelector('[data-row="0"] [data-column="0"]') as HTMLElement)
    press('A')
    type(document.querySelector<HTMLInputElement>('.cell-box') as HTMLInputElement, 'A2')
    press('Enter')
    await pass(50)
    expect(sent(site, `POST ${under}/records/lift/lift-1/update`)).toHaveLength(1)
    await click(button('Sütunlar'))
    await click(button('Tabloyu düzenle'))
    await act(() => vi.dynamicImportSettled())
    await pass(QUIET)
    expect(panel()).not.toBeNull()
    await act(() => saving.release(fail(409, 'person_changed')))
    await pass(50)
    expect(panel()).toBeNull()
    expect(getContainer().textContent).toContain('Bu sekme kapanan bir oturuma ait.')
  })
})

describe('the browser asks before the tab is closed', () => {
  const isAsked = (): boolean => {
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    return event.defaultPrevented
  }

  it('while something is typed or on its way, and not otherwise', async () => {
    const site = await openPanel()
    expect(isAsked()).toBe(false)
    await fill()
    expect(isAsked()).toBe(true)
    await click(button('Devam'))
    await pass(QUIET)
    await click(button('Herkes için ekle'))
    await pass(QUIET)
    expect(isAsked()).toBe(false)
    const own = site.api.routes.get(REVERT) as Handler
    const undoing = gate()
    site.api.routes.set(REVERT, undoing.handler)
    await click(button('Geri al'))
    expect(isAsked()).toBe(true)
    await act(() => undoing.release(own))
    await pass(50)
    expect(isAsked()).toBe(false)
  })
})

describe('the window records are filled in in', () => {
  const NOT_THERE = 'Kayıt ekleme penceresinde çıkmaz; tabloda, kendi hücresine yazılır.'

  it('does not have the column, and the summary says so', async () => {
    await toEffect({ form: TARIFF })
    expect(said()).toContain(NOT_THERE)
  })
  it('is not spoken of where there is none', async () => {
    await toEffect()
    expect(said()).not.toContain('penceresinde')
  })
})

describe('the panel is on its way', () => {
  it('and what is read for it can be left at once', async () => {
    await openPanel({}, { [DESIGNS]: hang })
    expect(said()).toContain('Tablo okunuyor…')
    escape()
    expect(panel()).toBeNull()
  })
})
