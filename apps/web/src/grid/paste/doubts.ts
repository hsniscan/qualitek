import { foldKey } from '@qualitek/engine/records'
import { visible } from '../write/read-cell.ts'
import type { DateOrder } from '../write/read-day.ts'
import type { DecimalSign } from '../write/read-number.ts'
import {
  answerTo,
  type Answers,
  type EmptyPartAnswer,
  type NothingAnswer,
  type NothingAnswered,
  type PercentAnswer,
} from './answers.ts'
import {
  textsOf,
  UNREAD,
  type Choices,
  type ColumnReading,
  type FoundText,
  type PasteContext,
  type PastedColumn,
  type ToldOrder,
} from './column.ts'
import { dateEvidence, type DateEvidence, type DateOption } from './date-doubt.ts'
import type { PastedRow } from './headings.ts'
import { emptyParts } from './key-parts.ts'
import {
  isPercentage,
  percentEvidence,
  signEvidence,
  type PercentEvidence,
  type SignEvidence,
} from './number-doubt.ts'
import { meansNothing, sheetFault } from './sheet-fault.ts'

// What is asked once for a whole paste, and how each column is then read (decision 0027, sections 3 and 6). Asked
// again after every answer: what a sign means decides which cells are empty, and a decimal sign which numbers are one.
// An answer counts only for the very question it was given to; so those to the last part of a long worksheet may simply
// be handed to the next one.

interface Asked<Kind extends string, Choice extends string> {
  readonly kind: Kind
  /** The columns it is about, by their paths. */
  readonly columns: readonly string[]
  /** All that the cells say for and against its choices. Columns are asked about together only where it is the same. */
  readonly basis: string
  /** What the person answered; null: nothing yet, or not the same for all of these columns. */
  readonly chosen: Choice | null
  /** Marked when the question appears. Nothing is read by it: going on with it is the answer. */
  readonly suggested: Choice | null
  /** Whether "do not write this column" is an answer: not for a part of the number. */
  readonly canSkip: boolean
}

type Ask<T extends { readonly ask: unknown }> = NonNullable<T['ask']>

export type Doubt =
  | (Asked<'date_order', DateOrder> & Pick<Ask<DateEvidence>, 'samples' | 'options'>)
  | (Asked<'decimal_sign', DecimalSign> & Pick<Ask<SignEvidence>, 'samples' | 'options'>)
  | (Asked<'percent', PercentAnswer> & Pick<Ask<PercentEvidence>, 'samples' | 'isOnlyOne'>)
  | (Asked<'nothing', NothingAnswer> & {
      /** As they are written, each once. */
      readonly words: readonly string[]
      readonly count: number
    })
  | (Asked<'empty_part', EmptyPartAnswer> & {
      readonly count: number
      readonly options: readonly EmptyPartAnswer[]
    })

export interface Doubts extends Choices {
  readonly doubts: readonly Doubt[]
  /** Those that are written: without the ones the person left out. */
  readonly columns: readonly PastedColumn[]
  readonly readings: Readonly<Record<string, ColumnReading>>
}

const texts = (rows: readonly PastedRow[], column: PastedColumn): readonly FoundText[] =>
  textsOf(rows, column).filter(({ text }) => sheetFault(text) === null)

interface OneColumn {
  readonly path: string
  readonly reading: ColumnReading
  readonly doubts: readonly Doubt[]
}

function dateColumn(
  { path, key }: PastedColumn,
  found: readonly FoundText[],
  answers: Answers,
  { today }: PasteContext,
): OneColumn {
  const { ask, settled, isMixed } = dateEvidence(found, today)
  const given = answers.dateOrder[path]
  if (ask === null) {
    // It may be changed also where it was not asked.
    const said = settled === null ? null : (answerTo(given, settled.basis) ?? settled.order)
    return { path, reading: { ...UNREAD, dateOrder: said, isMixed, told: settled }, doubts: [] }
  }
  const chosen = answerTo(given, ask.basis)
  const about = { columns: [path], canSkip: key === undefined }
  return {
    path,
    reading: { ...UNREAD, dateOrder: chosen },
    doubts: [{ kind: 'date_order', ...ask, ...about, chosen }],
  }
}

function numberColumn(
  { path, rule, key }: PastedColumn,
  found: readonly FoundText[],
  answers: Answers,
  context: PasteContext,
): OneColumn {
  const about = { columns: [path], canSkip: key === undefined }
  const sign = signEvidence(found, rule, context)
  const decimalSign = sign.ask === null ? null : answerTo(answers.decimalSign[path], sign.ask.basis)
  const signs: readonly Doubt[] =
    sign.ask === null ? [] : [{ kind: 'decimal_sign', ...sign.ask, ...about, chosen: decimalSign }]
  const reading = { ...UNREAD, decimalSign, isMixed: sign.isMixed }
  if (!isPercentage(rule)) return { path, reading, doubts: signs }
  const percent = percentEvidence(found, rule, context, decimalSign)
  if (percent.ask === null) {
    return {
      path,
      reading: { ...reading, isMixed: sign.isMixed || percent.isMixed },
      doubts: signs,
    }
  }
  const chosen = answerTo(answers.percent[path], percent.ask.basis)
  return {
    path,
    reading: { ...reading, percent: chosen },
    doubts: [...signs, { kind: 'percent', ...percent.ask, ...about, chosen, suggested: null }],
  }
}

function oneColumn(
  column: PastedColumn,
  rows: readonly PastedRow[],
  answers: Answers,
  context: PasteContext,
): OneColumn {
  const { path, rule } = column
  if (rule.type === 'date') return dateColumn(column, texts(rows, column), answers, context)
  if (rule.type === 'number' || rule.type === 'range') {
    return numberColumn(column, texts(rows, column), answers, context)
  }
  return { path, reading: UNREAD, doubts: [] }
}

/** With the years of all of them. */
const withYears = (one: DateOption, others: readonly DateOption['years'][]): DateOption => {
  const years = others.flatMap((other) => (other === null ? [] : [other.first, other.last]))
  const [first, last] = [years.toSorted()[0], years.toSorted().at(-1)]
  return first === undefined || last === undefined ? one : { ...one, years: { first, last } }
}

/** One question for all columns with the same basis. The first column gives the samples. */
function together(doubts: readonly Doubt[]): readonly Doubt[] {
  const groups = Map.groupBy(doubts, ({ basis, canSkip }) => `${basis} ${String(canSkip)}`)
  return [...groups.values()].flatMap((alike): readonly Doubt[] => {
    const [first] = alike
    if (first === undefined) return []
    const isAgreed = alike.every(({ chosen }) => chosen === first.chosen)
    const columns = alike.flatMap((one) => one.columns)
    const all = { columns, ...(isAgreed ? {} : { chosen: null }) }
    if (first.kind !== 'date_order') return [{ ...first, ...all }]
    const options = first.options.map((option, i) =>
      withYears(
        option,
        alike.map((one) => (one.kind === 'date_order' ? (one.options[i]?.years ?? null) : null)),
      ),
    )
    return [{ ...first, ...all, options }]
  })
}

/** Whether the person was shown all of these signs and columns. */
function answerToNothing(
  given: NothingAnswered | null,
  words: readonly string[],
  columns: readonly string[],
): NothingAnswer | null {
  if (given === null) return null
  const seen = new Set(given.words.map(foldKey))
  const isSeen =
    words.every((word) => seen.has(foldKey(word))) &&
    columns.every((path) => given.columns.includes(path))
  return isSeen ? given.choice : null
}

function nothingDoubt(
  columns: readonly PastedColumn[],
  rows: readonly PastedRow[],
  { nothing }: Answers,
): (Doubt & { readonly kind: 'nothing' }) | null {
  const found = columns.flatMap((column) => {
    const signs = textsOf(rows, column).filter(({ text }) => meansNothing(text, column.rule))
    return signs.length === 0 ? [] : [{ path: column.path, signs }]
  })
  if (found.length === 0) return null
  const all = found.flatMap(({ signs }) => signs)
  const paths = found.map(({ path }) => path)
  const words = [...new Set(all.map(({ text }) => visible(text)))]
  return {
    kind: 'nothing',
    columns: paths,
    basis: 'nothing',
    words,
    count: all.reduce((sum, { count }) => sum + count, 0),
    chosen: answerToNothing(nothing, words, paths),
    suggested: null,
    canSkip: false,
  }
}

function emptyPartDoubts(
  columns: readonly PastedColumn[],
  rows: readonly PastedRow[],
  answers: Answers,
  nothing: NothingAnswer | null,
): readonly (Doubt & { readonly kind: 'empty_part' })[] {
  return columns.flatMap((column) => {
    const { path, key } = column
    if (key === undefined) return []
    const found = emptyParts(rows, column, columns, { nothing })
    if (found === null) return []
    const options: readonly EmptyPartAnswer[] = [
      ...(found.canTakeAbove ? (['above'] as const) : []),
      ...(key.isOptional ? (['none'] as const) : []),
      'leave_rows',
    ]
    const basis = ['empty_part', ...options, ...(found.hasSigns ? ['signs'] : [])].join(' ')
    const said = answerTo(answers.emptyPart[path], basis)
    const chosen = options.find((one) => one === said) ?? null
    const { count } = found
    return [
      {
        ...{ kind: 'empty_part' as const, columns: [path], basis, count, options, chosen },
        ...{ suggested: null, canSkip: false },
      },
    ]
  })
}

/** `columns`: those of `columnsOf`. */
export function doubtsOf(
  rows: readonly PastedRow[],
  columns: readonly PastedColumn[],
  answers: Answers,
  context: PasteContext,
): Doubts {
  const each = columns
    .map((column) => ({ column, ...oneColumn(column, rows, answers, context) }))
    // Left out as the answer to a question that is still there; without it the column is like any other.
    .filter(({ path, doubts }) =>
      doubts.every(({ canSkip, basis }) => !canSkip || basis !== answers.skipped[path]),
    )
  const left = each.map(({ column }) => column)
  const signs = nothingDoubt(left, rows, answers)
  const nothing = signs?.chosen ?? null
  const emptyParts = emptyPartDoubts(left, rows, answers, nothing)
  return {
    doubts: [
      ...(signs === null ? [] : [signs]),
      ...emptyParts,
      ...together(each.flatMap(({ doubts }) => doubts)),
    ],
    columns: left,
    readings: Object.fromEntries(each.map(({ path, reading }) => [path, reading])),
    nothing,
    emptyPart: Object.fromEntries(
      emptyParts.flatMap(({ columns: [path = ''], chosen }) =>
        chosen === null ? [] : [[path, chosen]],
      ),
    ),
  }
}

/** Every question has an answer: only then may what was read be written. */
export const isAnswered = ({ doubts }: Doubts): boolean =>
  doubts.every(({ chosen }) => chosen !== null)

/** `skip`: these columns are not written. */
export function withAnswer<D extends Doubt>(
  answers: Answers,
  doubt: D,
  choice: NonNullable<D['chosen']> | 'skip',
): Answers
export function withAnswer(answers: Answers, doubt: Doubt, choice: string): Answers {
  const { basis, columns } = doubt
  const forAll = <T>(answer: T): Readonly<Record<string, T>> =>
    Object.fromEntries(columns.map((path) => [path, answer]))
  if (choice === 'skip') {
    if (!doubt.canSkip) return answers
    return { ...answers, skipped: { ...answers.skipped, ...forAll(basis) } }
  }
  switch (doubt.kind) {
    case 'nothing':
      return {
        ...answers,
        nothing: { choice: choice as NothingAnswer, words: doubt.words, columns },
      }
    case 'date_order': {
      const now = forAll({ choice: choice as DateOrder, basis })
      return { ...answers, dateOrder: { ...answers.dateOrder, ...now } }
    }
    case 'decimal_sign': {
      const now = forAll({ choice: choice as DecimalSign, basis })
      return { ...answers, decimalSign: { ...answers.decimalSign, ...now } }
    }
    case 'percent': {
      const now = forAll({ choice: choice as PercentAnswer, basis })
      return { ...answers, percent: { ...answers.percent, ...now } }
    }
    case 'empty_part': {
      const now = forAll({ choice: choice as EmptyPartAnswer, basis })
      return { ...answers, emptyPart: { ...answers.emptyPart, ...now } }
    }
  }
}

/** The person says otherwise of a column of days that was not asked about. It holds while the same cell speaks. */
export function withOtherOrder(
  answers: Answers,
  path: string,
  { basis }: ToldOrder,
  choice: Exclude<DateOrder, 'year'>,
): Answers {
  return { ...answers, dateOrder: { ...answers.dateOrder, [path]: { choice, basis } } }
}
