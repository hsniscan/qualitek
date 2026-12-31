import { describe, expect, it } from 'vitest'
import type { KeptBy } from '../api/contract.ts'
import type { Label } from '../grid/types.ts'
import { translator } from '../messages.ts'
import { named } from '../test/fixtures.ts'
import {
  archivedText,
  comesBackTo,
  countText,
  goesFrom,
  keptLines,
  takenText,
} from './removal-text.ts'
import { GONE, standing } from './test-design.ts'

// The sentences about a column that is taken away or comes back (decision 0031, "6b-2'nin tarifi", Adım 7).

const TR = { t: translator('tr'), locale: 'tr' } as const
const EN = { t: translator('en'), locale: 'en' } as const
const by = (
  kind: KeptBy['kind'],
  labels: readonly Label[] = [],
  part?: KeptBy['part'],
): KeptBy => ({ kind, labels, ...(part === undefined ? {} : { part }) })

describe('what keeps a column', () => {
  it('is one line for each kind, in the order of the page, and what it is itself has no names', () => {
    const places = [
      by('screen', [named('Asansör listesi')], 'new_row'),
      by('report', [named('Aylık rapor')]),
      by('rule', [named('Asansör'), named('Hesap')]),
      by('required', [named('Asansör'), named('Yük')]),
      by('identity', [named('Asansör')]),
      by('link', [named('Asansör'), named('Bina')]),
      by('metric', [named('Bitenler')]),
    ]
    expect(keptLines(places, TR).kinds).toEqual([
      'Kaydın numarası ya da firması',
      'Başka tablodan seçilen sütun',
      'Zorunlu alan',
      'Kurallar: Hesap',
      'Göstergeler: Bitenler',
      'Raporlar: Aylık rapor',
      'Ekranlar: Asansör listesi, yeni satır',
    ])
  })

  const metrics = (n: number): readonly KeptBy[] =>
    Array.from({ length: n }, (_, i) => by('metric', [named(`G${String(i + 1)}`)]))
  it.each([
    [1, 'Göstergeler: G1'],
    [3, 'Göstergeler: G1, G2, G3'],
    [4, 'Göstergeler: G1, G2 ve 2 tane daha'],
    [6, 'Göstergeler: G1, G2 ve 4 tane daha'],
  ])('%s of one kind', (n, line) => {
    expect(keptLines(metrics(n), TR).kinds).toEqual([line])
  })

  it('without a name only the kind is said; beside others it is counted', () => {
    expect(keptLines([by('rule'), by('rule')], TR).kinds).toEqual(['Kurallar'])
    expect(keptLines([by('rule', [named('Bir')]), by('rule')], TR).kinds).toEqual([
      'Kurallar: Bir ve 1 tane daha',
    ])
  })

  it('the only field of a part of a window is told by both', () => {
    const section = (...labels: Label[]): readonly KeptBy[] => [by('screen', labels, 'section')]
    expect(keptLines(section(named('Yeni kural'), named('Not')), TR).kinds).toEqual([
      'Ekranlar: Yeni kural penceresinin Not bölümü',
    ])
    expect(keptLines(section(named('Yeni kural')), TR).kinds).toEqual([
      'Ekranlar: Yeni kural penceresinin bir bölümü',
    ])
  })

  it('a name with a comma in it is told from the next one', () => {
    const places = [by('screen', [named('A')], 'new_row'), by('screen', [named('B')])]
    expect(keptLines(places, TR).kinds).toEqual(['Ekranlar: A, yeni satır; B'])
  })

  it('a column that was taken away itself is told apart', () => {
    const archived = by('rule', [named('Asansör'), named('Oran')], 'archived')
    expect(keptLines([archived, archived], TR)).toEqual({
      kinds: [],
      archived: [
        'Kaldırılmış Oran sütunu değerini buradan hesaplıyor. O sütun geri getirilse de bu sütun kaldırılamaz.',
      ],
    })
    expect(keptLines([by('rule', [], 'archived')], EN).archived[0]).toMatch(/^A removed column is/)
  })
})

describe('where it goes from, and comes back to', () => {
  it('names one table, or each of more, and only what shows it', () => {
    expect(goesFrom(standing('archive'), 'tr')).toBe(
      'Asansör listesi tablosu, süzgeçler, kayıt penceresi ve geçmiş. Herkesin ekranından.',
    )
    const tables = [named('Asansör listesi'), named('Bakım')]
    expect(goesFrom(standing('archive', { tables, places: ['queue'] }), 'tr')).toBe(
      'Asansör listesi ve Bakım tabloları, bekleyen işler ve geçmiş. Herkesin ekranından.',
    )
    expect(goesFrom(standing('archive', { places: [] }), 'en')).toMatch(
      /^The table .+ and the history\. From everybody’s screen\.$/,
    )
    expect(comesBackTo(standing('restore'), TR)).toBe(
      'Eski yerine döner: Asansör listesi tablosu, süzgeçler, kayıt penceresi.',
    )
  })
})

describe('one that was taken away', () => {
  it.each([
    [{}, 'Metin, 312 kayıtta dolu'],
    [{ filled: 1248 }, 'Metin, 1.248 kayıtta dolu'],
    [{ filled: 1 }, 'Metin, 1 kayıtta dolu'],
    [{ type: 'date', filled: 0 }, 'Tarih, boş'],
    [{ type: 'number', unit: 'kg' }, 'Sayı, kg, 312 kayıtta dolu'],
    [{ type: 'computed', filled: null }, 'Program hesaplar'],
    [{ type: 'unheard_of' }, '312 kayıtta dolu'],
  ])('%o', (part, text) => {
    expect(archivedText({ ...GONE, ...part }, 'tr')).toBe(text)
  })

  it('one record is not said as many', () => {
    expect(countText(1, 'en')).toBe('Filled in in 1 record')
    expect(countText(2, 'en')).toBe('Filled in in 2 records')
    expect(archivedText({ ...GONE, filled: 1 }, 'en')).toMatch(/ in 1 record$/u)
  })

  it('by whom and when, or only when', () => {
    expect(takenText(GONE, 'tr', 'Europe/Istanbul')).toBe('Can Deneme kaldırdı, 26.12.2026 14:20')
    expect(takenText({ ...GONE, by: null }, 'tr', 'Europe/Istanbul')).toBe('26.12.2026 14:20')
  })

  it('of one that came with the template: that, for nobody took it away here', () => {
    const came = { ...GONE, at: null, by: null }
    expect(takenText(came, 'tr', 'Europe/Istanbul')).toBe('Şablonla geldi')
    expect(takenText(came, 'en', 'Europe/Istanbul')).toBe('Came with the template')
  })
})
