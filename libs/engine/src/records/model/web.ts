/**
 * What the screens use of the record model (`@qualitek/engine/records`; decision 0024 §2): one value of one field is
 * checked in the page by the same code that checks it on the server. Nothing here reaches the database or the
 * validator of definitions; tests/records/web-entry.test.ts holds it to that.
 */
export { FIELD_CODES } from './errors.ts'
export type { FieldCode } from './errors.ts'
export { foldKey } from './fold.ts'
export { LIMITS } from './limits.ts'
export { plainNumber } from './numbers.ts'
export { cleanText } from './text.ts'
export type { ValueField } from './types.ts'
export { checkValue } from './values.ts'
export type { CheckedValue } from './values.ts'
