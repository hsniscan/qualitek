import type { Locale } from '../messages.ts'

// What is said of the deleted records of a table (decision 0023, NK-3 §3). It comes with its window, not with the first
// page.

export const binTr = {
  title: 'Silinenler',
  close: 'Silinenleri kapat',
  reading: 'Silinenler okunuyor…',
  reading_older: 'Okunuyor…',
  older: 'Daha eskiler',
  unread: 'Silinenler okunamadı.',
  busy: 'Sunucu şu an yoğun. Biraz sonra yeniden deneyin.',
  again: 'Yeniden dene',
  empty: 'Silinmiş kayıt yok.',

  unnamed: 'Numarasız kayıt',
  deleted: '{who} sildi, {when}',
  restore: 'Geri getir',
  restoring: 'Getiriliyor',
  restored: 'Geri getirildi',
  there: 'Bu kayıt bu arada geri getirilmiş.',
  lost: 'Boş gelen: {names}. Bağlı olduğu kayıt silinmiş.',
  lost_unnamed: 'Bir bağı boş geldi: bağlı olduğu kayıt silinmiş.',

  key_taken:
    'Bu numara bu arada başka bir kayda verilmiş. Geri getirmek için önce o kaydın numarasını değiştirin.',
  target_deleted: 'Bağlı olduğu kayıt da silinmiş. Önce onu geri getirin.',
  saving: 'Bu kayıtta son yaptığınız henüz kaydedilmedi. Biraz sonra yeniden deneyin.',
  deleted_again: 'Geri geldi, ama bu arada yeniden silinmiş.',
  unanswered: 'Sunucudan cevap gelmedi; kayıt hâlâ silinmişler arasında.',
  person_changed:
    'Bu tarayıcıda başka biri oturum açmış olabilir. Hiçbir şey değişmedi. Bağlantınıza bakıp yeniden deneyin.',
  forbidden: 'Bu kaydı geri getirme yetkiniz yok.',
  not_found: 'Bu kayıt artık size açık değil.',
  project_archived: 'Proje arşivlenmiş; artık bir şey geri getirilemez.',
  setup_pending: 'Projenin kurulumu bitmemiş; henüz bir şey geri getirilemez.',
  type_not_ready: 'Bu tablonun tanımında bir sorun var; şimdilik bir şey geri getirilemez.',
  does_not_fit: 'Bu kaydın numarası projenin bugünkü tanımına uymuyor.',
  time_zone_unknown: 'Projenin saat dilimi tanınmıyor; proje yöneticisine söyleyin.',
  program_error: 'Geri gelmedi: programda bir hata oldu.',
  unknown: 'Sunucudan cevap gelmedi; geri gelip gelmediği bilinmiyor.',
} as const

export type BinMessageKey = keyof typeof binTr

export const binEn: Readonly<Record<BinMessageKey, string>> = {
  title: 'Deleted',
  close: 'Close the deleted records',
  reading: 'Reading the deleted records…',
  reading_older: 'Reading…',
  older: 'Older ones',
  unread: 'The deleted records could not be read.',
  busy: 'The server is busy. Try again in a little while.',
  again: 'Try again',
  empty: 'There are no deleted records.',

  unnamed: 'Record without a number',
  deleted: 'Deleted by {who}, {when}',
  restore: 'Restore',
  restoring: 'Restoring',
  restored: 'Restored',
  there: 'This record has been restored in the meantime.',
  lost: 'Came back empty: {names}. The record it is linked to was deleted.',
  lost_unnamed: 'One of its links came back empty: the record it is linked to was deleted.',

  key_taken:
    'Another record has been given this number in the meantime. To restore this one, first change the number of that one.',
  target_deleted: 'The record it is linked to was deleted too. Restore that one first.',
  saving: 'What you did last with this record is not saved yet. Try again in a little while.',
  deleted_again: 'It came back, but has been deleted again in the meantime.',
  unanswered: 'The server did not answer; the record is still among the deleted ones.',
  person_changed:
    'Someone else may have signed in in this browser. Nothing has changed. Check your connection and try again.',
  forbidden: 'You are not allowed to restore this record.',
  not_found: 'You can no longer see this record.',
  project_archived: 'The project is archived; nothing can be restored any more.',
  setup_pending: 'The setup of the project is not finished; nothing can be restored yet.',
  type_not_ready:
    'Something is wrong in the definition of this table; nothing can be restored for now.',
  does_not_fit: 'The number of this record does not fit the definition the project has now.',
  time_zone_unknown: 'The time zone of the project is not known; tell the project manager.',
  program_error: 'It did not come back: something went wrong in the program.',
  unknown: 'The server did not answer; nobody knows whether it came back.',
}

const MESSAGES: Readonly<Record<Locale, Readonly<Record<BinMessageKey, string>>>> = {
  tr: binTr,
  en: binEn,
}
export const binText = (
  locale: Locale,
  key: BinMessageKey,
  params: Readonly<Record<string, string>> = {},
): string =>
  MESSAGES[locale][key].replace(/\{(\w+)\}/g, (whole, name: string) => params[name] ?? whole)
