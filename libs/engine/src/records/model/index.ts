/** The record model (decision 0019 §2, §3): pure, for the server and for the screens. */
export { readChange, rolePathOf, writeChange } from './change-path.ts'
export type { ChangeColumns, ChangePlace } from './change-path.ts'
export { joinedParts, listedParts, maySayMore, namesSeveral, partsOf } from './cell-parts.ts'
export { checkWrite } from './check.ts'
export type { CheckedWrite, RecordNow, WriteRequest } from './check.ts'
export { clockAt } from './clock.ts'
export type { Clock } from './clock.ts'
export { compileRecords } from './compile.ts'
export type { Condition, FieldOp, Operand } from './condition.ts'
export { AHEAD } from './doubts.ts'
export type { Doubted } from './doubts.ts'
export { FIELD_CODES } from './errors.ts'
export type { FieldCode, FieldError, Place, WriteRefused } from './errors.ts'
export { evaluate, UNKNOWN } from './evaluate.ts'
export type { ReadValue, Surroundings } from './evaluate.ts'
export { readFilter } from './filter.ts'
export type { FilterCode, FilterField, ReadFilter } from './filter.ts'
export { foldKey } from './fold.ts'
export { buildKey, shortKey, showKey, splitKey } from './key.ts'
export type { BuiltKey, KeySource } from './key.ts'
export { LIMITS } from './limits.ts'
export { isPlaceText } from './place-text.ts'
export type { PlaceText } from './place-text.ts'
export type { LinkChange, LinkEntry, LinkNow, LinkUpdate, VisibleLinks } from './links.ts'
export { writeNumber } from './number-pattern.ts'
export { fieldAtPath } from './paths.ts'
export type { FoundField } from './paths.ts'
export type { Question } from './questions.ts'
export { compileSentence, sentenceOf } from './sentence.ts'
export type { Reader, Sentence } from './sentence.ts'
export { settleWrite } from './settle.ts'
export type { Answers, OpenWrite, Settled, SettledWrite, WriteAnswers } from './settle.ts'
export type { AllRows, TableChange, WrittenRow } from './tables.ts'
export type {
  CompiledRecords,
  KeyPart,
  KeyUse,
  NotReady,
  NumberPattern,
  RecordField,
  RecordModel,
  IdleRule,
  RecordProblem,
} from './types.ts'
export { isStorable } from './text.ts'
export {
  isOpenList,
  mayHoldText,
  textKept,
  textKeyOf,
  textPlace,
  TEXTS,
  textsOf,
  textToKeep,
} from './texts.ts'
export type { TextPlace } from './texts.ts'
export { checkValue } from './values.ts'
export type { CheckedValue } from './values.ts'
