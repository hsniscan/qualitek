// The body of a list and of its number (decision 0019 §1): what is not as it should be is refused before
// the project is opened, by the name of the part and never with a value.
import { describe, expect, it } from 'vitest'
import { LIST_LIMITS, validateCount, validateList } from './input.ts'

const wrong = (...fields: readonly string[]): object => ({
  ok: false,
  fields: fields.map((field) => ({ field, rule: 'invalid' })),
})

describe('a list', () => {
  it('asks for the first hundred records when it says nothing', () => {
    expect(validateList({})).toEqual({
      ok: true,
      value: { columns: [], sort: [], offset: 0, limit: 100, deleted: false },
    })
  })

  it('is taken as it is up to its limits', () => {
    const body = {
      columns: Array.from({ length: LIST_LIMITS.columns }, () => 'a.b'),
      // what a filter says is read by the engine
      filter: { anything: ['x'] },
      search: 'w01',
      view: 'v'.repeat(LIST_LIMITS.view),
      sort: [{ field: 'a' }, { field: 'b', desc: true }, { field: 'c', desc: false }],
      ...{ offset: LIST_LIMITS.offset, limit: LIST_LIMITS.limit, deleted: true },
    }
    expect(validateList(body)).toEqual({ ok: true, value: body })
    expect(validateList({ filter: null })).toMatchObject({ ok: true, value: { filter: null } })
  })

  it.each([
    [{ columns: 'a' }, ['columns']],
    [{ columns: [1] }, ['columns']],
    [{ columns: Array.from({ length: 201 }, () => 'a') }, ['columns']],
    [{ columns: ['a'.repeat(1001)] }, ['columns']],
    [{ sort: [{ field: 'a', desc: 'yes' }] }, ['sort']],
    [{ sort: [{ field: 'a', order: 'desc' }] }, ['sort']],
    [{ sort: [1, 2, 3, 4].map(() => ({ field: 'a' })) }, ['sort']],
    [{ offset: -1, limit: 0 }, ['offset', 'limit']],
    [{ offset: 1.5, limit: 201 }, ['offset', 'limit']],
    [{ offset: 1_000_001 }, ['offset']],
    [{ search: 5, deleted: 'true' }, ['search', 'deleted']],
    [{ search: 'a'.repeat(1001) }, ['search']],
    // the database holds no such text
    [{ search: 'a\u0000' }, ['search']],
    [{ search: '\ud800' }, ['search']],
    [{ view: 'v'.repeat(65) }, ['view']],
    [{ view: null }, ['view']],
    // read past, it would give every record
    [{ filters: { field: 'a', is: 1 } }, ['body']],
  ])('%j is refused', (body, fields) => {
    expect(validateList(body)).toMatchObject({ ok: false })
    const found = validateList(body)
    expect(found.ok ? [] : found.fields).toHaveLength(fields.length)
    expect(found).toEqual({
      ...wrong(...fields),
      fields: expect.arrayContaining(
        fields.map((field) => ({ field, rule: 'invalid' })),
      ) as unknown,
    })
  })
})

it('a number has a filter, a text, a table and the bin, and no pages', () => {
  const body = { filter: { a: 1 }, search: 'x', view: 'a_table', deleted: true }
  expect(validateCount(body)).toEqual({ ok: true, value: body })
  expect(validateCount({ limit: 5 })).toEqual(wrong('body'))
  expect(validateCount({ search: '\u0000' })).toEqual(wrong('search'))
})
