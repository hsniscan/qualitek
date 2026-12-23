import { describe, expect, it } from 'vitest'
import { errorText } from './auth/FormAlert.tsx'
import { ACCEPT_WORDING, PREVIEW_STATE_KEY } from './invite/labels.ts'
import { inviteEn, inviteTr } from './messages-invite.ts'
import { peopleEn, peopleTr } from './messages-people.ts'
import { messages, translator } from './messages.ts'
import {
  ACCOUNT_EVENT_KEY,
  INVITATION_STATE_KEY,
  PARTY_KIND_KEY,
  PROJECT_PEOPLE_WORDING,
} from './people/labels.ts'

describe('the tables of the people and invitation pages', () => {
  it('are all part of messages, none hidden by another table', () => {
    for (const [locale, tables] of [
      ['tr', [peopleTr, inviteTr]],
      ['en', [peopleEn, inviteEn]],
    ] as const) {
      for (const table of tables) expect(messages[locale]).toMatchObject(table)
    }
  })

  it('name the page in the key: invite_page_ is /invite and nothing else', () => {
    for (const key of Object.keys(inviteTr)) expect(key).toMatch(/^invite_page_/)
    for (const key of Object.keys(peopleTr)) expect(key).not.toMatch(/^invite_page_/)
  })

  it('never use a long dash', () => {
    for (const table of [peopleTr, peopleEn, inviteTr, inviteEn]) {
      for (const text of Object.values(table)) expect(text).not.toMatch(/[–—]/)
    }
  })
})

// Written out, text by text: a swapped pair still has a text in both languages. The types make
// every map complete, so these tables are complete too.
describe('labels of what the server sends', () => {
  const texts = (keys: Readonly<Record<string, keyof typeof messages.tr>>): object =>
    Object.fromEntries(Object.entries(keys).map(([value, key]) => [value, messages.tr[key]]))

  it('party kinds', () => {
    expect(PARTY_KIND_KEY).toEqual({
      main_contractor: 'party_kind_main_contractor',
      subcontractor: 'party_kind_subcontractor',
      client: 'party_kind_client',
      third_party: 'party_kind_third_party',
    })
    expect(texts(PARTY_KIND_KEY)).toEqual({
      main_contractor: 'Ana yüklenici',
      subcontractor: 'Taşeron',
      client: 'İşveren',
      third_party: 'Üçüncü taraf muayene',
    })
  })

  it('invitation states', () => {
    expect(INVITATION_STATE_KEY).toEqual({
      open: 'people_invitation_state_open',
      accepted: 'people_invitation_state_accepted',
      revoked: 'people_invitation_state_revoked',
      expired: 'people_invitation_state_expired',
    })
    expect(texts(INVITATION_STATE_KEY)).toEqual({
      open: 'Açık',
      accepted: 'Kabul edildi',
      revoked: 'Geri çekildi',
      expired: 'Süresi doldu',
    })
  })

  it('account events', () => {
    expect(ACCOUNT_EVENT_KEY).toEqual({
      owner_added: 'account_event_owner_added',
      owner_removed: 'account_event_owner_removed',
      person_removed: 'account_event_person_removed',
      person_restored: 'account_event_person_restored',
    })
    expect(texts(ACCOUNT_EVENT_KEY)).toEqual({
      owner_added: '{actor}, şu kişiyi hesap sahibi yaptı: {person}',
      owner_removed: '{actor}, şu kişinin sahipliğini kaldırdı: {person}',
      person_removed: '{actor}, şu kişiyi firma hesabından çıkardı: {person}',
      person_restored: '{actor}, şu kişiyi geri aldı: {person}',
    })
  })

  it('why an invitation cannot be accepted, in the preview and in the refusal', () => {
    expect(PREVIEW_STATE_KEY).toEqual({
      expired: 'error_invitation_expired',
      revoked: 'error_invitation_revoked',
      used: 'error_invitation_used',
      unavailable: 'error_invitation_unavailable',
      project_archived: 'error_invitation_unavailable',
      not_found: 'invite_page_not_found',
    })
    expect(ACCEPT_WORDING).toEqual({
      invitation_expired: 'error_invitation_expired',
      invitation_revoked: 'error_invitation_revoked',
      invitation_used: 'error_invitation_used',
      invitation_unavailable: 'error_invitation_unavailable',
      invitation_outdated: 'error_invitation_outdated',
      invitation_email_mismatch: 'error_invitation_email_mismatch',
      project_archived: 'error_invitation_unavailable',
      not_found: 'invite_page_not_found',
      already_member: 'invite_page_already_member',
    })
  })

  it('says the right thing through errorText on both pages', () => {
    const t = translator('tr')
    const archived = { code: 'project_archived', retryAfterSeconds: null } as const
    expect(errorText(t, archived, ACCEPT_WORDING)).toBe(messages.tr.error_invitation_unavailable)
    expect(errorText(t, archived, PROJECT_PEOPLE_WORDING)).toBe(messages.tr.people_project_archived)
    expect(PROJECT_PEOPLE_WORDING.not_found).toBe('project_not_found')
    const wait = { code: 'too_many_attempts', retryAfterSeconds: 120 } as const
    expect(errorText(t, wait, ACCEPT_WORDING)).toContain('2 dakika')
  })
})

describe('wording of decision 0013', () => {
  it.each([
    [
      'error_person_removed',
      'Bu kişiyi hesap sahibi firma hesabından çıkardı. Yalnız hesap sahibi geri alabilir.',
    ],
    ['error_invitation_email_mismatch', 'Bu davet başka bir e-posta adresine yapılmış.'],
    ['party_first_warning', 'İlk tarafı eklediğinizde paket kurulumu artık geri alınamaz.'],
    [
      'invite_link_note',
      'Bu bağlantı bir daha gösterilmez. Yalnız davet ettiğiniz kişiye gönderin. 7 gün geçerlidir.',
    ],
    ['invite_link_missing', 'Davet açıldı ama bağlantı gösterilemedi, yeni bağlantı oluşturun.'],
    ['account_owner_add_confirm_text', 'Bu kişi bütün projeleri yönetir ve sizi de çıkarabilir.'],
    ['invite_form_open', 'Kişi davet et'],
    ['people_join_open', 'Bu projede kendime rol ver'],
    ['people_deactivate_open', 'Projeden çıkar'],
    ['people_reactivate_open', 'Yeniden etkinleştir'],
    ['people_invitation_renew', 'Yeni bağlantı oluştur'],
    ['people_invitation_revoke', 'Geri çek'],
    ['account_owner_add_open', 'Hesap sahibi yap'],
    ['account_owner_remove_open', 'Sahipliği kaldır'],
    ['account_owner_transfer_heading', 'Sahipliği devret'],
    ['account_person_remove_open', 'Firma hesabından çıkar'],
    ['account_events_heading', 'Son değişiklikler'],
    ['invite_page_accept', 'Daveti kabul et'],
    ['invite_page_already_member', 'Zaten bu projedesiniz.'],
    ['people_invitations_closed_heading', 'Son 30 günde kapanan davetler ({n})'],
  ] as const)('%s', (key, text) => {
    expect(messages.tr[key]).toBe(text)
  })

  it.each([
    [
      'error_person_removed',
      'The account owner removed this person from the company account. Only the account owner can bring them back.',
    ],
    [
      'party_first_warning',
      'Once you add the first party, the package installation can no longer be undone.',
    ],
    [
      'invite_link_note',
      'This link is not shown again. Send it only to the person you invited. It is valid for 7 days.',
    ],
    [
      'account_owner_add_confirm_text',
      'This person will manage all projects and can also remove you.',
    ],
    [
      'account_person_remove_confirm_self',
      'You are removing yourself. You will lose access to this company account and all of its projects.',
    ],
  ] as const)('%s keeps its warning in English', (key, text) => {
    expect(messages.en[key]).toBe(text)
  })

  it('says something about a missing person that is true for owners and for members', () => {
    expect(messages.tr.error_person_not_found).not.toMatch(/liste|üye|sahip|projede/)
    expect(messages.en.error_person_not_found).not.toMatch(/list|member|owner|project/)
  })

  it('says that an unavailable invitation cannot be used right now', () => {
    expect(messages.tr.error_invitation_unavailable).toMatch(/^Bu davet şu anda kullanılamıyor\./)
  })

  it('says what to do about a role that waits for its party (karar 45)', () => {
    expect(messages.tr.role_no_party_yet).toBe('Önce projeye bir taraf ekleyin.')
    expect(messages.en.role_no_party_yet).toBe('Add a party to the project first.')
    expect(messages.tr.role_held_by_party).toBe(
      'Tarafı eksik ya da uygun olmadığı için işaretli gelmeyen rol: {roles}. Uygun tarafı seçince işaretlenir.',
    )
    expect(messages.en.role_held_by_party).toBe(
      'Not ticked because the party is missing or does not fit: {roles}. Choosing a party that fits ticks it.',
    )
    expect(messages.en.people_no_party_idle).toBe(
      'No party. Gives no rights until one is chosen: {roles}',
    )
  })

  it('says "taraf" where a role sees the records of everyone (decision 13)', () => {
    expect(messages.tr.role_sees_all).toBe('Bütün tarafların kayıtlarını görür')
    expect(messages.en.role_sees_all).toBe('Sees the records of all parties')
  })
})
