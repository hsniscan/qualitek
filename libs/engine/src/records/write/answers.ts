/**
 * The answers to what a checked request leaves open (decision 0019 §2, "Yazıcıya kalan"). One function for each kind of
 * question: a kind that is added and forgotten here does not compile. And the rights are given as the answer of their
 * check: whoever was refused cannot go on.
 */
import type { CreateCheck } from '../../access/create.ts'
import type { Question } from '../model/questions.ts'
import { settleWrite } from '../model/settle.ts'
import type { OpenWrite, Settled } from '../model/settle.ts'

export type Answers = {
  readonly [K in Question['of']]: (question: Extract<Question, { readonly of: K }>) => boolean
}

type Allowed = Extract<CreateCheck, { readonly ok: true }>

export const settle = (open: OpenWrite, { owner }: Allowed, answers: Answers): Settled =>
  settleWrite(open, {
    owner,
    // the function of a kind takes the questions of that kind, which the compiler does not see through the index
    holds: (question) => (answers[question.of] as (question: Question) => boolean)(question),
  })
