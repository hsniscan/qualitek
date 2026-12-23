import type { Locale } from '../messages.ts'

// How a day and a name from the definition are written, the same way on every page.

const formats = new Map<string, Intl.DateTimeFormat>()

/** Making one is slow, and a list needs the same one on every row: kept per language and zone. */
function formatOf(locale: Locale, timeZone: string, withTime: boolean): Intl.DateTimeFormat {
  const key = `${locale} ${timeZone} ${String(withTime)}`
  const kept = formats.get(key)
  if (kept !== undefined) return kept
  const time = withTime ? ({ timeStyle: 'short' } as const) : {}
  const made = new Intl.DateTimeFormat(locale, { dateStyle: 'long', ...time, timeZone })
  formats.set(key, made)
  return made
}

function format(value: string, locale: Locale, timeZone: string, withTime: boolean): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  try {
    return formatOf(locale, timeZone, withTime).format(date)
  } catch {
    return value
  }
}

/**
 * The day of a moment the server sent, in the reader's language ("11 Aralık 2026"). The day depends
 * on where one stands, so the caller always names the zone: the project's own (project.timezone) on
 * a page about one project, browserTimeZone() where there is none. A value that is not a date, or a
 * zone the browser does not know, shows the value as it came instead of taking the page down.
 */
export const formatDay = (value: string, locale: Locale, timeZone: string): string =>
  format(value, locale, timeZone, false)

/** The same with the time of day, where something ends at that moment and not with the day. */
export const formatMoment = (value: string, locale: Locale, timeZone: string): string =>
  format(value, locale, timeZone, true)

/**
 * A { tr, en } label in the reader's language. A project need not carry every language: then any
 * name it does have is better than none, and `fallback` (the key) comes last.
 */
export const labelText = (
  label: Readonly<Record<string, string>>,
  locale: Locale,
  fallback: string,
): string => label[locale] ?? Object.values(label)[0] ?? fallback
