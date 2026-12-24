import type { Locale } from '../../messages.ts'

// What stands around the cells while somebody writes in a table (decision 0024, sections 1, 4 and 6). Not
// part of messages.ts, as messages-write.ts: read with the table, not with the first page.

export const cellsTr = {
  saving: '{n} hücre kaydediliyor',
  saved: 'Kaydedildi {time}',
  offline: 'Bağlantı yok: {n} hücre bekliyor, gelince kendiliğinden kaydedilir',
  not_saved: '{n} hücre kaydedilmedi',
  said_not_saved: 'Kaydedilmedi. {column}: {reason}',

  not_yet: 'Bu hücreye buradan henüz yazılamıyor.',
  cut: 'Hücre geç açıldı. Buradan sonra yazdıklarınız alınmadı; kaldığınız yerden sürdürün.',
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
  decide: 'Karar vermek için tablonun altında “{n} hücre kaydedilmedi” yazan düğmeye basın.',

  options: '{column}: seçenekler',
  no_option: 'Bu yazıyla eşleşen seçenek yok.',
  how_one: 'Ok tuşlarıyla seçin, Enter ile yazın.',
  how_many: 'Ok tuşlarıyla gidin, boşluk tuşuyla işaretleyin, Enter ile yazın.',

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
  said_not_saved: 'Not saved. {column}: {reason}',

  not_yet: 'This cell cannot be written from here yet.',
  cut: 'The cell opened late. What you typed after this was not taken; go on from here.',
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
  decide: 'To decide, press the button “Cells not saved: {n}” under the table.',

  options: '{column}: options',
  no_option: 'No option fits this text.',
  how_one: 'Choose with the arrow keys, write with Enter.',
  how_many: 'Move with the arrow keys, tick with the space bar, write with Enter.',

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
