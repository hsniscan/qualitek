/** From "these fields are hidden" to every path that is: parts of a container, and what is worked out (§5). */
import type { AccessField, AccessModel } from '@qualitek/definition'

/** Every path of a record type a role's list can name. */
export function pathsOf(fields: ReadonlyMap<string, AccessField>): ReadonlySet<string> {
  return new Set([...fields.values()].flatMap((f) => [f.path, ...innerPaths(f)]))
}

export function innerPaths(field: AccessField): string[] {
  return [...field.inner.values()].map((part) => part.path)
}

/**
 * The paths of `type` that stay visible when `isHidden` hides fields. A field worked out from a hidden one is hidden;
 * so is one whose dependencies could not be followed, when `hidesAny`. Who submitted or approved a step, when, and who
 * holds the record now tell the state of the workflow, so they go with the state field. A part goes with its container,
 * and a group with its last part.
 */
export function visiblePaths(
  model: AccessModel,
  type: string,
  isHidden: (type: string, path: string) => boolean,
  hidesAny: boolean,
): ReadonlySet<string> {
  const dependencies = model.dependencies[type] ?? {}
  const gone = (t: string, path: string): boolean => {
    const state = model.recordTypes.get(t)?.fields.get(path)?.stateField
    return isHidden(t, path) || (state !== undefined && isHidden(t, state))
  }
  const hidden = (path: string): boolean => {
    if (gone(type, path)) return true
    const from = Object.hasOwn(dependencies, path) ? dependencies[path] : undefined
    if (from === undefined) return false
    return (from.unresolved && hidesAny) || from.fields.some(([t, p]) => gone(t, p))
  }
  const visible = new Set<string>()
  for (const field of model.recordTypes.get(type)?.fields.values() ?? []) {
    if (hidden(field.path)) continue
    const inner = innerPaths(field).filter((path) => !hidden(path))
    if (field.kind === 'group' && inner.length === 0) continue
    for (const path of [field.path, ...inner]) visible.add(path)
  }
  return visible
}
