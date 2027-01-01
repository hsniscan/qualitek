import { describe, expect, it } from 'vitest'
import { redParts, redTexts } from './red-parts.ts'

type Answer = { readonly id: string } | { readonly many: true } | { readonly missing: true }
const read = (text: string, known: Readonly<Record<string, string | null>>): object => {
  const asked = redTexts(text)
  const resolved = asked.map((one): Answer => {
    const id = known[one]
    return id === undefined ? { missing: true } : id === null ? { many: true } : { id }
  })
  return redParts(text, asked, { resolved })
}

describe('a red text taken apart', () => {
  it('says what was found, what was not, and what fits several', () => {
    expect(read('T-1, T-9; T-5', { 'T-1': 'a', 'T-5': null })).toEqual({
      ...{ found: [{ id: 'a', name: 'T-1' }], missing: ['T-9'], several: ['T-5'] },
    })
  })
  it('keeps a number together that is known as a whole', () => {
    expect(read('T-1 / us, T-2+T-3', { 'T-1 / us': 'a', 'T-2': 'b' })).toEqual({
      ...{ missing: ['T-3'], several: [] },
      found: [
        { id: 'a', name: 'T-1 / us' },
        { id: 'b', name: 'T-2' },
      ],
    })
  })
  it('names a record once, and tells a part whole of which nothing is known', () => {
    expect(read('T-1, t-1, X / Y', { 'T-1': 'a', 't-1': 'a' })).toEqual({
      ...{ found: [{ id: 'a', name: 'T-1' }], missing: ['X / Y'], several: [] },
    })
  })
})
