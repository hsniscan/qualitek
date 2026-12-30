// Texts of changing the options of a list (decision 0031, "6b-4'ün tarifi", Parça C). A part of messages-design.ts,
// whose `sayDesign` says them. `**` stands around what is bold.

export const optionTr = {
  options_edit: 'Seçenekleri düzenle',
  options_tables: 'Bu liste **{n} tabloda** kullanılıyor: {tables}. Hepsinde birlikte değişir.',
  options_close: 'Kapat',
  options_close_name: '{name}: kapat',
  options_open: 'Aç',
  options_open_name: '{name}: aç',
  options_name: '{name} seçeneğinin adı',
  options_new: 'Yeni seçenek {n}',
  options_closed: 'Kapalı seçenekler',
  options_note: 'Kapatılan seçenek silinmez: eski kayıtlarda okunur, yeni kayıtta seçilemez.',
  options_kept: 'Kapatılamaz, şurada kullanılıyor:',
  options_only_names:
    'Bu listenin her seçeneği için ayrı bilgi tutuluyor. Burada yalnız adları değişir.',
  options_rules:
    'Yeni seçeneği yalnız bütün seçeneklere uyan kurallar kapsar. Başka kural gerekiyorsa “{tables}” tablosuna satır ekleyin.',
  options_told_closed: '{name} kapalı seçeneklere geçti.',
  options_told_opened: '{name} yeniden seçilebilir.',

  options_first_line: 'Yapıştırdığınızın yalnız ilk satırı yazıldı.',

  options_empty: 'Seçeneğin adını yazın.',
  options_same: 'Bir şey değiştirmediniz.',
  options_last_open: 'En az bir seçenek açık kalmalıdır.',
  options_limit: 'Bir listede en çok {n} seçenek olabilir.',
  options_taken: 'Bu ad “{name}” ile karışır.',
  options_taken_closed:
    'Bu ad kapalı seçeneklerde var (“{name}”). Yenisini eklemek yerine onu açın.',
  options_kept_now:
    'Şu anda kullanıldığı için kapatılamaz: {names}. Nerede kullanıldığı altında yazıyor.',
  options_lost:
    'Siz bakarken liste değişti. Şu seçeneklerde yaptığınız değişiklik artık geçerli değil: {names}.',

  options_renamed: 'Adı değişenler',
  options_renamed_one: '{was} → {name}',
  options_filled: '{n} kayıtta yeni adıyla okunur.',
  options_filled_one: '1 kayıtta yeni adıyla okunur.',
  options_filled_none: 'Hiçbir kayıtta yazılı değil.',
  options_heading: 'Sütun başlıklarında yeni adıyla okunur.',
  options_used_in: 'Şurada da kullanılıyor: {names}.',
  options_short: 'Kısa adı ({name}) kalkar.',
  options_added: 'Eklenen',
  options_turned_off: 'Kapanan',
  options_off_filled: '{n} kayıtta yazılı, orada okunmaya devam eder.',
  options_off_filled_one: '1 kayıtta yazılı, orada okunmaya devam eder.',
  options_off_text: 'Yeni kayıtta seçilemez. İstediğiniz zaman yeniden açabilirsiniz.',
  options_turned_on: 'Açılan',
  options_on_text: 'Yeni kayıtta yeniden seçilebilir.',
  options_changing_tables: 'Değişen tablolar',
  options_nothing_deleted: 'Girilmiş hiçbir bilgi silinmez.',
  options_agree: 'Herkes için kaydet',
  saving_options: 'Kaydediliyor…',

  options_changed: '“{name}” sütununun seçenekleri değişti.',
  options_last: 'Son değişiklik: “{name}” sütununun seçenekleri.',
  options_undone: '“{name}” sütununun seçenekleri eski haline döndü.',
  options_used:
    'Eklediğiniz seçenek kullanılmış, bu yüzden geri alınamaz. İsterseniz seçeneği kapatın.',
  options_undo_kept: 'Açtığınız seçenek kural tablosunda kullanılıyor, bu yüzden geri alınamaz.',
  options_unknown:
    'Sunucudan cevap gelmedi; seçeneklerin kaydedilip kaydedilmediği bilinmiyor. Yeniden basın: aynı değişiklik iki kez yapılmaz.',
  options_leave_title: 'Seçenekler kaydedilmedi',
  options_leave_text: 'Yaptığınız değişiklikten vazgeçilsin mi?',
  options_leave_unknown:
    'Seçeneklerin kaydedilip kaydedilmediği bilinmiyor. Kapatırsanız tabloya bakın.',
  options_locked: 'Bu tabloyu artık düzenleyemezsiniz. Seçenekler kaydedilmedi.',

  kept_rule_rows: '{name} ({n} satır)',
  kept_option_archived: 'Kaldırılmış sütunlar: {name}',
} as const

export const optionEn: Readonly<Record<keyof typeof optionTr, string>> = {
  options_edit: 'Edit options',
  options_tables: 'This list is used in **{n} tables**: {tables}. It changes in all of them.',
  options_close: 'Turn off',
  options_close_name: '{name}: turn off',
  options_open: 'Turn on',
  options_open_name: '{name}: turn on',
  options_name: 'Name of the option {name}',
  options_new: 'New option {n}',
  options_closed: 'Options turned off',
  options_note:
    'An option that is turned off is not deleted: old records still show it, new records cannot use it.',
  options_kept: 'It cannot be turned off. It is used in:',
  options_only_names:
    'Separate information is kept for each option of this list. Only the names can be changed here.',
  options_rules:
    'Only rules that apply to every option cover the new one. If it needs another rule, add a row to “{tables}”.',
  options_told_closed: '{name} is now among the options turned off.',
  options_told_opened: '{name} can be chosen again.',

  options_first_line: 'Only the first line of what you pasted was written.',

  options_empty: 'Type the name of the option.',
  options_same: 'You have not changed anything.',
  options_last_open: 'At least one option must stay on.',
  options_limit: 'A list can have at most {n} options.',
  options_taken: 'This name would be mistaken for “{name}”.',
  options_taken_closed:
    'An option that is turned off has this name (“{name}”). Turn it on instead of adding another one.',
  options_kept_now:
    'In use now, so it cannot be turned off: {names}. Where it is used is written under it.',
  options_lost:
    'The list was changed while you were looking. What you changed of these options no longer counts: {names}.',

  options_renamed: 'Renamed',
  options_renamed_one: '{was} → {name}',
  options_filled: '{n} records will show the new name.',
  options_filled_one: '1 record will show the new name.',
  options_filled_none: 'No record uses it.',
  options_heading: 'Column headings will show the new name.',
  options_used_in: 'Also used in: {names}.',
  options_short: 'Its short name ({name}) goes.',
  options_added: 'Added',
  options_turned_off: 'Turned off',
  options_off_filled: '{n} records use it and will still show it.',
  options_off_filled_one: '1 record uses it and will still show it.',
  options_off_text: 'New records cannot use it. You can turn it on again at any time.',
  options_turned_on: 'Turned on',
  options_on_text: 'New records can use it again.',
  options_changing_tables: 'Tables that change',
  options_nothing_deleted: 'Nothing that was entered is deleted.',
  options_agree: 'Save for everybody',
  saving_options: 'Saving…',

  options_changed: 'The options of “{name}” were changed.',
  options_last: 'Last change: the options of “{name}”.',
  options_undone: 'The options of “{name}” are as they were.',
  options_used:
    'The option you added has been used, so this cannot be undone. You can turn the option off instead.',
  options_undo_kept: 'The option you turned on is used in a rule table, so this cannot be undone.',
  options_unknown:
    'The server did not answer; it is not known whether the options were saved. Press again: the same change is not made twice.',
  options_leave_title: 'The options were not saved',
  options_leave_text: 'Discard what you changed?',
  options_leave_unknown:
    'It is not known whether the options were saved. If you close, look at the table.',
  options_locked: 'You can no longer edit this table. The options were not saved.',

  kept_rule_rows: '{name} ({n} rows)',
  kept_option_archived: 'Columns that were taken away: {name}',
}
