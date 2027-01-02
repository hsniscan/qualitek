import type { Locale } from '../../messages.ts'

// Texts of the history of a row (decision 0029, section 5). Not part of messages.ts, as messages-cells.ts: they come
// with the card, not with the first page.

export const historyTr = {
  reading: 'Geçmiş okunuyor…',
  reading_older: 'Okunuyor…',
  unread: 'Geçmiş okunamadı.',
  retry: 'Yeniden dene',
  gone: 'Bu kayıt silinmiş ya da artık size açık değil.',
  nothing: 'Burada gösterilecek bir değişiklik yok.',
  older: 'Daha eskiler',

  other_person: 'Başka firmadan bir kişi',
  left_person: 'Projeden ayrılmış bir kişi',
  other_party: 'Başka bir firma',

  undone: 'Geri alma',
  excel: 'Excel',
  many: 'Toplu',

  opened: 'Kaydı açtı',
  opened_with: 'Kaydı açtı, {n} alanı doldurdu',
  opened_with_one: 'Kaydı açtı, 1 alanı doldurdu',
  deleted: 'Kaydı sildi',
  restored: 'Kaydı geri getirdi',
  given: 'İş verildi: {party}',
  taken: 'İş geri alındı: {party}',
  show: 'Göster',
  hide: 'Gizle',

  empty: 'boş',
  old: 'Eski değer:',
  now: 'Yeni değer:',
  deleted_name: '{name} (silinmiş)',
  come: 'Eklendi: {names}',
  went: 'Çıkarıldı: {names}',
  judged_right: '“Doğru” dendi',
  judged_open: 'Onay kaldırıldı',
  row_added: 'Satır eklendi',
  row_removed: 'Satır silindi',
  row_moved: 'Satırın yeri değişti',
  by_itself: 'kendiliğinden',
  asked_by: 'Öneren: {name}',
  write_old: 'Eski değeri yaz',
  write_old_name: 'Eski değeri yaz: {field}, {value}',
  held: 'Bu hücrede kaydedilmemiş yazınız var',
  field_unnamed: 'Adı bilinmeyen alan',
} as const

type HistoryMessageKey = keyof typeof historyTr

export const historyEn: Readonly<Record<HistoryMessageKey, string>> = {
  reading: 'Reading the history…',
  reading_older: 'Reading…',
  unread: 'The history could not be read.',
  retry: 'Try again',
  gone: 'This record was deleted, or you can no longer see it.',
  nothing: 'There are no changes to show here.',
  older: 'Older changes',

  other_person: 'Someone from another company',
  left_person: 'Someone who has left the project',
  other_party: 'Another company',

  undone: 'Undo',
  excel: 'Excel',
  many: 'Bulk',

  opened: 'Opened the record',
  opened_with: 'Opened the record and filled in {n} fields',
  opened_with_one: 'Opened the record and filled in 1 field',
  deleted: 'Deleted the record',
  restored: 'Restored the record',
  given: 'Work assigned: {party}',
  taken: 'Work taken back: {party}',
  show: 'Show',
  hide: 'Hide',

  empty: 'empty',
  old: 'Old value:',
  now: 'New value:',
  deleted_name: '{name} (deleted)',
  come: 'Added: {names}',
  went: 'Removed: {names}',
  judged_right: 'Marked as correct',
  judged_open: 'No longer marked as correct',
  row_added: 'Row added',
  row_removed: 'Row deleted',
  row_moved: 'Row moved',
  by_itself: 'filled in automatically',
  asked_by: 'Asked for by: {name}',
  write_old: 'Write the old value',
  write_old_name: 'Write the old value: {field}, {value}',
  held: 'What you typed in this cell is not saved',
  field_unnamed: 'Field without a name',
}

const MESSAGES = { tr: historyTr, en: historyEn } as const

export const historyText = (
  locale: Locale,
  key: HistoryMessageKey,
  params: Readonly<Record<string, string>> = {},
): string =>
  MESSAGES[locale][key].replace(/\{(\w+)\}/g, (whole, name: string) => params[name] ?? whole)
