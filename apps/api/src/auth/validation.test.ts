import { describe, expect, it } from 'vitest'
import { validateLogin, validateRegister } from './validation.ts'

const good = {
  email: 'ayse@example.test',
  displayName: 'Ayşe Yılmaz',
  password: 'uzun-bir-parola',
  locale: 'tr',
}

const problems = (input: unknown): unknown =>
  ((r) => (r.ok ? [] : r.fields))(validateRegister(input))

describe('validateRegister', () => {
  it('accepts a valid body, trims the email and the name, keeps the password as typed', () => {
    const result = validateRegister({
      ...good,
      email: '\t ayse@example.test \n',
      displayName: '  Ayşe Yılmaz  ',
      password: '  boşluklu parola  ',
    })

    expect(result).toEqual({
      ok: true,
      value: {
        email: 'ayse@example.test',
        displayName: 'Ayşe Yılmaz',
        password: '  boşluklu parola  ',
        locale: 'tr',
      },
    })
  })

  it('composes the display name to NFC and leaves the password as typed', () => {
    const nfdName = 'Ayşe Öztürk'.normalize('NFD')
    const nfdPassword = 'çok-uzun-şifre'.normalize('NFD')
    const result = validateRegister({ ...good, displayName: nfdName, password: nfdPassword })
    expect(result.ok && result.value.displayName).toBe('Ayşe Öztürk')
    expect(result.ok && result.value.password).toBe(nfdPassword)
  })

  it('never lower-cases the email', () => {
    const result = validateRegister({ ...good, email: 'Ahmet@X.com' })
    expect(result.ok && result.value.email).toBe('Ahmet@X.com')
  })

  it.each([
    [
      'not an object',
      'text',
      ['email', 'displayName', 'password', 'locale'].map((field) => ({ field, rule: 'required' })),
    ],
    ['email missing', { ...good, email: undefined }, [{ field: 'email', rule: 'required' }]],
    ['email blank', { ...good, email: '   ' }, [{ field: 'email', rule: 'required' }]],
    ['email a number', { ...good, email: 5 }, [{ field: 'email', rule: 'invalid' }]],
    [
      'email with İ',
      { ...good, email: 'İpek@example.test' },
      [{ field: 'email', rule: 'invalid_characters' }],
    ],
    [
      'email with a space inside',
      { ...good, email: 'a b@example.test' },
      [{ field: 'email', rule: 'invalid_characters' }],
    ],
    [
      'email with two @',
      { ...good, email: 'a@b@example.test' },
      [{ field: 'email', rule: 'invalid' }],
    ],
    ['email without @', { ...good, email: 'example.test' }, [{ field: 'email', rule: 'invalid' }]],
    [
      'email with empty local part',
      { ...good, email: '@example.test' },
      [{ field: 'email', rule: 'invalid' }],
    ],
    ['email with empty domain', { ...good, email: 'ayse@' }, [{ field: 'email', rule: 'invalid' }]],
    [
      'email over 254',
      { ...good, email: `a@${'b'.repeat(253)}` },
      [{ field: 'email', rule: 'too_long' }],
    ],
    [
      'local part over 64',
      { ...good, email: `${'a'.repeat(65)}@x` },
      [{ field: 'email', rule: 'too_long' }],
    ],
    [
      'displayName missing',
      { ...good, displayName: undefined },
      [{ field: 'displayName', rule: 'required' }],
    ],
    [
      'displayName only spaces',
      { ...good, displayName: '   ' },
      [{ field: 'displayName', rule: 'required' }],
    ],
    [
      'displayName over 100',
      { ...good, displayName: 'ş'.repeat(101) },
      [{ field: 'displayName', rule: 'too_long' }],
    ],
    [
      'displayName with a direction override',
      { ...good, displayName: 'Ad\u202ESoyad' },
      [{ field: 'displayName', rule: 'invalid_characters' }],
    ],
    [
      'displayName with NUL',
      { ...good, displayName: 'Ad\u0000Soyad' },
      [{ field: 'displayName', rule: 'invalid_characters' }],
    ],
    [
      'displayName without a letter',
      { ...good, displayName: '-- !!' },
      [{ field: 'displayName', rule: 'invalid' }],
    ],
    [
      'displayName an array',
      { ...good, displayName: ['x'] },
      [{ field: 'displayName', rule: 'invalid' }],
    ],
    [
      'password missing',
      { ...good, password: undefined },
      [{ field: 'password', rule: 'required' }],
    ],
    ['password empty', { ...good, password: '' }, [{ field: 'password', rule: 'too_short' }]],
    [
      'password of 11 code points',
      { ...good, password: 'ş'.repeat(11) },
      [{ field: 'password', rule: 'too_short' }],
    ],
    [
      'password of 257 bytes',
      { ...good, password: 'a'.repeat(257) },
      [{ field: 'password', rule: 'too_long' }],
    ],
    [
      'password with NUL',
      { ...good, password: 'uzun-bir-parola\u0000' },
      [{ field: 'password', rule: 'invalid_characters' }],
    ],
    [
      'password with a lone surrogate',
      { ...good, password: 'uzun-bir-parola\uD800' },
      [{ field: 'password', rule: 'invalid_characters' }],
    ],
    ['locale missing', { ...good, locale: undefined }, [{ field: 'locale', rule: 'required' }]],
    ['locale de', { ...good, locale: 'de' }, [{ field: 'locale', rule: 'invalid' }]],
  ])('%s', (_label, input, expected) => {
    expect(problems(input)).toEqual(expected)
  })

  it('accepts exactly 12 code points of a two-byte letter and exactly 256 bytes', () => {
    expect(validateRegister({ ...good, password: 'ş'.repeat(12) }).ok).toBe(true)
    expect(validateRegister({ ...good, password: 'a'.repeat(256) }).ok).toBe(true)
    expect(validateRegister({ ...good, password: 'ş'.repeat(128) }).ok).toBe(true)
    expect(validateRegister({ ...good, password: `${'ş'.repeat(128)}a` }).ok).toBe(false)
  })

  it('counts the password after NFC: 12 decomposed letters (24 code points) are 12', () => {
    expect(validateRegister({ ...good, password: 's\u0327'.repeat(11) }).ok).toBe(false)
  })

  it('reports every failing field and never the value', () => {
    const result = validateRegister({
      email: 'gizli-deger',
      displayName: '',
      password: 'gizli',
      locale: 'xx',
    })

    expect(result.ok).toBe(false)
    expect(JSON.stringify(result)).not.toContain('gizli')
    expect(result.ok ? [] : result.fields.map((f) => f.field)).toEqual([
      'email',
      'displayName',
      'password',
      'locale',
    ])
  })
})

describe('validateLogin', () => {
  it('accepts an email and any password up to 256 bytes, without a minimum length', () => {
    expect(validateLogin({ email: ' a@b ', password: 'kısa' })).toEqual({
      ok: true,
      value: { email: 'a@b', password: 'kısa' },
    })
  })

  it.each([
    [
      'empty body',
      {},
      [
        { field: 'email', rule: 'required' },
        { field: 'password', rule: 'required' },
      ],
    ],
    ['empty password', { email: 'a@b', password: '' }, [{ field: 'password', rule: 'required' }]],
    [
      'password too long',
      { email: 'a@b', password: 'a'.repeat(257) },
      [{ field: 'password', rule: 'too_long' }],
    ],
    [
      'bad email',
      { email: 'a b', password: 'x' },
      [{ field: 'email', rule: 'invalid_characters' }],
    ],
  ])('%s', (_label, input, expected) => {
    const result = validateLogin(input)
    expect(result.ok ? [] : result.fields).toEqual(expected)
  })
})
