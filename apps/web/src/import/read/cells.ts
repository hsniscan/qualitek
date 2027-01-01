import { ReadRefusal, type CellRange, type CellValue, type DateCell } from './contract.ts'

/** What the number format of a cell shows. `elapsed` is a length of time, such as 36:30. */
export type NumberKind = 'number' | 'date' | 'time' | 'elapsed'

const MAX_COLUMN = 16_384
const MAX_ROW = 1_048_576
const DAY_SECONDS = 86_400
/** 31 December 9999, the last day of Excel. */
const LAST_DAY = 2_958_465
/** The days between the two calendars of Excel. */
const DAYS_1904 = 1462

/** The formats without a text in the file (ECMA-376, 18.8.30), with those of East Asia. */
export function builtInKind(id: number): NumberKind {
  if (id === 46) return 'elapsed'
  if ((id >= 18 && id <= 21) || (id >= 32 && id <= 35) || id === 45 || id === 47) return 'time'
  if ((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58)) return 'date'
  return 'number'
}

export function formatKind(code: string): NumberKind {
  // Quoted text, escaped letters, spacing, then colours, conditions and languages, but not [h].
  const plain = code
    .replace(/"[^"]*"|\\.|_.|\*./g, '')
    .replace(/\[(?!(?:h+|m+|s+)\])[^\]]*\]/gi, '')
    .split(';')[0]
  if (plain === undefined) return 'number'
  if (/\[/.test(plain)) return 'elapsed'
  if (/[dy]/i.test(plain)) return 'date'
  if (/[hs]/i.test(plain)) return 'time'
  return /m/i.test(plain) ? 'date' : 'number'
}

const two = (n: number): string => String(n).padStart(2, '0')
const clock = (seconds: number): string => {
  const rest = seconds % 60
  const minutes = `${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}`
  return rest === 0 ? minutes : `${minutes}:${two(rest)}`
}

/** A number stays a number if its format shows a date but no such day exists; 0 is an empty source. */
export function numberCell(value: number, kind: NumberKind, from1904: boolean): CellValue {
  if (kind === 'number' || value < 0) return value
  if (kind === 'elapsed' || (kind === 'time' && value < 1)) {
    return clock(Math.round(value * DAY_SECONDS))
  }
  const seconds = Math.round((value + (from1904 ? DAYS_1904 : 0)) * DAY_SECONDS)
  const day = Math.floor(seconds / DAY_SECONDS)
  if (value < 1 || day > LAST_DAY) return value
  // Excel has a 29 February 1900 that never was: the days before it are one off.
  const unixDay = day < 60 ? day - 25_568 : day - 25_569
  const moment = new Date((unixDay * DAY_SECONDS + (seconds % DAY_SECONDS)) * 1000)
  return dateCell(moment.toISOString().slice(0, 19))
}

const dateCell = (moment: string): DateCell => ({ date: moment.replace('T00:00:00', '') })

/** The strict kind of .xlsx writes dates and times as text. */
export function isoCell(value: string): CellValue {
  const [, day, time] = /^(\d{4}-\d\d-\d\d)?T?(\d\d:\d\d:\d\d)?(?:\.\d+)?Z?$/.exec(value) ?? []
  if (day !== undefined) return dateCell(time === undefined ? day : `${day}T${time}`)
  return time?.replace(/:00$/, '') ?? cellText(value)
}

/**
 * `_x000D_` is how Excel writes a character that XML may not carry. Control characters are left out,
 * because the database takes no NUL and nobody sees the others; lines and tabs stay.
 */
export function cleanText(raw: string): string {
  const text = raw.includes('_x')
    ? raw.replace(/_x([0-9A-Fa-f]{4})_/g, (_, hex: string) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      )
    : raw
  if (!/[^\P{Cc}\t\n]/u.test(text)) return text.toWellFormed()
  return text
    .replace(/\r\n?|\v|\f/g, '\n')
    .replace(/[^\P{Cc}\t\n]/gu, '')
    .toWellFormed()
}

export function cellText(raw: string): string | null {
  const text = cleanText(raw)
  return text.trim() === '' ? null : text
}

/** A, B, …, AA: as Excel calls its columns. */
export function letterOf(column: number): string {
  let [left, letters] = [column, '']
  while (left > 0) {
    letters = String.fromCharCode(65 + ((left - 1) % 26)) + letters
    left = Math.floor((left - 1) / 26)
  }
  return letters
}

/** The column of `AB12`. */
export function columnOf(address: string): number {
  let column = 0
  for (let i = 0; i < address.length; i++) {
    const letter = address.charCodeAt(i) - 64
    if (letter < 1 || letter > 26) break
    column = column * 26 + letter
  }
  if (column < 1 || column > MAX_COLUMN) throw new ReadRefusal('damaged')
  return column
}

export function rowNumber(text: string): number {
  const row = Number(text)
  if (!Number.isInteger(row) || row < 1 || row > MAX_ROW) throw new ReadRefusal('damaged')
  return row
}

export function rangeOf(ref: string): CellRange {
  const [from = '', to = from] = ref.split(':')
  const row = (address: string): number => rowNumber(address.replace(/^[A-Z]+/, ''))
  return {
    fromRow: row(from),
    fromColumn: columnOf(from),
    toRow: row(to),
    toColumn: columnOf(to),
  }
}
