import type { Locale } from '../../messages.ts'

// What is said when a cell could not be written (decision 0024, section 4). Not part of messages.ts:
// these are read with the table, not with the first page. {target} and {ground} are names of columns: they stay
// as the definition has them, and no ending is put on them.

export const writeTr = {
  required: 'Bu hücre boş bırakılamaz.',
  dash_is_not_empty: 'Boşaltmak için hücredeyken Delete tuşuna basın.',

  wrong_type_number: 'Bu bir sayı değil.',
  wrong_type_boolean: 'Evet ya da Hayır yazın.',
  wrong_type_range: 'İki sayı yazın.',
  wrong_type_other: 'Bu, sütunun türüne uymuyor.',
  ambiguous_number: 'Bu iki ayrı sayı olarak okunabilir. Binleri ayırmadan yazın.',
  too_small: 'Sayı en az {min} olmalı.',
  too_small_plain: 'Sayı çok küçük ya da aralık ters yazılmış.',
  too_large: 'Sayı en çok {max} olmalı.',
  too_large_plain: 'Sayı çok büyük.',
  too_many_decimals: 'Virgülden sonra en çok {decimals} basamak yazılabilir.',
  too_many_decimals_plain: 'Virgülden sonra çok fazla basamak var.',
  no_decimals: 'Tam sayı yazın.',
  other_unit: 'Bu sütunun birimi: {unit}. Sayıyı bu birimle yazın.',
  no_unit: 'Bu sütunda birim yok. Yalnız sayı yazın.',
  improper_fraction:
    'Kesrin üstteki sayısı alttakinden küçük olmalı. Tam sayıyı ayrı yazın, arada boşluk bırakın.',
  fraction_does_not_fit:
    'Bu kesir virgülden sonra {decimals} basamağa tam sığmıyor. Yuvarlanmış halini ondalık yazın.',
  fraction_does_not_end:
    'Bu kesir ondalık sayıya tam çevrilemiyor. Yuvarlanmış halini ondalık yazın.',
  invalid_date: 'Böyle bir tarih yok.',

  too_long: 'Metin çok uzun. En çok {max} karakter yazılabilir.',
  too_long_plain: 'Metin çok uzun.',
  invisible_character: 'Metinde görünmeyen bir karakter var. Yapıştırmak yerine elle yazın.',
  pattern: 'Bu, sütunun istediği yazılışa uymuyor. Sütundaki öteki değerler gibi yazın.',
  key_empty: 'Numarayı oluşturan alanların hepsi boş olamaz.',
  key_too_long: 'Numara çok uzun oluyor.',

  unknown_option: 'Listede böyle bir seçenek yok. Listeden seçin.',
  inactive_option: 'Bu seçenek artık kullanılmıyor.',
  ambiguous_option: 'Birden çok seçenek uyuyor. Listeden seçin.',
  duplicate: 'Aynı şey iki kez yazılmış.',
  too_many: 'Bu hücreye bu kadar çok değer yazılamaz.',

  link_not_found: '{target}: bu numarada kayıt yok ya da size açık değil.',
  several_found: '{target}: yazdığınıza birden çok kayıt uyuyor. Listeden seçin.',
  elsewhere: 'Bu numara başka bir kaydın altında; satırdaki {ground} ile uyuşmuyor.',
  ground_left:
    'Bu numara, vazgeçtiğiniz {ground} için yazılmıştı; bu yüzden aranmadı. Satırdaki için aramak isterseniz yeniden deneyin.',
  lookup_closed:
    'Aranamadı: bu kayıtlar şu an size açık değil. Yetkiniz geri gelince yeniden deneyin.',
  shares_with_all: 'Bu taraf yazılırsa kaydı projedeki bütün taraflar görecek.',
  link_mismatch: 'Bu kayıt, bağlı olduğu öteki kayıtlarla uyuşmuyor.',
  link_malformed: 'Bu değer yazılamadı. Listeden seçerek yeniden deneyin.',
  slot_out_of_range: 'Bu hücre artık yok. Tabloyu yenileyin.',
  text_left:
    'Bu hücredeki kırmızı metinde birden çok numara var. Seçtiğiniz yazılırsa ötekiler hücreden silinirdi; bu yüzden yazılmadı.',
  party_unknown: 'Projede böyle bir taraf yok.',
  party_not_allowed: 'Bu tarafı seçemezsiniz.',
  user_unknown: 'Projede böyle bir kişi yok ya da buraya yazılamaz.',

  field_read_only: 'Bu hücreye yazamazsınız.',
  unknown_field: 'Bu sütun artık yok ya da size açık değil.',
  not_supported: 'Bu hücreye henüz yazılamıyor.',
  closed_to_you: 'Bu kaydı açamazsınız: görmediğiniz bir alan da doldurulmalı.',
  key_taken: 'Bu numara kullanılıyor.',
  too_many_dependents:
    'Bu numara çok sayıda kayıtta geçiyor; buradan değiştirilemez. Proje yöneticinize haber verin.',

  place_renamed: 'Bu yerin adı değişti.',
  came_back:
    "Bu değer önceki satırdan geri geldi. Doğruysa bu satırda Enter'a basın; satır o zaman kaydolur.",
  left_open: 'Bu hücreyi doldururken yarıda kaldınız. Yazdığınız metin duruyor ama kaydedilmedi.',
  record_gone: 'Bu kayıt silinmiş ya da size kapanmış.',
  forbidden: 'Bu işlem için yetkiniz yok.',
  version_conflict: 'Siz yazarken bir başkası burayı değiştirdi.',
  person_changed: 'Bu sekme kapanan bir oturuma ait. Kaydetmek için yeniden giriş yapın.',
  signed_out: 'Oturumunuz kapandı. Giriş yapınca kaydedilir.',
  offline: 'Bağlantı yok. Gelince kendiliğinden kaydedilir.',
  service_busy: 'Sunucu şu an yoğun. Birazdan kendiliğinden kaydedilir.',
  server_error: 'Sunucuda bir hata oldu. Yeniden deneyin.',
  program_error: 'Programda bir hata oldu; bu değer kaydedilemedi.',
  project_archived: 'Proje arşivlenmiş; artık yazılamaz.',
  setup_pending: 'Projenin kurulumu bitmemiş; henüz yazılamaz.',
  type_not_ready: 'Bu tablonun tanımında bir sorun var; şimdilik yazılamaz.',

  example: 'Örnek: {example}',
  or: '{one} ya da {other}',
} as const

export type WriteMessageKey = keyof typeof writeTr

export const writeEn: Readonly<Record<WriteMessageKey, string>> = {
  required: 'This cell cannot be left empty.',
  dash_is_not_empty: 'To empty the cell, press Delete while you are on it.',

  wrong_type_number: 'This is not a number.',
  wrong_type_boolean: 'Type Yes or No.',
  wrong_type_range: 'Type two numbers.',
  wrong_type_other: 'This does not fit the kind of the column.',
  ambiguous_number:
    'This can be read as two different numbers. Type it without separating the thousands.',
  too_small: 'The number must be at least {min}.',
  too_small_plain: 'The number is too small, or the range is the wrong way round.',
  too_large: 'The number must be at most {max}.',
  too_large_plain: 'The number is too large.',
  too_many_decimals: 'At most {decimals} digits can stand after the decimal point.',
  too_many_decimals_plain: 'There are too many digits after the decimal point.',
  no_decimals: 'Type a whole number.',
  other_unit: 'The unit of this column: {unit}. Type the number in this unit.',
  no_unit: 'This column has no unit. Type only the number.',
  improper_fraction:
    'The top of a fraction must be smaller than its bottom. Type the whole number first, then a space.',
  fraction_does_not_fit:
    'This fraction does not fit exactly in {decimals} digits after the decimal point. Type it rounded, as a decimal.',
  fraction_does_not_end:
    'This fraction cannot be written exactly as a decimal. Type it rounded, as a decimal.',
  invalid_date: 'There is no such date.',

  too_long: 'The text is too long. At most {max} characters fit.',
  too_long_plain: 'The text is too long.',
  invisible_character:
    'The text has a character that cannot be seen. Type it instead of pasting it.',
  pattern:
    'This is not written the way the column wants it. Type it like the other values of the column.',
  key_empty: 'The fields that make up the number cannot all be empty.',
  key_too_long: 'The number would be too long.',

  unknown_option: 'There is no such option in the list. Choose from the list.',
  inactive_option: 'This option is no longer used.',
  ambiguous_option: 'More than one option fits. Choose from the list.',
  duplicate: 'The same thing is written twice.',
  too_many: 'So many values do not fit in this cell.',

  link_not_found: '{target}: no record with this number, or it is not open to you.',
  several_found: '{target}: more than one record fits what you typed. Choose from the list.',
  elsewhere: 'This number belongs to another record; it does not fit the {ground} of the row.',
  ground_left:
    'This number was typed for a {ground} you have discarded, so it was not looked up. Try again to look it up for the one in the row.',
  lookup_closed:
    'Not looked up: these records are not open to you now. Try again once you have the right.',
  shares_with_all: 'With this party every party of the project will see the record.',
  link_mismatch: 'This record does not fit the others it is linked with.',
  link_malformed: 'This value could not be written. Try again by choosing from the list.',
  slot_out_of_range: 'This cell is no longer there. Refresh the table.',
  text_left:
    'The red text in this cell has more than one number. Writing your choice would remove the others, so it was not written.',
  party_unknown: 'There is no such party in the project.',
  party_not_allowed: 'You cannot choose this party.',
  user_unknown: 'There is no such person in the project, or they cannot be entered here.',

  field_read_only: 'You cannot write in this cell.',
  unknown_field: 'This column is no longer there, or it is not open to you.',
  not_supported: 'This cell cannot be written yet.',
  closed_to_you: 'You cannot open this record: a field you do not see has to be filled in too.',
  key_taken: 'This number is in use.',
  too_many_dependents:
    'This number stands in very many records; it cannot be changed here. Tell your project manager.',

  place_renamed: 'This place has another name now.',
  came_back:
    'This value has come back from the row before. If it is right, press Enter in this row; the row is saved then.',
  left_open: 'You had not finished typing in this cell. Your text is kept but is not saved.',
  record_gone: 'This record was deleted or is no longer open to you.',
  forbidden: 'You are not allowed to do this.',
  version_conflict: 'Someone else changed this while you were typing.',
  person_changed: 'This tab belongs to a session that was closed. Sign in again to save.',
  signed_out: 'You were signed out. It is saved once you sign in.',
  offline: 'No connection. It is saved by itself once there is one.',
  service_busy: 'The server is busy. It is saved by itself in a moment.',
  server_error: 'Something went wrong on the server. Try again.',
  program_error: 'Something went wrong in the program; this value could not be saved.',
  project_archived: 'The project is archived; nothing can be written any more.',
  setup_pending: 'The setup of the project is not finished; nothing can be written yet.',
  type_not_ready:
    'Something is wrong in the definition of this table; it cannot be written for now.',

  example: 'Example: {example}',
  or: '{one} or {other}',
}

export const writeMessages: Readonly<Record<Locale, Readonly<Record<WriteMessageKey, string>>>> = {
  tr: writeTr,
  en: writeEn,
}
