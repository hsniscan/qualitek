// The schema validator must reproduce python-jsonschema's error stream (messages, order, oneOf/anyOf context).
import { describe, expect, it } from 'vitest'
import { parseJson } from '../json/parse.ts'
import { jsonEqual } from '../json/value.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'
import { schemaErrors, UnsupportedSchemaError } from './json-schema.ts'
import { definitionSchemaProblems, packageSchemaProblems } from './schema-errors.ts'

const ID = 'https://example.test/a.json'
const OTHER = 'https://example.test/b.json'

function errs(schema: JsonValue, instance: JsonValue, other: JsonObject = {}): string[] {
  const registry = new Map<string, JsonObject>([
    [ID, { $id: ID, ...(schema as JsonObject) }],
    [OTHER, other],
  ])
  return schemaErrors(registry, ID, instance).map((e) => `${e.path.join('/')}|${e.keyword}|${e.message}`)
}

describe('keywords', () => {
  it('type, required, additionalProperties, properties', () => {
    const s = { type: 'object', required: ['a', 'b'], properties: { a: { type: ['string', 'null'] } }, additionalProperties: false }
    expect(errs(s, { a: 1, z: 1, y: 2 })).toEqual([
      "|required|'b' is a required property",
      "a|type|1 is not of type 'string', 'null'",
      "|additionalProperties|Additional properties are not allowed ('y', 'z' were unexpected)",
    ])
    expect(errs(s, [])).toEqual(["|type|[] is not of type 'object'"])
    expect(errs({ additionalProperties: { type: 'integer' } }, { a: 1.5, b: 2 })).toEqual(["a|type|1.5 is not of type 'integer'"])
    expect(errs({ additionalProperties: false }, { only: 1 })).toEqual(["|additionalProperties|Additional properties are not allowed ('only' was unexpected)"])
  })

  it('const, enum, pattern, lengths, sizes, uniqueness, bounds', () => {
    expect(errs({ const: 'x' }, 'y')).toEqual(["|const|'x' was expected"])
    expect(errs({ enum: ['a', 1] }, true)).toEqual(["|enum|True is not one of ['a', 1]"])
    expect(errs({ pattern: '^[a-z]+$' }, 'abc\n')).toEqual([])
    expect(errs({ pattern: '^[a-z]+$' }, 'A')).toEqual(["|pattern|'A' does not match '^[a-z]+$'"])
    expect(errs({ minLength: 1 }, '')).toEqual(["|minLength|'' should be non-empty"])
    expect(errs({ minLength: 3 }, 'ab')).toEqual(["|minLength|'ab' is too short"])
    expect(errs({ maxLength: 1 }, '\u{1F600}')).toEqual([])
    expect(errs({ maxLength: 0 }, 'a')).toEqual(["|maxLength|'a' is expected to be empty"])
    expect(errs({ maxLength: 1 }, 'ab')).toEqual(["|maxLength|'ab' is too long"])
    expect(errs({ minItems: 1 }, [])).toEqual(['|minItems|[] should be non-empty'])
    expect(errs({ minItems: 2 }, [1])).toEqual(['|minItems|[1] is too short'])
    expect(errs({ maxItems: 0 }, [1])).toEqual(['|maxItems|[1] is expected to be empty'])
    expect(errs({ maxItems: 1 }, [1, 2])).toEqual(['|maxItems|[1, 2] is too long'])
    expect(errs({ minProperties: 1 }, {})).toEqual(['|minProperties|{} should be non-empty'])
    expect(errs({ minProperties: 2 }, { a: 1 })).toEqual(["|minProperties|{'a': 1} does not have enough properties"])
    expect(errs({ maxProperties: 0 }, { a: 1 })).toEqual(["|maxProperties|{'a': 1} is expected to be empty"])
    expect(errs({ maxProperties: 1 }, { a: 1, b: 2 })).toEqual(["|maxProperties|{'a': 1, 'b': 2} has too many properties"])
    expect(errs({ uniqueItems: true }, [{ a: [1] }, { a: [1] }])).toEqual(["|uniqueItems|[{'a': [1]}, {'a': [1]}] has non-unique elements"])
    expect(errs({ uniqueItems: true }, [1, true])).toEqual([])
    expect(errs({ minimum: 1 }, 0)).toEqual(['|minimum|0 is less than the minimum of 1'])
    expect(errs({ maximum: 1 }, 2)).toEqual(['|maximum|2 is greater than the maximum of 1'])
    expect(errs({ items: { type: 'string' } }, ['a', 2])).toEqual(["1|type|2 is not of type 'string'"])
    expect(errs({ propertyNames: { pattern: '^a' } }, { b: 1 })).toEqual(["|pattern|'b' does not match '^a'"])
  })

  it('uniqueItems: what counts as the same, in any order of keys', () => {
    const same = (...items: JsonValue[]): boolean => errs({ uniqueItems: true }, items).length > 0
    expect(same({ a: 1, b: [2] }, { b: [2], a: 1 })).toBe(true)
    expect(same('x', 1, null, 'x')).toBe(true)
    expect(same([[]], [[]])).toBe(true)
    expect(same(0, -0)).toBe(true)
    // each pair looks alike when it is written down carelessly
    const pairs: [JsonValue, JsonValue][] = [
      [1, '1'], [null, 'null'], [true, 'true'], [false, 0], [[1], '[1]'], [{}, '{}'], [{}, []], [[1, 2], ['1,2']],
      [['a', 'b'], ['a","b']], [{ a: 1 }, { a: '1' }], [{ a: 1, b: 2 }, { a: { b: 2 } }], [[Infinity], [null]], [[[1], 2], [[1, 2]]],
    ]
    for (const [a, b] of pairs) {
      expect(same(a, b), JSON.stringify([a, b])).toBe(false)
      expect(same([a], [b]), JSON.stringify([[a], [b]])).toBe(false)
      expect(same({ k: a }, { k: b }), JSON.stringify([{ k: a }, { k: b }])).toBe(false)
    }
  })

  it('uniqueItems reads each item a few times, however many there are', () => {
    const reads = (count: number, item: (i: number) => JsonValue): number => {
      let n = 0
      const list = new Proxy(Array.from({ length: count }, (_, i) => item(i)), {
        get: (target, key, self): unknown => {
          if (typeof key === 'string' && /^\d+$/.test(key)) n += 1
          return Reflect.get(target, key, self)
        },
      })
      expect(errs({ uniqueItems: true }, list)).toEqual([])
      return n
    }
    for (const item of [String, (i: number): JsonValue => [i], (i: number): JsonValue => ({ i })]) {
      expect(reads(1000, item)).toBeLessThanOrEqual(4 * 1000)
    }
  })

  it('combinators, conditionals, booleans and references', () => {
    expect(errs({ anyOf: [{ type: 'string' }, { minimum: 5 }] }, 3)).toEqual(['|anyOf|3 is not valid under any of the given schemas'])
    expect(errs({ anyOf: [{ type: 'string' }, { minimum: 1 }] }, 3)).toEqual([])
    expect(errs({ oneOf: [{ type: 'number' }, { minimum: 1 }] }, 3)).toEqual(["|oneOf|3 is valid under each of {'minimum': 1}, {'type': 'number'}"])
    expect(errs({ oneOf: [{ type: 'string' }] }, 3)).toEqual(['|oneOf|3 is not valid under any of the given schemas'])
    expect(errs({ not: { type: 'string' } }, 'x')).toEqual(["|not|'x' should not be valid under {'type': 'string'}"])
    expect(errs({ if: { type: 'string' }, then: { minLength: 2 }, else: { minimum: 5 } }, 'a')).toEqual(["|minLength|'a' is too short"])
    expect(errs({ if: { type: 'string' }, then: { minLength: 2 }, else: { minimum: 5 } }, 1)).toEqual(['|minimum|1 is less than the minimum of 5'])
    expect(errs({ if: { type: 'string' } }, 1)).toEqual([])
    expect(errs({ allOf: [{ type: 'string' }, { minimum: 1 }] }, 0)).toEqual(["|type|0 is not of type 'string'", '|minimum|0 is less than the minimum of 1'])
    expect(errs({ properties: { a: false, b: true } }, { a: 1, b: 2 })).toEqual(['|false|False schema does not allow 1'])
    expect(errs({ allOf: [false] }, 1)).toEqual(['|false|False schema does not allow 1'])
    expect(errs({ $ref: 'b.json#/$defs/n' }, 'x', { $defs: { n: { type: 'number' } } })).toEqual(["|type|'x' is not of type 'number'"])
    expect(errs({ $ref: 'b.json' }, 'x', { type: 'number' })).toEqual(["|type|'x' is not of type 'number'"])
  })

  it('unevaluatedProperties sees properties, refs, allOf branches and if/then/else', () => {
    const s = {
      $defs: { base: { properties: { a: {} } } },
      $ref: '#/$defs/base',
      allOf: [{ properties: { b: {} } }, { if: { required: ['c'] }, then: { properties: { c: {} } }, else: { properties: { d: {} } } }],
      additionalProperties: { type: 'string' },
      unevaluatedProperties: false,
    }
    expect(errs({ ...s, additionalProperties: false }, { a: 1, b: 2, c: 3, x: 4, y: 5 })).toEqual([
      "|additionalProperties|Additional properties are not allowed ('a', 'b', 'c', 'x', 'y' were unexpected)",
      "|unevaluatedProperties|Unevaluated properties are not allowed ('x', 'y' were unexpected)",
    ])
    // python-jsonschema yields these in set order; the report sorts them by path
    expect(errs(s, { a: 1, d: 2, s: 'ok', n: 3 }).sort()).toEqual([
      "a|type|1 is not of type 'string'",
      "d|type|2 is not of type 'string'",
      "n|type|3 is not of type 'string'",
      "|unevaluatedProperties|Unevaluated properties are not allowed ('n' was unexpected)",
    ].sort())
  })

  it('refuses what it does not implement', () => {
    expect(() => errs({ contains: {} }, [])).toThrow(UnsupportedSchemaError)
    expect(() => errs({ type: 'thing' }, 1)).toThrow(UnsupportedSchemaError)
    expect(() => errs({ $ref: '#/$defs/none' }, 1)).toThrow(UnsupportedSchemaError)
    expect(() => errs({ $ref: 'https://elsewhere.test/x.json' }, 1)).toThrow(UnsupportedSchemaError)
    expect(() => errs({ unevaluatedProperties: { type: 'string' } }, { a: 1 })).toThrow(UnsupportedSchemaError)
    expect(() => errs({ items: false }, [1])).toThrow(UnsupportedSchemaError)
    expect(() => errs({ additionalProperties: false, patternProperties: {} }, {})).toThrow(UnsupportedSchemaError)
    expect(() => errs({ properties: 1 }, {})).not.toThrow()
    expect(() => errs({ allOf: [1] }, 1)).toThrow(UnsupportedSchemaError)
    expect(() => schemaErrors(new Map(), ID, 1)).toThrow(UnsupportedSchemaError)
  })

  it('compares values like Python equality (bool is not int)', () => {
    expect(jsonEqual({ a: [1, { b: null }] }, { a: [1, { b: null }] })).toBe(true)
    expect(jsonEqual({ a: 1 }, { b: 1 })).toBe(false)
    expect(jsonEqual([1], [1, 2])).toBe(false)
    expect(jsonEqual(1, true)).toBe(false)
  })
})

describe('report form', () => {
  it('shows the deepest, then smallest, context error of a oneOf and sorts by path', () => {
    const d = parseJson('{"schema_version": 1, "project": {}, "zzz": 1}')
    const problems = definitionSchemaProblems(d)
    expect(problems[0]).toEqual({ loc: '$', keyword: 'required', message: "'modules' is a required property" })
    expect(problems.map((p) => p.loc)).toContain('project')
    expect(problems.every((p) => p.message.length <= 300)).toBe(true)
  })

  it('validates a package object against the package schema with cross-file references', () => {
    expect(packageSchemaProblems({ package: { id: 'x' }, modules: {} }).map((p) => `${p.loc}: ${p.message}`)).toContain(
      'modules: {} should be non-empty',
    )
  })
})
