/**
 * What a form uses of the record model (`@qualitek/engine/form`; decision 0023 §3): the page says the sentence of a
 * record, and checks a number and a text, with the code of the server. Nothing here reaches the database, the validator
 * of definitions or anything a browser lacks; tests/records/form-entry.test.ts holds it to that.
 */
export type { JsonObject } from '@qualitek/definition'
export type { FieldCode, FieldError } from './errors.ts'
export { LIMITS } from './limits.ts'
export { numberProblem } from './numbers.ts'
export { compileSentence, sentenceOf } from './sentence.ts'
export type { Reader, Sentence } from './sentence.ts'
export { checkText } from './text.ts'
