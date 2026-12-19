// Every text the user sees lives here, in Turkish and English. Components never hard-code text.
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
  checked_at_label: 'Son denetim',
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
  checked_at_label: 'Last checked',
}

export const messages: Readonly<Record<Locale, Readonly<Record<MessageKey, string>>>> = { tr, en }

export function translate(locale: Locale, key: MessageKey): string {
  return messages[locale][key]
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
