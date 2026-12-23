/** Days and moments (decision 0019 §2). A day has no time zone; a moment always says its own and is kept in UTC. */
import { LIMITS } from './limits.ts'

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/u
const MOMENT =
  /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:[.,](\d{1,9}))?)?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/u

const inYears = (year: number): boolean => year >= LIMITS.years.first && year <= LIMITS.years.last

/** Null: no such day in the calendar, or not in a year we keep. */
export function checkDay(raw: string): string | null {
  const [, year = '', month = '', day = ''] = DAY.exec(raw) ?? []
  if (!inYears(Number(year))) return null
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  return date.toISOString().slice(0, 10) === raw ? raw : null
}

/** To the thousandth of a second; what is finer is cut off. Null: no such moment, or it does not say its zone. */
export function checkMoment(raw: string): string | null {
  const [, day = '', hour = '', minute = '', second = '00', part = '', zone = ''] =
    MOMENT.exec(raw) ?? []
  if (checkDay(day) === null) return null
  const thousandths = part.slice(0, 3).padEnd(3, '0')
  const moment = new Date(`${day}T${hour}:${minute}:${second}.${thousandths}${zone}`)
  // the zone can carry it over the end of the first or the last year
  return inYears(moment.getUTCFullYear()) ? moment.toISOString() : null
}
