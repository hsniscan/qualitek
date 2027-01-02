import type { Locale } from '../../messages.ts'

// What is said of "Undo" and "Redo" (decision 0029, sections 2 to 4 and 8); read with the table, as
// messages-cells.ts. What goes behind {place} begins with a small letter: "Geri alınmadı. W07, WPS: ...".

export const undoTr = {
  undo: 'Geri al',
  redo: 'Yinele',
  undo_keys: 'Geri al, Ctrl+Z',
  redo_keys: 'Yinele, Ctrl+Y',
  undoing: 'Geri alınıyor',
  redoing: 'Yineleniyor',
  undo_waits: 'Bağlantı yok: geri alma bekliyor',
  redo_waits: 'Bağlantı yok: yineleme bekliyor',

  undone: 'Geri alındı.',
  redone: 'Yinelendi.',
  not_undone: 'Geri alınmadı.',
  not_redone: 'Yinelenmedi.',
  column_change: '{column}: {from} → {to}',
  values: '{n} değer',
  record_changed: '{row} kaydedildi.',
  record_changed_unnamed: 'Yazdıklarınız kaydedildi.',
  with_reason: '{place}: {reason}',
  row_deleted: '{row} satırı silindi.',
  row_deleted_unnamed: 'Açtığınız satır silindi.',
  deleted_unnamed: 'Kayıt silindi.',
  other_deleted: '{row} silindi.',
  other_back: '{row} geri geldi.',
  row_back: '{row} satırı geri geldi.',
  row_back_unnamed: 'Sildiğiniz satır geri geldi.',
  moved_back_unnamed: 'Kayıt geri geldi.',

  ask: '{row} silinsin mi?',
  ask_unnamed: 'Kayıt silinsin mi?',
  ask_text:
    'Son yaptığınız, {row} satırını açmaktı. Geri alırsanız kayıt bütün hücreleriyle silinir.',
  ask_text_unnamed:
    'Son yaptığınız, yeni bir satır açmaktı. Geri alırsanız kayıt bütün hücreleriyle silinir.',
  ask_text_other: 'Son yaptığınız, {row} numaralı kaydı açmaktı ({type}). Geri alırsanız silinir.',
  ask_text_deletion:
    'Geri aldığınız silmeyi yineliyorsunuz. {row} bütün bilgileriyle yeniden silinir.',
  ask_text_deletion_unnamed:
    'Geri aldığınız silmeyi yineliyorsunuz. Kayıt bütün bilgileriyle yeniden silinir.',
  ask_text_return:
    'Son yaptığınız, silinmiş {row} kaydını geri getirmekti. Geri alırsanız kayıt yeniden silinir.',
  ask_text_return_unnamed:
    'Son yaptığınız, silinmiş bir kaydı geri getirmekti. Geri alırsanız kayıt yeniden silinir.',
  ask_cell: 'Yalnız bir hücresi yanlışsa silmeyin: hücreye gidip üstüne yazın.',
  ask_final: 'Silineni kendiniz geri getiremezsiniz.',
  ask_maybe_final: 'Silineni geri getiremeyebilirsiniz.',
  ask_yes: 'Kaydı sil',
  ask_no: 'Vazgeç',

  changed: 'siz yazdıktan sonra değişti.',
  changed_now: 'siz yazdıktan sonra değişti, şimdi {value}.',
  changed_empty: 'siz yazdıktan sonra değişti, şimdi boş.',
  changed_redo: 'siz geri aldıktan sonra değişti.',
  changed_now_redo: 'siz geri aldıktan sonra değişti, şimdi {value}.',
  changed_empty_redo: 'siz geri aldıktan sonra değişti, şimdi boş.',
  instead: '{what}; {now}.',
  what_typed: 'yazdığınız değer kaldırıldı',
  what_emptied: 'hücreyi boşaltmıştınız',
  now_ruled: 'şimdi kuralın değeri duruyor: {value}',
  now_ruled_empty: 'hücre şimdi boş, kuraldan gelen bir değer yok',
  now_other: 'hücrede şimdi şu var: {value}',
  now_empty: 'hücre şimdi boş',
  changed_opening: 'sizden sonra bu kayıtta değişiklik yapıldı, silinmedi.',
  changed_deletion: 'bu kayıt sizden sonra geri getirilmiş ya da değişmiş.',
  linked: 'başka bir kayıt ona bağlı, silinmedi.',
  record_deleted: 'bu kayıt silinmiş.',
  not_found: 'bu kayıt artık size açık değil.',
  key_taken: 'eski numara artık başka bir kayıtta.',
  key_taken_redo: 'bu numara artık başka bir kayıtta.',
  target_deleted: 'eski değerdeki kayıt silinmiş.',
  target_deleted_redo: 'yazdığınız değerdeki kayıt silinmiş.',
  target_deleted_return: 'bağlı olduğu kayıt silinmiş.',
  does_not_fit: 'eski değer tablonun bugünkü kurallarına uymuyor.',
  does_not_fit_redo: 'yazdığınız değer tablonun bugünkü kurallarına uymuyor.',
  too_many_dependents: 'bu numaraya çok fazla kayıt bağlı.',
  type_not_ready: 'bu tablonun tanımında bir sorun var; şimdilik yazılamaz.',
  time_zone_unknown: 'projenin saat dilimi tanınmıyor; proje yöneticisine söyleyin.',
  forbidden: 'bunu geri alma yetkiniz yok.',
  forbidden_redo: 'bunu yineleme yetkiniz yok.',
  forbidden_opening: 'yetkiniz yok ya da kayıtta sizden sonra değişiklik yapıldı.',
  already_reverted: 'zaten geri alınmış.',
  already_reverted_redo: 'zaten yinelenmiş.',
  not_revertible: 'bu işlem buradan geri alınamaz.',
  not_revertible_redo: 'bu işlem buradan yinelenemez.',
  program_error: 'programda bir hata oldu.',
  write_unknown: 'kaydedilip kaydedilmediği bilinmiyor.',
  place_renamed: 'yerin adı değişti; geri alınmadı. Gerekiyorsa değeri hücreye yazın.',
  place_renamed_redo: 'yerin adı değişti; yinelenmedi. Gerekiyorsa değeri hücreye yazın.',
  no_longer: 'bu arada değişti; geri alınacak bir şey kalmadı.',
  no_longer_redo: 'bu arada değişti; yinelenecek bir şey kalmadı.',

  undo_unknown: 'geri alınıp alınmadığı bilinmiyor.',
  redo_unknown: 'yinelenip yinelenmediği bilinmiyor.',
  row_unsaved_here:
    'Bu satır henüz kaydedilmedi. Hücrenin üstüne yazın ya da “Satırdan vazgeç” düğmesine basın.',
  row_unsaved: '{row} satırı henüz kaydedilmedi.',
  row_unsaved_unnamed: 'Yeni satır henüz kaydedilmedi.',
  opening: 'Geri alınmadı. {row} satırı bu arada kaydedildi; silmek istiyorsanız yeniden basın.',
  opening_unnamed:
    'Geri alınmadı. Yeni satır bu arada kaydedildi; silmek istiyorsanız yeniden basın.',
  opening_unsure: 'Son eklediğiniz kaydın kaydedilip kaydedilmediği bilinmiyor, tabloya bakın.',
  deletion_unsure: '{row} kaydının silinip silinmediği bilinmiyor, tabloya bakın.',
  deletion_unsure_unnamed: 'Son sildiğiniz kaydın silinip silinmediği bilinmiyor, tabloya bakın.',
  return_unsure: '{row} kaydının geri gelip gelmediği bilinmiyor, tabloya bakın.',
  return_unsure_unnamed: 'Son geri getirdiğiniz kaydın gelip gelmediği bilinmiyor, tabloya bakın.',
  gone_before: '{row} zaten silinmiş ya da size artık açık değil.',
  gone_before_unnamed: 'Kayıt zaten silinmiş ya da size artık açık değil.',
  returning: '{row} geri getiriliyor…',
  returning_unnamed: 'Kayıt geri getiriliyor…',
  deleting: '{row} siliniyor…',
  deleting_unnamed: 'Kayıt siliniyor…',
  still_in_bin:
    '{row} henüz geri gelmedi: cevap gelmedi, az önce bakıldığında silinmişler arasındaydı.',
  still_in_bin_unnamed:
    'Kayıt henüz geri gelmedi: cevap gelmedi, az önce bakıldığında silinmişler arasındaydı.',
  returned_before: '{row} bu arada geri getirilmiş.',
  returned_before_unnamed: 'Kayıt bu arada geri getirilmiş.',
  back_unanswered:
    '{row} geri geldi ama buradan geri alınamaz. Silmek için “Satır işlemleri”ni kullanın.',
  back_unanswered_unnamed:
    'Kayıt geri geldi ama buradan geri alınamaz. Silmek için “Satır işlemleri”ni kullanın.',
  not_returned: '{row} geri getirilemedi. “Silinenler”den yeniden deneyin.',
  not_returned_unnamed: 'Kayıt geri getirilemedi. “Silinenler”den yeniden deneyin.',
  not_returned_many: '{n} kayıt geri getirilemedi. “Silinenler”den bakın.',
  return_unsure_many:
    '{n} kayıt geri gelmedi ya da gelip gelmediği bilinmiyor. “Silinenler”e ve tabloya bakın.',
  still_there: '{row} henüz silinmedi: cevap gelmedi, az önce bakıldığında kayıt duruyordu.',
  still_there_unnamed:
    'Kayıt henüz silinmedi: cevap gelmedi, az önce bakıldığında yerinde duruyordu.',
  not_deleted: '{row} silinmedi. Nedenini görmek için yeniden silmeyi deneyin.',
  not_deleted_unnamed: 'Kayıt silinmedi. Nedenini görmek için yeniden silmeyi deneyin.',
  changing: '{row} kaydediliyor…',
  changing_unnamed: 'Yazdıklarınız kaydediliyor…',
  change_unsure:
    '{row} kaydına yazdıklarınızın kaydedilip kaydedilmediği bilinmiyor, tabloya bakın.',
  change_unsure_unnamed: 'Son yazdıklarınızın kaydedilip kaydedilmediği bilinmiyor, tabloya bakın.',
  change_unsure_more:
    '{row} kaydına ilk yazdıklarınızın kaydedilip kaydedilmediği bilinmiyor, tabloya bakın. Sonra yazdıklarınız kaydedilmedi.',
  change_unsure_more_unnamed:
    'İlk yazdıklarınızın kaydedilip kaydedilmediği bilinmiyor, tabloya bakın. Sonra yazdıklarınız kaydedilmedi.',
  not_changed: '{row} kaydına yazdıklarınız kaydedilmedi. “Değiştir” ile yeniden yazın.',
  not_changed_unnamed: 'Son yazdıklarınız kaydedilmedi. “Değiştir” ile yeniden yazın.',
  judged_right: '“Doğru” dendi.',
  judged_open: 'onay kaldırıldı.',
  changed_judged: 'onay sizden sonra değişti.',
  approving: 'kaydediliyor…',
  approval_unsure: 'bağlantı yok, kaydedilip kaydedilmediği bilinmiyor. Düğmeye yeniden basın.',
  approval_changed: 'kayıt bu arada değişti, bir şey yapılmadı. Değere yeniden bakın.',
  approval_forbidden: 'bu değeri onaylama yetkiniz yok.',
  approval_gone: 'kayıt silinmiş ya da artık size açık değil.',
  approval_busy: 'sunucu şu an yoğun, bir şey yapılmadı. Biraz sonra yeniden basın.',
  approval_failed: 'programda bir sorun oldu, bir şey yapılmadı.',
  doubt_gone: 'bu değer artık kontrol listesinde değil, yapılacak bir şey yok.',
  none: 'Bu tabloda geri alınacak değişikliğiniz yok. Eski değişiklikler satırın geçmişindedir.',
  none_redo: 'Bu tabloda yinelenecek bir şey yok.',
  box_open: 'Önce açık hücredeki yazınızı Enter ile bitirin ya da Esc ile bırakın.',
  rules_applying: 'Kurallar kayıtlara uygulanıyor; bitince geri alabilirsiniz.',
  rules_undoing: 'Kuralların değiştirdiği kayıtlar geri alınıyor…',
  rules_unsure:
    'Geri alınmadı. Kurallar uygulandı mı bilinmiyor; önce üstteki “Yeniden dene”ye basın.',
  rules_lost:
    'Geri alınmadı. Kurallar uygulandı mı bilinmiyor; kayıtlarda kuralların doldurduğu değerlere bakın.',
  rules_undo_unsure: 'Kayıtlar geri alındı mı bilinmiyor; önce üstteki “Yeniden dene”ye basın.',
  rules_undo_lost: 'Kayıtlar geri alındı mı bilinmiyor; bir daha “Geri al”a basın.',
  rules_busy: 'Geri alınmadı. Üstteki şeritte başka bir iş bitmedi; bitince yeniden basın.',
  rules_again: 'Yinelenmedi. Kuralları yeniden uygulamak için üstteki “Uygula”ya basın.',
  rules_none_left: 'Geri alınmadı. Kuralların değiştirdiği kayıtlar sonradan değişmiş.',
  rules_before: 'Geri alınmadı. Kuralların değiştirdiği kayıtlar daha önce geri alınmış.',
  rules_refused: 'Geri alınmadı. Kuralların değiştirdiği kayıtları geri alamıyorsunuz.',
  rules_nothing_done: 'Geri alınmadı, hiçbir kayıt değişmedi. Nedeni üstteki şeritte yazıyor.',
  bound:
    'Geri alınmadı. Son yaptığınız toplu bağlama; onu “Son işlemler” sayfasından geri alabilirsiniz.',
  accepted:
    'Geri alınmadı. Son yaptığınız, bekleyen değerlerin onayı; onu “Son işlemler” sayfasından geri alabilirsiniz.',
  withdrawal:
    'Geri alınmadı. Son yaptığınız, önerinizi geri çekmekti. Yeniden önermek için değeri hücreye yazın.',
  rules_undone: 'Kuralların değiştirdiği kayıtlar geri alındı.',
  rules_undone_some:
    'Kuralların değiştirdiği kayıtlar geri alındı; sonradan değişen {n} kayıt tam geri dönmedi.',
  passed_one: 'Sonraki basışınız da işlenmedi.',
  passed_over: 'Sonraki {n} basışınız da işlenmedi.',
} as const

export type UndoMessageKey = keyof typeof undoTr

export const undoEn: Readonly<Record<UndoMessageKey, string>> = {
  undo: 'Undo',
  redo: 'Redo',
  undo_keys: 'Undo, Ctrl+Z',
  redo_keys: 'Redo, Ctrl+Y',
  undoing: 'Undoing',
  redoing: 'Redoing',
  undo_waits: 'No connection: the undo is waiting',
  redo_waits: 'No connection: the redo is waiting',

  undone: 'Undone.',
  redone: 'Redone.',
  not_undone: 'Not undone.',
  not_redone: 'Not redone.',
  column_change: '{column}: {from} → {to}',
  values: '{n} values',
  record_changed: '{row} was saved.',
  record_changed_unnamed: 'What you typed was saved.',
  with_reason: '{place}: {reason}',
  row_deleted: 'Row {row} was deleted.',
  row_deleted_unnamed: 'The row you opened was deleted.',
  deleted_unnamed: 'The record was deleted.',
  other_deleted: '{row} was deleted.',
  other_back: '{row} is back.',
  row_back: 'Row {row} is back.',
  row_back_unnamed: 'The row you deleted is back.',
  moved_back_unnamed: 'The record is back.',

  ask: 'Delete {row}?',
  ask_unnamed: 'Delete the record?',
  ask_text:
    'The last thing you did was open row {row}. If you undo it, the record is deleted with all its cells.',
  ask_text_unnamed:
    'The last thing you did was open a new row. If you undo it, the record is deleted with all its cells.',
  ask_text_other: 'The last thing you did was open {row} ({type}). If you undo it, it is deleted.',
  ask_text_deletion:
    'You are redoing a deletion that you had undone. {row} is deleted again with all it holds.',
  ask_text_deletion_unnamed:
    'You are redoing a deletion that you had undone. The record is deleted again with all it holds.',
  ask_text_return:
    'The last thing you did was bring back {row}, which was deleted. If you undo it, it is deleted again.',
  ask_text_return_unnamed:
    'The last thing you did was bring back a deleted record. If you undo it, it is deleted again.',
  ask_cell: 'If only one cell is wrong, do not delete it: go to the cell and type over it.',
  ask_final: 'You cannot bring it back yourself.',
  ask_maybe_final: 'You may not be able to bring it back.',
  ask_yes: 'Delete the record',
  ask_no: 'Cancel',

  changed: 'changed after you typed it.',
  changed_now: 'changed after you typed it, now {value}.',
  changed_empty: 'changed after you typed it, now empty.',
  changed_redo: 'changed after you undid it.',
  changed_now_redo: 'changed after you undid it, now {value}.',
  changed_empty_redo: 'changed after you undid it, now empty.',
  instead: '{what}; {now}.',
  what_typed: 'what you typed was removed',
  what_emptied: 'you had emptied the cell',
  now_ruled: 'the value of the rule stands there now: {value}',
  now_ruled_empty: 'the cell is empty now, no value comes from a rule',
  now_other: 'the cell now has: {value}',
  now_empty: 'the cell is empty now',
  changed_opening: 'this record was changed after you, so it was not deleted.',
  changed_deletion: 'this record was brought back or changed after you.',
  linked: 'another record is linked to it, so it was not deleted.',
  record_deleted: 'this record was deleted.',
  not_found: 'this record is no longer open to you.',
  key_taken: 'another record has the old number now.',
  key_taken_redo: 'another record has this number now.',
  target_deleted: 'the record of the old value was deleted.',
  target_deleted_redo: 'the record you had entered was deleted.',
  target_deleted_return: 'the record it is linked to was deleted.',
  does_not_fit: 'the old value does not fit the rules the table has today.',
  does_not_fit_redo: 'the value you typed does not fit the rules the table has today.',
  too_many_dependents: 'too many records depend on this number.',
  type_not_ready:
    'something is wrong in the definition of this table; it cannot be written for now.',
  time_zone_unknown: 'the time zone of the project is not known; tell the project manager.',
  forbidden: 'you are not allowed to undo this.',
  forbidden_redo: 'you are not allowed to redo this.',
  forbidden_opening: 'you are not allowed to, or the record was changed after you.',
  already_reverted: 'it has been undone already.',
  already_reverted_redo: 'it has been redone already.',
  not_revertible: 'this cannot be undone here.',
  not_revertible_redo: 'this cannot be redone here.',
  program_error: 'something went wrong in the program.',
  write_unknown: 'nobody knows whether it was saved.',
  place_renamed:
    'the place has another name now; nothing was undone. Type the value if it is needed.',
  place_renamed_redo:
    'the place has another name now; nothing was redone. Type the value if it is needed.',
  no_longer: 'it has changed meanwhile; there is nothing left to undo.',
  no_longer_redo: 'it has changed meanwhile; there is nothing left to redo.',

  undo_unknown: 'nobody knows whether it was undone.',
  redo_unknown: 'nobody knows whether it was redone.',
  row_unsaved_here: 'This row is not saved yet. Type over the cell, or press “Discard the row”.',
  row_unsaved: 'Row {row} is not saved yet.',
  row_unsaved_unnamed: 'The new row is not saved yet.',
  opening: 'Not undone. Row {row} was saved meanwhile; press again if you want to delete it.',
  opening_unnamed:
    'Not undone. The new row was saved meanwhile; press again if you want to delete it.',
  opening_unsure:
    'Nobody knows whether the record you added last was saved; look for it in the table.',
  deletion_unsure: 'Nobody knows whether {row} was deleted; look for it in the table.',
  deletion_unsure_unnamed:
    'Nobody knows whether the record you deleted last is gone; look for it in the table.',
  return_unsure: 'Nobody knows whether {row} is back; look for it in the table.',
  return_unsure_unnamed:
    'Nobody knows whether the record you brought back last is there; look for it in the table.',
  gone_before: '{row} is deleted already, or no longer open to you.',
  gone_before_unnamed: 'The record is deleted already, or no longer open to you.',
  returning: 'Restoring {row}…',
  returning_unnamed: 'Restoring the record…',
  deleting: 'Deleting {row}…',
  deleting_unnamed: 'Deleting the record…',
  still_in_bin:
    '{row} is not back yet: there was no answer, and a moment ago it was still among the deleted ones.',
  still_in_bin_unnamed:
    'The record is not back yet: there was no answer, and a moment ago it was still among the deleted ones.',
  returned_before: '{row} has been restored in the meantime.',
  returned_before_unnamed: 'The record has been restored in the meantime.',
  back_unanswered:
    '{row} is back, but that cannot be undone from here. To delete it, use “Row actions”.',
  back_unanswered_unnamed:
    'The record is back, but that cannot be undone from here. To delete it, use “Row actions”.',
  not_returned: '{row} could not be restored. Try again from “Deleted”.',
  not_returned_unnamed: 'The record could not be restored. Try again from “Deleted”.',
  not_returned_many: '{n} records could not be restored. Look in “Deleted”.',
  return_unsure_many:
    '{n} records are not back, or nobody knows whether they are. Look in “Deleted” and at the table.',
  still_there:
    '{row} is not deleted yet: no answer came, and the record was still there a moment ago.',
  still_there_unnamed:
    'The record is not deleted yet: no answer came, and it was still there a moment ago.',
  not_deleted: '{row} was not deleted. Try to delete it again to see why.',
  not_deleted_unnamed: 'The record was not deleted. Try to delete it again to see why.',
  changing: '{row} is being saved…',
  changing_unnamed: 'What you typed is being saved…',
  change_unsure: 'It is not known whether what you typed into {row} was saved, look at the table.',
  change_unsure_unnamed:
    'It is not known whether what you typed last was saved, look at the table.',
  change_unsure_more:
    'It is not known whether what you typed into {row} first was saved, look at the table. What you typed after it was not saved.',
  change_unsure_more_unnamed:
    'It is not known whether what you typed first was saved, look at the table. What you typed after it was not saved.',
  not_changed: 'What you typed into {row} was not saved. Type it again with “Edit”.',
  not_changed_unnamed: 'What you typed last was not saved. Type it again with “Edit”.',
  judged_right: 'marked as correct.',
  judged_open: 'no longer marked as correct.',
  changed_judged: 'it was marked again after you.',
  approving: 'it is being saved…',
  approval_unsure: 'no connection, nobody knows whether it was saved. Press the button again.',
  approval_changed: 'the record changed meanwhile, nothing was done. Look at the value again.',
  approval_forbidden: 'you are not allowed to mark this value as correct.',
  approval_gone: 'the record was deleted, or is not open to you any more.',
  approval_busy: 'the server is busy, nothing was done. Press again in a moment.',
  approval_failed: 'something went wrong in the program, nothing was done.',
  doubt_gone: 'this value is not to be checked any more, there is nothing to do.',
  none: 'There is no change of yours to undo in this table. Older changes are in the history of the row.',
  none_redo: 'There is nothing to redo in this table.',
  box_open: 'Finish what you are typing in the open cell with Enter first, or leave it with Esc.',
  rules_applying: 'The rules are being applied to the records; you can undo that when it is done.',
  rules_undoing: 'Undoing what the rules changed…',
  rules_unsure:
    'Not undone. It is not known whether the rules were applied; first press “Try again” in the strip above.',
  rules_lost:
    'Not undone. It is not known whether the rules were applied; look at the values the rules fill in.',
  rules_undo_unsure:
    'It is not known whether the records were changed back; first press “Try again” in the strip above.',
  rules_undo_lost: 'It is not known whether the records were undone; press “Undo” once more.',
  rules_busy:
    'Not undone. Something else in the strip above is not finished; press again when it is.',
  rules_again: 'Not redone. To apply the rules again, press “Apply” in the strip above.',
  rules_none_left: 'Not undone. The records the rules changed were changed again since.',
  rules_before: 'Not undone. What the rules changed has been undone already.',
  rules_refused: 'Not undone. You cannot undo what the rules changed.',
  rules_nothing_done: 'Not undone, no record was changed. The strip above says why.',
  bound:
    'Not undone. What you did last was to link many cells at once; undo that under “Recent operations”.',
  accepted:
    'Not undone. What you did last was to accept values that waited; undo that under “Recent operations”.',
  withdrawal:
    'Not undone. What you did last was to take your proposal back. To propose it again, type the value into the cell.',
  rules_undone: 'What the rules changed was undone.',
  rules_undone_some:
    'What the rules changed was undone; records changed since and not restored completely: {n}.',
  passed_one: 'The press after it was not carried out either.',
  passed_over: 'The {n} presses after it were not carried out either.',
}

const MESSAGES: Readonly<Record<Locale, Readonly<Record<UndoMessageKey, string>>>> = {
  tr: undoTr,
  en: undoEn,
}
export const undoText = (
  locale: Locale,
  key: UndoMessageKey,
  params: Readonly<Record<string, string | number>> = {},
): string =>
  MESSAGES[locale][key].replace(/\{(\w+)\}/g, (whole, name: string) =>
    String(params[name] ?? whole),
  )
