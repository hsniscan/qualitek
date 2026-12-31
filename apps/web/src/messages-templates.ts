// Texts of the company templates (decision 0033): saving the setup of a project, the templates of a company account,
// starting a project with one. Part of messages.ts, which is the only place that reads this file.

export const templatesTr = {
  template_heading: 'Firma şablonu',
  template_save_open: 'Şablon olarak kaydet',
  template_about:
    'Bu projede kurduğunuz tabloları, sütunları, rolleri ve kartları firma hesabınıza kaydedin; sonraki projeyi onunla açın.',
  template_about_without: 'Kayıtlar, kişiler ve geçmiş şablona girmez.',
  template_about_owner: 'Şablonla yeni projeyi hesap sahibi açar.',
  template_saved_here: 'Bu projeden kaydedilenler',
  template_saved_by: '{date}, {person}',

  template_name_label: 'Şablonun adı',
  template_name_hint: 'Yeni proje açarken bu adla seçilir.',
  template_with: 'Şablona girer:',
  template_with_list:
    'tablolar, sütunlar ve sıraları, seçenek listeleri, kaynakçı yerleri, kartların düzeni, roller ve yetkileri, muayene adımları.',
  template_without: 'Şablona girmez:',
  template_without_list: 'kayıtlar, kişiler, davetler, firmalar, geçmiş, projenin adı ve kodu.',
  template_names_warning:
    'Sütun, rol ve seçenek adlarına yazdığınız metinler olduğu gibi taşınır. İçlerinde müşteri ya da proje adı varsa şablonda da görünür.',
  template_save: 'Şablonu kaydet',
  template_saving: 'Kaydediliyor…',
  template_saved: 'Şablon kaydedildi.',

  account_templates_heading: 'Proje şablonları',
  account_templates_none: 'Henüz şablon yok.',
  account_templates_note:
    'Yeni şablon, projenin “Proje ayarları” sayfasından kaydedilir. Şablonu kaldırmak onunla açılmış projeleri değiştirmez.',
  template_from: '{project} projesinden, {date}',
  template_from_by: '{project} projesinden, {date}, {person}',
  template_rename: 'Adını değiştir',
  template_rename_title: 'Şablonun adını değiştir',
  template_renamed: 'Şablonun adı değiştirildi.',
  template_remove: 'Kaldır',
  template_removing: 'Kaldırılıyor…',
  template_remove_title: '“{name}” kaldırılsın mı?',
  template_remove_text: 'Yeni projede artık seçilemez. Geri getirilemez.',
  template_removed: 'Şablon kaldırıldı.',
  templates_unread: 'Şablonlar okunamadı.',

  start_with_heading: 'Proje neyle başlasın?',
  start_with_packages: 'Hazır paketler',
  start_with_packages_hint: 'Programla gelen tablolar, adımlar ve raporlar.',
  start_with_template: 'Firma şablonu',
  start_with_template_hint: 'Daha önce kurup kaydettiğiniz düzen.',
  template_label: 'Şablon',
  template_choose: 'Şablon seçin',
  template_chosen: '{project} projesinden, {date}. Paketler: {packages}.',
  template_chosen_note:
    'Proje boş açılır: kayıt, kişi ve firma gelmez. Şablon sonradan değişse de bu proje değişmez.',
  template_apply: 'Şablonu uygula',
  template_applying: 'Şablon uygulanıyor…',
  template_failed_after_create: 'Proje açıldı, ama şablon uygulanamadı.',
  template_last_warning:
    'Bu projenin son kurulum hakkı: bu hakla yapılan kurulum geri alınamaz. Uygulamadan önce seçtiğiniz şablonu denetleyin.',
  template_applied: 'Şablon uygulandı. Projenin bölümleri menüde.',
  template_revert_title: 'Şablonun kurulumu geri alınsın mı?',
  template_revert_text: 'Proje yeniden paket ya da şablon seçmeyi bekler.',
  template_revert_cost:
    'Yeniden paket kurmak ya da şablon uygulamak bir kurulum hakkı harcar. Kalan kurulum hakkı: {n}.',

  error_template_name_taken: 'Firma hesabında bu adda bir şablon var. Başka bir ad yazın.',
  error_template_limit_reached:
    'Bir firma hesabında en çok 20 şablon durur. Hesap sahibi birini kaldırınca yenisi kaydedilir.',
  error_template_total_reached:
    'Bu firma hesabı kaydedebileceği toplam şablon sayısına ulaştı. Lütfen bize yazın.',
  error_template_gone: 'Bu şablon kaldırılmış. Listeden başka birini seçin.',
  error_template_rejected: 'Bu düzen programın bugünkü kurallarına uymuyor. Lütfen bize bildirin.',
  template_no_admin_role: 'Bu düzende projeyi yönetebilecek bir rol yok.',
  template_too_large: 'Bu düzen şablon için çok büyük. Lütfen bize bildirin.',

  template_save_archived: 'Arşivlenmiş projeden şablon kaydedilemez.',
  template_save_not_found:
    'Bu projeye artık ulaşılamıyor. Proje silinmiş ya da yetkiniz kaldırılmış olabilir.',

  field_template_required: 'Bir şablon seçin.',
  field_template_invalid: 'Şablon seçimi okunamadı. Sayfayı yenileyip şablonu yeniden seçin.',
} as const

export const templatesEn: Readonly<Record<keyof typeof templatesTr, string>> = {
  template_heading: 'Company template',
  template_save_open: 'Save as template',
  template_about:
    'Save the tables, columns, roles and cards you set up here to your company account, and start the next project with them.',
  template_about_without: 'Records, people and history are not part of the template.',
  template_about_owner: 'The account owner starts new projects with a template.',
  template_saved_here: 'Saved from this project',
  template_saved_by: '{date}, {person}',

  template_name_label: 'Template name',
  template_name_hint: 'You choose it by this name when you create a project.',
  template_with: 'Included:',
  template_with_list:
    'tables, columns and their order, option lists, welder places, card layouts, roles and their permissions, inspection steps.',
  template_without: 'Not included:',
  template_without_list:
    "records, people, invitations, companies, history, the project's name and code.",
  template_names_warning:
    'What you wrote as column, role and option names is carried over as it is. A client or project name in them shows in the template too.',
  template_save: 'Save template',
  template_saving: 'Saving…',
  template_saved: 'The template was saved.',

  account_templates_heading: 'Project templates',
  account_templates_none: 'No templates yet.',
  account_templates_note:
    'A new template is saved from “Project settings” in a project. Removing a template does not change the projects started with it.',
  template_from: 'From the project {project}, {date}',
  template_from_by: 'From the project {project}, {date}, {person}',
  template_rename: 'Rename',
  template_rename_title: 'Rename the template',
  template_renamed: 'The template was renamed.',
  template_remove: 'Remove',
  template_removing: 'Removing…',
  template_remove_title: 'Remove “{name}”?',
  template_remove_text: 'It can no longer be chosen for a new project. This cannot be undone.',
  template_removed: 'The template was removed.',
  templates_unread: 'The templates could not be read.',

  start_with_heading: 'What should the project start with?',
  start_with_packages: 'Ready-made packages',
  start_with_packages_hint: 'Tables, steps and reports that come with the program.',
  start_with_template: 'Company template',
  start_with_template_hint: 'A setup you saved before.',
  template_label: 'Template',
  template_choose: 'Choose a template',
  template_chosen: 'From the project {project}, {date}. Packages: {packages}.',
  template_chosen_note:
    'The project starts empty: no records, people or companies. It does not change if the template changes later.',
  template_apply: 'Apply the template',
  template_applying: 'Applying the template…',
  template_failed_after_create: 'The project was created, but the template was not applied.',
  template_last_warning:
    'This is the last installation for this project: once used, it cannot be undone. Check the template you chose before applying it.',
  template_applied: "The template was applied. The project's sections are in the menu.",
  template_revert_title: 'Undo the template setup?',
  template_revert_text: 'The project waits for packages or a template again.',
  template_revert_cost:
    'Installing packages or applying a template again uses one installation. Installations left: {n}.',

  error_template_name_taken:
    'The company account already has a template with this name. Enter another name.',
  error_template_limit_reached:
    'A company account keeps at most 20 templates. A new one can be saved once the owner removes one.',
  error_template_total_reached:
    'This company account has reached the total number of templates it can save. Please contact us.',
  error_template_gone: 'This template was removed. Choose another one.',
  error_template_rejected:
    "This setup does not meet the program's current rules. Please report this to us.",
  template_no_admin_role: 'This setup has no role that can manage the project.',
  template_too_large: 'This setup is too large for a template. Please report this to us.',

  template_save_archived: 'A template cannot be saved from an archived project.',
  template_save_not_found:
    'This project can no longer be reached. It may have been deleted, or your access removed.',

  field_template_required: 'Choose a template.',
  field_template_invalid:
    'The chosen template could not be read. Reload the page and choose it again.',
}
