import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { addressKey, normaliseAddress, pickClientAddress } from './client-address.ts'

describe('normaliseAddress', () => {
  it.each([
    ['IPv4 stays as it is', '203.0.113.7', '203.0.113.7'],
    ['IPv4-mapped IPv6 is unwrapped', '::ffff:203.0.113.7', '203.0.113.7'],
    ['IPv4-mapped IPv6 in hex is unwrapped', '::ffff:cb00:7107', '203.0.113.7'],
    ['IPv4-mapped, upper case', '::FFFF:203.0.113.7', '203.0.113.7'],
    ['IPv6 keyed by its /64', '2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['IPv6 compressed form, same /64', '2001:DB8:1:2::99', '2001:db8:1:2::/64'],
    ['IPv6 with leading zeros', '2001:0db8:0001:0002:0:0:0:1', '2001:db8:1:2::/64'],
    ['IPv6 loopback', '::1', '0:0:0:0::/64'],
    ['IPv6 with a zone id', 'fe80::1%eth0', 'fe80:0:0:0::/64'],
    ['bracketed IPv6 with port', '[2001:db8:1:2::5]:443', '2001:db8:1:2::/64'],
    ['IPv4 with port', '203.0.113.7:5000', '203.0.113.7'],
    ['spaces around', ' 203.0.113.7 ', '203.0.113.7'],
    ['not an address', 'unknown', 'unknown'],
    ['empty', '', 'unknown'],
  ])('%s', (_label, input, expected) => {
    expect(normaliseAddress(input)).toBe(expected)
  })

  it('gives two addresses of one /64 the same key and another /64 a different one', () => {
    expect(normaliseAddress('2001:db8:1:2::a')).toBe(normaliseAddress('2001:db8:1:2:ffff::b'))
    expect(normaliseAddress('2001:db8:1:3::a')).not.toBe(normaliseAddress('2001:db8:1:2::a'))
  })
})

describe('pickClientAddress', () => {
  it('ignores X-Forwarded-For unless the proxy is trusted', () => {
    expect(pickClientAddress('10.0.0.1', '198.51.100.1, 198.51.100.2', false)).toBe('10.0.0.1')
  })

  it('uses the rightmost X-Forwarded-For entry when the proxy is trusted', () => {
    expect(pickClientAddress('10.0.0.1', '198.51.100.1, 198.51.100.2', true)).toBe('198.51.100.2')
    expect(pickClientAddress('10.0.0.1', ' 198.51.100.9 ', true)).toBe('198.51.100.9')
  })

  it('falls back to the peer when the trusted header is missing or empty', () => {
    expect(pickClientAddress('10.0.0.1', undefined, true)).toBe('10.0.0.1')
    expect(pickClientAddress('10.0.0.1', ' , ', true)).toBe('10.0.0.1')
    expect(pickClientAddress(undefined, undefined, false)).toBe('unknown')
  })
})

describe('addressKey', () => {
  it("is HMAC-SHA256(APP_SECRET, 'ip:' + normalised address), 32 bytes", () => {
    const secret = 's'.repeat(40)
    const key = addressKey(secret, '::ffff:203.0.113.7')

    expect(key).toHaveLength(32)
    expect(key.equals(createHmac('sha256', secret).update('ip:203.0.113.7').digest())).toBe(true)
    expect(addressKey('t'.repeat(40), '203.0.113.7').equals(key)).toBe(false)
  })
})
