import { pathsOn } from '../card/card-columns.ts'
import { createChangeRun } from './change-run.ts'
import { ChangeRecordDialog } from './ChangeRecordDialog.tsx'
import { formOfCard } from './card-form.ts'
import { createNameAsker } from './find-names.ts'
import { columnsOver } from './over-record.ts'

// What changing a record in its window takes, in one piece that comes with the table and not with the first page
// (modules/use-record-change.tsx). Nothing else imports what is in here, types apart.

export const changing = {
  ChangeRecordDialog,
  createChangeRun,
  columnsOver,
  pathsOn,
  formOfCard,
  createNameAsker,
} as const
export type ChangingKit = typeof changing
