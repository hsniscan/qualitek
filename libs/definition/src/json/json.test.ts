// The JSON layer must read, print and describe values exactly as the Python tools do.
import { describe, expect, it } from 'vitest'
import { deepCopy, pick, withKeys } from './copy.ts'
import { isIntegralFloat } from './float-marks.ts'
import { deepFreeze } from './freeze.ts'
import { loadJsonText } from './load.ts'
import { JsonParseError, parseJson, parseJsonDocument, universalNewlines } from './parse.ts'
import {
  compareStr,
  floatRepr,
  head,
  listOfStrings,
  numberRepr,
  pyStr,
  repr,
  sortedStrings,
  strRepr,
  truthy,
} from './py.ts'
import { arr, entries, get, has, isNumber, keys, obj, str, strings } from './value.ts'
import { writeJson } from './write.ts'
import type { JsonArray, JsonObject } from './value.ts'

describe('deepFreeze', () => {
  it('freezes nested objects and the elements of nested arrays, and returns the value itself', () => {
    const inObject = { n: 1 }
    const inArray = { n: 2 }
    const inner = [inArray, 'x', null]
    const v = { o: { inObject }, list: [inner, true] }
    expect(deepFreeze(v)).toBe(v)
    for (const x of [v, v.o, inObject, v.list, inner, inArray])
      expect(Object.isFrozen(x)).toBe(true)
    expect(() => {
      inArray.n = 3
    }).toThrow(TypeError)
    expect(v).toEqual({ o: { inObject: { n: 1 } }, list: [[{ n: 2 }, 'x', null], true] })
  })
})

// [input, error message] pairs produced by CPython 3.14 json.loads with the duplicate-key hook.
const PYTHON_ERRORS: readonly (readonly [string, string])[] = [
  ['', 'Expecting value: line 1 column 1 (char 0)'],
  ['  ', 'Expecting value: line 1 column 3 (char 2)'],
  ['{', 'Expecting property name enclosed in double quotes: line 1 column 2 (char 1)'],
  ['{"a"', "Expecting ':' delimiter: line 1 column 5 (char 4)"],
  ['{"a":', 'Expecting value: line 1 column 6 (char 5)'],
  ['{"a":1', "Expecting ',' delimiter: line 1 column 7 (char 6)"],
  ['{"a":1,', 'Expecting property name enclosed in double quotes: line 1 column 8 (char 7)'],
  ['{"a":1,}', 'Illegal trailing comma before end of object: line 1 column 7 (char 6)'],
  ['[1,]', 'Illegal trailing comma before end of array: line 1 column 3 (char 2)'],
  ['[1 2]', "Expecting ',' delimiter: line 1 column 4 (char 3)"],
  ['{"a" 1}', "Expecting ':' delimiter: line 1 column 6 (char 5)"],
  ['{1:2}', 'Expecting property name enclosed in double quotes: line 1 column 2 (char 1)'],
  ['{"a":1}x', 'Extra data: line 1 column 8 (char 7)'],
  ['"abc', 'Unterminated string starting at: line 1 column 1 (char 0)'],
  ['"a\u0001"', 'Invalid control character at: line 1 column 3 (char 2)'],
  ['"\\q"', 'Invalid \\escape: line 1 column 2 (char 1)'],
  ['"\\u12"', 'Invalid \\uXXXX escape: line 1 column 3 (char 2)'],
  ['01', 'Extra data: line 1 column 2 (char 1)'],
  ['-', 'Expecting value: line 1 column 1 (char 0)'],
  ['nul', 'Expecting value: line 1 column 1 (char 0)'],
  ['[', 'Expecting value: line 1 column 2 (char 1)'],
  ['{"a":1 "b":2}', "Expecting ',' delimiter: line 1 column 8 (char 7)"],
  ['\ufeff{}', 'Unexpected UTF-8 BOM (decode using utf-8-sig): line 1 column 1 (char 0)'],
  ['{"a":1}\n\n x', 'Extra data: line 3 column 2 (char 10)'],
  ['{"a":[}', 'Expecting value: line 1 column 7 (char 6)'],
  ['{"a":1, "a":2}', "duplicate key(s) ['a']"],
  ['{"x":{"a":1,"a":2},"b":1,"b":1}', "duplicate key(s) ['a']"],
  ['1.5e', 'Extra data: line 1 column 4 (char 3)'],
  ['\t[\n1,\n2\n,]', 'Illegal trailing comma before end of array: line 4 column 1 (char 8)'],
  ['"\\', 'Unterminated string starting at: line 1 column 1 (char 0)'],
  ['"\u{1F600}" x', 'Extra data: line 1 column 5 (char 4)'],
]

describe('parseJson', () => {
  it.each(PYTHON_ERRORS)('%j fails like Python', (text, message) => {
    expect(() => parseJson(text)).toThrow(new JsonParseError(message))
  })

  it('accepts what Python accepts', () => {
    expect(parseJson('NaN')).toBeNaN()
    expect(parseJson('[-Infinity, Infinity, 1e400]')).toEqual([-Infinity, Infinity, Infinity])
    expect(parseJson('"\\ud83d\\ude00 \\ud800 \\n\\t\\/"')).toBe('\u{1F600} \ud800 \n\t/')
    expect(parseJson(' {"a": [true, false, null, -0.5e1]} ')).toEqual({
      a: [true, false, null, -5],
    })
    expect(parseJson('{"__proto__": 1}')).toEqual(JSON.parse('{"__proto__": 1}'))
  })

  it('marks integral floats per container and key', () => {
    const doc = parseJsonDocument('{"a": 0.0, "b": 0, "c": [1e3, 2, 2.5]}')
    const o = doc.value as JsonObject
    expect(isIntegralFloat(o, 'a')).toBe(true)
    expect(isIntegralFloat(o, 'b')).toBe(false)
    const c = o['c'] as JsonArray
    expect([0, 1, 2].map((i) => isIntegralFloat(c, i))).toEqual([true, false, false])
    expect(parseJsonDocument('1.0').integralFloat).toBe(true)
    expect(writeJson(doc.value)).toBe(
      '{\n  "a": 0.0,\n  "b": 0,\n  "c": [\n    1000.0,\n    2,\n    2.5\n  ]\n}\n',
    )
  })

  it('applies universal newlines like Python text mode', () => {
    expect(universalNewlines('a\r\nb\rc\n')).toBe('a\nb\nc\n')
  })
})

describe('loadJsonText', () => {
  it('reports unreadable, undecodable and malformed files with the path', () => {
    expect(loadJsonText('f.json', { readError: 'No such file or directory' })).toEqual({
      ok: false,
      code: 'load.unreadable',
      where: 'f.json',
      message: 'cannot read file (No such file or directory)',
    })
    expect(loadJsonText('f.json', { decodeError: 'bad' })).toMatchObject({
      message: 'invalid JSON (bad)',
    })
    expect(loadJsonText('f.json', { text: '{' })).toMatchObject({ code: 'load.invalid_json' })
    expect(loadJsonText('f.json', { text: '{"a": 1}' })).toMatchObject({
      ok: true,
      value: { a: 1 },
    })
  })
})

describe('Python repr and str', () => {
  it.each([
    [0, '0.0'],
    [-0, '-0.0'],
    [1.5, '1.5'],
    [25.4, '25.4'],
    [1e16, '1e+16'],
    [1e15, '1000000000000000.0'],
    [1.5e-5, '1.5e-05'],
    [0.0001, '0.0001'],
    [123456.789, '123456.789'],
    [-2.5e-7, '-2.5e-07'],
    [NaN, 'nan'],
    [Infinity, 'inf'],
    [-Infinity, '-inf'],
  ])('floatRepr(%d) is %s', (x, s) => {
    expect(floatRepr(x)).toBe(s)
  })

  it('prints strings, containers and constants like repr()', () => {
    expect(strRepr("it's")).toBe('"it\'s"')
    expect(strRepr('a"b\'c')).toBe("'a\"b\\'c'")
    expect(strRepr('t\tn\nr\r\\ \u0001 \u00a0 \u200b \u{e0001} ş')).toBe(
      "'t\\tn\\nr\\r\\\\ \\x01 \\xa0 \\u200b \\U000e0001 ş'",
    )
    expect(repr({ a: [true, false, null, 1, 'x'], b: {} })).toBe(
      "{'a': [True, False, None, 1, 'x'], 'b': {}}",
    )
    expect(repr(undefined)).toBe('None')
    expect(numberRepr(2, true)).toBe('2.0')
    expect(numberRepr(1e22, false)).toBe('1e+22')
    expect(pyStr('x')).toBe('x')
    expect(pyStr(null)).toBe('None')
    expect(listOfStrings(['a', 'b'])).toBe("['a', 'b']")
  })

  it('follows Python truthiness and string order', () => {
    expect([undefined, null, false, 0, '', [], {}].map(truthy)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ])
    expect([true, 1, 'a', [0], { a: 0 }].map(truthy)).toEqual([true, true, true, true, true])
    expect(compareStr('a', 'a')).toBe(0)
    expect(compareStr('a', 'ab')).toBe(-1)
    expect(compareStr('ab', 'a')).toBe(1)
    expect(compareStr('\u{1F600}', '\uffff')).toBe(1)
    expect(sortedStrings(['b', 'a', 'b'], true)).toEqual(['a', 'b'])
    expect(head('ab\u{1F600}cd', 3)).toBe('ab\u{1F600}')
    expect(head('ab', 5)).toBe('ab')
  })
})

describe('writeJson', () => {
  it('writes like json.dump(ensure_ascii=False, indent=2)', () => {
    expect(
      writeJson({
        s: 'ç"\\\n\u0001\u001f\t\b\f\r',
        e: [],
        o: {},
        n: [NaN, Infinity, -Infinity, 1.5e-7, 3],
      }),
    ).toBe(
      '{\n  "s": "ç\\"\\\\\\n\\u0001\\u001f\\t\\b\\f\\r",\n  "e": [],\n  "o": {},\n  "n": [\n    NaN,\n    Infinity,\n    -Infinity,\n    1.5e-07,\n    3\n  ]\n}\n',
    )
  })
})

describe('copies and accessors', () => {
  it('keep float marks and never change the input', () => {
    const src = parseJson('{"x": 0.0, "y": [1.0], "z": "k"}') as JsonObject
    const copy = deepCopy(src)
    expect(copy).toEqual(src)
    expect(copy).not.toBe(src)
    expect(isIntegralFloat(copy, 'x')).toBe(true)
    expect(isIntegralFloat(copy['y'] as JsonArray, 0)).toBe(true)
    expect(isIntegralFloat(withKeys(src, { z: 'w' }), 'x')).toBe(true)
    expect(
      isIntegralFloat(
        pick(src, (k) => k === 'x'),
        'x',
      ),
    ).toBe(true)
    expect(src['z']).toBe('k')
  })

  it('read missing and mistyped values as Python .get() with defaults', () => {
    const o = { a: 1, b: 'x', c: [1, 'y'], d: { e: 2 } }
    expect([get(o, 'a'), get(o, 'zz'), get('x', 'a')]).toEqual([1, undefined, undefined])
    expect([has(o, 'a'), has(o, 'toString'), has(null, 'a')]).toEqual([true, false, false])
    expect([obj(o['a']), arr(o['a']), str(o['a']), str(o['b'])]).toEqual([{}, [], undefined, 'x'])
    expect(strings(o['c'])).toEqual(['y'])
    expect(keys(o['d'])).toEqual(['e'])
    expect(keys(o['a'])).toEqual([])
    expect(entries(o['a'])).toEqual([])
    expect(isNumber(1)).toBe(true)
  })
})
