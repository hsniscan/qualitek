// Texts of the record table (grid/; decision 0021). Part of messages.ts, which is the only place that
// reads this file. The headings and the values come from the definition and the records, not from here.

export const gridTr = {
  grid_count: '{n} kayıt',
  grid_count_new: '{n} kayıt ({new} yeni)',
  grid_saved_row: 'Kaydedildi',
  grid_required: 'zorunlu',
  grid_new_row: 'Yeni {name}',
  grid_counting: 'sayılıyor…',
  grid_count_failed: 'Kayıt sayısı alınamadı',
  grid_empty: 'boş',
  grid_loading_row: 'Satır yükleniyor',
  grid_closed: 'Kapalı',
  grid_closed_long: 'Görmeye yetkiniz yok',
  grid_more_closed: '+ kapalı kayıt',
  grid_more_closed_long: 'ayrıca görmeye yetkiniz olmayan kayıt var',
  grid_other_person: 'Başka taraftan bir kişi',
  grid_yes: 'Evet',
  grid_no: 'Hayır',
  grid_range: '{from} ile {to} arası',
  grid_rows_inside: '{n} satır',
  grid_unshown: 'Burada gösterilemiyor',
  grid_no_rows: 'Bu tabloda henüz kayıt yok.',
  grid_failed: 'Satırlar okunamadı.',
  grid_failed_further: 'Sonraki satırlar okunamadı.',
  grid_busy: 'Sunucu şu an yoğun.',

  grid_later: 'Henüz dolmuyor',
  grid_later_text:
    'Bu sütun başka kayıtlardan kendiliğinden dolar. Hesabı henüz programda yok; boş olması iş yapılmadığı anlamına gelmez.',
  grid_group_open: '{group}: bütün sütunları göster',
  grid_group_close: '{group}: özet sütunları göster',
  grid_group_hint_open: 'boşluk tuşu: bütün sütunlar',
  grid_group_hint_close: 'boşluk tuşu: özet sütunlar',

  grid_columns_in_sight: '{first}–{last} / {n} sütun',
  grid_columns_before: 'Bir ekran sola',
  grid_columns_after: 'Bir ekran sağa',
  grid_cell_now: '{column}: {value}',
  grid_heading_now: '{column} ({hint})',

  grid_history: 'Geçmiş',
  grid_history_failed: 'Geçmiş açılamadı. Bağlantınıza bakıp yeniden deneyin.',

  grid_paste: 'Excel’den yapıştır',
} as const

export const gridEn: Readonly<Record<keyof typeof gridTr, string>> = {
  grid_count: '{n} records',
  grid_count_new: '{n} records ({new} new)',
  grid_saved_row: 'Saved',
  grid_required: 'required',
  grid_new_row: 'New {name}',
  grid_counting: 'counting…',
  grid_count_failed: 'The number of records could not be read',
  grid_empty: 'empty',
  grid_loading_row: 'Row is loading',
  grid_closed: 'Closed',
  grid_closed_long: 'You may not see this',
  grid_more_closed: '+ closed record',
  grid_more_closed_long: 'and there are records you may not see',
  grid_other_person: 'Someone from another party',
  grid_yes: 'Yes',
  grid_no: 'No',
  grid_range: '{from} to {to}',
  grid_rows_inside: '{n} rows',
  grid_unshown: 'Cannot be shown here',
  grid_no_rows: 'There are no records in this table yet.',
  grid_failed: 'The rows could not be read.',
  grid_failed_further: 'The next rows could not be read.',
  grid_busy: 'The server is busy right now.',

  grid_later: 'Not filled in yet',
  grid_later_text:
    'This column is filled in from other records by itself. The program cannot work it out yet; an empty cell does not mean that the work was not done.',
  grid_group_open: '{group}: show all columns',
  grid_group_close: '{group}: show the main columns',
  grid_group_hint_open: 'space bar: all columns',
  grid_group_hint_close: 'space bar: main columns',

  grid_columns_in_sight: '{first}–{last} of {n} columns',
  grid_columns_before: 'One screen to the left',
  grid_columns_after: 'One screen to the right',
  grid_cell_now: '{column}: {value}',
  grid_heading_now: '{column} ({hint})',

  grid_history: 'History',
  grid_history_failed: 'The history could not be opened. Check your connection and try again.',

  grid_paste: 'Paste from Excel',
}
