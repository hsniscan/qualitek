// The frame of a request that writes records (decision 0019 §1): what is wrong with it is named, what
// stands in it never repeated.
import { describe, expect, it } from 'vitest'
import { validateBatch, validateCreate } from './write-input.ts'

const [A, B, C] = ['a', 'b', 'c'].map((c) => `0190a000-0000-7000-8000-0000000000a${c}`) as [
  string,
  string,
  string,
]
const ONE = { requestId: A, person: B, id: C, values: { x: 1 } }
const MANY = { requestId: A, person: B, items: [{ op: 'create', id: C, values: {} }] }
const wrong = (...fields: readonly string[]): object => ({
  ok: false,
  fields: fields.map((field) => ({ field, rule: 'invalid' })),
})

describe('one record', () => {
  it('its ids come in small letters, its values as they are', () => {
    expect(validateCreate({ ...ONE, id: C.toUpperCase(), columns: ['a.b'] })).toEqual({
      ok: true,
      value: {
        ...{ requestId: A, person: B, columns: ['a.b'] },
        records: [{ id: C, values: { x: 1 } }],
      },
    })
    expect(validateCreate(ONE)).toMatchObject({ value: { columns: null } })
  })

  it.each([
    [{}, ['requestId', 'person', 'values']],
    [{ ...ONE, requestId: 'x' }, ['requestId']],
    [{ ...ONE, person: null }, ['person']],
    [{ ...ONE, id: 7 }, ['values']],
    [{ ...ONE, values: [] }, ['values']],
    [{ ...ONE, columns: 'x' }, ['columns']],
    [{ ...ONE, columns: [1] }, ['columns']],
    [{ ...ONE, columns: Array.from({ length: 201 }, () => 'x') }, ['columns']],
    [{ ...ONE, version: 1 }, ['?']],
  ])('%j is refused', (body, fields) => {
    expect(validateCreate(body)).toEqual(wrong(...fields))
  })
})

describe('many records', () => {
  it('each says what is to be done with it', () => {
    expect(validateBatch(MANY)).toMatchObject({ ok: true, value: { records: [{ id: C }] } })
  })

  it.each([
    [{ ...MANY, items: [] }],
    [{ ...MANY, items: {} }],
    [{ ...MANY, items: [null] }],
    [{ ...MANY, items: [{ id: C, values: {} }] }],
    [{ ...MANY, items: [{ op: 'delete', id: C, version: 1 }] }],
    [{ ...MANY, items: [{ op: 'create', id: C, values: {}, version: 1 }] }],
  ])('%j is refused', (body) => {
    expect(validateBatch(body)).toEqual(wrong('items'))
  })
})
