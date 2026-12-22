import type { Locale } from '../messages.ts'

// How a day and a name from the definition are written, the same way on every page.

/**
 * The day of a moment the server sent, in the reader's language ("11 Aralık 2026"). The day depends
 * on where one stands, so the caller always names the zone: the project's own (project.timezone) on
 * a page about one project, browserTimeZone() where there is none. A value that is not a date, or a
 * zone the browser does not know, shows the value as it came instead of taking the page down.
 */
export function formatDay(value: string, locale: Locale, timeZone: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone }).format(date)
  } catch {
    return value
  }
}

/**
 * A { tr, en } label in the reader's language. A project need not carry every language: then any
 * name it does have is better than none, and `fallback` (the key) comes last.
 */
export const labelText = (
  label: Readonly<Record<string, string>>,
  locale: Locale,
  fallback: string,
): string => label[locale] ?? Object.values(label)[0] ?? fallback
