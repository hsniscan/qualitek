/** Paths of a view or a condition in the compiled record types: 'weld_no' of the type itself, 'k1.result', 'iso.revision'. */
import { LIMITS } from './limits.ts'
import type { CompiledRecords, PartFields, RecordField, RecordModel } from './types.ts'

export interface FoundField {
  readonly field: RecordField
  /** Item of the group the field is asked of; null outside a group. */
  readonly item: string | null
  /** The place asked in a link to many, from 0; null: all of them. */
  readonly index: number | null
}

const SEGMENT = /^([a-z][a-z0-9_]*)(?:\[(\d{1,4})\])?$/u

function partsOf(model: RecordModel, item: string, part: string): PartFields | undefined {
  for (const field of model.fields.values()) {
    const parts = field.type === 'group' ? field.items.get(item)?.fields : undefined
    if (parts?.has(part) === true) return parts
  }
  return undefined
}

/** The field at the start of a path and how many segments name it. */
function first(
  model: RecordModel,
  [head = '', part = '']: readonly string[],
): readonly [FoundField, number] | null {
  const [, name = '', place] = SEGMENT.exec(head) ?? []
  const index = place === undefined ? null : Number(place)
  const own = model.fields.get(name)
  if (own !== undefined) {
    const many = own.type === 'link' && own.many
    if (index !== null && (!many || (own.max !== null && index >= own.max))) return null
    return [{ field: own, item: null, index }, 1]
  }
  const field = index === null ? partsOf(model, name, part)?.get(part) : undefined
  return field === undefined ? null : [{ field, item: name, index: null }, 2]
}

/** The field a path of one record names, without following a link; null: none, or it goes through a link. */
export function ownField(model: RecordModel, path: string): FoundField | null {
  const segments = path.split('.')
  const found = first(model, segments)
  return found?.[1] === segments.length ? found[0] : null
}

/** The field at the end of a path, links followed forwards; `linked`: it stands on another record. */
export function fieldAtPath(
  { types }: CompiledRecords,
  type: string,
  path: string,
): (FoundField & { readonly linked: boolean }) | null {
  if (path.length > LIMITS.path) return null
  let segments = path.split('.')
  let model = types.get(type)
  for (let linked = false; model !== undefined; linked = true) {
    const [found, used] = first(model, segments) ?? []
    if (found === undefined || used === undefined) return null
    segments = segments.slice(used)
    if (segments.length === 0) return { ...found, linked }
    model = found.field.type === 'link' ? types.get(found.field.to) : undefined
  }
  return null
}
