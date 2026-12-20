/**
 * Python value semantics the reference tools rely on: truthiness, str() and repr() of JSON values, number repr,
 * code-point string order. Messages must equal the Python ones, so formatting follows CPython exactly.
 */
import { isIntegralFloat } from './float-marks.ts'
import { isArray, isObject } from './value.ts'
import type { JsonArray, JsonObject, Maybe } from './value.ts'

/** Python truthiness of a JSON value (missing counts as None). */
export function truthy(v: Maybe): boolean {
  if (v === undefined || v === null || v === false || v === 0 || v === '') return false
  if (isArray(v)) return v.length > 0
  if (isObject(v)) return Object.keys(v).length > 0
  return true
}

/** CPython repr() of a float. */
export function floatRepr(x: number): string {
  if (Number.isNaN(x)) return 'nan'
  if (!Number.isFinite(x)) return x > 0 ? 'inf' : '-inf'
  if (x === 0) return Object.is(x, -0) ? '-0.0' : '0.0'
  const [mantissa = '', expText = '0'] = x.toExponential().split('e')
  const exp = Number(expText)
  const negative = mantissa.startsWith('-')
  const digits = mantissa.replace('-', '').replace('.', '')
  const sign = negative ? '-' : ''
  if (exp < -4 || exp >= 16) {
    const frac = digits.slice(1)
    const e = `${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`
    return `${sign}${digits[0] ?? '0'}${frac ? `.${frac}` : ''}e${e}`
  }
  if (exp < 0) return `${sign}0.${'0'.repeat(-exp - 1)}${digits}`
  const intPart = digits.slice(0, exp + 1).padEnd(exp + 1, '0')
  const fracPart = digits.slice(exp + 1)
  return `${sign}${intPart}.${fracPart || '0'}`
}

/** repr() of a number: int when integral and not written as a float, else float repr. */
export function numberRepr(x: number, asFloat: boolean): string {
  if (!asFloat && Number.isInteger(x) && Math.abs(x) < 1e21) return String(x)
  return floatRepr(x)
}

const NON_PRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u

/** CPython repr() of a str. */
export function strRepr(s: string): string {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'"
  let out = quote
  for (const ch of s) {
    out += escapeChar(ch, quote)
  }
  return out + quote
}

function escapeChar(ch: string, quote: string): string {
  if (ch === quote || ch === '\\') return `\\${ch}`
  if (ch === '\t') return '\\t'
  if (ch === '\n') return '\\n'
  if (ch === '\r') return '\\r'
  if (ch === ' ' || !NON_PRINTABLE.test(ch)) return ch
  const code = ch.codePointAt(0) ?? 0
  if (code < 0x100) return `\\x${code.toString(16).padStart(2, '0')}`
  if (code < 0x10000) return `\\u${code.toString(16).padStart(4, '0')}`
  return `\\U${code.toString(16).padStart(8, '0')}`
}

/** CPython repr() of a JSON value; `asFloat` marks a top-level integral float. */
export function repr(v: Maybe, asFloat = false): string {
  if (v === undefined || v === null) return 'None'
  if (v === true) return 'True'
  if (v === false) return 'False'
  if (typeof v === 'number') return numberRepr(v, asFloat)
  if (typeof v === 'string') return strRepr(v)
  if (isArray(v)) return listRepr(v)
  return dictRepr(v)
}

function listRepr(a: JsonArray): string {
  return `[${a.map((x, i) => repr(x, isIntegralFloat(a, i))).join(', ')}]`
}

function dictRepr(o: JsonObject): string {
  const parts = Object.entries(o).map(
    ([k, x]) => `${strRepr(k)}: ${repr(x, isIntegralFloat(o, k))}`,
  )
  return `{${parts.join(', ')}}`
}

/** repr() of a list of strings, e.g. `['a', 'b']`. */
export function listOfStrings(items: readonly string[]): string {
  return `[${items.map(strRepr).join(', ')}]`
}

/** Python str() of a value inside an f-string: strings as is, everything else as repr. */
export function pyStr(v: Maybe): string {
  return typeof v === 'string' ? v : repr(v)
}

/** Python string order (by code point). */
export function compareStr(a: string, b: string): number {
  if (a === b) return 0
  const ai = a[Symbol.iterator]()
  const bi = b[Symbol.iterator]()
  for (;;) {
    const x = ai.next()
    const y = bi.next()
    if (x.done === true) return y.done === true ? 0 : -1
    if (y.done === true) return 1
    const cx = x.value.codePointAt(0) ?? 0
    const cy = y.value.codePointAt(0) ?? 0
    if (cx !== cy) return cx < cy ? -1 : 1
  }
}

/** sorted() of strings, deduplicated when `unique` (Python `sorted(set(xs))`). */
export function sortedStrings(xs: Iterable<string>, unique = false): string[] {
  const list = unique ? [...new Set(xs)] : [...xs]
  return list.sort(compareStr)
}

/** Python slicing by code points: s[:n]. */
export function head(s: string, n: number): string {
  let count = 0
  let end = 0
  for (const ch of s) {
    if (count === n) return s.slice(0, end)
    count += 1
    end += ch.length
  }
  return s
}
