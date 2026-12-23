/**
 * The time a request is answered at, in the time zone of the project (decision 0019 §1). A day is one on the wall of the
 * site: which day it is, and on which one a moment falls, is told nowhere else.
 */
export interface Clock {
  /** `project.timezone`. */
  readonly timeZone: string
  readonly now: Date
  /** The day it is there, `YYYY-MM-DD`. */
  readonly today: string
  /** The day a moment falls on there. */
  readonly dayOf: (moment: Date) => string
}

/** Throws a RangeError for a zone nobody knows and for a moment that is none. */
export function clockAt(now: Date, timeZone: string): Clock {
  const format = new Intl.DateTimeFormat('en-US', {
    ...{ timeZone, calendar: 'gregory', numberingSystem: 'latn' },
    ...{ year: 'numeric', month: '2-digit', day: '2-digit' },
  })
  const dayOf = (moment: Date): string => {
    const parts = new Map(format.formatToParts(moment).map(({ type, value }) => [type, value]))
    return ['year', 'month', 'day'].map((type) => parts.get(type as 'day') ?? '').join('-')
  }
  return Object.freeze({ timeZone, now: new Date(now), today: dayOf(now), dayOf })
}
