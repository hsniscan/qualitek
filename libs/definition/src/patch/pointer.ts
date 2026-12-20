/** Patch paths: `/`-separated segments with the JSON Pointer escapes `~0` (= `~`) and `~1` (= `/`). */

export type ParsedPath =
  | { readonly ok: true; readonly segments: readonly string[] }
  | { readonly ok: false; readonly message: string }

const BAD_ESCAPE = /~(?![01])/

export function parsePath(path: string): ParsedPath {
  if (!path.startsWith('/')) return { ok: false, message: "path must start with '/'" }
  const raw = path.slice(1).split('/')
  if (raw.some((s) => BAD_ESCAPE.test(s))) {
    return { ok: false, message: "'~' in a path must be followed by 0 or 1 (~0 = '~', ~1 = '/')" }
  }
  return { ok: true, segments: raw.map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~')) }
}

export function encodeSegment(s: string): string {
  return s.replaceAll('~', '~0').replaceAll('/', '~1')
}

/** The path of the first `n` segments, or '(root)' for none. */
export function pathText(segments: readonly string[], n: number): string {
  if (n === 0) return '(root)'
  return `/${segments.slice(0, n).map(encodeSegment).join('/')}`
}
