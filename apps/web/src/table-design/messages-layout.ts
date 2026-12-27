// Texts of the order of the columns for everybody, and of which of them start hidden (decision 0031, 6b-6, Adım 3). A part
// of messages-design.ts, whose `sayDesign` says them.

export const layoutTr = {
  layout_title: 'Sıra ve görünüm',
  layout_intro:
    'Sütunu tutup sürükleyin ya da “Taşı”ya basın. Kutusunu boşalttığınız sütun herkesin tablosunda gizlenir.',
  layout_mine: 'Kendi ekranımdaki düzeni al',
  layout_ready: 'Hazır düzene dön',
  layout_was_mine: 'Kendi ekranınızdaki düzen alındı.',
  layout_was_ready: 'Sütunlar hazır düzende.',
  layout_needed: 'yeni kayıtta gerekli',
  layout_moved: 'taşındı',
  hidden_for_all: 'herkes için gizli',
  layout_move: 'Taşı',
  layout_move_name: '{name}: taşı',
  layout_fold: 'Kapat',
  layout_fold_name: '{name}: kapat',
  layout_place: 'Yeni yeri',
  layout_first: 'En başta',
  layout_up: 'Bir yukarı',
  layout_down: 'Bir aşağı',

  layout_as_it_is: 'Ortak düzen zaten böyle; değişen bir şey yok.',
  layout_last_shown: 'Tabloda en az bir sütun görünür kalmalı.',
  layout_name_first:
    'Yazdığınız yeni ad henüz kaydedilmedi. Önce “Devam” ile kaydedin ya da eski adı geri yazın.',
  layout_opened:
    'Sizin ekranınızda gizli olan ama yeni kayıtta gereken sütun burada açık kaldı: {names}.',
  layout_carried:
    'Siz bakarken bu tablo değişti. Taşıdıklarınız ve gizledikleriniz duruyor; yeni sütunlar yerine girdi, kalkanlar listeden çıktı.',
  layout_rejected: 'Düzen bu haliyle kaydedilemiyor. Hiçbir şey değişmedi.',
  layout_unknown:
    'Sunucudan cevap alınamadı; düzenin kaydedilip kaydedilmediği bilinmiyor. Yeniden basın: değişiklik ikinci kez yapılmaz.',

  effect_moved: 'Yeri değişen',
  goes_beside: '{name}, {after} sütununun sağına geçer.',
  goes_beside_group: '{name}, {after} grubunun sağına geçer.',
  goes_first: '{name}, en başa geçer.',
  goes_beside_within: '{name}, {within} içinde {after} sütununun sağına geçer.',
  goes_first_within: '{name}, {within} içinde en başa geçer.',
  goes_more_one: 've {n} sütun daha',
  goes_more: 've {n} sütun daha',
  effect_hidden: 'Herkes için gizlenen',
  effect_hidden_text:
    'İçlerindeki bilgi silinmez, öteki ekranlarda hiçbir şey değişmez. İsteyen, “Sütunlar” ile kendi ekranında yine açar.',
  effect_hidden_text_one:
    'İçindeki bilgi silinmez, öteki ekranlarda hiçbir şey değişmez. İsteyen, “Sütunlar” ile kendi ekranında yine açar.',
  effect_filled:
    'Yeni satırda bugünkü gibi kendiliğinden dolmayı sürdürürler; dolan değer tabloda görünmez.',
  effect_filled_some:
    '{names}: yeni satırda bugünkü gibi kendiliğinden dolmayı sürdürür; dolan değer tabloda görünmez.',
  effect_shown: 'Yeniden görünen',
  effect_whose: 'Kimin ekranı değişir',
  effect_whose_text: '{table} tablosunu gören herkesin; taşeron ve işveren dahil.',
  effect_whose_own:
    'Herkes bu düzene geçer: kişilerin kendi ekranında yaptığı sıra ve gizlemeler kalkar. Program bunu onlara söyler; isteyen sonra kendi ekranını yine değiştirir.',
  effect_same: 'Değişmeyenler',
  effect_same_text:
    'Kimin hangi sütunu görebildiği, “Roller” sayfasındaki gibi kalır. Öteki tablolar da kendi düzeninde kalır.',
  layout_agree: 'Herkes için kaydet',
  arranging: 'Kaydediliyor…',

  count_moved_one: '{n} sütun taşındı',
  count_moved: '{n} sütun taşındı',
  count_hidden_one: '{n} sütun herkes için gizlendi',
  count_hidden: '{n} sütun herkes için gizlendi',
  count_shown_one: '{n} sütun yeniden göründü',
  count_shown: '{n} sütun yeniden göründü',

  standing_title: 'Bu sütun tabloda durmasın mı?',
  hide_title: 'Yalnız tabloda yer kaplamasın',
  hide_text:
    'Herkesin tablosunda gizlenir. Bilgisi silinmez, öteki ekranlarda bir şey değişmez; isteyen kendi ekranında açar.',
  is_hidden_title: 'Herkes için gizli',
  is_hidden_text:
    'Herkesin tablosunda gizli durur. Bilgisi silinmedi; isteyen kendi ekranında açar.',
  hide_all: 'Herkes için gizle',
  show_all: 'Herkes için göster',

  layout_leave_title: 'Ortak düzen değişmedi',
  layout_leave_text: 'Yaptığınız değişiklikler silinsin mi?',
  layout_leave_unknown: 'Düzenin kaydedilip kaydedilmediği bilinmiyor. Kapatırsanız tabloya bakın.',
} as const

export const layoutEn: Readonly<Record<keyof typeof layoutTr, string>> = {
  layout_title: 'Order and view',
  layout_intro:
    'Hold a column and drag it, or press “Move”. A column whose box you clear is hidden in the table of everybody.',
  layout_mine: 'Take the arrangement of my own screen',
  layout_ready: 'Back to the ready arrangement',
  layout_was_mine: 'The arrangement of your own screen was taken.',
  layout_was_ready: 'The columns are in the ready arrangement.',
  layout_needed: 'needed in a new record',
  layout_moved: 'moved',
  hidden_for_all: 'hidden for everybody',
  layout_move: 'Move',
  layout_move_name: '{name}: move',
  layout_fold: 'Close',
  layout_fold_name: '{name}: close',
  layout_place: 'Its new place',
  layout_first: 'At the very front',
  layout_up: 'One up',
  layout_down: 'One down',

  layout_as_it_is: 'The arrangement for everybody is like this already; nothing has changed.',
  layout_last_shown: 'At least one column of the table has to stay in sight.',
  layout_name_first:
    'The new name you typed is not saved yet. Save it with “Continue” first, or type the old one again.',
  layout_opened:
    'Hidden on your own screen, but needed in a new record, so it stays in sight here: {names}.',
  layout_carried:
    'This table was changed while you were looking. What you have moved and hidden is still here; new columns were put in their place, and those that are gone were taken off the list.',
  layout_rejected: 'The arrangement cannot be saved like this. Nothing was changed.',
  layout_unknown:
    'The server did not answer; it is not known whether the arrangement was saved. Press again: it is not done twice.',

  effect_moved: 'In another place',
  goes_beside: '{name} goes to the right of {after}.',
  goes_beside_group: '{name} goes to the right of the group {after}.',
  goes_first: '{name} goes to the very front.',
  goes_beside_within: '{name} goes to the right of {after} in {within}.',
  goes_first_within: '{name} goes to the front of {within}.',
  goes_more_one: 'and {n} more column',
  goes_more: 'and {n} more columns',
  effect_hidden: 'Hidden for everybody',
  effect_hidden_text:
    'What is written in them is not deleted, and nothing changes on the other screens. Whoever wants to opens them again on their own screen with “Columns”.',
  effect_hidden_text_one:
    'What is written in it is not deleted, and nothing changes on the other screens. Whoever wants to opens it again on their own screen with “Columns”.',
  effect_filled:
    'In a new row they go on being filled in by themselves, as today; what is filled in is not seen in the table.',
  effect_filled_some:
    '{names}: in a new row filled in by itself as today; what is filled in is not seen in the table.',
  effect_shown: 'In sight again',
  effect_whose: 'Whose screen changes',
  effect_whose_text:
    'That of everybody who sees the table {table}, also subcontractors and the client.',
  effect_whose_own:
    'Everybody gets this arrangement: the order and the hidden columns people have made on their own screens go. The program tells them so; whoever wants to changes their own screen again afterwards.',
  effect_same: 'What does not change',
  effect_same_text:
    'Who may see which column stays as it is on the “Roles” page. The other tables keep their own arrangement too.',
  layout_agree: 'Save for everybody',
  arranging: 'Saving…',

  count_moved_one: '{n} column was moved',
  count_moved: '{n} columns were moved',
  count_hidden_one: '{n} column was hidden for everybody',
  count_hidden: '{n} columns were hidden for everybody',
  count_shown_one: '{n} column is in sight again',
  count_shown: '{n} columns are in sight again',

  standing_title: 'Should this column not be in the table?',
  hide_title: 'It should only not take up room in the table',
  hide_text:
    'It is hidden in the table of everybody. What is written in it is not deleted, and nothing changes on the other screens; whoever wants to opens it on their own screen.',
  is_hidden_title: 'It is hidden for everybody',
  is_hidden_text:
    'It is hidden in the table of everybody. What is written in it was not deleted; whoever wants to opens it on their own screen.',
  hide_all: 'Hide for everybody',
  show_all: 'Show to everybody',

  layout_leave_title: 'The arrangement for everybody was not changed',
  layout_leave_text: 'Discard what you have changed?',
  layout_leave_unknown:
    'It is not known whether the arrangement was saved. If you close, look at the table.',
}
