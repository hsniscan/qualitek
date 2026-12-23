/** The examples both twins of the comparison of keys answer. */
import { readJson } from '../support.ts'

interface FoldCase {
  readonly name: string
  readonly text: string
  readonly folded: string
}

export const FOLD_CASES = (
  readJson('libs', 'engine', 'tests', 'fixtures', 'fold.json') as { readonly cases: FoldCase[] }
).cases
