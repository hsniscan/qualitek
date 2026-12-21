import { describe, expect, it } from 'vitest'
import { checkLogin, checkRegister, trimAsciiSpace } from './validation.ts'

const goodPassword = 'twelve chars'

describe('trimAsciiSpace', () => {
  it('trims ASCII whitespace only and keeps case and non-ASCII', () => {
    expect(trimAsciiSpace(' \tİnci@Example.COM \n')).toBe('İnci@Example.COM')
    expect(trimAsciiSpace('\u00a0a@b\u00a0')).toBe('\u00a0a@b\u00a0')
  })
})

describe('checkLogin', () => {
  it('requires both fields', () => {
    expect(checkLogin({ email: '  ', password: '' })).toEqual([
      { field: 'email', rule: 'required' },
      { field: 'password', rule: 'required' },
    ])
  })

  it.each(['no-at-sign', 'two@@at', 'a@b@c', 'with space@x.y'])('rejects email %s', (email) => {
    expect(checkLogin({ email, password: 'x' })).toEqual([{ field: 'email', rule: 'invalid' }])
  })

  it('does not apply the length rule on login (the server decides)', () => {
    expect(checkLogin({ email: 'a@b', password: 'short' })).toEqual([])
  })
})

describe('checkRegister', () => {
  const base = { displayName: 'Ayşe', email: 'a@b', password: goodPassword, locale: 'tr' } as const

  it('accepts a valid form', () => {
    expect(checkRegister(base)).toEqual([])
  })

  it('requires the display name after trimming', () => {
    expect(checkRegister({ ...base, displayName: '   ' })).toEqual([
      { field: 'displayName', rule: 'required' },
    ])
  })

  it('counts code points after NFC for the 12 character minimum', () => {
    // 11 x "e" + combining acute accent = 12 code points before NFC, 11 after.
    expect(checkRegister({ ...base, password: 'eeeeeeeeeee\u0301' })).toEqual([
      { field: 'password', rule: 'too_short' },
    ])
    // 12 astral symbols: 24 UTF-16 units, 12 code points.
    expect(checkRegister({ ...base, password: '😀'.repeat(12) })).toEqual([])
    expect(checkRegister({ ...base, password: 'x'.repeat(11) })).toEqual([
      { field: 'password', rule: 'too_short' },
    ])
  })

  it('limits the password to 256 UTF-8 bytes', () => {
    expect(checkRegister({ ...base, password: 'ş'.repeat(128) })).toEqual([])
    expect(checkRegister({ ...base, password: 'ş'.repeat(129) })).toEqual([
      { field: 'password', rule: 'too_long' },
    ])
  })

  it('lists errors in form order', () => {
    expect(
      checkRegister({ displayName: '', email: '', password: '', locale: 'tr' }).map((e) => e.field),
    ).toEqual(['displayName', 'email', 'password'])
  })
})
