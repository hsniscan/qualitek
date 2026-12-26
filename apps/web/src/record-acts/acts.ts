import { createBinList } from './bin-list.ts'
import { DeletedPanel } from './DeletedPanel.tsx'
import { DeleteQuestion } from './DeleteQuestion.tsx'
import { createDeletionRun } from './deletion-run.ts'
import { columnsAsked } from './question-text.ts'
import { createRestoringRun } from './restoring-run.ts'
import { columnsOfBin } from './telling-text.ts'

// What the acts on a row and the list of deleted records take, in one piece that comes with the table and not with the
// first page (modules/use-row-acts.tsx, use-deleted-records.tsx). Nothing else imports what is in here, types apart.

export const recordActs = {
  ...{ DeleteQuestion, createDeletionRun, columnsAsked },
  ...{ DeletedPanel, createBinList, createRestoringRun, columnsOfBin },
} as const

export type RecordActs = typeof recordActs
