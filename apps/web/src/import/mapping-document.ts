import { foldKey } from '@qualitek/engine/records'
import type { MappingDocument } from '../api/imports-schema.ts'
import type { Answered, Answers, NothingAnswer } from '../grid/paste/answers.ts'
import { SKIP } from '../grid/paste/questions.ts'
import { visible } from '../grid/write/read-cell.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'
import type { FixPattern, KeptFix } from './fix/fix-work.ts'
import type { ImportMapping } from './mapping.ts'
import { fileHeadings, identitiesOf, type SavedColumn } from './mapping-identity.ts'
import type { SpellingAnswer, SpellingSaid } from './spelling-work.ts'
import type { SplitAnswer, SplitSaid } from './split-work.ts'
import type { ImportTarget } from './targets.ts'

// What is kept of a mapping, and what it says again (decision 0034 §6). An answer keeps what was seen when it was given
// (`seen`): whoever reads it asks once more where that is another thing by now. What was only suggested is no answer.

type SavedAnswer = MappingDocument['answers'][number]

/** What a place is called: under another name it is another place. Null: the column is no place. */
export const placeOf = ({ heading }: Pick<ImportTarget, 'heading'>): string | null =>
  heading === null ? null : JSON.stringify(Object.entries(heading).toSorted())
/** What `placeOf` says, as it is read. */
export function placeText(place: string, locale: Locale): string | null {
  try {
    return (
      labelText(Object.fromEntries(JSON.parse(place) as [string, string][]), locale, '') || null
    )
  } catch {
    return null
  }
}

const NOT_IN_SHEET = 'not_in_sheet'
const NOTHING = 'nothing'
const WHICH = 'which'
const SPLIT = 'split'
const PER_COLUMN = {
  date_order: ['dateOrder', ['day', 'month', 'year']],
  decimal_sign: ['decimalSign', [',', '.']],
  percent: ['percent', ['share', 'written']],
  empty_part: ['emptyPart', ['above', 'none', 'leave_rows']],
} as const
type PerColumn = keyof typeof PER_COLUMN

// ----------------------------------------------------------------------------- the answers
function rowsOf(answers: Answers, notInSheet: readonly string[]): readonly SavedAnswer[] {
  const row = (path: string, question: string, seen: string, answer: string): SavedAnswer => ({
    ...{ path, question, seen, answer, origin: 'person' },
  })
  const { nothing, skipped } = answers
  const words = JSON.stringify(nothing?.words ?? [])
  return [
    ...notInSheet.map((path) => row(path, NOT_IN_SHEET, '', 'yes')),
    ...Object.entries(PER_COLUMN).flatMap(([question, [name]]) =>
      Object.entries<Answered<string>>(answers[name]).map(([path, { basis, choice }]) =>
        row(path, question, basis, choice),
      ),
    ),
    ...Object.entries(skipped).map(([path, basis]) => row(path, SKIP, basis, SKIP)),
    ...(nothing?.columns ?? []).map((path) => row(path, NOTHING, words, nothing?.choice ?? '')),
  ]
}

const given = ({ answers }: MappingDocument): readonly SavedAnswer[] =>
  answers.filter(({ origin }) => origin !== 'suggested')

export const notInSheetOf = (document: MappingDocument): readonly string[] =>
  given(document).flatMap(({ path, question }) => (question === NOT_IN_SHEET ? [path] : []))

function wordsOf(seen: string): readonly string[] {
  try {
    const words: unknown = JSON.parse(seen)
    return Array.isArray(words) ? words.filter((one) => typeof one === 'string') : []
  } catch {
    return []
  }
}

/** Of these columns only: what was said of a column says nothing of another one that goes there now. */
export function answersOf(document: MappingDocument, isOwn: (path: string) => boolean): Answers {
  const rows = given(document).filter(({ path }) => isOwn(path))
  const perColumn = (question: PerColumn): Readonly<Record<string, Answered<never>>> => {
    const choices: readonly string[] = PER_COLUMN[question][1]
    return Object.fromEntries(
      rows.flatMap((row) =>
        row.question === question && choices.includes(row.answer)
          ? [[row.path, { choice: row.answer as never, basis: row.seen }]]
          : [],
      ),
    )
  }
  const signs = rows.filter(({ question }) => question === NOTHING)
  const [first] = signs
  const isAgreed =
    (first?.answer === 'empty' || first?.answer === 'written') &&
    signs.every(({ answer }) => answer === first.answer)
  return {
    dateOrder: perColumn('date_order'),
    decimalSign: perColumn('decimal_sign'),
    percent: perColumn('percent'),
    emptyPart: perColumn('empty_part'),
    skipped: Object.fromEntries(
      rows.flatMap(({ path, question, seen }) => (question === SKIP ? [[path, seen]] : [])),
    ),
    nothing: isAgreed
      ? {
          choice: first.answer as NothingAnswer,
          words: wordsOf(first.seen).filter((word) =>
            signs.every(({ seen }) => wordsOf(seen).includes(word)),
          ),
          columns: signs.map(({ path }) => path),
        }
      : null,
  }
}

// ----------------------------------------------------------------------------- which record a text means
export interface WhichAsked {
  readonly path: string
  readonly text: string
  /** The company it was asked of; empty: none. */
  readonly of: string
  readonly ids: readonly string[]
}
const seenOf = ({ text, of, ids }: WhichAsked): string =>
  JSON.stringify([foldKey(visible(text)), of, ids.toSorted()])

/** The record that was chosen when the very same ones were offered; null: it is asked. */
export function chosenOf(document: MappingDocument, asked: WhichAsked): string | null {
  const seen = seenOf(asked)
  const answer = given(document).find(
    (one) => one.question === WHICH && one.path === asked.path && one.seen === seen,
  )?.answer
  return answer !== undefined && asked.ids.includes(answer) ? answer : null
}

// ----------------------------------------------------------------------------- cells that name several records
/** What was said of cells of this kind in the places of the link; null: it is asked. */
export function splitOf(document: MappingDocument, path: string, kind: string): SplitSaid | null {
  const answer = given(document).find(
    (one) => one.question === SPLIT && one.path === path && one.seen === kind,
  )?.answer
  return answer === 'apart' || answer === 'whole' ? answer : null
}

// ----------------------------------------------------------------------------- values that stand in a wrong column
type SavedFix = MappingDocument['fixes'][number]
const patternOf = ({ moves, choices }: FixPattern): string =>
  JSON.stringify([moves.map(({ from, to }) => [from, to]), choices])
/** What was said of the same moves, or the same choices, the last time; null: nothing. */
export function fixOf({ fixes }: MappingDocument, pattern: FixPattern): string | null {
  const name = patternOf(pattern)
  const last = fixes.find((one) => one.origin !== 'suggested' && patternOf(one) === name)
  return last?.answer ?? null
}

// ----------------------------------------------------------------------------- the document
export interface Chosen extends WhichAsked {
  readonly id: string
}

type SavedValue = MappingDocument['values'][number]
const spelling = ({ path, text }: Pick<SavedValue, 'path' | 'text'>): string =>
  JSON.stringify([path, foldKey(visible(text))])
/**
 * Which option was said of a text in any of these columns, which have one list; null: it is asked. Two that say otherwise
 * are no answer. `to` null: it stays as it is.
 */
export function spellingOf(
  { values }: MappingDocument,
  paths: readonly string[],
  text: string,
): SpellingSaid | null {
  const wanted = new Set(paths.map((path) => spelling({ path, text })))
  const said = values.filter((one) => one.origin !== 'suggested' && wanted.has(spelling(one)))
  const to = said[0]?.to
  if ((typeof to !== 'string' && to !== null) || said.some((one) => one.to !== to)) return null
  return { to }
}
/** Each text once: one that means another record for each company is said by the answers alone, which name the company. */
const plainValues = (values: readonly SavedValue[]): SavedValue[] =>
  [...Map.groupBy(values, spelling).values()].flatMap((same) => {
    const [first] = same
    return first !== undefined && same.every(({ to }) => isSame(to, first.to)) ? [first] : []
  })

export function documentOf(
  state: ImportMapping,
  targets: readonly ImportTarget[],
  hasData: (at: number) => boolean,
  chosen: readonly Chosen[],
  splits: readonly SplitAnswer[] = [],
  spellings: readonly SpellingAnswer[] = [],
  fixes: readonly KeptFix[] = [],
): MappingDocument {
  const { mapping, said, notInSheet, answers, place } = state
  const byPath = new Map(targets.map((target) => [target.path, target]))
  const known = identitiesOf(fileHeadings(state, targets, (at) => mapping[at] ?? null))
  const columns = known.flatMap((one, at): SavedColumn[] => {
    const { group, name, nth, left, left_gap, right, right_gap } = one
    if (name === '' && !hasData(at)) return []
    const path = mapping[at] ?? null
    const target = path === null ? undefined : byPath.get(path)
    return [
      {
        ...{ group, name, nth, left, left_gap, right, right_gap },
        ...{ path, place: target === undefined ? null : placeOf(target) },
        origin: said[at] === true ? 'person' : 'name',
      },
    ]
  })
  return {
    ...{ form: 1, header_rows: place.rows === 2 ? 2 : 1, columns },
    // One that was proposed by the rules and by somebody else as well is kept once.
    fixes: [...new Map(fixes.map((one) => [patternOf(one), one])).values()].map(
      ({ moves, choices, answer }): SavedFix => ({
        moves: [...moves],
        choices: choices === null ? null : [...choices],
        ...{ answer, origin: 'person' },
      }),
    ),
    values: plainValues([
      ...chosen.map(({ path, text, id }): SavedValue => ({
        ...{ path, text: visible(text), to: id, origin: 'person' },
      })),
      ...spellings.map((one): SavedValue => ({ ...one, origin: 'person' })),
    ]),
    answers: [
      ...rowsOf(answers, notInSheet),
      ...splits.map(({ path, kind, said: answer }): SavedAnswer => ({
        ...{ path, question: SPLIT, seen: kind, answer, origin: 'person' },
      })),
      ...chosen.map((one): SavedAnswer => ({
        ...{ path: one.path, question: WHICH, seen: seenOf(one), answer: one.id },
        origin: 'person',
      })),
    ],
  }
}

/** The same text for the same thing, in whatever order its keys come back. */
const textOf = (value: unknown): string =>
  JSON.stringify(value, (_, one: unknown) =>
    one !== null && typeof one === 'object' && !Array.isArray(one)
      ? Object.fromEntries(Object.entries(one).toSorted(([a], [b]) => (a < b ? -1 : 1)))
      : one,
  )
const isSame = (one: unknown, other: unknown): boolean => textOf(one) === textOf(other)

/** By what one answer takes the place of another. Of a text: the text and the company, whatever was offered then. */
function placeOfAnswer({ path, question, seen }: SavedAnswer): string {
  return JSON.stringify([path, question, ...(question === WHICH ? wordsOf(seen).slice(0, 2) : [])])
}

/**
 * What this person left (`mine`) over what is kept now (`theirs`). `base` is what they began with: what they did not
 * touch stays as somebody else has it by now, and what this file does not speak of stays as it is.
 */
export function mergedOver(
  theirs: MappingDocument,
  base: MappingDocument,
  mine: MappingDocument,
): MappingDocument {
  const mapped = new Set(mine.columns.map(({ path }) => path))
  const isOfColumn = ({ question }: SavedAnswer): boolean => question !== WHICH
  const ofPath = ({ answers }: MappingDocument, path: string | null): readonly SavedAnswer[] =>
    answers.filter((one) => isOfColumn(one) && one.path === path)
  const isTouched = (path: string): boolean => {
    const own = ofPath(mine, path)
    if (own.length === 0 && !mapped.has(path)) return false
    return !isSame(own.map(textOf).toSorted(), ofPath(base, path).map(textOf).toSorted())
  }
  const before = new Set(base.answers.map(textOf))
  const which = mine.answers.filter((one) => !isOfColumn(one) && !before.has(textOf(one)))
  const replaced = new Set(which.map(placeOfAnswer))
  const answers = [
    ...theirs.answers.filter((one) =>
      isOfColumn(one) ? !isTouched(one.path) : !replaced.has(placeOfAnswer(one)),
    ),
    ...mine.answers.filter((one) => isOfColumn(one) && isTouched(one.path)),
    ...which,
  ]
  const changed = new Set(
    which.map(({ path, seen }) => spelling({ path, text: wordsOf(seen)[0] ?? '' })),
  )
  // Of the other companies the same text may mean other records.
  const isChosen = (one: MappingDocument['values'][number]): boolean =>
    answers.some((row) => !isOfColumn(row) && row.path === one.path && row.answer === one.to)
  // Which option a text means no answer says besides.
  const linked = new Set(mine.answers.flatMap((one) => (isOfColumn(one) ? [] : [one.path])))
  const saidBefore = new Map(base.values.map((one) => [spelling(one), textOf(one.to)]))
  const said = new Map(
    mine.values.flatMap((one) => {
      const name = spelling(one)
      const isNew = !linked.has(one.path) && saidBefore.get(name) !== textOf(one.to)
      return isNew ? [[name, one] as const] : []
    }),
  )
  const values = [...theirs.values, ...mine.values].filter((one, at) => {
    const name = spelling(one)
    if (said.has(name)) return said.get(name) === one
    return changed.has(name) ? isChosen(one) : at < theirs.values.length
  })
  const fixedBefore = new Set(base.fixes.map(textOf))
  const anew = new Map(
    mine.fixes.flatMap((one) =>
      fixedBefore.has(textOf(one)) ? [] : [[patternOf(one), one] as const],
    ),
  )
  return {
    ...theirs,
    columns: isSame(mine.columns, base.columns) ? theirs.columns : mine.columns,
    values: plainValues(values),
    answers,
    fixes: [...theirs.fixes.filter((one) => !anew.has(patternOf(one))), ...anew.values()],
  }
}
