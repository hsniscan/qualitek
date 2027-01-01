/** Writing records (decision 0019 §4): the only code that writes the tables of records, links and table rows. */
export { applyFills } from './apply-fills.ts'
export type { AppliedFills, ChangedOfType, FillsAskedFor } from './apply-fills.ts'
export { bindTexts } from './bind-texts.ts'
export type { BindCode, BoundTexts, NotBound, TextsToBind } from './bind-texts.ts'
export { countFills } from './standing-fills.ts'
export type { FillsCount, RulesAsker } from './standing-fills.ts'
export { writeRecords } from './write-records.ts'
export type { NotRestored, RowWarning, WriteRecords, Wrote } from './write-records.ts'
export { openOperation, resumeOperation } from './operation.ts'
export type { NewOperation, OpenedOperation, Resumed } from './operation.ts'
export { prepareRows } from './prepare.ts'
export type { PreparedRows } from './prepare.ts'
export type { RowCode, RowRefused } from './refused.ts'
export { IdTakenError } from './restart.ts'
export type {
  Approval,
  ChangedRow,
  DeletedRow,
  NewRow,
  RequestRow,
  RestoredRow,
} from './settled-row.ts'
export { writeRows } from './write-rows.ts'
export { recordWriter } from './writer.ts'
export type { RecordWriter } from './writer.ts'
