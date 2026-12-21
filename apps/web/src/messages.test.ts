import { describe, expect, it } from 'vitest'
import { CLIENT_ERROR_CODES, FIELD_RULES, FORM_FIELDS, SERVER_ERROR_CODES } from './api/contract.ts'
import { errorKey, fieldErrorKey, format, messages, pickLocale, translate } from './messages.ts'

describe('messages', () => {
  it('has the same keys and no empty label in every locale', () => {
    const trKeys = Object.keys(messages.tr).sort()
    expect(Object.keys(messages.en).sort()).toEqual(trKeys)
    for (const table of [messages.tr, messages.en]) {
      for (const label of Object.values(table)) expect(label.trim()).not.toBe('')
    }
  })

  it('translates a key per locale', () => {
    expect(translate('tr', 'app_running')).toBe(messages.tr.app_running)
    expect(translate('en', 'app_running')).toBe(messages.en.app_running)
  })

  it('has a message for every error code in both languages', () => {
    for (const code of [...SERVER_ERROR_CODES, ...CLIENT_ERROR_CODES]) {
      expect(messages.tr[errorKey(code)], code).toBeTruthy()
      expect(messages.en[errorKey(code)], code).toBeTruthy()
    }
  })

  it('has a message for every field and rule pair in both languages', () => {
    for (const field of FORM_FIELDS) {
      for (const rule of FIELD_RULES) {
        expect(messages.tr[fieldErrorKey(field, rule)], `${field}/${rule}`).toBeTruthy()
        expect(messages.en[fieldErrorKey(field, rule)], `${field}/${rule}`).toBeTruthy()
      }
    }
  })

  it('fills placeholders', () => {
    expect(format('en', 'error_too_many_attempts_other', { minutes: 3 })).toContain('3')
    expect(format('tr', 'error_too_many_attempts_other', { minutes: 3 })).toContain('3')
    expect(format('en', 'error_too_many_attempts_other', { minutes: 3 })).not.toContain('{')
  })
})

describe('wording', () => {
  const allLabels = [...Object.values(messages.tr), ...Object.values(messages.en)]

  it('names the account action the same way on the link, the heading and the button', () => {
    for (const [table, expected] of [
      [messages.tr, 'Hesap oluştur'],
      [messages.en, 'Create account'],
    ] as const) {
      expect(table.login_register_link).toBe(expected)
      expect(table.register_heading).toBe(expected)
      expect(table.register_submit).toBe(expected)
    }
  })

  it('calls the name field "Ad Soyad" / "Full name", in the label and in every field message', () => {
    expect(messages.tr.display_name_label).toBe('Ad Soyad')
    expect(messages.en.display_name_label).toBe('Full name')
    for (const label of allLabels) expect(label).not.toMatch(/görünen ad|display name/i)
  })

  it('says "parola" and never "şifre", and never talks about bytes', () => {
    for (const label of allLabels) expect(label).not.toMatch(/şifre|bayt|byte/i)
  })

  it('describes the email character rule as non-English letters and spaces', () => {
    expect(messages.tr.field_email_invalid_characters).toBe(
      'E-posta adresinde boşluk ya da İngiliz alfabesi dışında harf (ç, ğ, ı, ö, ş, ü gibi) olamaz.',
    )
    expect(messages.en.field_email_invalid_characters).not.toMatch(/special/i)
  })

  it('does not advise reloading when the origin is rejected', () => {
    expect(messages.tr.error_origin_rejected).not.toMatch(/yenile/i)
    expect(messages.en.error_origin_rejected).not.toMatch(/reload/i)
    expect(messages.tr.error_origin_rejected).toMatch(/yönetici/)
    expect(messages.en.error_origin_rejected).toMatch(/administrator/)
  })

  it('keeps separators in the templates, not in the components', () => {
    expect(messages.tr.checked_at).toBe('Son denetim: {time}')
    expect(messages.en.checked_at).toBe('Last checked: {time}')
  })
})

describe('pickLocale', () => {
  it.each([
    [['tr-TR', 'en'], 'tr'],
    [['en-GB'], 'en'],
    [['de-DE', 'en-US'], 'en'],
    [['de-DE'], 'tr'],
    [[], 'tr'],
  ] as const)('%j -> %s', (languages, expected) => {
    expect(pickLocale(languages)).toBe(expected)
  })
})
