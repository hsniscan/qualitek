import { z } from 'zod/mini'
import type { ApiClient } from './api-client.ts'
import { CLOSED_PREVIEW_STATES, type ApiResult } from './contract.ts'
import { labelSchema } from './install-client.ts'
import { pick } from './pick.ts'

// The invited person's side (decision 0013, sections 6 and 12). The key from the link travels
// only in the body of these two requests: never in an address, never in a log.

const invitationDetailsSchema = z.object({
  accountName: z.string(),
  projectName: z.string(),
  roleLabels: z.array(labelSchema),
  partyName: z.string(),
  /** The database masks it; the full address never reaches this page. */
  maskedEmail: z.string(),
  expiresAt: z.string(),
  /** The project's own zone: the last day reads the same here as on the project's pages. */
  timezone: z.string(),
})

const previewSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('open'), invitation: invitationDetailsSchema }),
  z.object({ state: z.enum(CLOSED_PREVIEW_STATES), invitation: z.null() }),
])
const acceptedSchema = z.object({ projectId: z.string() })

export type InvitationDetails = z.infer<typeof invitationDetailsSchema>
export type InvitationPreview = z.infer<typeof previewSchema>

export interface InvitationsClient {
  /** Works without a session. */
  preview(token: string): Promise<ApiResult<InvitationPreview>>
  /** Gives the id of the project the person is now in; already_member carries it in the error. */
  accept(token: string): Promise<ApiResult<string>>
}

export function createInvitationsClient(api: ApiClient): InvitationsClient {
  return {
    preview: (token) => api.request('POST', '/api/invitations/preview', previewSchema, { token }),
    accept: async (token) =>
      pick(
        await api.request('POST', '/api/invitations/accept', acceptedSchema, { token }),
        'projectId',
      ),
  }
}
