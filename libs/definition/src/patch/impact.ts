/**
 * Impact summary of an applied patch (İş 1 scope, no record counts): the touched top-level parts, each with the op
 * paths that touched it, and whether the part was added, changed or removed (comparing before and after). A part
 * that ends as it started (added then removed, replaced by an equal value) is left out.
 *
 * A section is a collection when the definition schema keys it by id (an object with `propertyNames`) or lists it
 * (an array of id objects); its parts are its entries. Any other section (a singleton) is one part with id ''.
 *
 * In a listed section an op can change an element's id (`replace /rules/a/id`, or replacing element `a` by one
 * with another id), so the touched ids alone miss the new id. There the ids present before and after are compared
 * too: an id that appears or disappears without an op naming it is reported with the paths of the section's
 * element ops whose own id appeared or disappeared (the ops that renamed it).
 */
import { definitionSchema } from '../generated/schemas.ts'
import { compareStr, sortedStrings } from '../json/py.ts'
import { get, has, isArray } from '../json/value.ts'
import type { JsonValue } from '../json/value.ts'
import { jsonEqual } from '../schema/json-schema.ts'
import { idOf } from './arrays.ts'
import { parsePath } from './pointer.ts'
import type { PatchChange, PatchImpact, PatchImpactPart, PatchOp } from './types.ts'

const SECTIONS = get(definitionSchema, 'properties')

function isCollection(section: string): boolean {
  const s = get(SECTIONS, section)
  return has(s, 'propertyNames') || get(s, 'type') === 'array'
}

interface Group {
  readonly part: string
  readonly id: string
  readonly paths: string[]
}

interface Touch {
  readonly part: string
  readonly id: string
  readonly path: string
}

function touchOf(op: PatchOp): Touch | undefined {
  const parsed = parsePath(op.path)
  if (!parsed.ok) return undefined
  const [part, second] = parsed.segments
  if (part === undefined) return undefined
  if (second === undefined || !isCollection(part)) return { part, id: '', path: op.path }
  const id = second === '-' ? (idOf(op.value) ?? '') : second
  return { part, id, path: op.path }
}

function lookup(d: JsonValue, part: string, id: string): JsonValue | undefined {
  const section = get(d, part)
  if (id === '') return section
  if (isArray(section)) return section.find((x) => idOf(x) === id)
  return get(section, id)
}

function changeOf(
  before: JsonValue | undefined,
  after: JsonValue | undefined,
): PatchChange | undefined {
  if (before === undefined) return after === undefined ? undefined : 'added'
  if (after === undefined) return 'removed'
  return jsonEqual(before, after) ? undefined : 'changed'
}

function group(ops: readonly PatchOp[]): Map<string, Group> {
  const groups = new Map<string, Group>()
  for (const t of ops.map(touchOf)) {
    if (t === undefined) continue
    const key = JSON.stringify([t.part, t.id])
    const g = groups.get(key) ?? { part: t.part, id: t.id, paths: [] }
    groups.set(key, { ...g, paths: [...g.paths, t.path] })
  }
  return groups
}

function elementIds(d: JsonValue, part: string): Set<string> {
  const section = get(d, part)
  return new Set(isArray(section) ? section.flatMap((x) => idOf(x) ?? []) : [])
}

/** Groups for ids of listed sections that appeared or disappeared without an op naming them. */
function renamedGroups(groups: readonly Group[], before: JsonValue, after: JsonValue): Group[] {
  const sections = new Set(groups.filter((g) => g.id !== '').map((g) => g.part))
  return [...sections].flatMap((part) => {
    if (!isArray(get(before, part)) && !isArray(get(after, part))) return []
    const was = elementIds(before, part)
    const now = elementIds(after, part)
    const moved = (id: string): boolean => was.has(id) !== now.has(id)
    const named = groups.filter((g) => g.part === part && g.id !== '')
    const paths = named.filter((g) => moved(g.id)).flatMap((g) => g.paths)
    const seen = new Set(named.map((g) => g.id))
    const extra = [...new Set([...was, ...now])].filter((id) => moved(id) && !seen.has(id))
    return paths.length === 0 ? [] : extra.map((id) => ({ part, id, paths }))
  })
}

export function summarizeImpact(
  before: JsonValue,
  after: JsonValue,
  ops: readonly PatchOp[],
  approvalRemoved: readonly string[] = [],
): PatchImpact {
  const groups = [...group(ops).values()]
  const parts: PatchImpactPart[] = [...groups, ...renamedGroups(groups, before, after)].flatMap(
    (g) => {
      const change = changeOf(lookup(before, g.part, g.id), lookup(after, g.part, g.id))
      return change === undefined
        ? []
        : [{ part: g.part, id: g.id, change, paths: sortedStrings(g.paths, true) }]
    },
  )
  parts.sort((a, b) => compareStr(a.part, b.part) || compareStr(a.id, b.id))
  const count = (c: PatchChange): number => parts.filter((p) => p.change === c).length
  return {
    parts,
    counts: { added: count('added'), changed: count('changed'), removed: count('removed') },
    approvalRemoved: [...approvalRemoved],
  }
}
