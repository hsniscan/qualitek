// Texts of the places of a link and of a column in a group (decision 0031, "6b-5'in tarifi", Parça C). A part of
// messages-design.ts, whose `sayDesign` says them. What is written in a place, and what a group is of, only the
// definition knows: the texts speak of records, places and columns.

export const placeTr = {
  places_title: '{name} yerleri',
  places_about:
    'Aynı bilginin yazıldığı sütunlar. Değişiklik bu tabloda, kartta ve süzgeçlerde birlikte görünür.',
  places_group: 'Üst başlık',
  places_label: 'Adı',
  places_group_of: '{name}: üst başlık',
  places_label_of: '{name}: adı',
  places_new: 'Yeni yer {n}',
  places_filled: '{n} kayıtta dolu',
  places_filled_one: '1 kayıtta dolu',
  places_filled_none: 'Hiçbir kayıtta dolu değil',
  places_not_in_table: 'Bu tabloda sütunu yok',
  places_add: 'Yer ekle',
  places_take_out: 'Çıkar',
  places_take_out_of: '{name}: çıkar',
  places_remove: 'Kaldır',
  places_remove_of: '{name}: kaldır',
  places_removed: 'Kaydedince kalkar.',
  places_keep: 'Vazgeç',
  places_keep_of: '{name}: kaldırmaktan vazgeç',
  places_kept_filled: 'Kaldırılamaz: {n} kayıtta dolu.',
  places_kept_filled_one: 'Kaldırılamaz: 1 kayıtta dolu.',
  places_kept_written: 'Kaldırılamaz: buraya daha önce yazılmış, geçmişte duruyor.',
  places_kept_by: 'Kaldırılamaz, şurada kullanılıyor:',
  places_where: 'Tablodaki yeri',
  places_new_text: 'Yeni yer. Bütün kayıtlarda boş başlar.',
  places_note:
    'En çok {n} yer olabilir. Yalnız en son eklenen yer, hiç yazılmadıysa kaldırılır. Kullanmadığınız sütunu “Sıra ve görünüm” sayfasından herkes için gizleyebilirsiniz; yazılanlar durur.',
  places_same_heading:
    'Var olan bir başlığı da yazabilirsiniz: yeni yer o başlığın altında bir sütun daha olur.',

  places_same: 'Bir şey değiştirmediniz.',
  places_name_empty: 'Yerin adını yazın.',
  places_taken: 'Bu adla görünen başka bir sütun var. Üst başlığı ya da adı değiştirin.',
  places_lost:
    'Siz bakarken yerler değişti. Şu yerlerde yaptığınız değişiklik artık geçerli değil: {names}.',
  places_refused: 'Bu değişiklik kaydedilemedi. Adları ve yerleri denetleyip yeniden deneyin.',

  places_renamed: 'Adı değişenler',
  places_renamed_one: '{was} → {name}',
  places_reads: '{n} kayıtta bu yere yazılanlar artık yeni adın altında görünür.',
  places_reads_one: '1 kayıtta bu yere yazılan artık yeni adın altında görünür.',
  places_reads_heading: 'Bu yerlere yazılanlar artık yeni başlığın altında görünür.',
  places_count: '{name}: {text}.',
  places_import: 'Excel’deki {names} sütunu artık buraya yazılır.',
  places_import_gone: 'Excel’deki {names} sütunu artık okunmaz.',
  places_added: 'Eklenen',
  places_beside: '“{name}” sütununun sağında, bütün kayıtlarda boş.',
  places_first: 'İlk sütun, bütün kayıtlarda boş.',
  places_counted: 'Buraya yazılan, öteki yerlere yazılanlar gibi sayılır.',
  places_gone: 'Kaldırılan',
  places_moved: 'Tablodaki yeri değişen sütunlar',
  places_who: 'Kim görür, kim yazar',
  places_who_text: 'Bugün öteki yerleri gören yeni yeri de görür, yazabilen yeni yere de yazar.',
  places_sees: 'Görür: {names}.',
  places_writes: 'Yazar: {names}.',
  places_tables: 'Değişen tablolar',
  places_safe: 'Girilmiş hiçbir bilgi silinmez ve yer değiştirmez.',
  places_agree: 'Herkes için kaydet',
  saving_places: 'Kaydediliyor…',

  places_changed: '“{name}” yerleri değişti.',
  places_last: 'Son değişiklik: “{name}” yerleri.',
  places_undone: '“{name}” yerleri eski haline döndü.',
  places_used:
    'Eklediğiniz yere bilgi yazılmış, bu yüzden geri alınamaz. İsterseniz sütunu herkes için gizleyin.',
  places_unknown:
    'Sunucudan cevap gelmedi; yerlerin kaydedilip kaydedilmediği bilinmiyor. Yeniden basın: aynı değişiklik iki kez yapılmaz.',
  places_leave_title: 'Yerler kaydedilmedi',
  places_leave_unknown:
    'Yerlerin kaydedilip kaydedilmediği bilinmiyor. Kapatırsanız tabloya bakın.',
  places_locked: 'Bu tabloyu artık düzenleyemezsiniz. Yerler kaydedilmedi.',

  names_and: '{names} ve {last}',
  group_add: 'Sütun ekle: {names}',
  group_text: 'Eklenen sütun bu başlıkların her birinde belirir ve her birine ayrı yazılır.',
  group_closed: 'Bu gruba sütun eklenemez: içinde programın yazdığı bilgiler var.',
  group_about:
    '“{group}” başlığının altına eklenir ve **{n} yerde birden** belirir: {names}. Her birine ayrı yazılır.',
  group_about_one: '“{group}” başlığının altına eklenir: {names}.',
  group_place: 'Her başlığın son sütunu olur. Yeri “Sıra ve görünüm” sayfasından değişir.',
  group_added: 'Eklenen {n} sütun',
  group_empty: '{type}. Bütün kayıtlarda boş başlar.',
  group_used:
    'Bu sütuna bilgi yazılmış, bu yüzden geri alınamaz. İsterseniz sütunu herkes için gizleyin.',
} as const

export const placeEn: Readonly<Record<keyof typeof placeTr, string>> = {
  places_title: '{name}: places',
  places_about:
    'Columns the same information is written in. A change shows in this table, on the card and in the filters alike.',
  places_group: 'Heading above',
  places_label: 'Name',
  places_group_of: '{name}: heading above',
  places_label_of: '{name}: name',
  places_new: 'New place {n}',
  places_filled: 'Filled in on {n} records',
  places_filled_one: 'Filled in on 1 record',
  places_filled_none: 'Not filled in on any record',
  places_not_in_table: 'It has no column in this table',
  places_add: 'Add a place',
  places_take_out: 'Take out',
  places_take_out_of: '{name}: take out',
  places_remove: 'Remove',
  places_remove_of: '{name}: remove',
  places_removed: 'It goes once you save.',
  places_keep: 'Keep it',
  places_keep_of: '{name}: keep it',
  places_kept_filled: 'It cannot be removed: it is filled in on {n} records.',
  places_kept_filled_one: 'It cannot be removed: it is filled in on 1 record.',
  places_kept_written:
    'It cannot be removed: something was written here before and is in the history.',
  places_kept_by: 'It cannot be removed. It is used in:',
  places_where: 'Where it stands in the table',
  places_new_text: 'New place. It starts empty on every record.',
  places_note:
    'There can be at most {n} places. Only the place added last can be removed, and only if nothing was ever written there. A column you do not use can be hidden for everybody under “Order and view”; what was written stays.',
  places_same_heading:
    'You can also type a heading that is there: the new place becomes one more column under it.',

  places_same: 'You have not changed anything.',
  places_name_empty: 'Type the name of the place.',
  places_taken: 'Another column is shown by this name. Change the heading or the name.',
  places_lost:
    'The places were changed while you were looking. What you changed of these no longer counts: {names}.',
  places_refused: 'This change could not be saved. Check the names and places and try again.',

  places_renamed: 'Renamed',
  places_renamed_one: '{was} → {name}',
  places_reads: 'What {n} records have in this place will show under the new name.',
  places_reads_one: 'What 1 record has in this place will show under the new name.',
  places_reads_heading: 'What is written in these places will show under the new heading.',
  places_count: '{name}: {text}.',
  places_import: 'The Excel column {names} is written here from now on.',
  places_import_gone: 'The Excel column {names} is not read any more.',
  places_added: 'Added',
  places_beside: 'To the right of “{name}”, empty on every record.',
  places_first: 'The first column, empty on every record.',
  places_counted: 'What is written here counts like what is written in the other places.',
  places_gone: 'Removed',
  places_moved: 'Columns that stand elsewhere in the table',
  places_who: 'Who sees it, who writes in it',
  places_who_text:
    'Whoever sees the other places today sees the new one too, and whoever writes in them writes in it.',
  places_sees: 'See it: {names}.',
  places_writes: 'Write in it: {names}.',
  places_tables: 'Tables that change',
  places_safe: 'Nothing that was entered is deleted or moved to another place.',
  places_agree: 'Save for everybody',
  saving_places: 'Saving…',

  places_changed: 'The places of “{name}” were changed.',
  places_last: 'Last change: the places of “{name}”.',
  places_undone: 'The places of “{name}” are as they were.',
  places_used:
    'Something was written in the place you added, so this cannot be undone. You can hide the column for everybody instead.',
  places_unknown:
    'The server did not answer; it is not known whether the places were saved. Press again: the same change is not made twice.',
  places_leave_title: 'The places were not saved',
  places_leave_unknown:
    'It is not known whether the places were saved. If you close, look at the table.',
  places_locked: 'You can no longer edit this table. The places were not saved.',

  names_and: '{names} and {last}',
  group_add: 'Add a column: {names}',
  group_text: 'The new column appears under each of these headings and is written in each of them.',
  group_closed: 'No column can be added to this group: the program writes some of what is in it.',
  group_about:
    'It is added under “{group}” and appears **in {n} places at once**: {names}. Each is written on its own.',
  group_about_one: 'It is added under “{group}”: {names}.',
  group_place: 'It becomes the last column of each heading. “Order and view” moves it.',
  group_added: '{n} columns added',
  group_empty: '{type}. It starts empty on every record.',
  group_used:
    'Something was written in this column, so this cannot be undone. You can hide it for everybody instead.',
}
