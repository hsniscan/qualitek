import { describe, expect, it } from 'vitest'
import { UNREAD } from '../grid/paste/column.ts'
import { readFileCell, type FileCell } from './file-cell.ts'

// Several options in one cell of a file (decision 0034 §4): written in one of the ways of a worksheet, and never a part.

const option = (id: string, name: string): object => ({
  id,
  label: { tr: name, en: name },
  active: true,
})
const options = [
  option('ash', 'Ash'),
  option('oak', 'Oak'),
  option('elm', 'Elm'),
  option('mix', 'Ash/Elm (AE)'),
  option('dry', 'Dry, old'),
]
const read = (text: string, many = true): FileCell =>
  readFileCell(
    text,
    { path: 'woods', rule: { type: 'choice', required: false, many, options }, at: 0 } as never,
    UNREAD,
    { nothing: null },
    { locale: 'en', today: '2027-01-01' },
  )

describe('a cell with several options', () => {
  it.each([
    ['Ash+Oak', ['ash', 'oak']],
    ['oak / elm & Ash', ['oak', 'elm', 'ash']],
    ['Ash, Oak+Elm', ['ash', 'oak', 'elm']],
    ['Ash; Oak\nElm', ['ash', 'oak', 'elm']],
    ['Oak/oak', ['oak']],
    ['Ash/', ['ash']],
    // the whole of it first, and then the whole of a part
    ['Ash/Elm', ['mix']],
    ['Dry, old', ['dry']],
    ['Oak; Ash/Elm', ['oak', 'mix']],
  ])('%j is %j', (text, value) => {
    expect(read(text)).toEqual({ kind: 'value', value })
  })

  it.each(['Ash+Palm', 'Ash, Oak/Palm', '+'])('%j stays as it is', (text) => {
    expect(read(text).kind).toBe('problem')
  })

  it('holds one where the column holds one', () => {
    expect(read('Ash+Oak', false).kind).toBe('problem')
  })
})
