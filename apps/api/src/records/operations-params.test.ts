import { describe, expect, it } from 'vitest'
import { operationsParams } from './routes.ts'

// The query of the list of operations (decision 0019 §8), with the word for those on many records (0034 §9).

const BEFORE = '0190a000-0000-7000-8000-000000000001'
const asked = (query: Readonly<Record<string, readonly string[]>>): unknown =>
  operationsParams({ query } as unknown as Parameters<typeof operationsParams>[0])

describe('the query of the list of operations', () => {
  it('has all of them unless only those on many records are asked for', () => {
    expect(asked({})).toEqual({ ok: true, value: { limit: 50, before: undefined, bulk: false } })
    expect(asked({ bulk: ['true'], limit: ['7'], before: [BEFORE] })).toEqual({
      ...{ ok: true, value: { limit: 7, before: BEFORE, bulk: true } },
    })
  })

  it.each([[['false']], [['']], [['true', 'true']]])('refuses bulk=%j', (bulk) => {
    expect(asked({ bulk })).toEqual({ ok: false, fields: [{ field: 'bulk', rule: 'invalid' }] })
  })

  it('names everything that is wrong, and no name it does not know', () => {
    const answer = {
      ok: false,
      fields: ['limit', '?', 'bulk'].map((field) => ({ field, rule: 'invalid' })),
    }
    expect(asked({ limit: ['0'], other: ['x'], bulk: ['1'] })).toEqual(answer)
  })
})
