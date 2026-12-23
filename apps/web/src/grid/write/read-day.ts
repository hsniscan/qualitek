import { foldKey } from '@qualitek/engine/records'

// Days as people type them (decision 0024, section 2). The day comes first in both languages: nobody on
// the site writes the month first, and 03/04 must not be two days for two readers.

/** By their first three letters, in both languages; the Turkish ones also without their hooks. */
const MONTHS: Readonly<Record<string, number>> = {
  ...{ oca: 1, jan: 1, şub: 2, sub: 2, feb: 2, mar: 3, nis: 4, apr: 4, may: 5, haz: 6, jun: 6 },
  ...{ tem: 7, jul: 7, ağu: 8, agu: 8, aug: 8, eyl: 9, sep: 9, eki: 10, oct: 10, kas: 11, nov: 11 },
  ...{ ara: 12, dec: 12 },
}

/** The time of a day without one, as a worksheet copies it. */
const MIDNIGHT = /[ T]0{1,2}:00(?::00(?:[.,]0+)?)?$/u
const YEAR_FIRST = /^(\d{4})([-./])(\d{1,2})\2(\d{1,2})$/u
const DAY_FIRST = /^(\d{1,2})( ?[-./] ?| )(\d{1,2})(?:\2(\d{4}|\d{2})|\.)?$/u
const NAMED = /^(\d{1,2})[-./ ]{0,2}(\p{L}{3,9})\.?(?:[-./ ]{1,2}(\d{4}|\d{2}))?$/u
const RUN = /^(\d{2})(\d{2})(\d{4})$/u
const RUN_YEAR_FIRST = /^((?:19|20|21)\d{2})(\d{2})(\d{2})$/u

const two = (n: number): string => String(n).padStart(2, '0')

/** Null: the calendar has no such day. */
function dayOf(year: number, month: number, day: number): string | null {
  const text = `${String(year).padStart(4, '0')}-${two(month)}-${two(day)}`
  const date = new Date(Date.UTC(2000, month - 1, day))
  date.setUTCFullYear(year, month - 1, day)
  return date.toISOString().startsWith(text) ? text : null
}

const HALF_A_YEAR = 184 * 24 * 60 * 60 * 1000
const timeOf = (day: string): number => Date.parse(`${day}T00:00:00Z`)

/** Two digits: from eighty years ago to twenty from now. */
function fullYear(text: string, today: string): number {
  if (text.length === 4) return Number(text)
  const now = Number(today.slice(0, 4))
  const inThis = now - (now % 100) + Number(text)
  return inThis > now + 20 ? inThis - 100 : inThis
}

/** Of the days of this name the nearest to today: on 5 January "30.12" was last week. */
function nearest(month: number, day: number, today: string): string | null {
  const year = Number(today.slice(0, 4))
  const away = (one: string): number => Math.abs(timeOf(one) - timeOf(today))
  // Every other day has one within half a year; 29 February may have none for years.
  const found = [year - 1, year, year + 1]
    .flatMap((one) => dayOf(one, month, day) ?? [])
    .filter((one) => away(one) <= HALF_A_YEAR)
  return found.reduce<string | null>(
    (best, one) => (best === null || away(one) < away(best) ? one : best),
    null,
  )
}

function dayFirst(
  day: string,
  month: number,
  year: string | undefined,
  today: string,
): string | null {
  if (month < 1 || month > 12) return null
  return year === undefined
    ? nearest(month, Number(day), today)
    : dayOf(fullYear(year, today), month, Number(day))
}

/** `YYYY-MM-DD`; null when it is no day. `text` is clean; `today` is the day of the project, written the same way. */
export function readDay(text: string, today: string): string | null {
  const bare = text.replace(MIDNIGHT, '')
  const iso = YEAR_FIRST.exec(bare)
  if (iso !== null) return dayOf(Number(iso[1]), Number(iso[3]), Number(iso[4]))
  const plain = DAY_FIRST.exec(bare)
  if (plain !== null) return dayFirst(plain[1] ?? '', Number(plain[3]), plain[4], today)
  const run = RUN_YEAR_FIRST.exec(bare)
  if (run !== null) {
    const day = dayOf(Number(run[1]), Number(run[2]), Number(run[3]))
    if (day !== null) return day
  }
  const short = RUN.exec(bare)
  if (short !== null) return dayFirst(short[1] ?? '', Number(short[2]), short[3], today)
  const [, day, name = '', year] = NAMED.exec(bare) ?? []
  const month = monthOf(name)
  return day === undefined || month === null ? null : dayFirst(day, month, year, today)
}

const FULL = [
  ...['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim'],
  ...[
    'kasım',
    'aralık',
    'subat',
    'agustos',
    'eylul',
    'january',
    'february',
    'march',
    'april',
    'may',
  ],
  ...['june', 'july', 'august', 'september', 'october', 'november', 'december', 'sept'],
].map(foldKey)

/** The name in full or its first three letters; "marx" is no month. */
function monthOf(name: string): number | null {
  const word = foldKey(name)
  const month = MONTHS[word.slice(0, 3)]
  return month !== undefined && (word.length === 3 || FULL.includes(word)) ? month : null
}
