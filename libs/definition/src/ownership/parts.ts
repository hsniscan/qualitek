/**
 * The ownable parts of a project definition or a package (port of tools/parts.py, decision 0002). Works on both
 * shapes: a definition keeps settings/groupings/lists under 'project', a package keeps them at the top level.
 */
import { pyStr } from '../json/py.ts'
import { arr, entries, get, has, isObject, obj } from '../json/value.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'

/** ['views', id] | ['field', rt, field] | ['via', rt, index] | ['record_types', rt] | ['inspection_plans', index] | ... */
export type Part = readonly [string, ...(string | number)[]]

export interface PartEntry {
  readonly part: Part
  readonly sub: JsonValue
}

const MAP_SECTIONS = ['option_lists', 'metrics', 'views', 'imports', 'templates']
const ID_LIST_SECTIONS = ['rules', 'schedules', 'data_sources']
export const PROJECT_SECTIONS = ['settings', 'groupings', 'lists']

/** A part of a record type ('field', 'via'): it carries 'module' only when another module added it. */
export function isInnerPart(part: Part): boolean {
  return part[0] === 'field' || part[0] === 'via'
}

const OWNED_APART = ['fields', 'field_groups', 'archived_fields']

/** A record type without the parts that have their own owner. */
function ownContent(r: JsonValue): JsonObject {
  const kept = entries(r).filter(([k]) => !OWNED_APART.includes(k))
  return Object.fromEntries(
    kept.map(([k, x]) =>
      k === 'party_access'
        ? [k, Object.fromEntries(entries(x).filter(([name]) => name !== 'via'))]
        : [k, x],
    ),
  )
}

/**
 * Every ownable part with its subtree; fields (archived ones too), field groups and party access paths come separately
 * from their record type.
 */
export function iterParts(d: JsonObject): PartEntry[] {
  const out: PartEntry[] = []
  for (const [rt, r] of entries(get(d, 'record_types'))) {
    out.push({ part: ['record_types', rt], sub: ownContent(r) })
    arr(get(get(r, 'party_access'), 'via')).forEach((path, i) =>
      out.push({ part: ['via', rt, i], sub: path }),
    )
    for (const name of ['fields', 'field_groups']) {
      for (const [f, fd] of entries(get(r, name))) out.push({ part: ['field', rt, f], sub: fd })
    }
    for (const [f, archived] of entries(get(r, 'archived_fields')))
      out.push({ part: ['field', rt, f], sub: get(archived, 'field') ?? null })
  }
  for (const sec of MAP_SECTIONS) {
    for (const [k, x] of entries(get(d, sec))) out.push({ part: [sec, k], sub: x })
  }
  for (const [k, x] of entries(get(d, 'workflows'))) {
    if (k === 'inspection_plans')
      arr(x).forEach((ip, i) => out.push({ part: ['inspection_plans', i], sub: ip }))
    else out.push({ part: ['workflows', k], sub: x })
  }
  for (const sec of ID_LIST_SECTIONS) {
    for (const x of arr(get(d, sec))) out.push({ part: [sec, pyStr(get(x, 'id'))], sub: x })
  }
  for (const sec of ['sources', 'layers']) {
    for (const x of arr(get(get(d, 'scene'), sec)))
      out.push({ part: [`scene_${sec}`, pyStr(get(x, 'id'))], sub: x })
  }
  const proj = has(d, 'project') ? obj(get(d, 'project')) : d
  for (const sec of PROJECT_SECTIONS) {
    for (const [k, x] of entries(get(proj, sec))) out.push({ part: [sec, k], sub: x })
  }
  return out
}

/** Location string of a part, in the validator's 'section.id' style. */
export function partWhere(part: Part): string {
  const [kind, a, b] = part
  if (kind === 'field') return `record_types.${String(a)}.fields.${String(b)}`
  if (kind === 'via') return `record_types.${String(a)}.party_access.via[${String(b)}]`
  if (kind === 'inspection_plans') return `workflows.inspection_plans[${String(a)}]`
  if (PROJECT_SECTIONS.includes(kind)) return `project.${kind}.${String(a)}`
  if (kind.startsWith('scene_')) return `scene.${kind.slice(6)}.${String(a)}`
  return `${kind}.${String(a)}`
}

export function partKey(part: Part): string {
  return JSON.stringify(part)
}

export function moduleOfSub(sub: JsonValue): JsonValue | undefined {
  return isObject(sub) ? get(sub, 'module') : undefined
}
