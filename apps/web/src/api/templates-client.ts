import { z } from 'zod/mini'
import type { ApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import { installDataSchema, installedPackageSchema } from './install-client.ts'
import { pick } from './pick.ts'

// Templates of a company account (decision 0033, "Sunucu"): saving the setup of a project as one, the two lists,
// renaming and removing, starting a project with one. The document itself never comes here.

const projectTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: z.string(),
  /** The name of who saved it; null: it cannot be said here. */
  createdBy: z.nullable(z.string()),
})
const accountTemplateSchema = z.extend(projectTemplateSchema, {
  /** As it was called on that day; the project itself may be gone. */
  sourceProjectName: z.string(),
  packages: z.array(installedPackageSchema),
})
const ofProjectSchema = z.object({ templates: z.array(projectTemplateSchema) })
const ofAccountSchema = z.object({ templates: z.array(accountTemplateSchema) })
// The lists are read again after each of these: the id is all that is needed of the answer.
const savedSchema = z.object({ template: z.object({ id: z.string() }) })
const removedSchema = z.object({})

export type ProjectTemplate = z.infer<typeof projectTemplateSchema>
export type AccountTemplate = z.infer<typeof accountTemplateSchema>

export interface SaveTemplateInput {
  /** Made here; a repeat with the same id and name is the same template. */
  readonly id: string
  readonly name: string
}

export interface ApplyTemplateInput {
  /** Of the installation it becomes, made here. */
  readonly id: string
  readonly templateId: string
}

export interface TemplatesClient {
  /** Those saved from this project; for whoever may change its roles. */
  projectTemplates(projectId: string): Promise<ApiResult<readonly ProjectTemplate[]>>
  saveTemplate(projectId: string, input: SaveTemplateInput): Promise<ApiResult<unknown>>
  /** All of them, the newest first; for the owner. */
  accountTemplates(accountId: string): Promise<ApiResult<readonly AccountTemplate[]>>
  renameTemplate(accountId: string, templateId: string, name: string): Promise<ApiResult<unknown>>
  removeTemplate(accountId: string, templateId: string): Promise<ApiResult<unknown>>
  applyTemplate(projectId: string, input: ApplyTemplateInput): Promise<ApiResult<unknown>>
}

const segment = encodeURIComponent

export function createTemplatesClient(api: ApiClient): TemplatesClient {
  const inProject = (projectId: string): string => `/api/projects/${segment(projectId)}`
  const inAccount = (accountId: string): string => `/api/accounts/${segment(accountId)}/templates`
  return {
    projectTemplates: async (projectId) =>
      pick(
        await api.request('GET', `${inProject(projectId)}/templates`, ofProjectSchema),
        'templates',
      ),
    saveTemplate: (projectId, input) =>
      api.request('POST', `${inProject(projectId)}/templates`, savedSchema, input),
    accountTemplates: async (accountId) =>
      pick(await api.request('GET', inAccount(accountId), ofAccountSchema), 'templates'),
    renameTemplate: (accountId, templateId, name) =>
      api.request('POST', `${inAccount(accountId)}/${segment(templateId)}/rename`, savedSchema, {
        name,
      }),
    removeTemplate: (accountId, templateId) =>
      api.request(
        'POST',
        `${inAccount(accountId)}/${segment(templateId)}/remove`,
        removedSchema,
        {},
      ),
    applyTemplate: (projectId, input) =>
      api.request('POST', `${inProject(projectId)}/install/template`, installDataSchema, input),
  }
}
