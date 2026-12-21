import type { ErrorCode, FieldRule, FormField } from './api/contract.ts'

// Every text the user sees lives here, in Turkish and English. Components never hard-code text.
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

  account_label: 'Hesap',
  sign_out: 'Çıkış yap',
  sign_out_pending: 'Çıkış yapılıyor…',

  projects_heading: 'Projelerim',
  retry: 'Yeniden dene',
  cancel: 'Vazgeç',
  back_to_projects: 'Projelerime dön',
  code_missing: 'Kod yok',
  code_missing_mark: '—',
  accounts_empty_title: 'Henüz bir firma hesabınız yok.',
  accounts_empty_text:
    'Projeler bir firma hesabının altında açılır. Başlamak için firma hesabınızı oluşturun.',
  company_account_label: 'Firma hesabı',
  account_create: 'Firma hesabı oluştur',
  account_create_pending: 'Firma hesabı oluşturuluyor…',
  account_name_label: 'Firma hesabı adı',
  account_name_hint: 'Şirketinizin ya da ekibinizin adı.',
  account_limit_reached:
    'Açabileceğiniz firma hesabı sayısına ulaştınız. Daha fazlası için destek ile iletişime geçin.',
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
  project_limit_reached:
    'Bu firma hesabında açılabilecek proje sayısına ulaşıldı. Daha fazlası için destek ile iletişime geçin.',
  project_not_found: 'Proje bulunamadı ya da bu projeye erişiminiz yok.',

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
  error_limit_reached:
    'İzin verilen sayıya ulaşıldığı için yenisi açılamıyor. Daha fazlası için destek ile iletişime geçin.',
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
  field_generic_invalid: 'Bu alandaki değer kabul edilmedi.',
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

  account_label: 'Account',
  sign_out: 'Sign out',
  sign_out_pending: 'Signing out…',

  projects_heading: 'My projects',
  retry: 'Try again',
  cancel: 'Cancel',
  back_to_projects: 'Back to My projects',
  code_missing: 'No code',
  code_missing_mark: '—',
  accounts_empty_title: 'You do not have a company account yet.',
  accounts_empty_text:
    'Projects are created under a company account. Create your company account to get started.',
  company_account_label: 'Company account',
  account_create: 'Create company account',
  account_create_pending: 'Creating company account…',
  account_name_label: 'Company account name',
  account_name_hint: 'The name of your business or team.',
  account_limit_reached:
    'You have reached the number of company accounts you can create. Contact support if you need more.',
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
  project_limit_reached:
    'This company account has reached the number of projects it can have. Contact support if you need more.',
  project_not_found: 'The project was not found, or you do not have access to it.',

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
  error_limit_reached:
    'The allowed number has been reached, so no more can be created. Contact support if you need more.',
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
  field_generic_invalid: 'The value in this field was not accepted.',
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
