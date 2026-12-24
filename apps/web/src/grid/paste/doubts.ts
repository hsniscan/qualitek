import { visible } from '../write/read-cell.ts'
import type { DateOrder } from '../write/read-day.ts'
import type { DecimalSign } from '../write/read-number.ts'
import { NO_ANSWERS, type Answers } from './answers.ts'
import type { EmptyPartAnswer, NothingAnswer, PercentAnswer } from './answers.ts'
import {
  textsOf,
  UNREAD,
  type ColumnReading,
  type FoundText,
  type PasteContext,
  type PastedColumn,
} from './column.ts'
import { dateEvidence, type DateEvidence } from './date-doubt.ts'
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

interface Asked<Kind extends string, Choice extends string> {
  readonly kind: Kind
  /** The columns it is about, by their paths. */
  readonly columns: readonly string[]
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
  | (Asked<'decimal_sign', DecimalSign> & Pick<Ask<SignEvidence>, 'sample' | 'options'>)
  | (Asked<'percent', PercentAnswer> & Ask<PercentEvidence>)
  | (Asked<'nothing', NothingAnswer> & {
      /** As they are written, each once. */
      readonly words: readonly string[]
      readonly count: number
    })
  | (Asked<'empty_part', EmptyPartAnswer> & {
      readonly count: number
      readonly options: readonly EmptyPartAnswer[]
    })

export interface Doubts {
  readonly doubts: readonly Doubt[]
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
  if (isMixed) return { path, reading: { ...UNREAD, isMixed }, doubts: [] }
  const said = answers.dateOrder[path] ?? null
  if (ask === null) {
    // It may be changed also where it was not asked; a year first was never one of its answers.
    const dateOrder = settled === null || said === null || said === 'year' ? settled : said
    return { path, reading: { ...UNREAD, dateOrder }, doubts: [] }
  }
  const chosen = ask.options.some(({ order }) => order === said) ? said : null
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
  const said = answers.decimalSign[path] ?? null
  const decimalSign = sign.ask === null ? null : said
  const signs: readonly Doubt[] =
    sign.ask === null ? [] : [{ kind: 'decimal_sign', ...sign.ask, ...about, chosen: said }]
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
  const chosen = answers.percent[path] ?? null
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

/** Columns whose question is the same one: the evidence and the answers to choose from are alike. */
function sameQuestion(doubt: Doubt): string {
  const { kind, suggested, canSkip } = doubt
  const more =
    kind === 'date_order'
      ? doubt.options.map(({ order, isContradicted }) => `${order}${isContradicted ? '!' : ''}`)
      : kind === 'percent'
        ? [doubt.isOnlyOne]
        : []
  return [kind, suggested, canSkip, ...more].join()
}

/** One question for all of them. The first column gives the sample. */
function together(doubts: readonly Doubt[]): readonly Doubt[] {
  return [...Map.groupBy(doubts, sameQuestion).values()].flatMap((alike) => {
    const [first] = alike
    if (first === undefined) return []
    const isAgreed = alike.every(({ chosen }) => chosen === first.chosen)
    const columns = alike.flatMap((one) => one.columns)
    return [{ ...first, columns, ...(isAgreed ? {} : { chosen: null }) }]
  })
}

function nothingDoubt(
  columns: readonly PastedColumn[],
  rows: readonly PastedRow[],
  answers: Answers,
): readonly Doubt[] {
  const found = columns.flatMap(({ path, at, rule }) => {
    const signs = new Set(
      textsOf(rows, { path, at, rule, key: undefined })
        .map(({ text }) => text)
        .filter((text) => meansNothing(text, rule)),
    )
    const count = rows.filter(({ cells }) => signs.has(cells[at] ?? '')).length
    return count === 0 ? [] : [{ path, signs: [...signs].map(visible), count }]
  })
  if (found.length === 0) return []
  return [
    {
      kind: 'nothing',
      columns: found.map(({ path }) => path),
      words: [...new Set(found.flatMap(({ signs }) => signs))],
      count: found.reduce((sum, { count }) => sum + count, 0),
      chosen: answers.nothing,
      suggested: null,
      canSkip: false,
    },
  ]
}

function emptyPartDoubts(
  columns: readonly PastedColumn[],
  rows: readonly PastedRow[],
  answers: Answers,
): readonly Doubt[] {
  return columns.flatMap((column): readonly Doubt[] => {
    if (column.key === undefined) return []
    const found = emptyParts(rows, column, columns, answers)
    if (found === null) return []
    const options: readonly EmptyPartAnswer[] = [
      ...(found.canTakeAbove ? (['above'] as const) : []),
      ...(column.key.isOptional ? (['none'] as const) : []),
      'leave_rows',
    ]
    const said = answers.emptyPart[column.path]
    const chosen = options.find((one) => one === said) ?? null
    const { path } = column
    const { count } = found
    return [
      {
        ...{ kind: 'empty_part', columns: [path], count, options, chosen },
        ...{ suggested: null, canSkip: false },
      },
    ]
  })
}

/** `columns`: those of `columnsOf`, which leaves out what the person skipped. */
export function doubtsOf(
  rows: readonly PastedRow[],
  columns: readonly PastedColumn[],
  answers: Answers,
  context: PasteContext,
): Doubts {
  const each = columns.map((column) => oneColumn(column, rows, answers, context))
  return {
    doubts: [
      ...nothingDoubt(columns, rows, answers),
      ...emptyPartDoubts(columns, rows, answers),
      ...together(each.flatMap(({ doubts }) => doubts)),
    ],
    readings: Object.fromEntries(each.map(({ path, reading }) => [path, reading])),
  }
}

/** Every question has an answer: only then may what was read be written. */
export const isAnswered = ({ doubts }: Doubts): boolean =>
  doubts.every(({ chosen }) => chosen !== null)

const forAll = <T>(doubt: Doubt, choice: T): Readonly<Record<string, T>> =>
  Object.fromEntries(doubt.columns.map((path) => [path, choice]))

/** `skip`: these columns are not written. */
export function withAnswer<D extends Doubt>(
  answers: Answers,
  doubt: D,
  choice: NonNullable<D['chosen']> | 'skip',
): Answers
export function withAnswer(answers: Answers, doubt: Doubt, choice: string): Answers {
  if (choice === 'skip') {
    if (!doubt.canSkip) return answers
    return { ...answers, skipped: [...new Set([...answers.skipped, ...doubt.columns])] }
  }
  switch (doubt.kind) {
    case 'nothing':
      return { ...answers, nothing: choice as NothingAnswer }
    case 'date_order': {
      const now = forAll(doubt, choice as DateOrder)
      return { ...answers, dateOrder: { ...answers.dateOrder, ...now } }
    }
    case 'decimal_sign': {
      const now = forAll(doubt, choice as DecimalSign)
      return { ...answers, decimalSign: { ...answers.decimalSign, ...now } }
    }
    case 'percent': {
      const now = forAll(doubt, choice as PercentAnswer)
      return { ...answers, percent: { ...answers.percent, ...now } }
    }
    case 'empty_part': {
      const now = forAll(doubt, choice as EmptyPartAnswer)
      return { ...answers, emptyPart: { ...answers.emptyPart, ...now } }
    }
  }
}

/** What the next part of the worksheet begins with: also what was plain here and may not be so there. */
export function answersToKeep(answers: Answers, { readings }: Doubts): Answers {
  const known = <T>(of: (reading: ColumnReading) => T | null): Readonly<Record<string, T>> =>
    Object.fromEntries(
      Object.entries(readings).flatMap(([path, reading]) => {
        const value = of(reading)
        return value === null ? [] : [[path, value]]
      }),
    )
  return {
    ...answers,
    dateOrder: { ...answers.dateOrder, ...known(({ dateOrder }) => dateOrder) },
    decimalSign: { ...answers.decimalSign, ...known(({ decimalSign }) => decimalSign) },
  }
}

/** Of the answers to the last part those that the cells of this one do not speak against. */
export function answersStillFitting(
  before: Answers,
  rows: readonly PastedRow[],
  columns: readonly PastedColumn[],
  context: PasteContext,
): Answers {
  const { doubts, readings } = doubtsOf(rows, columns, NO_ANSWERS, context)
  const suggested = (kind: Doubt['kind'], path: string): string | null =>
    doubts.find((one) => one.kind === kind && one.columns.includes(path))?.suggested ?? null
  const isContradicted = (path: string, answer: string): boolean =>
    doubts.some(
      (one) =>
        one.kind === 'date_order' &&
        one.columns.includes(path) &&
        one.options.some((option) => option.order === answer && option.isContradicted),
    )
  const fitting = <T extends string>(
    answered: Readonly<Record<string, T>>,
    kind: Doubt['kind'],
    settled: (reading: ColumnReading) => string | null,
  ): Readonly<Record<string, T>> =>
    Object.fromEntries(
      Object.entries(answered).filter(([path, answer]) => {
        const reading = readings[path]
        const evidence = reading === undefined ? null : settled(reading)
        return (evidence ?? suggested(kind, path) ?? answer) === answer
      }),
    )
  return {
    ...before,
    dateOrder: Object.fromEntries(
      Object.entries(fitting(before.dateOrder, 'date_order', ({ dateOrder }) => dateOrder)).filter(
        ([path, answer]) => !isContradicted(path, answer),
      ),
    ),
    decimalSign: fitting(before.decimalSign, 'decimal_sign', ({ decimalSign }) => decimalSign),
  }
}
