/**
 * What the screens use of the record model (`@qualitek/engine/records`; decisions 0023 §3 and 0024 §2): one value of
 * one field is checked in the page by the same code that checks it on the server, and the page says the sentence of a
 * record with it. Nothing here reaches the database or the validator of definitions;
 * tests/records/web-entry.test.ts holds it to that.
 */
export type { JsonObject } from '@qualitek/definition'
export { IMPORT_LIMITS } from './import-limits.ts'
export { joinedParts, listedParts, namesSeveral, partsOf } from './cell-parts.ts'
export { FIELD_CODES } from './errors.ts'
export type { FieldCode, FieldError } from './errors.ts'
export { foldKey } from './fold.ts'
export { isRenamed } from './place-text.ts'
export { LIMITS } from './limits.ts'
export { plainNumber } from './numbers.ts'
export { optionNameParts } from './option-name.ts'
export { compileSentence, sentenceOf } from './sentence.ts'
export type { Reader, Sentence } from './sentence.ts'
export { cleanText } from './text.ts'
export { textToKeep } from './text-to-keep.ts'
export { canFitOne } from './overlap.ts'
export type { Criterion, LookupMatch } from './overlap.ts'
export type { ValueField } from './types.ts'
export { checkValue } from './values.ts'
export type { CheckedValue } from './values.ts'
