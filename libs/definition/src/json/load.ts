/**
 * Loading a JSON file's text the way the Python tools do (`load_json` / `read_json`): universal newlines, duplicate
 * keys rejected, and the same messages: '<path>: invalid JSON (<reason>)', '<path>: cannot read file (<reason>)'.
 * The text itself is read by the caller (src/node/ in Node, anything else in a browser).
 */
import { JsonParseError, parseJsonDocument, universalNewlines } from './parse.ts'
import type { JsonValue } from './value.ts'

export type LoadResult =
  | { readonly ok: true; readonly value: JsonValue; readonly integralFloat: boolean }
  | {
      readonly ok: false
      readonly code: 'load.invalid_json' | 'load.unreadable'
      readonly where: string
      readonly message: string
    }

/** File text, or the reason it could not be read (Python's strerror, e.g. 'No such file or directory'). */
export type FileText =
  | { readonly text: string }
  | { readonly readError: string }
  /** The bytes are not UTF-8 (Python reports this as invalid JSON with the codec's reason). */
  | { readonly decodeError: string }

export function loadJsonText(path: string, file: FileText): LoadResult {
  if ('readError' in file) {
    return {
      ok: false,
      code: 'load.unreadable',
      where: path,
      message: `cannot read file (${file.readError})`,
    }
  }
  if ('decodeError' in file) {
    return {
      ok: false,
      code: 'load.invalid_json',
      where: path,
      message: `invalid JSON (${file.decodeError})`,
    }
  }
  try {
    const doc = parseJsonDocument(universalNewlines(file.text))
    return { ok: true, value: doc.value, integralFloat: doc.integralFloat }
  } catch (e) {
    if (!(e instanceof JsonParseError)) throw e
    return {
      ok: false,
      code: 'load.invalid_json',
      where: path,
      message: `invalid JSON (${e.message})`,
    }
  }
}
