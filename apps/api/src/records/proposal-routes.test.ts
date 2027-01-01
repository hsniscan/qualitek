// The body of a request that takes back values somebody has asked for.
import { expect, it } from 'vitest'
import { validateWithdraw, WITHDRAWN_AT_ONCE } from './proposal-routes.ts'

const idOf = (n: number): string => `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}`
const person = idOf(1)
const wrong = (...fields: readonly string[]): object => ({
  ok: false,
  fields: fields.map((field) => ({ field, rule: 'invalid' })),
})
const many = (count: number): readonly string[] => Array.from({ length: count }, (_, n) => idOf(n))

it('names whose it is and which', () => {
  const ids = many(WITHDRAWN_AT_ONCE)
  expect(validateWithdraw({ person, ids })).toEqual({ ok: true, value: { person, ids } })
})

it.each([
  [{}, ['person', 'ids']],
  [{ person, ids: [] }, ['ids']],
  [{ person, ids: 'all' }, ['ids']],
  [{ person, ids: [person, 'x'] }, ['ids']],
  [{ person, ids: [person, person] }, ['ids']],
  [{ person, ids: many(WITHDRAWN_AT_ONCE + 1) }, ['ids']],
  [{ person, ids: [person], all: true }, ['?']],
])('%j is refused', (body, fields) => {
  expect(validateWithdraw(body)).toEqual(wrong(...fields))
})
