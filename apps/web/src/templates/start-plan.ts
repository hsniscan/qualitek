import type { ApiResult, FieldError } from '../api/contract.ts'
import type { InstallClient } from '../api/install-client.ts'
import type { TemplatesClient } from '../api/templates-client.ts'
import { checkPackages } from '../projects/package-selection.ts'

/** What a project starts with: ready-made packages, or a template of its company account (decision 0033, section 4). */
export type StartPlan =
  | { readonly kind: 'packages'; readonly packages: readonly string[] }
  /** An empty id: none is chosen yet. */
  | { readonly kind: 'template'; readonly templateId: string }

export const checkPlan = (plan: StartPlan): readonly FieldError[] => {
  if (plan.kind === 'packages') return checkPackages(plan.packages)
  return plan.templateId === '' ? [{ field: 'templateId', rule: 'required' }] : []
}

/** `id`: of the installation, whichever of the two it is made with. */
export const sendPlan = (
  client: InstallClient & Pick<TemplatesClient, 'applyTemplate'>,
  projectId: string,
  id: string,
  plan: StartPlan,
): Promise<ApiResult<unknown>> =>
  plan.kind === 'packages'
    ? client.install(projectId, { id, packages: plan.packages })
    : client.applyTemplate(projectId, { id, templateId: plan.templateId })
