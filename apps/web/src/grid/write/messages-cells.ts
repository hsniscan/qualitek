import type { Locale } from '../../messages.ts'

// What stands around the cells while somebody writes in a table (decision 0024, sections 1, 4 and 6). Not
// part of messages.ts, as messages-write.ts: read with the table, not with the first page.

export const cellsTr = {
  saving: '{n} hücre kaydediliyor',
  saved: 'Kaydedildi {time}',
  offline: 'Bağlantı yok: {n} hücre bekliyor, gelince kendiliğinden kaydedilir',
  not_saved: '{n} hücre kaydedilmedi',
  rows_not_saved: '{rows} satır kaydedilmedi',
  rows_and_cells_not_saved: '{rows} satır ve {n} hücre kaydedilmedi',
  said_not_saved: 'Kaydedilmedi. {column}: {reason}',
  said_not_saved_only: 'Kaydedilmedi. {reason}',

  not_yet: 'Bu hücreye buradan henüz yazılamıyor.',
  one_cell: 'Buraya tek hücre yapıştırılabilir. Kopyaladığınızda birden çok hücre ya da satır var.',
  gone: 'Bu kayıt artık size açık değil.',
  ahead: 'Bu tarih bugünden sonra. Yanlış yazdıysanız düzeltin.',
  party_missing: 'Kaydedildi, ama kaydın firması boş kaldı.',
  file_missing: 'Kaydedildi, ama kaydın dosyası eksik.',
  news: 'Siz yazarken bir başkası değiştirdi: {changes}',
  news_one: '{column} {value}',
  ok: 'Tamam',

  stands: 'Eski değer duruyor: {value}. Esc ona döner.',
  stands_empty: 'Hücre boş duruyor. Esc yazdığınızı siler.',
  stands_touch: 'Eski değer duruyor: {value}. Ona dönmek için hücreyi açıp “Vazgeç” deyin.',
  stands_empty_touch: 'Hücre boş duruyor. Yazdığınızı silmek için hücreyi açıp “Vazgeç” deyin.',
  stands_sheet: 'Eski değer duruyor: {value}. “Vazgeç” ona döner.',
  stands_empty_sheet: 'Hücre boş duruyor. “Vazgeç” yazdığınızı siler.',
  decide: 'Karar vermek için tablonun altında “{button}” yazan düğmeye basın.',

  held_up: '{n} hücre, bağlı olduğu hücre düzeltilince kaydedilecek',
  waits_for: '{ground} belli olunca aranacak.',
  in_record: 'Bu hücre kaydın kendi sayfasından değiştirilir; o sayfa henüz yok.',
  chosen_unnamed: 'Listeden seçtiğiniz kayıt',
  mismatch_named: '{other}: {value}, yazdığınız {ground} altında değil. {other} boşaltılsın mı?',
  mismatch_unnamed: '{other}, yazdığınız {ground} ile uyuşmuyor. {other} boşaltılsın mı?',
  empty_it: 'Boşalt',
  share_it: 'Bütün taraflar görsün',

  options: '{column}: seçenekler',
  no_option: 'Bu yazıyla eşleşen seçenek yok.',
  how_one: 'Ok tuşlarıyla seçin, Enter ile yazın.',
  how_many: 'Ok tuşlarıyla gidin, boşluk tuşuyla işaretleyin, Enter ile yazın.',
  how_number: 'Numarayı yazıp Enter’a basın. Listeden seçmek için ↓ ya da tıklayın.',
  how_numbers:
    'Numaraları aralarına ; koyarak yazıp Enter’a basın. Listeden eklemek için ↓ ve boşluk tuşu ya da tıklayın.',
  how_name: 'Adı yazıp Enter’a basın. Listeden seçmek için ↓ ya da tıklayın.',
  how_one_touch: 'Yazın ya da listeden dokunun.',
  how_many_touch: 'Yazın ya da listeden dokunarak işaretleyin.',
  how_number_touch: 'Numaranın tamamını yazın ya da listeden dokunun.',
  how_numbers_touch: 'Numaraları aralarına ; koyarak yazın ya da listeden dokunun.',
  how_name_touch: 'Adın tamamını yazın ya da listeden dokunun.',
  list_reading: 'Liste okunuyor…',
  list_unread: 'Liste okunamadı. Yazarak sürdürebilirsiniz.',
  list_empty: 'Bu yazıyla eşleşen kayıt yok.',
  list_more: 'Listede yer almayanlar var: biraz daha yazın.',
  shares_note: 'bütün taraflar görür',

  save: 'Kaydet',
  before: 'Önceki hücre',
  next: 'Sonraki hücre',

  go: 'Hücreye git',
  drop: 'Vazgeç',
  retry: 'Yeniden dene',
  copy: 'Metni kopyala',
  copied: 'Kopyalandı',
  close: 'Listeyi kapat',
  empty: 'boş',
  theirs_now: 'Siz yazarken bir başkası burayı {value} yaptı.',
  theirs_empty: 'Siz yazarken bir başkası burayı boşalttı.',
  theirs_unknown:
    'Siz yazarken bir başkası burayı değiştirdi. Şimdiki değer burada gösterilemiyor.',
  beside: 'Siz yazarken bir başkası bu satırda, yazdığınızla ilgili bir bilgiyi değiştirdi.',
  again: 'Bu satır siz yazarken art arda değişti.',
  keep_theirs: '{value} kalsın',
  keep_empty: 'Boş kalsın',
  keep_as_is: 'Olduğu gibi kalsın',
  write_mine: '{value} yazılsın',
  write_empty: 'Boşaltılsın',
  record_unnamed: 'Bu listede görünmeyen kayıt',
  column_unnamed: 'Başka bir tablonun sütunu',

  left_over: 'Dünden kalan {n} hücre var. Kaydedilsin mi?',
  save_them: 'Kaydedilsin',
  leave_them: 'Bırakılsın',
  halted_waits: '{reason} {n} hücre bekliyor.',
  other_session: 'Bu sekme kapanan bir oturuma ait.',
  other_session_waits: 'Bu sekme kapanan bir oturuma ait. Kaydedilmemiş {n} hücre var.',
  sign_in_again: 'Yeniden giriş yap',
  leave_unsaved: 'Kaydedilmeyenleri bırak',
  unreadable: 'Programın önceki sürümünden kalan {n} değer okunamadı ve kaydedilemedi.',

  leaving_title: '{n} hücre kaydedilmedi',
  leaving_text: 'Tablodan ayrılırsanız bu hücrelere yazdıklarınız silinir.',
  stay: 'Kal',
  leave: 'Bırak',
  signing_out_title: '{n} hücre henüz kaydedilmedi',
  signing_out_text: 'Çıkarsanız kaydedilmeyen yazılar bu bilgisayardan silinir.',
  signing_out_elsewhere: 'Başka sekmede: {n} hücre.',
  wait: 'Bekle',
  leave_and_go: 'Bırak ve çık',

  new_rows: 'Yeni satırlar',
  new_rows_how:
    'Satırdan çıkınca kaydolur. Eğik yazılanlar önceki satırdan geldi, üstüne yazabilirsiniz.',
  new_row: 'Yeni satır {number}',
  row_waits: 'Bu satır henüz kaydedilmedi. Düzeltin ya da satırdan vazgeçin.',
  row_unsure:
    'Sunucudan cevap gelmedi; bu satır kaydedilmiş olabilir. “Yeniden dene” onu ikinci kez açmaz.',
  discard_row: 'Satırdan vazgeç',
  taken_by: 'Bu numara kullanılıyor: {key}.',
  go_taken: 'O kayda git',
  leaving_rows_text: 'Tablodan ayrılırsanız kaydedilmeyen satırlar ve yazdıklarınız silinir.',

  unsaved_in: '{project}: kaydedilmemiş {n} hücre var.',
  project_unnamed: 'Artık açamadığınız bir proje',
  project_unread: 'Bir proje',
  go_to_project: 'Projeye git',
} as const

export type CellsMessageKey = keyof typeof cellsTr

export const cellsEn: Readonly<Record<CellsMessageKey, string>> = {
  saving: 'Saving cells: {n}',
  saved: 'Saved {time}',
  offline: 'No connection. Cells waiting: {n}. They are saved by themselves once there is one',
  not_saved: 'Cells not saved: {n}',
  rows_not_saved: 'Rows not saved: {rows}',
  rows_and_cells_not_saved: 'Not saved, rows: {rows}, cells: {n}',
  said_not_saved: 'Not saved. {column}: {reason}',
  said_not_saved_only: 'Not saved. {reason}',

  not_yet: 'This cell cannot be written from here yet.',
  one_cell: 'Only one cell can be pasted here. What you copied has several cells or rows.',
  gone: 'This record is no longer open to you.',
  ahead: 'This date is after today. Correct it if that is not what you meant.',
  party_missing: 'Saved, but the company of the record was left empty.',
  file_missing: 'Saved, but the record has no file.',
  news: 'Someone else changed this while you were typing: {changes}',
  news_one: '{column} {value}',
  ok: 'OK',

  stands: 'The old value still stands: {value}. Esc goes back to it.',
  stands_empty: 'The cell is still empty. Esc removes what you typed.',
  stands_touch:
    'The old value still stands: {value}. To go back to it open the cell and tap “Discard”.',
  stands_empty_touch:
    'The cell is still empty. To remove what you typed open the cell and tap “Discard”.',
  stands_sheet: 'The old value still stands: {value}. “Discard” goes back to it.',
  stands_empty_sheet: 'The cell is still empty. “Discard” removes what you typed.',
  decide: 'To decide, press the button “{button}” under the table.',

  held_up: 'Cells that are saved once the cell they depend on is corrected: {n}',
  waits_for: 'Looked up once the {ground} is known.',
  in_record: 'This cell is changed on the page of its record, which is not there yet.',
  chosen_unnamed: 'The record you chose from the list',
  mismatch_named: '{other}: {value} does not belong to the {ground} you typed. Empty {other}?',
  mismatch_unnamed: '{other} does not fit the {ground} you typed. Empty {other}?',
  empty_it: 'Empty it',
  share_it: 'Let every party see it',

  options: '{column}: options',
  no_option: 'No option fits this text.',
  how_one: 'Choose with the arrow keys, write with Enter.',
  how_many: 'Move with the arrow keys, tick with the space bar, write with Enter.',
  how_number: 'Type the number and press Enter. To choose from the list press ↓ or click.',
  how_numbers:
    'Type the numbers with ; between them and press Enter. To add from the list press ↓ and the space bar, or click.',
  how_name: 'Type the name and press Enter. To choose from the list press ↓ or click.',
  how_one_touch: 'Type, or tap one in the list.',
  how_many_touch: 'Type, or tap to tick in the list.',
  how_number_touch: 'Type the whole number or tap one in the list.',
  how_numbers_touch: 'Type the numbers with ; between them, or tap them in the list.',
  how_name_touch: 'Type the whole name or tap one in the list.',
  list_reading: 'Reading the list…',
  list_unread: 'The list could not be read. You can go on typing.',
  list_empty: 'No record fits this text.',
  list_more: 'There are more than are shown: type a little more.',
  shares_note: 'every party sees it',

  save: 'Save',
  before: 'Previous cell',
  next: 'Next cell',

  go: 'Go to cell',
  drop: 'Discard',
  retry: 'Try again',
  copy: 'Copy the text',
  copied: 'Copied',
  close: 'Close the list',
  empty: 'empty',
  theirs_now: 'While you were typing someone else set this to {value}.',
  theirs_empty: 'While you were typing someone else emptied this.',
  theirs_unknown:
    'While you were typing someone else changed this. What stands there now cannot be shown here.',
  beside: 'While you were typing someone else changed something in this row that goes with it.',
  again: 'This row was changed several times while you were typing.',
  keep_theirs: 'Keep {value}',
  keep_empty: 'Keep it empty',
  keep_as_is: 'Keep it as it is',
  write_mine: 'Write {value}',
  write_empty: 'Empty it',
  record_unnamed: 'A record that is not in this list',
  column_unnamed: 'A column of another table',

  left_over: 'Cells left over from before: {n}. Save them?',
  save_them: 'Save them',
  leave_them: 'Discard them',
  halted_waits: '{reason} Cells waiting: {n}.',
  other_session: 'This tab belongs to a session that was closed.',
  other_session_waits: 'This tab belongs to a session that was closed. Cells not saved: {n}.',
  sign_in_again: 'Sign in again',
  leave_unsaved: 'Discard what is not saved',
  unreadable:
    'Values left over from an earlier version of the program could not be read or saved: {n}.',

  leaving_title: 'Cells not saved: {n}',
  leaving_text: 'If you leave the table, what you typed into these cells is lost.',
  stay: 'Stay',
  leave: 'Discard',
  signing_out_title: 'Cells not saved yet: {n}',
  signing_out_text: 'If you sign out, what is not saved is removed from this computer.',
  signing_out_elsewhere: 'In another tab: {n}.',
  wait: 'Wait',
  leave_and_go: 'Discard and sign out',

  new_rows: 'New rows',
  new_rows_how:
    'A row is saved when you leave it. What is in italics came from the row before; you can write over it.',
  new_row: 'New row {number}',
  row_waits: 'This row is not saved yet. Correct it, or discard the row.',
  row_unsure:
    'The server did not answer; this row may have been saved. “Try again” does not open it twice.',
  discard_row: 'Discard the row',
  taken_by: 'This number is in use: {key}.',
  go_taken: 'Go to that record',
  leaving_rows_text:
    'If you leave the table, the rows that are not saved and what you typed are lost.',

  unsaved_in: '{project}: cells not saved: {n}.',
  project_unnamed: 'A project you can no longer open',
  project_unread: 'A project',
  go_to_project: 'Go to project',
}

const MESSAGES = { tr: cellsTr, en: cellsEn } as const
type Params = Readonly<Record<string, string | number>>

export const cellsText = (locale: Locale, key: CellsMessageKey, params: Params = {}): string =>
  MESSAGES[locale][key].replace(/\{(\w+)\}/g, (whole, name: string) =>
    String(params[name] ?? whole),
  )
