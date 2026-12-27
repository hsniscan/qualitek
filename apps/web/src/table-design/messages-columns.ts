// Texts of the page of one column, and of another name for it (decision 0031, "6b-2'nin tarifi"). A part of
// messages-design.ts, whose `sayDesign` says them.

export const columnTr = {
  in_number: '{type}, kaydın numarasında, kaldırılamaz',
  of_project: '{type}, projede eklendi',
  of_other: 'Başka tablonun sütunu',

  from_package: 'Hazır paketten gelen sütunun da adını değiştirebilirsiniz.',
  only_heading: 'Yalnız başlık değişir.',
  filled: 'Bu sütunda yazılı {n} olduğu gibi kalır.',
  filled_one: '{n} kayıt',
  filled_many: '{n} kayıt',
  filled_none: 'Bu sütun henüz hiçbir kayıtta dolu değil.',
  filled_computed: 'Bu sütunun değerini program hesaplar.',
  counting: 'Kaç kayıtta dolu olduğu okunuyor…',
  uncounted: 'Kaç kayıtta dolu olduğu okunamadı. Sütunun adını yine de değiştirebilirsiniz.',
  column_type: 'Ne yazılıyor',
  column_type_hint: 'Sütunun türü sonradan değişmez. Başka tür gerekiyorsa yeni sütun ekleyin.',
  column_sees: 'Kimler görüyor',
  column_sees_none: 'Hiçbir rol görmüyor.',
  column_sees_hint: '“Roller” sayfasından değişir.',
  fixed: 'Bu sütunun adı şimdilik değiştirilemez.',
  fixed_heading: 'Bu, {n} sütunun ortak başlığı.',
  fixed_heading_plain: 'Bu, birkaç sütunun ortak başlığı.',
  fixed_heading_text: 'Ortak başlıkların adı şimdilik değiştirilemez.',
  fixed_repeated:
    'Bu, birlikte duran birkaç sütundan biri. Böyle sütunların adı şimdilik tek tek değiştirilemez.',
  fixed_linked: 'Bilgisi başka bir kayıttan gelir.',
  fixed_program: 'Bu sütunu program doldurur.',
  fixed_of: 'Adı {name} tablosunda değişir.',

  name_same: 'Sütunun adı zaten bu. Yeni bir ad yazın.',
  taken_table: '{name} tablosunda bu adla bir sütun var. Başka bir ad verin.',
  taken_records:
    '{name} kayıtlarında bu ad kullanılıyor, ama hiçbir tabloda sütun olarak durmuyor. Başka bir ad verin.',
  gone: 'Bu sütun artık tabloda yok.',
  name_rejected: 'Sütunun adı bu haliyle değiştirilemiyor. Hiçbir şey değişmedi.',
  name_unknown:
    'Sunucudan cevap alınamadı; adın değişip değişmediği bilinmiyor. Yeniden basın: değişiklik ikinci kez yapılmaz.',

  name_effect: '{was} adı {name} olacak.',
  name_effect_text:
    'Yeni ad tablolarda, süzgeçlerde, kayıt pencerelerinde ve geçmişte görünür. Yazılmış bilgiler değişmez.',
  name_tables: 'Yeni adın görüneceği tablolar',
  name_agree: 'Herkes için değiştir',
  renaming: 'Değiştiriliyor…',

  renamed: '{was} adı {name} oldu.',
  renamed_text: 'Herkesin tablosunda yeni ad yazıyor.',
  last_renamed: 'Son değişiklik: {was} adı {name} oldu.',
  last_renamed_plain: 'Son değişiklik: bir sütunun adı {name} oldu.',
  name_undone: 'Sütunun adı yeniden {was} oldu.',
  name_undone_plain: 'Sütunun eski adı geri geldi.',
  name_undone_text: 'Herkesin tablosunda eski ad yazıyor.',

  name_leave_title: 'Sütunun adı değişmedi',
  name_leave_unknown: 'Adın değişip değişmediği bilinmiyor. Kapatırsanız tabloya bakın.',
  name_locked: 'Bu tabloyu artık düzenleyemezsiniz. Sütunun adı değişmedi.',
} as const

export const columnEn: Readonly<Record<keyof typeof columnTr, string>> = {
  in_number: '{type}, in the number of the record, cannot be removed',
  of_project: '{type}, added in the project',
  of_other: 'A column of another table',

  from_package: 'You can also rename a column that came with the ready package.',
  only_heading: 'Only the heading changes.',
  filled: 'What is written in this column stays as it is, in {n}.',
  filled_one: '{n} record',
  filled_many: '{n} records',
  filled_none: 'Nothing is written in this column yet.',
  filled_computed: 'The program works out what stands in this column.',
  counting: 'Reading how many records have it filled in…',
  uncounted:
    'It could not be read how many records have it filled in. You can rename the column all the same.',
  column_type: 'What is written in it',
  column_type_hint:
    'The type of a column cannot be changed later. If you need another type, add a new column.',
  column_sees: 'Who sees it',
  column_sees_none: 'No role sees it.',
  column_sees_hint: 'This is changed on the “Roles” page.',
  fixed: 'The name of this column cannot be changed for now.',
  fixed_heading: 'This is the shared heading of {n} columns.',
  fixed_heading_plain: 'This is the shared heading of several columns.',
  fixed_heading_text: 'Shared headings cannot be renamed for now.',
  fixed_repeated:
    'This is one of several columns that belong together. Such columns cannot be renamed one by one for now.',
  fixed_linked: 'What it shows comes from another record.',
  fixed_program: 'The program fills in this column.',
  fixed_of: 'Rename it in the {name} table.',

  name_same: 'The column is already called that. Type a new name.',
  taken_table: 'The table {name} already has a column of that name. Choose another name.',
  taken_records:
    'The name is in use in the records of {name}, though no table shows it as a column. Choose another name.',
  gone: 'This column is not in the table any more.',
  name_rejected: 'The column cannot be renamed like this. Nothing was changed.',
  name_unknown:
    'The server did not answer; it is not known whether the name was changed. Press again: it is not changed twice.',

  name_effect: '{was} will be called {name}.',
  name_effect_text:
    'The new name is seen in tables, filters, record windows and the history. Nothing that was entered changes.',
  name_tables: 'Tables that will show the new name',
  name_agree: 'Rename for everybody',
  renaming: 'Renaming…',

  renamed: '{was} is now called {name}.',
  renamed_text: 'Everybody’s table shows the new name.',
  last_renamed: 'Last change: {was} is now called {name}.',
  last_renamed_plain: 'Last change: a column is now called {name}.',
  name_undone: 'The column is called {was} again.',
  name_undone_plain: 'The column has its old name again.',
  name_undone_text: 'Everybody’s table shows the old name.',

  name_leave_title: 'The column was not renamed',
  name_leave_unknown:
    'It is not known whether the name was changed. If you close, look at the table.',
  name_locked: 'You can no longer edit this table. The column was not renamed.',
}
