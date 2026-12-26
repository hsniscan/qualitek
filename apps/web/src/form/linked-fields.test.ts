import { expect, it } from 'vitest'
import { linked } from '../test/grid-fixtures.ts'
import { asIfTyped } from './linked-fields.ts'
import type { FormDefinition } from './types.ts'
import { unusedIn } from './unused.ts'

// What is said of a number that was typed for a link, when somebody else has opened the record first.

const form: FormDefinition = {
  ...{ recordType: 'plot', recordLabel: {}, label: {} },
  sections: [
    {
      fields: [{ path: 'guard', label: { tr: 'Korucu' }, rule: { type: 'link', required: false } }],
    },
  ],
  ...{ ranges: [], oneOf: [], sentence: null, lookups: [] },
}
const said = (guard: unknown): unknown => {
  const record = { id: 'r1', version: 1, key: 'B-9', closed: [], values: { guard } }
  const as = { typed: { guard: 'h-1' }, sent: { guard: { id: 'h1' } } }
  return unusedIn(form, as.typed, asIfTyped(form, record, as), 'tr')
}
const one = (id: string, name: string): object => {
  const { items, ...rest } = linked(name) as { readonly items: readonly object[] }
  return { ...rest, items: items.map((item) => ({ ...item, id })) }
}

it('is nothing where it is the same record, however its number was typed', () => {
  expect(said(one('h1', 'H-1'))).toEqual([])
})
it('is the number of the other one, or that there is none', () => {
  const mine = { label: { tr: 'Korucu' }, mine: 'h-1' }
  expect(said(one('h2', 'H-2'))).toEqual([{ ...mine, theirs: 'H-2' }])
  expect(said(null)).toEqual([{ ...mine, theirs: null }])
})
it('is not that there is none where there is one this person is not told of', () => {
  expect(said({ items: [], hasHidden: true })).toEqual([
    { label: { tr: 'Korucu' }, mine: 'h-1', theirs: undefined },
  ])
})
