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

/** What a text says of a day before anybody knows which number is what; the parts are as they were written. */
type Shape =
  /** Four digits of the year first, or a month by its name and four digits of the year: said in one way only. */
  | { readonly kind: 'whole'; readonly day: string | null }
  | {
      readonly kind: 'numbers'
      readonly first: string
      readonly second: string
      readonly year?: string
    }
  | {
      readonly kind: 'named'
      readonly first: string
      readonly month: number
      readonly year?: string
    }

const withYear = (year: string | undefined): { year?: string } =>
  year === undefined ? {} : { year }

function shapeOf(text: string): Shape | null {
  const bare = text.replace(MIDNIGHT, '')
  const iso = YEAR_FIRST.exec(bare)
  if (iso !== null) {
    return { kind: 'whole', day: dayOf(Number(iso[1]), Number(iso[3]), Number(iso[4])) }
  }
  const [, first, , second = '', year] = DAY_FIRST.exec(bare) ?? []
  if (first !== undefined) return { kind: 'numbers', first, second, ...withYear(year) }
  const run = RUN_YEAR_FIRST.exec(bare)
  const day = run === null ? null : dayOf(Number(run[1]), Number(run[2]), Number(run[3]))
  if (day !== null) return { kind: 'whole', day }
  const short = RUN.exec(bare)
  if (short !== null) {
    return {
      kind: 'numbers',
      first: short[1] ?? '',
      second: short[2] ?? '',
      ...withYear(short[3]),
    }
  }
  const named = NAMED.exec(bare)
  const month = monthOf(named?.[2] ?? '')
  return named === null || month === null
    ? null
    : { kind: 'named', first: named[1] ?? '', month, ...withYear(named[3]) }
}

/** `YYYY-MM-DD`; null when it is no day. `text` is clean; `today` is the day of the project, written the same way. */
export function readDay(text: string, today: string): string | null {
  const shape = shapeOf(text)
  if (shape === null || shape.kind === 'whole') return shape?.day ?? null
  const month = shape.kind === 'named' ? shape.month : Number(shape.second)
  return dayFirst(shape.first, month, shape.year, today)
}

/** Which part of a day a worksheet writes first. A month first has the year last, as the day first has. */
export type DateOrder = 'day' | 'month' | 'year'

/** A day under one of the orders its parts allow; null where the calendar has no such day (31.11). */
export interface DayInOrder {
  readonly order: DateOrder
  readonly day: string | null
}

export type SheetDay =
  | { readonly kind: 'none' | 'no_year' }
  /**
   * `possible`: the orders a text of this shape can be written in at all; `ways`: those its numbers allow. A day that
   * needs no order has none in either.
   */
  | {
      readonly kind: 'day'
      readonly whole?: string | null
      readonly possible: readonly DateOrder[]
      readonly ways: readonly DayInOrder[]
      readonly isShortYear: boolean
    }

function inOrder(
  order: DateOrder,
  year: string,
  month: number,
  day: string,
  today: string,
): readonly DayInOrder[] {
  const mayBe = month >= 1 && month <= 12 && Number(day) >= 1 && Number(day) <= 31
  return mayBe ? [{ order, day: dayOf(fullYear(year, today), month, Number(day)) }] : []
}

/**
 * All that a day copied from a worksheet may mean (decision 0027, section 6). Nothing is guessed here: neither a year
 * that is not written, nor which of two numbers is the month.
 */
export function sheetDay(text: string, today: string): SheetDay {
  const shape = shapeOf(text)
  if (shape === null) return { kind: 'none' }
  if (shape.kind === 'whole') {
    return { kind: 'day', whole: shape.day, possible: [], ways: [], isShortYear: false }
  }
  const { first, year } = shape
  if (year === undefined) return { kind: 'no_year' }
  const isShortYear = year.length === 2
  if (shape.kind === 'named' && !isShortYear) {
    const whole = dayFirst(first, shape.month, year, today)
    return { kind: 'day', whole, possible: [], ways: [], isShortYear }
  }
  const isNamed = shape.kind === 'named'
  const second = isNamed ? shape.month : Number(shape.second)
  return {
    kind: 'day',
    possible: isShortYear ? ['day', 'month', 'year'] : ['day', 'month'],
    ways: [
      ...inOrder('day', year, second, first, today),
      // A month that has a name is the month wherever it stands.
      ...(isNamed
        ? inOrder('month', year, second, first, today)
        : inOrder('month', year, Number(first), shape.second, today)),
      ...(isShortYear && first.length === 2 ? inOrder('year', first, second, year, today) : []),
    ],
    isShortYear,
  }
}

/**
 * The one day all its ways agree on; undefined where they do not. Two digits of a year are never sure: which hundred
 * years they belong to is not written.
 */
export function sureDay({
  whole,
  ways,
  isShortYear,
}: SheetDay & { readonly kind: 'day' }): string | null | undefined {
  if (whole !== undefined) return whole
  const [first, ...others] = ways
  if (first === undefined) return null
  return !isShortYear && others.every(({ day }) => day === first.day) ? first.day : undefined
}

export type SheetDayCode = 'invalid_date' | 'no_year' | 'ambiguous_date' | 'other_date_order'

/** The day, once somebody said how the column is written; `order` null: nobody did, and only a sure day is read. */
export function readSheetDay(
  text: string,
  today: string,
  order: DateOrder | null,
): { readonly day: string } | { readonly code: SheetDayCode } {
  const said = sheetDay(text, today)
  if (said.kind !== 'day') return { code: said.kind === 'none' ? 'invalid_date' : 'no_year' }
  if (order !== null && said.possible.includes(order) && said.ways.length > 0) {
    const way = said.ways.find((one) => one.order === order)
    if (way === undefined) return { code: 'other_date_order' }
    return way.day === null ? { code: 'invalid_date' } : { day: way.day }
  }
  const day = sureDay(said)
  if (day === undefined) return { code: 'ambiguous_date' }
  return day === null ? { code: 'invalid_date' } : { day }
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
