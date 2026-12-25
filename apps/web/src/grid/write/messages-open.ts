import type { Locale } from '../../messages.ts'

// What is said of a number no record has, and of the record that is opened with it (decision 0024, section 10). Read
// with the table and with the window, as messages-cells.ts. {type} is what the definition calls such a record.

export const openTr = {
  not_there: '{number} bulunamadı.',
  row_waits: '1 satır onu bekliyor.',
  rows_wait: '{n} satır onu bekliyor.',
  numbers: '{n} numara bulunamadı',
  open: 'Yeni {type} aç',
  open_number: 'Yeni {type} aç: {number}',
  tip: '{number} programda yok ya da size açık değil.',
  tip_open: 'Yeni açmak için tablonun altındaki “{button}” düğmesine basın.',
  seek: 'Yeniden ara',
  moved: 'Bu satırda {ground} bu arada değişti; numarayı yeni haliyle arayın.',

  opened: '{number} açıldı.',
  opened_one: '{number} açıldı, 1 satır ona bağlandı.',
  opened_rows: '{number} açıldı, {n} satır ona bağlandı.',
  stood: '{number} az önce açılmış.',
  stood_rows: '{number} az önce açılmış; satırlar ona bağlandı.',
  linked_one: '1 satır {number} kaydına bağlandı.',
  linked_rows: '{n} satır {number} kaydına bağlandı.',
  still_not_there: '{number} hâlâ bulunamadı.',
  unseen: '{number} açıldı, ama size açık değil; satırlar bağlanamadı.',
  left_one: '1 satır bağlanamadı.',
  left_rows: '{n} satır bağlanamadı.',
  show: 'Göster',
  unused_other: 'Yazdığınız {label} {mine} kullanılmadı, kayıtta {theirs} yazıyor.',
  unused_empty: 'Yazdığınız {label} {mine} kullanılmadı, kayıtta boş.',
  unused: 'Yazdığınız {label} kullanılmadı.',

  title: 'Yeni {type}: {number}',
  company_later: 'Taşeron, burada seçilmezse bu kaydı göremez. Sonradan da seçilebilir.',
  company_own: 'Firma seçilmezse kayıt sizin firmanıza açılır: {name}',
  company_offer: 'Satırdaki firma: {name}',
  company_shares: '{name} (bütün taraflar görür)',
  companies_unread: 'Firma listesi okunamadı.',
  window_one:
    '1 satır bu numarayı bekliyor, kayıt açılınca bağlanır. Satırdan vazgeçseniz de açılan kayıt kalır.',
  window_rows:
    '{n} satır bu numarayı bekliyor, kayıt açılınca bağlanır. Satırlardan vazgeçseniz de açılan kayıt kalır.',
  looking: 'Benzer numaralara bakılıyor',
  not_looked: 'Benzer numaralara bakılamadı.',
  same: 'Bu numara programda başka yazılışla var.',
  meant: 'Şunu mu yazmak istediniz?',
  like: 'Yakındaki numaralar şöyle: {number}.',
  use: 'Var olanı kullan',
  use_number: 'Var olanı kullan: {number}',
  open_it: 'Aç',
  open_anyway: 'Yine de yeni aç',
} as const

export type OpenMessageKey = keyof typeof openTr

export const openEn: Readonly<Record<OpenMessageKey, string>> = {
  not_there: '{number} was not found.',
  row_waits: '1 row is waiting for it.',
  rows_wait: '{n} rows are waiting for it.',
  numbers: 'Numbers not found: {n}',
  open: 'Open new {type}',
  open_number: 'Open new {type}: {number}',
  tip: '{number} is not in the program, or it is not open to you.',
  tip_open: 'To open it press the button “{button}” under the table.',
  seek: 'Look it up again',
  moved: 'The {ground} of this row has changed meanwhile; look the number up as the row is now.',

  opened: '{number} was opened.',
  opened_one: '{number} was opened, 1 row was linked to it.',
  opened_rows: '{number} was opened, {n} rows were linked to it.',
  stood: '{number} was opened a moment ago.',
  stood_rows: '{number} was opened a moment ago; the rows were linked to it.',
  linked_one: '1 row was linked to {number}.',
  linked_rows: '{n} rows were linked to {number}.',
  still_not_there: '{number} is still not found.',
  unseen: '{number} was opened, but it is not open to you; the rows could not be linked.',
  left_one: '1 row could not be linked.',
  left_rows: '{n} rows could not be linked.',
  show: 'Show',
  unused_other: 'The {label} you typed, {mine}, was not used; the record has {theirs}.',
  unused_empty: 'The {label} you typed, {mine}, was not used; it is empty in the record.',
  unused: 'The {label} you typed was not used.',

  title: 'New {type}: {number}',
  company_later:
    'A subcontractor that is not chosen here does not see this record. It can also be chosen later.',
  company_own: 'If no company is chosen, the record is opened for yours: {name}',
  company_offer: 'Company of the row: {name}',
  company_shares: '{name} (every party sees it)',
  companies_unread: 'The list of companies could not be read.',
  window_one:
    '1 row is waiting for this number and is linked once the record is open. The record stays, also if you discard the row.',
  window_rows:
    '{n} rows are waiting for this number and are linked once the record is open. The record stays, also if you discard the rows.',
  looking: 'Looking for similar numbers',
  not_looked: 'Similar numbers could not be looked for.',
  same: 'This number is in the program, written in another way.',
  meant: 'Did you mean this one?',
  like: 'The numbers around it look like this: {number}.',
  use: 'Use the one that is there',
  use_number: 'Use the one that is there: {number}',
  open_it: 'Open',
  open_anyway: 'Open a new one anyway',
}

const MESSAGES = { tr: openTr, en: openEn } as const
type Params = Readonly<Record<string, string | number>>

export const openText = (locale: Locale, key: OpenMessageKey, params: Params = {}): string =>
  MESSAGES[locale][key].replace(/\{(\w+)\}/g, (whole, name: string) =>
    String(params[name] ?? whole),
  )
