import { formatDay } from '../../ui/show.ts'
import type { Locale } from '../../messages.ts'
import type { DateOrder } from '../write/read-day.ts'
import type { DecimalSign } from '../write/read-number.ts'
import type { EmptyPartAnswer, NothingAnswer, PercentAnswer } from './answers.ts'
import type { ColumnReading } from './column.ts'
import type { Doubt } from './doubts.ts'
import { LIST_SIGN, sayIn, type PasteMessageKey } from './messages-paste.ts'
import { SKIP, type Asked } from './questions.ts'

// The questions of a paste and what came of them, in words (decision 0027, section 6).

export type NameOf = (path: string) => string

/**
 * A number as it was read, for the eyes of who compares it with the worksheet: not in groups of three, so that 1250 is
 * not taken for the 1.250 that is there, and with all of its decimals.
 */
export function readNumberText(value: number, locale: Locale, unit?: string): string {
  const isShare = unit === '%'
  return new Intl.NumberFormat(locale, {
    ...{ useGrouping: false, maximumFractionDigits: 10 },
    style: isShare ? 'percent' : 'decimal',
  }).format(isShare ? value / 100 : value)
}

export const ORDERS: Readonly<Record<DateOrder, PasteMessageKey>> = {
  day: 'order_day',
  month: 'order_month',
  year: 'order_year',
}

export interface Choice {
  readonly id: string
  readonly label: string
  /** More of it, each a sentence. */
  readonly help: string
}

export interface AskedInWords {
  readonly title: string
  readonly choices: readonly Choice[]
}

/** One beside the other, of which each is one answer: "8 Aralık 2026; 9 Aralık 2026". */
const beside = (texts: readonly string[]): string => texts.join(LIST_SIGN)

const quoted = (words: readonly string[]): string => words.map((word) => `“${word}”`).join(', ')

type DateDoubt = Extract<Doubt, { readonly kind: 'date_order' }>

function dateChoices({ options, suggested }: DateDoubt, locale: Locale): readonly Choice[] {
  const say = sayIn(locale)
  return options.map(({ order, days, isContradicted, years }) => ({
    id: order,
    label: beside(
      days.map((day) => (day === null ? say('no_day') : formatDay(day, locale, 'UTC'))),
    ),
    help: [
      `${say(ORDERS[order])}.`,
      ...(isContradicted ? [say('order_contradicted')] : []),
      ...(order === suggested ? [say('order_suggested')] : []),
      ...(years === null
        ? []
        : [
            years.first === years.last
              ? say('order_year_only', { first: years.first })
              : say('order_years', { first: years.first, last: years.last }),
          ]),
    ].join(' '),
  }))
}

const DECIMALS: Readonly<Record<DecimalSign, PasteMessageKey>> = {
  ',': 'decimal_comma',
  '.': 'decimal_point',
}
const PARTS: Readonly<Record<EmptyPartAnswer, readonly [PasteMessageKey, PasteMessageKey]>> = {
  above: ['part_above', 'part_above_help'],
  none: ['part_none', 'part_none_help'],
  leave_rows: ['part_leave', 'part_leave_help'],
}
const SHARES: Readonly<Record<PercentAnswer, PasteMessageKey>> = {
  share: 'percent_share',
  written: 'percent_written',
}
const NOTHINGS: Readonly<Record<NothingAnswer, readonly [PasteMessageKey, PasteMessageKey]>> = {
  empty: ['nothing_empty', 'nothing_empty_help'],
  written: ['nothing_written_choice', 'nothing_written_help'],
}

const range = (numbers: readonly number[], locale: Locale): string =>
  numbers.map((one) => readNumberText(one, locale)).join(' - ')

function own(doubt: Doubt, nameOf: NameOf, locale: Locale): AskedInWords {
  const say = sayIn(locale)
  const names = doubt.columns.map(nameOf).join(LIST_SIGN)
  switch (doubt.kind) {
    case 'date_order': {
      const samples = beside(doubt.samples.map(({ text }) => text))
      return {
        title: say('ask_date', { names, samples }),
        choices: dateChoices(doubt, locale),
      }
    }
    case 'decimal_sign':
      return {
        title: say('ask_decimal', {
          names,
          samples: beside(doubt.samples.map(({ text }) => text)),
        }),
        choices: doubt.options.map(({ sign, numbers }) => ({
          id: sign,
          label: beside(numbers.map((one) => range(one, locale))),
          help: say(DECIMALS[sign]),
        })),
      }
    case 'percent': {
      const numbers = doubt.samples.map(({ number }) => number)
      return {
        title: say('ask_percent', {
          names,
          samples: beside(doubt.samples.map(({ text }) => text)),
        }),
        choices: (['share', 'written'] as const).map((id) => ({
          id,
          label: beside(
            numbers.map((one) => readNumberText(id === 'share' ? one * 100 : one, locale, '%')),
          ),
          help: say(SHARES[id]),
        })),
      }
    }
    case 'nothing':
      return {
        title: say('ask_nothing', { words: quoted(doubt.words), count: doubt.count }),
        choices: (['empty', 'written'] as const).map((id) => ({
          id,
          label: say(NOTHINGS[id][0]),
          help: say(NOTHINGS[id][1]),
        })),
      }
    case 'empty_part':
      return {
        title: say('ask_empty_part', { name: names, count: doubt.count }),
        choices: doubt.options.map((id) => ({
          id,
          label: say(PARTS[id][0]),
          help: say(PARTS[id][1]),
        })),
      }
  }
}

export function inWords(doubt: Doubt, nameOf: NameOf, locale: Locale): AskedInWords {
  const { title, choices } = own(doubt, nameOf, locale)
  if (!doubt.canSkip) return { title, choices }
  const say = sayIn(locale)
  return { title, choices: [...choices, { id: SKIP, label: say('skip'), help: say('skip_help') }] }
}

/** Of a column whose days told their order by themselves, or as the person has turned it since. */
export function toldText(
  path: string,
  { told, dateOrder }: ColumnReading,
  nameOf: NameOf,
  locale: Locale,
): string | null {
  if (told === null || dateOrder === null) return null
  const say = sayIn(locale)
  const params = { name: nameOf(path), order: say(ORDERS[dateOrder]).toLocaleLowerCase(locale) }
  return dateOrder === told.order
    ? say('told', { ...params, count: told.count, sample: told.sample.text, row: told.sample.row })
    : say('told_by_you', params)
}

const HOW_PARTS: Readonly<Record<EmptyPartAnswer, PasteMessageKey>> = {
  above: 'how_part_above',
  none: 'how_part_none',
  leave_rows: 'how_part_leave',
}

/** Every column that could have been read in another way, with the way it was read. */
export function howRead(
  { doubts, questions }: Asked,
  notInSheet: readonly string[],
  nameOf: NameOf,
  locale: Locale,
  /** Parts of the number that no row has. */
  emptyParts: readonly string[] = [],
): readonly string[] {
  const say = sayIn(locale)
  const ofColumns = doubts.columns.flatMap(({ path }): readonly string[] => {
    const reading = doubts.readings[path]
    if (reading === undefined) return []
    const name = nameOf(path)
    const { dateOrder, decimalSign, percent, isMixed, told } = reading
    const order =
      dateOrder === null || told !== null
        ? null
        : say('how_order', { name, order: say(ORDERS[dateOrder]).toLocaleLowerCase(locale) })
    return [
      ...(isMixed ? [say('how_mixed', { name })] : []),
      ...[toldText(path, reading, nameOf, locale) ?? order ?? []].flat(),
      ...(decimalSign === null
        ? []
        : [say(decimalSign === ',' ? 'how_decimal_comma' : 'how_decimal_point', { name })]),
      ...(percent === null
        ? []
        : [say(percent === 'share' ? 'how_percent_share' : 'how_percent_written', { name })]),
    ]
  })
  const signs = questions.flatMap(({ doubt }) =>
    doubt.kind === 'nothing' && doubt.chosen !== null
      ? [
          say(doubt.chosen === 'empty' ? 'how_nothing_empty' : 'how_nothing_written', {
            words: quoted(doubt.words),
          }),
        ]
      : [],
  )
  const parts = Object.entries(doubts.emptyPart).map(([path, answer]) =>
    say(HOW_PARTS[answer], { name: nameOf(path) }),
  )
  const missing = notInSheet.map((path) => say('number_not_in_sheet', { name: nameOf(path) }))
  const empty = emptyParts.map((path) => say('how_part_all_empty', { name: nameOf(path) }))
  return [...missing, ...empty, ...parts, ...signs, ...ofColumns]
}
