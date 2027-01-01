// The bodies of the requests about values that wait for a yes.
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  validateAccept,
  validateProposals,
  validateReject,
  validateWithdraw,
  WITHDRAWN_AT_ONCE,
} from './proposal-routes.ts'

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

describe('what is sent to decide and to list', () => {
  const [requestId, person] = [randomUUID(), randomUUID()]
  const wrongOf = (told: object): readonly string[] =>
    ((told as { fields?: readonly { field: string }[] }).fields ?? []).map(({ field }) => field)

  it('a yes takes no value, and has an id of its own', () => {
    const ids = [randomUUID()]
    expect(validateAccept({ requestId, person, ids })).toEqual({
      ...{ ok: true, value: { requestId, person, ids } },
    })
    expect(wrongOf(validateAccept({ requestId, person, ids, values: {} }))).toEqual(['?'])
    expect(wrongOf(validateAccept({ person, ids: [...ids, ...ids] }))).toEqual(['requestId', 'ids'])
    const many = Array.from({ length: 2001 }, () => randomUUID())
    expect(wrongOf(validateAccept({ requestId, person, ids: many }))).toEqual(['ids'])
  })
  it('a note is short, and one of spaces is none', () => {
    const ids = [randomUUID()]
    expect(validateReject({ person, ids, note: '  ' })).toEqual({
      ok: true,
      value: { person, ids },
    })
    for (const note of ['x'.repeat(501), 5, 'a\0b'])
      expect(wrongOf(validateReject({ person, ids, note }))).toEqual(['note'])
  })
  it('the list takes what it knows and nothing else', () => {
    expect(validateProposals({})).toMatchObject({ ok: true })
    expect(validateProposals({ side: 'decide', path: 'rt.result' })).toMatchObject({
      value: { side: 'decide', path: 'rt.result' },
    })
    const body = { side: 'x', status: 'gone', after: '1', recordIds: [], more: 1 }
    expect(wrongOf(validateProposals(body))).toEqual(['side', 'status', 'recordIds', 'after', '?'])
  })
})
