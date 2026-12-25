// Texts of what surrounds the pages of one project, and of the pages that are the same in every
// project (decision 0017). Part of messages.ts, which is the only place that reads this file. The
// start of a key names its place:
//   menu_       the menu, its two switchers and the row that stands for it on a phone
//   module_     the page of a module; table_ what stands over a table in it
//   standing_   the rules of a table and the records that stand (decision 0030)
//   settings_   the project settings; start_ the page a project without packages opens with

export const projectTr = {
  menu_open: 'Menü',
  menu_close: 'Menüyü kapat',
  menu_project_button: 'Proje değiştir: {project}, {account}',
  menu_all_projects: 'Bütün projelerim',
  menu_discipline: 'İş kolu',
  menu_discipline_button: 'İş kolu: {name}',
  menu_shared: 'Ortak',
  menu_empty: 'Bu projede size açık bir bölüm yok. Hesap sahibine ya da proje yöneticisine yazın.',
  menu_setup_pending: 'Projenin bölümleri, hazır paket kurulunca gelir.',
  menu_project_archived: 'Bu proje arşivlendi; kayıtlar okunur, değiştirilemez.',

  module_label: 'Bölüm',
  module_not_found: 'Bu bölüm bulunamadı ya da bu bölüme erişiminiz yok.',
  module_tabs_label: '“{module}” sekmeleri',
  module_tabs_more: 'Diğer',
  module_about: 'Bu bölüm ne işe yarar',
  module_waiting_title: 'Bu ekran hazırlanıyor',
  module_waiting_text:
    '“{name}” projenizin kurulumunda var, ama programda ekranı henüz yok. Şimdilik burada kayıt görülemez ve girilemez.',

  table_add: 'Kayıt ekle',
  table_write_failed:
    'Tabloya şu an yazılamıyor: gereken bölüm yüklenemedi. Bağlantınızı denetleyip yeniden deneyin.',
  table_add_failed: 'Pencere açılamadı. Bağlantınızı denetleyip yeniden deneyin.',
  table_waits_steps:
    'Bu liste muayene adımlarına göre süzülür. Adımlar henüz programda yok; liste şimdilik doğru ayrılmaz.',
  table_waits_rules:
    'Bu kurallar henüz uygulanmıyor. Kurallar çalışmaya başlayınca bu tablodan okunacak.',
  table_waits_standing:
    'Bu kurallar yeni açılan ve bilgisi değişen kayıtlara kendiliğinden uygulanır. Daha önce girilmiş kayıtlara kendiliğinden uygulanmaz. Kuralı değiştirmek, daha önce dolmuş değerleri de kendiliğinden değiştirmez.',
  table_rules_kept: 'Girdikleriniz saklanır.',
  table_waits_computed:
    'Bu liste programın hesapladığı bir değere göre süzülür. O hesap henüz programda yok; liste şimdilik doğru ayrılmaz.',
  table_applies_to: 'Uygulanacağı kayıt: {names}',

  standing_counting: 'Sayılıyor…',
  standing_records_one: '{n} kayıt',
  standing_records_other: '{n} kayıt',
  standing_will: 'Bu kurallara göre {count} değişecek ({types}).',
  standing_will_plain: 'Bu kurallara göre {count} değişecek.',
  standing_kept_one: 'Elle yazılmış {n} kayda dokunulmaz.',
  standing_kept_other: 'Elle yazılmış {n} kayda dokunulmaz.',
  standing_too_many_count: '10.000’den çok',
  standing_too_many: '{count} kayıt değişecek; bir seferde uygulanamıyor.',
  standing_failed: 'Kaç kaydın değişeceği sayılamadı.',
  standing_apply: 'Uygula',
  standing_applying: 'Uygulanıyor…',
  standing_applying_long:
    'Uygulanıyor… Büyük projede yarım dakikayı bulabilir; bu sırada başka sayfaya geçebilirsiniz.',
  standing_applied: '{count} değişti.',
  standing_applied_before: 'Önceki uygulama: {count}.',
  standing_nothing_left: 'Değişecek kayıt kalmamış.',
  standing_rules_changed: 'Kurallar bu arada değişti; uygulanmadı.',
  standing_refused: 'Yapılamadı; hiçbir kayıt değişmedi.',
  standing_undo: 'Geri al',
  standing_undoing: 'Geri alınıyor…',
  standing_undoing_long:
    'Geri alınıyor… Büyük projede yarım dakikayı bulabilir; bu sırada başka sayfaya geçebilirsiniz.',
  standing_undone: '{count} geri alındı.',
  standing_undone_none: 'Geri alınan kayıt yok.',
  standing_skipped: 'Sonradan değişen {count} tam geri alınmadı.',
  standing_undone_before: 'Bu uygulama daha önce geri alınmış.',
  standing_undo_refused: 'Bu uygulamayı geri alamıyorsunuz.',
  standing_again_busy:
    'Şu an başkaları bu kayıtlara yazıyor olabilir. Kendiliğinden yeniden deneniyor…',
  standing_again_silent:
    'Sunucudan cevap gelmedi. Kendiliğinden yeniden deneniyor; iş iki kez yapılmaz.',
  standing_stuck_busy:
    'Başkaları bu kayıtlara yazıyor olabilir; hiçbir kayıt değişmedi. Biraz sonra yeniden deneyin.',
  standing_stuck_unknown:
    'Sonuç öğrenilemedi; kayıtlar değişmiş olabilir. Yeniden deneyin, iş iki kez yapılmaz.',
  standing_stuck_refused: 'Yapılamadı; hiçbir kayıt değişmedi. Yeniden deneyin.',

  settings_heading: 'Proje ayarları',
  settings_installed: 'Paketler kuruldu. Projenin bölümleri menüde.',
  start_reverted: 'Kurulum geri alındı.',
} as const

export const projectEn: Readonly<Record<keyof typeof projectTr, string>> = {
  menu_open: 'Menu',
  menu_close: 'Close the menu',
  menu_project_button: 'Change project: {project}, {account}',
  menu_all_projects: 'All my projects',
  menu_discipline: 'Discipline',
  menu_discipline_button: 'Discipline: {name}',
  menu_shared: 'Shared',
  menu_empty:
    'No section of this project is open to you. Write to the account owner or a project manager.',
  menu_setup_pending: 'The sections of the project come with the ready-made package.',
  menu_project_archived: 'This project is archived; its records can be read, not changed.',

  module_label: 'Section',
  module_not_found: 'This section was not found, or you do not have access to it.',
  module_tabs_label: 'Tabs of “{module}”',
  module_tabs_more: 'More',
  module_about: 'What this section is for',
  module_waiting_title: 'This screen is being prepared',
  module_waiting_text:
    '“{name}” is part of your project’s installation, but the program does not have its screen yet. For now, records can be neither seen nor entered here.',

  table_add: 'Add a record',
  table_write_failed:
    'Nothing can be written in the table right now: a part of the program did not load. Check your connection and try again.',
  table_add_failed: 'The window could not be opened. Check your connection and try again.',
  table_waits_steps:
    'This list is filtered by the inspection steps. They are not in the program yet; for now the list is not sorted out correctly.',
  table_waits_rules:
    'These rules are not applied yet. Once the rules run, they are read from this table.',
  table_waits_standing:
    'These rules are applied by themselves to records that are added and to those whose details change. They are not applied by themselves to records entered before. Nor does changing a rule change the values it has already filled in.',
  table_rules_kept: 'What you enter is kept.',
  table_waits_computed:
    'This list is filtered by a value the program works out. It cannot work it out yet; for now the list is not sorted out rightly.',
  table_applies_to: 'Applies to: {names}',

  standing_counting: 'Counting…',
  standing_records_one: '{n} record',
  standing_records_other: '{n} records',
  standing_will: 'By these rules {count} will change ({types}).',
  standing_will_plain: 'By these rules {count} will change.',
  standing_kept_one: '{n} record typed by hand is left alone.',
  standing_kept_other: '{n} records typed by hand are left alone.',
  standing_too_many_count: 'More than 10,000',
  standing_too_many: '{count} records will change; too many at once.',
  standing_failed: 'The records to change could not be counted.',
  standing_apply: 'Apply',
  standing_applying: 'Applying…',
  standing_applying_long:
    'Applying… In a large project it can take half a minute; you can go to another page meanwhile.',
  standing_applied: '{count} changed.',
  standing_applied_before: 'Applied before: {count}.',
  standing_nothing_left: 'Nothing was left to change.',
  standing_rules_changed: 'The rules have changed; not applied.',
  standing_refused: 'Not done; no record was changed.',
  standing_undo: 'Undo',
  standing_undoing: 'Undoing…',
  standing_undoing_long:
    'Undoing… In a large project it can take half a minute; you can go to another page meanwhile.',
  standing_undone: '{count} undone.',
  standing_undone_none: 'No record was undone.',
  standing_skipped: '{count} changed since, not undone completely.',
  standing_undone_before: 'This has already been undone.',
  standing_undo_refused: 'You cannot undo this.',
  standing_again_busy:
    'Others may be writing into these records right now. It is being tried again by itself…',
  standing_again_silent:
    'The server did not answer. It is being tried again by itself; it is not done twice.',
  standing_stuck_busy:
    'Others may be writing into these records; none was changed. Try again in a little while.',
  standing_stuck_unknown:
    'It is not known what became of it; the records may have been changed. Try again, it is not done twice.',
  standing_stuck_refused: 'It could not be done; no record was changed. Try again.',

  settings_heading: 'Project settings',
  settings_installed: 'The packages are installed. The sections of the project are in the menu.',
  start_reverted: 'The installation was undone.',
}
