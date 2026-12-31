import { describe, expect, it } from 'vitest'
import type { PlacesEffect } from '../api/views-client.ts'
import { named } from '../test/fixtures.ts'
import { sayDesign } from './messages-design.ts'
import { click, fail, ok, type, type Handler } from '../test/harness.tsx'
import {
  groupEffect,
  PLACED,
  PLACES,
  PLACE_ITEMS,
  placesEffect,
  placesPage,
  undoOf,
} from './test-design.ts'
import {
  alert,
  all,
  button,
  COLUMN,
  DESIGNS,
  isShut,
  openPanel,
  pass,
  QUIET,
  said,
  title,
  under,
  type Site,
} from './test-panel.tsx'

// The places of a link, and a column in a group, on the pages of the panel (decision 0031, 6b-5).

const CHANGE = `POST ${under}/views/lift_list/columns/places`
const IN_GROUP = `POST ${under}/views/lift_list/groups/parts/fields`

async function toRow(name: string, more: Readonly<Record<string, Handler>> = {}): Promise<Site> {
  const site = await openPanel({}, { [DESIGNS]: ok(PLACED), [COLUMN('crew')]: ok(PLACES), ...more })
  const row = all('button.design-row').find(
    (one) => one.querySelector('.design-name')?.textContent === name,
  )
  await click(row as HTMLElement)
  await pass(QUIET)
  return site
}
const boxes = (): readonly HTMLInputElement[] =>
  all('.place-line input') as readonly HTMLInputElement[]
const box = (label: string): HTMLInputElement => {
  const found = boxes().find((one) => one.ariaLabel === label)
  if (found === undefined) throw new Error(`no box ${label}`)
  return found
}
const go = async (name: string): Promise<void> => {
  await click(button(name))
  await pass(QUIET)
}
const effect = (more: Partial<PlacesEffect>): Handler =>
  ok({ result: 'effect', effect: placesEffect(more) })

describe('the page of the places', () => {
  it('has them as the table has them, says how many records each is filled in on, and takes no focus', async () => {
    await toRow('Gündüz, Usta 2')
    expect(title()).toBe('Ekip yerleri')
    expect(boxes().map(({ value }) => value)).toEqual([
      ...['Gece', 'Usta 1', 'Gündüz', 'Usta 1', 'Gündüz', 'Usta 2'],
    ])
    expect(said()).toContain('2.399 kayıtta dolu')
    expect(said()).toContain('1 kayıtta dolu')
    expect(said()).toContain('Hiçbir kayıtta dolu değil')
    expect(document.activeElement?.tagName).not.toBe('INPUT')
  })

  it('has the button only at the last one, and says why that cannot go', async () => {
    const items = PLACE_ITEMS.map((one) => ({ ...one, isWritten: true }))
    await toRow('Gece, Usta 1', { [COLUMN('crew')]: ok(placesPage(items)) })
    expect(all('.option-turn')).toHaveLength(1)
    expect(isShut('Gece, Usta 1: kaldır')).toBe(true)
    expect(said()).toContain('Kaldırılamaz: buraya daha önce yazılmış, geçmişte duruyor.')
  })

  it('says of a filled last one in how many records', async () => {
    const items = PLACE_ITEMS.map((one) => ({ ...one, isWritten: true, filled: 412 }))
    await toRow('Gece, Usta 1', { [COLUMN('crew')]: ok(placesPage(items)) })
    expect(said()).toContain('Kaldırılamaz: 412 kayıtta dolu.')
  })

  it('adds one beside the last of its heading, until somebody chooses another place', async () => {
    await toRow('Gece, Usta 1')
    await go('Yer ekle')
    const where = (): string => (all('.places-edit select')[0] as HTMLSelectElement).value
    expect(where()).toBe('crew[1]')
    expect(isShut('Gece, Usta 1: kaldır')).toBe(false)
    type(box('Yeni yer 1: üst başlık'), 'Gece')
    expect(where()).toBe('crew[2]')
    // One that goes and one that comes would be of one number.
    expect(isShut('Gece, Usta 1: kaldır')).toBe(true)
  })

  it('lets a row go that nobody has written in when the last one is to go, and back again', async () => {
    await toRow('Gece, Usta 1')
    await go('Yer ekle')
    await go('Gece, Usta 1: kaldır')
    expect(all('.places-edit select')).toHaveLength(0)
    expect(isShut('Yer ekle')).toBe(true)
    await go('Gece, Usta 1: kaldırmaktan vazgeç')
    expect(isShut('Yer ekle')).toBe(false)
  })

  it('adds no more than there can be', async () => {
    await toRow('Gece, Usta 1', { [COLUMN('crew')]: ok(placesPage(PLACE_ITEMS, 3)) })
    expect(isShut('Yer ekle')).toBe(true)
  })

  it('tells the places of one heading together, each with its records, and the rest one by one', async () => {
    const [one, two, three] = PLACE_ITEMS
    if (one === undefined || two === undefined || three === undefined) throw new Error('no places')
    await toRow('Gündüz, Usta 1', {
      [CHANGE]: effect({
        renamed: [
          { was: one.name, name: named('Sabah, Usta 1'), filled: 2399, imports: ['USTA 1'] },
          { was: two.name, name: named('Sabah, Usta 2'), filled: 1, imports: [] },
          { was: three.name, name: named('Gece, Usta 5'), filled: 3, imports: [] },
        ],
        added: [{ name: named('Akşam, Usta 1'), after: named('Sabah, Usta 2') }],
        moved: [named('Gece, Usta 5')],
      }),
    })
    type(box('Gündüz, Usta 1: üst başlık'), 'Sabah')
    type(box('Gündüz, Usta 2: üst başlık'), 'Sabah')
    type(box('Gece, Usta 1: adı'), 'Usta 5')
    await go('Devam')
    const text = said()
    expect(text).toContain('Gündüz → Sabah')
    expect(text).toContain('Usta 1: 2.399 kayıtta dolu.')
    expect(text).toContain('Usta 2: 1 kayıtta dolu.')
    // Nothing is read from Excel yet.
    expect(text).not.toContain('Excel')
    expect(text).toContain('Gece, Usta 1 → Gece, Usta 5')
    expect(text).toContain('3 kayıtta bu yere yazılanlar')
    expect(text).toContain('“Sabah, Usta 2” sütununun sağında')
    expect(text).toContain('Tablodaki yeri değişen sütunlar')
    expect(text).toContain('Girilmiş hiçbir bilgi silinmez ve yer değiştirmez.')
    await go('Geri dön')
    expect(box('Gündüz, Usta 1: üst başlık').value).toBe('Sabah')
  })

  it('puts a taken name at its box', async () => {
    const taken = fail(409, 'column_name_taken', {
      ...{ takenIn: { kind: 'table', label: named('Asansör listesi') }, at: 'names.0.label' },
    })
    await toRow('Gündüz, Usta 1', { [CHANGE]: taken })
    type(box('Gündüz, Usta 2: adı'), 'Usta 1')
    await go('Devam')
    expect(box('Gündüz, Usta 2: adı').getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(box('Gündüz, Usta 2: adı'))
    expect(alert()).not.toBe('')
  })

  it('names the last change, and offers no way back once something was written there', async () => {
    const undo = { ...undoOf('p', true, 'Ekip'), is: 'places' as const }
    await openPanel({}, { [DESIGNS]: ok({ ...PLACED, undo }) })
    expect(said()).toContain('Son değişiklik: “Ekip” yerleri.')
    expect(said()).toContain('Eklediğiniz yere bilgi yazılmış')
    expect(all('.design-band button')).toHaveLength(0)
  })
})

describe('a column in a group', () => {
  it('that is filled in is not taken for another column of that name', async () => {
    const undo = { ...undoOf('p', true, 'Boya'), isInGroup: true as const }
    const namesake = {
      ...{ field: 'field_0123456789ab', place: 'field_0123456789ab', label: named('Boya') },
      isCustom: true as const,
    }
    const design = { ...PLACED, columns: [...PLACED.columns, namesake], undo }
    await openPanel({}, { [DESIGNS]: ok(design) })
    const band = all('.design-band.is-last')[0]
    expect(band?.textContent).toContain(sayDesign('tr')('group_used'))
    expect(band?.textContent).not.toContain('Sütunu kaldır')
  })

  it('is added from the page of the heading, at the end of each', async () => {
    await toRow('Parçalar', { [IN_GROUP]: ok({ result: 'effect', effect: groupEffect() }) })
    await go('Sütun ekle: Kapı ve Kabin')
    expect(title()).toBe('Sütun ekle: Kapı ve Kabin')
    expect(said()).toContain('2 yerde birden')
    expect(said()).toContain('Her başlığın son sütunu olur.')
    expect(all('.design-form select')).toHaveLength(0)
    const name = all('.design-form input[type="text"]')[0] as HTMLInputElement
    type(name, 'Belge')
    await click(all('input[type="radio"]')[0] as HTMLElement)
    await go('Devam')
    expect(said()).toContain('Eklenen 2 sütun')
    expect(said()).toContain('Kapı, Belge')
    expect(said()).toContain('Kabin, Belge')
  })

  it('is not offered where the program writes', async () => {
    const columns = PLACED.columns.map((one) =>
      one.group === undefined ? one : { ...one, group: { ...one.group, isOpen: false } },
    )
    await toRow('Parçalar', { [DESIGNS]: ok({ ...PLACED, columns }) })
    expect(said()).toContain('Bu gruba sütun eklenemez: içinde programın yazdığı bilgiler var.')
  })
})
