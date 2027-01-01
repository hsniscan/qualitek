// The frame of a request that writes records (decision 0019 §1): what is wrong with it is named, what
// stands in it never repeated.
import { describe, expect, it } from 'vitest'
import {
  validateApprove,
  validateBatch,
  validateCreate,
  validateDelete,
  validateRestore,
  validateUpdate,
} from './write-input.ts'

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
        records: [{ op: 'create', id: C, values: { x: 1 } }],
      },
    })
    expect(validateCreate(ONE)).toMatchObject({ value: { columns: null } })
  })

  it.each([
    [{}, ['requestId', 'person', 'id', 'values']],
    [{ ...ONE, requestId: 'x' }, ['requestId']],
    [{ ...ONE, person: null }, ['person']],
    [{ ...ONE, id: 7 }, ['id']],
    [{ ...ONE, values: [] }, ['values']],
    [{ ...ONE, columns: 'x' }, ['columns']],
    [{ ...ONE, columns: [1] }, ['columns']],
    [{ ...ONE, columns: Array.from({ length: 201 }, () => 'x') }, ['columns']],
    [{ ...ONE, version: 1 }, ['?']],
  ])('%j is refused', (body, fields) => {
    expect(validateCreate(body)).toEqual(wrong(...fields))
  })
})

describe('a record that is there, named by the address', () => {
  const FRAME = { requestId: A, person: B }
  const read = (checked: ReturnType<typeof validateRestore>): unknown =>
    checked.ok ? { ...checked.value, of: checked.value.of(C) } : checked

  it('is changed, deleted or brought back', () => {
    const frame = { ...FRAME, columns: null }
    const changes = { x: null }
    expect(read(validateUpdate({ ...FRAME, version: 4, changes }))).toEqual({
      ...{ ...frame, of: { op: 'update', id: C, version: 4, changes } },
    })
    // the page that knows of values that wait says so, and is told of them
    const knows = { proposes: true }
    expect(read(validateUpdate({ ...FRAME, version: 4, changes, ...knows }))).toEqual({
      ...{ ...frame, ...knows, of: { op: 'update', id: C, version: 4, changes, ...knows } },
    })
    expect(validateUpdate({ ...FRAME, version: 4, changes, proposes: false })).not.toHaveProperty(
      'value.proposes',
    )
    const approves = { rule: '$ahead', path: 'left.seen', approved: false }
    expect(read(validateApprove({ ...FRAME, version: 4, ...approves }))).toEqual({
      ...{ ...frame, of: { op: 'update', id: C, version: 4, changes: {}, approves } },
    })
    expect(read(validateDelete({ ...FRAME, version: 4 }))).toEqual({
      ...{ ...frame, of: { op: 'delete', id: C, version: 4 } },
    })
    expect(read(validateRestore({ ...FRAME, columns: ['a'] }))).toEqual({
      ...{ ...frame, columns: ['a'], of: { op: 'restore', id: C } },
    })
  })

  it.each([
    [validateUpdate, {}, ['version', 'changes']],
    [validateUpdate, { version: 1, changes: [] }, ['changes']],
    [validateUpdate, { version: 1, changes: {}, proposes: 'yes' }, ['proposes']],
    ...['1', 0, -1, 1.5, 2 ** 31, null].map(
      (version) => [validateUpdate, { version, changes: {} }, ['version']] as const,
    ),
    // the record is the one of the address
    [validateUpdate, { version: 1, changes: {}, id: C }, ['?']],
    [validateApprove, {}, ['version', 'rule', 'path', 'approved']],
    [validateApprove, { version: 1, rule: '', path: 'x', approved: 1 }, ['rule', 'approved']],
    // the value is never taken from the request, and an approval from no other one
    [validateApprove, { version: 1, rule: 'a', path: 'b', approved: true, value: 1 }, ['?']],
    [validateUpdate, { version: 1, changes: {}, approves: {} }, ['?']],
    [validateDelete, {}, ['version']],
    [validateDelete, { version: 1, changes: {} }, ['?']],
    [validateRestore, { version: 1 }, ['?']],
  ] as const)('%o %j is refused', (validate, body, fields) => {
    expect(validate({ ...FRAME, ...body })).toEqual(wrong(...fields))
  })
})

describe('many records', () => {
  const D = '0190a000-0000-7000-8000-0000000000ad'

  it('each says what is to be done with it', () => {
    const items = [
      { op: 'create', id: C, values: {} },
      { op: 'update', id: D, version: 2, changes: { x: 1 } },
      { op: 'delete', id: A, version: 3 },
    ]
    expect(validateBatch({ ...MANY, items })).toMatchObject({ ok: true, value: { records: items } })
  })

  it('whether the page knows of values that wait is said once, for all of them', () => {
    const [change, erase] = [
      { op: 'update', id: D, version: 2, changes: { x: 1 } },
      { op: 'delete', id: A, version: 3 },
    ]
    const checked = validateBatch({ ...MANY, items: [change, erase], proposes: true })
    expect(checked).toMatchObject({ ok: true, value: { proposes: true } })
    expect(checked.ok && checked.value.records).toStrictEqual([
      { ...change, proposes: true },
      erase,
    ])
    expect(validateBatch({ ...MANY, items: [{ ...change, proposes: true }] })).toEqual(
      wrong('items'),
    )
  })

  it('may be of another type than the address says', () => {
    const items = [
      { op: 'update', type: 'thing', id: C, version: 2, changes: {} },
      { op: 'delete', id: A, version: 3 },
    ]
    const checked = validateBatch({ ...MANY, items })
    expect(checked.ok && checked.value.records).toStrictEqual(items)
    for (const type of ['', 'No type', '__proto__', 7, null, ['thing']])
      expect(validateBatch({ ...MANY, items: [{ ...items[0], type }] })).toEqual(wrong('items'))
    // one record is of the type of its address
    expect(validateCreate({ ...ONE, type: 'thing' })).toEqual(wrong('?'))
  })

  it('two new ones with one id are for the engine to refuse, two things with one record are no request', () => {
    const [create, erase] = [
      { op: 'create', id: C, values: {} },
      { op: 'delete', id: C, version: 1 },
    ]
    expect(validateBatch({ ...MANY, items: [create, create] })).toMatchObject({ ok: true })
    for (const items of [
      [create, erase],
      [erase, erase],
    ])
      expect(validateBatch({ ...MANY, items })).toEqual(wrong('items'))
  })

  it.each([
    [{ ...MANY, items: [] }],
    [{ ...MANY, items: {} }],
    [{ ...MANY, items: [null] }],
    [{ ...MANY, items: [{ id: C, values: {} }] }],
    [{ ...MANY, items: [{ op: 'delete', id: C }] }],
    [{ ...MANY, items: [{ op: 'delete', id: C, version: 1, changes: {} }] }],
    [{ ...MANY, items: [{ op: 'update', id: C, changes: {} }] }],
    [{ ...MANY, items: [{ op: 'update', id: C, version: 1 }] }],
    [{ ...MANY, items: [{ op: 'update', id: C, version: 1, values: {} }] }],
    // a deleted record comes back by itself (decision 0019 §1)
    [{ ...MANY, items: [{ op: 'restore', id: C }] }],
    [{ ...MANY, items: [{ op: 'create', id: C, values: {}, version: 1 }] }],
  ])('%j is refused', (body) => {
    expect(validateBatch(body)).toEqual(wrong('items'))
  })
})
