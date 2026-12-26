import type { Locale } from '../messages.ts'

// What is said before a record is deleted from a table, and when it is not (decision 0023, NK-3 §2 and §5). It comes
// with its window, not with the first page.

export const deleteTr = {
  ask: '{name} silinsin mi?',
  ask_unnamed: 'Kayıt silinsin mi?',
  yes: 'Kaydı sil',
  no: 'Vazgeç',
  deleting: 'Siliniyor',
  close: 'Kapat',

  used_of: '{n} kaydın',
  used_rest:
    'değeri bu satırdan geliyor ({types}). Silince o değerler kendiliğinden değişmez; tablonun üstündeki “Uygula” onları kalan kurallara göre yeniler.',
  used_rest_untold:
    'değeri bu satırdan geliyor. Silince o değerler kendiliğinden değişmez; tablonun üstündeki “Uygula” onları kalan kurallara göre yeniler.',
  used_maybe:
    'Bu satırdan değer almış kayıtlar olabilir. Silince o değerler kendiliğinden değişmez.',
  whole:
    'Kayıt bütün bilgileriyle silinir. Yalnız bir hücresi yanlışsa silmeyin: hücreye gidip üstüne yazın.',
  comes_back: 'Yanlışlıkla silerseniz “Geri al” ile geri gelir.',

  saving: 'Son yazdığınız kaydediliyor.',
  unsaved:
    'Bu satırda kaydedilmemiş değer var. Önce tablonun altındaki “kaydedilmedi” yazısına basıp onu sonuçlandırın.',

  changed: '{name} siz bakarken değişti.',
  changed_unnamed: 'Bu kayıt siz bakarken değişti.',
  press_again: 'Silmek istiyorsanız yeniden basın.',
  change: '{column}: {from} → {to}',
  empty: 'boş',
  more_changes: '{n} sütun daha değişti.',
  unseen_change: 'Bu tabloda görünmeyen bir bilgi değişti.',

  not_deleted: '{name} silinmedi',
  not_deleted_unnamed: 'Kayıt silinmedi',
  linked: 'Ona bağlı kayıtlar var.',
  linked_of: '{type}: {names}.',
  linked_more: '{names} ve başkaları',
  linked_unnamed: '{n} kayıt',
  linked_maybe_more: 'Başka kayıtlar da olabilir.',
  linked_hidden: 'Görmediğiniz bir kayıt da ona bağlı.',
  linked_hidden_only: 'Görmediğiniz bir kayıt ona bağlı.',
  linked_settle: 'Önce onları silin ya da başka kayda bağlayın.',

  forbidden: 'Bu kaydı silme yetkiniz yok.',
  project_archived: 'Proje arşivlenmiş; artık bir şey silinemez.',
  setup_pending: 'Projenin kurulumu bitmemiş; henüz bir şey silinemez.',
  type_not_ready: 'Bu tablonun tanımında bir sorun var; şimdilik bir şey silinemez.',
  service_busy: 'Sunucu şu an yoğun. Biraz sonra yeniden deneyin.',
  version_conflict: 'Kayıt siz bakarken değişti. Tablodaki yeni haline bakıp yeniden deneyin.',
  time_zone_unknown: 'Projenin saat dilimi tanınmıyor; proje yöneticisine söyleyin.',
  person_changed:
    'Bu tarayıcıda başka biri oturum açmış olabilir. Hiçbir şey silinmedi. Bağlantınıza bakıp yeniden deneyin.',
  program_error: 'Programda bir hata oldu.',

  unknown: 'Silinip silinmediği bilinmiyor',
  unknown_text:
    '{name} için sunucudan cevap gelmedi. Yeniden deneyebilir ya da kapatıp tabloya bakabilirsiniz.',
  unknown_text_unnamed:
    'Sunucudan cevap gelmedi. Yeniden deneyebilir ya da kapatıp tabloya bakabilirsiniz.',
  still_there: '{name} henüz silinmedi',
  still_there_unnamed: 'Kayıt henüz silinmedi',
  still_there_text:
    'Sunucudan cevap gelmedi. Az önce bakıldığında kayıt duruyordu. Yeniden deneyebilir ya da kapatıp tabloya bakabilirsiniz.',
  again: 'Yeniden dene',
} as const

export type DeleteMessageKey = keyof typeof deleteTr

export const deleteEn: Readonly<Record<DeleteMessageKey, string>> = {
  ask: 'Delete {name}?',
  ask_unnamed: 'Delete the record?',
  yes: 'Delete the record',
  no: 'Cancel',
  deleting: 'Deleting',
  close: 'Close',

  used_of: '{n} records',
  used_rest:
    'have a value from this row ({types}). Deleting it does not change those values by itself; “Apply” over the table renews them by the rules that are left.',
  used_rest_untold:
    'have a value from this row. Deleting it does not change those values by itself; “Apply” over the table renews them by the rules that are left.',
  used_maybe:
    'Some records may have a value from this row. Deleting it does not change those values by itself.',
  whole:
    'The record is deleted with all it holds. If only one cell is wrong, do not delete it: go to the cell and type over it.',
  comes_back: 'If you delete it by mistake, “Undo” brings it back.',

  saving: 'What you typed last is being saved.',
  unsaved:
    'Something in this row is not saved. Press “not saved” under the table first, and settle it there.',

  changed: '{name} changed while you were looking.',
  changed_unnamed: 'This record changed while you were looking.',
  press_again: 'Press again if you want to delete it.',
  change: '{column}: {from} → {to}',
  empty: 'empty',
  more_changes: '{n} more columns changed.',
  unseen_change: 'Something changed that this table does not show.',

  not_deleted: '{name} was not deleted',
  not_deleted_unnamed: 'The record was not deleted',
  linked: 'Other records are linked to it.',
  linked_of: '{type}: {names}.',
  linked_more: '{names} and others',
  linked_unnamed: '{n} records',
  linked_maybe_more: 'There may be more records.',
  linked_hidden: 'A record you do not see is linked to it as well.',
  linked_hidden_only: 'A record you do not see is linked to it.',
  linked_settle: 'Delete those first, or link them to another record.',

  forbidden: 'You are not allowed to delete this record.',
  project_archived: 'The project is archived; nothing can be deleted any more.',
  setup_pending: 'The setup of the project is not finished; nothing can be deleted yet.',
  type_not_ready:
    'Something is wrong in the definition of this table; nothing can be deleted for now.',
  service_busy: 'The server is busy. Try again in a little while.',
  version_conflict:
    'The record changed while you were looking. Look at it in the table and try again.',
  time_zone_unknown: 'The time zone of the project is not known; tell the project manager.',
  person_changed:
    'Somebody else may have signed in with this browser. Nothing was deleted. Check your connection and try again.',
  program_error: 'Something went wrong in the program.',

  unknown: 'Nobody knows whether it was deleted',
  unknown_text:
    'The server did not answer about {name}. Try again, or close this and look at the table.',
  unknown_text_unnamed:
    'The server did not answer. Try again, or close this and look at the table.',
  still_there: '{name} is not deleted yet',
  still_there_unnamed: 'The record is not deleted yet',
  still_there_text:
    'The server did not answer. A moment ago the record was still there. Try again, or close this and look at the table.',
  again: 'Try again',
}

const MESSAGES: Readonly<Record<Locale, Readonly<Record<DeleteMessageKey, string>>>> = {
  tr: deleteTr,
  en: deleteEn,
}
export const deleteText = (
  locale: Locale,
  key: DeleteMessageKey,
  params: Readonly<Record<string, string>> = {},
): string =>
  MESSAGES[locale][key].replace(/\{(\w+)\}/g, (whole, name: string) => params[name] ?? whole)
