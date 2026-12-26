import { DeleteQuestion } from './DeleteQuestion.tsx'
import { createDeletionRun } from './deletion-run.ts'
import { columnsAsked } from './question-text.ts'

// What the acts on a row take, in one piece that comes with the table and not with the first page
// (modules/use-row-acts.tsx). Nothing else imports what is in here, types apart.

export const recordActs = { DeleteQuestion, createDeletionRun, columnsAsked } as const

export type RecordActs = typeof recordActs
