import { z } from 'zod/mini'
import type { ApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'

// Ready-made packages: the catalogue, installing them into a project and undoing that
// (decision 0012, section 7).

/** Label per language code, as in the package files. */
export const labelSchema = z.record(z.string(), z.string())

const catalogPackageSchema = z.object({
  id: z.string(),
  version: z.string(),
  kind: z.string(),
  label: labelSchema,
  requires: z.array(z.string()),
})
export const installedPackageSchema = z.object({
  id: z.string(),
  version: z.string(),
  label: labelSchema,
})
/** The project's current installation, as GET /api/projects/:projectId describes it. */
export const installStateSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  remainingInstalls: z.number(),
  canRevert: z.boolean(),
  /** Made with a template of the company account (decision 0033); missing: with packages. */
  fromTemplate: z.optional(z.boolean()),
})

const catalogDataSchema = z.object({ packages: z.array(catalogPackageSchema) })
// The screens read the project again after an install or a revert (canRevert is only there), so
// the ids are all that is needed from these two answers.
const idOnly = z.object({ id: z.string() })
export const installDataSchema = z.object({ install: idOnly, project: idOnly })
const revertDataSchema = z.object({ project: idOnly })

export type CatalogPackage = z.infer<typeof catalogPackageSchema>
export type InstalledPackage = z.infer<typeof installedPackageSchema>
export type InstallState = z.infer<typeof installStateSchema>

export interface InstallInput {
  /** Made here; a repeat with the same id and packages is the same installation. */
  readonly id: string
  readonly packages: readonly string[]
}

export interface RevertInput {
  /** The id of the revert itself, made here. */
  readonly id: string
  readonly installId: string
}

export interface InstallClient {
  packages(): Promise<ApiResult<readonly CatalogPackage[]>>
  install(projectId: string, input: InstallInput): Promise<ApiResult<unknown>>
  revertInstall(projectId: string, input: RevertInput): Promise<ApiResult<unknown>>
}

export function createInstallClient(api: ApiClient): InstallClient {
  const base = (projectId: string): string => `/api/projects/${encodeURIComponent(projectId)}`
  return {
    packages: async () => {
      const result = await api.request('GET', '/api/packages', catalogDataSchema)
      return result.ok ? { ok: true, data: result.data.packages } : result
    },
    install: (projectId, input) =>
      api.request('POST', `${base(projectId)}/install`, installDataSchema, input),
    revertInstall: (projectId, input) =>
      api.request('POST', `${base(projectId)}/install/revert`, revertDataSchema, input),
  }
}
