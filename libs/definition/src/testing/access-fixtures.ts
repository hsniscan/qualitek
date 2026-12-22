/**
 * Fixtures of the party access and role field rules (decision 0014, part 4-1a), shared with tools/access_tests.py:
 * made-up packages, their break cases, and the rules written into a copy of the real packages. Pure; callers read the
 * JSON files under tools/fixtures/.
 */
import { composeProject } from '../compose/compose.ts'
import type { PackageSource } from '../compose/package-load.ts'
import type { JsonObject } from '../json/value.ts'
import type { Expect, Obj } from './break-case-helpers.ts'

/** A key, an index, or an object that picks the first list item with these values. */
type Segment = string | number | Obj

export interface FixtureOp {
  readonly at: readonly Segment[]
  readonly set?: unknown
  readonly append?: unknown
  readonly remove?: boolean
}

export interface AccessCase {
  readonly id: string
  readonly description: string
  readonly ops: readonly FixtureOp[]
  readonly role_scopes?: boolean
  /** Null: must pass. */
  readonly expect: Expect | null
}

export interface AccessPackageCase extends AccessCase {
  readonly package: string
  readonly file: string
}

/** A case of the dependency map; fields are named 'record_type path'. */
export interface AccessMapCase {
  readonly id: string
  readonly description: string
  readonly ops: readonly FixtureOp[]
  /** What each field depends on; null: the map has no such field. */
  readonly deps: Readonly<Record<string, readonly string[] | null>>
  readonly unresolved: readonly string[]
  /** The map holds no field besides those of `deps`. */
  readonly complete?: boolean
}

export interface AccessCases {
  readonly definition: readonly AccessCase[]
  readonly package: readonly AccessPackageCase[]
  readonly map: readonly AccessMapCase[]
}

/** Package id -> file name -> content. */
export type PackageFiles = Readonly<Record<string, Readonly<Record<string, unknown>>>>

type Slots = Record<string | number, unknown>

function child(node: unknown, seg: Segment): unknown {
  if (typeof seg !== 'object') return (node as Slots)[seg]
  const found = (node as Obj[]).find((x) => Object.entries(seg).every(([k, v]) => x[k] === v))
  if (found === undefined) throw new Error(`fixture: no item ${JSON.stringify(seg)}`)
  return found
}

function applyOp(data: unknown, op: FixtureOp): void {
  const last = op.at.at(-1) as string | number
  let node = data
  for (const seg of op.at.slice(0, -1)) {
    if (typeof seg === 'string' && !Object.hasOwn(node as object, seg)) (node as Slots)[seg] = {}
    node = child(node, seg)
  }
  const slots = node as Slots
  if ('append' in op) slots[last] = [...((slots[last] as unknown[] | undefined) ?? []), op.append]
  else if (op.remove !== true) slots[last] = structuredClone(op.set)
  else if (Array.isArray(node)) node.splice(Number(last), 1)
  else Reflect.deleteProperty(slots, last)
}

/** A copy of `data` with the ops applied. */
export function edited(data: unknown, ops: readonly FixtureOp[]): unknown {
  const out = structuredClone(data)
  for (const op of ops) applyOp(out, op)
  return out
}

/** `packages` with the ops applied to one file. */
export function editedFile(
  packages: PackageFiles,
  file: string,
  ops: readonly FixtureOp[],
): PackageFiles {
  const [pid = '', name = ''] = file.split('/')
  return { ...packages, [pid]: { ...packages[pid], [name]: edited(packages[pid]?.[name], ops) } }
}

export function composeFixture(packages: PackageFiles, ids: readonly string[]): JsonObject {
  const sources = ids.map((id): PackageSource => ({
    id,
    folder: id,
    files: Object.entries(packages[id] ?? {}).map(([name, content]) => ({
      name,
      path: `${id}/${name}`,
      content: { text: JSON.stringify(content) },
    })),
  }))
  return composeProject(
    { project: { name: 'Access', languages: ['tr', 'en'], parties: [] }, packages: [...ids] },
    sources,
  )
}
