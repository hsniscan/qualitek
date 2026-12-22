import { describe, expect, it } from 'vitest'
import { errorKey, messages } from '../messages.ts'
import { PROJECT_1 } from '../test/fixtures.ts'
import { fail, fakeApi } from '../test/harness.tsx'
import { MEMBER_1 } from '../test/people-fixtures.ts'
import { createApiClient } from './api-client.ts'
import { createPeopleClient, type PeopleClient } from './people-client.ts'

// Decision 0013, section 12: every refusal of the people and invitation endpoints.

const REFUSALS = [
  [403, 'forbidden'],
  [403, 'role_not_allowed'],
  [403, 'person_removed'],
  [403, 'invitation_email_mismatch'],
  [404, 'not_found'],
  [404, 'person_not_found'],
  [409, 'party_name_taken'],
  [409, 'conflict'],
  [409, 'already_member'],
  [409, 'limit_reached'],
  [409, 'setup_pending'],
  [409, 'project_archived'],
  [409, 'party_in_use'],
  [409, 'account_inactive'],
  [409, 'last_owner'],
  [409, 'invitation_closed'],
  [409, 'invitation_used'],
  [409, 'invitation_revoked'],
  [409, 'invitation_expired'],
  [409, 'invitation_outdated'],
  [409, 'invitation_unavailable'],
  [429, 'too_many_attempts'],
] as const

const KEY = `POST /api/projects/${PROJECT_1}/members/deactivate`

const clientFor = (status: number, code: string, details?: unknown): PeopleClient => {
  const { fetchFn } = fakeApi({ [KEY]: fail(status, code, details) })
  return createPeopleClient(createApiClient({ fetchFn }))
}

describe('refusals of the people and invitation endpoints', () => {
  it.each(REFUSALS)('%i %s keeps its code and has a text in both languages', async (...row) => {
    const [status, code] = row
    const result = await clientFor(status, code).deactivateMember(PROJECT_1, MEMBER_1)

    expect(result.ok ? null : result.error.code).toBe(code)
    expect(messages.tr[errorKey(code)]).toBeTruthy()
    expect(messages.en[errorKey(code)]).toBeTruthy()
    expect(messages.tr[errorKey(code)]).not.toBe(messages.en[errorKey(code)])
  })

  it('reads how long to wait', async () => {
    const client = clientFor(429, 'too_many_attempts', { retryAfterSeconds: 90 })
    const result = await client.deactivateMember(PROJECT_1, MEMBER_1)
    expect(result.ok ? null : result.error.retryAfterSeconds).toBe(90)
  })

  it.each([
    ['roleKeys', 'role_unknown'],
    ['partyId', 'party_required'],
    ['partyId', 'party_unknown'],
    ['partyId', 'party_mismatch'],
    ['kind', 'required'],
    ['email', 'invalid'],
  ])('keeps the field error %s / %s', async (field, rule) => {
    const client = clientFor(400, 'validation_failed', { fields: [{ field, rule }] })
    const result = await client.deactivateMember(PROJECT_1, MEMBER_1)
    expect(result.ok ? null : result.error.fields).toEqual([{ field, rule }])
  })
})
