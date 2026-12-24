import type { Locale } from '../../messages.ts'

// Texts of the window that takes what is copied from a worksheet (decision 0027). Not part of messages.ts: they come
// with the window. The names of columns come from the definition, and stand by themselves ("Spool: …"), so that no
// ending is ever put to them.

export const pasteTr = {
  title: 'Excel’den yapıştır',
  close: 'Kapat',
  cancel: 'Vazgeç',

  box_steps:
    'Excel’de satırları seçip Ctrl+C ile kopyalayın. Sonra bu pencereye dönüp Ctrl+V tuşlarına basın.',
  box_number: 'Kayıtları numaraları buldurur. Şu sütunları da seçin: {names}.',
  box_headings: 'Başlık satırını da seçerseniz adı aynı olan sütunlar kendiliğinden eşlenir.',
  box_label: 'Buraya Ctrl+V',
  box_safe:
    'Bu sürüm yalnız Excel’inizi nasıl okuduğunu gösterir; hiçbir şey yazmaz. Kopyaladığınız bölüm saklanmaz ve hiçbir yere gönderilmez.',

  one_cell:
    'Tek bir hücre kopyaladınız. Numara sütunlarıyla birlikte en az iki hücre seçip yeniden kopyalayın.',
  refused_empty: 'Kopyalanan bölümde yazı yok. Excel’de hücreleri seçip yeniden kopyalayın.',
  refused_too_long: 'Kopyalanan bölüm çok büyük. Excel’de daha az satır seçip yeniden kopyalayın.',
  refused_too_many_rows:
    '{count} satır kopyaladınız. Bir seferde en çok {most} satır okunur; hiçbiri okunmadı. Daha az satır seçip yeniden kopyalayın.',
  refused_too_many_columns:
    '{count} sütun kopyaladınız. Bir seferde en çok {most} sütun okunur; hiçbiri okunmadı.',
  refused_uneven_rows:
    'Kopyalanan bölümün sütunları tutmuyor; hiçbir hücre okunmadı. İçinde sekme olan bir hücre olabilir: onu düzeltip yeniden kopyalayın.',
  refused_unclear_quotes:
    'Kopyalanan bölümde, içinde birden çok satır (Alt+Enter) ya da tırnak işareti (") olan bir hücre var ve bu hücrenin nerede bittiği belli değil. Değerler yan sütuna kaymasın diye hiçbir hücre okunmadı. Excel’de o hücreyi tek satıra indirin ya da tırnağını silin, sonra yeniden kopyalayın.',
  rows_empty: 'Başlığın altında satır yok. Başka bir başlık seçin ya da yeniden kopyalayın.',

  copied: '{rows} satır ve {columns} sütun kopyaladınız. Her soru bir kez sorulur.',
  nothing_written: 'Hiçbir şey yazılmadı.',
  question: '{n}. {title}',
  mapping_title: 'Hangi sütun nereye yazılsın?',
  heading_rows: 'Başlık',
  heading_rows_0: 'Başlık satırı yok',
  heading_rows_1: 'İlk satır başlık',
  heading_rows_2: 'İlk iki satır başlık',

  number_title: 'Numara sütunları',
  number_found: '{name}: {heading}',
  number_open: '{name}: seçilmedi',
  number_not_in_sheet: '{name}: Excel’de yok',
  number_missing:
    'Satırların hangi kayıt olduğu belli değil. Aşağıda şu sütunları seçin: {names}. Kopyalamadıysanız Excel’de onları da seçip kopyalayın ve bu pencerede yeniden Ctrl+V tuşlarına basın.',
  number_not_said: 'Aşağıda bu sütunu seçin ya da Excel’inizde olmadığını işaretleyin: {names}.',
  kept_block: 'Yapıştırdığınız yeni bölüm okunmadı, ekranda önceki bölüm duruyor. {why}',
  number_none: 'Bu tablodaki kayıtların numarası yok; bu tabloya yapıştırılamaz.',

  sheet_heading: 'Excel’deki başlık',
  sheet_first: 'İlk değer',
  program_column: 'Programdaki sütun',
  sheet_column: '{n}. sütun',
  goes_to: '{heading}: programdaki sütun',
  goes_nowhere: 'Yazılmasın',
  taken: '{name} (başka sütunda seçili)',
  number_column: 'numara sütunu',
  origin_name: 'Adı aynı',
  origin_before: 'Önceki yapıştırmadaki gibi',
  origin_person: 'Siz seçtiniz',
  origin_nowhere: 'Yazılmaz',
  why_no_heading: 'Başlığı yok. Siz seçin.',
  why_no_such_column: 'Bu adda yazabileceğiniz bir sütun yok. Siz seçin.',
  why_twice_in_sheet: 'Bu ad Excel’de birden çok kez var. Siz seçin.',
  why_twice_in_table: 'Programda bu adda birden çok sütun var. Siz seçin.',
  why_not_writable: 'Bu sütuna yazamazsınız, atlanır.',
  why_under_another: 'Üstündeki başlık programdakinden farklı. Siz seçin.',
  other_measure: 'Başlıkta {measure} yazıyor; bu sütunun birimi {unit}.',

  ask_date: '{names}: {samples} hangi gün?',
  order_day: 'Önce gün',
  order_month: 'Önce ay',
  order_year: 'Önce yıl',
  no_day: 'Böyle bir gün yok',
  order_contradicted: 'Sütunda buna uymayan hücre var.',
  order_suggested: 'Sütundaki öteki hücreler böyle okunuyor.',
  order_years: 'Yıllar {first} ile {last} arasında.',
  order_year_only: 'Yıl {first}.',
  ask_decimal: '{names}: {samples} hangi sayı?',
  decimal_comma: 'Ondalık işareti virgül.',
  decimal_point: 'Ondalık işareti nokta.',
  ask_percent: '{names}: {samples} ne demek?',
  percent_share: 'Oran olarak yazılmış.',
  percent_written: 'Yüzdenin kendisi yazılmış.',
  ask_nothing: 'Şöyle yazan {count} hücre var: {words}. Boş mu demek?',
  nothing_empty: 'Evet, boş',
  nothing_empty_help: 'Hücre boş sayılır; programdaki değer silinmez.',
  nothing_written_choice: 'Hayır',
  nothing_written_help: 'Yazıldığı gibi okunur.',
  ask_empty_part: '{name}: {count} satırda boş. Neden?',
  part_above: 'Birleştirilmiş hücre',
  part_above_help: 'Üstteki değer geçerli. Önizlemede işaretlenir.',
  part_none: 'Bu satırlarda yok',
  part_none_help: 'Kaydın numarasında bu bilgi boş kalır.',
  part_leave: 'Bu satırları yazma',
  part_leave_help: 'Öteki satırlar okunur.',
  skip: 'Bu sütunu yazma',
  skip_help: 'Öteki sütunlar okunur.',
  told: '{name}: {order}. {count} hücreden anlaşıldı: {sample}, {row}. satır.',
  told_by_you: '{name}: {order}. Siz seçtiniz.',
  read_as: '{order} diye oku',
  not_answered: 'Cevaplanmamış soru var. İşaretli soruları cevaplayın.',
  show_preview: 'Önizlemeyi göster',

  preview_title: 'Önizleme: Excel’iniz böyle okundu',
  preview_only:
    'Hiçbir şey yazılmadı. Yazma sonraki sürümde gelecek; bu ekran yalnız nasıl okunduğunu gösterir.',
  preview_not_compared:
    'Satırlar programdaki kayıtlarla henüz karşılaştırılmadı: hangisi yeni, hangisi değişecek burada söylenmez.',
  preview_not_looked_up: 'Programda aranmadı: {names}.',
  count_rows: 'satır okundu',
  count_partly: 'satırda sorunlu hücre var',
  count_not_new: 'satır yeni kayıt olarak yazılmaz',
  count_left: 'satır yazılmaz',
  count_filled: 'dolu hücre okundu',
  count_empty: 'boş hücre, programdakini silmez',
  count_wrong: 'sorunlu hücre',
  how_read: 'Nasıl okundu',
  change: 'Değiştir',
  how_mixed: '{name}: sütunda iki ayrı yazılış var; yalnız tek türlü okunabilen hücreler okundu.',
  how_order: '{name}: {order}.',
  how_nothing_empty: '{words}: boş sayıldı.',
  how_nothing_written: '{words}: yazıldığı gibi okundu.',
  how_part_above: '{name}: boş hücrede üstteki değer geçerli.',
  how_part_none: '{name}: boş olan satırlarda yok.',
  how_part_leave: '{name}: boş olan satırlar yazılmaz.',
  how_part_all_empty:
    '{name}: kopyaladığınız bütün satırlarda boş. Excel’de birleştirilmiş bir hücreyse, değerin durduğu üst satırı da seçip yeniden kopyalayın.',
  how_percent_share: '{name}: 0,25 yazan yer %25.',
  how_percent_written: '{name}: 0,25 yazan yer %0,25.',
  how_decimal_comma: '{name}: ondalık işareti virgül.',
  how_decimal_point: '{name}: ondalık işareti nokta.',
  left_columns: 'Yazılmayacak Excel sütunları: {names}.',
  not_new:
    '{count} satırda her kayıtta bulunması gereken bir hücre boş ya da okunamadı: {names}. Bu satırlar yeni kayıt olarak yazılmaz. Numarası programda zaten varsa yalnız okunan hücreleri kullanılır.',
  continued:
    '{count} satırın numarası, kopyaladığınız başka bir numaranın devamı ({pairs} gibi). Yazılırsa her biri ayrı kayıt olur ve sayılara katılır. İçlerinde ayrı kayıt olmaması gereken varsa onu Excel’de seçmeden yeniden kopyalayın.',
  continued_pair: '{of} ve {number}',
  ahead: '{name}: {count} tarih bugünden sonra.',

  show_all: 'Hepsi ({count})',
  show_problems: 'Yalnız sorunlular ({count})',
  copied_row: 'Kopyalanan satır',
  state: 'Durum',
  state_read: 'Okundu',
  state_partly: 'Sorunlu hücre var',
  state_not_new: 'Yeni kayıt olamaz',
  state_left: 'Yazılmaz',
  from_above: 'üstteki değer',
  rows_label: 'Okunan satırlar',
  problems_title: 'Okunamayanlar',
  in_rows: '{count} satır',
  in_cells: '{count} hücre',
  other_texts: 've {count} başka değer',
  row_number: 'Numara',
  show_row: '{row}. satırı göster',
  back: 'Sorulara dön',
  another: 'Başka bölüm yapıştır',

  row_not_new: 'Her kayıtta bulunması gereken bir hücre boş ya da okunamadı.',
  row_key_part_not_said: 'Numaranın bir parçası boş ve nedeni sorulmuş, cevaplanmamış.',
  row_key_part_left_out: 'Numaranın bir parçası boş; bu satırları yazma dediniz.',
  row_nothing_above: 'Numaranın bir parçası boş ve üstünde alınacak değer yok.',
  row_key_part_missing: 'Numaranın bir parçası boş. Excel’de doldurup yeniden kopyalayın.',
  row_key_part_problem: 'Numaranın bir parçası okunamadı; nedeni aşağıda.',

  cell_formula_error: 'Excel’de formül hatası var, değer değil.',
  cell_too_narrow: 'Excel’de sütun dar, değer görünmüyor. Sütunu genişletip yeniden kopyalayın.',
  cell_exponent:
    'Excel sayıyı kısaltarak göstermiş. Sütunu genişletip sayı biçimine getirin, yeniden kopyalayın.',
  cell_ditto_sign: 'Yukarıdakinin aynı işareti. Değerin kendisini yazın.',
  cell_no_year: 'Excel’de yıl görünmüyor. Sütunu gün.ay.yıl biçimine getirip yeniden kopyalayın.',
  cell_ambiguous_date: 'İki ayrı gün olarak okunabilir: gün mü ay mı önde, belli değil.',
  cell_other_date_order: 'Sütun için seçilen sıraya uymuyor.',
  cell_serial_day:
    'Excel tarihi sayı olarak göstermiş. Sütunu tarih biçimine getirip yeniden kopyalayın.',
  cell_other_decimal_sign: 'Sütun için seçilen ondalık işaretine uymuyor.',
  cell_ambiguous_percent: 'Oran mı yüzde mi, belli değil. Yüzde işaretiyle yazın.',
  cell_nothing_not_said: 'Boş mu demek, belli değil.',
  cell_dash_is_not_empty: 'Bu sütunda çizgi bir değer değil.',
  cell_unknown_option: 'Programdaki listede böyle bir seçenek yok.',
  cell_ambiguous_option: 'Programdaki listede birden çok seçenek uyuyor.',
  cell_invisible_character: 'Metinde görünmeyen bir karakter var. Excel’de elle yeniden yazın.',
  cell_several_lines:
    'Excel’de bu hücrede birden çok satır yazı var (Alt+Enter ile ayrılmış); bu sütun tek satır alır. Excel’de hücreyi tek satıra indirip yeniden kopyalayın.',
  cell_required: 'Bu değer boş olamaz.',
} as const

export type PasteMessageKey = keyof typeof pasteTr

export const pasteEn: Readonly<Record<PasteMessageKey, string>> = {
  title: 'Paste from Excel',
  close: 'Close',
  cancel: 'Cancel',

  box_steps:
    'Select the rows in Excel and copy them with Ctrl+C. Then come back to this window and press Ctrl+V.',
  box_number: 'Records are found by their number. Select these columns too: {names}.',
  box_headings:
    'If you select the heading row too, columns of the same name are matched by themselves.',
  box_label: 'Ctrl+V here',
  box_safe:
    'This version only shows how your Excel is read; it writes nothing. What you copy is not kept and is sent nowhere.',

  one_cell:
    'You copied a single cell. Select at least two cells, with the columns of the number, and copy again.',
  refused_empty: 'There is no text in what you copied. Select the cells in Excel and copy again.',
  refused_too_long: 'What you copied is too large. Select fewer rows in Excel and copy again.',
  refused_too_many_rows:
    'You copied {count} rows. At most {most} rows are read at a time; none was read. Select fewer rows and copy again.',
  refused_too_many_columns:
    'You copied {count} columns. At most {most} columns are read at a time; none was read.',
  refused_uneven_rows:
    'The columns of what you copied do not line up; no cell was read. One of the cells may have a tab in it: correct it and copy again.',
  refused_unclear_quotes:
    'What you copied has a cell with several lines (Alt+Enter) or a quotation mark (") in it, and it is not clear where that cell ends. So that no value moves to the column beside it, no cell was read. In Excel, put that cell on one line or delete its mark, then copy again.',
  rows_empty: 'There are no rows under the heading. Choose another heading or copy again.',

  copied: 'You copied {rows} rows and {columns} columns. Each question is asked once.',
  nothing_written: 'Nothing was written.',
  question: '{n}. {title}',
  mapping_title: 'Which column goes where?',
  heading_rows: 'Heading',
  heading_rows_0: 'No heading row',
  heading_rows_1: 'The first row is the heading',
  heading_rows_2: 'The first two rows are the heading',

  number_title: 'Columns of the number',
  number_found: '{name}: {heading}',
  number_open: '{name}: not chosen',
  number_not_in_sheet: '{name}: not in Excel',
  number_missing:
    'It is not clear which record each row is. Choose these columns below: {names}. If you did not copy them, select them in Excel too, copy, and press Ctrl+V again in this window.',
  number_not_said: 'Choose this column below, or mark that your Excel does not have it: {names}.',
  kept_block: 'The new part you pasted was not read; the one before is still here. {why}',
  number_none: 'The records of this table have no number; nothing can be pasted into it.',

  sheet_heading: 'Heading in Excel',
  sheet_first: 'First value',
  program_column: 'Column in the program',
  sheet_column: 'Column {n}',
  goes_to: '{heading}: column in the program',
  goes_nowhere: 'Do not write',
  taken: '{name} (chosen for another column)',
  number_column: 'part of the number',
  origin_name: 'Same name',
  origin_before: 'As in the paste before',
  origin_person: 'Chosen by you',
  origin_nowhere: 'Not written',
  why_no_heading: 'It has no heading. Choose yourself.',
  why_no_such_column: 'There is no column of this name that you can write in. Choose yourself.',
  why_twice_in_sheet: 'This name stands more than once in Excel. Choose yourself.',
  why_twice_in_table: 'The program has more than one column of this name. Choose yourself.',
  why_not_writable: 'You cannot write in this column; it is left out.',
  why_under_another: 'The heading over it is not the one in the program. Choose yourself.',
  other_measure: 'The heading says {measure}; the unit of this column is {unit}.',

  ask_date: '{names}: which day is {samples}?',
  order_day: 'Day first',
  order_month: 'Month first',
  order_year: 'Year first',
  no_day: 'There is no such day',
  order_contradicted: 'The column has a cell that does not fit this.',
  order_suggested: 'The other cells of the column read this way.',
  order_years: 'Years from {first} to {last}.',
  order_year_only: 'Year {first}.',
  ask_decimal: '{names}: which number is {samples}?',
  decimal_comma: 'Decimals after a comma.',
  decimal_point: 'Decimals after a point.',
  ask_percent: '{names}: what does {samples} mean?',
  percent_share: 'Written as a share of one.',
  percent_written: 'Written as the percentage itself.',
  ask_nothing: 'Cells that say {words}: {count}. Do they mean empty?',
  nothing_empty: 'Yes, empty',
  nothing_empty_help: 'The cell counts as empty; the value in the program is not deleted.',
  nothing_written_choice: 'No',
  nothing_written_help: 'It is read as it is written.',
  ask_empty_part: '{name}: rows where it is empty: {count}. Why?',
  part_above: 'Merged cell',
  part_above_help: 'The value above counts. It is marked in the preview.',
  part_none: 'These rows have none',
  part_none_help: 'This part of the number of the record stays empty.',
  part_leave: 'Do not write these rows',
  part_leave_help: 'The other rows are read.',
  skip: 'Do not write this column',
  skip_help: 'The other columns are read.',
  told: '{name}: {order}. Cells that tell it: {count}, such as {sample} in row {row}.',
  told_by_you: '{name}: {order}. Chosen by you.',
  read_as: 'Read as {order}',
  not_answered: 'A question is still open. Answer those that are marked.',
  show_preview: 'Show the preview',

  preview_title: 'Preview: how your Excel was read',
  preview_only:
    'Nothing was written. Writing comes in the next version; this page only shows how it was read.',
  preview_not_compared:
    'The rows were not compared with the records of the program yet: which of them are new or will change is not said here.',
  preview_not_looked_up: 'Not looked for in the program: {names}.',
  count_rows: 'rows read',
  count_partly: 'rows with a cell to correct',
  count_not_new: 'rows not written as new records',
  count_left: 'rows not written',
  count_filled: 'filled cells read',
  count_empty: 'empty cells, which delete nothing',
  count_wrong: 'cells to correct',
  how_read: 'How it was read',
  change: 'Change',
  how_mixed:
    '{name}: the column is written in two ways; only the cells that can be read in one way were read.',
  how_order: '{name}: {order}.',
  how_nothing_empty: '{words}: counted as empty.',
  how_nothing_written: '{words}: read as written.',
  how_part_above: '{name}: where it is empty, the value above counts.',
  how_part_none: '{name}: the rows where it is empty have none.',
  how_part_leave: '{name}: the rows where it is empty are not written.',
  how_part_all_empty:
    '{name}: empty in every row you copied. If it is a merged cell in Excel, select the row above that has the value too and copy again.',
  how_percent_share: '{name}: where it says 0.25 it is 25%.',
  how_percent_written: '{name}: where it says 0.25 it is 0.25%.',
  how_decimal_comma: '{name}: decimals after a comma.',
  how_decimal_point: '{name}: decimals after a point.',
  left_columns: 'Columns of Excel that are not written: {names}.',
  not_new:
    'Rows where a cell that every record needs is empty or could not be read: {count} ({names}). They are not written as new records. If their number is in the program already, only the cells that were read are used.',
  continued:
    'Rows whose number goes on from another one you copied (such as {pairs}): {count}. If they are written, each is a record of its own and is counted. If one of them should not be, copy again without selecting it in Excel.',
  continued_pair: '{of} and {number}',
  ahead: '{name}: days after today: {count}.',

  show_all: 'All ({count})',
  show_problems: 'Only those to correct ({count})',
  copied_row: 'Copied row',
  state: 'State',
  state_read: 'Read',
  state_partly: 'Cell to correct',
  state_not_new: 'Not as a new one',
  state_left: 'Not written',
  from_above: 'the value above',
  rows_label: 'Rows that were read',
  problems_title: 'What could not be read',
  in_rows: 'Rows: {count}',
  in_cells: 'Cells: {count}',
  other_texts: 'other values: {count}',
  row_number: 'Number',
  show_row: 'Show row {row}',
  back: 'Back to the questions',
  another: 'Paste another part',

  row_not_new: 'A cell that every record needs is empty or could not be read.',
  row_key_part_not_said: 'A part of the number is empty, and the question why is not answered.',
  row_key_part_left_out: 'A part of the number is empty; you said not to write these rows.',
  row_nothing_above: 'A part of the number is empty and there is no value above to take.',
  row_key_part_missing: 'A part of the number is empty. Fill it in in Excel and copy again.',
  row_key_part_problem: 'A part of the number could not be read; the reason is below.',

  cell_formula_error: 'Excel shows a formula error, not a value.',
  cell_too_narrow:
    'The column is too narrow in Excel and the value is not seen. Widen it and copy again.',
  cell_exponent:
    'Excel shows the number shortened. Widen the column, format it as a number and copy again.',
  cell_ditto_sign: 'The sign for “as above”. Type the value itself.',
  cell_no_year:
    'The year is not seen in Excel. Format the column as day.month.year and copy again.',
  cell_ambiguous_date:
    'It can be read as two days: whether the day or the month is first is not clear.',
  cell_other_date_order: 'It does not fit the order chosen for the column.',
  cell_serial_day: 'Excel shows the date as a number. Format the column as a date and copy again.',
  cell_other_decimal_sign: 'It does not fit the decimal sign chosen for the column.',
  cell_ambiguous_percent: 'Whether it is a share or a percentage is not clear. Type it with %.',
  cell_nothing_not_said: 'Whether it means empty is not clear.',
  cell_dash_is_not_empty: 'A dash is no value in this column.',
  cell_unknown_option: 'The list in the program has no such option.',
  cell_ambiguous_option: 'More than one option of the list in the program fits.',
  cell_invisible_character: 'The text has a character that cannot be seen. Type it again in Excel.',
  cell_several_lines:
    'This cell has several lines in Excel (split with Alt+Enter); this column takes one line. Put the cell on one line in Excel and copy again.',
  cell_required: 'This value cannot be empty.',
}

export const pasteMessages: Readonly<Record<Locale, Readonly<Record<PasteMessageKey, string>>>> = {
  tr: pasteTr,
  en: pasteEn,
}

/** Names that stand one after the other: some have a comma of their own ("Root, Welder 1"). */
export const LIST_SIGN = '; '

export type PasteParams = Readonly<Record<string, string | number>>
export type Say = (key: PasteMessageKey, params?: PasteParams) => string

/** A number is written as in the language, "16.000"; a text as it is. */
export function sayIn(locale: Locale): Say {
  const numbers = new Intl.NumberFormat(locale)
  const texts = pasteMessages[locale]
  return (key, params = {}) =>
    texts[key].replace(/\{(\w+)\}/gu, (whole, name: string) => {
      const given = Object.hasOwn(params, name) ? params[name] : undefined
      return typeof given === 'number' ? numbers.format(given) : (given ?? whole)
    })
}
