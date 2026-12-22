import type { ReactElement, ReactNode } from 'react'
import { LOCALES, type Locale, type MessageKey, type Translate } from '../messages.ts'
import { BrandMark } from '../ui/BrandMark.tsx'

const LOCALE_NAME: Readonly<Record<Locale, MessageKey>> = {
  tr: 'locale_name_tr',
  en: 'locale_name_en',
}

export interface AuthLayoutProps {
  readonly t: Translate
  readonly locale: Locale
  readonly onLocale: (locale: Locale) => void
  /** While the session loads the card keeps its place and is marked busy. */
  readonly busy?: boolean
  readonly children?: ReactNode
}

/** The centred card used by login and register: product name, card, language switch. */
export function AuthLayout({
  t,
  locale,
  onLocale,
  busy = false,
  children,
}: AuthLayoutProps): ReactElement {
  return (
    <main className="auth-page">
      <p className="brand auth-brand">
        <BrandMark />
        <span>{t('app_title')}</span>
      </p>
      <section className="auth-card" aria-busy={busy}>
        {children}
      </section>
      <nav className="locale-switch" aria-label={t('language_switch_label')}>
        {LOCALES.map((option) => (
          <button
            key={option}
            type="button"
            lang={option}
            aria-pressed={option === locale}
            onClick={() => {
              onLocale(option)
            }}
          >
            {t(LOCALE_NAME[option])}
          </button>
        ))}
      </nav>
    </main>
  )
}

export function AuthCardSkeleton(): ReactElement {
  return <div className="auth-skeleton" aria-hidden="true" />
}
