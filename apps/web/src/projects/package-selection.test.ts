import { describe, expect, it } from 'vitest'
import type { CatalogPackage } from '../api/install-client.ts'
import { checkPackages, lockedBy, packagesToSend, requiredBy, toggle } from './package-selection.ts'

// Made-up packages: the rule comes from `requires` alone, whatever the packages are called.
const pkg = (id: string, requires: readonly string[] = []): CatalogPackage => ({
  id,
  version: '1.0.0',
  kind: 'shared',
  label: { tr: id, en: id },
  requires: [...requires],
})

const CHAIN = [pkg('base'), pkg('walls', ['base']), pkg('roof', ['walls']), pkg('garden')]
const set = (...ids: string[]): ReadonlySet<string> => new Set(ids)
const ids = (value: ReadonlySet<string>): readonly string[] => [...value].sort()

describe('selecting packages', () => {
  it('collects requirements through several steps', () => {
    // roof names only walls; base comes through walls.
    expect(ids(requiredBy(CHAIN, 'roof'))).toEqual(['base', 'walls'])
    expect(ids(requiredBy(CHAIN, 'base'))).toEqual([])
  })

  it('selects what a package needs with it, also indirectly', () => {
    expect(ids(toggle(CHAIN, set(), 'roof'))).toEqual(['base', 'roof', 'walls'])
    expect(ids(toggle(CHAIN, set('garden'), 'walls'))).toEqual(['base', 'garden', 'walls'])
  })

  it('names every selected package that needs another one, in catalogue order', () => {
    expect(lockedBy(CHAIN, set('base', 'walls', 'roof'), 'base').map((p) => p.id)).toEqual([
      'walls',
      'roof',
    ])
    expect(lockedBy(CHAIN, set('base', 'walls'), 'walls')).toEqual([])
    // roof is not selected, so it holds nothing.
    expect(lockedBy(CHAIN, set('base'), 'base')).toEqual([])
  })

  it('refuses to unselect a needed package', () => {
    const selected = set('base', 'walls', 'roof')
    expect(ids(toggle(CHAIN, selected, 'base'))).toEqual(['base', 'roof', 'walls'])
    expect(ids(toggle(CHAIN, selected, 'walls'))).toEqual(['base', 'roof', 'walls'])
  })

  it('unselects only the package itself and frees what it held', () => {
    const next = toggle(CHAIN, set('base', 'walls', 'roof'), 'roof')
    expect(ids(next)).toEqual(['base', 'walls'])
    expect(ids(toggle(CHAIN, next, 'walls'))).toEqual(['base'])
  })

  it('never changes the set it was given', () => {
    const selected = set('base')
    toggle(CHAIN, selected, 'roof')
    toggle(CHAIN, selected, 'base')
    expect(ids(selected)).toEqual(['base'])
  })

  it('leaves out a requirement the catalogue does not have, and ends on a loop', () => {
    const odd = [pkg('a', ['b', 'missing']), pkg('b', ['a'])]
    expect(ids(toggle(odd, set(), 'a'))).toEqual(['a', 'b'])
  })

  it('sends the packages in catalogue order, without ids the catalogue lacks', () => {
    expect(packagesToSend(CHAIN, set('roof', 'gone', 'base', 'walls'))).toEqual([
      'base',
      'walls',
      'roof',
    ])
  })

  it('needs at least one package', () => {
    expect(checkPackages([])).toEqual([{ field: 'packages', rule: 'required' }])
    expect(checkPackages(['base'])).toEqual([])
  })
})
