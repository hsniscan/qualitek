import type { Locale } from '../messages.ts'

// Texts of the window a record is added in (form/; decision 0023, section 3). Not part of messages.ts:
// they are read with the window, not with the first page. What is about one kind of record ("All", the
// headings, the sentence) comes from its definition.

export const formTr = {
  save: 'Kaydet',
  save_next: 'Kaydet ve yenisini ekle',
  saving: 'Kaydediliyor…',
  saved_next: 'Kaydedildi. Yenisini yazabilirsiniz.',
  cancel: 'Vazgeç',

  from: 'En az',
  to: 'en çok',
  unit_inch: 'inç',
  several: 'birden çok seçilebilir',
  none_chosen: 'Seçilmedi',
  not_here: 'Bu alan burada henüz doldurulamıyor.',
  needed: 'zorunlu',
  reads: '{record} şöyle okunur',
  reads_not: '{record} bu haliyle kaydedilemez',
  reads_waits: 'Cümle, yazılanlar düzelince burada görünür.',

  range_reversed: 'En az yazılan, en çok yazılandan büyük olamaz.',
  one_needed: 'En az bir değer yazın.',
  not_from_here: 'Bu kayıt bu pencereden kaydedilemiyor. Proje yöneticinize haber verin.',
  required: 'Bu alan boş bırakılamaz.',
  dash_is_not_empty: 'Boş bırakmak için çizgi yazmayın; kutuyu boşaltın.',
  other_unit: 'Bu alanın birimi: {unit}. Sayıyı bu birimle yazın.',
  no_unit: 'Bu alanda birim yok. Yalnız sayı yazın.',
  pattern: 'Bu, alanın istediği yazılışa uymuyor.',
  not_accepted: 'Bu değer kabul edilmedi.',
  link_not_found: 'Bu numarada kayıt yok ya da size açık değil. Düzeltin ya da boş bırakın.',
  several_found: 'Bu numaraya birden çok kayıt uyuyor. Boş bırakın, sonra tablodan seçin.',
  lookup_unread: 'Bu numara aranamadı. Yeniden deneyin ya da boş bırakın.',

  not_saved: 'Kaydedilemedi. Yazdıklarınız duruyor; yeniden deneyin.',
  outcome_unknown:
    'Sunucudan cevap alınamadı; kaydedilip kaydedilmediği bilinmiyor. Yeniden kaydedin: aynı kayıt ikinci kez açılmaz.',
  id_taken:
    'Önceki denemeniz kaydedilmiş. Sonra değiştirdikleriniz kaydedilmedi; pencereyi kapatıp tabloya bakın.',

  overlap: '{others} ile ortak kayıtlar olabilir.',
  overlap_highest:
    '{others} ile ortak kayıtlar olabilir. Böyle bir kayıtta her değerin yükseği geçer.',
  overlap_row: '{n} satır',
  overlap_rows: '{n} satır',

  empty: 'boş',
  change_title: '{name}: değiştir',
  change_before: 'Önce: {sentence}',
  change_now: 'Şimdi kayıtta: {sentence}',
  change_reading: 'Kayıt okunuyor…',
  change_unread: 'Kayıt okunamadı.',
  change_read_again: 'Yeniden dene',
  change_more: 'Bu kayıtta bu pencerede görünmeyen bilgi de var; değişmez.',
  change_saving: 'Son yazdığınız kaydediliyor.',
  change_unsaved:
    'Bu satırda kaydedilmemiş değer var. Önce tablonun altındaki “kaydedilmedi” yazısına basıp onu sonuçlandırın.',
  change_conflict: 'Siz yazarken bu kayıt değişti. Kontrol edip yeniden kaydedin.',
  change_conflict_many: 'Siz yazarken bu kayıtta {n} alan değişti. Kontrol edip yeniden kaydedin.',
  change_conflict_unseen:
    'Siz yazarken bu kayıt değişti; bu pencerede görünen bir fark yok. Kontrol edip yeniden kaydedin.',
  change_gone: 'Bu kayıt silinmiş ya da size artık açık değil.',
  change_forbidden: 'Bu kaydı değiştirme yetkiniz yok. Yazdıklarınız kaydedilmedi.',
  change_unknown:
    'Sunucudan cevap alınamadı; kaydedilip kaydedilmediği bilinmiyor. Yeniden kaydedin: aynı değişiklik ikinci kez yapılmaz.',
  change_other_person: 'Bu tarayıcıda başka biri oturum açmış olabilir. Hiçbir şey kaydedilmedi.',
  mark_new: 'değişti, önce {value} idi',
  mark_new_empty: 'değişti, önce boştu',
  option_renamed: 'Bu seçeneğin adı değişti: {was} → {name}',
  option_undone: 'Seçtiğiniz seçenek geri alındı.',
  mark_other: 'Şimdi kayıtta: {value}',
  mark_other_end: 'şimdi kayıtta {value}',

  waits: 'Onay bekliyor: {value}',
  waits_outrun: 'Değer değişti, onaylanamaz: {value}',
  told_title: '{name}: değişiklikleriniz',
  told_written: 'Kaydedildi:',
  told_asked: 'Onaya gönderildi, kayıtta henüz eski değer duruyor. Ana firma onaylayınca yazılır:',
  told_waited: 'Zaten onay bekliyordu, yeniden gönderilmedi:',
  told_close: 'Kapat',
  told_withdrawn: 'Öneriniz geri çekildi, kayıttaki değer kaldı:',
  waits_back: 'Kaydedince bu öneri geri çekilir',
  not_chosen: 'Listeden seçin: yazılan, tek bir kaydın tam adı değil.',
  text_left: 'Dosyadan kalan yazıda başka numaralar da var. Kaydedilirse o yazı silinir.',
  left_agree: 'Yazı silinsin',
  left_text: 'Dosyadan kalan yazı: {text}',
  place_renamed: 'Bu yerin adı değişti. Pencereyi kapatıp yeniden açın.',
  unnamed: 'Adı gösterilemeyen kayıt',
  names_search: 'Yazıp seçin',
  names_add: 'Eklemek için yazın',
  names_remove: '{name}: çıkar',
  names_wait: 'Önce bunun bağlı olduğu alanı seçin.',
  names_reading: 'Aranıyor…',
  names_unread: 'Liste okunamadı. Yeniden yazın.',
  names_none: 'Uyan kayıt yok.',
  names_more: 'Başkaları da var; daraltmak için yazın.',
  shared_title: 'Bütün taraflar görsün mü?',
  shared_text: 'Bu taraf yazılırsa kaydı projedeki bütün taraflar görecek.',

  lock_changed:
    'Bu form siz yazarken değişti. Yazdıklarınız yukarıda; pencereyi kapatıp yeniden açın.',
  lock_changed_empty: 'Bu form değişti. Pencereyi kapatıp yeniden açın.',
  lock_unknown:
    'Bu form siz yazarken değişti. Yazdıklarınızın kaydedilip kaydedilmediği bilinmiyor; pencereyi kapatıp tabloya bakın.',
  lock_closed: 'Bu form size artık açık değil.',
  lock_closed_unknown:
    'Bu form size artık açık değil. Yazdıklarınızın kaydedilip kaydedilmediği bilinmiyor.',
  lock_typed: 'Yazdıklarınız yukarıda; gerekiyorsa kopyalayıp pencereyi kapatın.',
  lock_empty: 'Pencereyi kapatabilirsiniz.',

  leave_title: 'Kaydetmeden kapatılsın mı?',
  leave_text: 'Yazdıklarınız kaydedilmedi. Kapatırsanız silinir.',
  leave: 'Kaydetmeden kapat',
  leave_unknown_title: 'Pencere kapatılsın mı?',
  leave_unknown_text:
    'Yazdıklarınızın kaydedilip kaydedilmediği bilinmiyor. Kapatırsanız, yeniden yazmadan önce tabloya bakın.',
  leave_unknown: 'Kapat',
  stay: 'Yazmaya dön',
} as const

export type FormMessageKey = keyof typeof formTr

export const formEn: Readonly<Record<FormMessageKey, string>> = {
  save: 'Save',
  save_next: 'Save and add another',
  saving: 'Saving…',
  saved_next: 'Saved. You can fill in another one.',
  cancel: 'Cancel',

  from: 'Min',
  to: 'max',
  unit_inch: 'inch',
  several: 'more than one can be chosen',
  none_chosen: 'None chosen',
  not_here: 'This field cannot be filled in here yet.',
  needed: 'required',
  reads: '{record} reads',
  reads_not: '{record} cannot be saved as it is',
  reads_waits: 'The sentence appears here once what is typed is corrected.',

  range_reversed: 'The minimum cannot be larger than the maximum.',
  one_needed: 'Fill in at least one value.',
  not_from_here: 'This record cannot be saved from this window. Tell your project administrator.',
  required: 'This field cannot be left empty.',
  dash_is_not_empty: 'Do not type a dash to leave it empty; clear the box.',
  other_unit: 'The unit of this field: {unit}. Type the number in this unit.',
  no_unit: 'This field has no unit. Type only the number.',
  pattern: 'This is not written the way the field wants it.',
  not_accepted: 'This value was not accepted.',
  link_not_found:
    'No record with this number, or it is not open to you. Correct it or leave it empty.',
  several_found: 'More than one record fits this number. Leave it empty and choose in the table.',
  lookup_unread: 'This number could not be looked up. Try again or leave it empty.',

  not_saved: 'It could not be saved. What you typed is still here; try again.',
  outcome_unknown:
    'There was no answer from the server; it is not known whether this was saved. Save again: the same record is not added twice.',
  id_taken:
    'Your earlier attempt was saved. What you changed after it was not; close the window and look at the table.',

  overlap: 'Some records may also fit {others}.',
  overlap_highest:
    'Some records may also fit {others}. On such a record the higher of each value counts.',
  overlap_row: '{n} row',
  overlap_rows: '{n} rows',

  empty: 'empty',
  change_title: '{name}: edit',
  change_before: 'Before: {sentence}',
  change_now: 'In the record now: {sentence}',
  change_reading: 'The record is being read…',
  change_unread: 'The record could not be read.',
  change_read_again: 'Try again',
  change_more: 'This record also has values this window does not show; they stay as they are.',
  change_saving: 'What you typed last is being saved.',
  change_unsaved:
    'A value in this row is not saved. Press “not saved” under the table and settle it first.',
  change_conflict: 'This record changed while you were typing. Check it and save again.',
  change_conflict_many:
    '{n} fields of this record changed while you were typing. Check them and save again.',
  change_conflict_unseen:
    'This record changed while you were typing; this window shows no difference. Check it and save again.',
  change_gone: 'This record was deleted or is no longer open to you.',
  change_forbidden: 'You are not allowed to change this record. What you typed was not saved.',
  change_unknown:
    'There was no answer from the server; it is not known whether this was saved. Save again: the same change is not made twice.',
  change_other_person: 'Somebody else may have signed in in this browser. Nothing was saved.',
  mark_new: 'changed, it was {value} before',
  mark_new_empty: 'changed, it was empty before',
  option_renamed: 'This option has a new name: {was} → {name}',
  option_undone: 'The option you chose was taken back.',
  mark_other: 'In the record now: {value}',
  mark_other_end: 'in the record now {value}',

  waits: 'Waiting for approval: {value}',
  waits_outrun: 'The value has changed, this cannot be approved: {value}',
  told_title: '{name}: your changes',
  told_written: 'Saved:',
  told_asked:
    'Sent for approval; the old value still stands in the record. Written once the main contractor approves:',
  told_waited: 'Waiting for approval already, not sent again:',
  told_close: 'Close',
  told_withdrawn: 'Your proposal was taken back, the value in the record stays:',
  waits_back: 'Saving takes this proposal back',
  not_chosen: 'Choose from the list: what is typed is not the whole name of one record.',
  text_left: 'The text left by the file names other numbers too. Saving removes that text.',
  left_agree: 'Remove the text',
  left_text: 'Text left by the file: {text}',
  place_renamed: 'This place has another name now. Close the window and open it again.',
  unnamed: 'A record without a name to show',
  names_search: 'Type and choose',
  names_add: 'Type to add',
  names_remove: '{name}: remove',
  names_wait: 'Choose the field this one belongs to first.',
  names_reading: 'Searching…',
  names_unread: 'The list could not be read. Type again.',
  names_none: 'Nothing fits.',
  names_more: 'There are more; type to narrow them.',
  shared_title: 'Let every party see it?',
  shared_text: 'With this party every party of the project will see the record.',

  lock_changed:
    'This form changed while you were typing. What you typed is above; close the window and open it again.',
  lock_changed_empty: 'This form has changed. Close the window and open it again.',
  lock_unknown:
    'This form changed while you were typing. It is not known whether what you typed was saved; close the window and look at the table.',
  lock_closed: 'This form is no longer open to you.',
  lock_closed_unknown:
    'This form is no longer open to you. It is not known whether what you typed was saved.',
  lock_typed: 'What you typed is above; copy it if you need it, and close the window.',
  lock_empty: 'You can close the window.',

  leave_title: 'Close without saving?',
  leave_text: 'What you typed is not saved. It is lost if you close.',
  leave: 'Close without saving',
  leave_unknown_title: 'Close the window?',
  leave_unknown_text:
    'It is not known whether what you typed was saved. If you close, look at the table before you type it again.',
  leave_unknown: 'Close',
  stay: 'Keep writing',
}

export const formMessages: Readonly<Record<Locale, Readonly<Record<FormMessageKey, string>>>> = {
  tr: formTr,
  en: formEn,
}

export const formText = (
  locale: Locale,
  key: FormMessageKey,
  params: Readonly<Record<string, string>> = {},
): string =>
  formMessages[locale][key].replace(/\{(\w+)\}/g, (all, name: string) => params[name] ?? all)
