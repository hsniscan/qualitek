import { act } from 'react'
import { describe, expect, it } from 'vitest'
import type { ColumnEffect } from '../api/views-client.ts'
import { choose, click, networkDown, type, type Handler } from '../test/harness.tsx'
import { OPENABLE, READY_LISTS } from './test-design.ts'
import {
  ADD,
  alert,
  all,
  band,
  button,
  escape,
  fill,
  find,
  isShut,
  labelled,
  openPanel,
  panel,
  pass,
  press,
  QUIET,
  said,
  sent,
  title,
  type Site,
} from './test-panel.tsx'

// A column with options, people or companies in it, and what other companies get of it (decision 0031, "6b-3'ün
// tarifi"), on the pages of the panel.

const boxes = (): readonly HTMLInputElement[] => [
  ...document.querySelectorAll<HTMLInputElement>('.option-row input'),
]
const box = (at: number): HTMLInputElement => {
  const found = boxes()[at]
  if (found === undefined) throw new Error(`no box ${String(at)}`)
  return found
}
const written = (): readonly string[] => boxes().map(({ value }) => value)
const names = (): readonly (string | null | undefined)[] =>
  all('.design-row .design-name').map(({ textContent }) => textContent)
const focused = (): string => document.activeElement?.ariaLabel ?? ''

async function form(kind = 'Seçenek listesi', name = 'Vardiya'): Promise<Site> {
  const site = await openPanel({ lists: READY_LISTS, adding: OPENABLE })
  await fill(name, kind)
  return site
}
async function own(...options: readonly string[]): Promise<Site> {
  const site = await form()
  await click(labelled('Kendim yazacağım'))
  for (const [at, name] of options.entries()) {
    if (boxes()[at] === undefined) await click(button('Seçenek ekle'))
    type(box(at), name)
  }
  return site
}
async function summary(kind = 'Tarih', outside?: ColumnEffect['outside']): Promise<Site> {
  const site = await openPanel({
    ...{
      lists: READY_LISTS,
      adding: outside ? { ...OPENABLE, outside, hidden: outside } : OPENABLE,
    },
  })
  await fill('Vardiya', kind)
  await click(button('Devam'))
  await pass(QUIET)
  return site
}
const right = (role: string): HTMLSelectElement => labelled(role)
const notes = (): readonly string[] =>
  all('.design-about-role').map((one) =>
    [...one.children].map(({ textContent }) => textContent).join(' | '),
  )

describe('what will be written in it', () => {
  it('is one of seven, each with a word on what it is', async () => {
    await form()
    const types = all('.design-types')[0]
    expect([...(types?.children ?? [])].map(({ textContent }) => textContent)).toEqual([
      ...['Metinnumara, not', 'Sayıbirimiyle', 'Tarih', 'Evet / hayır'],
      ...['Seçenek listesilisteden seçilir', 'Kişiprojedeki kişiler', 'Firmaprojedeki firmalar'],
    ])
    expect(said()).toContain('Seçenekler nereden gelsin?')
    await click(labelled('Kişi'))
    expect(said()).not.toContain('Seçenekler nereden gelsin?')
  })
})

describe('a ready list', () => {
  it('is asked for beside its button, and nothing is sent without one', async () => {
    const site = await form()
    await click(button('Devam'))
    expect(alert()).toBe('Bir liste seçin.')
    expect(document.activeElement).toBe(button('Liste seçin'))
    expect(sent(site)).toEqual([])
  })

  it('is found by its name or by that of an option, and what was typed is there afterwards', async () => {
    const site = await form()
    await click(button('Liste seçin'))
    expect(title()).toBe('Hangi listeden seçilsin?')
    await pass(QUIET)
    // By the alphabet of the language, with the first three options of each.
    expect(names()).toEqual(['Cevaplar', 'Çizik türleri', 'Yıpranma'])
    expect(said()).toContain('Ezik, Pas, Kopuk ve 2 seçenek daha')
    expect(said()).toContain('Sütunda bu listedeki seçeneklerden biri seçilir.')
    const search = panel()?.querySelector('input[type="text"]') as HTMLInputElement
    type(search, 'cizik')
    expect(names()).toEqual(['Çizik türleri'])
    type(search, 'IŞIKSIZ')
    expect(names()).toEqual(['Çizik türleri'])
    type(search, 'yok böyle')
    expect(said()).toContain('Bu adla liste ya da seçenek yok.')
    type(search, 'ret')
    await click(all('.design-row input')[0] as HTMLElement)
    await click(button('Bu listeyi kullan'))
    expect([title(), labelled('Sütunun adı').value]).toEqual(['Sütun ekle', 'Vardiya'])
    expect(document.activeElement).toBe(button('Listeyi değiştir'))
    expect(all('.design-picked')[0]?.textContent).toContain('CevaplarKabul, Ret')
    await pass(QUIET)
    await click(button('Devam'))
    expect(sent(site)[0]?.column).toMatchObject({ type: 'choice', list: 'answers' })
    expect(said()).toContain('Seçenek listesi: Kabul, Ret. Asansör listesi tablosunda')
  })

  it('that is chosen stays in sight whatever is looked for: the button takes it', async () => {
    await form()
    await click(button('Liste seçin'))
    await pass(QUIET)
    const [first] = all('.design-row input')
    await click(first as HTMLElement)
    const chosen = names()[0]
    type(all('.lists-top input')[0] as HTMLInputElement, 'zzz')
    expect(names()).toEqual([chosen])
  })

  it('is asked for on its page as well, and "Geri dön" changes nothing', async () => {
    await form()
    await click(button('Liste seçin'))
    await pass(QUIET)
    await click(button('Bu listeyi kullan'))
    expect(alert()).toBe('Bir liste seçin.')
    await click(button('Geri dön'))
    expect([title(), find('Liste seçin') !== undefined]).toEqual(['Sütun ekle', true])
  })

  it('takes no press that was meant for the page before', async () => {
    await form()
    await click(button('Liste seçin'))
    await click(all('.design-row input')[0] as HTMLElement)
    await click(button('Bu listeyi kullan'))
    expect([title(), alert()]).toEqual(['Hangi listeden seçilsin?', ''])
    expect(all('.design-row.is-on')).toEqual([])
  })
})

describe('options of its own', () => {
  const paste = (at: number, text: string): boolean => {
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.assign(event, { clipboardData: { getData: () => text } })
    let isLeft = true
    act(() => {
      isLeft = box(at).dispatchEvent(event)
    })
    return isLeft
  }
  it('several cells that are pasted go one to a box, and nothing that was written goes', async () => {
    await own('Day', '', 'Late')
    paste(1, 'Night\r\nWeekend\r\n\r\n')
    expect(written()).toEqual(['Day', 'Night', 'Weekend', 'Late'])
    paste(0, 'Dawn\tDusk')
    expect(written()).toEqual(['Day', 'Dawn', 'Dusk', 'Night', 'Weekend', 'Late'])
    // One word is pasted as everywhere else.
    expect(paste(0, 'Noon')).toBe(true)
    // Never more than there can be.
    paste(5, Array.from({ length: 40 }, (_, i) => `n${String(i)}`).join('\n'))
    expect(written()).toHaveLength(30)
    expect(written().slice(0, 7)).toEqual([
      ...['Day', 'Dawn', 'Dusk', 'Night', 'Weekend', 'Late', 'n0'],
    ])
  })

  it('are written in boxes, and those nobody wrote in are not sent', async () => {
    const site = await own('Day', 'Night')
    await click(button('Seçenek ekle'))
    expect(focused()).toBe('3. seçenek')
    await click(button('Devam'))
    expect(sent(site)[0]?.column).toMatchObject({ options: ['Day', 'Night'] })
    expect(sent(site)[0]?.column).not.toHaveProperty('list')
    expect(said()).toContain('Seçenek listesi: Day, Night. Asansör listesi tablosunda')
  })

  it('Enter goes on to the next box, makes one where there is none, and never sends the form', async () => {
    const site = await own()
    act(() => {
      box(0).focus()
    })
    press('Enter')
    expect([focused(), boxes().length]).toEqual(['1. seçenek', 2])
    type(box(0), 'Day')
    press('Enter')
    expect([focused(), boxes().length]).toEqual(['2. seçenek', 2])
    type(box(1), 'Night')
    press('Enter')
    expect([focused(), boxes().length]).toEqual(['3. seçenek', 3])
    expect(sent(site)).toEqual([])
  })

  it('are moved with the keys at the grip, which says where they are then', async () => {
    await own('Day', 'Night', 'Late')
    act(() => {
      button('Day: sırasını değiştir').focus()
    })
    press('ArrowUp')
    expect(written()).toEqual(['Day', 'Night', 'Late'])
    press('ArrowDown')
    press('ArrowDown')
    press('ArrowDown')
    expect(written()).toEqual(['Night', 'Late', 'Day'])
    expect(focused()).toBe('Day: sırasını değiştir')
    expect(said()).toContain('Day: 3 içinde 3. sırada')
  })

  it('are taken out one at a time, with the focus at the one that comes up', async () => {
    await own('Day', 'Night', 'Late')
    await click(button('Night: çıkar'))
    expect([written(), focused()]).toEqual([['Day', 'Late'], 'Late: çıkar'])
    // The second press of a double click.
    await click(button('Late: çıkar'))
    expect(written()).toEqual(['Day', 'Late'])
  })

  it.each([
    [['Day', ''], 'En az iki seçenek yazın.', 1],
    [['Day', 'Night', 'DAY'], 'Bu seçenek yukarıda zaten var.', 2],
    [['x'.repeat(61), 'Night'], 'Seçenek en çok 60 harf olabilir.', 0],
  ] as const)('what is wrong is said where it is: %o', async (options, text, at) => {
    const site = await own(...options)
    await click(button('Devam'))
    expect(alert()).toBe(text)
    expect(document.activeElement).toBe(box(at))
    expect(sent(site)).toEqual([])
    type(box(at), 'Late')
    expect(alert()).toBe('')
  })

  it('are thirty at most', async () => {
    await own()
    const add = button('Seçenek ekle')
    for (let i = 0; i < 28; i += 1)
      act(() => {
        add.click()
      })
    expect(boxes()).toHaveLength(30)
    expect(isShut('Seçenek ekle')).toBe(true)
    expect(said()).toContain('En çok 30 seçenek yazılabilir.')
    await click(add)
    expect(boxes()).toHaveLength(30)
  })

  it('are asked about before they go', async () => {
    await own('Day', 'Night')
    type(labelled('Sütunun adı'), '')
    escape()
    expect(all('.dialog[open]').at(-1)?.textContent).toContain('Yazdıklarınız silinsin mi?')
    await click(button('Burada kal'))
    expect(written()).toEqual(['Day', 'Night'])
  })
})

describe('the roles of other companies', () => {
  it('have a part of their own in the summary, closed, and are not named anywhere else', async () => {
    await summary()
    const parts = all('.design-part').map((one) => one.querySelector('h3')?.textContent)
    expect(parts).toEqual([
      ...['Vardiya', 'Kendi firmanızda görür ve yazar', 'Kendi firmanızda görür, yazamaz'],
      'Dış firmaların rolleri',
    ])
    expect(said()).toContain(
      'Siz açmadıkça görmezler. İsterseniz şimdi açın; “Roller” sayfasından sonra da değişir.',
    )
    const rows = all('.design-roles li').map((one) => [
      one.querySelector('label')?.textContent,
      ...[...one.querySelectorAll('option, .design-closed')].map(({ textContent }) => textContent),
    ])
    expect(rows).toEqual([
      ['Gözetim', 'Görmez'],
      ['İşveren', 'Görmez', 'Görür'],
      ['Taşeron', 'Görmez', 'Görür', 'Görür ve yazar'],
    ])
    expect([right('İşveren').value, right('Taşeron').value]).toEqual(['', ''])
    expect([notes(), all('.design-roles .is-open').length]).toEqual([[], 0])
    expect(said().match(/Taşeron/g)).toHaveLength(1)
  })

  it('are not there where there is none', async () => {
    await summary('Tarih', [])
    expect(said()).not.toContain('Dış firmaların rolleri')
  })

  it('get what is chosen, which is seen at the row, said under it, and goes with the agreement', async () => {
    const site = await summary()
    choose(right('Taşeron'), 'write')
    expect(all('.design-roles .is-open label').map((one) => one.textContent)).toEqual(['Taşeron'])
    expect(notes()).toEqual([
      'Taşeron kendi firmasının kayıtlarında görür ve yazar; ona verilmiş kayıtlarda yalnız görür.',
    ])
    expect(all('.design-about-role b').map((one) => one.textContent)).toEqual(['Taşeron'])
    choose(right('Taşeron'), 'see')
    expect(notes()).toEqual(['Taşeron kendi firmasına ait ya da ona verilmiş kayıtlarda görür.'])
    // It sees all of them: there is nothing to say of that.
    choose(right('İşveren'), 'see')
    expect(notes()).toHaveLength(1)
    await click(button('Herkes için ekle'))
    await pass(50)
    expect(sent(site).map(({ open }) => open)).toEqual([
      undefined,
      [
        { role: 'd', may: 'see' },
        { role: 'e', may: 'see' },
      ],
    ])
    expect(band()).toContain('Vardiya eklendi.')
  })

  const of = (
    role: string,
    reach: 'own' | 'assigned' | 'all',
  ): NonNullable<ColumnEffect['outside']>[number] => ({
    ...{ role, label: { tr: role, en: role }, reach },
    ...{ may: ['see', 'write'], gets: 'nothing' },
  })
  it.each([
    [
      'Firma',
      'write',
      [
        'A kendi firmasının kayıtlarında görür ve yazar; ona verilmiş kayıtlarda yalnız görür. | Firma seçerken projedeki bütün firmaların adını görür.',
        'B kendisine atanan ve kendi açtığı kayıtlarda görür ve yazar. | Firma seçerken projedeki bütün firmaların adını görür.',
        'C: Firma seçerken projedeki bütün firmaların adını görür.',
      ],
    ],
    [
      'Firma',
      'see',
      [
        'A kendi firmasına ait ya da ona verilmiş kayıtlarda görür.',
        'B kendisine atanan ve kendi açtığı kayıtlarda görür.',
      ],
    ],
    [
      'Kişi',
      'write',
      [
        'A kendi firmasının kayıtlarında görür ve yazar; ona verilmiş kayıtlarda yalnız görür. | Kişi seçerken yalnız kendi firmasının kişilerini görür.',
        'B kendisine atanan ve kendi açtığı kayıtlarda görür ve yazar. | Kişi seçerken yalnız kendi firmasının kişilerini görür.',
      ],
    ],
    [
      'Tarih',
      'write',
      [
        'A kendi firmasının kayıtlarında görür ve yazar; ona verilmiş kayıtlarda yalnız görür.',
        'B kendisine atanan ve kendi açtığı kayıtlarda görür ve yazar.',
      ],
    ],
  ])('what is good to know of each: %s, %s', async (kind, may, texts) => {
    await summary(kind, [of('A', 'own'), of('B', 'assigned'), of('C', 'all')])
    expect(said().includes('Kaydı o firmaya açmaz, yalnız bilgidir.')).toBe(kind === 'Firma')
    for (const role of ['A', 'B', 'C']) choose(right(role), may)
    expect(notes()).toEqual(texts)
  })

  it('cannot be changed while the column is on its way, nor while nobody knows what became of it', async () => {
    const site = await summary()
    choose(right('Taşeron'), 'write')
    const server = site.api.routes.get(ADD) as Handler
    site.api.routes.set(ADD, networkDown)
    await click(button('Herkes için ekle'))
    expect(right('Taşeron').disabled).toBe(true)
    await pass(3_000)
    expect(alert()).toContain('bilinmiyor')
    expect(right('Taşeron').disabled).toBe(true)
    site.api.routes.set(ADD, server)
    await click(button('Yeniden dene'))
    await pass(100)
    expect(band()).toContain('Vardiya eklendi.')
    const [, ...agreed] = sent(site)
    expect(new Set(agreed.map((one) => JSON.stringify(one))).size).toBe(1)
  })

  it('what cannot be given any more is said, and stands at "Görmez" again', async () => {
    const site = await summary()
    choose(right('Taşeron'), 'write')
    choose(right('İşveren'), 'see')
    site.now.version += 1
    const outside = OPENABLE.outside?.map((one) => ({
      ...one,
      may: one.role === 'd' ? (['see'] as const).slice() : one.may,
    }))
    site.now.adding = { ...OPENABLE, outside }
    await click(button('Herkes için ekle'))
    await pass(50)
    expect(alert()).toContain('Özet yenilendi')
    expect(alert()).toContain(
      'Şu rollere açtığınız hak artık verilemiyor, “Görmez”e döndü: Taşeron.',
    )
    expect([right('Taşeron').value, right('İşveren').value]).toEqual(['', 'see'])
  })

  it('what was chosen is there after going back, and is asked about before it goes', async () => {
    await summary()
    choose(right('Taşeron'), 'write')
    await click(button('Geri dön'))
    await pass(QUIET)
    type(labelled('Sütunun adı'), '')
    escape()
    expect(all('.dialog[open]')).not.toEqual([])
    await click(button('Burada kal'))
    type(labelled('Sütunun adı'), 'Vardiya 2')
    await click(button('Devam'))
    expect(right('Taşeron').value).toBe('write')
  })
})
