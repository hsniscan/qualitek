// The bodies of installing and undoing (decision 0012 §3 A, §5): checked before anything reaches
// the database. A package id is only looked up in the catalog in memory. Problems name the field
// and the rule, never the value.
import { canonicalPackageSet } from '@qualitek/definition'
import type { PackageCatalog } from '../../packages/catalog.ts'
import { parseId } from '../ids.ts'
import type { Validated } from '../project-route.ts'

export interface InstallInput {
  /** The installation's id, made by the client; becomes the patch's id. */
  readonly id: string
  /** In catalog order, whatever order the client sent. */
  readonly packages: readonly string[]
}

export interface TemplateInstallInput {
  readonly id: string
  readonly templateId: string
}

export interface RevertInput {
  readonly id: string
  readonly installId: string
}

type PackagesRule = 'required' | 'invalid' | 'duplicate' | 'unknown'

/** The requested ids in catalog order, or the first rule the list breaks. */
function readPackages(
  value: unknown,
  catalog: PackageCatalog,
): { readonly ids: readonly string[] } | { readonly rule: PackagesRule } {
  if (value === undefined || value === null) return { rule: 'required' }
  if (!Array.isArray(value)) return { rule: 'invalid' }
  if (value.length === 0) return { rule: 'required' }
  if (value.length > catalog.order.length) return { rule: 'invalid' }
  const items: readonly unknown[] = value
  const ids = items.filter((id) => typeof id === 'string')
  if (ids.length !== items.length) return { rule: 'invalid' }
  if (!ids.every((id) => catalog.byId.has(id))) return { rule: 'unknown' }
  if (new Set(ids).size !== ids.length) return { rule: 'duplicate' }
  return { ids: canonicalPackageSet(ids, catalog.order) }
}

const invalid = (field: string): { field: string; rule: string } => ({ field, rule: 'invalid' })

export const validateInstall =
  (catalog: PackageCatalog) =>
  (body: Record<string, unknown>): Validated<InstallInput> => {
    const id = parseId(body['id'])
    const packages = readPackages(body['packages'], catalog)
    if (id !== null && 'ids' in packages) return { ok: true, value: { id, packages: packages.ids } }
    return {
      ok: false,
      fields: [
        ...(id === null ? [invalid('id')] : []),
        ...('rule' in packages ? [{ field: 'packages', rule: packages.rule }] : []),
      ],
    }
  }

export function validateTemplateInstall(
  body: Record<string, unknown>,
): Validated<TemplateInstallInput> {
  const id = parseId(body['id'])
  const templateId = parseId(body['templateId'])
  if (id !== null && templateId !== null) return { ok: true, value: { id, templateId } }
  return {
    ok: false,
    fields: [
      ...(id === null ? [invalid('id')] : []),
      ...(templateId === null ? [invalid('templateId')] : []),
    ],
  }
}

export function validateRevert(body: Record<string, unknown>): Validated<RevertInput> {
  const id = parseId(body['id'])
  const installId = parseId(body['installId'])
  if (id !== null && installId !== null) return { ok: true, value: { id, installId } }
  return {
    ok: false,
    fields: [
      ...(id === null ? [invalid('id')] : []),
      ...(installId === null ? [invalid('installId')] : []),
    ],
  }
}
