import { describe, expect, it } from 'vitest'
import { PROJECT_1 } from '../test/fixtures.ts'
import { fail, fakeApi, ok, type FakeApi } from '../test/harness.tsx'
import { INVITE_TOKEN, openPreview } from '../test/people-fixtures.ts'
import { createApiClient } from './api-client.ts'
import { CLOSED_PREVIEW_STATES } from './contract.ts'
import { createInvitationsClient, type InvitationsClient } from './invitations-client.ts'

const PREVIEW = 'POST /api/invitations/preview'
const ACCEPT = 'POST /api/invitations/accept'

const clientFor = (
  routes: Parameters<typeof fakeApi>[0],
): { api: FakeApi; client: InvitationsClient } => {
  const api = fakeApi(routes)
  return { api, client: createInvitationsClient(createApiClient({ fetchFn: api.fetchFn })) }
}

describe('invitations client', () => {
  it('sends the key in the body, never in the address', async () => {
    const { api, client } = clientFor({
      [PREVIEW]: ok(openPreview()),
      [ACCEPT]: ok({ projectId: PROJECT_1 }, 201),
    })

    expect(await client.preview(INVITE_TOKEN)).toEqual({ ok: true, data: openPreview() })
    expect(await client.accept(INVITE_TOKEN)).toEqual({ ok: true, data: PROJECT_1 })
    expect(api.calls).toEqual([
      { key: PREVIEW, body: { token: INVITE_TOKEN } },
      { key: ACCEPT, body: { token: INVITE_TOKEN } },
    ])
  })

  it.each(CLOSED_PREVIEW_STATES)('reads the state %s without an invitation', async (state) => {
    const { client } = clientFor({ [PREVIEW]: ok({ state, invitation: null }) })
    expect(await client.preview(INVITE_TOKEN)).toEqual({
      ok: true,
      data: { state, invitation: null },
    })
  })

  it.each([
    ['an unknown state', { state: 'waiting', invitation: null }],
    ['an open invitation without its details', { state: 'open', invitation: null }],
    ['a closed invitation with details', { ...openPreview(), state: 'revoked' }],
    ['a closed invitation without the key', { state: 'revoked' }],
    [
      'an open invitation without the time zone',
      { state: 'open', invitation: { ...openPreview().invitation, timezone: undefined } },
    ],
  ])('turns %s into unknown_error', async (_name, data) => {
    const { client } = clientFor({ [PREVIEW]: ok(data) })
    const result = await client.preview(INVITE_TOKEN)
    expect(result.ok ? null : result.error.code).toBe('unknown_error')
  })

  it.each([
    [{ projectId: PROJECT_1 }, PROJECT_1],
    [{ projectId: 'not-an-id' }, null],
    [{ projectId: 7 }, null],
    [{}, null],
    [undefined, null],
  ])('reads which project the person is already in from %j', async (details, projectId) => {
    const { client } = clientFor({ [ACCEPT]: fail(409, 'already_member', details) })
    expect(await client.accept(INVITE_TOKEN)).toEqual({
      ok: false,
      error: { code: 'already_member', fields: [], retryAfterSeconds: null, projectId },
    })
  })

  it('reads a project id with no other refusal', async () => {
    const { client } = clientFor({ [ACCEPT]: fail(409, 'conflict', { projectId: PROJECT_1 }) })
    const result = await client.accept(INVITE_TOKEN)
    expect(result.ok ? null : result.error).not.toHaveProperty('projectId')
  })
})
