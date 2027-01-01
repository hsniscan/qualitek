import { describe, expect, it } from 'vitest'
import { AUTH_FIELD_RULES, AUTH_FORM_FIELDS, SERVER_ERROR_CODES } from '../api/contract.ts'
import { errorKey, fieldErrorKey, LOCALES, messages, type Locale } from '../messages.ts'
import {
  alertText,
  fail,
  fakeApi,
  form,
  input,
  mountApp,
  networkDown,
  submit,
  type,
  setupDom,
  type Handler,
} from '../test/harness.tsx'

const getContainer = setupDom()

const languagesFor = (locale: Locale): readonly string[] => [locale]

async function submitRegister(locale: Locale, answer: Handler): Promise<void> {
  const m = messages[locale]
  await mountApp(fakeApi({ 'POST /api/auth/register': answer }), {
    path: '/register',
    languages: languagesFor(locale),
  })
  type(input(m.display_name_label), 'Ayşe')
  type(input(m.email_label), 'a@b')
  type(input(m.password_label), 'a long enough pass')
  await submit(form())
}

/** Text of every element the field points to with aria-describedby. */
function describedText(field: string): string {
  const element = getContainer().querySelector(`[data-field="${field}"]`)
  const ids = (element?.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' | ')
}

const statusOf = (code: string): number =>
  ({
    validation_failed: 400,
    invalid_credentials: 401,
    not_authenticated: 401,
    registration_disabled: 403,
    origin_rejected: 403,
    not_found: 404,
    email_taken: 409,
    forbidden: 403,
    conflict: 409,
    code_taken: 409,
    limit_reached: 409,
    already_installed: 409,
    install_reverted: 409,
    install_limit_reached: 409,
    state_changed: 409,
    member_inactive: 409,
    project_archived: 409,
    already_reverted: 409,
    install_not_current: 409,
    install_in_use: 409,
    revert_limit_reached: 409,
    role_not_allowed: 403,
    role_escalation: 403,
    party_not_allowed: 403,
    field_read_only: 403,
    unknown_field: 400,
    not_sortable: 400,
    not_filterable: 400,
    unknown_filter: 400,
    invalid_filter: 400,
    time_zone_unknown: 409,
    version_conflict: 409,
    key_taken: 409,
    id_taken: 409,
    request_taken: 409,
    names_several: 409,
    not_revertible: 409,
    rules_changed: 409,
    too_many_records: 409,
    person_changed: 409,
    type_not_ready: 409,
    record_deleted: 409,
    not_deleted: 409,
    record_linked: 409,
    target_deleted: 409,
    too_many_dependents: 409,
    invalid_change: 400,
    role_unknown: 400,
    party_required: 400,
    party_mismatch: 400,
    definition_changed: 409,
    definition_outdated: 409,
    not_latest: 409,
    role_in_use: 409,
    role_has_duty: 409,
    role_name_taken: 409,
    role_limit_reached: 409,
    no_admin_role: 409,
    no_definition_editor: 409,
    role_rejected: 422,
    role_change_limit_reached: 429,
    person_removed: 403,
    invitation_email_mismatch: 403,
    person_not_found: 404,
    party_name_taken: 409,
    party_in_use: 409,
    already_member: 409,
    setup_pending: 409,
    account_inactive: 409,
    last_owner: 409,
    invitation_closed: 409,
    invitation_used: 409,
    invitation_revoked: 409,
    invitation_expired: 409,
    invitation_outdated: 409,
    invitation_unavailable: 409,
    install_rejected: 422,
    rate_limited: 429,
    payload_too_large: 413,
    unsupported_media_type: 415,
    too_many_attempts: 429,
    service_busy: 503,
  })[code] ?? 500

describe.each(LOCALES)('error messages in %s', (locale) => {
  const m = messages[locale]

  it.each(SERVER_ERROR_CODES)('renders %s', async (code) => {
    await submitRegister(locale, fail(statusOf(code), code))
    expect(alertText()).toBe(m[errorKey(code)])
  })

  it('renders network_error', async () => {
    await submitRegister(locale, networkDown)
    expect(alertText()).toBe(m.error_network_error)
  })

  it('renders unknown_error for a code it does not know', async () => {
    await submitRegister(locale, fail(500, 'something_new'))
    expect(alertText()).toBe(m.error_unknown_error)
  })

  // The register form shows every rule of its own fields; project fields are tested on their pages.
  const pairs = AUTH_FORM_FIELDS.flatMap((field) =>
    AUTH_FIELD_RULES.map((rule) => [field, rule] as const),
  )
  it.each(pairs)('renders %s / %s under its field', async (field, rule) => {
    await submitRegister(locale, fail(400, 'validation_failed', { fields: [{ field, rule }] }))

    expect(describedText(field)).toContain(m[fieldErrorKey(field, rule)])
    expect(
      getContainer().querySelector(`[data-field="${field}"]`)?.getAttribute('aria-invalid'),
    ).toBe('true')
  })
})
