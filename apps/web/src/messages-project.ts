// Texts of what surrounds the pages of one project, and of the pages that are the same in every
// project (decision 0017). Part of messages.ts, which is the only place that reads this file. The
// start of a key names its place:
//   menu_       the menu, its two switchers and the row that stands for it on a phone
//   module_     the page of a module; table_ what stands over a table in it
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
    'Bu kurallar yeni açılan ve bilgisi değişen kayıtlara kendiliğinden uygulanır. Daha önce girilmiş kayıtlara henüz uygulanmaz. Kuralı değiştirmek, daha önce dolmuş değerleri de henüz değiştirmez.',
  table_rules_kept: 'Girdikleriniz saklanır.',
  table_waits_computed:
    'Bu liste programın hesapladığı bir değere göre süzülür. O hesap henüz programda yok; liste şimdilik doğru ayrılmaz.',
  table_applies_to: 'Uygulanacağı kayıt: {names}',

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
    'These rules are applied by themselves to records that are added and to those whose details change. They are not applied yet to records entered before. Nor does changing a rule change the values it has already filled in.',
  table_rules_kept: 'What you enter is kept.',
  table_waits_computed:
    'This list is filtered by a value the program works out. It cannot work it out yet; for now the list is not sorted out rightly.',
  table_applies_to: 'Applies to: {names}',

  settings_heading: 'Project settings',
  settings_installed: 'The packages are installed. The sections of the project are in the menu.',
  start_reverted: 'The installation was undone.',
}
