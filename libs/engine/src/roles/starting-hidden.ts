/**
 * Fields a role made from nothing does not see at first (decision 0014 §5): those hidden in a role that otherwise sees
 * every record, such as a document of a person. What only a narrow role does not see is not one of them: the fields kept
 * from another company would make every new role blind. A field that was added in the project is always one: no role may be
 * left from which it is hidden, and nobody would be told that it was (decision 0031 §4).
 */
import { accessModel } from '@qualitek/definition'
import type { AccessField, AccessModel, JsonObject, JsonValue } from '@qualitek/definition'
import { entries, get } from '@qualitek/definition/json'
import { defOf } from '../access/column-names.ts'
import type { FieldsByType } from './change.ts'

type Hidden = (type: string, path: string) => boolean

function hiddenPaths(field: AccessField, hidden: (path: string) => boolean): string[] {
  if (hidden(field.path)) return [field.path]
  return [...field.inner.values()].map(({ path }) => path).filter(hidden)
}

/** `paths` without those opened: a container opened in part stays hidden in the others. */
function without(field: AccessField, paths: readonly string[], open: readonly string[]): string[] {
  if (open.includes(field.path)) return []
  const inner = [...field.inner.values()].map(({ path }) => path)
  const some = inner.some((path) => open.includes(path))
  const all = some && paths.includes(field.path) ? inner : paths
  return all.filter((path) => !open.includes(path))
}

function lookedAt(definition: JsonObject): readonly JsonValue[] {
  return entries(get(definition, 'roles'))
    .map(([, role]) => role)
    .filter((role) => get(role, 'party_scope') === 'all')
}

/**
 * Of every record type, whether the new role reads it or not: it may read it later. Where `grants` say which fields are
 * seen, that is the answer.
 */
export function startingHidden(
  definition: JsonObject,
  open: FieldsByType = {},
  shown: FieldsByType = {},
): FieldsByType {
  const model: AccessModel = accessModel(definition)
  const roles = lookedAt(definition)
  const isCustom: Hidden = (type, path) => get(defOf(definition, { type, path }), 'custom') === true
  const hidden: Hidden = (type, path) =>
    isCustom(type, path) || roles.some((role) => model.hides(role, type, path))
  const lists = [...model.recordTypes].flatMap(([type, { fields }]) => {
    if (Object.hasOwn(shown, type)) return []
    const opened = Object.hasOwn(open, type) ? (open[type] ?? []) : []
    const paths = [...fields.values()].flatMap((field) =>
      without(
        field,
        hiddenPaths(field, (path) => hidden(type, path)),
        opened,
      ),
    )
    return paths.length > 0 ? [[type, [...new Set(paths)].sort()] as const] : []
  })
  return Object.fromEntries(lists)
}
