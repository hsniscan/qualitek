/** Types and path helpers of the break-case fixtures (test code only; copies are changed in place). */
/** A mutable JSON object of a copy (test fixtures only). */
export type Obj = Record<string, unknown>

export interface Expect {
  readonly code: string
  readonly where: string
  /** Fragment of the rendered line, as asserted by tools/break_tests.py. */
  readonly needle: string
}

export interface DefinitionCase {
  readonly id: string
  readonly description: string
  readonly apply: (d: Obj) => void
  /** Undefined for a positive case (must pass). */
  readonly expect?: Expect
  readonly roleMembers?: Readonly<Record<string, number>>
}

export interface RawCase {
  readonly id: string
  /** File text; undefined: the file does not exist. */
  readonly text?: string
  readonly expect: Expect
}

export interface PackageCase {
  readonly id: string
  readonly description: string
  /** Package folder validated with --package. */
  readonly pid: string
  /** File to change, relative to the packages folder, and the change to its text. */
  readonly file: string
  readonly change: (text: string) => string
  readonly expect: Expect
}

// ----------------------------------------------------------------------------- path helpers (fixtures only)
export function step(cur: unknown, key: string): unknown {
  if (Array.isArray(cur) && /^\d+$/.test(key)) return cur[Number(key)]
  if (typeof cur === 'object' && cur !== null && Object.hasOwn(cur, key)) return (cur as Obj)[key]
  throw new Error(`fixture path: no '${key}'`)
}

export function at(root: Obj, path: string): Obj {
  const v = path.split('.').reduce<unknown>(step, root)
  if (typeof v !== 'object' || v === null || Array.isArray(v))
    throw new Error(`fixture path: '${path}' is not an object`)
  return v as Obj
}

export function list(root: Obj, path: string): unknown[] {
  const v = path.split('.').reduce<unknown>(step, root)
  if (!Array.isArray(v)) throw new Error(`fixture path: '${path}' is not a list`)
  return v
}

export function rule(d: Obj, id: string): Obj {
  const r = list(d, 'rules').find((x) => (x as Obj)['id'] === id)
  if (r === undefined) throw new Error(`fixture: no rule '${id}'`)
  return r as Obj
}

export function ndtColumn(d: Obj): Obj {
  return list(d, 'views.weld_log_grid.columns').find((c) => typeof c === 'object') as Obj
}

export function clone<T>(v: T): T {
  return structuredClone(v)
}

export const LABEL = { tr: 'x', en: 'x' }

export function savedFilter(d: Obj, where: Obj): void {
  list(d, 'views.weld_log_grid.saved_filters').push({ label: LABEL, where })
}

export const e = (code: string, where: string, needle: string): Expect => ({ code, where, needle })
