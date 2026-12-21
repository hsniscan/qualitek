import type { FieldError } from '../api/contract.ts'
import type { CatalogPackage } from '../api/install-client.ts'

// Which packages are selected together (decision 0012, section 9). Everything follows from the
// catalogue's `requires`; no package is known by name here (rule 1).

/** Everything the package needs, directly or through another package; without itself. */
export function requiredBy(catalog: readonly CatalogPackage[], id: string): ReadonlySet<string> {
  const byId = new Map(catalog.map((item) => [item.id, item]))
  const found = new Set<string>()
  const open = [id]
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    for (const required of byId.get(next)?.requires ?? []) {
      if (required === id || found.has(required) || !byId.has(required)) continue
      found.add(required)
      open.push(required)
    }
  }
  return found
}

/** The selected packages that need this one: while there are any, it cannot be unselected. */
export const lockedBy = (
  catalog: readonly CatalogPackage[],
  selected: ReadonlySet<string>,
  id: string,
): readonly CatalogPackage[] =>
  catalog.filter((item) => selected.has(item.id) && requiredBy(catalog, item.id).has(id))

/** The selection after a click on one package; the same selection when another one holds it. */
export function toggle(
  catalog: readonly CatalogPackage[],
  selected: ReadonlySet<string>,
  id: string,
): ReadonlySet<string> {
  if (!selected.has(id)) return new Set([...selected, id, ...requiredBy(catalog, id)])
  if (lockedBy(catalog, selected, id).length > 0) return selected
  return new Set([...selected].filter((other) => other !== id))
}

/** What is selected right now; every package while the person has not changed anything (null). */
export const effectiveSelection = (
  catalog: readonly CatalogPackage[],
  selected: ReadonlySet<string> | null,
): ReadonlySet<string> => selected ?? new Set(catalog.map((item) => item.id))

/** The ids to send, in catalogue order. */
export const packagesToSend = (
  catalog: readonly CatalogPackage[],
  selected: ReadonlySet<string>,
): readonly string[] => catalog.map((item) => item.id).filter((id) => selected.has(id))

export const checkPackages = (ids: readonly string[]): readonly FieldError[] =>
  ids.length === 0 ? [{ field: 'packages', rule: 'required' }] : []
