import type { Locale } from '../messages.ts'
import { columnEn, columnTr } from './messages-columns.ts'
import { kindEn, kindTr } from './messages-kinds.ts'
import { layoutEn, layoutTr } from './messages-layout.ts'
import { optionEn, optionTr } from './messages-options.ts'
import { placeEn, placeTr } from './messages-places.ts'
import { removalEn, removalTr } from './messages-removal.ts'

// Texts of "Tabloyu düzenle" (table-design/; decision 0031). They come with its panel, not with the first page. The
// names of tables, columns and roles come from the definition.

export const designTr = {
  ...columnTr,
  ...removalTr,
  ...layoutTr,
  ...kindTr,
  ...optionTr,
  ...placeTr,
  title: 'Tabloyu düzenle',
  add_title: 'Sütun ekle',
  effect_title: 'Kaydetmeden önce',
  close: 'Tabloya dön',
  for_all: 'Projedeki herkes için',
  for_all_text: 'Buradaki değişiklik herkesin tablosunu değiştirir.',

  reading: 'Tablo okunuyor…',
  unread: 'Tablonun sütunları okunamadı.',
  read_again: 'Yeniden dene',
  outdated:
    'Bu proje hazır paketin eski sürümüyle kurulmuş, bu yüzden tabloları düzenlenemiyor. Tabloları düzenlemek için yeni bir proje açın.',
  add: 'Sütun ekle',
  columns: 'Tablodaki sütunlar',

  added: '{name} eklendi.',
  added_text: 'Görme izni olan herkesin tablosunda duruyor.',
  undone: '{name} geri alındı.',
  undone_text: 'Sütun herkesin tablosundan kalktı.',
  last: 'Son değişiklik: {name} eklendi.',
  arranged: 'Ortak düzen değişti.',
  arrange_undone: 'Ortak düzen eski haline döndü.',
  undo: 'Geri al',
  undoing: 'Geri alınıyor…',
  used: 'Bu sütuna bilgi yazılmış, bu yüzden geri alınamaz.',

  name: 'Sütunun adı',
  name_hint: 'Tablonun başlığında ve süzgeçte bu ad yazar.',
  type: 'Ne yazılacak',
  type_hint: 'Sonradan değiştirilemez.',
  type_text: 'Metin',
  type_text_hint: 'numara, not',
  type_number: 'Sayı',
  type_number_hint: 'birimiyle',
  type_date: 'Tarih',
  type_boolean: 'Evet / hayır',
  type_choice: 'Seçenek listesi',
  type_user: 'Kişi',
  type_party: 'Firma',
  type_link: 'Başka tablodan seçilir',
  type_file: 'Dosya',
  type_computed: 'Program hesaplar',
  type_sequence: 'Program numara verir',
  type_with_unit: '{type}, {unit}',
  columns_in: '{n} sütun',
  just_added: '{type}, yeni eklendi',
  unit: 'Birim',
  unit_none: 'Yok',
  decimals: 'Virgülden sonra',
  decimals_0: 'Yok, tam sayı',
  decimals_1: 'En çok 1 basamak',
  decimals_2: 'En çok 2 basamak',
  decimals_3: 'En çok 3 basamak',
  happened: 'Yapılmış bir işin tarihi',
  happened_hint: 'Bugünden sonraki bir gün yazılırsa program uyarır.',
  place: 'Tablodaki yeri',
  beside: '{name} sütununun sağında',
  beside_group: '{name} grubunun sağında',
  cancel: 'Vazgeç',
  next: 'Devam',
  asking: 'Özet hazırlanıyor…',

  whole_number: 'Tam sayı',
  effect_what: '{type}. {table} tablosunda, {place} durur.',
  effect_empty: 'Bütün kayıtlarda boş başlar; girilmiş hiçbir bilgi değişmez.',
  not_in_form: 'Kayıt ekleme penceresinde çıkmaz; tabloda, kendi hücresine yazılır.',
  hidden: 'Siz açmadıkça görmez',
  hidden_text: 'Dış firmaların rolleri. Sonradan “Roller” sayfasından açabilirsiniz.',
  rule_table: 'Bu tabloda kurallar durur. Yeni sütun kuralın hesabına girmez, yalnız bilgidir.',
  undo_until: 'Sütun boşken geri alınabilir. İçine bir kez bilgi yazılınca geri alınamaz.',
  ends_install:
    'Bu, projede yapılan ilk değişiklik. Kaydedince paket kurulumu artık geri alınamaz.',
  back: 'Geri dön',
  agree: 'Herkes için ekle',
  adding: 'Ekleniyor…',

  name_empty: 'Sütunun adını yazın.',
  name_long: 'Ad en çok 60 harf olabilir.',
  name_unseen: 'Adın içinde görünmeyen bir harf var. Adı silip elle yazın.',
  name_taken: 'Bu kayıtlarda aynı adlı bir sütun var. Başka bir ad verin.',
  type_none: 'Bu sütuna ne yazılacağını seçin.',

  again:
    'Siz bakarken projede başka bir değişiklik kaydedildi. Özet yenilendi; yeniden okuyup onaylayın.',
  moved: 'Seçtiğiniz yerdeki sütun artık tabloda yok. Yazdıklarınız duruyor; yerini yeniden seçin.',
  waiting: 'Şu anda başka bir değişiklik kaydediliyor; bitmesi bekleniyor…',
  busy: 'Şu anda başka bir değişiklik kaydediliyor. Sizinki kaydedilmedi; biraz sonra yeniden deneyin.',
  keeps_changing:
    'Projede arka arkaya değişiklik kaydediliyor. Yazdıklarınız duruyor; biraz sonra yeniden deneyin.',
  not_latest:
    'Geri alınmadı: siz bakarken projede başka bir değişiklik yapılmış. Yalnız en son değişiklik geri alınabilir.',
  archived: 'Bu proje arşivlendi. Arşivdeki projenin tabloları değiştirilemez.',
  add_unknown:
    'Sunucudan cevap alınamadı; sütunun eklenip eklenmediği bilinmiyor. Yeniden basın: aynı sütun ikinci kez eklenmez.',
  undo_unknown:
    'Sunucudan cevap alınamadı; değişikliğin geri alınıp alınmadığı bilinmiyor. Yeniden basabilirsiniz.',
  add_again: 'Yeniden dene',

  locked: 'Bu tabloyu artık düzenleyemezsiniz. Sütun eklenmedi.',
  locked_plain: 'Bu tabloyu artık düzenleyemezsiniz.',
  locked_unknown:
    'Bu tabloyu artık düzenleyemezsiniz. Son yaptığınızın kaydedilip kaydedilmediği bilinmiyor.',
  locked_typed: 'Yazdığınız: {name}',
  close_plain: 'Kapat',

  leave_title: 'Sütun eklenmedi',
  leave_text: 'Yazdıklarınız silinsin mi?',
  leave: 'Sil ve çık',
  leave_unknown_title: 'Pencere kapatılsın mı?',
  leave_unknown_add: 'Sütunun eklenip eklenmediği bilinmiyor. Kapatırsanız tabloya bakın.',
  leave_unknown_undo: 'Değişikliğin geri alınıp alınmadığı bilinmiyor. Kapatırsanız tabloya bakın.',
  leave_unknown: 'Kapat',
  stay: 'Burada kal',
} as const

export type DesignMessageKey = keyof typeof designTr

export const designEn: Readonly<Record<DesignMessageKey, string>> = {
  ...columnEn,
  ...removalEn,
  ...layoutEn,
  ...kindEn,
  ...optionEn,
  ...placeEn,
  title: 'Edit the table',
  add_title: 'Add a column',
  effect_title: 'Before you save',
  close: 'Back to the table',
  for_all: 'For everybody in the project',
  for_all_text: 'What you change here changes the table of everybody.',

  reading: 'Reading the table…',
  unread: 'The columns of the table could not be read.',
  read_again: 'Try again',
  outdated:
    'This project was set up with an old version of the ready package, so its tables cannot be edited. To edit tables, open a new project.',
  add: 'Add a column',
  columns: 'Columns of the table',

  added: '{name} was added.',
  added_text: 'It is in the table of everybody who may see it.',
  undone: '{name} was undone.',
  undone_text: 'The column is gone from the table of everybody.',
  last: 'Last change: {name} was added.',
  arranged: 'The arrangement for everybody was changed.',
  arrange_undone: 'The arrangement for everybody is the one of before again.',
  undo: 'Undo',
  undoing: 'Undoing…',
  used: 'Something was written into this column, so it cannot be undone.',

  name: 'Name of the column',
  name_hint: 'It stands at the top of the table and in the filter.',
  type: 'What will be written in it',
  type_hint: 'It cannot be changed later.',
  type_text: 'Text',
  type_text_hint: 'a number, a note',
  type_number: 'Number',
  type_number_hint: 'with its unit',
  type_date: 'Date',
  type_boolean: 'Yes / no',
  type_choice: 'List of options',
  type_user: 'Person',
  type_party: 'Company',
  type_link: 'Chosen from another table',
  type_file: 'File',
  type_computed: 'Worked out by the program',
  type_sequence: 'Numbered by the program',
  type_with_unit: '{type}, {unit}',
  columns_in: '{n} columns',
  just_added: '{type}, just added',
  unit: 'Unit',
  unit_none: 'None',
  decimals: 'After the decimal point',
  decimals_0: 'None, a whole number',
  decimals_1: 'At most 1 digit',
  decimals_2: 'At most 2 digits',
  decimals_3: 'At most 3 digits',
  happened: 'The day something was done',
  happened_hint: 'The program warns when a day after today is written.',
  place: 'Where it stands in the table',
  beside: 'To the right of {name}',
  beside_group: 'To the right of the group {name}',
  cancel: 'Cancel',
  next: 'Continue',
  asking: 'Preparing the summary…',

  whole_number: 'Whole number',
  effect_what: '{type}. In {table}, {place}.',
  effect_empty: 'It starts empty in every record; nothing that was entered changes.',
  not_in_form:
    'It is not in the window a record is added in; it is filled in in the table, in its own cell.',
  hidden: 'Do not see it unless you open it',
  hidden_text: 'The roles of other companies. You can open it to them later on the “Roles” page.',
  rule_table:
    'The rows of this table are rules. They do not look at the new column; it is only a note.',
  undo_until:
    'The column can be undone while it is empty. Once something was written into it, it cannot.',
  ends_install:
    'This is the first change made in the project. Once saved, the installation of the packages can no longer be undone.',
  back: 'Go back',
  agree: 'Add for everybody',
  adding: 'Adding…',

  name_empty: 'Type the name of the column.',
  name_long: 'A name can have at most 60 letters.',
  name_unseen: 'There is a letter in the name that cannot be seen. Delete the name and type it.',
  name_taken: 'These records already have a column of that name. Choose another name.',
  type_none: 'Choose what will be written in this column.',

  again:
    'Something else was changed in the project while you were looking. The summary is new; read it and agree again.',
  moved:
    'The column you chose to put it beside is not in the table any more. What you typed is still here; choose the place again.',
  waiting: 'Another change is being saved right now; waiting for it…',
  busy: 'Another change is being saved right now. Yours was not saved; try again in a moment.',
  keeps_changing:
    'Changes are being saved in the project one after another. What you typed is still here; try again in a moment.',
  not_latest:
    'Nothing was undone: something else was changed in the project while you were looking. Only the last change can be undone.',
  archived: 'This project was archived. The tables of an archived project cannot be changed.',
  add_unknown:
    'The server did not answer; it is not known whether the column was added. Press again: the same column is not added twice.',
  undo_unknown:
    'The server did not answer; it is not known whether the change was undone. You can press again.',
  add_again: 'Try again',

  locked: 'You can no longer edit this table. The column was not added.',
  locked_plain: 'You can no longer edit this table.',
  locked_unknown:
    'You can no longer edit this table. It is not known whether what you did last was saved.',
  locked_typed: 'What you typed: {name}',
  close_plain: 'Close',

  leave_title: 'The column was not added',
  leave_text: 'Discard what you typed?',
  leave: 'Discard and leave',
  leave_unknown_title: 'Close the window?',
  leave_unknown_add:
    'It is not known whether the column was added. If you close, look at the table.',
  leave_unknown_undo:
    'It is not known whether the change was undone. If you close, look at the table.',
  leave_unknown: 'Close',
  stay: 'Stay here',
}

const MESSAGES: Readonly<Record<Locale, Readonly<Record<DesignMessageKey, string>>>> = {
  tr: designTr,
  en: designEn,
}

export type SayDesign = (key: DesignMessageKey, params?: Readonly<Record<string, string>>) => string
export const sayDesign =
  (locale: Locale): SayDesign =>
  (key, params = {}) =>
    MESSAGES[locale][key].replace(/\{(\w+)\}/g, (whole, name: string) => params[name] ?? whole)
