// Texts of taking a column away and bringing it back (decision 0031, "6b-2'nin tarifi", Adım 7). A part of
// messages-design.ts, whose `sayDesign` says them.

export const removalTr = {
  archived_columns: 'Kaldırılmış sütunlar',

  remove_title: 'Bu sütuna gerek kalmadı mı?',
  remove_text:
    'Kaldırılan sütun herkesin ekranından kalkar. İçinde yazılanlar arşivde durur, sütun sonra geri getirilebilir.',
  remove: 'Sütunu kaldır',
  remove_reading: 'Okunuyor…',
  remove_unread: 'Sütunun kaldırılıp kaldırılamayacağı okunamadı.',
  kept: 'Bu sütun kaldırılamaz.',
  kept_where: 'Program onu şuralarda kullanıyor:',
  kept_identity: 'Kaydın numarası ya da firması',
  kept_link: 'Başka tablodan seçilen sütun',
  kept_required: 'Zorunlu alan',
  kept_rule: 'Kurallar',
  kept_metric: 'Göstergeler',
  kept_report: 'Raporlar',
  kept_screen: 'Ekranlar',
  kept_names: '{kind}: {names}',
  kept_more: '{names} ve {n} tane daha',
  kept_new_row: '{name}, yeni satır',
  kept_section: '{form} penceresinin {name} bölümü',
  kept_section_plain: '{form} penceresinin bir bölümü',
  kept_archived:
    'Kaldırılmış {name} sütunu değerini buradan hesaplıyor. O sütun geri getirilse de bu sütun kaldırılamaz.',
  kept_archived_plain:
    'Kaldırılmış bir sütun değerini buradan hesaplıyor. O sütun geri getirilse de bu sütun kaldırılamaz.',
  kept_hide: 'Görmek istemiyorsanız “Sütunlar” ile kendi ekranınızda gizleyin.',
  not_allowed: 'Bu sütun şimdilik kaldırılamıyor.',
  not_allowed_text: 'Projenin ayarları buna izin vermiyor. Hiçbir şey değişmedi.',

  archive_title: '{name} kaldırılsın mı?',
  in_records: '{n} kayıtta dolu',
  in_one_record: '1 kayıtta dolu',
  in_no_record: 'Hiçbir kayıtta dolu değil',
  in_computed: 'Değerini program hesaplar',
  in_reading: 'Kaç kayıtta dolu olduğu okunuyor…',
  in_unread: 'Kaç kayıtta dolu olduğu okunamadı',
  archive_kept:
    'Yazılanlar silinmez, arşivde kalır. Sütunu geri getirince hepsi yerinde olur. Silinmiş kayıtlar bu sayıda yoktur.',
  archive_where: 'Nerelerden kalkar',
  archive_from: '{places}. Herkesin ekranından.',
  one_table: '{name} tablosu',
  more_tables: '{names} tabloları',
  place_filter: 'süzgeçler',
  place_form: 'kayıt penceresi',
  place_queue: 'bekleyen işler',
  place_history: 'geçmiş',
  archive_writing: 'Şu anda bu sütuna yazan biri varsa',
  archive_writing_text:
    'Yazdığı kaydedilmez, program bunu ona söyler. Öteki sütunlara yazdıkları kaydedilir.',
  archive_later: 'Sonra fikriniz değişirse',
  archive_later_text:
    '“Tabloyu düzenle” içindeki “Kaldırılmış sütunlar” listesinden geri getirirsiniz. Süresi yoktur.',
  archive_agree: 'Herkes için kaldır',
  archiving: 'Kaldırılıyor…',

  archived_unread: 'Kaldırılmış sütunlar okunamadı.',
  archived_none: 'Kaldırılmış sütun yok.',
  archived_filled: '{type}, {n} kayıtta dolu',
  archived_one: '{type}, 1 kayıtta dolu',
  archived_empty: '{type}, boş',
  archived_by: '{name} kaldırdı, {when}',
  bring_back: 'Geri getir',
  bring_back_name: '{name}: geri getir',
  archived_hint:
    'Geri gelen sütun eski yerinde, içindeki bilgiyle açılır. Kendi firmanızın rolleri onu görür; kaldırılmadan önce gizlenmiş olduğu rolde gizli kalır. Dış firmaların rolleri onu ancak eskiden de görüyorsa görür.',
  archived_hint_computed:
    'Değerini program hesaplayan sütunu, hesaba giren sütunlar kendisine açık olan rol görür.',
  returned: 'Bu sütun artık kaldırılmış sütunlar arasında yok.',

  new_name_title: 'Sütunun yeni adı',
  new_name_text: 'Bu kayıtlarda aynı adlı bir sütun var. Geri gelecek sütuna başka bir ad verin.',

  restore_places: 'Eski yerine döner: {places}.',
  restore_skipped: 'Eski yerlerinden biri artık yok, orada görünmez.',
  restore_sees: 'Kimler görecek',
  restore_hidden: 'Siz “Roller” sayfasından açmadıkça görmez',
  restore_agree: 'Herkes için geri getir',
  restoring: 'Geri getiriliyor…',

  column_archived: '{name} kaldırıldı.',
  column_archived_text:
    'İçindekiler arşivde duruyor. “Kaldırılmış sütunlar” listesinden geri getirebilirsiniz.',
  last_archived: 'Son değişiklik: {name} kaldırıldı.',
  archive_undone: 'Sütun herkesin tablosuna döndü.',
  column_restored: '{name} geri getirildi.',
  last_restored: 'Son değişiklik: {name} geri getirildi.',
  restore_undone: 'Sütun yeniden kaldırıldı, içindekiler arşivde.',
  used_remove:
    'Bu sütuna bilgi yazılmış, bu yüzden geri alınamaz. Gerek kalmadıysa kaldırabilirsiniz.',

  archive_unknown:
    'Sunucudan cevap alınamadı; sütunun kaldırılıp kaldırılmadığı bilinmiyor. Yeniden basın: değişiklik ikinci kez yapılmaz.',
  restore_unknown:
    'Sunucudan cevap alınamadı; sütunun geri getirilip getirilmediği bilinmiyor. Yeniden basın: değişiklik ikinci kez yapılmaz.',
  restore_rejected: 'Sütun bu haliyle geri getirilemiyor. Hiçbir şey değişmedi.',
  restore_full:
    'Bu tablo en çok sayıda sütuna ulaştı; sütun geri getirilemez. Önce başka bir sütunu kaldırın.',
  keeps_changing_plain:
    'Projede arka arkaya değişiklik kaydediliyor. Sizinki kaydedilmedi; biraz sonra yeniden deneyin.',

  restore_leave_title: 'Sütun geri getirilmedi',
  archive_leave_unknown:
    'Sütunun kaldırılıp kaldırılmadığı bilinmiyor. Kapatırsanız tabloya bakın.',
  restore_leave_unknown:
    'Sütunun geri getirilip getirilmediği bilinmiyor. Kapatırsanız tabloya bakın.',
  restore_locked: 'Bu tabloyu artık düzenleyemezsiniz. Sütun geri getirilmedi.',
} as const

export const removalEn: Readonly<Record<keyof typeof removalTr, string>> = {
  archived_columns: 'Removed columns',

  remove_title: 'Is this column not needed any more?',
  remove_text:
    'A removed column goes from everybody’s screen. What was written in it stays in the archive, and the column can be brought back later.',
  remove: 'Remove the column',
  remove_reading: 'Reading…',
  remove_unread: 'It could not be read whether the column can be removed.',
  kept: 'This column cannot be removed.',
  kept_where: 'The program uses it here:',
  kept_identity: 'The number or the company of the record',
  kept_link: 'A column chosen from another table',
  kept_required: 'A field that has to be filled in',
  kept_rule: 'Rules',
  kept_metric: 'Metrics',
  kept_report: 'Reports',
  kept_screen: 'Screens',
  kept_names: '{kind}: {names}',
  kept_more: '{names} and {n} more',
  kept_new_row: '{name}, new row',
  kept_section: 'the part {name} of the window {form}',
  kept_section_plain: 'a part of the window {form}',
  kept_archived:
    'The removed column {name} is worked out from this one. Even if that one is brought back, this column cannot be removed.',
  kept_archived_plain:
    'A removed column is worked out from this one. Even if that one is brought back, this column cannot be removed.',
  kept_hide: 'If you do not want to see it, hide it on your own screen with “Columns”.',
  not_allowed: 'This column cannot be removed for now.',
  not_allowed_text: 'The settings of the project do not allow it. Nothing was changed.',

  archive_title: 'Remove {name}?',
  in_records: 'Filled in in {n} records',
  in_one_record: 'Filled in in 1 record',
  in_no_record: 'Not filled in in any record',
  in_computed: 'Worked out by the program',
  in_reading: 'Reading how many records have it filled in…',
  in_unread: 'It could not be read how many records have it filled in',
  archive_kept:
    'What was written is not deleted, it stays in the archive. When you bring the column back, all of it is there. Deleted records are not in this number.',
  archive_where: 'Where it goes from',
  archive_from: '{places}. From everybody’s screen.',
  one_table: 'the table {name}',
  more_tables: 'the tables {names}',
  place_filter: 'filters',
  place_form: 'the record window',
  place_queue: 'waiting work',
  place_history: 'the history',
  archive_writing: 'If somebody is writing in this column right now',
  archive_writing_text:
    'What they write is not saved, and the program tells them so. What they write in other columns is saved.',
  archive_later: 'If you change your mind later',
  archive_later_text:
    'You bring it back from the list “Removed columns” in “Edit the table”. There is no time limit.',
  archive_agree: 'Remove for everybody',
  archiving: 'Removing…',

  archived_unread: 'The removed columns could not be read.',
  archived_none: 'There are no removed columns.',
  archived_filled: '{type}, filled in in {n} records',
  archived_one: '{type}, filled in in 1 record',
  archived_empty: '{type}, empty',
  archived_by: 'Removed by {name}, {when}',
  bring_back: 'Bring back',
  bring_back_name: '{name}: bring back',
  archived_hint:
    'A column that comes back is in its old place, with what was written in it. The roles of your own company see it; where it was hidden from a role before it was removed, it stays hidden. The roles of other companies see it only if they saw it before.',
  archived_hint_computed:
    'A column that the program works out is seen by the roles that see the columns it is worked out from.',
  returned: 'This column is not among the removed columns any more.',

  new_name_title: 'New name of the column',
  new_name_text:
    'These records have a column of the same name. Give another name to the one that comes back.',

  restore_places: 'It goes back to its old place: {places}.',
  restore_skipped: 'One of its old places is not there any more; it is not seen there.',
  restore_sees: 'Who will see it',
  restore_hidden: 'Do not see it unless you open it on the “Roles” page',
  restore_agree: 'Bring back for everybody',
  restoring: 'Bringing back…',

  column_archived: '{name} was removed.',
  column_archived_text:
    'What was written in it is in the archive. You can bring it back from the list “Removed columns”.',
  last_archived: 'Last change: {name} was removed.',
  archive_undone: 'The column is back in the table of everybody.',
  column_restored: '{name} was brought back.',
  last_restored: 'Last change: {name} was brought back.',
  restore_undone: 'The column was removed again; what was written in it is in the archive.',
  used_remove:
    'Something was written into this column, so it cannot be undone. If it is not needed any more, you can remove it.',

  archive_unknown:
    'The server did not answer; it is not known whether the column was removed. Press again: it is not done twice.',
  restore_unknown:
    'The server did not answer; it is not known whether the column was brought back. Press again: it is not done twice.',
  restore_rejected: 'The column cannot be brought back like this. Nothing was changed.',
  restore_full:
    'This table has the most columns it can have, so the column cannot be brought back. Remove another one first.',
  keeps_changing_plain:
    'Changes are being saved in the project one after another. Yours was not saved; try again in a moment.',

  restore_leave_title: 'The column was not brought back',
  archive_leave_unknown:
    'It is not known whether the column was removed. If you close, look at the table.',
  restore_leave_unknown:
    'It is not known whether the column was brought back. If you close, look at the table.',
  restore_locked: 'You can no longer edit this table. The column was not brought back.',
}
