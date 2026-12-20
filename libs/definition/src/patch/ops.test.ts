// Op semantics of decision 0006 on plain JSON (no validation): object keys, id-addressed arrays, scalar arrays,
// arrays without element addressing, escapes, atomicity and immutability.
import { describe, expect, it } from 'vitest'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { applyOps } from './ops.ts'
import type { PatchOp } from './types.ts'

const DOC: JsonObject = {
  sections: {
    a: { label: 'A', tags: ['x', 'y'] },
    b: { label: 'B' },
  },
  list: [
    { id: 'one', n: 1 },
    { id: 'two', n: 2 },
  ],
  scalars: ['p', 'q', 3, true],
  plain: [{ notify: 'x' }, { notify: 'y' }],
  mixed: ['col', { group: 'g' }],
  empty: [],
  'a/b': { 'c~d': 1 },
}

function run(...ops: PatchOp[]): JsonValue {
  const r = applyOps(DOC, ops)
  if (!r.ok) throw new Error(JSON.stringify(r.errors))
  return r.value
}

function fail(...ops: PatchOp[]): { code: string; where: string; message: string } {
  const r = applyOps(DOC, ops)
  if (r.ok) throw new Error('expected a failure')
  expect(r.errors).toHaveLength(1)
  const [e] = r.errors
  if (e === undefined) throw new Error('no error')
  expect(e.kind).toBe('patch')
  return { code: e.code, where: e.where, message: e.message }
}

describe('objects', () => {
  it('adds a missing key, replaces and removes an existing one', () => {
    const out = run(
      { op: 'add', path: '/sections/c', value: { label: 'C' } },
      { op: 'replace', path: '/sections/a/label', value: 'A2' },
      { op: 'remove', path: '/sections/b' },
    )
    expect(out).toMatchObject({ sections: { a: { label: 'A2' }, c: { label: 'C' } } })
    expect(Object.keys((out as { sections: JsonObject }).sections)).toEqual(['a', 'c'])
  })

  it('rejects add over an existing key and names replace', () => {
    expect(fail({ op: 'add', path: '/sections/a', value: {} })).toEqual({
      code: 'patch.exists',
      where: 'ops[0] /sections/a',
      message: "key 'a' already exists in /sections; use replace to change it",
    })
  })

  it('rejects replace and remove of a missing key, listing the existing keys', () => {
    expect(fail({ op: 'replace', path: '/sections/z', value: 1 })).toEqual({
      code: 'patch.not_found',
      where: 'ops[0] /sections/z',
      message: "no key 'z' in /sections; existing keys: a, b",
    })
    expect(fail({ op: 'remove', path: '/sections/z' }).code).toBe('patch.not_found')
  })

  it('rejects a missing intermediate key', () => {
    expect(fail({ op: 'add', path: '/nowhere/x', value: 1 }).message).toBe(
      "no key 'nowhere' in (root); existing keys: a/b, empty, list, mixed, plain, scalars, sections",
    )
  })

  it("rejects '-' on an object", () => {
    expect(fail({ op: 'add', path: '/sections/-', value: {} }).code).toBe('patch.bad_append')
  })

  it('rejects a path through a scalar', () => {
    expect(fail({ op: 'replace', path: '/sections/a/label/x', value: 1 })).toMatchObject({
      code: 'patch.not_container',
      message: "/sections/a/label is a string, not an object or array; cannot address 'x'",
    })
  })

  it('unescapes ~1 and ~0 in keys', () => {
    const out = run({ op: 'replace', path: '/a~1b/c~0d', value: 2 })
    expect(out).toMatchObject({ 'a/b': { 'c~d': 2 } })
  })
})

describe('arrays of id objects', () => {
  it('addresses elements by id for replace, remove and nested changes', () => {
    const out = run(
      { op: 'replace', path: '/list/two/n', value: 22 },
      { op: 'remove', path: '/list/one' },
    )
    expect((out as JsonObject)['list']).toEqual([{ id: 'two', n: 22 }])
  })

  it("appends with '-' and inserts before an id", () => {
    const out = run(
      { op: 'add', path: '/list/-', value: { id: 'three' } },
      { op: 'add', path: '/list/-', value: { id: 'zero' }, before: 'one' },
    )
    expect(((out as JsonObject)['list'] as JsonObject[]).map((x) => x['id'])).toEqual([
      'zero',
      'one',
      'two',
      'three',
    ])
  })

  it('replaces a whole element', () => {
    const out = run({ op: 'replace', path: '/list/one', value: { id: 'one', n: 9 } })
    expect((out as JsonObject)['list']).toEqual([
      { id: 'one', n: 9 },
      { id: 'two', n: 2 },
    ])
  })

  it('rejects numeric indexes', () => {
    expect(fail({ op: 'remove', path: '/list/0' })).toEqual({
      code: 'patch.numeric_index',
      where: 'ops[0] /list/0',
      message: 'numeric indexes are not accepted: address elements of /list by id; ids: one, two',
    })
  })

  it('rejects a missing id', () => {
    expect(fail({ op: 'replace', path: '/list/nine/n', value: 1 }).message).toBe(
      "no element with id 'nine' in /list; ids: one, two",
    )
  })

  it("rejects add to an element id instead of '-'", () => {
    expect(fail({ op: 'add', path: '/list/four', value: { id: 'four' } }).code).toBe(
      'patch.add_needs_append',
    )
  })

  it('rejects an element without id and a duplicate id', () => {
    expect(fail({ op: 'add', path: '/list/-', value: { n: 3 } }).code).toBe(
      'patch.element_needs_id',
    )
    expect(fail({ op: 'add', path: '/list/-', value: { id: 'one' } }).code).toBe('patch.exists')
    expect(fail({ op: 'replace', path: '/list/one', value: { id: 'two' } }).code).toBe(
      'patch.exists',
    )
    expect(fail({ op: 'replace', path: '/list/one', value: 'x' }).code).toBe(
      'patch.element_needs_id',
    )
  })

  it('rejects before naming a missing id', () => {
    expect(fail({ op: 'add', path: '/list/-', value: { id: 'x' }, before: 'nine' }).code).toBe(
      'patch.not_found',
    )
  })

  it("rejects '-' in the middle of a path and for replace or remove", () => {
    expect(fail({ op: 'replace', path: '/list/-/n', value: 1 }).code).toBe('patch.bad_append')
    expect(fail({ op: 'remove', path: '/list/-' }).code).toBe('patch.bad_append')
  })

  it('rejects an ambiguous id', () => {
    const r = applyOps({ l: [{ id: 'a' }, { id: 'a' }] }, [{ op: 'remove', path: '/l/a' }])
    expect(!r.ok && r.errors[0]?.code).toBe('patch.ambiguous')
  })
})

describe('scalar arrays', () => {
  it('addresses elements by value', () => {
    const out = run(
      { op: 'remove', path: '/scalars/p' },
      { op: 'remove', path: '/scalars/3' },
      { op: 'remove', path: '/scalars/true' },
      { op: 'add', path: '/scalars/-', value: 'r' },
      { op: 'add', path: '/scalars/-', value: 'o', before: 'q' },
      { op: 'replace', path: '/sections/a/tags/x', value: 'w' },
    )
    expect((out as JsonObject)['scalars']).toEqual(['o', 'q', 'r'])
    expect(out).toMatchObject({ sections: { a: { tags: ['w', 'y'] } } })
  })

  it('replaces the whole list', () => {
    expect(run({ op: 'replace', path: '/scalars', value: [] })).toMatchObject({ scalars: [] })
  })

  it('rejects a missing value and a numeric index', () => {
    expect(fail({ op: 'remove', path: '/scalars/z' }).message).toBe(
      "no element with value 'z' in /scalars; values: p, q, 3, true",
    )
    expect(fail({ op: 'remove', path: '/scalars/0' }).code).toBe('patch.numeric_index')
  })

  it('rejects a path below a scalar element', () => {
    expect(fail({ op: 'remove', path: '/scalars/p/x' }).code).toBe('patch.not_container')
  })
})

describe('arrays without element ids', () => {
  it("allows '-' append and whole-array replace or remove", () => {
    const out = run(
      { op: 'add', path: '/plain/-', value: { notify: 'z' } },
      { op: 'add', path: '/mixed/-', value: 'col2' },
      { op: 'replace', path: '/empty', value: [1] },
    )
    expect((out as JsonObject)['plain']).toHaveLength(3)
    expect((out as JsonObject)['mixed']).toEqual(['col', { group: 'g' }, 'col2'])
    expect(run({ op: 'remove', path: '/plain' })).not.toHaveProperty('plain')
  })

  it.each([
    ['/plain/0', 'remove'],
    ['/plain/x', 'remove'],
    ['/mixed/col', 'remove'],
  ] as const)('rejects element addressing at %s', (path, op) => {
    expect(fail({ op, path })).toMatchObject({ code: 'patch.no_element_addressing' })
  })

  it('rejects before in such an array and explains the rule', () => {
    const e = fail({ op: 'add', path: '/plain/-', value: {}, before: 'x' })
    expect(e.code).toBe('patch.no_element_addressing')
    expect(e.message).toBe(
      "elements of /plain have no 'id' (or the array mixes kinds), so they cannot be addressed; append with '-' or replace or remove the whole array",
    )
  })

  it('appends to an empty array and rejects addressing in it', () => {
    expect(run({ op: 'add', path: '/empty/-', value: { id: 'a' } })).toMatchObject({
      empty: [{ id: 'a' }],
    })
    expect(fail({ op: 'remove', path: '/empty/a' }).message).toBe(
      "no element 'a' in /empty; the array is empty",
    )
  })
})

describe('atomicity and immutability', () => {
  it('returns only the failing op error and leaves the input unchanged', () => {
    const before = structuredClone(DOC)
    const r = applyOps(DOC, [
      { op: 'add', path: '/sections/c', value: {} },
      { op: 'remove', path: '/list/one' },
      { op: 'remove', path: '/list/one' },
    ])
    expect(r.ok).toBe(false)
    expect(!r.ok && r.errors.map((e) => e.where)).toEqual(['ops[2] /list/one'])
    expect(DOC).toEqual(before)
  })

  it('later ops see earlier results', () => {
    const out = run(
      { op: 'add', path: '/sections/c', value: { tags: [] } },
      { op: 'add', path: '/sections/c/tags/-', value: 'n' },
    )
    expect(out).toMatchObject({ sections: { c: { tags: ['n'] } } })
  })

  it('copies inserted values so later changes to the patch do not leak', () => {
    const value = { label: 'C' }
    const out = run({ op: 'add', path: '/sections/c', value })
    value.label = 'changed'
    expect(out).toMatchObject({ sections: { c: { label: 'C' } } })
  })
})
