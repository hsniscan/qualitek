import { act } from 'react'
import { describe, expect, it } from 'vitest'
import type { ColumnOptions, OptionsEffect, TableDesign } from '../api/views-client.ts'
import { named } from '../test/fixtures.ts'
import { click, fail, ok, type, type Handler } from '../test/harness.tsx'
import { DESIGN, OPTIONS, optionsEffect, undoOf } from './test-design.ts'
import {
  alert,
  all,
  band,
  button,
  COLUMN,
  DESIGNS,
  escape,
  find,
  isShut,
  nameBox,
  openPanel,
  panel,
  pass,
  press,
  QUIET,
  REVERT,
  said,
  sent,
  title,
  under,
  type Site,
} from './test-panel.tsx'
import { PAGE } from './test-run.ts'

// "Seçenekleri düzenle" on the pages of the panel (decision 0031, "6b-4'ün tarifi", Parça C).

const OPTIONED = `POST ${under}/views/lift_list/columns/options`
const RULES = [{ label: named('Bakım kuralları') }] as unknown as ColumnOptions['ruleTables']
const pageOf = (options: ColumnOptions): Handler => ok({ ...PAGE, type: 'choice', options })

async function toColumn(
  options: Partial<ColumnOptions> = {},
  effect: Partial<OptionsEffect> = {},
  more: Readonly<Record<string, Handler>> = {},
): Promise<Site> {
  const site = await openPanel(
    {},
    {
      [COLUMN('load')]: pageOf({ ...OPTIONS, ...options }),
      [OPTIONED]: ok({ result: 'effect', effect: optionsEffect(effect) }),
      ...more,
    },
  )
  const row = all('button.design-row').find(
    (one) => one.querySelector('.design-name')?.textContent === 'Yük',
  )
  await click(row as HTMLElement)
  await pass(QUIET)
  return site
}
async function toOptions(...given: Parameters<typeof toColumn>): Promise<Site> {
  const site = await toColumn(...given)
  await click(button('Seçenekleri düzenle'))
  await pass(QUIET)
  return site
}
const boxes = (): readonly HTMLInputElement[] =>
  all('.option-row input') as readonly HTMLInputElement[]
const box = (at: number): HTMLInputElement => {
  const found = boxes()[at]
  if (found === undefined) throw new Error(`no box ${String(at)}`)
  return found
}
const written = (): readonly string[] => boxes().map(({ value }) => value)
const closed = (): readonly (string | null)[] =>
  all('.option-closed').map(({ textContent }) => textContent)
const focused = (): string => document.activeElement?.ariaLabel ?? ''
const go = async (name: string): Promise<void> => {
  await click(button(name))
  await pass(QUIET)
}
const paste = (at: number, text: string): boolean => {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.assign(event, { clipboardData: { getData: () => text } })
  let isLeft = true
  act(() => {
    isLeft = box(at).dispatchEvent(event)
  })
  return isLeft
}

describe('the page of the column', () => {
  it('names what can be chosen by now, and leads to its options and back', async () => {
    await toColumn()
    expect(all('.options-part')[0]?.textContent).toContain('Kuzey, Güney')
    expect(all('.options-part')[0]?.textContent).not.toContain('Doğu')
    await go('Seçenekleri düzenle')
    expect(title()).toBe('Seçenekleri düzenle')
    expect(said()).toContain('Bu liste 2 tabloda kullanılıyor: Asansör listesi, Bakım.')
    await go('Vazgeç')
    expect(title()).toBe('Yük')
  })

  it('asks first where the name of the column is half typed', async () => {
    await toColumn()
    type(nameBox(), 'Taşınan')
    await go('Seçenekleri düzenle')
    expect(title()).toBe('Yük')
    await go('Burada kal')
    expect(nameBox().value).toBe('Taşınan')
    await go('Seçenekleri düzenle')
    await go('Sil ve çık')
    expect(title()).toBe('Seçenekleri düzenle')
    await go('Vazgeç')
    expect(nameBox().value).toBe('Yük')
  })
})

describe('the rows', () => {
  it('stand in their order with what is off under them, and no box is taken at once', async () => {
    await toOptions({ tables: [named('Asansör listesi')] })
    expect([written(), closed()]).toEqual([['Kuzey', 'Güney'], ['Doğu']])
    expect(document.activeElement?.tagName).toBe('H2')
    // A box that is selected takes the focus in a browser: the next key would write over the first name.
    expect(box(0).selectionStart).toBe(box(0).selectionEnd)
    expect(said()).not.toContain('tabloda kullanılıyor')
  })

  it('go down when turned off and back when turned on, with the focus and without the new name', async () => {
    await toOptions()
    type(box(1), 'Liman')
    await go('Güney: kapat')
    expect([written(), closed()]).toEqual([['Kuzey'], ['Güney', 'Doğu']])
    expect(focused()).toBe('Güney: aç')
    await go('Güney: aç')
    expect([written(), closed()]).toEqual([['Kuzey', 'Güney'], ['Doğu']])
    expect(focused()).toBe('Güney: kapat')
    await go('Doğu: aç')
    expect(written()).toEqual(['Kuzey', 'Güney', 'Doğu'])
    expect(said()).not.toContain('Kapalı seçenekler')
  })

  it('a second press of the same finger turns nothing else off', async () => {
    await toOptions({ items: OPTIONS.items.map((one) => ({ ...one, keptBy: [], isOpen: true })) })
    await click(button('Kuzey: kapat'))
    await click(button('Güney: kapat'))
    expect(closed()).toEqual(['Kuzey'])
  })

  it('one that is used cannot be turned off, and says where; its name can be changed', async () => {
    await toOptions()
    expect(isShut('Kuzey: kapat')).toBe(true)
    expect(all('.option-kept')).toHaveLength(1)
    const why = all('.option-kept')[0]
    expect(why?.textContent).toContain('Kapatılamaz, şurada kullanılıyor:')
    expect(why?.textContent).toContain('Bakım kuralları (3 satır)')
    expect(button('Kuzey: kapat').getAttribute('aria-describedby')).toBe(why?.id)
    await go('Kuzey: kapat')
    expect(closed()).toEqual(['Doğu'])
    expect(box(0).readOnly).toBe(false)
  })

  it('one that is used and off already says nothing of it', async () => {
    await toOptions({ items: OPTIONS.items.map((one) => ({ ...one, isOpen: one.id === 'south' })) })
    expect(all('.option-kept')).toEqual([])
    expect(closed()).toEqual(['Kuzey', 'Doğu'])
  })

  it('Enter opens one more at the end, once for as long as it is empty', async () => {
    const site = await toOptions()
    act(() => {
      box(0).focus()
    })
    press('Enter')
    expect(focused()).toBe('Yeni seçenek 1')
    press('Enter')
    expect(written()).toEqual(['Kuzey', 'Güney', ''])
    type(box(2), 'Batı')
    await go('Seçenek ekle')
    expect(focused()).toBe('Yeni seçenek 2')
    await go('Batı: çıkar')
    expect(written()).toEqual(['Kuzey', 'Güney', ''])
    expect(sent(site, OPTIONED)).toEqual([])
  })

  it('several lines go one to a box where they are new, and only the first into a name', async () => {
    await toOptions()
    await go('Seçenek ekle')
    paste(2, 'Batı\r\nMerkez\r\n\r\nLiman')
    expect(written()).toEqual(['Kuzey', 'Güney', 'Batı', 'Merkez', 'Liman'])
    box(1).setSelectionRange(0, 5)
    paste(1, 'Kıyı\nİskele')
    expect(written()).toEqual(['Kuzey', 'Kıyı', 'Batı', 'Merkez', 'Liman'])
    expect(said()).toContain('Yapıştırdığınızın yalnız ilk satırı yazıldı.')
    type(box(1), 'Kıyıda')
    expect(said()).not.toContain('yalnız ilk satırı')
    // One word is pasted as everywhere else.
    expect(paste(1, 'Kıyı')).toBe(true)
  })

  it('more lines than a list can have are not sent, and that is said', async () => {
    const site = await toOptions({ limit: 6 })
    await go('Seçenek ekle')
    paste(2, Array.from({ length: 40 }, (_, i) => `n${String(i)}`).join('\n'))
    expect(boxes()).toHaveLength(8)
    await go('Devam')
    expect(alert()).toBe('Bir listede en çok 6 seçenek olabilir.')
    // Beside the focus, under a list of any length.
    const list = all('.option-list')[0]
    expect(list?.nextElementSibling?.textContent).toBe('Bir listede en çok 6 seçenek olabilir.')
    expect(document.activeElement).toBe(list?.nextElementSibling?.nextElementSibling)
    expect(sent(site, OPTIONED)).toEqual([])
  })

  it('have only their names where more is kept for each', async () => {
    await toOptions({ onlyNames: true })
    expect(said()).toContain('Burada yalnız adları değişir.')
    expect([find('Güney: kapat'), find('Doğu: aç'), find('Seçenek ekle')]).toEqual([
      ...[undefined, undefined, undefined],
    ])
    act(() => {
      box(0).focus()
    })
    press('Enter')
    expect(written()).toEqual(['Kuzey', 'Güney'])
  })

  it('under a new one stands what rules do with it, where a rule table has the list', async () => {
    await toOptions({ ruleTables: RULES })
    expect(said()).not.toContain('tablosuna satır ekleyin')
    await go('Seçenek ekle')
    expect(all('.option-row')[2]?.textContent).toContain('“Bakım kuralları” tablosuna satır')
  })
})

describe('"Devam"', () => {
  it('says beside the row what is wrong, and leads there', async () => {
    const like = named('Güney')
    const site = await toOptions(
      {},
      {},
      {
        [OPTIONED]: fail(409, 'option_name_taken', { at: 'added.0', isOpen: true, like }),
      },
    )
    type(box(1), ' ')
    await go('Devam')
    expect(alert()).toBe('Seçeneğin adını yazın.')
    expect(document.activeElement).toBe(box(1))
    type(box(1), 'Güney')
    await go('Seçenek ekle')
    type(box(2), 'GÜNEY')
    await go('Devam')
    expect(sent(site, OPTIONED)).toHaveLength(1)
    expect(all('.option-row')[2]?.textContent).toContain('Bu ad “Güney” ile karışır.')
    expect(document.activeElement).toBe(box(2))
  })

  it('leads to the summary, which draws only what there is, and back with all that was typed', async () => {
    await toOptions({}, { closed: [{ label: named('Güney'), filled: 1 }] })
    await go('Güney: kapat')
    await go('Devam')
    expect(title()).toBe('Kaydetmeden önce')
    expect(all('.design-effect h3').map(({ textContent }) => textContent)).toEqual([
      ...['Kapanan', 'Değişen tablolar'],
    ])
    expect(said()).toContain('1 kayıtta yazılı, orada okunmaya devam eder. Yeni kayıtta seçilemez.')
    await go('Geri dön')
    expect([title(), closed()]).toEqual(['Seçenekleri düzenle', ['Güney', 'Doğu']])
  })

  it('the summary counts, warns of the rules once and names what else goes', async () => {
    const one = { was: named('Kuzey'), label: named('Dağ'), usedIn: [], filled: 1204 }
    const kept = OPTIONS.items[0]?.keptBy ?? []
    await toOptions(
      {},
      {
        renamed: [
          { ...one, usedIn: kept, losesShort: named('KZ') },
          { ...one, was: named('Güney'), label: named('Kıyı'), filled: 0 },
        ],
        ...{ added: [named('Batı'), named('Liman')], opened: [named('Doğu')], ruleTables: RULES },
      },
    )
    type(box(0), 'Dağ')
    await go('Devam')
    const text = said()
    for (const part of [
      'Kuzey → Dağ',
      '1.204 kayıtta yeni adıyla okunur.',
      'Şurada da kullanılıyor: Bakım kuralları (3 satır).',
      'Kısa adı (KZ) kalkar.',
      'Hiçbir kayıtta yazılı değil.',
      'Yeni kayıtta yeniden seçilebilir.',
      'Girilmiş hiçbir bilgi silinmez.',
    ])
      expect(text).toContain(part)
    expect(text.split('tablosuna satır ekleyin.')).toHaveLength(2)
  })

  it('of names alone it speaks of headings and counts nothing', async () => {
    const renamed = [{ was: named('Kuzey'), label: named('Dağ'), usedIn: [], filled: 0 }]
    await toOptions({ onlyNames: true }, { onlyNames: true, renamed })
    type(box(0), 'Dağ')
    await go('Devam')
    expect(said()).toContain('Sütun başlıklarında yeni adıyla okunur.')
    expect(said()).not.toContain('Hiçbir kayıtta')
  })

  it('leaving with something changed is asked about', async () => {
    await toOptions()
    type(box(1), 'Liman')
    escape()
    await pass(QUIET)
    expect(document.body.textContent).toContain('Seçenekler kaydedilmedi')
    await go('Burada kal')
    expect(written()).toEqual(['Kuzey', 'Liman'])
    expect(panel()).not.toBeNull()
  })
})

describe('the band', () => {
  const withUndo = async (
    more: Partial<NonNullable<TableDesign['undo']>>,
    revert?: Handler,
  ): Promise<Site> => {
    const undo = { ...undoOf('patch-1', false, 'Yük'), is: 'options' as const, ...more }
    return openPanel(
      {},
      {
        [DESIGNS]: ok({ ...DESIGN, baseVersionId: 'version-1', undo }),
        ...(revert === undefined ? {} : { [REVERT]: revert }),
      },
    )
  }

  it('names the column whose options were changed, with the way back', async () => {
    await withUndo({})
    expect(said()).toContain('Son değişiklik: “Yük” sütununun seçenekleri.')
    expect(find('Geri al')).toBeDefined()
  })

  it.each([
    [{ isUsed: true }, 'Eklediğiniz seçenek kullanılmış'],
    [{ isKept: true }, 'Açtığınız seçenek kural tablosunda kullanılıyor'],
    [{ isUsed: true, isKept: true }, 'Eklediğiniz seçenek kullanılmış'],
  ])('has a sentence and no button for %o', async (more, text) => {
    await withUndo(more)
    expect(said()).toContain(text)
    expect(find('Geri al')).toBeUndefined()
  })

  it.each([
    ['option_in_use', {}, 'Eklediğiniz seçenek kullanılmış'],
    [
      'option_not_closable',
      { options: [{ option: 'east', keptBy: OPTIONS.items[0]?.keptBy }] },
      'Açtığınız seçenek kural tablosunda kullanılıyor',
    ],
  ] as const)('says why it was not taken back: %s', async (code, more, text) => {
    await withUndo({}, fail(409, code, more))
    await go('Geri al')
    expect(said()).toContain(text)
    expect(band()).not.toContain('eski haline döndü')
  })
})
