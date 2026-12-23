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
  reads: '{record} şöyle okunur',
  reads_waits: 'Cümle, yazılanlar düzelince burada görünür.',

  range_reversed: 'En az yazılan, en çok yazılandan büyük olamaz.',
  one_needed: 'En az bir değer yazın.',
  required: 'Bu alan boş bırakılamaz.',
  wrong_type: 'Bu bir sayı değil.',
  too_small: 'Sayı en az {min} olmalı.',
  too_large: 'Sayı en çok {max} olmalı.',
  too_many_decimals: 'Virgülden sonra en çok {decimals} basamak yazılabilir.',
  too_long: 'Metin çok uzun.',
  invisible_character: 'Metinde görünmeyen bir karakter var. Yapıştırmak yerine elle yazın.',
  not_accepted: 'Bu değer kabul edilmedi.',

  not_saved: 'Kaydedilemedi. Yazdıklarınız duruyor; yeniden deneyin.',
  id_taken:
    'Önceki denemeniz kaydedilmiş. Sonra değiştirdikleriniz kaydedilmedi; pencereyi kapatıp tabloya bakın.',

  leave_title: 'Kaydetmeden kapatılsın mı?',
  leave_text: 'Yazdıklarınız kaydedilmedi. Kapatırsanız silinir.',
  leave: 'Kaydetmeden kapat',
  stay: 'Yazmaya dön',
} as const

export type FormMessageKey = keyof typeof formTr

export const formEn: Readonly<Record<FormMessageKey, string>> = {
  save: 'Save',
  save_next: 'Save and add another',
  saving: 'Saving…',
  saved_next: 'Saved. You can fill in another one.',
  cancel: 'Cancel',

  from: 'At least',
  to: 'at most',
  unit_inch: 'inch',
  several: 'more than one can be chosen',
  none_chosen: 'None chosen',
  not_here: 'This field cannot be filled in here yet.',
  reads: '{record} reads',
  reads_waits: 'The sentence appears here once what is typed is corrected.',

  range_reversed: 'The least cannot be larger than the most.',
  one_needed: 'Fill in at least one value.',
  required: 'This field cannot be left empty.',
  wrong_type: 'This is not a number.',
  too_small: 'The number must be at least {min}.',
  too_large: 'The number must be at most {max}.',
  too_many_decimals: 'At most {decimals} digits can stand after the decimal point.',
  too_long: 'The text is too long.',
  invisible_character:
    'The text has a character that cannot be seen. Type it instead of pasting it.',
  not_accepted: 'This value was not accepted.',

  not_saved: 'It could not be saved. What you typed is still here; try again.',
  id_taken:
    'Your earlier attempt was saved. What you changed after it was not; close the window and look at the table.',

  leave_title: 'Close without saving?',
  leave_text: 'What you typed is not saved. It is lost if you close.',
  leave: 'Close without saving',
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
