import type { ErrorCode, FieldRule, FormField } from './api/contract.ts'

// Every text the user sees lives here, in Turkish and English. Components never hard-code text.
// Placeholders are written {name} and filled by format().
export const LOCALES = ['tr', 'en'] as const
export type Locale = (typeof LOCALES)[number]

const tr = {
  app_title: 'Qualitek',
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

  home_heading: 'Hoş geldiniz, {name}',
  home_placeholder: 'Projeleriniz bu sayfada listelenecek.',
  account_label: 'Hesap',
  sign_out: 'Çıkış yap',
  sign_out_pending: 'Çıkış yapılıyor…',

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
  error_network_error: 'Sunucuya ulaşılamadı. Bağlantınızı denetleyip yeniden deneyin.',
  error_unknown_error: 'Sunucudan beklenmeyen bir yanıt geldi. Yeniden deneyin.',

  field_email_required: 'E-posta adresinizi girin.',
  field_email_invalid: 'Geçerli bir e-posta adresi girin (ör. ad@firma.com).',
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
} as const

export type MessageKey = keyof typeof tr

const en: Readonly<Record<MessageKey, string>> = {
  app_title: 'Qualitek',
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

  home_heading: 'Welcome, {name}',
  home_placeholder: 'Your projects will be listed on this page.',
  account_label: 'Account',
  sign_out: 'Sign out',
  sign_out_pending: 'Signing out…',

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
  error_network_error: 'Cannot reach the server. Check your connection and try again.',
  error_unknown_error: 'The server sent an unexpected response. Try again.',

  field_email_required: 'Enter your email address.',
  field_email_invalid: 'Enter a valid email address (e.g. name@company.com).',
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
} as const satisfies Record<FormField, string>

export const fieldErrorKey = (field: FormField, rule: FieldRule): MessageKey =>
  `field_${FIELD_KEY_PART[field]}_${rule}`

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
