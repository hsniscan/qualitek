// Texts of "Son işlemler" (decisions 0029 §6, 0034 §9). Part of messages.ts, which is the only place that reads this file.

export const operationsTr = {
  operations_heading: 'Son işlemler',
  operations_list_heading: 'Birden çok kaydı değiştirenler',
  operations_intro:
    'Çok sayıda kaydı birden değiştiren işlemler, en yenisi üstte. Tek hücrede yapılan değişiklikler satırın geçmişindedir. Tabloda yazıp onaya gönderdiğiniz değer buradan geri alınmaz; onu tablonun üstündeki "Önerilerim"den geri çekin.',
  operations_none: 'Henüz böyle bir işlem yok.',
  operations_older: 'Daha eskileri göster',
  operations_older_pending: 'Okunuyor…',

  operation_import: 'Excel yüklemesi',
  operation_import_file: 'Excel yüklemesi: {file}',
  operation_bulk_edit: 'Toplu değişiklik',
  operation_rule_apply: 'Kuralların uygulanması',
  operation_revert: 'Geri alma',
  operation_other: 'Başka bir işlem',
  operation_by_other: 'Başka bir kişi',
  operation_by_nobody: 'Artık projede olmayan bir kişi',
  operation_records_one: '1 kayıt',
  operation_records_other: '{n} kayıt',
  operation_run_opened: '{n} yeni',
  operation_run_changed: '{n} değişen',
  operation_run_refused: '{n} yazılmayan',
  operation_run_part: '{n} / {m} yazıldı',
  operation_run_nothing: 'yalnız taraf açıldı, kayıt yazılmadı',

  operation_reverted: 'Geri alındı',
  operation_run_writing: 'Yazılıyor',
  operation_run_half: 'Yarım kaldı',
  operation_run_done: 'Bitti',
  operation_run_stopped: 'Durduruldu',
  operation_run_undoing: 'Geri alınıyor',
  operation_run_undoing_half: 'Geri alma yarım kaldı',

  operation_undo: 'Geri al',
  operation_close: 'Kapat',
  operation_undo_pending: 'Geri alınıyor…',
  operation_undo_title: 'Bu işlem geri alınsın mı?',
  operation_undo_text:
    'Kayıtlar işlemden önceki hallerine döner. Sonradan değişen kayıtlar olduğu gibi kalır.',
  operation_undone_one: '1 kayıt geri alındı.',
  operation_undone_other: '{n} kayıt geri alındı.',
  operation_undone_none: 'Hiçbir kayıt geri alınmadı.',
  operation_undone_lost: 'İşlem geri alındı.',
  operation_kept_one:
    '1 kayıt bütünüyle geri alınmadı: sonradan değişmiş ya da eski hali artık uymuyor.',
  operation_kept_other:
    '{n} kayıt bütünüyle geri alınmadı: sonradan değişmişler ya da eski halleri artık uymuyor.',
  operation_already_reverted: 'Bu işlem zaten geri alınmış.',
  operation_not_open: 'Bu işlem artık size açık değil, buradan geri alamazsınız.',
  operation_forbidden: 'Bu işlemdeki kayıtların hepsini değiştirme yetkiniz yok. Geri alınmadı.',
  operation_linked:
    'İşlemin açtığı bir kayda sonradan başka bir kayıt bağlanmış ve onu silme yetkiniz yok. Geri alınmadı.',
} as const

export const operationsEn: Record<keyof typeof operationsTr, string> = {
  operations_heading: 'Recent operations',
  operations_list_heading: 'Changes of many records',
  operations_intro:
    'Operations that changed many records at once, the newest first. A change of a single cell is in the history of its row. A value you typed in a table and sent for approval is not undone here; take it back under "My proposals" over the table.',
  operations_none: 'There is no such operation yet.',
  operations_older: 'Show older ones',
  operations_older_pending: 'Reading…',

  operation_import: 'Excel upload',
  operation_import_file: 'Excel upload: {file}',
  operation_bulk_edit: 'Change of many records',
  operation_rule_apply: 'Rules applied',
  operation_revert: 'Undo',
  operation_other: 'Another operation',
  operation_by_other: 'Another person',
  operation_by_nobody: 'Somebody who has left the project',
  operation_records_one: '1 record',
  operation_records_other: '{n} records',
  operation_run_opened: '{n} new',
  operation_run_changed: '{n} changed',
  operation_run_refused: '{n} not written',
  operation_run_part: '{n} / {m} written',
  operation_run_nothing: 'only a party was added, no record written',

  operation_reverted: 'Undone',
  operation_run_writing: 'Writing',
  operation_run_half: 'Unfinished',
  operation_run_done: 'Finished',
  operation_run_stopped: 'Stopped',
  operation_run_undoing: 'Being undone',
  operation_run_undoing_half: 'Undo unfinished',

  operation_undo: 'Undo',
  operation_close: 'Close',
  operation_undo_pending: 'Undoing…',
  operation_undo_title: 'Undo this operation?',
  operation_undo_text:
    'The records go back to what they were before it. Records changed since then stay as they are.',
  operation_undone_one: '1 record was undone.',
  operation_undone_other: '{n} records were undone.',
  operation_undone_none: 'No record was undone.',
  operation_undone_lost: 'The operation was undone.',
  operation_kept_one:
    '1 record was not undone in full: it was changed since, or what it was does not fit any more.',
  operation_kept_other:
    '{n} records were not undone in full: they were changed since, or what they were does not fit any more.',
  operation_already_reverted: 'This operation has already been undone.',
  operation_not_open: 'This operation is no longer open to you, so you cannot undo it here.',
  operation_forbidden: 'You may not change all the records of this operation. Nothing was undone.',
  operation_linked:
    'Another record was linked to one that this operation opened, and you may not delete it. Nothing was undone.',
}
