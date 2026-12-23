import { describe, expect, it } from 'vitest'
import { errorText } from '../auth/FormAlert.tsx'
import { rolesEn, rolesTr } from '../messages-roles.ts'
import { errorKey, messages, translator } from '../messages.ts'
import { ROLES_WORDING } from '../roles/labels.ts'
import { PROJECT_1 } from '../test/fixtures.ts'
import { fail, fakeApi, ok } from '../test/harness.tsx'
import { createApiClient } from './api-client.ts'
import { SERVER_ERROR_CODES, type ApiError } from './contract.ts'
import { createRolesClient, type RoleChangeInput, type RolesClient } from './roles-client.ts'

// Decision 0014, sections 13 and 15: what the page sends to change the roles and how it reads the
// answers. That the real server speaks like this is tested in apps/api/src/projects/roles.

const BASE = `/api/projects/${PROJECT_1}/roles`
const ID = '11111111-1111-4111-8111-111111111111'
const VERSION = '22222222-2222-4222-8222-222222222222'

const label = { tr: 'Örnek', en: 'Sample' }
const effect = {
  role: 'sample_role',
  change: 'removed',
  scope: { before: 'all', after: null },
  wider: false,
  gained: [],
  lost: [
    { kind: 'record', type: 'thing', action: 'read', module: true },
    { kind: 'list', list: 'edit', at: '/a/b', labels: [label] },
  ],
  dropped: [],
  dutiesLeft: [],
  startsHidden: {},
  opensHidden: { thing: ['secret'] },
  cannotOpen: {},
  emptied: [{ kind: 'notify', at: '/c', labels: [] }],
  filled: [],
}
const effectAnswer = {
  result: 'effect',
  seen: 'a'.repeat(64),
  effect,
  people: { active: 1, inactive: 0, invitations: 2 },
  ownerOnlyUndo: false,
  problem: { code: 'role_in_use', people: [{ id: ID, name: 'Birinci Kişi' }] },
}
const input: RoleChangeInput = {
  id: ID,
  baseVersionId: VERSION,
  change: { kind: 'remove', role: 'sample_role' },
  confirmed: null,
}

const clientFor = (key: string, handler: ReturnType<typeof ok>): RolesClient => {
  const { fetchFn } = fakeApi({ [key]: handler })
  return createRolesClient(createApiClient({ fetchFn }))
}
const refusal = async (status: number, code: string, details?: unknown): Promise<ApiError> => {
  const client = clientFor(`POST ${BASE}/change`, fail(status, code, details))
  const result = await client.changeRole(PROJECT_1, input)
  if (result.ok) throw new Error('not refused')
  return result.error
}

describe('changing the roles', () => {
  it('sends the request as it is and reads the effect', async () => {
    const api = fakeApi({ [`POST ${BASE}/change`]: ok(effectAnswer) })
    const client = createRolesClient(createApiClient({ fetchFn: api.fetchFn }))
    expect(await client.changeRole(PROJECT_1, input)).toEqual({ ok: true, data: effectAnswer })
    expect(api.calls.at(-1)?.body).toEqual(input)
  })

  it('reads a change that is made and one that is none, and asks to take one back', async () => {
    const applied = {
      result: 'applied',
      change: {
        ...{ id: ID, action: 'revert', role: 'sample_role', versionId: VERSION },
        ...{ at: '2026-12-22T10:00:00.000Z', moved: 0, cleared: 1, revoked: 2 },
      },
    }
    for (const answer of [applied, { result: 'unchanged' }]) {
      const client = clientFor(`POST ${BASE}/revert`, ok(answer))
      const undo = { id: ID, patchId: VERSION, confirmed: 'b'.repeat(64) }
      expect(await client.revertRoleChange(PROJECT_1, undo)).toEqual({ ok: true, data: answer })
    }
  })

  it.each<[string, object]>([
    ['a result nobody knows', { ...effectAnswer, result: 'maybe' }],
    ['a right nobody knows', { ...effectAnswer, effect: { ...effect, gained: [{ kind: 'x' }] } }],
    ['not a word on who can take it back', { ...effectAnswer, ownerOnlyUndo: undefined }],
    ['no word for what is shown', { ...effectAnswer, seen: undefined }],
    ['a problem without a text', { ...effectAnswer, problem: { code: 'x', people: [] } }],
  ])('%s is not shown half-read', async (_name, answer) => {
    const result = await clientFor(`POST ${BASE}/change`, ok(answer)).changeRole(PROJECT_1, input)
    expect(result.ok ? null : result.error.code).toBe('unknown_error')
  })
})

describe('refusals', () => {
  it('say the role, the reason, the places, the people and the limit when they are sent', async () => {
    const rights = [{ kind: 'module', module: 'area' }]
    expect(
      (await refusal(403, 'role_escalation', { role: null, reason: 'missing_rights', rights }))
        .roleRefusal,
    ).toEqual({ role: null, reason: 'missing_rights', rights })
    const places = [{ kind: 'approve', at: '/x', reason: 'last_role', labels: [label] }]
    expect((await refusal(409, 'role_has_duty', { role: 'r', places })).roleRefusal).toEqual({
      role: 'r',
      places,
    })
    const people = [{ id: ID, name: 'Birinci Kişi' }]
    expect((await refusal(409, 'role_in_use', { people })).roleRefusal).toEqual({ people })
    expect((await refusal(409, 'role_limit_reached', { limit: 50 })).roleRefusal).toEqual({
      limit: 50,
    })
    const rejected = [{ code: 'role_without_permission', where: 'a.b', labels: [label] }]
    expect((await refusal(422, 'role_rejected', { problems: rejected })).roleRefusal).toEqual({
      rejections: rejected,
    })
    const wrong = [{ at: 'kind', rule: 'enum' }]
    expect((await refusal(400, 'invalid_change', { problems: wrong })).roleRefusal).toEqual({
      wrongParts: wrong,
    })
  })

  it('leave out what cannot be read, and stand without it', async () => {
    const odd = { role: 7, reason: 'because', places: [{ at: '/x' }], people: 'all', limit: '50' }
    for (const details of [odd, 'text', null, undefined, []]) {
      const error = await refusal(409, 'role_has_duty', details)
      expect(error.code).toBe('role_has_duty')
      expect(error).not.toHaveProperty('roleRefusal')
    }
    // Another code has nothing to do with roles, whatever comes with it.
    expect(await refusal(409, 'conflict', { role: 'r' })).not.toHaveProperty('roleRefusal')
  })

  it('say how long the project takes no more changes', async () => {
    const error = await refusal(429, 'role_change_limit_reached', { retryAfterSeconds: 7200 })
    expect(error.retryAfterSeconds).toBe(7200)
    expect(errorText(translator('tr'), error)).toBe(messages.tr.error_role_change_limit_reached)
  })
})

describe('texts', () => {
  it('are part of messages and use no long dash', () => {
    expect(messages.tr).toMatchObject(rolesTr)
    expect(messages.en).toMatchObject(rolesEn)
    const codes = SERVER_ERROR_CODES.slice(SERVER_ERROR_CODES.indexOf('invalid_change'))
    expect(codes).toHaveLength(18)
    const keys = codes.map((code) => errorKey(code))
    for (const table of [messages.tr, messages.en]) {
      const texts = [...keys.map((key) => table[key]), ...Object.values(rolesTr)]
      for (const text of texts) expect(text).not.toMatch(/[–—]/)
    }
    for (const key of keys) expect(messages.tr[key]).not.toBe(messages.en[key])
  })

  it('of the role page speak of roles, not of packages', () => {
    const t = translator('tr')
    const say = (code: 'project_archived' | 'state_changed'): string =>
      errorText(t, { code, retryAfterSeconds: null }, ROLES_WORDING)
    expect(say('project_archived')).toBe('Arşivlenmiş projede roller değiştirilemez.')
    expect(say('state_changed')).toMatch(/^Bu rolü taşıyan kişiler/)
  })

  it('an installation that is not the current one says why', () => {
    expect(messages.tr.error_install_not_current).toMatch(/rol değiştirildiyse/)
    expect(messages.en.error_install_not_current).toMatch(/a role of the project has been changed/)
  })
})
