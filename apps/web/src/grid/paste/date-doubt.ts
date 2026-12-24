import { sheetDay, sureDay, type DateOrder, type SheetDay } from '../write/read-day.ts'
import { visible } from '../write/read-cell.ts'
import type { FoundText } from './column.ts'

// In which order a column of days is written (decision 0027, section 6). The evidence is looked for in this column
// only, whatever stands between the numbers.

export interface DateOption {
  readonly order: DateOrder
  /** What each of the samples is then, `YYYY-MM-DD`; null: no day at all. */
  readonly days: readonly (string | null)[]
  /** Another cell of the column cannot be written so (12.13.2026 where the day is first). */
  readonly isContradicted: boolean
}

export interface DateEvidence {
  /** Known without asking: the page only says it. */
  readonly settled: DateOrder | null
  readonly isMixed: boolean
  readonly ask: {
    /** Mostly one; more where one alone looks the same in two of the orders. */
    readonly samples: readonly FoundText[]
    readonly options: readonly DateOption[]
    /** Chosen when the question appears; it is no answer before the person goes on. */
    readonly suggested: DateOrder | null
  } | null
}

const NOTHING: DateEvidence = { settled: null, isMixed: false, ask: null }
const LONG_ORDERS = ['day', 'month'] as const
const ORDERS = ['day', 'month', 'year'] as const

type Day = SheetDay & { readonly kind: 'day' }
interface Found extends FoundText {
  readonly said: Day
}

/** Whether a day may be written in this order; one whose year has four digits says nothing of a year that comes first. */
const allows = ({ possible, ways }: Day, order: DateOrder): boolean =>
  !possible.includes(order) || ways.some((way) => way.order === order)

const dayIn = ({ ways }: Day, order: DateOrder): string | null =>
  ways.find((way) => way.order === order)?.day ?? null

const distinct = ({ ways }: Day): number => new Set(ways.map(({ day }) => day)).size

/** Whether this cell shows that the two orders are not the same. */
const tellsApart = ({ said }: Found, a: DateOrder, b: DateOrder): boolean =>
  said.possible.includes(a) && said.possible.includes(b) && dayIn(said, a) !== dayIn(said, b)

/** Two orders that make the same day of every cell are one answer: of 26-Dec-12 the month cannot come first. */
function differentOrders(
  found: readonly Found[],
  orders: readonly DateOrder[],
  suggested: DateOrder | null,
): readonly DateOrder[] {
  return orders.filter(
    (order, i) =>
      order === suggested ||
      orders.slice(0, i).every((before) => found.some((one) => tellsApart(one, before, order))),
  )
}

/** First the cell with the most different days, then what it leaves alike. */
function samplesOf(
  found: readonly Found[],
  best: Found,
  orders: readonly DateOrder[],
): readonly Found[] {
  const pairs = orders.flatMap((a, i) => orders.slice(i + 1).map((b) => [a, b] as const))
  return pairs.reduce<readonly Found[]>(
    (samples, [a, b]) => {
      if (samples.some((one) => tellsApart(one, a, b))) return samples
      const other = found.find((one) => tellsApart(one, a, b))
      return other === undefined ? samples : [...samples, other]
    },
    [best],
  )
}

function question(
  found: readonly Found[],
  allowed: readonly DateOrder[],
  suggested: DateOrder | null,
): DateEvidence['ask'] {
  const best = found.reduce((most, one) => (distinct(one.said) > distinct(most.said) ? one : most))
  const orders = differentOrders(
    found,
    best.said.ways.map(({ order }) => order),
    suggested,
  )
  const samples = samplesOf(found, best, orders)
  return {
    samples: samples.map(({ text, row }) => ({ text, row })),
    options: orders.map((order) => ({
      order,
      days: samples.map(({ said }) => dayIn(said, order)),
      isContradicted: !allowed.includes(order),
    })),
    suggested,
  }
}

export function dateEvidence(texts: readonly FoundText[], today: string): DateEvidence {
  const found = texts.flatMap((one): readonly Found[] => {
    const said = sheetDay(visible(one.text), today)
    // One that is no day in any order (45.45.2026) says nothing of the others.
    return said.kind === 'day' && said.ways.length > 0 ? [{ ...one, said }] : []
  })
  const short = found.filter(({ said }) => said.isShortYear)
  const isShort = short.length > 0
  const orders = (isShort ? ORDERS : LONG_ORDERS).filter((order) =>
    found.every(({ said }) => allows(said, order)),
  )
  if (orders.length === 0) return { ...NOTHING, isMixed: true }
  if (isShort) return { ...NOTHING, ask: question(short, orders, null) }
  if (found.length === 0) return NOTHING
  if (orders.length === 1) {
    const [only] = orders
    return only === 'day'
      ? { ...NOTHING, settled: 'day' }
      : { ...NOTHING, ask: question(found, orders, 'month') }
  }
  // 08.08.2026 is one day in any order.
  return found.every(({ said }) => sureDay(said) !== undefined)
    ? NOTHING
    : { ...NOTHING, ask: question(found, orders, null) }
}
