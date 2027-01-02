// Texts of taking a table out to Excel (decision 0035 §7). Part of messages.ts, which is the only place that reads this
// file.

export const exportsTr = {
  export_open: 'Excel’e aktar',
  export_open_failed: 'Aktarma penceresi açılamadı. Yeniden deneyin.',
  export_title: 'Excel’e aktar',
  export_count_one: '{table}: 1 kayıt aktarılacak.',
  export_count_other: '{table}: {n} kayıt aktarılacak.',
  export_counting: '{table}: kayıtlar sayılıyor.',
  export_narrowed: 'Tabloda süzgeç ya da arama açık: yalnız ona uyan kayıtlar aktarılır.',
  export_columns: 'Hangi sütunlar aktarılsın?',
  export_columns_seen: 'Ekranda gördüğüm sütunlar ({n})',
  export_columns_all: 'Tablonun bütün sütunları ({n})',
  export_columns_help: 'Kaydın numarasını oluşturan sütunlar her zaman dosyaya girer.',
  export_edit_help:
    'Dosyayı Excel’de düzeltip “Excel yükle” ile geri yükleyebilirsiniz. Başlığı gri olan sütunlar geri yüklenmez.',
  export_no_way_back: 'Bu dosya geri yüklenemez: bu tabloya Excel’den kayıt yükleyemiyorsunuz.',
  export_start: 'Aktar',
  export_give_up: 'Vazgeç',
  export_close: 'Kapat',
  export_again: 'Yeniden dene',
  export_listing: 'Kayıtlar listeleniyor.',
  export_running: '{n} / {total} kayıt okundu',
  export_running_help: 'Dosya hazır olunca kendiliğinden iner. Bu pencere açık kalsın.',
  export_done_one: 'Dosya indi: 1 kayıt.',
  export_done_other: 'Dosya indi: {n} kayıt.',
  export_gone_one: '1 kayıt arada silindi ya da size kapandı, dosyada yok.',
  export_gone_other: '{n} kayıt arada silindi ya da size kapandı, dosyada yok.',
  export_none: 'Aktarılacak kayıt yok.',
  export_too_many:
    'Burada {n} kayıt var, bir dosyaya en çok {max} kayıt sığar. Tabloyu süzüp yeniden aktarın.',
  export_changed:
    'Aktarma sürerken yetkileriniz ya da tablo değişti. Pencereyi kapatın, tabloyu yenileyip yeniden aktarın.',
  export_failed: 'Dosya hazırlanamadı. Yeniden deneyin.',
  export_filter_closed:
    'Bu süzgeçle aktaramazsınız: süzgeçteki ya da sıralamadaki bir sütunu aktarma yetkiniz yok.',
  export_file: '{table} {day}',
} as const

export const exportsEn: Record<keyof typeof exportsTr, string> = {
  export_open: 'Export to Excel',
  export_open_failed: 'The export window could not be opened. Try again.',
  export_title: 'Export to Excel',
  export_count_one: '{table}: 1 record will be exported.',
  export_count_other: '{table}: {n} records will be exported.',
  export_counting: '{table}: counting the records.',
  export_narrowed: 'The table is filtered or searched: only the records that match are exported.',
  export_columns: 'Which columns should be exported?',
  export_columns_seen: 'The columns I see on the screen ({n})',
  export_columns_all: 'All columns of the table ({n})',
  export_columns_help: 'The columns that make up the number of a record are always in the file.',
  export_edit_help:
    'You can correct the file in Excel and upload it again with “Upload Excel”. Columns with a grey heading are not uploaded.',
  export_no_way_back:
    'This file cannot be uploaded again: you cannot upload records from Excel into this table.',
  export_start: 'Export',
  export_give_up: 'Cancel',
  export_close: 'Close',
  export_again: 'Try again',
  export_listing: 'Listing the records.',
  export_running: '{n} of {total} records read',
  export_running_help: 'The file is downloaded as soon as it is ready. Keep this window open.',
  export_done_one: 'The file was downloaded: 1 record.',
  export_done_other: 'The file was downloaded: {n} records.',
  export_gone_one: '1 record was deleted or closed to you meanwhile and is not in the file.',
  export_gone_other: '{n} records were deleted or closed to you meanwhile and are not in the file.',
  export_none: 'There are no records to export.',
  export_too_many:
    'There are {n} records here, and a file takes {max} at most. Filter the table and export again.',
  export_changed:
    'Your rights or the table changed during the export. Close this window, refresh the table and export again.',
  export_failed: 'The file could not be made. Try again.',
  export_filter_closed:
    'You cannot export with this filter: you may not export a column it filters or sorts by.',
  export_file: '{table} {day}',
}
