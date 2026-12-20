/**
 * Output identical to the Python tools' `json.dump(data, fh, ensure_ascii=False, indent=2)` followed by a newline,
 * so composed definitions are byte-identical across the two implementations.
 */
import { isIntegralFloat } from './float-marks.ts'
import { floatRepr, numberRepr } from './py.ts'
import { isArray } from './value.ts'
import type { JsonValue } from './value.ts'

const ESCAPE: Readonly<Record<string, string>> = {
  '\\': '\\\\',
  '"': '\\"',
  '\b': '\\b',
  '\f': '\\f',
  '\n': '\\n',
  '\r': '\\r',
  '\t': '\\t',
}

function encodeString(s: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is escaped here
  const body = s.replace(/[\\"\u0000-\u001f]/g, (ch) => {
    return ESCAPE[ch] ?? `\\u${(ch.codePointAt(0) ?? 0).toString(16).padStart(4, '0')}`
  })
  return `"${body}"`
}

function encodeNumber(x: number, asFloat: boolean): string {
  if (Number.isNaN(x)) return 'NaN'
  if (!Number.isFinite(x)) return x > 0 ? 'Infinity' : '-Infinity'
  return asFloat || !Number.isInteger(x) ? floatRepr(x) : numberRepr(x, false)
}

function encode(v: JsonValue, level: number, asFloat: boolean): string {
  if (v === null) return 'null'
  if (v === true) return 'true'
  if (v === false) return 'false'
  if (typeof v === 'number') return encodeNumber(v, asFloat)
  if (typeof v === 'string') return encodeString(v)
  const pad = '  '.repeat(level + 1)
  const close = '  '.repeat(level)
  if (isArray(v)) {
    if (v.length === 0) return '[]'
    const items = v.map((x, i) => pad + encode(x, level + 1, isIntegralFloat(v, i)))
    return `[\n${items.join(',\n')}\n${close}]`
  }
  const entries = Object.entries(v)
  if (entries.length === 0) return '{}'
  const items = entries.map(
    ([k, x]) => `${pad}${encodeString(k)}: ${encode(x, level + 1, isIntegralFloat(v, k))}`,
  )
  return `{\n${items.join(',\n')}\n${close}}`
}

/** Python `json.dump(v, fh, ensure_ascii=False, indent=2); fh.write("\n")`. */
export function writeJson(v: JsonValue): string {
  return `${encode(v, 0, false)}\n`
}
