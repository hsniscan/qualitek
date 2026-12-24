import type { Answers } from './answers.ts'
import type { PasteContext, PastedColumn } from './column.ts'
import { doubtsOf, isAnswered, withAnswer, type Doubt, type Doubts } from './doubts.ts'
import type { PastedRow } from './headings.ts'

// The questions as the person sees them (decision 0027, section 6). A column that is left out leaves the block, and its
// question with it; on the page the question stays where it is, with "do not write this column" marked: somebody who
// goes through the choices with the arrow keys must not lose it under their hands.

export const SKIP = 'skip'

export interface Question {
  readonly doubt: Doubt
  /** Its answer is that these columns are not written. */
  readonly isSkipped: boolean
  /** What is marked: the answer, or what the cells suggest until there is one; null: nothing. */
  readonly marked: string | null
}

export interface Asked {
  readonly questions: readonly Question[]
  /** How the block is read with the answers there are. */
  readonly doubts: Doubts
  /** Nothing is open. What is only suggested is open. */
  readonly isReady: boolean
}

/** About the whole block, not about how one column is written. */
const isOfBlock = ({ kind }: Doubt): boolean => kind === 'nothing' || kind === 'empty_part'

export function askedOf(
  rows: readonly PastedRow[],
  columns: readonly PastedColumn[],
  answers: Answers,
  context: PasteContext,
): Asked {
  const doubts = doubtsOf(rows, columns, answers, context)
  const hasSkipped = Object.keys(answers.skipped).length > 0
  const all = hasSkipped ? doubtsOf(rows, columns, { ...answers, skipped: {} }, context) : doubts
  const left = new Set(doubts.columns.map(({ path }) => path))
  const ofColumns = all.doubts.flatMap((doubt): readonly Question[] => {
    if (isOfBlock(doubt)) return []
    const isSkipped =
      doubt.canSkip && doubt.columns.every((path) => answers.skipped[path] === doubt.basis)
    // A second question about a column that another one left out.
    if (!isSkipped && !doubt.columns.some((path) => left.has(path))) return []
    const marked = isSkipped ? SKIP : (doubt.chosen ?? doubt.suggested)
    return [{ doubt, isSkipped, marked }]
  })
  const ofBlock = doubts.doubts
    .filter(isOfBlock)
    .map((doubt) => ({ doubt, isSkipped: false, marked: doubt.chosen ?? doubt.suggested }))
  const questions = [...ofBlock, ...ofColumns]
  const isReady =
    isAnswered(doubts) && questions.every((one) => one.isSkipped || one.doubt.chosen !== null)
  return { questions, doubts, isReady }
}

export function withChoice(answers: Answers, { doubt }: Question, choice: string): Answers {
  if (choice === SKIP) return withAnswer(answers, doubt, SKIP)
  const skipped = Object.fromEntries(
    Object.entries(answers.skipped).filter(([path]) => !doubt.columns.includes(path)),
  )
  // The choices on the page are those of the question.
  return withAnswer({ ...answers, skipped }, doubt, choice as never)
}

/** Going on is the answer to what is marked and was on the page; what comes up only then is open. */
export const withMarked = (answers: Answers, { questions }: Asked): Answers =>
  questions.reduce(
    (all, one) =>
      one.isSkipped || one.doubt.chosen !== null || one.marked === null
        ? all
        : withChoice(all, one, one.marked),
    answers,
  )
