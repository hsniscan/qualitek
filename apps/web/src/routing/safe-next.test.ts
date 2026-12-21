import { afterEach, describe, expect, it, vi } from 'vitest'
import { PROJECT_1 } from '../test/fixtures.ts'
import { navigate, resolveRoute, safeNext } from './routing.ts'

const PAGE_ORIGIN = 'http://localhost:4700'

// Inputs that become "//host" only after the URL parser removes dot segments.
const DOT_SEGMENT_ESCAPES = ['/.//evil.example', '/%2e%2e//evil', '/..//evil'] as const

const encodedAndDotted = [
  '/./evil.example',
  '/.//evil.example/x',
  '/././/evil.example',
  '/../..//evil',
  '/%2e//evil',
  '/%2E%2E//evil',
  '/%2e%2e/%2e%2e//evil',
  '/a/..//evil',
  '/a/../..//evil',
  '/%2f/evil',
  '/%2F%2Fevil.example',
  '/%5cevil.example',
  '/%5C%5Cevil',
  '/.%2f/evil',
  '/..%2f/evil',
  '/.%5c/evil',
  '/%252f%252fevil',
] as const

const slashesAndBackslashes = [
  '//evil',
  '///evil',
  '////evil',
  '/\\evil',
  '/\\\\evil',
  '\\/evil',
  '\\\\evil',
  '/.\\/evil',
  '/..\\evil',
  '/a\\b',
] as const

const unicodeAndControl = [
  '/\u2215evil',
  '/\u2215\u2215evil',
  '/\uFF0Fevil',
  '/\uFF0F\uFF0Fevil',
  '\u2215\u2215evil',
  '\uFF0F\uFF0Fevil',
  '/\t/evil',
  '/\n/evil',
  '/\r/evil',
  '\t//evil',
  '/\u0000/evil',
  '/\u007F/evil',
  '/ /evil',
  '/%09/evil',
  '/%0a/evil',
] as const

const schemesAndLoops = [
  'https://evil.example',
  'http:/evil.example',
  'javascript:alert(1)',
  'data:text/html,x',
  '/login',
  '/login?next=/',
  '/register',
  '/register#x',
  '/./login',
  '/a/../login',
  `/login?next=${encodeURIComponent('//evil')}`,
  `/login?next=${encodeURIComponent(`/login?next=${encodeURIComponent('//evil')}`)}`,
  `/projects?next=${encodeURIComponent('//evil')}`,
  `/?next=${encodeURIComponent('/.//evil')}`,
  `/${'a/'.repeat(4000)}`,
  `/${'.'.repeat(5000)}//evil`,
  `/${'../'.repeat(2000)}/evil`,
  `/${'%2e%2e/'.repeat(1000)}/evil`,
] as const

const HOSTILE: readonly string[] = [
  ...DOT_SEGMENT_ESCAPES,
  ...encodedAndDotted,
  ...slashesAndBackslashes,
  ...unicodeAndControl,
  ...schemesAndLoops,
]

describe('safeNext: the normalised result is checked, not only the input', () => {
  it.each(DOT_SEGMENT_ESCAPES)('never turns %j into a protocol-relative address', (value) => {
    const result = safeNext(value)
    expect(result === null || !result.startsWith('//')).toBe(true)
  })

  it('has a long list of hostile inputs', () => {
    expect(HOSTILE.length).toBeGreaterThanOrEqual(50)
  })

  const short = (value: string): string => JSON.stringify(value).slice(0, 40)
  it.each(HOSTILE.map((value) => [short(value), value] as const))(
    'keeps %s on this site or refuses it',
    (_label, value) => {
      const result = safeNext(value)
      if (result === null) return
      expect(result.startsWith('/')).toBe(true)
      expect(result[1]).not.toBe('/')
      expect(result[1]).not.toBe('\\')
      expect(result).not.toMatch(/\\/)
      expect(new URL(result, PAGE_ORIGIN).origin).toBe(PAGE_ORIGIN)
      expect(['/login', '/register']).not.toContain(new URL(result, PAGE_ORIGIN).pathname)
    },
  )

  it('still sends a safe next to its page', () => {
    const next = encodeURIComponent(`/projects/${PROJECT_1}?a=1#b`)
    expect(resolveRoute(`/login?next=${next}`, 'signedIn').redirect).toBe(
      `/projects/${PROJECT_1}?a=1#b`,
    )
  })

  it('sends a crafted next home instead of to another host', () => {
    for (const value of DOT_SEGMENT_ESCAPES) {
      const route = resolveRoute(`/login?next=${encodeURIComponent(value)}`, 'signedIn')
      expect(route.redirect?.startsWith('//')).toBe(false)
      expect(new URL(route.redirect ?? '', PAGE_ORIGIN).origin).toBe(PAGE_ORIGIN)
    }
  })
})

describe('navigate when the History API refuses the address', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState(null, '', '/')
  })

  it.each([['replaceState', true] as const, ['pushState', false] as const])(
    'falls back to / when %s throws',
    (method, replace) => {
      window.history.replaceState(null, '', '/accounts/new')
      const original = window.history[method].bind(window.history)
      const spy = vi.spyOn(window.history, method).mockImplementationOnce(() => {
        throw new DOMException('refused', 'SecurityError')
      })
      spy.mockImplementation(original)

      expect(() => {
        navigate('/projects/x', { replace })
      }).not.toThrow()
      expect(window.location.pathname).toBe('/')
    },
  )
})
