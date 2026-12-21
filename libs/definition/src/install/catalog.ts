/**
 * Catalog order of packages (decision 0012 §1, §3 A): required packages first, ties broken by the id's code point
 * order. A requested set is always sorted into this order before it is composed, so the order a client sends never
 * changes the definition, the patch, or which package an id collision names as installed first.
 */
import type { Package } from '../compose/package-load.ts'
import { sortedStrings } from '../json/py.ts'
import { get, keys } from '../json/value.ts'

function requiresOf(pkg: Package): string[] {
  return keys(get(get(pkg.content, 'package'), 'requires'))
}

/**
 * The ids of `packages` in catalog order: repeatedly the smallest id (code point order) whose requirements inside
 * the catalog are all placed. Requirements outside the catalog are ignored here (compose reports them); in a cycle,
 * which compose also reports, the smallest remaining id is placed next. The input is not changed.
 */
export function catalogOrder(packages: readonly Package[]): string[] {
  const ids = new Set(packages.map((p) => p.id))
  const needs = new Map(packages.map((p) => [p.id, requiresOf(p).filter((d) => ids.has(d))]))
  const order: string[] = []
  const placed = new Set<string>()
  let remaining = sortedStrings([...ids])
  while (remaining.length > 0) {
    const ready = remaining.find((id) => (needs.get(id) ?? []).every((d) => placed.has(d)))
    const next = ready ?? remaining[0]
    if (next === undefined) break
    order.push(next)
    placed.add(next)
    remaining = remaining.filter((id) => id !== next)
  }
  return order
}

/**
 * `requested` sorted into catalog order (`catalog` lists every catalog id in that order). Throws RangeError when an
 * id is not in the catalog or is requested twice (callers check the request first, decision 0012 §3 A), or when the catalog
 * itself lists an id twice.
 */
export function canonicalPackageSet(
  requested: readonly string[],
  catalog: readonly string[],
): string[] {
  const rank = new Map(catalog.map((id, i) => [id, i]))
  if (rank.size !== catalog.length) throw new RangeError('the catalog lists a package id twice')
  const unknown = requested.filter((id) => !rank.has(id))
  if (unknown.length > 0) throw new RangeError(`unknown package ids: ${unknown.join(', ')}`)
  if (new Set(requested).size !== requested.length)
    throw new RangeError('a package id is requested twice')
  return [...requested].sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0))
}
