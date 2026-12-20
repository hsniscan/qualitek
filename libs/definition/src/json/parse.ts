/**
 * JSON reader with the behaviour of the Python tools' `json.load(fh, object_pairs_hook=reject_duplicate_keys)`:
 * the same accepted input (NaN, Infinity), the same error messages and positions (code points, 1-based line and
 * column), duplicate keys rejected per object as soon as the object closes. Integral floats are marked
 * (see float-marks.ts). Text is expected with universal newlines already applied (see `universalNewlines`).
 */
import { listOfStrings, sortedStrings } from './py.ts'
import { markFloats } from './float-marks.ts'
import type { JsonObject, JsonValue } from './value.ts'

export class JsonParseError extends Error {
  override readonly name = 'JsonParseError'
}

const WS = new Set([' ', '\t', '\n', '\r'])
const NUMBER = /-?(?:0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?/y
const ESCAPES: Readonly<Record<string, string>> = {
  '"': '"',
  '\\': '\\',
  '/': '/',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
}

/** Python text-mode reading: '\r\n' and lone '\r' become '\n'. */
export function universalNewlines(text: string): string {
  return text.replace(/\r\n?/g, '\n')
}

class StopIteration extends Error {
  readonly at: number
  constructor(at: number) {
    super('no value')
    this.at = at
  }
}

interface Parsed {
  readonly value: JsonValue
  readonly end: number
  readonly integralFloat: boolean
}

function codePoints(s: string, end: number): number {
  let n = 0
  for (let i = 0; i < end; i += 1) {
    const c = s.charCodeAt(i)
    if (c < 0xd800 || c > 0xdbff || i + 1 >= end) n += 1
  }
  return n
}

function fail(doc: string, msg: string, pos: number): never {
  const before = doc.slice(0, pos)
  const lineno = before.split('\n').length
  const colno =
    codePoints(before, before.length) - codePoints(before, before.lastIndexOf('\n') + 1) + 1
  throw new JsonParseError(
    `${msg}: line ${String(lineno)} column ${String(colno)} (char ${String(codePoints(doc, pos))})`,
  )
}

function skipWs(s: string, i: number): number {
  let j = i
  while (j < s.length && WS.has(s.charAt(j))) j += 1
  return j
}

function parseString(s: string, start: number): { value: string; end: number } {
  let out = ''
  let i = start
  for (;;) {
    if (i >= s.length) fail(s, 'Unterminated string starting at', start - 1)
    const ch = s.charAt(i)
    if (ch === '"') return { value: out, end: i + 1 }
    if (ch === '\\') {
      const r = parseEscape(s, i, start - 1)
      out += r.text
      i = r.end
      continue
    }
    if (ch < ' ') fail(s, 'Invalid control character at', i)
    out += ch
    i += 1
  }
}

function parseEscape(s: string, i: number, quote: number): { text: string; end: number } {
  if (i + 1 >= s.length) fail(s, 'Unterminated string starting at', quote)
  const e = s.charAt(i + 1)
  if (e !== 'u') {
    const text = ESCAPES[e]
    if (text === undefined) fail(s, 'Invalid \\escape', i)
    return { text, end: i + 2 }
  }
  const hi = hex4(s, i + 1)
  if (hi >= 0xd800 && hi <= 0xdbff && s.slice(i + 6, i + 8) === '\\u') {
    const lo = hex4(s, i + 7)
    if (lo >= 0xdc00 && lo <= 0xdfff) {
      return { text: String.fromCharCode(hi, lo), end: i + 12 }
    }
  }
  return { text: String.fromCharCode(hi), end: i + 6 }
}

function hex4(s: string, uPos: number): number {
  const esc = s.slice(uPos + 1, uPos + 5)
  if (!/^[0-9a-fA-F]{4}$/.test(esc)) fail(s, 'Invalid \\uXXXX escape', uPos)
  return parseInt(esc, 16)
}

function scanOnce(s: string, i: number): Parsed {
  if (i >= s.length) throw new StopIteration(i)
  const ch = s.charAt(i)
  if (ch === '"') {
    const r = parseString(s, i + 1)
    return { value: r.value, end: r.end, integralFloat: false }
  }
  if (ch === '{') return parseObject(s, i + 1)
  if (ch === '[') return parseArray(s, i + 1)
  const literal = parseLiteral(s, i)
  if (literal) return literal
  NUMBER.lastIndex = i
  const m = NUMBER.exec(s)
  if (m) {
    const isFloat = m[1] !== undefined || m[2] !== undefined
    const value = Number(m[0])
    return { value, end: i + m[0].length, integralFloat: isFloat && Number.isInteger(value) }
  }
  throw new StopIteration(i)
}

const LITERALS: readonly (readonly [string, JsonValue])[] = [
  ['null', null],
  ['true', true],
  ['false', false],
  ['NaN', NaN],
  ['Infinity', Infinity],
  ['-Infinity', -Infinity],
]

function parseLiteral(s: string, i: number): Parsed | undefined {
  for (const [word, value] of LITERALS) {
    if (s.startsWith(word, i)) {
      return { value, end: i + word.length, integralFloat: typeof value === 'number' }
    }
  }
  return undefined
}

function value(s: string, i: number): Parsed {
  try {
    return scanOnce(s, i)
  } catch (e) {
    if (e instanceof StopIteration) fail(s, 'Expecting value', e.at)
    throw e
  }
}

function rejectDuplicates(pairs: readonly (readonly [string, JsonValue])[]): void {
  const seen = new Set<string>()
  const dup = new Set<string>()
  for (const [k] of pairs) {
    if (seen.has(k)) dup.add(k)
    seen.add(k)
  }
  if (dup.size > 0)
    throw new JsonParseError(`duplicate key(s) ${listOfStrings(sortedStrings(dup))}`)
}

function parseObject(s: string, start: number): Parsed {
  const pairs: [string, JsonValue][] = []
  const floats = new Set<string>()
  let i = skipWs(s, start)
  if (s.charAt(i) !== '"') {
    if (s.charAt(i) === '}') return finishObject(pairs, floats, i + 1)
    fail(s, 'Expecting property name enclosed in double quotes', i)
  }
  for (;;) {
    const key = parseString(s, i + 1)
    i = skipWs(s, key.end)
    if (s.charAt(i) !== ':') fail(s, "Expecting ':' delimiter", i)
    const v = value(s, skipWs(s, i + 1))
    pairs.push([key.value, v.value])
    if (v.integralFloat) floats.add(key.value)
    i = skipWs(s, v.end)
    const next = s.charAt(i)
    if (next === '}') return finishObject(pairs, floats, i + 1)
    if (next !== ',') fail(s, "Expecting ',' delimiter", i)
    const comma = i
    i = skipWs(s, i + 1)
    if (s.charAt(i) !== '"') {
      if (s.charAt(i) === '}') fail(s, 'Illegal trailing comma before end of object', comma)
      fail(s, 'Expecting property name enclosed in double quotes', i)
    }
  }
}

function finishObject(pairs: [string, JsonValue][], floats: Set<string>, end: number): Parsed {
  rejectDuplicates(pairs)
  const out: JsonObject = Object.fromEntries(pairs)
  markFloats(out, floats)
  return { value: out, end, integralFloat: false }
}

function parseArray(s: string, start: number): Parsed {
  const items: JsonValue[] = []
  const floats = new Set<string>()
  let i = skipWs(s, start)
  if (s.charAt(i) === ']') return { value: items, end: i + 1, integralFloat: false }
  for (;;) {
    const v = value(s, i)
    if (v.integralFloat) floats.add(String(items.length))
    items.push(v.value)
    i = skipWs(s, v.end)
    const next = s.charAt(i)
    if (next === ']') {
      markFloats(items, floats)
      return { value: items, end: i + 1, integralFloat: false }
    }
    if (next !== ',') fail(s, "Expecting ',' delimiter", i)
    const comma = i
    i = skipWs(s, i + 1)
    if (s.charAt(i) === ']') fail(s, 'Illegal trailing comma before end of array', comma)
  }
}

/** A parsed document and whether its top-level value is an integral float. */
export interface ParsedDocument {
  readonly value: JsonValue
  readonly integralFloat: boolean
}

/** Parse JSON text like Python's json.loads with duplicate-key rejection; throws JsonParseError. */
export function parseJsonDocument(text: string): ParsedDocument {
  if (text.startsWith('\ufeff')) fail(text, 'Unexpected UTF-8 BOM (decode using utf-8-sig)', 0)
  const r = value(text, skipWs(text, 0))
  const end = skipWs(text, r.end)
  if (end !== text.length) fail(text, 'Extra data', end)
  return { value: r.value, integralFloat: r.integralFloat }
}

export function parseJson(text: string): JsonValue {
  return parseJsonDocument(text).value
}
