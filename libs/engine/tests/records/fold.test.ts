// How two keys are compared (decision 0019 §3), without a database. The same examples are asked of the function of the
// database in fold.db.test.ts, and there the two are held against each other on every character.
import { describe, expect, it } from 'vitest'
import { foldKey } from '../../src/index.ts'
import { FOLD_CASES } from './fold-cases.ts'

describe('foldKey', () => {
  it.each(FOLD_CASES.map((c) => [c.name, c] as const))('%s', (_name, { text, folded }) => {
    expect(foldKey(text)).toBe(folded)
  })

  it('asked twice it changes nothing more', () => {
    for (const { text } of FOLD_CASES) expect(foldKey(foldKey(text))).toBe(foldKey(text))
  })

  it('two ways to write one number are one, two numbers are not', () => {
    expect(foldKey('W01')).toBe(foldKey('w01'))
    expect(foldKey('ISO\u201312|İ1')).toBe(foldKey('iso-12|ı1'))
    expect(foldKey('W01')).not.toBe(foldKey('W1'))
    expect(foldKey('W 01')).not.toBe(foldKey('W01'))
    expect(foldKey('Ş1')).not.toBe(foldKey('S1'))
  })
})
