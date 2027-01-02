import type { ErrorCode, FieldRule, FormField } from './api/contract.ts'
import { closingEn, closingTr } from './messages-closing.ts'
import { columnsEn, columnsTr } from './messages-columns.ts'
import { filtersEn, filtersTr } from './messages-filters.ts'
import { gridEn, gridTr } from './messages-grid.ts'
import { inviteEn, inviteTr } from './messages-invite.ts'
import { operationsEn, operationsTr } from './messages-operations.ts'
import { peopleEn, peopleTr } from './messages-people.ts'
import { projectEn, projectTr } from './messages-project.ts'
import { proposalsEn, proposalsTr } from './messages-proposals.ts'
import { rolesEn, rolesTr } from './messages-roles.ts'
import { demoEn, demoTr } from './messages-demo.ts'
import { selectionEn, selectionTr } from './messages-selection.ts'
import { exportsEn, exportsTr } from './messages-export.ts'
import { importsEn, importsTr } from './messages-imports.ts'
import { templatesEn, templatesTr } from './messages-templates.ts'
import { textsEn, textsTr } from './messages-texts.ts'

// Every text the user sees lives here, in Turkish and English. Components never hard-code text.
// The people, invitation and role pages and the record table have a file each for their own texts; they are read only here.
// Placeholders are written {name} and filled by format().
export const LOCALES = ['tr', 'en'] as const
export type Locale = (typeof LOCALES)[number]

const tr = {
  app_title: 'Qualitek',
  title_format: '{page} – {app}',
  app_running: 'Uygulama çalışıyor.',
  health_heading: 'Sistem durumu',
  api_label: 'API',
  database_label: 'Veri tabanı',
  status_checking: 'denetleniyor…',
  status_up: 'çalışıyor',
  status_unreachable: 'erişilemiyor',
  checked_at: 'Son denetim: {time}',

  loading: 'Yükleniyor…',
  language_switch_label: 'Arayüz dili',
  locale_name_tr: 'Türkçe',
  locale_name_en: 'English',

  email_label: 'E-posta',
  password_label: 'Parola',
  password_hint: 'En az 12 karakter.',
  password_show: 'Göster',
  password_show_label: 'Parolayı göster',
  password_hide: 'Gizle',
  password_hide_label: 'Parolayı gizle',
  display_name_label: 'Ad Soyad',
  locale_label: 'Hesap dili',

  login_heading: 'Giriş yap',
  login_submit: 'Giriş yap',
  login_pending: 'Giriş yapılıyor…',
  login_no_account: 'Hesabınız yok mu?',
  login_register_link: 'Hesap oluştur',

  register_heading: 'Hesap oluştur',
  register_submit: 'Hesap oluştur',
  register_pending: 'Hesap oluşturuluyor…',
  register_have_account: 'Hesabınız var mı?',
  register_login_link: 'Giriş yap',
  register_disabled: 'Bu kurulumda yeni hesap açılamıyor. Hesap için sistem yöneticinize başvurun.',

  main_menu_label: 'Ana menü',
  account_label: 'Hesap',
  sign_out: 'Çıkış yap',
  sign_out_pending: 'Çıkış yapılıyor…',

  projects_heading: 'Projelerim',
  retry: 'Yeniden dene',
  cancel: 'Vazgeç',
  back_to_projects: 'Projelerime dön',
  not_specified: 'Belirtilmemiş',
  company_account_label: 'Firma hesabı',
  account_create: 'Firma hesabı oluştur',
  account_create_pending: 'Firma hesabı oluşturuluyor…',
  account_name_label: 'Firma hesabı adı',
  account_name_hint: 'Şirketinizin ya da ekibinizin adı.',
  account_limit_title: 'Yeni bir firma hesabı açamıyorsunuz.',
  account_limit_note: 'Bir kişi en çok bir firma hesabı açabilir; yenisi gerekiyorsa bize yazın.',
  account_limit_reached:
    'Bir kişi en çok bir firma hesabı açabilir; daha önce açtığınız hesap, artık içinde olmasanız da sayılır. Yeni bir hesap gerekiyorsa, örneğin ikinci bir şirketiniz için, biz açarız; bize yazın. Başka bir firma hesabının projesine davetle katılırsınız.',
  account_role_owner: 'Hesap sahibi',
  account_role_project_manager: 'Proje yöneticisi',
  account_role_member: 'Üye',
  account_status_active: 'Etkin',
  account_status_suspended: 'Askıda',
  account_status_closed: 'Kapalı',
  account_projects_empty: 'Bu firma hesabında henüz proje yok.',
  account_inactive: 'Bu firma hesabı etkin olmadığı için projeleri gösterilmiyor.',
  project_label: 'Proje',
  project_new: 'Yeni proje',
  project_new_account: 'Firma hesabı: {name}',
  project_name_label: 'Proje adı',
  project_code_label: 'Proje kodu',
  project_code_hint: 'Kısa bir kod, ör. FG-01. İsteğe bağlı.',
  project_timezone_label: 'Saat dilimi',
  project_timezone_hint: 'Projenin bulunduğu yerin saat dilimi.',
  project_create_submit: 'Proje oluştur',
  project_create_pending: 'Proje oluşturuluyor…',
  project_create_blocked:
    'Bu firma hesabında proje açamazsınız. Projeyi yalnız etkin bir firma hesabının sahibi açabilir.',
  project_status_label: 'Durum',
  project_status_active: 'Etkin',
  project_status_archived: 'Arşivlendi',
  project_setup_pending: 'Kurulum bekliyor',
  project_setup_pending_help: 'Bu projeye henüz hazır paket kurulmadı.',
  project_limit_reached: 'Bu firma hesabında açılabilecek proje sayısına ulaşıldı.',
  project_not_found: 'Proje bulunamadı ya da bu projeye erişiminiz yok.',
  party_label: 'Taraf',
  role_label: 'Rol',

  list_separator: ', ',
  packages_heading: 'Hazır paketler',
  packages_hint:
    'Projenin tabloları, adımları ve raporları bu paketlerle gelir. Bir paketi seçince gerektirdikleri de seçilir.',
  packages_none: 'Şu anda kurulabilecek hazır paket yok. Lütfen bize bildirin.',
  package_version: 'Sürüm {version}',
  package_requires: 'Gerektirir: {packages}',
  package_locked: 'Kaldırılamaz; şunun için gerekli: {packages}.',
  installs_left: 'Kalan kurulum hakkı: {n}',
  install_last_warning:
    'Bu projenin son kurulum hakkı: bu hakla yapılan kurulum geri alınamaz. Kurmadan önce paket seçimini denetleyin.',
  install_submit: 'Paketleri kur',
  install_pending: 'Kuruluyor…',
  install_failed_after_create: 'Proje açıldı, ama paketler kurulamadı.',
  project_setup_waiting: 'Hesap sahibinin hazır paketleri kurması bekleniyor.',
  packages_installed_heading: 'Kurulu paketler',
  revert_open: 'Kurulumu geri al',
  revert_pending: 'Geri alınıyor…',
  revert_confirm_title: 'Kurulum geri alınsın mı?',
  revert_confirm_text: "Proje yeniden 'Kurulum bekliyor' olur ve paketleri yeniden seçebilirsiniz.",
  revert_confirm_cost:
    'Paketleri yeniden kurmak bir kurulum hakkı harcar. Kalan kurulum hakkı: {n}.',
  revert_unavailable:
    'Bu kurulum şu anda geri alınamıyor. Nedeni projede kayıt, davet ya da taraf bulunması olabilir.',
  install_forbidden: 'Bunu yalnız firma hesabının sahibi yapabilir.',
  install_conflict:
    'Bu istek başka bir işlemle çakıştı. Projenin son durumuna bakıp yeniden deneyin.',
  install_requirement_missing: '“{package}” paketi “{requires}” paketi olmadan kurulamaz.',
  install_major_mismatch:
    '“{package}” paketi “{requires}” paketinin {major} sürümünü istiyor; katalogdaki {found}.',
  install_id_collision:
    '“{package}” paketi kurulamadı: “{id}” kimliği ({section}) zaten “{installedBy}” paketinden geliyor.',
  install_field_collision:
    '“{package}” paketi “{recordType}” kaydına zaten var olan alanları eklemek istiyor: {fields}.',
  install_no_admin_role: 'Seçilen paketlerde projeyi yönetebilecek bir rol yok.',

  error_validation_failed: 'İşaretli alanları düzeltip yeniden deneyin.',
  error_invalid_request: 'Sunucu isteği okuyamadı. Sayfayı yenileyip yeniden deneyin.',
  error_registration_disabled:
    'Bu kurulumda yeni hesap açılamıyor. Hesap için sistem yöneticinize başvurun.',
  error_email_taken: 'Bu e-posta adresiyle açılmış bir hesap var. Giriş yapmayı deneyin.',
  error_too_many_attempts: 'Çok fazla deneme yapıldı. Biraz bekleyip yeniden deneyin.',
  error_too_many_attempts_one: 'Çok fazla deneme yapıldı. {minutes} dakika sonra yeniden deneyin.',
  error_too_many_attempts_other:
    'Çok fazla deneme yapıldı. {minutes} dakika sonra yeniden deneyin.',
  error_invalid_credentials: 'E-posta ya da parola hatalı.',
  error_not_authenticated: 'Oturumunuz sona erdi. Yeniden giriş yapın.',
  error_origin_rejected:
    'Sayfa, sunucunun kabul etmediği bir adresten açıldı. Sistem yöneticinizin verdiği adresi açın.',
  error_payload_too_large: 'Gönderilen bilgi çok uzun. Alanları kısaltıp yeniden deneyin.',
  error_unsupported_media_type: 'İstek biçimi desteklenmiyor. Sayfayı yenileyip yeniden deneyin.',
  error_service_busy: 'Sunucu şu anda yoğun. Birkaç saniye sonra yeniden deneyin.',
  error_internal_error: 'Sunucuda beklenmeyen bir hata oluştu. Yeniden deneyin.',
  error_not_found: 'İstenen adres bulunamadı. Sayfayı yenileyip yeniden deneyin.',
  error_forbidden: 'Bu işlem için yetkiniz yok.',
  error_conflict: 'Bu form artık gönderilemiyor. Sayfayı yenileyip yeniden deneyin.',
  error_code_taken: 'Bu proje kodu bu firma hesabında kullanılıyor.',
  error_limit_reached: 'İzin verilen sayıya ulaşıldığı için yenisi açılamıyor.',
  error_rate_limited: 'Çok sık denediniz. Lütfen biraz sonra yeniden deneyin.',
  error_rate_limited_one: 'Çok sık denediniz. {minutes} dakika sonra yeniden deneyin.',
  error_rate_limited_other: 'Çok sık denediniz. {minutes} dakika sonra yeniden deneyin.',
  error_install_rejected: 'Paketler kurulamadı. Lütfen bize bildirin.',
  error_already_installed: 'Bu projeye paketler zaten kurulmuş.',
  error_install_reverted: 'Bu kurulum geri alınmış. Paketleri yeniden seçip kurabilirsiniz.',
  error_install_limit_reached: 'Bu projeye en çok 5 kez paket kurulabilir.',
  error_state_changed: 'Proje bu sırada değişti. Son durumuna bakıp yeniden deneyin.',
  error_member_inactive: 'Bu projedeki üyeliğiniz pasif olduğu için paket kuramazsınız.',
  error_project_archived: 'Arşivlenmiş projede paket kurulamaz ve kurulum geri alınamaz.',
  error_already_reverted: 'Bu kurulum zaten geri alınmış.',
  error_install_not_current:
    'Bu kurulum artık projenin geçerli kurulumu değil. Projede bir rol değiştirildiyse kurulum bir daha geri alınamaz. Projenin son durumuna bakın.',
  error_install_in_use: 'Projede veri ya da başka üyeler olduğu için kurulum geri alınamaz.',
  error_revert_limit_reached:
    'Bu projenin son kurulum hakkı kullanıldı; kurulum geri alınamaz. Farklı paketler gerekiyorsa yeni bir proje açın.',
  error_role_not_allowed:
    'Bu, yönetim yetkisi olan bir rolle ilgili. Yalnız hesap sahibi yapabilir.',
  error_person_removed:
    'Bu kişiyi hesap sahibi firma hesabından çıkardı. Yalnız hesap sahibi geri alabilir.',
  error_person_not_found:
    'Bu kişinin durumu değişmiş; bu işlem artık yapılamıyor. Sayfayı yenileyin.',
  error_party_name_taken: 'Bu projede aynı adlı bir taraf var.',
  error_party_in_use:
    'Bu taraf projede kullanıldığı için türü değiştirilemez. Başka bir tür gerekiyorsa yeni bir taraf ekleyin.',
  error_already_member: 'Bu kişi zaten projenin üyesi.',
  error_setup_pending: 'Önce projeye hazır paket kurulmalı.',
  error_account_inactive: 'Bu firma hesabı etkin olmadığı için bu işlem yapılamaz.',
  error_last_owner:
    'Firma hesabının tek sahibi çıkarılamaz. Önce başka bir kişiyi hesap sahibi yapın.',
  error_invitation_email_mismatch: 'Bu davet başka bir e-posta adresine yapılmış.',
  error_invitation_closed:
    'Bu davet kabul edildiği için geri çekilemez. Kişiyi üyeler listesinden çıkarabilirsiniz.',
  error_invitation_used:
    'Bu davet daha önce kabul edilmiş. Bir davet bağlantısı yalnız bir kez kullanılabilir.',
  error_invitation_revoked:
    'Bu davet geri çekilmiş. Gerekiyorsa davet eden kişiden yeni bağlantı isteyin.',
  error_invitation_expired: 'Bu davetin süresi dolmuş. Davet eden kişiden yeni bağlantı isteyin.',
  error_invitation_outdated:
    'Davet yapıldıktan sonra projede değişiklik olduğu için bu davet kabul edilemiyor. Davet eden kişiden ya da hesap sahibinden yeni bağlantı isteyin.',
  error_invitation_unavailable:
    'Bu davet şu anda kullanılamıyor. Daha sonra yeniden deneyin ya da davet eden kişiye sorun.',
  error_column_name_taken: 'Bu kayıtlarda aynı adlı bir sütun var. Başka bir ad verin.',
  error_table_full: 'Bu tablo en çok sayıda sütuna ulaştı; yeni sütun eklenemez.',
  error_column_in_use: 'Bu sütuna bilgi yazılmış, bu yüzden geri alınmadı.',
  error_column_not_removable:
    'Bu sütun kaldırılamaz: program onu başka yerlerde kullanıyor. Hiçbir şey değişmedi.',
  error_option_name_taken: 'Bu ad listede zaten var. Başka bir ad yazın.',
  error_option_not_closable:
    'Bu seçenek kapatılamaz: program onu başka yerlerde kullanıyor. Hiçbir şey değişmedi.',
  error_places_full: 'En çok sayıda yer var; yenisi eklenemez.',
  error_place_not_removable:
    'Bu yer kaldırılamaz: program onu başka yerlerde kullanıyor. Hiçbir şey değişmedi.',
  error_place_in_use: 'Bu yere bilgi yazılmış, bu yüzden kaldırılmadı. Hiçbir şey değişmedi.',
  error_group_not_open: 'Bu gruba sütun eklenemez: içinde programın yazdığı bilgiler var.',
  error_options_full: 'Bu listede en çok sayıda seçenek var; yenisi eklenemez.',
  error_option_in_use:
    'Eklediğiniz seçenek kullanılmış, bu yüzden geri alınmadı. İsterseniz seçeneği kapatın.',
  error_column_rejected: 'Sütun bu haliyle eklenemiyor. Hiçbir şey değişmedi.',
  error_table_change_limit_reached:
    'Bu projede bir günde yapılabilecek tablo değişikliği sayısına ulaşıldı. Yarın yeniden deneyin. Son değişikliği yine geri alabilirsiniz.',
  error_invalid_change: 'Rol formu okunamadı. Sayfayı yenileyip yeniden deneyin.',
  error_role_unknown: 'Bu rol projede artık yok. Sayfayı yenileyin.',
  error_party_required:
    'Bu kişinin tarafı seçilmemiş. Önce “Kişiler ve davet” sayfasında tarafını seçin.',
  error_party_mismatch:
    'Seçilen rol bu kişinin tarafının türüne verilemez. Başka bir rol seçin ya da önce kişinin tarafını değiştirin.',
  error_role_escalation:
    'Bu değişikliği yalnız hesap sahibi yapabilir: yönetim yetkisi olan bir role ya da kendi rolünüze dokunamaz, sizde olmayan yetkiyi veremezsiniz.',
  error_party_not_allowed: 'Bu kaydı bu taraf adına yazamazsınız.',
  error_field_read_only: 'Bu alanlardan birini değiştirme yetkiniz yok.',
  error_definition_changed:
    'Roller siz bakarken değişti; değişikliğiniz kaydedilmedi. Güncel rollere bakıp yeniden yapın.',
  error_definition_outdated:
    'Bu proje hazır paketin eski sürümüyle kurulmuş; rolleri artık değiştirilemiyor. Rolleri değiştirmek için yeni bir proje açın.',
  error_not_latest: 'Yalnız son rol değişikliği geri alınabilir. Rollerin son durumuna bakın.',
  error_role_in_use: 'Bu rol etkin üyelerde. Önce hangi role taşınacaklarını seçin.',
  error_role_has_duty:
    'Bu rol, yerine kimsenin olmadığı bir görevde ya da bir muayene noktasında kullanıldığı için kaldırılamaz.',
  error_role_name_taken: 'Bu projede aynı adlı bir rol var. Başka bir ad verin.',
  error_role_limit_reached: 'Bu projede açılabilecek rol sayısına ulaşıldı.',
  error_no_admin_role: 'Projede rolleri yönetebilen en az bir rol kalmalı.',
  error_no_definition_editor:
    'Bu değişiklikten sonra projede rolleri yönetebilen üye kalmazdı. Önce başka bir üyeye bu yetkiyi taşıyan bir rol verin.',
  error_role_rejected:
    'Rol bu haliyle kaydedilemiyor: bir adımda görevli olan rolün o adımdaki kaydı görmesi gerekir ya da rolün alanları birbiriyle uyuşmuyor.',
  error_role_change_limit_reached:
    'Bu projede bir günde yapılabilecek rol değişikliği sayısına ulaşıldı. Yarın yeniden deneyin. Son değişikliği yine geri alabilirsiniz.',
  error_name_mismatch: 'Yazdığınız ad ekrandaki adla aynı değil. Hiçbir şey değişmedi.',
  error_project_restore_expired:
    'Bu projeyi geri açma süresi doldu; kalıcı olarak silinecek ya da silindi.',
  error_trash_full:
    'Bu firma hesabında kısa sürede çok proje silindiği için şimdi yeni proje açılamıyor. Silinen bir projeyi geri açabilirsiniz.',
  error_trash_full_one:
    'Bu firma hesabında kısa sürede çok proje silindiği için şimdi yeni proje açılamıyor. {days} gün sonra yeniden deneyin ya da silinen bir projeyi geri açın.',
  error_trash_full_other:
    'Bu firma hesabında kısa sürede çok proje silindiği için şimdi yeni proje açılamıyor. {days} gün sonra yeniden deneyin ya da silinen bir projeyi geri açın.',
  error_demo_project:
    'Bu, deneme projesidir: kişi davet edilemez, silmesi firma hesabı sayfasından yapılır.',
  error_demo_unavailable: 'Deneme projesi şu anda açılamıyor.',
  error_demo_cleaning: 'Önceki deneme projeleriniz siliniyor. Birkaç dakika sonra yeniden deneyin.',
  error_demo_sample_changed:
    'Bu deneme projesi tamamlanamadı. Yeniden denerseniz yerine yenisi açılır.',
  error_unknown_field:
    'Tabloda artık kullanılamayan bir alan var. Sayfayı yenileyip yeniden deneyin.',
  error_not_sortable: 'Bu alana göre sıralama yapılamaz.',
  error_not_filterable: 'Bu alana göre süzme yapılamaz.',
  error_unknown_filter: 'Bu süzgeç artık yok.',
  error_key_taken: 'Bu numara kullanılıyor.',
  error_id_taken: 'Bu kayıt daha önce kaydedilmiş. Sayfayı yenileyip tabloya bakın.',
  error_not_revertible: 'Bu işlem buradan geri alınamaz.',
  error_rules_changed: 'Kurallar bu arada değişti; hiçbir kayıt değiştirilmedi.',
  error_names_several:
    'Bu metinde birden çok numara var; toplu bağlanamaz. Hücreden seçin ya da dosyayı yeniden yükleyin.',
  error_too_many_records:
    'Bir seferde değiştirilebilecekten çok kayıt var; hiçbiri değiştirilmedi.',
  error_request_taken:
    'Kaydedilmedi: bu istek daha önce başka bir kayıt için kullanılmış. Yeniden kaydedin.',
  error_type_not_ready: 'Bu tablonun tanımında bir sorun var; şimdilik yazılamaz.',
  error_person_changed: 'Bu sekme kapanan bir oturuma ait. Kaydetmek için yeniden giriş yapın.',
  error_invalid_filter: 'Süzgeç okunamadı. Süzgeci temizleyip yeniden deneyin.',
  error_time_zone_unknown:
    'Projenin saat dilimi tanınmadığı için güne göre süzme yapılamıyor. Destek ekibine bildirin.',
  error_doubt_gone: 'Bu değer artık kontrol listesinde değil.',
  error_version_conflict:
    'Siz bakarken bir başkası bu kaydı değiştirdi. Kaydın son haline bakıp yeniden deneyin.',
  error_record_deleted: 'Bu kayıt silinmiş. Değiştirmek için önce çöp kutusundan geri getirin.',
  error_not_deleted: 'Bu kayıt zaten çöp kutusunda değil.',
  error_record_linked: 'Bu kayıt silinemez: başka kayıtlar ona bağlı.',
  error_target_changed: 'Seçtiğiniz kayıt bu arada değişti.',
  error_target_deleted:
    'Bu kayıt geri getirilemiyor: bağlı olduğu kayıt da silinmiş. Önce onu geri getirin.',
  error_too_many_dependents:
    'Bu değişiklik yapılamıyor: çok fazla kaydın numarası buna bağlı. Destek ekibine bildirin.',
  error_network_error: 'Sunucuya ulaşılamadı. Bağlantınızı denetleyip yeniden deneyin.',
  error_unknown_error: 'Sunucudan beklenmeyen bir yanıt geldi. Yeniden deneyin.',

  field_email_required: 'E-posta adresinizi girin.',
  field_email_invalid: 'Geçerli bir e-posta adresi girin (ör. ad@ornek.com).',
  field_email_too_short: 'E-posta adresi çok kısa.',
  field_email_too_long: 'E-posta adresi çok uzun.',
  field_email_invalid_characters:
    'E-posta adresinde boşluk ya da İngiliz alfabesi dışında harf (ç, ğ, ı, ö, ş, ü gibi) olamaz.',
  field_display_name_required: 'Adınızı ve soyadınızı girin.',
  field_display_name_invalid: 'Ad Soyad alanında en az bir harf ya da rakam olmalı.',
  field_display_name_too_short: 'Ad Soyad alanı çok kısa.',
  field_display_name_too_long: 'Ad Soyad alanı en çok 100 karakter olabilir.',
  field_display_name_invalid_characters: 'Ad Soyad alanında kullanılamayan bir karakter var.',
  field_password_required: 'Parolanızı girin.',
  field_password_invalid: 'Bu parola kullanılamaz.',
  field_password_too_short: 'Parola en az 12 karakter olmalı.',
  field_password_too_long: 'Parola çok uzun; daha kısa bir parola seçin.',
  field_password_invalid_characters: 'Parolada kullanılamayan bir karakter var.',
  field_locale_required: 'Bir dil seçin.',
  field_locale_invalid: 'Geçerli bir dil seçin.',
  field_locale_too_short: 'Geçerli bir dil seçin.',
  field_locale_too_long: 'Geçerli bir dil seçin.',
  field_locale_invalid_characters: 'Geçerli bir dil seçin.',
  field_id_invalid: 'Form bozulmuş görünüyor. Sayfayı yenileyip yeniden deneyin.',
  field_name_required: 'Bir ad girin.',
  field_name_too_long: 'Ad en çok 120 karakter olabilir.',
  field_name_invalid_characters:
    'Ad, kullanılamayan bir karakter içeriyor ya da hiç harf veya rakam içermiyor.',
  field_code_invalid:
    'Proje kodu harf ya da rakamla başlamalı ve yalnız A–Z, 0–9, alt çizgi (_) ve tire (-) içermeli; en çok 20 karakter.',
  field_timezone_required: 'Bir saat dilimi seçin.',
  field_timezone_invalid: 'Bu saat dilimi tanınmıyor. Başka bir saat dilimi seçin.',
  field_packages_required: 'En az bir paket seçin.',
  field_packages_invalid: 'Paket seçimi okunamadı. Sayfayı yenileyip paketleri yeniden seçin.',
  field_packages_duplicate:
    'Bir paket iki kez seçilmiş görünüyor. Sayfayı yenileyip paketleri yeniden seçin.',
  field_packages_unknown:
    'Seçilen paketlerden biri artık sunulmuyor. Sayfayı yenileyip paketleri yeniden seçin.',
  field_kind_required: 'Taraf türünü seçin.',
  field_kind_invalid: 'Bu taraf türü tanınmıyor. Başka bir tür seçin.',
  field_role_keys_required: 'En az bir rol seçin.',
  field_role_keys_invalid: 'Rol seçimi okunamadı. Rolleri yeniden seçin.',
  field_role_keys_role_unknown:
    'Seçilen rollerden biri projede artık yok. Sayfayı yenileyip rolleri yeniden seçin.',
  field_party_id_required: 'Bir taraf seçin.',
  field_party_id_invalid: 'Taraf seçimi okunamadı. Tarafı yeniden seçin.',
  field_party_id_party_required: 'Bir taraf seçin.',
  field_party_id_party_unknown:
    'Seçilen taraf bu projede yok. Sayfayı yenileyip tarafı yeniden seçin.',
  field_party_id_party_mismatch:
    'Seçilen rollerden biri bu tarafın türüne verilemez. Rolü ya da tarafı değiştirin.',
  field_generic_invalid: 'Bu alandaki değer kabul edilmedi.',

  ...peopleTr,
  ...inviteTr,
  ...rolesTr,
  ...selectionTr,
  ...closingTr,
  ...demoTr,
  ...templatesTr,
  ...textsTr,
  ...proposalsTr,
  ...importsTr,
  ...exportsTr,
  ...operationsTr,
  ...projectTr,
  ...gridTr,
  ...filtersTr,
  ...columnsTr,
} as const

export type MessageKey = keyof typeof tr

const en: Readonly<Record<MessageKey, string>> = {
  app_title: 'Qualitek',
  title_format: '{page} – {app}',
  app_running: 'The application is running.',
  health_heading: 'System status',
  api_label: 'API',
  database_label: 'Database',
  status_checking: 'checking…',
  status_up: 'up',
  status_unreachable: 'unreachable',
  checked_at: 'Last checked: {time}',

  loading: 'Loading…',
  language_switch_label: 'Interface language',
  locale_name_tr: 'Türkçe',
  locale_name_en: 'English',

  email_label: 'Email',
  password_label: 'Password',
  password_hint: 'At least 12 characters.',
  password_show: 'Show',
  password_show_label: 'Show password',
  password_hide: 'Hide',
  password_hide_label: 'Hide password',
  display_name_label: 'Full name',
  locale_label: 'Account language',

  login_heading: 'Sign in',
  login_submit: 'Sign in',
  login_pending: 'Signing in…',
  login_no_account: 'No account yet?',
  login_register_link: 'Create account',

  register_heading: 'Create account',
  register_submit: 'Create account',
  register_pending: 'Creating account…',
  register_have_account: 'Already have an account?',
  register_login_link: 'Sign in',
  register_disabled:
    'New accounts cannot be created on this installation. Ask your system administrator for an account.',

  main_menu_label: 'Main menu',
  account_label: 'Account',
  sign_out: 'Sign out',
  sign_out_pending: 'Signing out…',

  projects_heading: 'My projects',
  retry: 'Try again',
  cancel: 'Cancel',
  back_to_projects: 'Back to My projects',
  not_specified: 'Not specified',
  company_account_label: 'Company account',
  account_create: 'Create company account',
  account_create_pending: 'Creating company account…',
  account_name_label: 'Company account name',
  account_name_hint: 'The name of your business or team.',
  account_limit_title: 'You cannot create a new company account.',
  account_limit_note:
    'A person can create only one company account; if you need a new one, write to us.',
  account_limit_reached:
    'A person can create only one company account; the one you created before counts even if you are no longer in it. If you need a new one, for a second business for example, we open it for you; write to us. You join the projects of another company account by invitation.',
  account_role_owner: 'Account owner',
  account_role_project_manager: 'Project manager',
  account_role_member: 'Member',
  account_status_active: 'Active',
  account_status_suspended: 'Suspended',
  account_status_closed: 'Closed',
  account_projects_empty: 'This company account has no projects yet.',
  account_inactive: 'This company account is not active, so its projects are not shown.',
  project_label: 'Project',
  project_new: 'New project',
  project_new_account: 'Company account: {name}',
  project_name_label: 'Project name',
  project_code_label: 'Project code',
  project_code_hint: 'A short code, e.g. FG-01. Optional.',
  project_timezone_label: 'Time zone',
  project_timezone_hint: 'The time zone where the project is located.',
  project_create_submit: 'Create project',
  project_create_pending: 'Creating project…',
  project_create_blocked:
    'You cannot create a project in this company account. Only the owner of an active company account can create projects.',
  project_status_label: 'Status',
  project_status_active: 'Active',
  project_status_archived: 'Archived',
  project_setup_pending: 'Setup pending',
  project_setup_pending_help: 'No ready-made package has been installed in this project yet.',
  project_limit_reached: 'This company account has reached the number of projects it can have.',
  project_not_found: 'The project was not found, or you do not have access to it.',
  party_label: 'Party',
  role_label: 'Role',

  list_separator: ', ',
  packages_heading: 'Ready-made packages',
  packages_hint:
    'The project gets its tables, steps and reports from these packages. Choosing a package also chooses the ones it requires.',
  packages_none: 'There are no ready-made packages to install right now. Please report this to us.',
  package_version: 'Version {version}',
  package_requires: 'Requires: {packages}',
  package_locked: 'Cannot be removed; needed for: {packages}.',
  installs_left: 'Installations left: {n}',
  install_last_warning:
    'This is the last installation for this project: once used, it cannot be undone. Check the packages before installing.',
  install_submit: 'Install packages',
  install_pending: 'Installing…',
  install_failed_after_create: 'The project was created, but its packages were not installed.',
  project_setup_waiting: 'Waiting for the account owner to install the ready-made packages.',
  packages_installed_heading: 'Installed packages',
  revert_open: 'Undo installation',
  revert_pending: 'Undoing…',
  revert_confirm_title: 'Undo the installation?',
  revert_confirm_text: "The project returns to 'Setup pending' and you can choose packages again.",
  revert_confirm_cost: 'Installing packages again uses one installation. Installations left: {n}.',
  revert_unavailable:
    'This installation cannot be undone right now. The project may already hold records, invitations or parties.',
  install_forbidden: 'Only the owner of the company account can do this.',
  install_conflict:
    'This request clashed with another one. Check how the project looks now and try again.',
  install_requirement_missing: 'The “{package}” package cannot be installed without “{requires}”.',
  install_major_mismatch:
    '“{package}” needs version {major} of “{requires}”; the catalogue has {found}.',
  install_id_collision:
    '“{package}” cannot be installed: the id “{id}” ({section}) already comes from “{installedBy}”.',
  install_field_collision:
    '“{package}” tries to add fields that already exist on “{recordType}”: {fields}.',
  install_no_admin_role: 'The selected packages contain no role that can manage the project.',

  error_validation_failed: 'Correct the marked fields and try again.',
  error_invalid_request: 'The server could not read the request. Reload the page and try again.',
  error_registration_disabled:
    'New accounts cannot be created on this installation. Ask your system administrator for an account.',
  error_email_taken: 'An account with this email already exists. Try signing in.',
  error_too_many_attempts: 'Too many attempts. Wait a moment and try again.',
  error_too_many_attempts_one: 'Too many attempts. Try again in {minutes} minute.',
  error_too_many_attempts_other: 'Too many attempts. Try again in {minutes} minutes.',
  error_invalid_credentials: 'Email or password is incorrect.',
  error_not_authenticated: 'Your session has ended. Sign in again.',
  error_origin_rejected:
    'This page was opened from an address the server does not accept. Open the address your system administrator gave you.',
  error_payload_too_large:
    'The information you sent is too long. Shorten the fields and try again.',
  error_unsupported_media_type:
    'The request format is not supported. Reload the page and try again.',
  error_service_busy: 'The server is busy right now. Try again in a few seconds.',
  error_internal_error: 'Something went wrong on the server. Try again.',
  error_not_found: 'The requested address was not found. Reload the page and try again.',
  error_forbidden: 'You do not have permission for this action.',
  error_conflict: 'This form can no longer be submitted. Reload the page and try again.',
  error_code_taken: 'This project code is already used in this company account.',
  error_limit_reached: 'The allowed number has been reached, so no more can be created.',
  error_rate_limited: 'Too many attempts. Please try again a little later.',
  error_rate_limited_one: 'Too many attempts. Please try again in {minutes} minute.',
  error_rate_limited_other: 'Too many attempts. Please try again in {minutes} minutes.',
  error_install_rejected: 'The packages could not be installed. Please report this to us.',
  error_already_installed: 'Packages are already installed in this project.',
  error_install_reverted:
    'This installation was undone. You can choose and install packages again.',
  error_install_limit_reached: 'Packages can be installed in this project at most 5 times.',
  error_state_changed: 'The project changed in the meantime. Check how it looks now and try again.',
  error_member_inactive:
    'You cannot install packages because your membership in this project is inactive.',
  error_project_archived: 'Packages cannot be installed or undone in an archived project.',
  error_already_reverted: 'This installation has already been undone.',
  error_install_not_current:
    "This is no longer the project's current installation. Once a role of the project has been changed, the installation can no longer be undone. Check how the project looks now.",
  error_install_in_use:
    'The installation cannot be undone because the project holds data or other members.',
  error_revert_limit_reached:
    'This project has used its last installation; it cannot be undone. If you need different packages, create a new project.',
  error_role_not_allowed:
    'This is about a role with management permission. Only the account owner can do it.',
  error_person_removed:
    'The account owner removed this person from the company account. Only the account owner can bring them back.',
  error_person_not_found:
    'Something changed about this person, so this can no longer be done. Reload the page.',
  error_party_name_taken: 'This project already has a party with this name.',
  error_party_in_use:
    'The type of this party cannot be changed because the party is in use. If you need another type, add a new party.',
  error_already_member: 'This person is already a member of the project.',
  error_setup_pending: 'A ready-made package must be installed in the project first.',
  error_account_inactive: 'This cannot be done because the company account is not active.',
  error_last_owner:
    'The only owner of the company account cannot be removed. Make someone else an account owner first.',
  error_invitation_email_mismatch: 'This invitation was made to another email address.',
  error_invitation_closed:
    'This invitation was accepted, so it cannot be withdrawn. You can remove the person in the list of members.',
  error_invitation_used:
    'This invitation has already been accepted. An invitation link works only once.',
  error_invitation_revoked:
    'This invitation was withdrawn. If you still need one, ask the person who invited you for a new link.',
  error_invitation_expired:
    'This invitation has expired. Ask the person who invited you for a new link.',
  error_invitation_outdated:
    'This invitation cannot be accepted because the project changed after it was made. Ask the person who invited you, or the account owner, for a new link.',
  error_invitation_unavailable:
    'This invitation cannot be used right now. Try again later or ask the person who invited you.',
  error_column_name_taken:
    'These records already have a column with this name. Choose another name.',
  error_table_full: 'This table has the most columns it can have; no more can be added.',
  error_column_in_use: 'Something was written into this column, so it was not undone.',
  error_column_not_removable:
    'This column cannot be removed: the program uses it elsewhere. Nothing was changed.',
  error_option_name_taken: 'The list already has that name. Type another one.',
  error_option_not_closable:
    'This option cannot be turned off: the program uses it elsewhere. Nothing was changed.',
  error_places_full: 'There are as many places as there can be; no more can be added.',
  error_place_not_removable:
    'This place cannot be removed: the program uses it elsewhere. Nothing changed.',
  error_place_in_use:
    'Something was written in this place, so it was not removed. Nothing changed.',
  error_group_not_open:
    'No column can be added to this group: the program writes some of what is in it.',
  error_options_full: 'This list has the most options it can have; no more can be added.',
  error_option_in_use:
    'The option you added has been used, so it was not undone. You can turn the option off instead.',
  error_column_rejected: 'The column cannot be added like this. Nothing was changed.',
  error_table_change_limit_reached:
    'This project has reached the number of table changes for one day. Try again tomorrow. You can still undo the last change.',
  error_invalid_change: 'The role form could not be read. Reload the page and try again.',
  error_role_unknown: 'The project no longer has this role. Reload the page.',
  error_party_required:
    'No party is chosen for this person. Choose it on the “People and invitations” page first.',
  error_party_mismatch:
    'The chosen role cannot be given for the type of this person’s party. Choose another role, or change the party of the person first.',
  error_role_escalation:
    'Only the account owner can make this change: you cannot touch a role with management permission or a role of your own, or give a permission you do not have.',
  error_party_not_allowed: 'You cannot write this record for this party.',
  error_field_read_only: 'You do not have permission to change one of these fields.',
  error_definition_changed:
    'The roles changed while you were looking; your change was not saved. Check the current roles and make it again.',
  error_definition_outdated:
    'This project was set up with an older version of the ready-made package, so its roles can no longer be changed. To change roles, open a new project.',
  error_not_latest: 'Only the last role change can be undone. Check how the roles look now.',
  error_role_in_use: 'Active members have this role. Choose which role they move to first.',
  error_role_has_duty:
    'This role cannot be removed because it has a duty nobody else has, or an inspection point.',
  error_role_name_taken: 'This project already has a role with this name. Choose another name.',
  error_role_limit_reached: 'This project has reached the number of roles it can have.',
  error_no_admin_role: 'The project must keep at least one role that can manage the roles.',
  error_no_definition_editor:
    'After this change no member of the project could manage the roles. Give another member a role with this permission first.',
  error_role_rejected:
    'The role cannot be saved like this: a role with a duty in a step must see the record of that step, or the fields of the role do not go together.',
  error_role_change_limit_reached:
    'This project has reached the number of role changes for one day. Try again tomorrow. You can still undo the last change.',
  error_name_mismatch: 'What you typed is not the same as the name shown. Nothing was changed.',
  error_project_restore_expired:
    'The time to restore this project has passed; it will be or has been deleted for good.',
  error_trash_full:
    'Many projects were deleted in this company account in a short time, so no new one can be created now. You can restore a deleted project.',
  error_trash_full_one:
    'Many projects were deleted in this company account in a short time, so no new one can be created now. Try again in {days} day, or restore a deleted project.',
  error_trash_full_other:
    'Many projects were deleted in this company account in a short time, so no new one can be created now. Try again in {days} days, or restore a deleted project.',
  error_demo_project:
    'This is the demo project: nobody can be invited into it, and it is deleted from the page of the company account.',
  error_demo_unavailable: 'No demo project can be opened at the moment.',
  error_demo_cleaning: 'Your earlier demo projects are being deleted. Try again in a few minutes.',
  error_demo_sample_changed:
    'This demo project could not be finished. If you try again, a new one is opened in its place.',
  error_unknown_field:
    'The table has a field that can no longer be used. Reload the page and try again.',
  error_not_sortable: 'The table cannot be sorted by this field.',
  error_not_filterable: 'The table cannot be filtered by this field.',
  error_unknown_filter: 'This filter is no longer there.',
  error_key_taken: 'This number is in use.',
  error_id_taken: 'This record was saved before. Reload the page and look at the table.',
  error_not_revertible: 'This operation cannot be undone here.',
  error_rules_changed: 'The rules were changed meanwhile; no record was changed.',
  error_names_several:
    'This text has more than one number and cannot be linked at once. Choose in the cell, or upload the file again.',
  error_too_many_records: 'There are more records than can be changed at once; none was changed.',
  error_request_taken:
    'It was not saved: this request was used for another record before. Save again.',
  error_type_not_ready:
    'The definition of this table has a problem; nothing can be written for now.',
  error_person_changed: 'This tab belongs to a session that was closed. Sign in again to save.',
  error_invalid_filter: 'The filter could not be read. Clear it and try again.',
  error_time_zone_unknown:
    'Filtering by day does not work because the time zone of the project is not recognised. Tell the support team.',
  error_doubt_gone: 'This value is not to be checked any more.',
  error_version_conflict:
    'Someone else changed this record while you were looking at it. See how it is now and try again.',
  error_record_deleted: 'This record was deleted. To change it, restore it from the trash first.',
  error_not_deleted: 'This record is not in the trash.',
  error_record_linked: 'This record cannot be deleted: other records are linked to it.',
  error_target_changed: 'The record you chose was changed meanwhile.',
  error_target_deleted:
    'This record cannot be restored: the record it is linked to was deleted too. Restore that one first.',
  error_too_many_dependents:
    'This change cannot be made: the numbers of too many records depend on it. Tell the support team.',
  error_network_error: 'Cannot reach the server. Check your connection and try again.',
  error_unknown_error: 'The server sent an unexpected response. Try again.',

  field_email_required: 'Enter your email address.',
  field_email_invalid: 'Enter a valid email address (e.g. name@example.com).',
  field_email_too_short: 'The email address is too short.',
  field_email_too_long: 'The email address is too long.',
  field_email_invalid_characters:
    'The email address cannot contain spaces or letters outside the English alphabet (such as ç, ğ, ü).',
  field_display_name_required: 'Enter your full name.',
  field_display_name_invalid: 'The full name must contain at least one letter or digit.',
  field_display_name_too_short: 'The full name is too short.',
  field_display_name_too_long: 'The full name can be at most 100 characters.',
  field_display_name_invalid_characters: 'The full name contains a character that is not allowed.',
  field_password_required: 'Enter your password.',
  field_password_invalid: 'This password cannot be used.',
  field_password_too_short: 'The password must be at least 12 characters.',
  field_password_too_long: 'The password is too long. Choose a shorter password.',
  field_password_invalid_characters: 'The password contains a character that is not allowed.',
  field_locale_required: 'Choose a language.',
  field_locale_invalid: 'Choose a valid language.',
  field_locale_too_short: 'Choose a valid language.',
  field_locale_too_long: 'Choose a valid language.',
  field_locale_invalid_characters: 'Choose a valid language.',
  field_id_invalid: 'The form seems to be damaged. Reload the page and try again.',
  field_name_required: 'Enter a name.',
  field_name_too_long: 'The name can be at most 120 characters.',
  field_name_invalid_characters:
    'The name contains a character that is not allowed, or has no letter or digit.',
  field_code_invalid:
    'The project code must start with a letter or digit and contain only A–Z, 0–9, underscore (_) and hyphen (-); at most 20 characters.',
  field_timezone_required: 'Choose a time zone.',
  field_timezone_invalid: 'This time zone is not recognised. Choose another time zone.',
  field_packages_required: 'Choose at least one package.',
  field_packages_invalid:
    'The package choice could not be read. Reload the page and choose the packages again.',
  field_packages_duplicate:
    'A package seems to be chosen twice. Reload the page and choose the packages again.',
  field_packages_unknown:
    'One of the chosen packages is no longer offered. Reload the page and choose the packages again.',
  field_kind_required: 'Choose the party type.',
  field_kind_invalid: 'This party type is not recognised. Choose another type.',
  field_role_keys_required: 'Choose at least one role.',
  field_role_keys_invalid: 'The role choice could not be read. Choose the roles again.',
  field_role_keys_role_unknown:
    'One of the chosen roles is no longer in the project. Reload the page and choose the roles again.',
  field_party_id_required: 'Choose a party.',
  field_party_id_invalid: 'The party choice could not be read. Choose the party again.',
  field_party_id_party_required: 'Choose a party.',
  field_party_id_party_unknown:
    'The chosen party is not in this project. Reload the page and choose the party again.',
  field_party_id_party_mismatch:
    'One of the chosen roles cannot be given to this type of party. Change the role or the party.',
  field_generic_invalid: 'The value in this field was not accepted.',

  ...peopleEn,
  ...inviteEn,
  ...rolesEn,
  ...selectionEn,
  ...closingEn,
  ...demoEn,
  ...templatesEn,
  ...textsEn,
  ...proposalsEn,
  ...importsEn,
  ...exportsEn,
  ...operationsEn,
  ...projectEn,
  ...gridEn,
  ...filtersEn,
  ...columnsEn,
}

export const messages: Readonly<Record<Locale, Readonly<Record<MessageKey, string>>>> = { tr, en }

export function translate(locale: Locale, key: MessageKey): string {
  return messages[locale][key]
}

export type MessageParams = Readonly<Record<string, string | number>>

/** Translates and fills {placeholders}; an unknown placeholder is left as written. */
export function format(locale: Locale, key: MessageKey, params: MessageParams = {}): string {
  return translate(locale, key).replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params[name]
    return value === undefined ? whole : String(value)
  })
}

export type Translate = (key: MessageKey, params?: MessageParams) => string

export const translator =
  (locale: Locale): Translate =>
  (key, params) =>
    format(locale, key, params)

export const errorKey = (code: ErrorCode): MessageKey => `error_${code}`

const FIELD_KEY_PART = {
  email: 'email',
  displayName: 'display_name',
  password: 'password',
  locale: 'locale',
  id: 'id',
  name: 'name',
  code: 'code',
  timezone: 'timezone',
  packages: 'packages',
  templateId: 'template',
  kind: 'kind',
  roleKeys: 'role_keys',
  partyId: 'party_id',
} as const satisfies Record<FormField, string>

const isMessageKey = (key: string): key is MessageKey => Object.hasOwn(tr, key)

/** field_<field>_<rule>; a pair the contract never sends gets the generic field message. */
export function fieldErrorKey(field: FormField, rule: FieldRule): MessageKey {
  const key = `field_${FIELD_KEY_PART[field]}_${rule}`
  return isMessageKey(key) ? key : 'field_generic_invalid'
}

const DEFAULT_LOCALE: Locale = 'tr'

/** First browser language we have labels for; Turkish otherwise. */
export function pickLocale(languages: readonly string[]): Locale {
  for (const language of languages) {
    const base = language.toLowerCase().split('-')[0]
    const match = LOCALES.find((locale) => locale === base)
    if (match !== undefined) return match
  }
  return DEFAULT_LOCALE
}

export const isLocale = (value: string): value is Locale =>
  (LOCALES as readonly string[]).includes(value)
