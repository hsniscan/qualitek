// The client address and the throttle key derived from it (decision 0010 §6).
import { createHmac } from 'node:crypto'
import { isIPv4, isIPv6 } from 'node:net'

const UNKNOWN = 'unknown'

/**
 * The address the throttle keys on: the socket peer, or, only when the proxy is trusted, the
 * rightmost X-Forwarded-For entry (the one the proxy itself appended).
 */
export function pickClientAddress(
  peer: string | undefined,
  forwardedFor: string | undefined,
  trustProxy: boolean,
): string {
  if (trustProxy && forwardedFor !== undefined) {
    const rightmost = forwardedFor.split(',').at(-1)?.trim() ?? ''
    if (rightmost !== '') return rightmost
  }
  return peer ?? UNKNOWN
}

/** Strips a port and brackets: "[::1]:443" → "::1", "1.2.3.4:80" → "1.2.3.4". */
function withoutPort(value: string): string {
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(value)
  if (bracketed?.[1] !== undefined) return bracketed[1]
  const v4WithPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(value)
  return v4WithPort?.[1] ?? value
}

/** The eight 16-bit groups of a valid IPv6 address (zone id removed). */
function ipv6Groups(address: string): number[] {
  const [head = '', tail = ''] = address.split('::')
  const parse = (part: string): number[] => {
    if (part === '') return []
    return part.split(':').flatMap((group) => {
      if (!group.includes('.')) return [parseInt(group, 16)]
      const [a = 0, b = 0, c = 0, d = 0] = group.split('.').map(Number)
      return [(a << 8) | b, (c << 8) | d]
    })
  }
  const left = parse(head)
  const right = parse(tail)
  const fill = address.includes('::') ? Array<number>(8 - left.length - right.length).fill(0) : []
  return [...left, ...fill, ...right]
}

/**
 * The form an address is keyed by: IPv4 as it is; IPv4-mapped IPv6 unwrapped to IPv4; any other
 * IPv6 by its /64 prefix, so one subscriber cannot rotate through its own /64. Anything that is
 * not an address is keyed as written (lower case), an empty value as "unknown".
 */
export function normaliseAddress(raw: string): string {
  const value = withoutPort(raw.trim())
  if (value === '') return UNKNOWN
  if (isIPv4(value)) return value
  const unzoned = value.split('%')[0] ?? ''
  if (!isIPv6(unzoned)) return value.toLowerCase()
  const groups = ipv6Groups(unzoned.toLowerCase())
  const mapped = groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff
  if (mapped) {
    const [hi = 0, lo = 0] = groups.slice(6)
    return [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff].join('.')
  }
  return `${groups
    .slice(0, 4)
    .map((group) => group.toString(16))
    .join(':')}::/64`
}

/** HMAC-SHA256(APP_SECRET, 'ip:' + normalised address): the p_ip_key the functions receive. */
export function addressKey(secret: string, rawAddress: string): Buffer {
  return createHmac('sha256', secret)
    .update(`ip:${normaliseAddress(rawAddress)}`)
    .digest()
}
