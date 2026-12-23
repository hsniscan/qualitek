// How the packages write in Turkish (113. karar). A name (of a table, column, step, state or option) keeps the terms of
// the trade in English, as they are said on site. A sentence is plain Turkish, and so is what a button does: an English
// term never takes a Turkish ending there. Neither may slip back.
import { describe, expect, it } from 'vitest'
import type { JsonValue } from '@qualitek/definition'
import { readRealDefinition } from './support.ts'

/** The beginnings of words that stand for a term; what is written instead is in docs/sozluk.md. */
const TRANSLATED = [
  ...['kayna[kğt]', 'muayene', 'tamir', 'ceza', 'hata', 'ret', 'gözle', 'dolgu', 'sarf', 'kupon'],
  ...['izometri', 'hat', 'hatt', 'hatlar', 'boru', 'test paket', 'akışkan', 'çap', 'kalınlı[kğ]'],
  ...['yeterlili[kğ]', 'nitelikli', 'uygunsuzlu[kğ]', 'gözlem', 'denetim', 'ısıl', 'sertlik'],
  ...['imalat', 'montaj', 'atölye', 'çizim', 'revizyon', 'kaçak', 'ana malzeme', 'inspektör'],
  ...['ana yüklenici', 'kök', 'kapak', 'pozisyon', 'kalibrasyon'],
]
/** A whole word is meant by these; the others also begin longer ones. */
const WHOLE = new Set(['ret', 'hat', 'kapak', 'kök', 'hata'])
const OLD_NAME = new RegExp(
  `(?<!\\p{L})(?:${TRANSLATED.map((word) => (WHOLE.has(word) ? `${word}(?!\\p{L})` : word)).join('|')})`,
  'u',
)

/** Terms that are names here and plain Turkish in a sentence. Fit-up, spool, punch, WPS, NDT and the like are both. */
const TERMS = [
  ...[
    'weld',
    'welder',
    'welding',
    'inspection',
    'inspector',
    'isometric',
    'line',
    'drawing',
    'revision',
  ],
  ...[
    'repair',
    'penalty',
    'accept',
    'reject',
    'defect',
    'rate',
    'request',
    'report',
    'method',
    'type',
  ],
  ...['package', 'consumable', 'metal', 'material', 'process', 'position', 'thickness', 'diameter'],
  ...[
    'qualification',
    'certificate',
    'calibration',
    'machine',
    'observation',
    'area',
    'class',
    'fluid',
  ],
  ...['shop', 'field', 'root', 'cap', 'test', 'examiner', 'coupon', 'group', 'point', 'action'],
]
const ENDING = new RegExp(
  `(?<![\\p{L}-])(?:${TERMS.join('|')})(?:s|es)?['’](?!s(?!\\p{L}))\\p{Ll}+`,
  'iu',
)

/** What people are called stays Turkish. */
const ROLES = ['kaynak mühendisi', 'imalat ve saha mühendisi', 'üçüncü taraf muayene']
/** What a button, a file to load or a group of rows does is said like a sentence, and so is what a window asks. */
const DOES =
  /\s(?:aç|yükle|kapat|incele|ekleme|aktarma|güncelleme|güncellemesi|göre)$|^Excel'den\s|^Hangi\s|^Kuralı\s/u

interface Written {
  readonly at: string
  readonly tr: string
  readonly en: string
  readonly isName: boolean
}

function texts(node: JsonValue, at: string): readonly Written[] {
  if (Array.isArray(node))
    return node.flatMap((part: JsonValue, i) => texts(part, `${at}[${String(i)}]`))
  if (typeof node !== 'object' || node === null) return []
  const { tr, en } = node as Readonly<Record<string, JsonValue>>
  if (typeof tr === 'string' && typeof en === 'string')
    return [{ at, tr, en, isName: /\.(?:label|group)$/u.test(at) && !DOES.test(tr) }]
  return Object.entries(node).flatMap(([key, part]) => texts(part, `${at}.${key}`))
}

function oldName(text: string): string | null {
  const small = text.toLocaleLowerCase('tr')
  const plain = ROLES.reduce((rest, role) => rest.replaceAll(role, ''), small)
  return OLD_NAME.exec(plain)?.[0] ?? null
}
const ending = (text: string): string | null => ENDING.exec(text)?.[0] ?? null

describe('the Turkish of the packages', () => {
  const all = texts(readRealDefinition(), '$')
  const found = (
    from: readonly Written[],
    wrong: (text: string) => string | null,
  ): readonly string[] =>
    from.flatMap(({ at, tr }) => {
      const word = wrong(tr)
      return word === null ? [] : [`${at}: ${tr} (${word})`]
    })

  it('leaves the terms of the trade in English where something is named', () => {
    const names = all.filter(({ isName }) => isName)
    expect(names.length).toBeGreaterThan(700)
    expect(found(names, oldName)).toEqual([])
  })

  it('is plain Turkish in a sentence: no English term with a Turkish ending, in a name neither', () => {
    expect(all.filter(({ isName }) => !isName).length).toBeGreaterThan(80)
    expect(found(all, ending)).toEqual([])
  })

  it('names every role in Turkish, but for the Inspector', () => {
    const role = (id: string): string | undefined =>
      all.find(({ at }) => at === `$.roles.${id}.label`)?.tr
    expect(role('third_party')).toBe('Üçüncü taraf muayene')
    expect(role('qc_inspector')).toBe('Inspector')
    const same = all.filter(({ at, tr, en }) => /^\$\.roles\.\w+\.label$/u.test(at) && tr === en)
    expect(same.map(({ at }) => at)).toEqual(['$.roles.qc_inspector.label'])
  })

  it('says NDT oranı, the one name the owner of the project gave in Turkish', () => {
    const named = all.filter(({ at }) => /\.(?:group_rate|rates|percent)\.label$/u.test(at))
    expect(named.map(({ tr }) => tr)).toEqual(['NDT oranı', 'NDT oranı', 'NDT oranı'])
  })
})

// the two searches themselves: what they have to find and what they must let be
describe('the search', () => {
  it.each([
    ['Kaynak tarihi', 'kaynak'],
    ['Kaynağın tipi', 'kaynağ'],
    ['Welder ve kaynakçı testi', 'kaynak'],
    ['RT ret oranı', 'ret'],
    ['Hat no', 'hat'],
    ['İzometriler', 'izometri'],
    ['Kaynak mühendisi', null],
    ['Üçüncü taraf muayene', null],
    ['Muayene planı', 'muayene'],
    ['Weld inspection', null],
    ['Üretilen dosya, hatırlatma', null],
  ])('for an old name: %s', (text, word) => {
    expect(oldName(text)).toBe(word)
  })

  it.each([
    ["Welder'ın sertifikası bitti.", "Welder'ın"],
    ["Bir weld'in sonucu", "weld'in"],
    ["Inspection'ı onayla", "Inspection'ı"],
    ["Test package'a göre", "package'a"],
    ["Fit-up'ı onaylanan kaynaklar", null],
    ["WPS'in dayandığı PQR'lar", null],
    ["Spool'a göre", null],
    // English itself has an apostrophe
    ["Welder's first production welds", null],
    ['Kaynakçının sertifikası bitti.', null],
  ])('for an ending: %s', (text, word) => {
    expect(ending(text)).toBe(word)
  })
})
