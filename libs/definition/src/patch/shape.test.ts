// Patch shape checks (decision 0006): the patch object, the op list and each op's keys, before any op applies.
import { describe, expect, it } from 'vitest'
import { parsePath, pathText } from './pointer.ts'
import { checkPatchShape, MAX_VALUE_DEPTH } from './shape.ts'

function codes(patch: unknown): [string, string][] {
  const r = checkPatchShape(patch)
  return r.ok ? [] : r.errors.map((e) => [e.code, e.where])
}

describe('checkPatchShape', () => {
  it('accepts an empty op list', () => {
    expect(checkPatchShape({ ops: [] })).toEqual({ ok: true, ops: [] })
  })

  it('accepts the three ops and keeps them in order', () => {
    const ops = [
      { op: 'add', path: '/a/-', value: 1, before: 'x' },
      { op: 'replace', path: '/a', value: null },
      { op: 'remove', path: '/b' },
    ]
    const r = checkPatchShape({ ops })
    expect(r.ok && r.ops).toEqual(ops)
  })

  it.each([
    ['not an object', [1], 'patch.not_object', ''],
    ['null', null, 'patch.not_object', ''],
    ['without ops', {}, 'patch.missing_ops', ''],
    ['ops not a list', { ops: {} }, 'patch.ops_not_array', 'ops'],
    ['an unknown top-level key', { ops: [], why: 'x' }, 'patch.unknown_key', ''],
  ])('rejects a patch that is %s', (_name, patch, code, where) => {
    expect(codes(patch)).toEqual([[code, where]])
  })

  it.each([
    ['an op that is not an object', 'add', 'patch.op_not_object', 'ops[0]'],
    ['an unknown op', { op: 'move', path: '/a' }, 'patch.unknown_op', 'ops[0] /a'],
    ['a missing op', { path: '/a' }, 'patch.unknown_op', 'ops[0] /a'],
    ['a missing path', { op: 'remove' }, 'patch.bad_path', 'ops[0]'],
    ['a path without a leading slash', { op: 'remove', path: 'a/b' }, 'patch.bad_path', 'ops[0]'],
    ['a bad escape', { op: 'remove', path: '/a~2' }, 'patch.bad_path', 'ops[0]'],
    ['add without value', { op: 'add', path: '/a' }, 'patch.missing_value', 'ops[0] /a'],
    ['replace without value', { op: 'replace', path: '/a' }, 'patch.missing_value', 'ops[0] /a'],
    [
      'remove with value',
      { op: 'remove', path: '/a', value: 1 },
      'patch.unexpected_value',
      'ops[0] /a',
    ],
    [
      'before on replace',
      { op: 'replace', path: '/a', value: 1, before: 'x' },
      'patch.unexpected_before',
      'ops[0] /a',
    ],
    [
      'before on add to a key',
      { op: 'add', path: '/a/b', value: 1, before: 'x' },
      'patch.unexpected_before',
      'ops[0] /a/b',
    ],
    [
      'before as an object',
      { op: 'add', path: '/a/-', value: 1, before: {} },
      'patch.bad_before',
      'ops[0] /a/-',
    ],
    [
      'an unknown op key',
      { op: 'remove', path: '/a', from: '/b' },
      'patch.unknown_key',
      'ops[0] /a',
    ],
  ])('rejects %s', (_name, op, code, where) => {
    expect(codes({ ops: [op] })).toEqual([[code, where]])
  })

  it('reports every malformed op with its index', () => {
    const r = checkPatchShape({ ops: [{ op: 'remove', path: '/ok' }, { op: 'x', path: '/a' }, 5] })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.errors.map((e) => e.where)).toEqual(['ops[1] /a', 'ops[2]'])
    expect(r.errors.every((e) => e.kind === 'patch')).toBe(true)
    expect(r.errors[0]?.message).toBe("unknown op 'x'; expected one of add, replace, remove")
  })
})

describe('checkPatchShape: values must be plain JSON', () => {
  const cyclic: Record<string, unknown> = { a: 1 }
  cyclic['self'] = cyclic
  const cyclicList: unknown[] = [1]
  cyclicList.push(cyclicList)
  let deep: unknown = 1
  for (let i = 0; i < 2000; i += 1) deep = { x: deep }
  let atCap: unknown = 1
  for (let i = 0; i < MAX_VALUE_DEPTH; i += 1) atCap = [atCap]
  const accessor = Object.defineProperty({}, 'a', { get: () => 1, enumerable: true })
  class Thing {
    readonly a = 1
  }

  it.each([
    ['NaN', Number.NaN, 'NaN', '(root)'],
    ['Infinity', Number.POSITIVE_INFINITY, 'Infinity', '(root)'],
    ['-Infinity nested', { a: [Number.NEGATIVE_INFINITY] }, '-Infinity', '/a/0'],
    ['undefined', undefined, 'undefined', '(root)'],
    ['nested undefined', { sample: { a: undefined } }, 'undefined', '/sample/a'],
    ['a hole in a list', [1, , 3], 'undefined', '/1'], // eslint-disable-line no-sparse-arrays
    ['a function', { f: () => 1 }, 'a function', '/f'],
    ['a symbol', [Symbol('s')], 'a symbol', '/0'],
    ['a bigint', { n: 1n }, 'a bigint', '/n'],
    ['a Date', { d: new Date(0) }, 'an object of class Date', '/d'],
    ['a Map', new Map(), 'an object of class Map', '(root)'],
    ['a class instance', { t: new Thing() }, 'an object of class Thing', '/t'],
    ['an accessor property', { o: accessor }, 'an accessor property', '/o/a'],
    ['a cyclic object', cyclic, 'a cycle', '/self'],
    ['a cyclic list', cyclicList, 'a cycle', '/1'],
    ['a key with ~ and /', { 'a/b~': Number.NaN }, 'NaN', '/a~1b~0'],
  ])('rejects %s in value', (_name, value, what, at) => {
    const r = checkPatchShape({ ops: [{ op: 'add', path: '/a', value }] })
    expect(r).toEqual({
      ok: false,
      errors: [
        {
          kind: 'patch',
          code: 'patch.bad_value',
          where: 'ops[0] /a',
          message: `'value' is not plain JSON: ${what} at ${at}`,
        },
      ],
    })
  })

  it('rejects a value nested deeper than the cap', () => {
    const r = checkPatchShape({ ops: [{ op: 'replace', path: '/a', value: deep }] })
    expect(!r.ok && r.errors.map((e) => e.code)).toEqual(['patch.bad_value'])
    expect(!r.ok && r.errors[0]?.message).toBe(
      `'value' is not plain JSON: nesting deeper than 200 levels at ${'/x'.repeat(200)}`,
    )
  })

  it('accepts a value nested exactly to the cap, null-prototype objects and frozen values', () => {
    const bare = Object.assign(Object.create(null) as Record<string, unknown>, { a: 1 })
    const r = checkPatchShape({
      ops: [
        { op: 'add', path: '/a', value: atCap },
        { op: 'add', path: '/b', value: bare },
        { op: 'add', path: '/c', value: Object.freeze({ x: Object.freeze([1, 'a', null, true]) }) },
      ],
    })
    expect(r.ok).toBe(true)
  })

  it('checks before too', () => {
    expect(codes({ ops: [{ op: 'add', path: '/a/-', value: 1, before: Number.NaN }] })).toEqual([
      ['patch.bad_value', 'ops[0] /a/-'],
    ])
  })
})

describe('parsePath', () => {
  it('splits and unescapes ~1 and ~0', () => {
    expect(parsePath('/a~1b/c~0d/~01')).toEqual({ ok: true, segments: ['a/b', 'c~d', '~1'] })
    expect(parsePath('/')).toEqual({ ok: true, segments: [''] })
  })

  it('rejects a path without a leading slash and a lone ~', () => {
    expect(parsePath('').ok).toBe(false)
    expect(parsePath('/a~').ok).toBe(false)
  })

  it('writes segments back with escapes', () => {
    expect(pathText(['a/b', 'c~d'], 2)).toBe('/a~1b/c~0d')
    expect(pathText(['a'], 0)).toBe('(root)')
  })
})
