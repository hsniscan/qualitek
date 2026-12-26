import { createChangeRun } from './change-run.ts'
import { ChangeRecordDialog } from './ChangeRecordDialog.tsx'
import { columnsOver } from './over-record.ts'

// What changing a record in its window takes, in one piece that comes with the table and not with the first page
// (modules/use-record-change.tsx). Nothing else imports what is in here, types apart.

export const changing = { ChangeRecordDialog, createChangeRun, columnsOver } as const
export type ChangingKit = typeof changing
