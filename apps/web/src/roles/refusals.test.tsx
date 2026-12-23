import { describe, expect, it } from 'vitest'
import { roleRefusal } from '../api/role-refusals.ts'
import { SERVER_ERROR_CODES, type ServerErrorCode } from '../api/contract.ts'
import { messages, translator, type Locale } from '../messages.ts'
import { dialog } from '../people/test-support.ts'
import { click, fail, focusedAlertText, setupDom } from '../test/harness.tsx'
import { projectRoles } from '../test/roles-fixtures.ts'
import { roleNames } from './names.ts'
import { refusalText } from './refusal-text.ts'
import { box, CHANGE, IDS, openRoles, press } from './test-support.ts'

// Every way a role change can be refused (apps/api/src/projects/roles/outcomes.ts), in both languages.

const tr = messages.tr
setupDom()
const roles = projectRoles()

const say = (code: ServerErrorCode, details?: unknown, locale: Locale = 'tr'): string => {
  const t = translator(locale)
  const refusal = roleRefusal(code, details)
  const error = {
    code,
    retryAfterSeconds: null,
    ...(refusal === undefined ? {} : { roleRefusal: refusal }),
  }
  const { main, lines } = refusalText(error, { t, roles, names: roleNames(roles, t, locale) })
  return [main, ...lines.map(({ term, items }) => `${term}: ${items.join('; ')}`)].join('\n')
}

const label = (name: string): Record<string, string> => ({ tr: name, en: `${name} (en)` })
const people = [{ id: 'p', name: 'İkinci Kişi' }]

const CODES = [
  'invalid_change',
  'role_unknown',
  'party_required',
  'party_mismatch',
  'forbidden',
  'role_escalation',
  'role_not_allowed',
  'person_removed',
  'conflict',
  'project_archived',
  'definition_changed',
  'definition_outdated',
  'state_changed',
  'not_latest',
  'role_in_use',
  'role_has_duty',
  'role_name_taken',
  'role_limit_reached',
  'no_admin_role',
  'no_definition_editor',
  'role_rejected',
  'role_change_limit_reached',
] as const satisfies readonly ServerErrorCode[]

describe('every refusal', () => {
  it.each(CODES)('%s has a sentence of its own in both languages', (code) => {
    expect(SERVER_ERROR_CODES).toContain(code)
    const [turkish, english] = [say(code), say(code, undefined, 'en')]
    expect(turkish).not.toBe(english)
    for (const text of [turkish, english]) {
      expect(text).toMatch(/\.$/)
      expect(text).not.toMatch(IDS)
      expect(text).not.toContain(code)
    }
    expect(CODES.filter((other) => say(other) === turkish)).toEqual([code])
  })

  it('is shown on the page with the focus on it, and nothing entered is lost', async () => {
    await openRoles({ routes: { [CHANGE]: fail(409, 'no_admin_role') } })
    await click(box(tr.roles_scope_own))
    await press(tr.roles_save)
    expect(dialog()).toBeNull()
    expect(focusedAlertText()).toBe(tr.error_no_admin_role)
    expect(box(tr.roles_scope_own).checked).toBe(true)
  })
})

describe('a module somebody needs', () => {
  it('names the modules that were closed in the same change', async () => {
    const problem = {
      code: 'role_without_module',
      where: 'workflows.doc_flow.steps.sign.approve_roles',
      labels: [label('İmza')],
    }
    await openRoles({
      routes: { [CHANGE]: fail(422, 'role_rejected', { problems: [problem] }) },
    })
    await click(box('Depo'))
    await press(tr.roles_save)
    expect(focusedAlertText()).toContain(`${tr.roles_refusal_closed_here}Depo`)
    await click(box('Depo'))
    await click(box(tr.roles_scope_own))
    await press(tr.roles_save)
    expect(focusedAlertText()).not.toContain(tr.roles_refusal_closed_here)
  })
})

describe('what a refusal is about', () => {
  it('a permission the person does not have, by name', () => {
    const rights = [
      { kind: 'module', module: 'store' },
      { kind: 'record', type: 'doc', action: 'export', module: true },
      { kind: 'later_fields', type: 'item', action: 'read', within: null },
    ]
    const text = say('role_escalation', { role: null, reason: 'missing_rights', rights })
    expect(text).toBe(
      [
        tr.roles_refusal_missing_rights,
        `${tr.roles_right_modules}: Depo`,
        `${tr.roles_action_export}: Belge`,
        `${tr.roles_right_later_fields}: Kalem`,
      ].join('\n'),
    )
    expect(say('role_escalation', { reason: 'restricted_role' })).toBe(
      tr.roles_refusal_restricted_role,
    )
    expect(say('role_escalation', { reason: 'own_role' })).toBe(tr.roles_refusal_own_role)
  })

  it('people, for the reason they are in the way', () => {
    expect(say('forbidden', { people })).toBe(
      `${tr.roles_refusal_forbidden_people}\n${tr.roles_refusal_people}: İkinci Kişi`,
    )
    expect(say('role_not_allowed', { people })).toContain(tr.roles_refusal_invited_people)
    expect(say('party_mismatch', { people })).toContain('İkinci Kişi')
  })

  it('places and the number of roles', () => {
    const labels = [label('Belge akışı'), label('İmza')]
    const places = [{ kind: 'approve', at: '/a', reason: 'last_role', labels }]
    expect(say('role_has_duty', { role: 'r', places })).toContain(
      `${tr.roles_duty_approve}: Belge akışı › İmza`,
    )
    expect(say('role_limit_reached', { limit: 50 })).toBe('Bir projede en çok 50 rol olabilir.')
  })
})

describe('invalid_change', () => {
  const wrong = (...problems: readonly (readonly [string, string])[]): string =>
    say('invalid_change', { problems: problems.map(([at, rule]) => ({ at, rule })) })

  it.each([
    ['label/tr', 'pattern', tr.roles_wrong_name_characters],
    ['description/en', 'pattern', tr.roles_wrong_description_characters],
    ['label/tr', 'maxLength', 'Rolün adı en çok 80 karakter olabilir.'],
    ['description/tr', 'maxLength', 'Açıklama en çok 300 karakter olabilir.'],
    ['label/de', 'unknown_language', tr.roles_wrong_language],
    ['$', 'too_many_parts', tr.roles_wrong_too_much],
    // Nothing on the page can lead there: only a fresh page helps.
    ['$', 'too_deep', tr.error_invalid_change],
    ['$', 'long_key', tr.error_invalid_change],
    ['grants/records/doc/0', 'enum', tr.error_invalid_change],
  ])('at %s, %s says what to do', (at, rule, words) => {
    expect(wrong([at, rule])).toBe(words)
  })

  it('says everything once', () => {
    expect(
      wrong(['label/tr', 'pattern'], ['label/en', 'pattern'], ['description/tr', 'pattern']),
    ).toBe(`${tr.roles_wrong_name_characters} ${tr.roles_wrong_description_characters}`)
  })
})

describe('role_rejected, code by code', () => {
  const at = (code: string, where: string, ...names: readonly string[]): string =>
    say('role_rejected', { problems: [{ code, where, labels: names.map(label) }] }).slice(
      tr.roles_refusal_rejected.length + 1,
    )

  it.each([
    [
      'role_without_permission',
      'workflows.doc_flow.steps.sign.approve_roles',
      tr.roles_rejected_needs_read,
    ],
    [
      'role_without_permission',
      'record_types.doc.fields.signed_on.editable_by',
      tr.roles_rejected_needs_update,
    ],
    [
      'role_without_module',
      'workflows.doc_flow.steps.sign.submit_roles',
      tr.roles_rejected_needs_module,
    ],
    ['sod_no_capable_approver', 'workflows.doc_flow.steps.sign', tr.roles_rejected_no_approver],
    [
      'required_field_not_writable',
      'roles.<new>.readonly_fields.doc.title',
      tr.roles_rejected_required_field,
    ],
    ['action_without_read', 'roles.<new>.records.doc', tr.roles_rejected_without_read],
    ['assign_not_assignable', 'roles.<new>.records.item', tr.roles_rejected_not_assignable],
    ['role_scope_undefined', 'roles.<new>.records.item', tr.roles_rejected_no_scope],
    [
      'key_or_party_field_hidden',
      'roles.<new>.hidden_fields.doc.doc_no',
      tr.roles_rejected_fixed_field,
    ],
    [
      'fixed_field_depends_on_hidden',
      'roles.<new>.records.doc.doc_no',
      tr.roles_rejected_fixed_from_hidden,
    ],
    ['fixed_field_unresolved', 'roles.<new>.records.doc', tr.roles_rejected_fixed_from_hidden],
    [
      'visible_field_depends_on_hidden',
      'roles.<new>.visible_fields.doc.title',
      tr.roles_rejected_seen_from_hidden,
    ],
    [
      'visible_field_unresolved',
      'roles.<new>.visible_fields.doc.title',
      tr.roles_rejected_seen_from_hidden,
    ],
    ['a_rule_of_tomorrow', 'roles.<new>', tr.roles_rejected_other],
  ])('%s at %s', (code, where, words) => {
    expect(at(code, where, 'Belge', 'Başlık')).toBe(`${words}: Belge › Başlık`)
  })

  it('never shows where a role that is being made would stand', () => {
    expect(at('a_rule_of_tomorrow', '$.roles.<new>.label')).toBe(`${tr.roles_rejected_other}: `)
    expect(at('unknown_field', 'roles.<new>.hidden_fields.doc', 'Belge')).toBe(
      `${tr.roles_rejected_other}: Belge`,
    )
  })

  it('says that there may be more once the server stopped counting', () => {
    const problem = { code: 'action_without_read', where: 'roles.<new>.records.doc', labels: [] }
    const more = (n: number): boolean => {
      const t = translator('tr')
      const refusal = roleRefusal('role_rejected', { problems: Array(n).fill(problem) })
      const error = { code: 'role_rejected', retryAfterSeconds: null } as const
      const wording = { t, roles, names: roleNames(roles, t, 'tr') }
      return refusalText({ ...error, ...(refusal ? { roleRefusal: refusal } : {}) }, wording).more
    }
    expect([more(19), more(20)]).toEqual([false, true])
  })

  it('does not begin a place with the name of the role that is open', () => {
    const where = 'roles.checker_role.records.doc'
    expect(at('action_without_read', where, 'Denetçi', 'Belge')).toBe(
      `${tr.roles_rejected_without_read}: Belge`,
    )
  })

  it('says a rule once, with every place', () => {
    const problem = (step: string): object => ({
      code: 'role_without_permission',
      where: `workflows.doc_flow.steps.${step}.approve_roles`,
      labels: [label(step)],
    })
    const text = say('role_rejected', { problems: [problem('İmza'), problem('Bakış')] })
    expect(text).toBe(`${tr.roles_refusal_rejected}\n${tr.roles_rejected_needs_read}: İmza; Bakış`)
  })
})
