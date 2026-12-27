/**
 * What the screens use of the order of a table (`@qualitek/engine/arrange`; decision 0031, 6b-6): a person arranges the
 * columns in the page by the same code that arranges them for everybody on the server. It goes to the browser: nothing here
 * reaches the database, the validator of definitions or anything of Node; tests/arrange/web-entry.test.ts holds it to that.
 */
export { arrangedBlocks, blocksOf, inOrder, isFrozen } from './blocks.ts'
export type { Arrangeable, ColumnBlock } from './blocks.ts'
export { fewestMoved } from './moves.ts'
